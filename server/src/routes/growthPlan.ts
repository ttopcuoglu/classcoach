// A teacher's own Growth Plan (2026-12-08, lib/growthPlan.ts), and the two
// things a supervisor may do with it: suggest a focus, and read the goals a
// teacher chose to share with them. The teacher's side is the whole plan;
// the supervisor's side never reaches where a goal came from, Wivoza's
// drafts, or the evidence behind them.

import { Router, type Response } from 'express'
import { anthropic, CLAUDE_MODEL } from '../lib/anthropic.ts'
import { INSTRUCTION_PRIORITY_NOTICE, PRIVACY_NOTICE } from '../lib/coachPersona.ts'
import {
  buildGrowthPlanPrompt,
  CYCLE_DAYS,
  hasDraftSources,
  newGoalId,
  parseGrowthDraft,
  readGoals,
  sharedView,
  SUGGESTION_NOTE_MAX,
  SUGGESTION_TITLE_MAX,
  type DraftObservation,
  type DraftSelfEval,
  type GrowthGoal,
} from '../lib/growthPlan.ts'
import { classifyModelError, logModelFailure } from '../lib/modelErrors.ts'
import type { ObservationReport } from '../lib/observationReport.ts'
import { Prisma } from '../generated/prisma/client.ts'
import { prisma } from '../lib/prisma.ts'
import type { RubricLensResult } from '../lib/rubricLens.ts'
import { maskStudentNames } from '../lib/studentNames.ts'
import { checkAndLogUsage } from '../lib/usageLimit.ts'

export const growthPlanRouter = Router()

const DAY = 86_400_000
const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '')

async function planFor(userId: string) {
  return (await prisma.growthPlan.findUnique({ where: { userId } })) ?? (await prisma.growthPlan.create({ data: { userId } }))
}

/// Everything the teacher's page draws.
async function teacherView(userId: string) {
  const [plan, me, suggestions] = await Promise.all([
    planFor(userId),
    prisma.user.findUnique({ where: { id: userId }, select: { supervisorId: true, supervisor: { select: { name: true, email: true } } } }),
    prisma.growthSuggestion.findMany({
      where: { teacherId: userId, status: 'pending' },
      orderBy: { createdAt: 'desc' },
      select: { id: true, title: true, note: true, code: true, createdAt: true, supervisor: { select: { name: true, email: true } } },
    }),
  ])
  const supervisorId = me?.supervisorId ?? null
  return {
    goals: readGoals(plan.goals),
    strength: plan.strength,
    startsOn: plan.startsOn,
    endsOn: plan.endsOn,
    draftedAt: plan.draftedAt,
    // Shared only while the person it went to is still my supervisor.
    shared: !!plan.sharedWithId && plan.sharedWithId === supervisorId,
    supervisorName: me?.supervisor ? (me.supervisor.name ?? me.supervisor.email) : null,
    suggestions: suggestions.map(({ supervisor, ...s }) => ({ ...s, supervisorName: supervisor.name ?? supervisor.email })),
  }
}

// ---- the teacher's side ----

growthPlanRouter.get('/', async (req, res) => {
  res.json(await teacherView(req.user!.userId))
})

/// What the draft reads: the observations sent to me in the last six months
/// and my own scored Self Evaluations from the last three.
async function draftSources(userId: string): Promise<{ observations: DraftObservation[]; selfEvals: DraftSelfEval[] }> {
  const [obs, lessons] = await Promise.all([
    prisma.observation.findMany({
      where: { teacherId: userId, sentAt: { gte: new Date(Date.now() - 183 * DAY) }, report: { not: Prisma.AnyNull } },
      orderBy: { sentAt: 'desc' },
      take: 4,
      select: { sentAt: true, report: true },
    }),
    prisma.audioSession.findMany({
      where: { userId, observationId: null, rubricLens: { not: Prisma.AnyNull }, sessionDate: { gte: new Date(Date.now() - 92 * DAY) } },
      orderBy: { sessionDate: 'desc' },
      take: 5,
      select: { sessionDate: true, rubricLens: true },
    }),
  ])
  return {
    observations: obs.map((o) => {
      const r = o.report as unknown as ObservationReport
      return {
        sentAt: o.sentAt!,
        frameworkName: r.frameworkName,
        components: [...(r.planning ?? []).map((c) => ({ code: c.code, name: c.name, level: c.level, note: c.explanation ?? '' })), ...r.components.map((c) => ({ code: c.code, name: c.name, level: c.level, note: c.reason }))],
      }
    }),
    selfEvals: lessons
      .map((l) => ({ date: l.sessionDate, lens: l.rubricLens as unknown as RubricLensResult }))
      .filter((l) => l.lens?.scored)
      .map((l) => ({
        date: l.date,
        components: l.lens.components.map((c) => ({ code: c.code, name: c.name, level: c.level ?? null, nextStep: c.nextStep, teacherNote: c.teacherNote ?? null })),
      })),
  }
}

