// A school's own observation rubric: only that school's admins (or a
// superadmin who picked the school) see or change it; once switched on, new
// observations at that school keep a copy and use its items, levels and
// questions; observations elsewhere, and those already started, never change.
// Same PGlite harness as observations.privacy.test.ts; nothing reaches Claude.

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
// Nothing here may reach Claude: a review written in the background fails at
// once against a closed local port.
process.env.ANTHROPIC_BASE_URL = 'http://127.0.0.1:9'

const SERVER_SRC = join(import.meta.dirname, '..')

type Ids = { supervisor: string; teacher: string; principal: string; otherPrincipal: string; superadmin: string; org: string }
let ctx: { base: string; stop: () => Promise<void>; ids: Ids; prisma: typeof import('../lib/prisma.ts')['prisma'] } | null = null

before(async () => {
  const { PGlite } = await import('@electric-sql/pglite')
  const { PGLiteSocketServer } = await import('@electric-sql/pglite-socket')
  const db = await PGlite.create()
  const dir = join(SERVER_SRC, '..', 'prisma', 'migrations')
  for (const name of readdirSync(dir).filter((n) => /^\d{14}_/.test(n)).sort()) {
    await db.exec(readFileSync(join(dir, name, 'migration.sql'), 'utf8'))
  }
  const port = 57000 + Math.floor(Math.random() * 1000)
  const socket = new PGLiteSocketServer({ db, port, host: '127.0.0.1' })
  await socket.start()
  process.env.DATABASE_URL = `postgresql://postgres:postgres@127.0.0.1:${port}/postgres?sslmode=disable`
  assert.match(process.env.DATABASE_URL, /@127\.0\.0\.1:/, 'this test only ever runs against a local throwaway database')

  const express = (await import('express')).default
  const { prisma } = await import('../lib/prisma.ts')
  const { observationsRouter } = await import('./observations.ts')
  const { schoolRubricsRouter } = await import('./schoolRubrics.ts')

  const org = await prisma.organization.create({ data: { name: 'Maple Ridge Academy', joinCode: 'MAPLE4' } })
  const otherOrg = await prisma.organization.create({ data: { name: 'Elm Street School', joinCode: 'ELM444' } })
  const supervisor = await prisma.user.create({ data: { email: 'ap@test.example', name: 'Assistant Principal', organizationId: org.id } })
  const teacher = await prisma.user.create({ data: { email: 'rivera@test.example', name: 'Ms. Rivera', organizationId: org.id, supervisorId: supervisor.id } })
  const principal = await prisma.user.create({ data: { email: 'head@test.example', name: 'Dana Okafor', role: 'org_admin', organizationId: org.id } })
  const otherPrincipal = await prisma.user.create({ data: { email: 'head@elm.example', name: 'Elm Head', role: 'org_admin', organizationId: otherOrg.id } })
  const superadmin = await prisma.user.create({ data: { email: 'root@test.example', name: 'Root', role: 'superadmin' } })

  const app = express()
  app.use(express.json())
  app.use((req, _res, next) => {
    const userId = req.header('x-test-user')
    if (userId) req.user = { userId, role: 'teacher' }
    next()
  })
  app.use('/api/observations', observationsRouter)
  app.use('/api/school-rubrics', schoolRubricsRouter)
  const server = app.listen(0)
  await new Promise<void>((resolve) => server.once('listening', () => resolve()))
  const { port: httpPort } = server.address() as AddressInfo
  ctx = {
    base: `http://127.0.0.1:${httpPort}`,
    prisma,
    ids: { supervisor: supervisor.id, teacher: teacher.id, principal: principal.id, otherPrincipal: otherPrincipal.id, superadmin: superadmin.id, org: org.id },
    stop: async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()))
      await prisma.$disconnect()
      await socket.stop()
      await db.close()
    },
  }
})

after(async () => {
  await ctx?.stop()
})

async function call(path: string, as: string, init: RequestInit = {}) {
  const res = await fetch(`${ctx!.base}${path}`, { ...init, headers: { 'content-type': 'application/json', 'x-test-user': as, ...(init.headers ?? {}) } })
  return { status: res.status, body: JSON.parse((await res.text()) || 'null') }
}
const post = (body: unknown): RequestInit => ({ method: 'POST', body: JSON.stringify(body) })


const SPEC = {
  levels: ['Beginning', 'Developing', 'Proficient', 'Accomplished', 'Exemplary'],
  components: [
    { code: 'II-B-1', name: 'Safe Learning Environment', domain: 'Standard II', levels: [], observable: true, listensFor: 'tone' },
    { code: 'II-A-3', name: 'Meeting Diverse Needs', domain: 'Standard II', levels: [], observable: true },
    { code: 'III-A-1', name: 'Family Engagement', domain: 'Standard III', levels: [], observable: false },
  ],
  questions: [{ id: 'safe', codes: ['II-B-1'], title: 'Safety', text: 'Was the room safe?', options: ['Yes', 'Partly', 'No'] }],
}

