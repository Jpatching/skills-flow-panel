import { describe, expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On } from 'claude-code'

const PANE = {
  plugin: 'skills-flow-panel',
  component: 'Pane',
  requestId: 'skills-flow-panel',
  surface: 'terminal',
  props: {
    title: "Matt's flow",
    isFocused: false,
    bodyColumns: 40,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 30 },
    view: {},
  },
} as const

// The shape of the real ask-matt: steps in bold, side trips and asides mixed in, other sections after it.
const ASK_MATT = `# Ask Matt
## The main flow: idea → ship
1. **\`/grill-with-docs\`** sharpens the idea. (Or \`/grill-me\`.)
2. If a question needs a runnable answer:
   - **\`/handoff\`** out, **\`/prototype\`**, **\`/handoff\`** back
3. Multi-session? **\`/to-spec\`**, then **\`/to-tickets\`**
   - **\`/implement\`** per ticket, **\`/clear\`ing context between each one**
   - **\`/implement-spec\`** for the whole spec
   Built by **\`/tdd\`**, closed by **\`/code-review\`**. **\`/pr\`** shapes the body.
4. **\`/retro\`** closes the loop.
### Context hygiene
Run **\`/compact\`**.
## On-ramps
- **\`/triage\`**
`

const START = 1_000_000
type World = {
  askMatt?: string | null
  branch?: string
  stored?: Record<string, unknown>
  isRepo?: boolean
  /** Where `npx skills` has copied ask-matt, if anywhere. */
  copiedTo?: string
  /** A cloud session: no list of installed plugins, only these folders under plugins/synced/account, by plugin name. */
  synced?: Record<string, string>
  /** Whether anything on screen draws the panel. */
  isPlaced?: boolean
}

