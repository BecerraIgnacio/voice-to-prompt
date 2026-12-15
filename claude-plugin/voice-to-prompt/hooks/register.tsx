import { atom, read, update } from 'claude-code'
import type { Register, EngineInterface } from 'claude-code'

import type { Color, Item, Status, Structure } from '../types'

// A pane beside the chat. You dictate (or type) into the prompt box as usual;
// after a short pause Haiku turns what is there into a structured idea and a
// clean prompt. "Use this prompt" swaps the ramble for the clean version, and
// "Back to original" puts your exact words back: they are never lost.

const PANE = 'voice-to-prompt'
const MODEL = 'haiku'
const PAUSE_MS = 1200 // quiet time in the prompt box before structuring
const MIN_WORDS = 4

const rawA = atom({ plugin: 'voice-to-prompt', key: 'raw' } as const, '')
const structA = atom({ plugin: 'voice-to-prompt', key: 'structure' } as const, null, { shape: 'structure-1' })
const statusA = atom({ plugin: 'voice-to-prompt', key: 'status' } as const, 'idle')
const langA = atom({ plugin: 'voice-to-prompt', key: 'lang' } as const, 'en')
const appliedA = atom({ plugin: 'voice-to-prompt', key: 'isApplied' } as const, false)
const rawOpenA = atom({ plugin: 'voice-to-prompt', key: 'isRawOpen' } as const, false)

// ---------- interface text, following the language you speak ----------
const STR = {
  en: {
    said: 'What you said', mean: 'What you mean', open: 'Still open', prompt: 'Ready-to-use prompt',
    use: 'Use this prompt', back: 'Back to original', copy: 'Copy', answer: 'Answer', fix: 'Fix',
    changed: 'changed', dropped: 'dropped',
    hint: 'Dictate or type in the prompt box. After a short pause the structured version appears here.',
    status: { idle: 'waiting', structuring: 'structuring…', synced: 'up to date', error: "couldn't structure, keep going", sent: 'sent' },
    answerTag: 'answer', fixTag: 'fix', more: 'more', less: 'less',
    summary: (n: number, c: number, d: number) => [`${n} point${n === 1 ? '' : 's'}`, c && `${c} changed`, d && `${d} dropped`].filter(Boolean).join(' · '),
  },
  es: {
    said: 'Lo que dijiste', mean: 'Lo que querés decir', open: 'Sin resolver', prompt: 'Prompt listo para usar',
    use: 'Usar este prompt', back: 'Volver al original', copy: 'Copiar', answer: 'Responder', fix: 'Corregir',
    changed: 'cambió', dropped: 'descartado',
    hint: 'Dictá o escribí en el cuadro de mensaje. Después de una pausa corta aparece acá la versión ordenada.',
    status: { idle: 'esperando', structuring: 'ordenando…', synced: 'al día', error: 'no se pudo ordenar, seguí', sent: 'enviado' },
    answerTag: 'respuesta', fixTag: 'corregir', more: 'más', less: 'menos',
    summary: (n: number, c: number, d: number) => [`${n} punto${n === 1 ? '' : 's'}`, c && `${c} cambi${c === 1 ? 'ó' : 'aron'}`, d && `${d} descartado${d === 1 ? '' : 's'}`].filter(Boolean).join(' · '),
  },
  pt: {
    said: 'O que você disse', mean: 'O que você quer dizer', open: 'Em aberto', prompt: 'Prompt pronto para usar',
    use: 'Usar este prompt', back: 'Voltar ao original', copy: 'Copiar', answer: 'Responder', fix: 'Corrigir',
    changed: 'mudou', dropped: 'descartado',
    hint: 'Dite ou digite na caixa de mensagem. Depois de uma pausa curta, a versão organizada aparece aqui.',
    status: { idle: 'esperando', structuring: 'organizando…', synced: 'em dia', error: 'não deu para organizar, continue', sent: 'enviado' },
    answerTag: 'resposta', fixTag: 'corrigir', more: 'mais', less: 'menos',
    summary: (n: number, c: number, d: number) => [`${n} ponto${n === 1 ? '' : 's'}`, c && `${c} mud${c === 1 ? 'ou' : 'aram'}`, d && `${d} descartado${d === 1 ? '' : 's'}`].filter(Boolean).join(' · '),
  },
} as const
type Lang = keyof typeof STR
const strings = (lang: string) => STR[(lang in STR ? lang : 'en') as Lang]

