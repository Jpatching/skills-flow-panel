// The rules of Matt's flow, with no drawing and no engine calls. The order comes from the installed ask-matt skill;
// ours are the labels, which skills share a step, which are side trips, and the shortcut from Grill to Implement.
import type { Run, Stage, Step } from '../types'

const LABELS: Record<string, Omit<Step, 'skill'>> = {
  'grill-with-docs': { label: 'Grill', why: 'sharpen the idea', stage: 'PLAN' },
  'to-spec': { label: 'Spec', why: 'what we agreed', stage: 'PLAN' },
  'to-tickets': { label: 'Tickets', why: 'small jobs', stage: 'PLAN' },
  implement: { label: 'Implement', why: 'test-first', stage: 'BUILD' },
  'code-review': { label: 'Review', why: 'standards and spec', stage: 'BUILD' },
  pr: { label: 'PR', why: 'show the change', stage: 'SHIP' },
  retro: { label: 'Retro', why: 'improve the setup', stage: 'SHIP' },
}
const SHARES_STEP: Record<string, string> = { 'implement-spec': 'implement', tdd: 'implement' }
const SIDE_TRIPS = ['prototype', 'handoff', 'diagnosing-bugs', 'triage', 'wayfinder']

export const NEW_RUN: Run = { place: null, seen: [], sideTrip: null, startedAt: 0 }

/** The main line's steps in Matt's order, or none when the section isn't there. */
export const parseFlow = (askMatt: string): Step[] => {
  const section = /^## The main flow.*$([\s\S]*?)(?=^#{2,3} |(?![\s\S]))/m.exec(askMatt)?.[1] ?? ''
  const named = [...section.matchAll(/\*\*`\/([a-z][a-z-]*)`\*\*/g)].map(match => match[1] ?? '')
  const skills = [...new Set(named)].filter(skill => !(skill in SHARES_STEP) && !SIDE_TRIPS.includes(skill))
  let stage: Stage = 'PLAN'

  return skills.map(skill => {
    const known = LABELS[skill] ?? { label: `/${skill}`, why: 'new in the flow', stage }
    stage = known.stage

    return { skill, ...known }
  })
}

export const moveTo = (run: Run, place: string): Run => ({
  ...run,
  place,
  seen: [...new Set([...run.seen, place])],
  sideTrip: null,
})

/** The run after a skill has started; the same run when the skill isn't part of the flow. */
export const advance = (run: Run, name: string, steps: Step[]): Run => {
  // Another plugin's skill keeps its prefix, so its `pr` is not taken for Matt's.
  const skill = name.replace(/^mattpocock-skills:/, '')
  const first = steps[0]?.skill
  // Other skills grill too, so on its own it counts only when nothing else is going on.
  const isIdle = run.place === null && run.sideTrip === null

  if (first && (skill === first || (skill === 'grilling' && isIdle))) {
    return moveTo(NEW_RUN, first)
  }
  if (SIDE_TRIPS.includes(skill)) {
    return { ...run, sideTrip: skill }
  }
  const step = SHARES_STEP[skill] ?? skill

  return steps.some(one => one.skill === step) ? moveTo(run, step) : run
}

export type StepState = 'done' | 'skipped' | 'here' | 'next' | 'later'

export const stepState = (run: Run, steps: Step[], step: Step): StepState => {
  const here = steps.findIndex(one => one.skill === run.place)
  const i = steps.indexOf(step)

  if (i < here) {
    return run.seen.includes(step.skill) ? 'done' : 'skipped'
  }

  return i === here ? 'here' : i === here + 1 ? 'next' : 'later'
}

/** The skills worth running next, each with the words for its button. */
export const nextSkills = (run: Run, steps: Step[]): { skill: string; label: string }[] => {
  const here = steps.findIndex(step => step.skill === run.place)
  const first = steps[0]
  const following = steps[here + 1]
  const canSkipSpec = here === 0 && following?.skill === 'to-spec' && steps.some(step => step.skill === 'implement')

  if (canSkipSpec) {
    return [
      { skill: 'to-spec', label: 'Big job: /to-spec' },
      { skill: 'implement', label: 'Small job: /implement' },
    ]
  }
  if (following) {
    return [{ skill: following.skill, label: `Next: /${following.skill}` }]
  }

  return first ? [{ skill: first.skill, label: `New idea: /${first.skill}` }] : []
}
