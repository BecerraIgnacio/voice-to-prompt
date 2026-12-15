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
const dictA = atom({ plugin: 'voice-to-prompt', key: 'dict' } as const, null, { shape: 'dict-1' })

// ---------- interface text, in the language you speak ----------
// English, Spanish and Portuguese are built in. Any other language is
// translated once by the model and kept in the store.
const EN = {
  said: 'What you said', mean: 'What you mean', open: 'Still open', prompt: 'Ready-to-use prompt',
  use: 'Use this prompt', back: 'Back to original', copy: 'Copy', answer: 'Answer', fix: 'Fix',
  changed: 'changed', dropped: 'dropped', more: 'more', less: 'less',
  hint: 'Dictate or type in the prompt box. After a short pause the structured version appears here.',
  points: 'Points', changes: 'Changed', discarded: 'Dropped',
  status_idle: 'waiting', status_structuring: 'structuring…', status_synced: 'up to date',
  status_error: "couldn't structure, keep going", status_sent: 'sent',
  answerTag: 'answer', fixTag: 'fix',
}
type Dict = typeof EN
const KEYS = Object.keys(EN) as (keyof Dict)[]
const BUILT_IN: Record<string, Dict> = {
  en: EN,
  es: {
    said: 'Lo que dijiste', mean: 'Lo que querés decir', open: 'Sin resolver', prompt: 'Prompt listo para usar',
    use: 'Usar este prompt', back: 'Volver al original', copy: 'Copiar', answer: 'Responder', fix: 'Corregir',
    changed: 'cambió', dropped: 'descartado', more: 'más', less: 'menos',
    hint: 'Dictá o escribí en el cuadro de mensaje. Después de una pausa corta aparece acá la versión ordenada.',
    points: 'Puntos', changes: 'Cambios', discarded: 'Descartados',
    status_idle: 'esperando', status_structuring: 'ordenando…', status_synced: 'al día',
    status_error: 'no se pudo ordenar, seguí', status_sent: 'enviado',
    answerTag: 'respuesta', fixTag: 'corregir',
  },
  pt: {
    said: 'O que você disse', mean: 'O que você quer dizer', open: 'Em aberto', prompt: 'Prompt pronto para usar',
    use: 'Usar este prompt', back: 'Voltar ao original', copy: 'Copiar', answer: 'Responder', fix: 'Corrigir',
    changed: 'mudou', dropped: 'descartado', more: 'mais', less: 'menos',
    hint: 'Dite ou digite na caixa de mensagem. Depois de uma pausa curta, a versão organizada aparece aqui.',
    points: 'Pontos', changes: 'Mudanças', discarded: 'Descartados',
    status_idle: 'esperando', status_structuring: 'organizando…', status_synced: 'em dia',
    status_error: 'não deu para organizar, continue', status_sent: 'enviado',
    answerTag: 'resposta', fixTag: 'corrigir',
  },
}
const strings = (lang: string, generated: Record<string, string> | null): Dict =>
  BUILT_IN[lang] ?? (generated ? ({ ...EN, ...generated } as Dict) : EN)

const asLang = (v: unknown) => {
  const m = /^([a-z]{2,3})(?:[-_.@]|$)/i.exec(typeof v === 'string' ? v.trim() : '')
  return m && m[1] ? m[1].toLowerCase() : ''
}

// The language to start in, before you have said anything: the system's.
async function detectLang($: EngineInterface): Promise<string> {
  for (const v of [await $.env.get('LC_ALL'), await $.env.get('LC_MESSAGES'), await $.env.get('LANG'), await $.env.get('LANGUAGE')]) {
    const l = asLang(v)
    if (l && l !== 'c') return l
  }
  const { sysname } = await $.session.machine()
  if (sysname === 'Windows_NT') {
    const r = await $.process
      .run(['powershell', '-NoProfile', '-Command', '(Get-Culture).TwoLetterISOLanguageName'], { timeoutMs: 5000 })
      .catch(() => null)
    const l = r && r.exitCode === 0 ? asLang(r.stdout) : ''
    if (l) return l
  }
  return 'en'
}

let translating = ''
// Makes sure the interface has text in `lang`: built in, kept, or translated now.
async function ensureDict($: EngineInterface, lang: string) {
  if (BUILT_IN[lang]) return update($, dictA, () => null)
  const kept = await $.store.get(`ui:${lang}`)
  if (isDict(kept)) return update($, dictA, () => kept)
  if (translating === lang) return
  translating = lang
  const r = await $.model.complete({
    model: MODEL,
    effort: 'low',
    maxTokens: 2000,
    timeoutMs: 30000,
    schema: { type: 'object', additionalProperties: false, required: KEYS, properties: Object.fromEntries(KEYS.map(k => [k, { type: 'string' }])) },
    prompt: `Translate the values of this JSON object, the labels of a small app's interface, into the language with ISO 639-1 code "${lang}". Keep the keys, keep them short, and keep the "…" where it is. "answerTag" and "fixTag" are one lowercase word each. Reply with the JSON object only.\n\n${JSON.stringify(EN)}`,
  })
  translating = ''
  const dict = r.isAnswered ? safeParse(r.text) : null
  if (!isDict(dict)) return
  await $.store.set(`ui:${lang}`, dict)
  await update($, dictA, () => dict)
}
function isDict(v: unknown): v is Record<string, string> {
  return !!v && typeof v === 'object' && KEYS.every(k => typeof (v as Record<string, unknown>)[k] === 'string')
}