const RULES = `You turn someone's spoken or typed thinking into a clean structure.

Speech is messy: people ramble, repeat themselves, change their mind halfway, return to an earlier point, use filler words, and get transcribed imperfectly. Show what they MEAN right now.

Rules:
- Use ONLY what the speaker said. Never add facts, context or labels they did not say: do not decide what something is (an app, a website, a product), and do not add causes, platforms, audiences, features or details. If they refer to something without naming it ("lo estuve probando", "it"), keep it unnamed, and if knowing what it is matters, ask it as an open question.
- Greetings, small talk, filler and reactions ("hola", "ok", "bueno", "eh", "um") are noise: never make items from them.
- When the speaker changes their mind ("actually", "no wait", "mejor no", "en realidad"), do not add a second item: update the original to status "changed", the new version in "text", the old one in "previously".
- When they abandon something, keep it with status "dropped" and "previously" set.
- When they return to an earlier point to add detail, merge it into that point.
- Bracketed markers say what the words after them refer to. After [answer: ...] / [respuesta: ...] / [resposta: ...] the words answer that open question: remove it from open_questions and fold the answer into the items. After [fix: ...] / [corregir: ...] / [corrigir: ...] the words tell you how to change that point: apply it (rewrite, merge, split or drop it); it is an instruction, not new content.
- A remark about what they want done ("eso habría que corregirlo") is the request: it goes in "goal" and "prompt", not in an item.
- Keep item and question ids stable: reuse ids from the previous structure for the same points.
- Colors: when a color is mentioned or described, give that item a "colors" entry {"text": the exact words naming it as they appear in the item's text, "hex": "#RRGGBB" best match}; update the hex when they adjust it. In "prompt" write the color name followed by its hex in parentheses. Items with no color get "colors": [].
- Group items into a few sections with headings that fit the content. open_questions: at most 3, only real gaps.
- Write everything in the speaker's language, short and concrete. "lang" is its ISO 639-1 code.
- "prompt" restates the current idea as a request they could send to an AI assistant: only current points, nothing dropped, no markers. Every statement must come from what they said: no invented context and no requests or next steps they never said. If they never said what they want done, write the prompt as a plain statement of the idea ("Una aplicación tipo Tinder para perros, hecha en Next.js…"), with no imperative verb they did not say ("Describe", "Create", "Build", "Help me").
- "goal" is the idea in one sentence, in the same plain terms: no invented action ("Describir…", "Crear…").
- Reply with the JSON object only.`

const COLOR = { type: 'object', additionalProperties: false, required: ['text', 'hex'], properties: { text: { type: 'string' }, hex: { type: 'string' } } }
const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['lang', 'title', 'goal', 'sections', 'open_questions', 'prompt'],
  properties: {
    lang: { type: 'string' },
    title: { type: 'string' },
    goal: { type: 'string' },
    sections: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false, required: ['heading', 'items'],
        properties: {
          heading: { type: 'string' },
          items: {
            type: 'array',
            items: {
              type: 'object', additionalProperties: false,
              required: ['id', 'text', 'status', 'previously', 'colors'],
              properties: {
                id: { type: 'string' },
                text: { type: 'string' },
                status: { type: 'string', enum: ['current', 'changed', 'dropped'] },
                previously: { type: ['string', 'null'] },
                colors: { type: 'array', items: COLOR },
              },
            },
          },
        },
      },
    },
    open_questions: {
      type: 'array',
      items: { type: 'object', additionalProperties: false, required: ['id', 'text'], properties: { id: { type: 'string' }, text: { type: 'string' } } },
    },
    prompt: { type: 'string' },
  },
}

// ---------- what the box holds vs. what you said ----------
// After "Use this prompt" the box holds the clean prompt. Anything you add after
// it is new speech, appended to the original words you said before.
let lastBox = ''
let changedAt = 0
let lastSent = ''
let inFlight = false
let base: string | null = null // your words when you pressed "Use this prompt"
let filled: string | null = null // the prompt put in the box
let fresh = true // next structuring starts a new idea (after a send)

