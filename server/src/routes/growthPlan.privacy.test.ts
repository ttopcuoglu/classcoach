// The PD Plan (2026-12-08): a teacher's Growth Plan is theirs. A supervisor
// sees only the goals a teacher shared with them, while they are still that
// teacher's supervisor, and never Wivoza's drafts or where a goal came from.
// The school's PD Plan is counts only, never a name, and only for admins.
// Run against a throwaway in-memory Postgres (PGlite), the same harness as
// selfEvalShares.privacy.test.ts. Nothing here calls Anthropic.

import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { after, before, test } from 'node:test'

// Before anything can load server/.env (which points at production).
process.env.DATABASE_URL = 'postgresql://nobody@127.0.0.1:1/none'
process.env.STRIPE_SECRET_KEY ??= 'sk_test_privacy_dummy'
process.env.JWT_SECRET ??= 'privacy-test-only'
process.env.DATABASE_POOL_MAX = '1'
process.env.ANTHROPIC_API_KEY ??= 'privacy-test-only'

const SERVER_SRC = join(import.meta.dirname, '..')
const DRAFT_MARKER = 'WIVOZA-DRAFT-NEVER-SHARED'

type Ids = { org: string; teacher: string; supervisor: string; otherSupervisor: string; principal: string; outsider: string; t2: string; t3: string }
let ctx: { base: string; stop: () => Promise<void>; ids: Ids } | null = null
let skipReason: string | null = null

function report(levels: Record<string, number>) {
  return {
    version: 1, generatedAt: '', frameworkName: 'Danielson Framework for Teaching (2022)', about: '', planVsLesson: null, planning: null,
    comments: null, recordingMissing: false, combined: true, confirmed: Object.keys(levels),
    components: Object.entries(levels).map(([code, level]) => ({
      code, name: `Component ${code}`, domain: 'Domain 3', suggestedLevel: level, level, reason: 'One thing to try: wait.',
      observed: null, notes: [], recording: [], disagreement: null, nextStep: null,
    })),
  }
}

