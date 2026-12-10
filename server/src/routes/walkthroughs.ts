// Walkthroughs (2026-12-03): a supervisor or principal writes up a short
// classroom visit as a letter to the teacher (lib/walkthroughLetter.ts). The
// same people and the same school rule as Observations (observer()). The
// supervisor picks the teacher, writes what they saw, and Wivoza drafts the
// letter; they edit every part and send it. The teacher reads it only once
// sent, under "From my supervisor".

import { Router } from 'express'
import { Prisma } from '../generated/prisma/client.ts'
import { anthropic, CLAUDE_MODEL } from '../lib/anthropic.ts'
import { INSTRUCTION_PRIORITY_NOTICE, PRIVACY_NOTICE } from '../lib/coachPersona.ts'
import { classifyModelError, logModelFailure } from '../lib/modelErrors.ts'
import { prisma } from '../lib/prisma.ts'
import { maskStudentNames } from '../lib/studentNames.ts'
import { checkAndLogUsage } from '../lib/usageLimit.ts'
import { noteCodes, observationQuestions, readAnswers, readNotes, type ObservationReport } from '../lib/observationReport.ts'
import type { ObservationRubric } from '../lib/schoolRubric.ts'
import {
  applyLetterEdits,
  buildWalkthroughPrompt,
  buildWalkthroughRevisePrompt,
  firstName,
  observationAsNotes,
  parseWalkthroughLetter,
  pickMoves,
  buildWalkthroughRestylePrompt,
  isLetterFormat,
  isLetterTone,
  WALKTHROUGH_NOTES_MAX,
  WALKTHROUGH_NOTES_MIN,
  WALKTHROUGH_REQUEST_MAX,
  type WalkthroughLetter,
} from '../lib/walkthroughLetter.ts'
import { observer, schoolTeacher } from './observations.ts'

export const walkthroughsRouter = Router()

const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null)
const firstOf = (list: string | null | undefined) => (list ?? '').split(',').map((s) => s.trim()).filter(Boolean)[0] ?? null
const nameOf = (u: { name: string | null; email: string }) => u.name ?? u.email

const LIST_SELECT = {
  id: true,
  teacherId: true,
  teacherName: true,
  lessonTitle: true,
  gradeLevel: true,
  visitedAt: true,
  status: true,
  sentAt: true,
  createdAt: true,
} as const

async function mine(id: string, supervisorId: string) {
  return prisma.walkthrough.findFirst({ where: { id, supervisorId }, include: { supervisor: { select: { name: true, email: true } } } })
}

function out(w: NonNullable<Awaited<ReturnType<typeof mine>>>) {
  const { supervisor, ...rest } = w
  return { ...rest, supervisorName: nameOf(supervisor), greetingName: firstName(w.teacherName) }
}

/// A visit date from the page ("2026-12-03"), or now. Never in the future.
function visitDate(v: unknown): Date {
  const d = typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? new Date(v.length === 10 ? `${v}T12:00:00` : v) : null
  return d && !Number.isNaN(d.getTime()) && d.getTime() <= Date.now() + 36 * 3600 * 1000 ? d : new Date()
}

const cleanNotes = (v: unknown) => (typeof v === 'string' ? maskStudentNames([v.trim().slice(0, WALKTHROUGH_NOTES_MAX)]).texts[0] : '')

// ---- the teacher's side ----

walkthroughsRouter.get('/received', async (req, res) => {
  const rows = await prisma.walkthrough.findMany({
    where: { teacherId: req.user!.userId, sentAt: { not: null } },
    select: { ...LIST_SELECT, supervisor: { select: { name: true, email: true } } },
    orderBy: { sentAt: 'desc' },
  })
  res.json(rows.map(({ supervisor, ...r }) => ({ ...r, supervisorName: nameOf(supervisor) })))
})