// Wivoza drafts up to three goals, as proposals the teacher takes up or not.
// Earlier proposals the teacher didn't take up are replaced; their own goals
// are never touched.
growthPlanRouter.post('/draft', async (req, res) => {
  const userId = req.user!.userId
  const sources = await draftSources(userId)
  if (!hasDraftSources(sources)) {
    res.status(400).json({ error: 'There is nothing to draft from yet. A Growth Plan draws on observations sent to you and your own Self Evaluations. You can still add goals of your own.' })
    return
  }
  const denied = await checkAndLogUsage(userId, 'growth_plan_draft')
  if (denied) {
    res.status(429).json({ error: denied })
    return
  }
  const plan = await planFor(userId)
  const current = readGoals(plan.goals)
  try {
    const response = await anthropic.messages.create({
      model: CLAUDE_MODEL,
      max_tokens: 2000,
      system: buildGrowthPlanPrompt({
        ...sources,
        currentGoals: current.filter((g) => g.status === 'active').map((g) => g.title),
        sharedRules: `${INSTRUCTION_PRIORITY_NOTICE}\n${PRIVACY_NOTICE}`,
      }),
      messages: [{ role: 'user', content: 'Draft my Growth Plan now.' }],
    })
    const draft = parseGrowthDraft(response.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n'))
    if (draft.goals.length === 0) {
      res.status(502).json({ error: 'Wivoza couldn’t draft goals just now. Try again, or add your own.' })
      return
    }
    // Names never reach a stored plan, whatever the model wrote.
    const masked = maskStudentNames(draft.goals.flatMap((g) => [g.title, g.why, ...g.steps])).texts
    let i = 0
    const goals = draft.goals.map((g) => ({ ...g, title: masked[i++], why: masked[i++], steps: g.steps.map(() => masked[i++]) }))
    await prisma.growthPlan.update({
      where: { userId },
      data: { goals: [...current.filter((g) => g.status !== 'proposed'), ...goals], strength: draft.strength, draftedAt: new Date() },
    })
    res.json(await teacherView(userId))
  } catch (error) {
    logModelFailure('growth_plan_draft', classifyModelError(error, 'Growth Plan draft'), error)
    res.status(502).json({ error: 'Wivoza couldn’t draft goals just now. Try again, or add your own.' })
  }
})

// The teacher's own edits: the whole list of goals as they now stand.
growthPlanRouter.put('/', async (req, res) => {
  const userId = req.user!.userId
  const plan = await planFor(userId)
  const goals = readGoals(req.body?.goals)
  // Student names never reach a stored plan.
  const masked = maskStudentNames(goals.flatMap((g) => [g.title, g.why, ...g.steps])).texts
  let i = 0
  const next: GrowthGoal[] = goals.map((g) => ({ ...g, title: masked[i++], why: masked[i++], steps: g.steps.map(() => masked[i++]) }))
  // The cycle starts when the first goal does, and runs about six weeks.
  const starting = !plan.startsOn && next.some((g) => g.status === 'active')
  const startsOn = starting ? new Date() : plan.startsOn
  const endsOn = starting ? new Date(Date.now() + CYCLE_DAYS * DAY) : plan.endsOn
  await prisma.growthPlan.update({ where: { userId }, data: { goals: next, startsOn, endsOn } })
  res.json(await teacherView(userId))
})

// Start a fresh cycle: finished and dropped goals are cleared, the rest stay.
growthPlanRouter.post('/new-cycle', async (req, res) => {
  const userId = req.user!.userId
  const plan = await planFor(userId)
  const goals = readGoals(plan.goals).filter((g) => g.status === 'active' || g.status === 'proposed')
  const active = goals.some((g) => g.status === 'active')
  await prisma.growthPlan.update({
    where: { userId },
    data: { goals, startsOn: active ? new Date() : null, endsOn: active ? new Date(Date.now() + CYCLE_DAYS * DAY) : null },
  })
  res.json(await teacherView(userId))
})

// Share my goals (never their sources) with my supervisor, or stop.
growthPlanRouter.post('/share', async (req, res) => {
  const userId = req.user!.userId
  const share = req.body?.share === true
  const me = await prisma.user.findUnique({ where: { id: userId }, select: { supervisorId: true } })
  if (share && !me?.supervisorId) {
    res.status(400).json({ error: 'You don’t have a supervisor in Wivoza yet. Your school admin assigns one.' })
    return
  }
  await planFor(userId)
  await prisma.growthPlan.update({
    where: { userId },
    data: share ? { sharedWithId: me!.supervisorId, sharedAt: new Date() } : { sharedWithId: null, sharedAt: null },
  })
  res.json(await teacherView(userId))
})

// Accept a supervisor's suggestion (it becomes a goal I can reword) or decline it.
growthPlanRouter.post('/suggestions/:id', async (req, res) => {
  const userId = req.user!.userId
  const s = await prisma.growthSuggestion.findFirst({ where: { id: String(req.params.id), teacherId: userId, status: 'pending' } })
  if (!s) {
    res.status(404).json({ error: 'Suggestion not found.' })
    return
  }
  const accept = req.body?.accept === true
  if (accept) {
    const plan = await planFor(userId)
    const goal: GrowthGoal = { id: newGoalId(), title: s.title, why: s.note, steps: [], code: s.code, source: 'supervisor', status: 'active', suggestionId: s.id, createdAt: new Date().toISOString() }
    const goals = [...readGoals(plan.goals), goal]
    const starting = !plan.startsOn
    await prisma.growthPlan.update({
      where: { userId },
      data: { goals, ...(starting ? { startsOn: new Date(), endsOn: new Date(Date.now() + CYCLE_DAYS * DAY) } : {}) },
    })
  }
  await prisma.growthSuggestion.update({ where: { id: s.id }, data: { status: accept ? 'accepted' : 'declined', respondedAt: new Date() } })
  res.json(await teacherView(userId))
})

// "What my supervisor can see": everything of mine that reaches them, each
// with how to take it back.
growthPlanRouter.get('/visibility', async (req, res) => {
  const userId = req.user!.userId
  const me = await prisma.user.findUnique({
    where: { id: userId },
    select: { supervisorId: true, supervisor: { select: { name: true, email: true } } },
  })
  const supervisorId = me?.supervisorId ?? null
  const [plan, selfEvals, observations, walkthroughs, planReviews] = await Promise.all([
    prisma.growthPlan.findUnique({ where: { userId }, select: { goals: true, sharedWithId: true, sharedAt: true } }),
    supervisorId
      ? prisma.audioSession.findMany({
          where: { userId, selfEvalSharedWithId: supervisorId },
          orderBy: { selfEvalSharedAt: 'desc' },
          select: { id: true, sessionDate: true, classSubject: true, selfEvalSharedAt: true },
        })
      : [],
    prisma.observation.count({ where: { teacherId: userId, sentAt: { not: null } } }),
    prisma.walkthrough.count({ where: { teacherId: userId, sentAt: { not: null } } }),
    prisma.lessonPlanReview.count({ where: { teacherId: userId, sentAt: { not: null } } }),
  ])
  const planShared = !!plan?.sharedWithId && plan.sharedWithId === supervisorId
  res.json({
    supervisorName: me?.supervisor ? (me.supervisor.name ?? me.supervisor.email) : null,
    growthPlan: planShared ? { sharedAt: plan!.sharedAt, goals: sharedView(readGoals(plan!.goals)) } : null,
    selfEvaluations: selfEvals.map((s) => ({ sessionId: s.id, date: s.sessionDate, subject: s.classSubject, sharedAt: s.selfEvalSharedAt })),
    // What supervisors wrote and sent to me: theirs already, listed so the
    // picture is whole.
    sentToYou: { observations, walkthroughs, planReviews },
  })
})

// ---- the supervisor's side ----

/// A teacher a supervisor may suggest to: at their own school, and either
/// assigned to them, someone they sent an observation, or any teacher there
/// when they are the school's admin.
async function suggestable(res: Response, meId: string, teacherId: string) {
  const [me, teacher] = await Promise.all([
    prisma.user.findUnique({ where: { id: meId }, select: { id: true, role: true, organizationId: true } }),
    prisma.user.findUnique({ where: { id: teacherId }, select: { id: true, name: true, email: true, organizationId: true, supervisorId: true } }),
  ])
  const sameSchool = !!me?.organizationId && teacher?.organizationId === me.organizationId && teacher.id !== me.id
  const observed = sameSchool && (await prisma.observation.count({ where: { observerId: meId, teacherId, sentAt: { not: null } } })) > 0
  if (!me || !teacher || !sameSchool || !(teacher.supervisorId === meId || observed || me.role === 'org_admin')) {
    res.status(404).json({ error: 'Teacher not found.' })
    return null
  }
  return { me, teacher }
}

growthPlanRouter.post('/suggest', async (req, res) => {
  const meId = req.user!.userId
  const found = await suggestable(res, meId, clean(req.body?.teacherId, 64))
  if (!found) return
  const title = clean(req.body?.title, SUGGESTION_TITLE_MAX)
  const note = clean(req.body?.note, SUGGESTION_NOTE_MAX)
  if (!title) {
    res.status(400).json({ error: 'Name the focus you’re suggesting.' })
    return
  }
  const pending = await prisma.growthSuggestion.count({ where: { supervisorId: meId, teacherId: found.teacher.id, status: 'pending' } })
  if (pending >= 3) {
    res.status(400).json({ error: 'You already have three suggestions waiting for this teacher. Give them time to answer.' })
    return
  }
  const observationId = clean(req.body?.observationId, 64)
  const ownObservation = observationId ? await prisma.observation.count({ where: { id: observationId, observerId: meId, teacherId: found.teacher.id } }) : 0
  const [maskedTitle, maskedNote] = maskStudentNames([title, note]).texts
  await prisma.growthSuggestion.create({
    data: {
      teacherId: found.teacher.id,
      supervisorId: meId,
      organizationId: found.me.organizationId,
      observationId: ownObservation ? observationId : null,
      code: /^[0-9a-z.]{1,8}$/i.test(clean(req.body?.code, 8)) ? clean(req.body?.code, 8) : null,
      title: maskedTitle,
      note: maskedNote,
    },
  })
  res.status(201).json({ status: 'ok' })
})

// A teacher's plan as I may see it: their shared goals while I am their
// supervisor, and what became of my own suggestions.
growthPlanRouter.get('/teacher/:id', async (req, res) => {
  const meId = req.user!.userId
  const found = await suggestable(res, meId, String(req.params.id))
  if (!found) return
  const [plan, mine] = await Promise.all([
    prisma.growthPlan.findUnique({ where: { userId: found.teacher.id }, select: { goals: true, sharedWithId: true, sharedAt: true, startsOn: true, endsOn: true } }),
    prisma.growthSuggestion.findMany({
      where: { supervisorId: meId, teacherId: found.teacher.id },
      orderBy: { createdAt: 'desc' },
      take: 10,
      select: { id: true, title: true, code: true, status: true, createdAt: true },
    }),
  ])
  const shared = !!plan?.sharedWithId && plan.sharedWithId === meId && found.teacher.supervisorId === meId
  res.json({
    teacherName: found.teacher.name ?? found.teacher.email,
    plan: shared ? { sharedAt: plan!.sharedAt, startsOn: plan!.startsOn, endsOn: plan!.endsOn, goals: sharedView(readGoals(plan!.goals)) } : null,
    suggestions: mine,
  })
})