before(async () => {
  let PGlite: typeof import('@electric-sql/pglite').PGlite
  let PGLiteSocketServer: typeof import('@electric-sql/pglite-socket').PGLiteSocketServer
  try {
    ;({ PGlite } = await import('@electric-sql/pglite'))
    ;({ PGLiteSocketServer } = await import('@electric-sql/pglite-socket'))
  } catch {
    skipReason = 'PGlite is not installed here'
    return
  }

  const db = await PGlite.create()
  const dir = join(SERVER_SRC, '..', 'prisma', 'migrations')
  for (const name of readdirSync(dir).filter((n) => /^\d{14}_/.test(n)).sort()) {
    await db.exec(readFileSync(join(dir, name, 'migration.sql'), 'utf8'))
  }
  const port = 57000 + Math.floor(Math.random() * 1000)
  const socket = new PGLiteSocketServer({ db, port, host: '127.0.0.1' })
  await socket.start()
  try {
    process.env.DATABASE_URL = `postgresql://postgres:postgres@127.0.0.1:${port}/postgres?sslmode=disable`
    assert.match(process.env.DATABASE_URL, /@127\.0\.0\.1:/, 'this test only ever runs against a local throwaway database')

    const express = (await import('express')).default
    const { prisma } = await import('../lib/prisma.ts')
    const { adminRouter } = await import('./admin.ts')
    const { growthPlanRouter } = await import('./growthPlan.ts')
    const { myTeachersRouter } = await import('./myTeachers.ts')
    const { observationsRouter } = await import('./observations.ts')

    const org = await prisma.organization.create({ data: { name: 'Maple Ridge Academy', joinCode: 'MAPLE9' } })
    const otherOrg = await prisma.organization.create({ data: { name: 'Elm Street School', joinCode: 'ELM999' } })
    const supervisor = await prisma.user.create({ data: { email: 'ap@test.example', name: 'Assistant Principal', organizationId: org.id } })
    const otherSupervisor = await prisma.user.create({ data: { email: 'coach@test.example', name: 'Other Coach', organizationId: org.id } })
    const principal = await prisma.user.create({ data: { email: 'principal@test.example', role: 'org_admin', organizationId: org.id } })
    const teacher = await prisma.user.create({ data: { email: 'rivera@test.example', name: 'Ms. Rivera', organizationId: org.id } })
    const t2 = await prisma.user.create({ data: { email: 'okafor@test.example', name: 'Mr. Okafor', organizationId: org.id } })
    const t3 = await prisma.user.create({ data: { email: 'lin@test.example', name: 'Ms. Lin', organizationId: org.id } })
    const outsider = await prisma.user.create({ data: { email: 'other@test.example', organizationId: otherOrg.id } })
    // Three sent observations, one per teacher, all by the supervisor.
    for (const [t, levels] of [[teacher, { '3b': 2, '2a': 4 }], [t2, { '3b': 2, '2a': 3 }], [t3, { '3b': 3, '2a': 4 }]] as const) {
      await prisma.observation.create({
        data: { observerId: supervisor.id, organizationId: org.id, teacherId: t.id, teacherName: t.name!, status: 'sent', sentAt: new Date(), report: report(levels) },
      })
    }

    const app = express()
    app.use(express.json())
    app.use((req, _res, next) => {
      const userId = req.header('x-test-user')
      if (userId) req.user = { userId, role: req.header('x-test-role') ?? 'teacher' }
      next()
    })
    app.use('/api/admin', adminRouter)
    app.use('/api/growth-plan', growthPlanRouter)
    app.use('/api/my-teachers', myTeachersRouter)
    app.use('/api/observations', observationsRouter)
    const server = app.listen(0)
    await new Promise<void>((resolve) => server.once('listening', () => resolve()))
    const { port: httpPort } = server.address() as AddressInfo

    ctx = {
      base: `http://127.0.0.1:${httpPort}`,
      stop: async () => {
        await new Promise<void>((resolve) => server.close(() => resolve()))
        await prisma.$disconnect()
        await socket.stop()
        await db.close()
      },
      ids: { org: org.id, teacher: teacher.id, supervisor: supervisor.id, otherSupervisor: otherSupervisor.id, principal: principal.id, outsider: outsider.id, t2: t2.id, t3: t3.id },
    }
  } catch (error) {
    await socket.stop().catch(() => {})
    await db.close().catch(() => {})
    throw error
  }
})

after(async () => {
  await ctx?.stop()
})