// The letter only: the supervisor's own notes stay with the supervisor.
walkthroughsRouter.get('/received/:id', async (req, res) => {
  const w = await prisma.walkthrough.findFirst({
    where: { id: String(req.params.id), teacherId: req.user!.userId, sentAt: { not: null } },
    include: { supervisor: { select: { name: true, email: true } } },
  })
  if (!w || !w.letter) {
    res.status(404).json({ error: 'Walkthrough note not found.' })
    return
  }
  const { notes: _notes, failureReason: _f, ...rest } = w
  res.json(out(rest as typeof w))
})

// ---- the supervisor's side ----

walkthroughsRouter.get('/', async (req, res) => {
  const me = await observer(req, res)
  if (!me) return
  res.json(await prisma.walkthrough.findMany({ where: { supervisorId: me.id }, select: LIST_SELECT, orderBy: { createdAt: 'desc' } }))
})

walkthroughsRouter.post('/', async (req, res) => {
  const me = await observer(req, res)
  if (!me) return
  const teacherId = typeof req.body?.teacherId === 'string' && req.body.teacherId ? req.body.teacherId : null
  const teacher = teacherId ? await schoolTeacher(teacherId, me) : null
  if (teacherId && !teacher) {
    res.status(400).json({ error: 'That teacher is not at your school.' })
    return
  }
  const teacherName = teacher ? nameOf(teacher) : text(req.body?.teacherName, 120)
  if (!teacherName) {
    res.status(400).json({ error: 'Choose or type the teacher’s name.' })
    return
  }
  const notes = cleanNotes(req.body?.notes)
  if (notes.length < WALKTHROUGH_NOTES_MIN) {
    res.status(400).json({ error: 'Write a few words about what you saw first.' })
    return
  }
  const created = await prisma.walkthrough.create({
    data: {
      supervisorId: me.id,
      organizationId: me.organizationId,
      teacherId: teacher?.id ?? null,
      teacherName,
      lessonTitle: text(req.body?.lessonTitle, 160),
      gradeLevel: text(req.body?.gradeLevel, 40) ?? firstOf(teacher?.gradeLevels),
      visitedAt: visitDate(req.body?.visitedAt),
      notes,
      status: 'generating',
    },
  })
  res.status(201).json(out((await mine(created.id, me.id))!))
  void writeLetter(created.id)
})

// ---- an observation's Walkthrough tab ----

/// The observer's own observation, as the notes its letter is written from.
async function observationFor(observationId: string, observerId: string) {
  const o = await prisma.observation.findFirst({ where: { id: observationId, observerId } })
  if (!o) return null
  const rubric = (o.rubric as ObservationRubric | null) ?? null
  const questions = observationQuestions(rubric)
  const answers = readAnswers(o.answers, questions)
  const report = o.report as ObservationReport | null
  // The observed lesson as Wivoza read it: the Content Specialist's notes and
  // the Insights narratives, when the recording was analyzed.
  const lesson = await prisma.audioSession.findFirst({
    where: { observationId: o.id, status: { in: ['analyzed', 'locked'] } },
    select: {
      classSubject: true,
      classSummary: true,
      contentNotes: true,
      talkNarrative: true,
      questionsNarrative: true,
      checksNarrative: true,
      climateNarrative: true,
    },
  })
  const content = lesson?.contentNotes as { subject?: unknown; notes?: { label?: unknown; text?: unknown }[] } | null
  const taught = [o.subject, o.lessonTitle, typeof content?.subject === 'string' ? content.subject : null, lesson?.classSubject]
    .filter((x): x is string => typeof x === 'string' && !!x.trim())
    .filter((x, i, all) => all.findIndex((y) => y.toLowerCase() === x.toLowerCase()) === i)
    .join(' · ')
  const notes = observationAsNotes({
    notes: readNotes(o.notes, noteCodes(rubric)),
    answers: questions.flatMap((q) => {
      const opt = q.options.find((x) => x.key === answers[q.id])
      return opt && !opt.noEvidence ? [{ question: q.title, answer: opt.label }] : []
    }),
    closingNote: o.closingNote,
    about: report?.about || null,
    components: (report?.components ?? []).map((c) => ({ name: c.name, reason: c.reason, nextStep: c.nextStep })),
    lesson: lesson
      ? {
          taught: taught || null,
          summary: lesson.classSummary,
          content: (content?.notes ?? [])
            .filter((n) => typeof n.text === 'string' && n.text.trim())
            .slice(0, 10)
            .map((n) => ({ label: typeof n.label === 'string' ? n.label : 'Note', text: String(n.text).trim() })),
          insights: (
            [
              ['Talk', lesson.talkNarrative],
              ['Questions', lesson.questionsNarrative],
              ['Checks for understanding', lesson.checksNarrative],
              ['Climate and routines', lesson.climateNarrative],
            ] as const
          ).flatMap(([label, text]) => (text?.trim() ? [{ label, text: text.trim() }] : [])),
        }
      : null,
  })
  return { o, notes }
}