test('who can set a school rubric, and what observations get from it', async () => {
  const { supervisor, teacher, principal, otherPrincipal, superadmin, org } = ctx!.ids

  // Only a school admin of that school, or a superadmin who picked it.
  assert.equal((await call('/api/school-rubrics', teacher)).status, 403)
  assert.equal((await call('/api/school-rubrics', supervisor)).status, 403)
  assert.equal((await call('/api/school-rubrics', superadmin)).status, 400, 'a superadmin picks the school first')
  assert.equal((await call(`/api/school-rubrics?organizationId=${org}`, superadmin)).status, 200)

  // Too little text is refused; an upload reads in the background (no Claude here: it fails).
  assert.equal((await call('/api/school-rubrics', principal, post({ text: 'short' }))).status, 400)
  const up = await call('/api/school-rubrics', principal, post({ text: 'Standard I. '.repeat(40) }))
  assert.equal(up.status, 202)
  assert.equal(up.body.status, 'reading')
  for (let i = 0; i < 50 && (await call(`/api/school-rubrics/${up.body.id}`, principal)).body.status === 'reading'; i++) await new Promise((r) => setTimeout(r, 100))
  assert.equal((await call(`/api/school-rubrics/${up.body.id}`, principal)).body.status, 'failed')

  // A read rubric (written straight to the row), checked and corrected by the admin.
  const row = await ctx!.prisma.schoolRubric.create({ data: { organizationId: org, name: 'Read', status: 'review', spec: SPEC } })
  assert.equal((await call(`/api/school-rubrics/${row.id}`, otherPrincipal)).status, 404, 'another school never sees it')
  assert.equal((await call(`/api/school-rubrics/${row.id}/activate`, otherPrincipal, post({}))).status, 404)
  const bad = await call(`/api/school-rubrics/${row.id}`, principal, { method: 'PUT', body: JSON.stringify({ spec: { ...SPEC, levels: ['One'] } }) })
  assert.equal(bad.status, 400)
  const named = await call(`/api/school-rubrics/${row.id}`, principal, { method: 'PUT', body: JSON.stringify({ name: 'Maple Ridge Rubric', spec: SPEC }) })
  assert.equal(named.body.name, 'Maple Ridge Rubric')

  // Before it is on, observations use Danielson.
  const before = (await call('/api/observations', supervisor, post({ teacherId: teacher }))).body
  assert.equal(before.rubric, null)
  await ctx!.prisma.observation.update({ where: { id: before.id }, data: { status: 'no_recording' } })

  // Switched on: a new observation keeps a copy and uses its questions and tags.
  assert.equal((await call(`/api/school-rubrics/${row.id}/activate`, principal, post({}))).body.status, 'active')
  const o = (await call('/api/observations', supervisor, post({ teacherId: teacher, force: true }))).body
  assert.equal(o.rubric.name, 'Maple Ridge Rubric')
  assert.deepEqual(o.rubric.levels.map((l: { name: string }) => l.name), SPEC.levels)
  const noted = await call(`/api/observations/${o.id}/notes`, supervisor, post({ text: 'Calm room', code: 'II-B-1' }))
  assert.equal(noted.body.notes[0].code, 'II-B-1')
  const danielsonTag = await call(`/api/observations/${o.id}/notes`, supervisor, post({ text: 'Warm', code: '2a' }))
  assert.equal(danielsonTag.body.notes.find((n: { text: string }) => n.text === 'Warm').code, null, 'a Danielson tag means nothing here')
  const answered = await call(`/api/observations/${o.id}/answers`, supervisor, post({ answers: { safe: 'o1', climate: 'warm' } }))
  assert.deepEqual(answered.body.answers, { safe: 'o1' }, 'only this rubric’s questions')

  // The draft's levels go up to the rubric's top level, and no further.
  await ctx!.prisma.observation.update({
    where: { id: o.id },
    data: { status: 'draft', report: { version: 1, components: [{ code: 'II-B-1', domain: 'Standard II', level: 4, suggestedLevel: 4, reason: 'x' }], planning: null, scale: o.rubric.levels, professional: [{ code: 'III-A-1', name: 'Family Engagement', domain: 'Standard III', level: null, reason: '' }] } },
  })
  const five = await call(`/api/observations/${o.id}/report`, supervisor, { method: 'PUT', body: JSON.stringify({ levels: { 'II-B-1': 5, 'III-A-1': 5 } }) })
  assert.equal(five.body.report.components[0].level, 5)
  assert.equal(five.body.report.professional[0].level, 5)
  assert.equal(five.body.report.professional.length, 1, 'no Danielson Domain 4 on a school rubric')
  const six = await call(`/api/observations/${o.id}/report`, supervisor, { method: 'PUT', body: JSON.stringify({ levels: { 'II-B-1': 6 } }) })
  assert.equal(six.body.report.components[0].level, 5, 'a level past the top is ignored')

  // Edits and switching off never change an observation already started.
  await call(`/api/school-rubrics/${row.id}`, principal, { method: 'PUT', body: JSON.stringify({ name: 'Renamed' }) })
  assert.equal((await call(`/api/school-rubrics/${row.id}/deactivate`, principal, post({}))).body.status, 'review')
  assert.equal((await call(`/api/observations/${o.id}`, supervisor)).body.rubric.name, 'Maple Ridge Rubric')
  const after = (await call('/api/observations', supervisor, post({ teacherId: teacher, force: true }))).body
  assert.equal(after.rubric, null, 'back to Danielson')

  // Removed from the list.
  assert.equal((await call(`/api/school-rubrics/${row.id}`, principal, { method: 'DELETE' })).status, 204)
  assert.ok(!((await call('/api/school-rubrics', principal)).body.items as { id: string }[]).some((r) => r.id === row.id))
})