const wordCount = (s: string) => s.split(/\s+/).filter(w => /[\p{L}\p{N}]/u.test(w)).length

function rawFor(box: string): string {
  if (filled !== null && base !== null && box.startsWith(filled)) {
    const extra = box.slice(filled.length).trim()
    return extra ? `${base}\n${extra}` : base
  }
  filled = null
  base = null
  return box.trim()
}

async function setStatus($: EngineInterface, s: Status) {
  await update($, statusA, () => s)
}

async function tick($: EngineInterface) {
  const { text } = await $.prompt.read()
  const now = await $.clock.now()
  if (text !== lastBox) {
    lastBox = text
    changedAt = now
    const raw = rawFor(text)
    if (raw) await update($, rawA, () => raw)
    await update($, appliedA, () => filled !== null && text.startsWith(filled))
    return
  }
  if (inFlight || now - changedAt < PAUSE_MS) return
  const raw = rawFor(text)
  if (!raw || raw === lastSent || wordCount(raw) < MIN_WORDS) return
  await structure($, raw)
}

async function structure($: EngineInterface, raw: string) {
  inFlight = true
  lastSent = raw
  await setStatus($, 'structuring')
  const prev = fresh ? null : await read($, structA)
  const r = await $.model.complete({
    model: MODEL,
    effort: 'low',
    maxTokens: 4000,
    timeoutMs: 45000,
    system: RULES,
    schema: SCHEMA,
    prompt:
      (prev ? `Previous structure (keep ids stable):\n${JSON.stringify(prev)}\n\n` : '') +
      `What they said:\n${raw}`,
  })
  inFlight = false
  if (!r.isAnswered) return setStatus($, 'error')
  const parsed = clean(safeParse(r.text))
  if (!parsed) return setStatus($, 'error')
  fresh = false
  await update($, structA, () => parsed)
  if (parsed.lang in STR) {
    await update($, langA, () => parsed.lang)
    await $.store.set('lang', parsed.lang)
  }
  return setStatus($, 'synced')
}

function safeParse(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    const a = text.indexOf('{'), b = text.lastIndexOf('}')
    try {
      return a >= 0 && b > a ? JSON.parse(text.slice(a, b + 1)) : null
    } catch {
      return null
    }
  }
}

// The model's JSON is checked here, field by field.
function clean(d: unknown): Structure | null {
  if (!d || typeof d !== 'object') return null
  const o = d as Record<string, unknown>
  const arr = (x: unknown): unknown[] => (Array.isArray(x) ? x : [])
  const str = (x: unknown) => (typeof x === 'string' ? x : '')
  const hex = (x: unknown) => {
    const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(str(x).trim())
    const g = m?.[1] ?? ''
    if (!g) return ''
    return '#' + (g.length === 3 ? [...g].map(c => c + c).join('') : g).toLowerCase()
  }
  const status = (x: unknown): Item['status'] => (x === 'changed' || x === 'dropped' ? x : 'current')
  let k = 0
  return {
    lang: str(o.lang).slice(0, 2).toLowerCase(),
    title: str(o.title),
    goal: str(o.goal),
    sections: arr(o.sections).map(s => {
      const so = (s ?? {}) as Record<string, unknown>
      return {
        heading: str(so.heading),
        items: arr(so.items)
          .map(i => {
            const io = (i ?? {}) as Record<string, unknown>
            return {
              id: str(io.id) || `x${++k}`,
              text: str(io.text),
              status: status(io.status),
              previously: str(io.previously) || null,
              colors: arr(io.colors)
                .map(c => ({ text: str((c as Record<string, unknown>)?.text), hex: hex((c as Record<string, unknown>)?.hex) }))
                .filter(c => c.text && c.hex),
            }
          })
          .filter(i => i.text),
      }
    }),
    open_questions: arr(o.open_questions)
      .map((q, i) => ({ id: str((q as Record<string, unknown>)?.id) || `q${i + 1}`, text: str((q as Record<string, unknown>)?.text) }))
      .filter(q => q.text)
      .slice(0, 3),
    prompt: str(o.prompt),
  }
}