walkthroughsRouter.get('/from-observation/:observationId', async (req, res) => {
  const me = await observer(req, res)
  if (!me) return
  const w = await prisma.walkthrough.findFirst({
    where: { observationId: String(req.params.observationId), supervisorId: me.id },
    include: { supervisor: { select: { name: true, email: true } } },
  })
  res.json(w ? out(w) : null)
})

// Write (or write again) the letter from the observation as it is now. The
// teacher, lesson and date come from the observation; a sent letter is final.
walkthroughsRouter.post('/from-observation/:observationId', async (req, res) => {
  const me = await observer(req, res)
  if (!me) return
  const found = await observationFor(String(req.params.observationId), me.id)
  if (!found) {
    res.status(404).json({ error: 'Observation not found.' })
    return
  }
  const { o, notes } = found
  if (notes.length < WALKTHROUGH_NOTES_MIN) {
    res.status(400).json({ error: 'Add notes or answer the questions first: the note is written from them.' })
    return
  }
  const existing = await prisma.walkthrough.findUnique({ where: { observationId: o.id } })
  if (existing && (existing.supervisorId !== me.id || existing.sentAt)) {
    res.status(400).json({ error: 'This walkthrough note was already sent.' })
    return
  }
  const data = {
    teacherId: o.teacherId,
    teacherName: o.teacherName,
    lessonTitle: o.lessonTitle ?? o.subject,
    gradeLevel: o.gradeLevel,
    visitedAt: o.observedAt,
    notes: maskStudentNames([notes]).texts[0],
    status: 'generating',
    failureReason: null,
  }
  const w = existing
    ? await prisma.walkthrough.update({ where: { id: existing.id }, data })
    : await prisma.walkthrough.create({ data: { ...data, supervisorId: me.id, organizationId: me.organizationId, observationId: o.id } })
  res.status(existing ? 202 : 201).json(out((await mine(w.id, me.id))!))
  void writeLetter(w.id)
})

walkthroughsRouter.get('/:id', async (req, res) => {
  const me = await observer(req, res)
  if (!me) return
  const w = await mine(String(req.params.id), me.id)
  if (!w) {
    res.status(404).json({ error: 'Walkthrough note not found.' })
    return
  }
  res.json(out(w))
})