async function call(path: string, as: { id: string; role: string }, init: RequestInit = {}) {
  const res = await fetch(`${ctx!.base}${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', 'x-test-user': as.id, 'x-test-role': as.role, ...(init.headers ?? {}) },
  })
  return { status: res.status, text: await res.text() }
}
const post = (body: unknown): RequestInit => ({ method: 'POST', body: JSON.stringify(body) })
const put = (body: unknown): RequestInit => ({ method: 'PUT', body: JSON.stringify(body) })
const patch = (body: unknown): RequestInit => ({ method: 'PATCH', body: JSON.stringify(body) })

test('a Growth Plan is the teacher’s; a supervisor sees only shared goals, never drafts or sources', async (t) => {
  if (!ctx) return t.skip(skipReason ?? 'no database')
  const { ids } = ctx
  const teacher = { id: ids.teacher, role: 'teacher' }
  const supervisor = { id: ids.supervisor, role: 'teacher' }
  const otherSupervisor = { id: ids.otherSupervisor, role: 'teacher' }
  const principal = { id: ids.principal, role: 'org_admin' }
  const outsider = { id: ids.outsider, role: 'teacher' }

  // The teacher's plan: one goal of their own, one Wivoza draft not taken up.
  const goals = [
    { title: 'Wait three seconds after every question', why: 'From my own lessons.', steps: ['Count silently'], code: '3b', source: 'mine', status: 'active' },
    { title: DRAFT_MARKER, why: DRAFT_MARKER, steps: [], code: '3d', source: 'wivoza', status: 'proposed' },
  ]
  assert.equal((await call('/api/growth-plan', teacher, put({ goals }))).status, 200)
  const mine = JSON.parse((await call('/api/growth-plan', teacher)).text)
  assert.equal(mine.goals.length, 2)
  assert.ok(mine.startsOn, 'the cycle starts with the first active goal')

  // No supervisor yet: nothing to share with.
  assert.equal((await call('/api/growth-plan/share', teacher, post({ share: true }))).status, 400)
  assert.equal((await call(`/api/admin/members/${ids.teacher}`, principal, patch({ supervisorId: ids.supervisor }))).status, 200)

  // Assigned but not shared: the supervisor sees no plan.
  const before = JSON.parse((await call(`/api/growth-plan/teacher/${ids.teacher}`, supervisor)).text)
  assert.equal(before.plan, null)

  // Shared: the active goal, never the draft, never where a goal came from.
  assert.equal(JSON.parse((await call('/api/growth-plan/share', teacher, post({ share: true }))).text).shared, true)
  const seen = await call(`/api/growth-plan/teacher/${ids.teacher}`, supervisor)
  assert.equal(seen.status, 200)
  assert.ok(seen.text.includes('Wait three seconds'))
  assert.ok(!seen.text.includes(DRAFT_MARKER), 'Wivoza drafts the teacher did not take up stay private')
  assert.ok(!seen.text.includes('"source"'), 'where a goal came from stays private')

  // Nobody else sees it: another supervisor at the school, a principal it
  // wasn't shared with, someone at another school.
  assert.equal((await call(`/api/growth-plan/teacher/${ids.teacher}`, otherSupervisor)).status, 404)
  assert.equal(JSON.parse((await call(`/api/growth-plan/teacher/${ids.teacher}`, principal)).text).plan, null)
  assert.equal((await call(`/api/growth-plan/teacher/${ids.teacher}`, outsider)).status, 404)
  assert.equal((await call('/api/growth-plan/suggest', otherSupervisor, post({ teacherId: ids.teacher, title: 'x' }))).status, 404)

  // A suggestion: the teacher accepts it; the supervisor sees that, and the goal.
  assert.equal((await call('/api/growth-plan/suggest', supervisor, post({ teacherId: ids.teacher, title: 'Try an exit ticket', note: 'From your November observation.', code: '3d' }))).status, 201)
  const withSuggestion = JSON.parse((await call('/api/growth-plan', teacher)).text)
  assert.equal(withSuggestion.suggestions.length, 1)
  assert.equal(withSuggestion.suggestions[0].supervisorName, 'Assistant Principal')
  assert.equal((await call(`/api/growth-plan/suggestions/${withSuggestion.suggestions[0].id}`, teacher, post({ accept: true }))).status, 200)
  const after = JSON.parse((await call(`/api/growth-plan/teacher/${ids.teacher}`, supervisor)).text)
  assert.equal(after.suggestions[0].status, 'accepted')
  assert.ok(after.plan.goals.some((g: { title: string }) => g.title === 'Try an exit ticket'))
  // Only the teacher answers their own suggestions.
  assert.equal((await call(`/api/growth-plan/suggestions/${withSuggestion.suggestions[0].id}`, supervisor, post({ accept: true }))).status, 404)

  // What my supervisor can see, from the teacher's side.
  const visibility = JSON.parse((await call('/api/growth-plan/visibility', teacher)).text)
  assert.equal(visibility.supervisorName, 'Assistant Principal')
  assert.equal(visibility.growthPlan.goals.length, 2)
  assert.ok(!JSON.stringify(visibility).includes(DRAFT_MARKER))
  assert.equal(visibility.sentToYou.observations, 1)

  // A new supervisor: the old one loses the shared plan at once.
  assert.equal((await call(`/api/admin/members/${ids.teacher}`, principal, patch({ supervisorId: ids.otherSupervisor }))).status, 200)
  assert.equal(JSON.parse((await call(`/api/growth-plan/teacher/${ids.teacher}`, supervisor)).text).plan, null)
  assert.equal(JSON.parse((await call(`/api/growth-plan/teacher/${ids.teacher}`, otherSupervisor)).text).plan, null, 'not shared with the new one either')
  assert.equal(JSON.parse((await call('/api/growth-plan', teacher)).text).shared, false)
})

test('the school PD Plan is counts only, for admins only', async (t) => {
  if (!ctx) return t.skip(skipReason ?? 'no database')
  const { ids } = ctx
  const principal = { id: ids.principal, role: 'org_admin' }
  const teacher = { id: ids.teacher, role: 'teacher' }

  assert.equal((await call(`/api/admin/members/${ids.teacher}`, principal, patch({ department: '  Science  ' }))).status, 200)
  const roster = JSON.parse((await call('/api/admin/members', principal)).text) as { id: string; department: string | null }[]
  assert.equal(roster.find((m) => m.id === ids.teacher)?.department, 'Science')

  assert.equal((await call('/api/admin/pd-plan', teacher)).status, 403)
  const plan = await call('/api/admin/pd-plan', principal)
  assert.equal(plan.status, 200)
  const body = JSON.parse(plan.text)
  assert.equal(body.school.observed, 3)
  assert.deepEqual(body.school.needs.map((c: { code: string; below: number }) => [c.code, c.below]), [['3b', 2]])
  for (const secret of ['Rivera', 'Okafor', 'Lin', 'rivera@', ids.teacher, ids.t2, ids.t3]) {
    assert.ok(!plan.text.includes(secret), `no teacher is named: ${secret}`)
  }
  // One teacher in Science: the department shows nothing.
  const science = body.departments.find((d: { name: string }) => d.name === 'Science')
  assert.equal(science.enough, false)
  assert.deepEqual(science.components, [])
})

test('My Teachers: my own observations, plus every one sent to a teacher I evaluate; nobody else', async (t) => {
  if (!ctx) return t.skip(skipReason ?? 'no database')
  const { ids } = ctx
  const { prisma } = await import('../lib/prisma.ts')
  const principal = { id: ids.principal, role: 'org_admin' }
  const sup = { id: ids.supervisor, role: 'teacher' }
  const other = { id: ids.otherSupervisor, role: 'teacher' }
  // By now Ms. Rivera's supervisor is Other Coach. Assign Mr. Okafor to the
  // Assistant Principal, and let Other Coach observe him too.
  assert.equal((await call(`/api/admin/members/${ids.t2}`, principal, patch({ supervisorId: ids.supervisor }))).status, 200)
  await prisma.observation.create({
    data: { observerId: ids.otherSupervisor, organizationId: ids.org, teacherId: ids.t2, teacherName: 'Mr. Okafor', status: 'sent', sentAt: new Date(), report: report({ '3b': 3 }) },
  })
  // A draft is never part of anyone's record.
  await prisma.observation.create({
    data: { observerId: ids.supervisor, organizationId: ids.org, teacherId: ids.t3, teacherName: 'Ms. Lin', status: 'draft', report: report({ '3b': 1 }) },
  })

  assert.equal((await call('/api/my-teachers', { id: ids.teacher, role: 'teacher' })).status, 403, 'teachers have no My Teachers')
  assert.equal((await call(`/api/my-teachers/${ids.t2}`, { id: ids.outsider, role: 'teacher' })).status, 403)

  type Row = { teacherId: string; assigned: boolean; observations: number }
  const mine = JSON.parse((await call('/api/my-teachers', sup)).text).teachers as Row[]
  const byId = (rows: Row[], id: string) => rows.find((r) => r.teacherId === id)
  // My evaluee: both observations, Other Coach's included.
  assert.deepEqual(byId(mine, ids.t2), { ...byId(mine, ids.t2)!, assigned: true, observations: 2 })
  // Not mine to evaluate: only what I sent (one each), never the draft.
  assert.equal(byId(mine, ids.teacher)?.observations, 1)
  assert.equal(byId(mine, ids.t3)?.observations, 1)

  const theirs = JSON.parse((await call('/api/my-teachers', other)).text).teachers as Row[]
  assert.equal(byId(theirs, ids.teacher)?.assigned, true)
  assert.equal(byId(theirs, ids.teacher)?.observations, 1, 'my evaluee: the observation someone else sent')
  assert.equal(byId(theirs, ids.t2)?.observations, 1, 'not my evaluee: only my own')
  assert.equal(byId(theirs, ids.t3), undefined, 'never observed, not assigned: not listed')
  assert.equal((await call(`/api/my-teachers/${ids.t3}`, other)).status, 404)

  const record = await call(`/api/my-teachers/${ids.t2}`, other)
  assert.equal(record.status, 200)
  const body = JSON.parse(record.text)
  assert.equal(body.assigned, false)
  assert.equal(body.record.observations.length, 1)
  assert.equal(body.record.observations[0].mine, true)
  assert.equal(body.growthPlan, null, 'a Growth Plan only for their evaluator, and only if shared')
  assert.ok(!record.text.includes('Assistant Principal'), 'no other observer’s observation leaks')
})

test('Finish without sending: locked, counted under the typed name, and sent once the teacher is linked', async (t) => {
  if (!ctx) return t.skip(skipReason ?? 'no database')
  const { ids } = ctx
  const { prisma } = await import('../lib/prisma.ts')
  const principal = { id: ids.principal, role: 'org_admin' }
  const sup = { id: ids.supervisor, role: 'teacher' }
  const typed = (name: string, levels: Record<string, number>, confirmed = true) =>
    prisma.observation.create({
      data: {
        observerId: ids.supervisor, organizationId: ids.org, teacherId: null, teacherName: name, status: 'draft', answeredAt: new Date(),
        report: { ...report(levels), confirmed: confirmed ? Object.keys(levels) : [] },
      },
    })
  const a = await typed('Ms. Park', { '3b': 2, '2a': 3 }, false)
  const b = await typed('ms park', { '3b': 3, '2a': 3 })

  const before = JSON.parse((await call('/api/admin/pd-plan', principal)).text)
  const unconfirmed = await call(`/api/observations/${a.id}/finish`, sup, post({}))
  assert.equal(unconfirmed.status, 400, 'every level confirmed first, as for Send')
  await prisma.observation.update({ where: { id: a.id }, data: { report: { ...report({ '3b': 2, '2a': 3 }), confirmed: ['3b', '2a'] } } })
  assert.equal((await call(`/api/observations/${a.id}/finish`, sup, post({}))).status, 200)
  assert.equal((await call(`/api/observations/${b.id}/finish`, sup, post({}))).status, 200)
  // Finished is final: no more edits.
  assert.equal((await call(`/api/observations/${a.id}/notes`, sup, post({ text: 'late note' }))).status, 400)
  assert.equal((await call(`/api/observations/${a.id}/report`, sup, put({ levels: { '3b': 4 } }))).status, 400)

  // Counted once, under the typed name, in the PD Plan and My Teachers.
  const after = JSON.parse((await call('/api/admin/pd-plan', principal)).text)
  assert.equal(after.coverage.observed, before.coverage.observed + 1)
  const plan = await call('/api/admin/pd-plan', principal)
  assert.ok(!plan.text.toLowerCase().includes('park'), 'still no names in the PD Plan')
  const list = JSON.parse((await call('/api/my-teachers', sup)).text).teachers as { teacherId: string; observations: number }[]
  const park = list.find((r) => r.teacherId === 'name:ms park')
  assert.equal(park?.observations, 2)
  assert.equal((await call('/api/my-teachers/name:ms%20park', { id: ids.otherSupervisor, role: 'teacher' })).status, 404, 'only the observer has it')

  // Ms. Park joins: linking one sends both to her.
  const park2 = await prisma.user.create({ data: { email: 'park@test.example', name: 'Ms. Park', organizationId: ids.org } })
  const linked = await call(`/api/observations/${a.id}/link`, sup, post({ teacherId: park2.id }))
  assert.equal(linked.status, 200)
  assert.equal(JSON.parse(linked.text).linked, 2)
  const received = JSON.parse((await call('/api/observations/received', { id: park2.id, role: 'teacher' })).text) as unknown[]
  assert.equal(received.length, 2)
})
