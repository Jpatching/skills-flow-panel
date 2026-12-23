import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Flow, Panel, Run, Stage, Step } from '../types'
import { NEW_RUN, advance, moveTo, nextSkills, parseFlow, stepState } from './flow'
import type { StepState } from './flow'
import { change, load } from './runs'
import type { Current } from './runs'

const PANE = 'skills-flow-panel'
const TITLE = "Matt's flow"
const STAGES: Stage[] = ['PLAN', 'BUILD', 'SHIP']
// Theme names, not fixed colours, so they read on a light terminal too.
const DONE = 'success'
const HERE = 'warning'
const NEXT = 'suggestion'
const LATER = 'inactive'
const LOOKS: Record<StepState, { icon: string; color: string }> = {
  done: { icon: '✓', color: DONE },
  skipped: { icon: '–', color: LATER },
  here: { icon: '●', color: HERE },
  next: { icon: '○', color: NEXT },
  later: { icon: '○', color: LATER },
}

const NO_FLOW: Flow = { steps: [], prefix: '' }
const EMPTY: Panel = { isLoaded: false, branch: '', flow: NO_FLOW, run: NEW_RUN }
const panel = atom({ plugin: 'skills-flow-panel', key: 'panel' } as const, EMPTY, { shape: 'panel-3' })

async function readPluginFolder($: EngineInterface, config: string): Promise<string | undefined> {
  const { plugins } = JSON.parse(await $.fs.read(`${config}/plugins/installed_plugins.json`))
  const key = Object.keys(plugins).find(name => name.startsWith('mattpocock-skills@'))

  return key && `${plugins[key][0].installPath}/skills/engineering`
}

/** Matt's flow as installed, so an update to it carries through: the plugin first, then skills copied into a folder. */
async function readFlow($: EngineInterface): Promise<Flow> {
  const home = (await $.env.get('USERPROFILE')) ?? (await $.env.get('HOME'))
  const config = (await $.env.get('CLAUDE_CONFIG_DIR')) ?? `${home}/.claude`
  const plugin = await readPluginFolder($, config).catch(() => undefined)
  const places = [
    // The plugin's full names: a bare /code-review is Claude Code's own command, not Matt's.
    ...(plugin ? [{ folder: plugin, prefix: 'mattpocock-skills:' }] : []),
    { folder: `${await $.session.cwd()}/.claude/skills`, prefix: '' },
    { folder: `${config}/skills`, prefix: '' },
  ]

  for (const { folder, prefix } of places) {
    const steps = parseFlow(await $.fs.read(`${folder}/ask-matt/SKILL.md`).catch(() => ''))
    if (steps.length > 0) {
      return { steps, prefix }
    }
  }

  return NO_FLOW
}

/** The flow as last read, or read now if it hasn't been. */
async function knownFlow($: EngineInterface): Promise<Flow> {
  const { flow } = await read($, panel)

  return flow.steps.length > 0 ? flow : readFlow($)
}

async function show($: EngineInterface, flow: Flow, current: Current) {
  await update($, panel, () => ({ isLoaded: true, flow, ...current }))
}

async function refresh($: EngineInterface) {
  const [flow, current] = await Promise.all([knownFlow($), load($)])
  await show($, flow, current)
}

async function follow($: EngineInterface, edit: (run: Run, steps: Step[]) => Run) {
  const flow = await knownFlow($)
  await show($, flow, await change($, run => edit(run, flow.steps)))
}

/** Puts the skill at the front of the prompt, ahead of anything typed; the person sends it. */
async function fillPrompt($: EngineInterface, { steps, prefix }: Flow, skill: string) {
  const { text } = await $.prompt.read()
  const [command = '', named = ''] = /^\/(?:mattpocock-skills:)?(\S+)\s*/.exec(text) ?? []
  // A step already at the front is swapped for this one; any other text is kept whole.
  const typed = steps.some(step => step.skill === named) ? text.slice(command.length) : text
  const { isFilled } = await $.prompt.fill({ text: `/${prefix}${skill} ${typed}` })
  if (!isFilled) {
    $.ui.toast(`Couldn't fill the prompt. Type /${prefix}${skill}`)
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    await $.command.register({ name: 'flow', description: "Show where you are in Matt's flow" })
    void $.ui.open({ id: PANE, title: TITLE })
    await refresh($)

    return started
  })

  // A turn may have switched branch, or another chat may have moved this one on.
  on('turn.complete', async ($, e, next) => {
    const completed = await next(e)
    await refresh($)

    return completed
  })

  on('command.run', { command: 'flow' }, async $ => {
    await refresh($)
    await $.ui.open({ id: PANE, title: TITLE })

    return { text: 'Flow panel opened.' }
  })

  // Fires for a skill the person types and for one Claude calls.
  on('skill.prompt', async ($, e, next) => {
    const prompt = await next(e)
    await follow($, (run, steps) => advance(run, e.skill, steps))

    return prompt
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Button, Text } = $.ui.resolve(e)
    const { isLoaded, branch, flow, run } = await read($, panel)
    const { steps } = flow
    // `/clear` empties the session's values and raises no session.start: read them again, and the write redraws this.
    if (!isLoaded) {
      // A read that fails is tried again when the turn ends.
      void refresh($).catch(() => undefined)

      return <Text dimColor>{" Finding your place in Matt's flow..."}</Text>
    }

    const drawStep = (step: Step) => {
      const state = stepState(run, steps, step)
      const { icon, color } = LOOKS[state]

      return (
        <Button key={`step-${step.skill}`} plain onPress={() => follow($, now => moveTo(now, step.skill))}>
          <Text color={color} bold={state === 'here'} wrap="truncate-end">
            {`  ${icon} ${step.label}${state === 'here' ? `: ${step.why}` : ''}`}
          </Text>
        </Button>
      )
    }

    const drawStage = (stage: Stage) => {
      const mine = steps.filter(step => step.stage === stage)
      const states = mine.map(step => stepState(run, steps, step))
      const past = states.filter(state => state === 'done').length
      const isHere = states.includes('here')
      const isPast = states.every(state => state === 'done' || state === 'skipped')

      return (
        <Box flexDirection="column">
          <Text>
            <Text bold inverse color={isHere ? HERE : isPast ? DONE : LATER}>{` ${stage} `}</Text>
            <Text dimColor>{`  ${past} of ${mine.length}`}</Text>
          </Text>
          {mine.map(drawStep)}
        </Box>
      )
    }

    return (
      <Box flexDirection="column" paddingX={1}>
        <Text wrap="truncate-end">
          <Text bold>{"MATT'S FLOW"}</Text>
          {branch && <Text dimColor>{` · ${branch}`}</Text>}
        </Text>
        {nextSkills(run, steps).map(({ skill, label }) => (
          <Button key={`next-${skill}`} label={label} variant="primary" onPress={() => fillPrompt($, flow, skill)} />
        ))}
        {run.sideTrip && <Text color={NEXT}>{`↪ Side trip: /${run.sideTrip}`}</Text>}
        {steps.length === 0 && (
          <Text color={HERE}>{"Can't read Matt's flow. It comes from the ask-matt skill in mattpocock/skills: is that installed?"}</Text>
        )}
        {steps.length > 0 && (
          <Box flexDirection="column" marginTop={1}>
            {STAGES.map(drawStage)}
          </Box>
        )}
      </Box>
    )
  })
}
