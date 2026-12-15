import { expect, mock, test } from 'claude-code/testing'

const PANE = {
  plugin: 'voice-to-prompt',
  component: 'Pane',
  requestId: 'voice-to-prompt',
  props: { title: 'voice → prompt', isFocused: false, bodyColumns: 48, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
} as const

const REPLY = {
  lang: 'es',
  title: 'Landing de la veterinaria',
  goal: 'Una landing con fondo azul marino.',
  sections: [{ heading: 'Diseño', items: [
    { id: 'p1', text: 'Fondo azul marino', status: 'current', previously: null, colors: [{ text: 'azul marino', hex: '#1F2A44' }] },
    { id: 'p2', text: 'Botones verdes', status: 'changed', previously: 'Botones naranjas', colors: [] },
  ] }],
  open_questions: [{ id: 'q1', text: '¿Qué secciones lleva?' }],
  prompt: 'Hacé una landing con fondo azul marino (#1F2A44) y botones verdes.',
}

test('dictation in the box becomes a structure; Use swaps in the prompt; Back restores the words', async ($, on) => {
  const clock = mock.clock(on)
  mock.store(on)
  let box = ''
  const fills: { text: string; mode?: string }[] = []
  const asks: string[] = []
  on('command.register', () => ({ value: { command: 'voice-to-prompt' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('prompt.read', () => ({ value: { text: box, cursor: box.length } }))
  on('prompt.fill', (_, e) => {
    fills.push({ text: e.text, mode: e.mode })
    box = e.mode === 'append' ? box + e.text : e.text
    return { isFilled: true, text: box, cursor: box.length }
  })
  on('model.complete', (_, e) => {
    asks.push(String(e.prompt))
    return { value: { isAnswered: true, text: JSON.stringify(REPLY), usage: { input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 }, model: 'claude-haiku-5-5' } }
  })
  on('ui.copy', () => ({ value: { isCopied: true } }))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  // the person dictates; nothing is sent while they keep talking
  const said = 'hola hola, quiero una landing con fondo azul marino y botones naranjas, no mejor verdes'
  box = said
  await clock.advance(700)
  expect(asks.length).toBe(0)
  await clock.advance(2000)
  expect(asks.length).toBe(1)
  expect(asks[0]).toContain(said)

  for (const surface of ['terminal', 'vscode', 'mobile'] as const) {
    const other = await $.ui.mount({ ...PANE, surface })
    expect((await other.find({ type: 'Text', text: /Landing de la veterinaria/ }))?.text).toBe('Landing de la veterinaria')
    await other.unmount()
  }
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /Landing de la veterinaria/ }))?.text).toBe('Landing de la veterinaria')
  expect(await ui.find({ type: 'Text', text: /Lo que querés decir/i })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /Botones naranjas/ })).toBeTruthy()

  expect((await ui.find({ type: 'Text', text: /2 puntos/ }))?.text).toContain('2 puntos · 1 cambió')
  expect((await ui.find({ type: 'Button', key: 'raw' }))?.text).toBe('más')
  await $.ui.press({ plugin: 'voice-to-prompt', key: 'raw' })
  expect((await ui.find({ type: 'Button', key: 'raw' }))?.text).toBe('menos')

  // Use this prompt: the box gets the clean prompt
  await $.ui.press({ plugin: 'voice-to-prompt', key: 'use' })
  expect(box).toBe(REPLY.prompt)
  await clock.advance(3000)
  expect(asks.length).toBe(1) // the swapped-in prompt is not structured again

  // more speech after it is added to the original words, not to the prompt
  box = REPLY.prompt + ' y que tenga un mapa'
  await clock.advance(700)
  await clock.advance(2000)
  expect(asks.length).toBe(2)
  expect(asks[1]).toContain(said + '\ny que tenga un mapa')

  // Back to original: the person's exact words come back
  await $.ui.press({ plugin: 'voice-to-prompt', key: 'back' })
  expect(box).toBe(said + '\ny que tenga un mapa')

  // Answer adds a marker to dictate after
  await $.ui.press({ plugin: 'voice-to-prompt', key: 'answer-q1' })
  expect(fills.at(-1)).toEqual({ text: '\n[respuesta: ¿Qué secciones lleva?] ', mode: 'append' })
  await ui.unmount()
})

test('a sent prompt starts the next idea fresh', async ($, on) => {
  const clock = mock.clock(on)
  mock.store(on)
  let box = ''
  const asks: string[] = []
  on('command.register', () => ({ value: { command: 'voice-to-prompt' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('prompt.read', () => ({ value: { text: box, cursor: box.length } }))
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('model.complete', (_, e) => {
    asks.push(String(e.prompt))
    return { value: { isAnswered: true, text: JSON.stringify(REPLY), usage: { input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 }, model: 'claude-haiku-5-5' } }
  })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  box = 'una idea con varias palabras acá'
  await clock.advance(700); await clock.advance(2000)
  box = 'una idea con varias palabras acá y otra cosa más'
  await clock.advance(700); await clock.advance(2000)
  expect(asks[1]).toContain('Previous structure')
  await $.prompt.submit({ text: box } as Parameters<typeof $.prompt.submit>[0])
  box = 'tema nuevo con varias palabras distintas'
  await clock.advance(700); await clock.advance(2000)
  expect(asks.at(-1)).not.toContain('Previous structure')
})