// The teacher (link a typed name to the account), the lesson, the date and
// the notes, before sending.
walkthroughsRouter.patch('/:id', async (req, res) => {
  const me = await observer(req, res)
  if (!me) return
  const w = await mine(String(req.params.id), me.id)
  if (!w || w.sentAt) {
    res.status(w ? 400 : 404).json({ error: w ? 'This walkthrough note was already sent.' : 'Walkthrough note not found.' })
    return
  }
  const body = req.body ?? {}
  const data: Record<string, unknown> = {}
  if ('teacherId' in body) {
    const id = typeof body.teacherId === 'string' && body.teacherId ? body.teacherId : null
    if (id) {
      const t = await schoolTeacher(id, me)
      if (!t) {
        res.status(400).json({ error: 'That teacher is not at your school.' })
        return
      }
      data.teacherId = t.id
      data.teacherName = nameOf(t)
    } else {
      data.teacherId = null
      const typed = text(body.teacherName, 120)
      if (typed) data.teacherName = typed
    }
  }
  for (const [key, max] of [['lessonTitle', 160], ['gradeLevel', 40]] as const) {
    if (key in body) data[key] = text(body[key], max)
  }
  if ('visitedAt' in body) data.visitedAt = visitDate(body.visitedAt)
  if ('notes' in body) {
    const notes = cleanNotes(body.notes)
    if (notes.length < WALKTHROUGH_NOTES_MIN) {
      res.status(400).json({ error: 'Write a few words about what you saw first.' })
      return
    }
    data.notes = notes
  }
  await prisma.walkthrough.update({ where: { id: w.id }, data })
  res.json(out((await mine(w.id, me.id))!))
})

// The supervisor's edits to the letter.
walkthroughsRouter.put('/:id/letter', async (req, res) => {
  const me = await observer(req, res)
  if (!me) return
  const w = await mine(String(req.params.id), me.id)
  const letter = w?.letter as WalkthroughLetter | null
  if (!w || !letter || w.status !== 'draft') {
    res.status(w ? 400 : 404).json({ error: w ? 'Only a draft can be changed.' : 'Walkthrough note not found.' })
    return
  }
  await prisma.walkthrough.update({ where: { id: w.id }, data: { letter: applyLetterEdits(letter, req.body ?? {}) } })
  res.json(out((await mine(w.id, me.id))!))
})

