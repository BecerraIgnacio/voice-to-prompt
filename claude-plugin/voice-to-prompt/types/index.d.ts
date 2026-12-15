export type Color = { text: string; hex: string }
export type Item = {
  id: string
  text: string
  status: 'current' | 'changed' | 'dropped'
  previously: string | null
  colors: Color[]
}
export type Section = { heading: string; items: Item[] }
export type Question = { id: string; text: string }
export type Structure = {
  lang: string
  title: string
  goal: string
  sections: Section[]
  open_questions: Question[]
  prompt: string
}
export type Status = 'idle' | 'structuring' | 'synced' | 'error' | 'sent'

declare module 'claude-code' {
  interface PluginState {
    'voice-to-prompt': {
      raw: string
      structure: Shaped<Structure | null>
      status: Status
      lang: string
      isApplied: boolean
      isRawOpen: boolean
      dict: Shaped<Record<string, string> | null>
    }
  }
}
