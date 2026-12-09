// My Teachers (2026-12-08): a supervisor's teachers and each one's record
// from sent observations, as an evaluation summary for a school year.
//
// Which teachers: those assigned to me, and those I've sent an observation.
// Which observations: the ones I sent; and, for a teacher assigned to me
// (I'm their evaluator), every observation sent to them at my school.
// Nothing from a teacher's own lessons, Self Evaluations or Growth Plan
// evidence; their Growth Plan goals only if they shared them with me.

import { Router } from 'express'
import { prisma } from '../lib/prisma.ts'
import type { ObservationReport } from '../lib/observationReport.ts'
import { buildTeacherRecord, schoolYearOf, schoolYearRange, typedNameKey } from '../lib/teacherRecord.ts'
import { observer } from './observations.ts'

export const myTeachersRouter = Router()

const yearParam = (q: unknown) => {
  const n = typeof q === 'string' ? Number.parseInt(q, 10) : Number.NaN
  return Number.isFinite(n) && n > 2000 && n < 2100 ? n : schoolYearOf(new Date())
}

/// The sent observations of one teacher that I may see.
function visibleWhere(meId: string, orgId: string | null, assigned: boolean) {
  return assigned && orgId ? { organizationId: orgId } : { observerId: meId }
}

myTeachersRouter.get('/', async (req, res) => {
  const me = await observer(req, res)
  if (!me) return
  const year = yearParam(req.query.year)
  const { from, to } = schoolYearRange(year)
  const assigned = me.organizationId
    ? await prisma.user.findMany({ where: { supervisorId: me.id, organizationId: me.organizationId }, select: { id: true, name: true, email: true, department: true } })
    : []
  const assignedIds = new Set(assigned.map((t) => t.id))
  const sent = await prisma.observation.findMany({
    where: {
      sentAt: { gte: from, lt: to },
      teacherId: { not: null },
      OR: [{ observerId: me.id }, ...(assignedIds.size && me.organizationId ? [{ teacherId: { in: [...assignedIds] }, organizationId: me.organizationId }] : [])],
    },
    select: { id: true, teacherId: true, observerId: true, sentAt: true, report: true },
  })
  const otherIds = [...new Set(sent.map((o) => o.teacherId!).filter((id) => !assignedIds.has(id)))]
  const others = otherIds.length
    ? await prisma.user.findMany({ where: { id: { in: otherIds }, ...(me.organizationId ? { organizationId: me.organizationId } : {}) }, select: { id: true, name: true, email: true, department: true } })
    : []
  const sharedPlans = await prisma.growthPlan.findMany({ where: { userId: { in: [...assignedIds] }, sharedWithId: me.id }, select: { userId: true } })
  const shared = new Set(sharedPlans.map((p) => p.userId))
  const rows = [...assigned.map((t) => ({ t, assigned: true })), ...others.map((t) => ({ t, assigned: false }))].map(({ t, assigned: isAssigned }) => {
    const obs = sent.filter((o) => o.teacherId === t.id && (isAssigned || o.observerId === me.id))
    const record = buildTeacherRecord(
      obs.map((o) => ({ id: o.id, sentAt: o.sentAt!, observerId: o.observerId, observerName: '', lessonTitle: null, report: o.report as ObservationReport })),
      me.id,
    )
    const main = record.frameworks[0] ?? null
    return {
      teacherId: t.id,
      teacherName: t.name ?? t.email,
      department: t.department,
      assigned: isAssigned,
      observations: obs.length,
      lastObservedAt: record.observations[0]?.date ?? null,
      frameworkName: main?.name ?? null,
      overall: main?.overall ?? null,
      scaleName: main?.overall ? (main.scale[main.overall.level - 1]?.name ?? null) : null,
      growthPlanShared: shared.has(t.id),
      notInWivoza: false,
    }
  })
  // Teachers not in Wivoza: my observations finished without sending, one
  // row per typed name (2026-12-08).
  const finished = await prisma.observation.findMany({
    where: { observerId: me.id, status: 'finished', teacherId: null, observedAt: { gte: from, lt: to } },
    select: { id: true, teacherName: true, observerId: true, observedAt: true, report: true },
  })
  const byName = new Map<string, typeof finished>()
  for (const o of finished) byName.set(typedNameKey(o.teacherName), [...(byName.get(typedNameKey(o.teacherName)) ?? []), o])
  for (const [key, obs] of byName) {
    const record = buildTeacherRecord(
      obs.map((o) => ({ id: o.id, sentAt: o.observedAt, observerId: o.observerId, observerName: '', lessonTitle: null, report: o.report as ObservationReport })),
      me.id,
    )
    const main = record.frameworks[0] ?? null
    rows.push({
      teacherId: `name:${key}`,
      teacherName: obs[obs.length - 1].teacherName,
      department: null,
      assigned: false,
      observations: obs.length,
      lastObservedAt: record.observations[0]?.date ?? null,
      frameworkName: main?.name ?? null,
      overall: main?.overall ?? null,
      scaleName: main?.overall ? (main.scale[main.overall.level - 1]?.name ?? null) : null,
      growthPlanShared: false,
      notInWivoza: true,
    } as (typeof rows)[number])
  }
  rows.sort((a, b) => Number(b.assigned) - Number(a.assigned) || a.teacherName.localeCompare(b.teacherName))
  res.json({ year, teachers: rows })
})

