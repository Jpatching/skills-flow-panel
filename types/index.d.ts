export type Stage = 'PLAN' | 'BUILD' | 'SHIP'

export type Step = { skill: string; label: string; why: string; stage: Stage }

/** One piece of work going through the flow. */
export type Run = {
  /** The skill of the step you are on; null before the first. */
  place: string | null
  /** Steps whose skill has run, so a skipped one is not ticked. */
  seen: string[]
  /** A skill off the main line, until the next step. */
  sideTrip: string | null
  /** When it began, in milliseconds; 0 until it is saved. */
  startedAt: number
}

/** Matt's flow as installed here. `prefix` goes before a skill's name to call it. */
export type Flow = { steps: Step[]; prefix: string }

/** What the panel draws. `isLoaded` is false until it has been read, and again after a `/clear`. */
export type Panel = { isLoaded: boolean; branch: string; flow: Flow; run: Run }

declare module 'claude-code' {
  interface PluginState {
    'skills-flow-panel': { panel: Shaped<Panel> }
  }
}