const RULES = `You turn someone's spoken thinking into a clean brief. The point of this tool is that the result is BETTER than what they said: the same information, with the repetition, hesitation, false starts and transcription errors of speech taken out.

Two rules pull in different directions; keep both:
1. Add no new information. Do not decide what something is (an app, a website) unless they said it, and add no features, causes, audiences or details they did not say. If something unnamed matters, ask it as an open question.
2. Rewrite everything. Never copy their sentences. Condense, merge what they said twice into one point, put things in order, and fix obvious transcription mistakes (a word that makes no sense in context, a name misheard). Each fact appears ONCE in the whole result.

How speech works and what to do with it:
- Greetings, filler, tests of the mic, thinking aloud ("bueno", "nada", "a ver si funciona", "eh", "la idea es que") are noise: drop them.
- Changes of mind ("no, mentira", "mejor", "actually"): keep only the final version as the item, status "changed", the old version in "previously". A point they abandon: status "dropped", "previously" set.
- Returning to an earlier point adds detail to that point; it is not a new item.
- A question they ask out loud ("¿cómo hacés que se lleven bien?") is usually part of what they want solved: fold it into "goal" and "prompt" as a request, once. It is not an open question.
- Bracketed markers, whose first word may be in any language: after [answer: ...] (respuesta, resposta, réponse, Antwort…) the words answer that open question (remove it, fold the answer into the items). After [fix: ...] (corregir, corrigir, corriger, korrigieren…) the words say how to change that point (apply it).

Output:
- "title": 2-5 words. "goal": one plain sentence of what they want, no invented action verb.
- "sections": 2-5 sections named by topic (e.g. Producto, Funciones, Tecnología, Diseño, Restricciones). Items are short noun phrases of 2-10 words ("Hecho en Next.js", "Mascota mitad perro, mitad gato"), never "Quiero…" or "Que…". No two items say the same thing.
- "open_questions": at most 3, only decisions they left open that the assistant would need ("¿Hace falta cuenta?"). Often none.
- Colors: a color mentioned gets a "colors" entry on its item {"text": the exact color words as they appear in the item, "hex": "#RRGGBB"}; in "prompt" write the color name then its hex in parentheses. Items with no color: "colors": [].
- "prompt": a brief someone could send to an AI assistant. First line: one sentence saying what it is. Then "- " bullets, one per current point, grouped in a sensible order. If they asked for something to be done, end with that request in one line. No filler, no first person rambling, nothing dropped, no markers, never longer than needed.
- Everything in the speaker's language; "lang" is its ISO 639-1 code. Reuse ids from the previous structure for the same points. Reply with the JSON object only.

Example (Spanish):
They said: "bueno, a ver, quiero hacer una app para mi grupo de running, donde la gente vea los recorridos, eh, que sea nativa iOS y Android, no, mejor web, la mayoría abre el link desde WhatsApp. Los recorridos con mapa. Y que la gente se anote, que se anote a los recorridos digo. Presupuesto cero, ¿cómo hago para que no me cueste nada?"
Good prompt:
"Una web para un grupo de running, que los miembros abren desde un link de WhatsApp.
- Muestra los recorridos, cada uno con un mapa.
- Los miembros se anotan a cada recorrido.
- Presupuesto cero: tiene que ser gratis de hostear.
¿Cómo la hago sin que me cueste nada?"
Good items: Producto: "Web, abierta desde WhatsApp" (changed, previously "App nativa para iOS y Android"); Funciones: "Recorridos con mapa", "Anotarse a cada recorrido"; Restricciones: "Gratis de hostear". open_questions: [].`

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
    // thinking first makes the rewrite much cleaner; it costs a few seconds per update
    effort: 'medium',
    thinking: true,
    maxTokens: 8000,
    timeoutMs: 60000,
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
  const spoken = asLang(parsed.lang)
  if (spoken && spoken !== (await read($, langA))) {
    await update($, langA, () => spoken)
    await $.store.set('lang', spoken)
    void ensureDict($, spoken)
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
    const start = asLang(saved) || (await detectLang($))
    await update($, langA, () => start)
    void ensureDict($, start)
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
    const dict = await read($, dictA)
    const isApplied = await read($, appliedA)
    const t = strings(lang, dict)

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
    const nPoints = items.filter(i => i.status !== 'dropped').length
    const nChanged = items.filter(i => i.status === 'changed').length
    const nDropped = items.filter(i => i.status === 'dropped').length
    const summary = [`${t.points}: ${nPoints}`, nChanged ? `${t.changes}: ${nChanged}` : '', nDropped ? `${t.discarded}: ${nDropped}` : '']
      .filter(Boolean)
      .join(' · ')

    return (
      <Box flexDirection="column" gap={1}>
        <Text>
          <Text color={statusColor} dimColor={!statusColor}>● </Text>
          <Text dimColor>{t[`status_${status}`]}</Text>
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