// Split text into plain runs and color runs (named colors and #hex codes).
type Run = { text: string; hex?: string }
function runs(text: string, colors: Color[] = []): Run[] {
  const ranges: { start: number; end: number; hex: string }[] = []
  const free = (a: number, b: number) => !ranges.some(r => a < r.end && b > r.start)
  for (const c of colors) {
    const at = text.toLowerCase().indexOf(c.text.toLowerCase())
    if (at >= 0 && free(at, at + c.text.length)) ranges.push({ start: at, end: at + c.text.length, hex: c.hex })
  }
  for (const m of text.matchAll(/#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g)) {
    const at = m.index ?? 0
    const h = m[0].length === 4 ? '#' + [...m[0].slice(1)].map(c => c + c).join('') : m[0]
    if (free(at, at + m[0].length)) ranges.push({ start: at, end: at + m[0].length, hex: h.toLowerCase() })
  }
  ranges.sort((a, b) => a.start - b.start)
  const out: Run[] = []
  let pos = 0
  for (const r of ranges) {
    if (r.start > pos) out.push({ text: text.slice(pos, r.start) })
    out.push({ text: text.slice(r.start, r.end), hex: r.hex })
    pos = r.end
  }
  if (pos < text.length) out.push({ text: text.slice(pos) })
  return out
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'voice-to-prompt', description: 'Open the pane that structures what you dictate' })
    const saved = await $.store.get('lang')
    if (typeof saved === 'string' && saved in STR) await update($, langA, () => saved)
    void $.ui.open({ id: PANE, title: 'voice → prompt' })
    $.clock.every(600, () => {
      void tick($)
    })

    return next(e)
  })

  on('command.run', { command: 'voice-to-prompt' }, async $ => {
    await $.ui.open({ id: PANE, title: 'voice → prompt' })

    return { text: 'voice → prompt pane opened.' }
  })

  // a sent prompt ends the idea: the next one starts fresh
  on('prompt.submit', async ($, e, next) => {
    fresh = true
    filled = null
    base = null
    lastSent = ''
    await update($, appliedA, () => false)
    await setStatus($, 'sent')

    return next(e)
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button } = $.ui.resolve(e)
    const raw = await read($, rawA)
    const s = await read($, structA)
    const status = await read($, statusA)
    const lang = await read($, langA)
    const isApplied = await read($, appliedA)
    const t = strings(lang)

    const rich = (text: string, colors: Color[] = [], strike = false) => (
      <Text strikethrough={strike}>
        {runs(text, colors).map(r =>
          r.hex ? (
            <Text>
              <Text backgroundColor={r.hex}>{'  '}</Text> <Text color={r.hex} bold>{r.text}</Text>
            </Text>
          ) : (
            r.text
          ),
        )}
      </Text>
    )
    const append = (marker: string) => async () => {
      const box = await $.prompt.read()
      const sep = box.text && !box.text.endsWith('\n') ? '\n' : ''
      await $.prompt.fill({ text: `${sep}[${marker}] `, mode: 'append' })
    }
    // handlers read the state as it is when pressed, not as it was when drawn
    const use = async () => {
      const cur = await read($, structA)
      if (!cur?.prompt) return
      const said = await read($, rawA)
      base = said
      filled = cur.prompt
      lastSent = said
      await $.prompt.fill({ text: cur.prompt, mode: 'replace' })
      await update($, appliedA, () => true)
    }
    const back = async () => {
      const said = await read($, rawA)
      filled = null
      base = null
      await $.prompt.fill({ text: said, mode: 'replace' })
      await update($, appliedA, () => false)
    }
    const copy = async (press: { surface: typeof e.surface }) => {
      const cur = await read($, structA)
      if (cur?.prompt) await $.ui.copy({ text: cur.prompt, surface: press.surface })
    }

    const isRawOpen = await read($, rawOpenA)
    const toggleRaw = () => update($, rawOpenA, v => !v)
    const statusColor = status === 'synced' ? 'success' : status === 'structuring' ? 'warning' : status === 'error' ? 'error' : undefined
    const items = s ? s.sections.flatMap(sec => sec.items) : []
    const summary = t.summary(
      items.filter(i => i.status !== 'dropped').length,
      items.filter(i => i.status === 'changed').length,
      items.filter(i => i.status === 'dropped').length,
    )

    return (
      <Box flexDirection="column" gap={1}>
        <Text>
          <Text color={statusColor} dimColor={!statusColor}>● </Text>
          <Text dimColor>{t.status[status]}</Text>
          {s ? <Text dimColor>{'  ·  '}{summary}</Text> : null}
        </Text>

        <Box flexDirection="column">
          <Box flexDirection="row" gap={1}>
            <Box flexGrow={1}>
              <Text bold dimColor>{t.said.toUpperCase()}</Text>
            </Box>
            {raw ? (
              <Button key="raw" plain dimColor onPress={toggleRaw}>
                {isRawOpen ? t.less : t.more}
              </Button>
            ) : null}
          </Box>
          {raw ? (
            <Text dimColor italic maxLines={isRawOpen ? 40 : 2}>{raw}</Text>
          ) : (
            <Text dimColor>{t.hint}</Text>
          )}
        </Box>

        {s && (
          <Box flexDirection="column" gap={1}>
            <Box flexDirection="column">
              <Text bold dimColor>{t.mean.toUpperCase()}</Text>
              <Text bold size="title" color="claude">{s.title}</Text>
              {s.goal ? <Text dimColor>{rich(s.goal)}</Text> : null}
            </Box>

            {s.sections.filter(sec => sec.items.length).map(sec => (
              <Box flexDirection="column" key={sec.heading}>
                <Text bold color="suggestion">{sec.heading}</Text>
                {sec.items.map(it => (
                  <Box flexDirection="row" gap={1} key={it.id}>
                    <Box flexDirection="column" flexGrow={1} flexShrink={1}>
                      {it.status === 'changed' && it.previously ? (
                        <Text dimColor strikethrough>{'  '}{it.previously}</Text>
                      ) : null}
                      <Text dimColor={it.status === 'dropped'}>
                        <Text color={it.status === 'changed' ? 'warning' : undefined} dimColor={it.status === 'current'}>
                          {it.status === 'changed' ? '↻ ' : it.status === 'dropped' ? '× ' : '• '}
                        </Text>
                        {rich(it.text, it.colors, it.status === 'dropped')}
                        {it.status === 'changed' ? <Text color="warning" dimColor> {t.changed}</Text> : null}
                        {it.status === 'dropped' ? <Text dimColor> {t.dropped}</Text> : null}
                      </Text>
                    </Box>
                    <Button key={`fix-${it.id}`} plain dimColor label={t.fix} onPress={append(`${t.fixTag}: ${it.text}`)}>
                      ✎
                    </Button>
                  </Box>
                ))}
              </Box>
            ))}

            {s.open_questions.length ? (
              <Box flexDirection="column">
                <Text bold color="warning">{t.open}</Text>
                {s.open_questions.map(q => (
                  <Box flexDirection="row" gap={1} key={q.id}>
                    <Box flexGrow={1} flexShrink={1}>
                      <Text>
                        <Text color="warning">? </Text>
                        {q.text}
                      </Text>
                    </Box>
                    <Button key={`answer-${q.id}`} plain dimColor onPress={append(`${t.answerTag}: ${q.text}`)}>
                      {t.answer}
                    </Button>
                  </Box>
                ))}
              </Box>
            ) : null}

            {s.prompt ? (
              <Box flexDirection="column" borderStyle="round" borderColor="claude" paddingX={1}>
                <Text bold color="claude">{t.prompt}</Text>
                {rich(s.prompt)}
              </Box>
            ) : null}

            <Box flexDirection="row" gap={1} flexWrap="wrap">
              {s.prompt ? (
                <Button key="use" variant="primary" onPress={use}>
                  {t.use}
                </Button>
              ) : null}
              {isApplied ? <Button key="back" onPress={back}>{t.back}</Button> : null}
              {s.prompt ? <Button key="copy" onPress={copy}>{t.copy}</Button> : null}
            </Box>
          </Box>
        )}
      </Box>
    )
  })
}