// Stands for the engine beneath the mod: the installed skill, git, the clock and the stored runs.
const world = (on: On, given: World = {}) => {
  const { askMatt = ASK_MATT, branch = 'my-branch', stored = {}, isRepo = true, copiedTo, synced, isPlaced = true } = given
  // `createdAt` is when each branch was cut, in seconds, as git's reflog tells it.
  const now = { branch, createdAt: {} as Record<string, number>, clock: mock.clock(on, { now: START * 1000 }) }
  mock.env(on, { USERPROFILE: 'C:\\Users\\me' })
  mock.store(on, stored)
  on('command.register', () => ({ value: { command: 'flow' } }))
  on('ui.open', () => ({ value: isPlaced ? { isPlaced } : { isPlaced, reason: 'no-surface' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.cwd', () => ({ value: 'C:\\code\\app' }))
  on('skill.prompt', (_, e) => ({ text: e.text }))
  on('fs.read', (_, e) => {
    if (e.path.endsWith('installed_plugins.json') && !synced) {
      return { value: JSON.stringify({ plugins: { 'mattpocock-skills@mattpocock': [{ installPath: 'C:\\matt\\9.9' }] } }) }
    }
    // Only Windows takes C:\ as a full path: elsewhere the engine puts the working folder in front, so match the end.
    const path = e.path.replaceAll('\\', '/')
    const [, folder = '', file = ''] = /plugins\/synced\/account\/([^/]+)\/(.+)$/.exec(path) ?? []
    const name = synced?.[folder]
    if (name && file === '.claude-plugin/plugin.json') {
      return { value: JSON.stringify({ name }) }
    }
    if (name === 'mattpocock-skills' && askMatt !== null && file === 'skills/engineering/ask-matt/SKILL.md') {
      return { value: askMatt }
    }
    if (askMatt !== null && path.endsWith('C:/matt/9.9/skills/engineering/ask-matt/SKILL.md')) {
      return { value: askMatt }
    }
    if (copiedTo && path.endsWith(`${copiedTo}/ask-matt/SKILL.md`)) {
      return { value: ASK_MATT }
    }
    throw new Error(`no such file: ${e.path}`)
  })
  on('fs.list', (_, e) => {
    const entry = (name: string, kind: 'dir' | 'file') => ({ name, kind, size: 0, mtimeMs: 0, isLink: false })
    const path = (e.path ?? '').replaceAll('\\', '/')
    if (synced && path.endsWith('/plugins/synced')) {
      return { value: [entry('.bucket-account', 'file'), entry('account', 'dir')] }
    }
    if (synced && path.endsWith('/plugins/synced/account')) {
      return { value: [entry('manifest.json', 'file'), ...Object.keys(synced).map(name => entry(name, 'dir'))] }
    }
    throw new Error(`no such folder: ${e.path}`)
  })
  on('process.run', (_, e) => {
    const [, command = '', flag = ''] = e.argv
    const cutAt = now.createdAt[e.argv.at(-1) ?? '']
    const answers: Record<string, string> = {
      'rev-parse': 'C:/code/app/.git',
      branch: flag === '--show-current' ? now.branch : '',
      reflog: cutAt ? `${now.branch}@{${cutAt + 50}}\n${now.branch}@{${cutAt}}` : '',
    }

    return {
      value: {
        exitCode: isRepo ? 0 : 128,
        stdout: isRepo ? `${answers[command]}\n` : '',
        stderr: '',
        isStdoutTruncated: false,
        isStderrTruncated: false,
      },
    }
  })

  return now
}

// Stands for the prompt box: what is typed in it, and whether anything was sent.
const promptBox = (on: On, text = '') => {
  const box = { text, isSent: false }
  on('prompt.read', () => ({ value: { text: box.text, cursor: box.text.length } }))
  on('prompt.fill', (_, e) => {
    box.text = e.text

    return { isFilled: true }
  })
  on('prompt.submit', (_, e) => {
    box.isSent = true

    return { text: e.text }
  })

  return box
}

const start = ($: Engine) =>
  $.session.start({ cwd: 'C:\\code\\app', surface: 'terminal', isInteractive: true })
const run = ($: Engine, skill: string) => $.skill.prompt({ skill, text: '' })
const screen = async ($: Engine) => {
  const ui = await $.ui.mount(PANE)
  const step = async (skill: string) => (await ui.find({ key: `step-${skill}` }))?.text?.trim()

  return { ui, step }
}

describe('following skills', () => {
  test('nothing run yet: every step waits', async ($, on) => {
    world(on)
    await start($)
    const { step } = await screen($)

    expect(await step('grill-with-docs')).toBe('○ Grill')
    expect(await step('retro')).toBe('○ Retro')
  })

  test('each skill moves you on, typed or called by Claude, and skipped steps are not ticked', async ($, on) => {
    world(on)
    await start($)
    const { step } = await screen($)

    await run($, 'mattpocock-skills:grill-with-docs')
    expect(await step('grill-with-docs')).toBe('● Grill: sharpen the idea')

    await run($, 'tdd')
    expect(await step('grill-with-docs')).toBe('✓ Grill')
    expect(await step('to-spec')).toBe('– Spec')
    expect(await step('implement')).toBe('● Implement: test-first')
    expect(await step('code-review')).toBe('○ Review')
  })

  test('grilling counts as Grill only when no step is active', async ($, on) => {
    world(on)
    await start($)
    const { step } = await screen($)

    await run($, 'grilling')
    expect(await step('grill-with-docs')).toBe('● Grill: sharpen the idea')

    await run($, 'retro')
    await run($, 'grilling')
    expect(await step('retro')).toBe('● Retro: improve the setup')
  })

  test('grilling inside a side trip is not the Grill step', async ($, on) => {
    world(on)
    await start($)
    const { step } = await screen($)
    await run($, 'triage')
    await run($, 'grilling')

    expect(await step('grill-with-docs')).toBe('○ Grill')
  })

  test("another plugin's skill of the same name does not move you", async ($, on) => {
    world(on)
    await start($)
    const { step } = await screen($)
    await run($, 'to-spec')
    await run($, 'elsewhere:pr')

    expect(await step('to-spec')).toBe('● Spec: what we agreed')
  })

  test('a side trip shows without moving your place, and other skills change nothing', async ($, on) => {
    world(on)
    await start($)
    await run($, 'grill-with-docs')
    await run($, 'prototype')
    await run($, 'dataviz')
    const { ui, step } = await screen($)

    expect(await step('grill-with-docs')).toBe('● Grill: sharpen the idea')
    expect((await ui.find({ type: 'Text', text: /Side trip/ }))?.text).toBe('↪ Side trip: /prototype')
  })
})

describe("reading Matt's flow", () => {
  test("the steps are in Matt's order, without side trips or skills that share a step", async ($, on) => {
    world(on)
    await start($)
    const { ui } = await screen($)
    const labels = (await ui.findAll({ type: 'Button' }))
      .filter(button => button.key?.startsWith('step-'))
      .map(button => button.text?.trim())

    expect(labels).toEqual(['○ Grill', '○ Spec', '○ Tickets', '○ Implement', '○ Review', '○ PR', '○ Retro'])
  })

  test('a step this mod has no label for shows by its own name', async ($, on) => {
    world(on, { askMatt: ASK_MATT.replace('**`/to-tickets`**', '**`/to-tickets`** then **`/to-plan`**') })
    await start($)

    expect(await (await screen($)).step('to-plan')).toBe('○ /to-plan')
  })

  for (const copiedTo of ['C:/code/app/.claude/skills', 'C:/Users/me/.claude/skills']) {
    test(`finds skills copied to ${copiedTo}, and uses their short names`, async ($, on) => {
      world(on, { askMatt: null, copiedTo })
      const box = promptBox(on, '/to-spec for reminders')
      await start($)
      const { ui, step } = await screen($)
      await run($, 'to-spec')
      expect(await step('to-spec')).toBe('● Spec: what we agreed')

      await ui.press({ key: 'next-to-tickets' })
      expect(box.text).toBe('/to-tickets for reminders')
    })
  }

  test('finds the plugin in a cloud session, and uses its full names', async ($, on) => {
    world(on, { synced: { broken: '', other: 'another-plugin', '58da-2c13': 'mattpocock-skills' } })
    const box = promptBox(on)
    await start($)
    const { ui, step } = await screen($)
    await run($, 'mattpocock-skills:to-spec')
    expect(await step('to-spec')).toBe('● Spec: what we agreed')

    await ui.press({ key: 'next-to-tickets' })
    expect(box.text).toBe('/mattpocock-skills:to-tickets ')
  })

  test("says so in a cloud session without Matt's plugin", async ($, on) => {
    world(on, { synced: { other: 'another-plugin' } })
    await start($)
    const { ui } = await screen($)

    expect(await ui.find({ type: 'Text', text: /Can't read Matt's flow/ })).toBeDefined()
  })

  test('a stage with no steps is left out', async ($, on) => {
    world(on, { askMatt: ASK_MATT.replace(' **`/pr`** shapes the body.', '').replace('4. **`/retro`** closes the loop.\n', '') })
    await start($)
    const { ui } = await screen($)

    expect(await ui.find({ type: 'Text', text: /BUILD/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /SHIP/ })).toBeUndefined()
  })

  test('says so when the flow cannot be read', async ($, on) => {
    world(on, { askMatt: null })
    await start($)
    const { ui } = await screen($)

    expect(await ui.find({ type: 'Text', text: /Can't read Matt's flow/ })).toBeDefined()
  })
})

const at = (place: string, seen = [place]) => ({ place, seen, sideTrip: null, startedAt: START * 1000 })
const key = (branch: string) => `C:/code/app/.git|${branch}`

describe('remembering your place', () => {
  test('a new chat on the same branch picks up where you were', async ($, on) => {
    world(on, { stored: { [key('my-branch')]: at('to-spec', ['grill-with-docs', 'to-spec']) } })
    await start($)
    const { step } = await screen($)

    expect(await step('grill-with-docs')).toBe('✓ Grill')
    expect(await step('to-spec')).toBe('● Spec: what we agreed')
  })

  // `/clear` empties the session's values and raises no session.start, so the panel is on its own.
  test('after /clear the panel finds your place again by itself', async ($, on) => {
    const { clock } = world(on, { stored: { [key('my-branch')]: at('to-spec') } })
    const { step } = await screen($)
    await clock.settle()

    expect(await step('to-spec')).toBe('● Spec: what we agreed')
  })

  test('after /clear a skill still moves you on', async ($, on) => {
    world(on, { stored: { [key('my-branch')]: at('to-spec') } })
    await run($, 'to-tickets')
    const { step } = await screen($)

    expect(await step('to-tickets')).toBe('● Tickets: small jobs')
  })

  test('each branch has its own place', async ($, on) => {
    const now = world(on, { stored: { [key('other')]: at('retro') } })
    await start($)
    const { step } = await screen($)
    await run($, 'to-tickets')
    expect(await step('to-tickets')).toBe('● Tickets: small jobs')

    now.branch = 'other'
    await start($)
    expect(await step('retro')).toBe('● Retro: improve the setup')
  })

  test('a branch cut from main takes over the run started there', async ($, on) => {
    const now = world(on, { branch: 'main' })
    await start($)
    const { step } = await screen($)
    await run($, 'grill-with-docs')

    now.branch = 'feat/new'
    now.createdAt['feat/new'] = START + 60
    await run($, 'implement')
    expect(await step('grill-with-docs')).toBe('✓ Grill')
    expect(await step('implement')).toBe('● Implement: test-first')

    now.branch = 'main'
    await start($)
    expect(await step('grill-with-docs')).toBe('○ Grill')
  })

  test('grilling a new idea on a branch leaves the run on main alone', async ($, on) => {
    const now = world(on, { stored: { [key('main')]: at('grill-with-docs') } })
    now.createdAt['my-branch'] = START + 60
    await now.clock.advance(120_000)
    await start($)
    const { step } = await screen($)
    await run($, 'grill-with-docs')

    now.branch = 'main'
    await start($)
    expect(await step('grill-with-docs')).toBe('● Grill: sharpen the idea')
  })

  test('a branch older than the run on main does not take it', async ($, on) => {
    const now = world(on, { stored: { [key('main')]: at('grill-with-docs') } })
    now.createdAt['my-branch'] = START - 60
    await start($)
    const { step } = await screen($)
    expect(await step('grill-with-docs')).toBe('○ Grill')

    await run($, 'code-review')
    now.branch = 'main'
    await start($)
    expect(await step('grill-with-docs')).toBe('● Grill: sharpen the idea')
  })

  test('with no branch checked out, the run on main is left alone', async ($, on) => {
    const now = world(on, { branch: '', stored: { [key('main')]: at('grill-with-docs') } })
    await start($)
    const { step } = await screen($)
    await run($, 'implement')
    expect(await step('grill-with-docs')).toBe('– Grill')

    now.branch = 'main'
    await start($)
    expect(await step('grill-with-docs')).toBe('● Grill: sharpen the idea')
  })

  test('a folder outside git keeps its place too', async ($, on) => {
    world(on, { isRepo: false })
    await start($)
    const { step } = await screen($)
    await run($, 'to-spec')
    await start($)

    expect(await step('to-spec')).toBe('● Spec: what we agreed')
  })

  test('two chats moving at once both count', async ($, on) => {
    world(on)
    await start($)
    const { step } = await screen($)
    await run($, 'grill-with-docs')
    await Promise.all([run($, 'to-spec'), run($, 'to-tickets')])
    await run($, 'implement')

    expect(await step('to-spec')).toBe('✓ Spec')
    expect(await step('to-tickets')).toBe('✓ Tickets')
  })
})

describe('moving on', () => {
  test('Next puts the skill in the prompt and does not send it', async ($, on) => {
    world(on, { stored: { [key('my-branch')]: at('to-spec') } })
    const box = promptBox(on)
    await start($)
    const { ui } = await screen($)

    await ui.press({ key: 'next-to-tickets' })
    expect(box).toEqual({ text: '/mattpocock-skills:to-tickets ', isSent: false })
  })

  test('Next keeps what you had typed', async ($, on) => {
    world(on, { stored: { [key('my-branch')]: at('to-spec') } })
    const box = promptBox(on, 'keep them small')
    await start($)
    const { ui } = await screen($)

    await ui.press({ key: 'next-to-tickets' })
    await ui.press({ key: 'next-to-tickets' })
    expect(box.text).toBe('/mattpocock-skills:to-tickets keep them small')
  })

  for (const draft of ['/etc/hosts is wrong', '/grill-me about this', 'line one\nline two']) {
    test(`Next keeps a draft of ${JSON.stringify(draft)} whole`, async ($, on) => {
      world(on, { stored: { [key('my-branch')]: at('to-spec') } })
      const box = promptBox(on, draft)
      await start($)
      const { ui } = await screen($)

      await ui.press({ key: 'next-to-tickets' })
      expect(box.text).toBe(`/mattpocock-skills:to-tickets ${draft}`)
    })
  }

  test('after Grill you can go the big way or the small way', async ($, on) => {
    world(on, { stored: { [key('my-branch')]: at('grill-with-docs') } })
    await start($)
    const { ui } = await screen($)

    expect((await ui.find({ key: 'next-to-spec' }))?.text).toMatch(/Big job: \/to-spec/)
    expect((await ui.find({ key: 'next-implement' }))?.text).toMatch(/Small job: \/implement/)
  })

  test('before the first step and after the last, Next is Grill', async ($, on) => {
    world(on)
    await start($)
    const { ui } = await screen($)
    expect((await ui.find({ key: 'next-grill-with-docs' }))?.text).toMatch(/Next: \/grill-with-docs/)

    await run($, 'retro')
    expect((await ui.find({ key: 'next-grill-with-docs' }))?.text).toMatch(/New idea: \/grill-with-docs/)
  })

  test('clicking a step corrects where you are, and it sticks', async ($, on) => {
    world(on)
    await start($)
    const { ui, step } = await screen($)

    await ui.press({ key: 'step-code-review' })
    await start($)
    expect(await step('code-review')).toBe('● Review: standards and spec')
  })
})

describe('the /flow command', () => {
  const flow = async ($: Engine) =>
    (await $.command.run({ command: 'flow', args: '' } as Parameters<Engine['command']['run']>[0]))?.text

  test('opens the panel', async ($, on) => {
    world(on)
    await start($)

    expect(await flow($)).toBe('Flow panel opened.')
  })

  test('answers in text where no panel is drawn', async ($, on) => {
    world(on, { isPlaced: false })
    await start($)
    await run($, 'grill-with-docs')
    await run($, 'to-tickets')
    await run($, 'prototype')

    expect(await flow($)).toBe(
      [
        "Matt's flow · my-branch",
        '',
        '✓ Grill',
        '– Spec',
        '● Tickets: small jobs',
        '○ Implement',
        '○ Review',
        '○ PR',
        '○ Retro',
        '',
        '↪ Side trip: /prototype',
        'Next: /mattpocock-skills:implement',
      ].join('\n'),
    )
  })

  test('says in text that the flow cannot be read', async ($, on) => {
    world(on, { isPlaced: false, askMatt: null })
    await start($)

    expect(await flow($)).toMatch(/Can't read Matt's flow/)
  })
})
