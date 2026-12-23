// Each run, kept per repo and branch in the mod's own store, which every chat shares.
import type { EngineInterface } from 'claude-code'

import type { Run } from '../types'
import { NEW_RUN } from './flow'

const TRUNKS = ['main', 'master']

/** `branch` is empty when none is checked out, and outside git. */
type Where = { repo: string; branch: string }
type Stored = { run?: Run; version: number }
export type Current = { branch: string; run: Run }

const keyOf = ({ repo, branch }: Where) => `${repo}|${branch}`

/** What git prints, or nothing where it fails or isn't installed. */
async function git($: EngineInterface, args: string[]): Promise<string> {
  try {
    const { exitCode, stdout } = await $.process.run(['git', ...args])

    return exitCode === 0 ? stdout.trim() : ''
  } catch {
    return ''
  }
}

/** The shared git folder, so every worktree of a repo counts as that repo; outside git, the folder itself. */
async function locate($: EngineInterface): Promise<Where> {
  const [repo, branch] = await Promise.all([
    git($, ['rev-parse', '--path-format=absolute', '--git-common-dir']),
    git($, ['branch', '--show-current']),
  ])

  return repo ? { repo, branch } : { repo: await $.session.cwd(), branch: '' }
}

async function readStored($: EngineInterface, key: string): Promise<Stored> {
  const { value, version } = await $.store.get(key, { isVersioned: true })

  return { run: value as Run | undefined, version }
}

/** The run started on main, when this branch was cut after it: a new branch carries that run on. */
async function findCarriedOn($: EngineInterface, where: Where) {
  if (!where.branch || TRUNKS.includes(where.branch)) {
    return undefined
  }
  for (const trunk of TRUNKS) {
    const key = keyOf({ ...where, branch: trunk })
    const { run, version } = await readStored($, key)
    if (run) {
      const moves = await git($, ['reflog', 'show', '--date=unix', '--format=%gd', where.branch])
      const cutAt = Number(/@\{(\d+)\}\s*$/.exec(moves)?.[1] ?? 0)

      return cutAt >= Math.floor(run.startedAt / 1000) ? { run, key, version } : undefined
    }
  }

  return undefined
}

export async function load($: EngineInterface): Promise<Current> {
  const where = await locate($)
  const own = await readStored($, keyOf(where))

  return { branch: where.branch, run: own.run ?? (await findCarriedOn($, where))?.run ?? NEW_RUN }
}

/** Changes this branch's run. Another chat may write in between, so a write that lost is worked out again. */
export async function change($: EngineInterface, edit: (run: Run) => Run): Promise<Current> {
  const where = await locate($)
  const key = keyOf(where)

  for (let attempt = 0; attempt < 10; attempt += 1) {
    const own = await readStored($, key)
    const carriedOn = own.run ? undefined : await findCarriedOn($, where)
    const before = own.run ?? carriedOn?.run ?? NEW_RUN
    const edited = edit(before)
    if (edited === before) {
      return { branch: where.branch, run: before }
    }
    const run = { ...edited, startedAt: edited.startedAt || (await $.clock.now()) }
    const { isSet } = await $.store.set(key, run, { ifVersion: own.version })
    if (isSet) {
      // The run has moved here, so main is free for the next idea. A new idea started here leaves main's alone.
      if (carriedOn?.run.startedAt === run.startedAt) {
        await $.store.delete(carriedOn.key, { ifVersion: carriedOn.version })
      }

      return { branch: where.branch, run }
    }
  }
  throw new Error('the flow panel could not save your place')
}