myTeachersRouter.get('/:teacherId', async (req, res) => {
  const me = await observer(req, res)
  if (!me) return
  // A teacher not in Wivoza: my finished observations under that typed name.
  if (req.params.teacherId.startsWith('name:')) {
    const key = req.params.teacherId.slice(5)
    const year = yearParam(req.query.year)
    const { from, to } = schoolYearRange(year)
    const mineAll = await prisma.observation.findMany({
      where: { observerId: me.id, status: 'finished', teacherId: null },
      select: { id: true, teacherName: true, observedAt: true, lessonTitle: true, report: true },
    })
    const same = mineAll.filter((o) => typedNameKey(o.teacherName) === key)
    if (!same.length) {
      res.status(404).json({ error: 'Teacher not found.' })
      return
    }
    const inYear = same.filter((o) => o.observedAt >= from && o.observedAt < to)
    res.json({
      teacher: { id: req.params.teacherId, name: same[same.length - 1].teacherName, department: null, subject: null, gradeLevel: null },
      assigned: false,
      notInWivoza: true,
      year,
      years: [...new Set([schoolYearOf(new Date()), ...same.map((o) => schoolYearOf(o.observedAt))])].sort((a, b) => b - a),
      record: buildTeacherRecord(
        inYear.map((o) => ({ id: o.id, sentAt: o.observedAt, observerId: me.id, observerName: '', lessonTitle: o.lessonTitle, report: o.report as ObservationReport })),
        me.id,
      ),
      growthPlan: null,
    })
    return
  }
  const teacher = await prisma.user.findFirst({
    where: { id: req.params.teacherId, ...(me.organizationId ? { organizationId: me.organizationId } : {}) },
    select: { id: true, name: true, email: true, department: true, subjects: true, gradeLevels: true, supervisorId: true },
  })
  const assigned = !!teacher && teacher.supervisorId === me.id
  if (!teacher || teacher.id === me.id) {
    res.status(404).json({ error: 'Teacher not found.' })
    return
  }
  const year = yearParam(req.query.year)
  const { from, to } = schoolYearRange(year)
  const obs = await prisma.observation.findMany({
    where: { teacherId: teacher.id, sentAt: { gte: from, lt: to }, ...visibleWhere(me.id, me.organizationId, assigned) },
    select: { id: true, observerId: true, sentAt: true, lessonTitle: true, report: true, observer: { select: { name: true, email: true } } },
  })
  if (!assigned && obs.length === 0) {
    // Not my teacher and nothing I sent them this year: nothing to show.
    const ever = await prisma.observation.count({ where: { teacherId: teacher.id, observerId: me.id, sentAt: { not: null } } })
    if (!ever) {
      res.status(404).json({ error: 'Teacher not found.' })
      return
    }
  }
  const record = buildTeacherRecord(
    obs.map((o) => ({ id: o.id, sentAt: o.sentAt!, observerId: o.observerId, observerName: o.observer.name ?? o.observer.email, lessonTitle: o.lessonTitle, report: o.report as ObservationReport })),
    me.id,
  )
  const years = await prisma.observation.findMany({
    where: { teacherId: teacher.id, sentAt: { not: null }, ...visibleWhere(me.id, me.organizationId, assigned) },
    select: { sentAt: true },
  })
  const plan = assigned ? await prisma.growthPlan.findFirst({ where: { userId: teacher.id, sharedWithId: me.id } }) : null
  const goals = plan
    ? (Array.isArray(plan.goals) ? (plan.goals as { title?: string; code?: string | null; status?: string }[]) : [])
        .filter((g) => g.status === 'active' || g.status === 'done')
        .map((g) => ({ title: String(g.title ?? ''), code: g.code ?? null, status: g.status as 'active' | 'done' }))
    : null
  res.json({
    teacher: { id: teacher.id, name: teacher.name ?? teacher.email, department: teacher.department, subject: teacher.subjects?.split(',')[0]?.trim() || null, gradeLevel: teacher.gradeLevels?.split(',')[0]?.trim() || null },
    assigned,
    year,
    years: [...new Set([schoolYearOf(new Date()), ...years.map((y) => schoolYearOf(y.sentAt!))])].sort((a, b) => b - a),
    notInWivoza: false,
    record,
    growthPlan: goals ? { goals, sharedAt: plan!.sharedAt?.toISOString() ?? null } : null,
  })
})