// "Ask Wivoza": the supervisor asks for a change in their own words and gets
// the same letter back, changed only as asked. The page sends the letter as
// it is on screen (edits not yet saved count). Waits for the answer: a letter
// is short, and the page shows the change at once.
walkthroughsRouter.post('/:id/revise', async (req, res) => {
  const me = await observer(req, res)
  if (!me) return
  const w = await mine(String(req.params.id), me.id)
  const stored = w?.letter as WalkthroughLetter | null
  if (!w || !stored || w.status !== 'draft') {
    res.status(w ? 400 : 404).json({ error: w ? 'Only a draft can be changed.' : 'Walkthrough note not found.' })
    return
  }
  const ask = text(req.body?.request, WALKTHROUGH_REQUEST_MAX)
  if (!ask) {
    res.status(400).json({ error: 'Say what you’d like changed.' })
    return
  }
  const denied = await checkAndLogUsage(me.id, 'walkthrough')
  if (denied) {
    res.status(429).json({ error: denied })
    return
  }
  const current = req.body?.letter && typeof req.body.letter === 'object' ? applyLetterEdits(stored, req.body.letter) : stored
  try {
    const system = buildWalkthroughRevisePrompt({
      teacherFirstName: firstName(w.teacherName),
      supervisorName: nameOf(w.supervisor),
      notes: w.notes,
      fromObservation: !!w.observationId,
      letter: current,
      sharedRules: `${INSTRUCTION_PRIORITY_NOTICE}\n${PRIVACY_NOTICE}`,
    })
    const resp = await anthropic.messages.create({
      model: CLAUDE_MODEL,
      max_tokens: 2000,
      system,
      messages: [{ role: 'user', content: maskStudentNames([ask]).texts[0] }],
    })
    const letter = parseWalkthroughLetter(resp.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n'), { strengths: 6, improvements: 2 }, current)
    if (!letter) {
      res.status(502).json({ error: 'Wivoza couldn’t make that change. Your note is unchanged; try saying it another way.' })
      return
    }
    const saved = await prisma.walkthrough.updateMany({ where: { id: w.id, status: 'draft' }, data: { letter } })
    if (saved.count === 0) {
      res.status(400).json({ error: 'Only a draft can be changed.' })
      return
    }
    res.json(out((await mine(w.id, me.id))!))
  } catch (error) {
    const failure = classifyModelError(error, 'Could not change the note')
    logModelFailure('[walkthroughs] revise failed:', failure, error)
    res.status(502).json({ error: `${failure.message} Your note is unchanged.` })
  }
})

// A tone ("Firmer", "Coaching"...) or a format (bullet points, Glow and Grow or narrative
// paragraphs) the supervisor picked: the whole letter rewritten in it, every
// fact kept. Like Ask Wivoza, it works on the letter as it is on screen.
walkthroughsRouter.post('/:id/restyle', async (req, res) => {
  const me = await observer(req, res)
  if (!me) return
  const w = await mine(String(req.params.id), me.id)
  const stored = w?.letter as WalkthroughLetter | null
  if (!w || !stored || w.status !== 'draft') {
    res.status(w ? 400 : 404).json({ error: w ? 'Only a draft can be changed.' : 'Walkthrough note not found.' })
    return
  }
  const tone = isLetterTone(req.body?.tone) ? req.body.tone : null
  const shorter = req.body?.shorter === true
  const current = req.body?.letter && typeof req.body.letter === 'object' ? applyLetterEdits(stored, req.body.letter) : stored
  const format = isLetterFormat(req.body?.format) ? req.body.format : (current.format ?? 'list')
  if (!tone && !shorter && format === (current.format ?? 'list')) {
    res.status(400).json({ error: 'Choose a tone, a format or a shorter note.' })
    return
  }
  const denied = await checkAndLogUsage(me.id, 'walkthrough')
  if (denied) {
    res.status(429).json({ error: denied })
    return
  }
  try {
    const system = buildWalkthroughRestylePrompt({
      teacherFirstName: firstName(w.teacherName),
      supervisorName: nameOf(w.supervisor),
      notes: w.notes,
      fromObservation: !!w.observationId,
      letter: current,
      format,
      tone,
      shorter,
      sharedRules: `${INSTRUCTION_PRIORITY_NOTICE}\n${PRIVACY_NOTICE}`,
    })
    const resp = await anthropic.messages.create({ model: CLAUDE_MODEL, max_tokens: 2000, system, messages: [{ role: 'user', content: 'Rewrite the letter now.' }] })
    const letter = parseWalkthroughLetter(
      resp.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n'),
      { strengths: 6, improvements: 2 },
      // A format or length change alone keeps the tone picked before;
      // "shorter" is a length, never the letter's tone.
      // The opening and ending it was asked for stay with it.
      { format, tone: tone && tone !== 'shorter' ? tone : current.tone === 'shorter' ? null : (current.tone ?? null), opening: current.opening, ending: current.ending },
    )
    if (!letter) {
      res.status(502).json({ error: 'Wivoza couldn’t rewrite the note. It is unchanged; please try again.' })
      return
    }
    const saved = await prisma.walkthrough.updateMany({ where: { id: w.id, status: 'draft' }, data: { letter } })
    if (saved.count === 0) {
      res.status(400).json({ error: 'Only a draft can be changed.' })
      return
    }
    res.json(out((await mine(w.id, me.id))!))
  } catch (error) {
    const failure = classifyModelError(error, 'Could not rewrite the note')
    logModelFailure('[walkthroughs] restyle failed:', failure, error)
    res.status(502).json({ error: `${failure.message} Your note is unchanged.` })
  }
})

// Write the letter again from the notes: after a failure, an edit to the
// notes, or to start over.
walkthroughsRouter.post('/:id/generate', async (req, res) => {
  const me = await observer(req, res)
  if (!me) return
  const w = await mine(String(req.params.id), me.id)
  if (!w || w.sentAt || !['draft', 'failed'].includes(w.status)) {
    res.status(w ? 400 : 404).json({ error: w ? 'This note can’t be written again now.' : 'Walkthrough note not found.' })
    return
  }
  await prisma.walkthrough.update({ where: { id: w.id }, data: { status: 'generating', failureReason: null } })
  res.status(202).json(out((await mine(w.id, me.id))!))
  void writeLetter(w.id)
})

walkthroughsRouter.post('/:id/send', async (req, res) => {
  const me = await observer(req, res)
  if (!me) return
  const w = await mine(String(req.params.id), me.id)
  if (!w || w.status !== 'draft' || !w.letter) {
    res.status(w ? 400 : 404).json({ error: w ? 'Only a finished draft can be sent.' : 'Walkthrough note not found.' })
    return
  }
  if (!w.teacherId || !(await schoolTeacher(w.teacherId, me))) {
    res.status(400).json({ error: 'Choose the teacher from your school before sending. A typed name can’t receive it in Wivoza.' })
    return
  }
  await prisma.walkthrough.update({ where: { id: w.id }, data: { status: 'sent', sentAt: new Date() } })
  res.json(out((await mine(w.id, me.id))!))
})

// Any of the supervisor's own walkthroughs; a sent one also leaves the
// teacher's page (the page says so first).
walkthroughsRouter.delete('/:id', async (req, res) => {
  const me = await observer(req, res)
  if (!me) return
  const w = await mine(String(req.params.id), me.id)
  if (!w) {
    res.status(404).json({ error: 'Walkthrough note not found.' })
    return
  }
  await prisma.walkthrough.delete({ where: { id: w.id } })
  res.json({ ok: true })
})

// ---- writing the letter ----

export async function writeLetter(id: string): Promise<void> {
  const w = await prisma.walkthrough.findUnique({ where: { id }, include: { supervisor: { select: { name: true, email: true } } } })
  if (!w || w.status !== 'generating') return
  const fail = (reason: string) => prisma.walkthrough.update({ where: { id }, data: { status: 'failed', failureReason: reason } })
  const denied = await checkAndLogUsage(w.supervisorId, 'walkthrough')
  if (denied) {
    await fail(denied)
    return
  }
  // Written again, it keeps the tone and format the supervisor chose.
  const before = w.letter as WalkthroughLetter | null
  const style = { format: isLetterFormat(before?.format) ? before.format : undefined, tone: isLetterTone(before?.tone) ? before.tone : null }
  // How it opens and ends: whatever this supervisor's last letters didn't
  // (2026-12-08). Written again, it moves on to the next one too.
  const recent = await prisma.walkthrough.findMany({
    where: { supervisorId: w.supervisorId, id: { not: id }, letter: { not: Prisma.DbNull } },
    orderBy: { createdAt: 'desc' },
    take: 8,
    select: { letter: true },
  })
  const moves = pickMoves([before, ...recent.map((r) => r.letter as WalkthroughLetter | null)])
  try {
    const system = buildWalkthroughPrompt({
      teacherFirstName: firstName(w.teacherName),
      supervisorName: nameOf(w.supervisor),
      lessonTitle: w.lessonTitle,
      grade: w.gradeLevel,
      notes: w.notes,
      fromObservation: !!w.observationId,
      ...style,
      ...moves,
      sharedRules: `${INSTRUCTION_PRIORITY_NOTICE}\n${PRIVACY_NOTICE}`,
    })
    const resp = await anthropic.messages.create({ model: CLAUDE_MODEL, max_tokens: 1500, system, messages: [{ role: 'user', content: 'Write the letter now.' }] })
    const letter = parseWalkthroughLetter(resp.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n'), undefined, { ...style, opening: moves.opening, ending: moves.ending })
    if (!letter) {
      await fail('Could not write the note. Please try again.')
      return
    }
    // Only if nobody sent or deleted it meanwhile.
    await prisma.walkthrough.updateMany({ where: { id, status: 'generating' }, data: { status: 'draft', letter } })
  } catch (error) {
    const failure = classifyModelError(error, 'Could not write the note')
    logModelFailure('[walkthroughs] letter failed:', failure, error)
    await fail(failure.message).catch(() => null)
  }
}
