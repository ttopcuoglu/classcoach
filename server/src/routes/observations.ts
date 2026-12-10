// Supervisor classroom observations (2026-11-24). Only someone the school made
// a supervisor (they supervise at least one teacher) can observe. The
// supervisor picks a teacher at their school (or types a name), records the
// lesson, answers ten Danielson questions, may attach the plan, and Wivoza
// writes a draft from all of it (lib/observationReport.ts). The supervisor sets
// the levels and sends it; the teacher reads it only once sent, and only when
// it is linked to their account. The audio is never kept, and student names
// are masked before the transcript is saved.

import { Router, type Response } from 'express'
import multer from 'multer'
import { unlink } from 'node:fs/promises'
import { anthropic, CLAUDE_MODEL } from '../lib/anthropic.ts'
import { INSTRUCTION_PRIORITY_NOTICE, PRIVACY_NOTICE, TRANSCRIPT_RELIABILITY_NOTICE } from '../lib/coachPersona.ts'
import { transcribeAudioFile } from '../lib/deepgram.ts'
import { extractInChild } from '../lib/extractInChild.ts'
import { planPhotoDenied } from '../lib/planPhoto.ts'
import { sendExtractionError } from '../lib/extractHttp.ts'
import { classifyModelError, logModelFailure } from '../lib/modelErrors.ts'
import {
  buildObservationPrompt,
  buildOverallPrompt,
  buildRubricObservationPrompt,
  noteCodes,
  observationQuestions,
  reportScale,
  parseOverall,
  type ObservationContentNote,
  observationEvidence,
  OBSERVATION_CLOSING_MAX,
  OBSERVATION_COMMENTS_MAX,
  parseObservationReport,
  professionalDefaults,
  readAnswers,
  newNoteId,
  OBSERVATION_NOTE_MAX,
  readNotes,
  type ObservationReport,
  type ObservationUtterance,
  reportForTeacher,
  unconfirmedCodes,
} from '../lib/observationReport.ts'
import { Prisma } from '../generated/prisma/client.ts'
import { prisma } from '../lib/prisma.ts'
import { buildRubricEvidence } from '../lib/rubricLens.ts'
import { parseLevelTrace } from '../lib/settleTime.ts'
import { buildSoundTimeline } from '../lib/soundTimeline.ts'
import { buildPlanningPrompt, parsePlanning, planSections, PLAN_TEXT_MAX, type PlanSection } from '../lib/selfEvalReport.ts'
import { activeRubricFor } from '../lib/schoolRubricStore.ts'
import type { ObservationRubric } from '../lib/schoolRubric.ts'
import { maskStudentNames } from '../lib/studentNames.ts'
import { typedNameKey } from '../lib/teacherRecord.ts'
import { checkAndLogUsage } from '../lib/usageLimit.ts'
import { writeContentNotes } from './audioSessions.ts'

export const observationsRouter = Router()

const audioUpload = multer({ storage: multer.diskStorage({}), limits: { fileSize: 200 * 1024 * 1024 } })
const planUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } })

async function discard(filePath: string | undefined) {
  if (!filePath) return
  try {
    await unlink(filePath)
  } catch (error) {
    console.error('[observations] could not remove uploaded audio:', error)
  }
}

/// The school's own rubric this observation uses, or null for Danielson.
export const rubricOf = (o: { rubric?: unknown }) => (o.rubric && typeof o.rubric === 'object' ? (o.rubric as ObservationRubric) : null)

const firstOf = (list: string | null | undefined) => (list ?? '').split(',').map((s) => s.trim()).filter(Boolean)[0] ?? null

/// The signed-in person, if the school made them a supervisor.
/// Someone who may observe and review: a supervisor (supervises at least one
/// teacher), or a school's principal (org_admin) with a school, who has the
/// same menu (the user's call, 2026-12-03).
export async function observer(req: { user?: { userId: string } }, res: Response) {
  const me = await prisma.user.findUnique({ where: { id: req.user!.userId }, select: { id: true, organizationId: true, role: true } })
  const principal = me?.role === 'org_admin' && !!me.organizationId
  const supervises = me && !principal ? await prisma.user.count({ where: { supervisorId: me.id } }) : 0
  if (!me || (!principal && supervises === 0)) {
    res.status(403).json({ error: 'Observations are for supervisors.' })
    return null
  }
  return me
}

/// Sent, or finished without sending (2026-12-08): no longer editable.
export const isFinal = (o: { sentAt: Date | null; status: string }) => !!o.sentAt || o.status === 'finished'

/// Same typed name ("Ms. Rivera" = "ms rivera").
export function sameTypedName(a: string, b: string) {
  return typedNameKey(a) !== '' && typedNameKey(a) === typedNameKey(b)
}

async function mine(id: string, observerId: string) {
  return prisma.observation.findFirst({ where: { id, observerId }, include: { session: { select: { id: true, status: true } } } })
}

/// A teacher at the observer's own school, never themselves.
export async function schoolTeacher(teacherId: string, me: { id: string; organizationId: string | null }) {
  if (!me.organizationId || teacherId === me.id) return null
  return prisma.user.findFirst({
    where: { id: teacherId, organizationId: me.organizationId },
    select: { id: true, name: true, email: true, subjects: true, gradeLevels: true },
  })
}

const LIST_SELECT = {
  id: true,
  teacherId: true,
  teacherName: true,
  lessonTitle: true,
  subject: true,
  gradeLevel: true,
  observedAt: true,
  durationSec: true,
  status: true,
  sentAt: true,
} as const

/// What the observer's page reads. The transcript stays on the server.
function forObserver(o: NonNullable<Awaited<ReturnType<typeof mine>>>) {
  const { transcript, plan, session, ...rest } = o
  const p = plan as { label?: string; sections?: PlanSection[] } | null
  return {
    ...rest,
    // The recording, as a lesson (Summary, Insights, Content Specialist):
    // its id, and where its transcription and analysis have got to.
    sessionId: session?.id ?? null,
    sessionStatus: session?.status ?? null,
    hasRecording: (Array.isArray(transcript) && transcript.length > 0) || session?.status === 'analyzed',
    plan: p ? { label: p.label ?? 'Lesson plan', sections: p.sections?.length ?? 0 } : null,
  }
}

// ---- the teacher's side: what was sent to me ----

observationsRouter.get('/received', async (req, res) => {
  const rows = await prisma.observation.findMany({
    where: { teacherId: req.user!.userId, sentAt: { not: null } },
    select: { ...LIST_SELECT, observer: { select: { name: true, email: true } } },
    orderBy: { sentAt: 'desc' },
  })
  res.json(rows.map(({ observer: o, ...r }) => ({ ...r, observerName: o.name ?? o.email })))
})

observationsRouter.get('/received/:id', async (req, res) => {
  const o = await prisma.observation.findFirst({
    where: { id: String(req.params.id), teacherId: req.user!.userId, sentAt: { not: null } },
    select: { ...LIST_SELECT, report: true, observer: { select: { name: true, email: true } } },
  })
  if (!o || !o.report) {
    res.status(404).json({ error: 'Observation not found.' })
    return
  }
  const { observer: by, report, ...rest } = o
  const lesson = await prisma.audioSession.findFirst({ where: { observationId: o.id, status: { in: ['analyzed', 'locked'] } }, select: { id: true } })
  res.json({ ...rest, report: reportForTeacher(report as ObservationReport), observerName: by.name ?? by.email, hasLesson: !!lesson })
})

// The recording as a lesson, read-only, for the teacher it was sent to: what
// the Summary, Insights and Content Specialist tabs draw. Only once sent, and
// only the analyzed lesson (it is the teacher's own class).
observationsRouter.get('/received/:id/lesson', async (req, res) => {
  const o = await prisma.observation.findFirst({
    where: { id: String(req.params.id), teacherId: req.user!.userId, sentAt: { not: null } },
    select: { id: true },
  })
  const lesson = o
    ? await prisma.audioSession.findFirst({
        where: { observationId: o.id, status: { in: ['analyzed', 'locked'] } },
        include: { segments: { where: { speakerLabel: { not: 'Video' } }, orderBy: { startSec: 'asc' } } },
      })
    : null
  if (!lesson) {
    res.status(404).json({ error: 'Not found.' })
    return
  }
  const soundTimeline = buildSoundTimeline(parseLevelTrace(lesson.levelTrace), lesson.segments, lesson.durationSec)
  // Read-only on the teacher's side: nothing there may write to it.
  res.json({ ...lesson, soundTimeline, status: 'locked' })
})

// ---- the supervisor's side ----

// Teachers at my school for the Teacher box: matched on name or email as I
// type; with nothing typed, the teachers I supervise first.
observationsRouter.get('/teachers', async (req, res) => {
  const me = await observer(req, res)
  if (!me) return
  if (!me.organizationId) {
    res.json([])
    return
  }
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 80) : ''
  const rows = await prisma.user.findMany({
    where: {
      organizationId: me.organizationId,
      id: { not: me.id },
      ...(q ? { OR: [{ name: { contains: q, mode: 'insensitive' } }, { email: { contains: q, mode: 'insensitive' } }] } : {}),
    },
    select: { id: true, name: true, email: true, subjects: true, gradeLevels: true, supervisorId: true },
    orderBy: [{ name: 'asc' }, { email: 'asc' }],
    take: q ? 8 : 60,
  })
  const sorted = q ? rows : [...rows.filter((r) => r.supervisorId === me.id), ...rows.filter((r) => r.supervisorId !== me.id)]
  res.json(
    sorted.map((r) => ({
      id: r.id,
      name: r.name ?? r.email,
      email: r.email,
      subject: firstOf(r.subjects),
      gradeLevel: firstOf(r.gradeLevels),
      mine: r.supervisorId === me.id,
    })),
  )
})

/// How long a recording counts as still going: past this, one left behind
/// (a phone closed mid-lesson) no longer locks Record on other devices.
const RECORDING_LOCK_MS = 4 * 60 * 60 * 1000

/// My observation being recorded right now on some device, if any.
async function recordingNow(observerId: string, exceptId?: string) {
  return prisma.observation.findFirst({
    where: {
      observerId,
      ...(exceptId ? { id: { not: exceptId } } : {}),
      sentAt: null,
      answeredAt: null,
      observedAt: { gt: new Date(Date.now() - RECORDING_LOCK_MS) },
      session: { status: 'recording' },
    },
    select: { id: true, observedAt: true },
  })
}

observationsRouter.get('/', async (req, res) => {
  const me = await observer(req, res)
  if (!me) return
  const [rows, live] = await Promise.all([
    prisma.observation.findMany({
      where: { observerId: me.id },
      select: { ...LIST_SELECT, session: { select: { status: true, durationSec: true } } },
      orderBy: { observedAt: 'desc' },
    }),
    recordingNow(me.id),
  ])
  // Which one is being recorded now, so Record is locked on every other device.
  res.json(
    rows.map(({ session, ...r }) => ({
      ...r,
      // A recording that arrived from a watch or another device has its
      // length on the lesson, not yet on the observation.
      durationSec: r.durationSec ?? session?.durationSec ?? null,
      recordingNow: r.id === live?.id,
      step: observationStep(r.status, session?.status ?? null),
    })),
  )
})

/// Where an observation stands, for the list's label (2026-12-07). Its own
/// status stays "recording" until the questions are answered, even once the
/// audio is uploaded and transcribed, so a finished watch recording read
/// "Not recorded yet". The lesson's status says what's really next. Null:
/// the status says it well enough.
export function observationStep(status: string, sessionStatus: string | null): 'not_recorded' | 'processing' | 'pick_voice' | 'add_answers' | null {
  if (sessionStatus === 'tagging' && !['draft', 'sent', 'finished', 'failed', 'pending', 'generating'].includes(status)) return 'pick_voice'
  if (status !== 'recording') return null
  if (sessionStatus === 'transcribing' || sessionStatus === 'analyzing') return 'processing'
  // Transcribed and read, or no usable recording: the questions are next.
  if (sessionStatus === 'analyzed' || sessionStatus === 'failed') return 'add_answers'
  return 'not_recorded'
}

const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null)

observationsRouter.post('/', async (req, res) => {
  const me = await observer(req, res)
  if (!me) return
  // One recording at a time: a second device can't start another while one is
  // going (the user's call, 2026-11-24), unless it says that one stopped.
  const live = req.body?.force === true ? null : await recordingNow(me.id)
  if (live) {
    res.status(409).json({ error: 'You are already recording an observation on another device.', recordingId: live.id })
    return
  }
  const teacherId = typeof req.body?.teacherId === 'string' && req.body.teacherId ? req.body.teacherId : null
  let teacher: Awaited<ReturnType<typeof schoolTeacher>> = null
  if (teacherId) {
    teacher = await schoolTeacher(teacherId, me)
    if (!teacher) {
      res.status(400).json({ error: 'That teacher is not at your school.' })
      return
    }
  }
  // Since 2026-11-24 a supervisor can press New Observation and record at
  // once, like a teacher recording a lesson: who was observed is filled in
  // after Stop, and required only before the report is prepared (/answers).
  const teacherName = teacher ? (teacher.name ?? teacher.email) : (text(req.body?.teacherName, 120) ?? '')
  // The school's own rubric, if it switched one on: this observation keeps a
  // copy, so later edits to the rubric never change it.
  const rubric = me.organizationId ? await activeRubricFor(me.organizationId) : null
  const created = await prisma.observation.create({
    data: {
      observerId: me.id,
      organizationId: me.organizationId,
      ...(rubric ? { rubric } : {}),
      teacherId: teacher?.id ?? null,
      teacherName,
      lessonTitle: text(req.body?.lessonTitle, 160),
      subject: text(req.body?.subject, 80) ?? firstOf(teacher?.subjects),
      gradeLevel: text(req.body?.gradeLevel, 40) ?? firstOf(teacher?.gradeLevels),
      // The recording goes through the same pipeline as a teacher's own
      // lesson (transcribe, the observer picks the teacher's voice, analyze),
      // so the report can carry Summary, Insights and the Content Specialist.
      // Owned by the observer; hidden from their own Lesson Debrief list and
      // from every school count by observationId.
      session: {
        create: {
          userId: me.id,
          teacherName: teacherName || null,
          classSubject: text(req.body?.subject, 80) ?? firstOf(teacher?.subjects) ?? text(req.body?.lessonTitle, 160),
          gradeLevel: text(req.body?.gradeLevel, 40) ?? firstOf(teacher?.gradeLevels),
          sessionDate: new Date(),
          // The observer is told on the recording screen to let the teacher
          // know; there is no teacher recording notice to point to here.
          consentConfirmed: true,
        },
      },
    },
  })
  res.status(201).json(forObserver((await mine(created.id, me.id))!))
})

observationsRouter.get('/:id', async (req, res) => {
  const me = await observer(req, res)
  if (!me) return
  const o = await mine(String(req.params.id), me.id)
  if (!o) {
    res.status(404).json({ error: 'Observation not found.' })
    return
  }
  // Answered and waiting: start the draft if the recording has finished since
  // (or failed). Safe to repeat: generateWhenReady claims the row first.
  if (o.answeredAt && !o.sentAt && !o.report && o.status !== 'generating') void generateWhenReady(o.id)
  res.json(forObserver(o))
})

// The start screen, changed later: teacher, lesson, subject, grade, date.
observationsRouter.patch('/:id', async (req, res) => {
  const me = await observer(req, res)
  if (!me) return
  const o = await mine(String(req.params.id), me.id)
  if (!o || isFinal(o)) {
    res.status(o ? 400 : 404).json({ error: o ? 'This observation was already sent.' : 'Observation not found.' })
    return
  }
  const data: Record<string, unknown> = {}
  if ('teacherId' in (req.body ?? {})) {
    const id = typeof req.body.teacherId === 'string' && req.body.teacherId ? req.body.teacherId : null
    if (id) {
      const t = await schoolTeacher(id, me)
      if (!t) {
        res.status(400).json({ error: 'That teacher is not at your school.' })
        return
      }
      data.teacherId = t.id
      data.teacherName = t.name ?? t.email
      // Subject and grade from the teacher's profile, where not given.
      if (!o.subject && !('subject' in req.body)) data.subject = firstOf(t.subjects)
      if (!o.gradeLevel && !('gradeLevel' in req.body)) data.gradeLevel = firstOf(t.gradeLevels)
    } else {
      data.teacherId = null
      const typed = text(req.body.teacherName, 120)
      if (typed) data.teacherName = typed
    }
  } else if (text(req.body?.teacherName, 120) && !o.teacherId) {
    data.teacherName = text(req.body.teacherName, 120)
  }
  for (const [key, max] of [['lessonTitle', 160], ['subject', 80], ['gradeLevel', 40]] as const) {
    if (key in (req.body ?? {})) data[key] = text(req.body[key], max)
  }
  if (typeof req.body?.observedAt === 'string') {
    const d = new Date(req.body.observedAt)
    if (!Number.isNaN(d.getTime())) data.observedAt = d
  }
  // A device started recording: dated now, and the lesson marked recording
  // so another device opening it shows the notes-only view (2026-11-24).
  // Already recording on another device: refused unless this one is taking
  // over a recording that stopped there ("Record here instead").
  if (req.body?.recording === true && o.session?.status === 'recording' && req.body?.takeOver !== true) {
    res.status(409).json({ error: 'This observation is already being recorded on another device.', recordingId: o.id })
    return
  }
  if (req.body?.recording === true && req.body?.takeOver !== true) {
    const other = await recordingNow(me.id, o.id)
    if (other) {
      res.status(409).json({ error: 'You are already recording an observation on another device.', recordingId: other.id })
      return
    }
  }
  const startedRecording = req.body?.recording === true && !!o.session && ['setup', 'recording'].includes(o.session.status)
  if (startedRecording) data.observedAt = new Date()
  const saved = await prisma.observation.update({ where: { id: o.id }, data })
  if (startedRecording) await prisma.audioSession.update({ where: { id: o.session!.id }, data: { status: 'recording' } })
  // The recording's own lesson header follows: who, what, grade, when.
  if (o.session) {
    await prisma.audioSession.update({
      where: { id: o.session.id },
      data: {
        teacherName: saved.teacherName || null,
        classSubject: saved.subject ?? saved.lessonTitle,
        gradeLevel: saved.gradeLevel,
        sessionDate: saved.observedAt,
      },
    })
  }
  res.json(forObserver((await mine(o.id, me.id))!))
})

// The recording, handed over when the supervisor presses Stop. Transcribed in
// the background while they answer the questions; the audio is deleted after.
observationsRouter.post('/:id/audio', audioUpload.single('audio'), async (req, res) => {
  const me = await observer(req, res)
  if (!me) {
    await discard(req.file?.path)
    return
  }
  const o = await mine(String(req.params.id), me.id)
  if (!o || o.status !== 'recording') {
    await discard(req.file?.path)
    res.status(o ? 400 : 404).json({ error: o ? 'This observation already has its recording.' : 'Observation not found.' })
    return
  }
  if (!req.file) {
    res.status(400).json({ error: 'No audio received.' })
    return
  }
  const recordedSec = Number(req.body?.durationSec)
  await prisma.observation.update({
    where: { id: o.id },
    data: { status: 'transcribing', ...(Number.isFinite(recordedSec) && recordedSec > 0 ? { durationSec: Math.round(recordedSec) } : {}) },
  })
  res.status(202).json({ status: 'transcribing' })

  const { path, mimetype } = req.file
  void (async () => {
    try {
      const utterances = await transcribeAudioFile(path, mimetype)
      if (utterances.length === 0) throw Object.assign(new Error('No speech'), { code: 'NO_SPEECH' })
      const masked = maskStudentNames(utterances.map((u) => u.transcript)).texts
      const transcript: ObservationUtterance[] = utterances.map((u, i) => ({ speaker: u.speaker, startSec: u.start, endSec: u.end, text: masked[i] }))
      await prisma.observation.update({
        where: { id: o.id },
        data: {
          status: 'transcribed',
          transcript,
          ...(Number.isFinite(recordedSec) && recordedSec > 0 ? {} : { durationSec: Math.round(Math.max(...utterances.map((u) => u.end))) }),
        },
      })
    } catch (error) {
      const noSpeech = (error as { code?: string }).code === 'NO_SPEECH'
      if (!noSpeech) console.error('[observations] transcription failed:', error)
      await prisma.observation.update({
        where: { id: o.id },
        data: {
          status: 'no_recording',
          failureReason: noSpeech ? 'No speech was heard in the recording.' : 'The recording could not be transcribed.',
        },
      })
    } finally {
      await discard(path)
    }
    await generateWhenReady(o.id)
  })()
})

observationsRouter.post('/:id/plan', planUpload.single('file'), async (req, res) => {
  const me = await observer(req, res)
  if (!me) return
  const o = await mine(String(req.params.id), me.id)
  if (!o || isFinal(o)) {
    res.status(o ? 400 : 404).json({ error: o ? 'This observation was already sent.' : 'Observation not found.' })
    return
  }
  let raw = ''
  let label = 'Pasted plan'
  if (req.file) {
    const denied = await planPhotoDenied(me.id, req.file)
    if (denied) {
      res.status(429).json({ error: denied })
      return
    }
    try {
      raw = (await extractInChild(req.file.buffer, req.file.originalname, { reading: 'plan' })).text
    } catch (error) {
      if (sendExtractionError(res, error, 'observation-plan', req.file)) return
      res.status(502).json({ error: 'Could not read that file. Please try pasting the plan instead.' })
      return
    }
    label = req.file.originalname
  } else if (typeof req.body?.text === 'string') {
    raw = req.body.text
  }
  // Names in a plan (a seating chart, a student example) are masked like a
  // transcript's before anything is kept, as a plan review's are.
  const sections = planSections(maskStudentNames([raw.slice(0, PLAN_TEXT_MAX)]).texts[0])
  if (sections.length === 0 || raw.trim().length < 80) {
    res.status(400).json({ error: 'That plan is too short to read.' })
    return
  }
  await prisma.observation.update({ where: { id: o.id }, data: { plan: { label: label.slice(0, 120), sections } } })
  res.json(forObserver((await mine(o.id, me.id))!))
})

observationsRouter.delete('/:id/plan', async (req, res) => {
  const me = await observer(req, res)
  if (!me) return
  const o = await mine(String(req.params.id), me.id)
  if (!o || isFinal(o)) {
    res.status(o ? 400 : 404).json({ error: o ? 'This observation was already sent.' : 'Observation not found.' })
    return
  }
  await prisma.observation.update({ where: { id: o.id }, data: { plan: Prisma.DbNull } })
  res.json(forObserver((await mine(o.id, me.id))!))
})

// One note, saved as it is written, from whichever device: its time is how
// far into the recording it was written (from when recording started).
observationsRouter.post('/:id/notes', async (req, res) => {
  const me = await observer(req, res)
  if (!me) return
  const o = await mine(String(req.params.id), me.id)
  if (!o || isFinal(o)) {
    res.status(o ? 400 : 404).json({ error: o ? 'This observation was already sent.' : 'Observation not found.' })
    return
  }
  const raw = text(req.body?.text, OBSERVATION_NOTE_MAX)
  if (!raw) {
    res.status(400).json({ error: 'Write the note first.' })
    return
  }
  const sinceStart = Math.max(0, Math.round((Date.now() - o.observedAt.getTime()) / 1000))
  const atSec = o.durationSec != null && o.session?.status !== 'recording' ? Math.min(sinceStart, o.durationSec) : sinceStart
  const codes = noteCodes(rubricOf(o))
  const code = typeof req.body?.code === 'string' && codes.has(req.body.code) ? req.body.code : null
  const note = { id: newNoteId(), atSec, text: maskStudentNames([raw]).texts[0], code }
  // Read and written in one step, so two devices adding at once keep both.
  const notes = await prisma.$transaction(async (tx) => {
    const row = await tx.observation.findUnique({ where: { id: o.id }, select: { notes: true } })
    const next = readNotes([...readNotes(row?.notes, codes), note], codes)
    await tx.observation.update({ where: { id: o.id }, data: { notes: next } })
    return next
  })
  res.status(201).json({ notes })
})

observationsRouter.delete('/:id/notes/:noteId', async (req, res) => {
  const me = await observer(req, res)
  if (!me) return
  const o = await mine(String(req.params.id), me.id)
  if (!o || isFinal(o)) {
    res.status(o ? 400 : 404).json({ error: o ? 'This observation was already sent.' : 'Observation not found.' })
    return
  }
  const notes = await prisma.$transaction(async (tx) => {
    const row = await tx.observation.findUnique({ where: { id: o.id }, select: { notes: true } })
    const next = readNotes(row?.notes, noteCodes(rubricOf(o))).filter((n) => n.id !== String(req.params.noteId))
    await tx.observation.update({ where: { id: o.id }, data: { notes: next } })
    return next
  })
  res.json({ notes })
})

// The ten answers, the notes taken while observing and the closing note. The
// report starts as soon as the recording is also ready.
observationsRouter.post('/:id/answers', async (req, res) => {
  const me = await observer(req, res)
  if (!me) return
  const o = await mine(String(req.params.id), me.id)
  if (!o || isFinal(o)) {
    res.status(o ? 400 : 404).json({ error: o ? 'This observation was already sent.' : 'Observation not found.' })
    return
  }
  if (!o.teacherName.trim()) {
    res.status(400).json({ error: 'Choose or type the teacher’s name.' })
    return
  }
  // Notes are saved one at a time as they are written (/notes), from any
  // device; a client that still sends the whole list replaces them.
  const sentNotes = Array.isArray(req.body?.notes)
  const codes = noteCodes(rubricOf(o))
  const notes = sentNotes ? readNotes(req.body.notes, codes) : readNotes(o.notes, codes)
  const closing = text(req.body?.closingNote, OBSERVATION_CLOSING_MAX)
  // Supervisors are asked not to name students; names that slip in are masked
  // the same way the transcript's are.
  const masked = maskStudentNames([...notes.map((n) => n.text), closing ?? '']).texts
  await prisma.observation.update({
    where: { id: o.id },
    data: {
      answers: readAnswers(req.body?.answers, observationQuestions(rubricOf(o))),
      notes: notes.map((n, i) => ({ ...n, text: masked[i] })),
      closingNote: closing ? masked[masked.length - 1] : null,
      answeredAt: new Date(),
      // Stopped without a recording (the microphone failed or was refused).
      ...(o.status === 'recording' && req.body?.recording === false ? { status: 'no_recording', failureReason: 'This observation has no recording.' } : {}),
      // Back from a draft (or a failed one) with changed notes and answers:
      // the report is written again from them (the user's call, 2026-11-24).
      ...(['draft', 'failed'].includes(o.status) ? { status: 'pending', failureReason: null } : {}),
    },
  })
  res.status(202).json(forObserver((await mine(o.id, me.id))!))
  void generateWhenReady(o.id)
})

// Write the draft again: after a failure, or after attaching a plan. Levels
// and comments already set are replaced.
observationsRouter.post('/:id/generate', async (req, res) => {
  const me = await observer(req, res)
  if (!me) return
  const o = await mine(String(req.params.id), me.id)
  if (!o || isFinal(o) || !o.answeredAt || !['draft', 'failed'].includes(o.status)) {
    res.status(o ? 400 : 404).json({ error: o ? 'This observation can’t be written again now.' : 'Observation not found.' })
    return
  }
  await prisma.observation.update({ where: { id: o.id }, data: { status: 'pending' } })
  res.status(202).json(forObserver((await mine(o.id, me.id))!))
  void generateWhenReady(o.id)
})

// The supervisor's levels and overall comments on the draft.
observationsRouter.put('/:id/report', async (req, res) => {
  const me = await observer(req, res)
  if (!me) return
  const o = await mine(String(req.params.id), me.id)
  const report = o?.report as ObservationReport | null
  if (!o || !report || o.status !== 'draft') {
    res.status(o ? 400 : 404).json({ error: o ? 'Only a draft can be changed.' : 'Observation not found.' })
    return
  }
  const levels = (req.body?.levels ?? {}) as Record<string, unknown>
  const top = reportScale(report).length
  const levelOf = (v: unknown) => (v === null ? null : typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= top ? v : undefined)
  // The observer's own wording of a component's comment (2026-12-05). An
  // empty one is ignored: every rated component keeps an explanation.
  const reasons = (req.body?.reasons ?? {}) as Record<string, unknown>
  const reasonOf = (code: string) => {
    const v = reasons[code]
    return typeof v === 'string' && v.trim() ? maskStudentNames([v.trim().slice(0, REASON_MAX)]).texts[0] : undefined
  }
  // Setting a level (even to the one shown) or rewording a note confirms
  // that item; so does Agree (body.confirm, a list of codes).
  const rated = new Set([...(report.planning ?? []), ...report.components].map((c) => c.code))
  const confirmedNow = new Set(report.confirmed ?? [])
  for (const code of Object.keys(levels)) if (rated.has(code) && levelOf(levels[code]) !== undefined) confirmedNow.add(code)
  for (const code of Object.keys(reasons)) if (rated.has(code) && reasonOf(code) !== undefined) confirmedNow.add(code)
  if (Array.isArray(req.body?.confirm)) for (const code of req.body.confirm) if (typeof code === 'string' && rated.has(code)) confirmedNow.add(code)
  const next: ObservationReport = {
    ...report,
    confirmed: [...confirmedNow],
    components: report.components.map((c) => {
      const level = levelOf(levels[c.code])
      const reason = reasonOf(c.code)
      return { ...c, ...(level === undefined ? {} : { level }), ...(reason === undefined ? {} : { reason }) }
    }),
    planning:
      report.planning?.map((c) => {
        const level = levelOf(levels[c.code])
        const explanation = reasonOf(c.code)
        // Domain 1 is Danielson's only, so its levels are 1-4.
        return { ...c, ...(level === undefined ? {} : { level: level as 1 | 2 | 3 | 4 | null }), ...(explanation === undefined ? {} : { explanation }) }
      }) ?? null,
    comments: 'comments' in (req.body ?? {}) ? text(req.body.comments, OBSERVATION_COMMENTS_MAX) : report.comments,
    overall: 'overall' in (req.body ?? {}) ? text(req.body.overall, OBSERVATION_COMMENTS_MAX) : (report.overall ?? null),
    // Domain 4 is the supervisor's alone: it starts empty, and a note can be
    // cleared.
    professional: (report.professional ?? (report.scale ? [] : professionalDefaults())).map((c) => {
      const level = levelOf(levels[c.code])
      const v = reasons[c.code]
      const reason = typeof v === 'string' ? (v.trim() ? maskStudentNames([v.trim().slice(0, REASON_MAX)]).texts[0] : '') : undefined
      return { ...c, ...(level === undefined ? {} : { level }), ...(reason === undefined ? {} : { reason }) }
    }),
  }
  await prisma.observation.update({ where: { id: o.id }, data: { report: next } })
  res.json(forObserver((await mine(o.id, me.id))!))
})

// The closing paragraph written again from the draft as it is now: after
// the observer changed levels or comments, so the final scoring it ends on
// matches theirs.
observationsRouter.post('/:id/overall', async (req, res) => {
  const me = await observer(req, res)
  if (!me) return
  const o = await mine(String(req.params.id), me.id)
  const report = o?.report as ObservationReport | null
  if (!o || !report || o.status !== 'draft') {
    res.status(o ? 400 : 404).json({ error: o ? 'Only a draft can be changed.' : 'Observation not found.' })
    return
  }
  const denied = await checkAndLogUsage(me.id, 'observation_report')
  if (denied) {
    res.status(429).json({ error: denied })
    return
  }
  const overall = await writeOverall(report, o)
  if (!overall) {
    res.status(502).json({ error: 'Could not write the summary. Your draft is unchanged; please try again.' })
    return
  }
  // Only the paragraph: levels or comments saved meanwhile are kept.
  const now = (await prisma.observation.findUnique({ where: { id: o.id }, select: { report: true, status: true } }))
  if (now?.status !== 'draft' || !now.report) {
    res.status(400).json({ error: 'Only a draft can be changed.' })
    return
  }
  await prisma.observation.update({ where: { id: o.id }, data: { report: { ...(now.report as ObservationReport), overall } } })
  res.json(forObserver((await mine(o.id, me.id))!))
})

observationsRouter.post('/:id/send', async (req, res) => {
  const me = await observer(req, res)
  if (!me) return
  const o = await mine(String(req.params.id), me.id)
  if (!o || o.status !== 'draft' || !o.report) {
    res.status(o ? 400 : 404).json({ error: o ? 'Only a finished draft can be sent.' : 'Observation not found.' })
    return
  }
  if (!o.teacherId) {
    res.status(400).json({ error: 'Choose the teacher from your school before sending. A typed name can’t receive it in Wivoza.' })
    return
  }
  // The teacher may have left the school since the observation began.
  if (!(await schoolTeacher(o.teacherId, me))) {
    res.status(400).json({ error: 'That teacher is no longer at your school.' })
    return
  }
  // Every rated level is the observer's own decision, not Wivoza's
  // suggestion left untouched (2026-12-08).
  const unconfirmed = unconfirmedCodes(o.report as ObservationReport)
  if (unconfirmed.length) {
    res.status(400).json({
      error: `Confirm your level on ${unconfirmed.length === 1 ? 'one more item' : `${unconfirmed.length} more items`} before sending (${unconfirmed.join(', ')}). Tap Agree, or pick your own level. On an older app, pick the level again or update the app.`,
      unconfirmed,
    })
    return
  }
  await prisma.observation.update({ where: { id: o.id }, data: { status: 'sent', sentAt: new Date() } })
  res.json(forObserver((await mine(o.id, me.id))!))
})

// Finish without sending (2026-12-08): for a teacher who isn't in Wivoza.
// Locked like a sent observation; the observer prints it or saves a PDF.
// It counts in the PD Plan and My Teachers under the typed name. Linking the
// teacher later (POST /:id/link) sends it, and every other observation of
// theirs finished the same way.
observationsRouter.post('/:id/finish', async (req, res) => {
  const me = await observer(req, res)
  if (!me) return
  const o = await mine(String(req.params.id), me.id)
  if (!o || o.status !== 'draft' || !o.report) {
    res.status(o ? 400 : 404).json({ error: o ? 'Only a finished draft can be finished.' : 'Observation not found.' })
    return
  }
  if (o.teacherId) {
    res.status(400).json({ error: `${o.teacherName} is in Wivoza: send it to them instead.` })
    return
  }
  const unconfirmed = unconfirmedCodes(o.report as ObservationReport)
  if (unconfirmed.length) {
    res.status(400).json({
      error: `Confirm your level on ${unconfirmed.length === 1 ? 'one more item' : `${unconfirmed.length} more items`} before finishing (${unconfirmed.join(', ')}).`,
      unconfirmed,
    })
    return
  }
  await prisma.observation.update({ where: { id: o.id }, data: { status: 'finished' } })
  res.json(forObserver((await mine(o.id, me.id))!))
})

// Link a finished observation's teacher once they're in Wivoza: it's sent to
// them now, with every other observation I finished under the same name.
observationsRouter.post('/:id/link', async (req, res) => {
  const me = await observer(req, res)
  if (!me) return
  const o = await mine(String(req.params.id), me.id)
  if (!o || o.status !== 'finished') {
    res.status(o ? 400 : 404).json({ error: o ? 'Only a finished observation can be linked here.' : 'Observation not found.' })
    return
  }
  const t = typeof req.body?.teacherId === 'string' ? await schoolTeacher(req.body.teacherId, me) : null
  if (!t) {
    res.status(400).json({ error: 'Choose a teacher at your school.' })
    return
  }
  const others = await prisma.observation.findMany({ where: { observerId: me.id, status: 'finished', teacherId: null }, select: { id: true, teacherName: true } })
  const ids = others.filter((x) => x.id === o.id || sameTypedName(x.teacherName, o.teacherName)).map((x) => x.id)
  await prisma.observation.updateMany({
    where: { id: { in: ids }, status: 'finished', teacherId: null },
    data: { teacherId: t.id, teacherName: t.name ?? t.email, status: 'sent', sentAt: new Date() },
  })
  res.json({ ...forObserver((await mine(o.id, me.id))!), linked: ids.length })
})

observationsRouter.delete('/:id', async (req, res) => {
  const me = await observer(req, res)
  if (!me) return
  const o = await mine(String(req.params.id), me.id)
  if (!o) {
    res.status(404).json({ error: 'Observation not found.' })
    return
  }
  // Any of the supervisor's own observations, sent or not (the user's call,
  // 2026-11-24). A sent one also leaves the teacher's Observations; the page
  // says so before deleting. Its recording's lesson goes with it (cascade).
  await prisma.observation.delete({ where: { id: o.id } })
  res.json({ ok: true })
})

// ---- writing the report ----

/// Writes the draft once both halves are in: the answers, and the recording
/// (transcribed, or known to be missing). Claimed with a conditional update so
/// the transcription finishing and the answers arriving can't both start it.
export async function generateWhenReady(id: string): Promise<void> {
  const waiting = await prisma.observation.findUnique({ where: { id }, include: { session: { select: { id: true, status: true } } } })
  if (!waiting?.answeredAt || waiting.sentAt) return
  // The recording is ready when its lesson has been analyzed, or when there
  // is none to wait for: never recorded, transcription failed, or no speech
  // (that lesson is deleted). A lesson still transcribing, waiting for the
  // teacher's voice to be picked, or analyzing is not ready.
  const s = waiting.session
  const recordingDone =
    !s ||
    ['analyzed', 'locked', 'failed'].includes(s.status) ||
    (['setup', 'recording'].includes(s.status) && waiting.status === 'no_recording') ||
    (Array.isArray(waiting.transcript) && waiting.transcript.length > 0)
  if (!recordingDone) return
  const claimed = await prisma.observation.updateMany({
    where: { id, answeredAt: { not: null }, sentAt: null, status: { notIn: ['generating', 'draft', 'sent', 'finished', 'failed'] } },
    data: { status: 'generating', failureReason: null },
  })
  if (claimed.count === 0) return
  const o = await prisma.observation.findUnique({ where: { id } })
  if (!o) return
  const fail = (reason: string) => prisma.observation.update({ where: { id }, data: { status: 'failed', failureReason: reason } })

  const denied = await checkAndLogUsage(o.observerId, 'observation_report')
  if (denied) {
    await fail(denied)
    return
  }
  try {
    // Evidence from the analyzed lesson, where the observer picked the
    // teacher's voice, so its counts are the ones its Summary and Insights
    // show. An observation from before lessons existed reads its own transcript.
    const lesson = s
      ? await prisma.audioSession.findFirst({
          where: { id: s.id, status: { in: ['analyzed', 'locked'] } },
          include: { segments: { where: { speakerLabel: { not: 'Video' } }, orderBy: { startSec: 'asc' } } },
        })
      : null
    const transcript = (Array.isArray(o.transcript) ? o.transcript : null) as ObservationUtterance[] | null
    const evidence = lesson
      ? (() => {
          const e = buildRubricEvidence({ ...lesson, segments: lesson.segments.map((x) => ({ speakerLabel: x.speakerLabel, startSec: x.startSec, endSec: x.endSec, text: x.text })) })
          return { items: e.items.slice(0, 45), facts: e.facts }
        })()
      : observationEvidence(transcript)
    if (lesson?.durationSec && lesson.durationSec !== o.durationSec) {
      await prisma.observation.update({ where: { id }, data: { durationSec: lesson.durationSec } })
      o.durationSec = lesson.durationSec
    }
    const plan = (o.plan as { sections?: PlanSection[] } | null)?.sections ?? null
    const rules = `${INSTRUCTION_PRIORITY_NOTICE}\n${PRIVACY_NOTICE}\n${TRANSCRIPT_RELIABILITY_NOTICE}`

    const rubric = rubricOf(o)
    // Domain 1 from the plan, the same reading a Self Evaluation gets. A
    // school's own rubric has its own planning items, rated by the supervisor.
    let planning = null
    if (!rubric && plan && plan.length > 0 && !(await checkAndLogUsage(o.observerId, 'observation_planning'))) {
      try {
        const response = await anthropic.messages.create({
          model: CLAUDE_MODEL,
          max_tokens: 3000,
          system: buildPlanningPrompt(plan, { subject: o.subject, grade: o.gradeLevel }, `${INSTRUCTION_PRIORITY_NOTICE}\n${PRIVACY_NOTICE}`, true),
          messages: [{ role: 'user', content: 'Read the plan for Domain 1 now.' }],
        })
        const parsed = parsePlanning(response.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n'), plan)
        planning = parsed.length >= 5 ? parsed : null
      } catch (error) {
        console.error('[observations] planning read failed:', error)
      }
    }

    // The Content Specialist notes on the recording, written now if the
    // lesson page hasn't asked for them yet. Best effort: the draft is
    // written without them when the lesson has too little content to read.
    let contentNotes: ObservationContentNote[] = []
    if (lesson) {
      let raw = lesson.contentNotes as { notes?: { label?: string; text?: string; timestampSec?: number }[] } | null
      if (raw == null) {
        const written = await writeContentNotes(lesson.id, o.observerId).catch(() => null)
        if (written && 'session' in written) raw = written.session.contentNotes as typeof raw
      }
      contentNotes = (raw?.notes ?? [])
        .filter((n) => typeof n.text === 'string' && n.text.trim())
        .slice(0, 12)
        .map((n) => ({ label: String(n.label ?? 'Note'), text: n.text!.trim(), timestampSec: Number(n.timestampSec) || 0 }))
    }

    const answers = readAnswers(o.answers, observationQuestions(rubric))
    const notes = readNotes(o.notes, noteCodes(rubric))
    const promptInput = {
      evidence,
      answers,
      notes,
      contentNotes,
      closingNote: o.closingNote,
      plan,
      context: { subject: o.subject, grade: o.gradeLevel, lessonTitle: o.lessonTitle, durationSec: o.durationSec },
      sharedRules: rules,
    }
    const response = await anthropic.messages.create({
      model: CLAUDE_MODEL,
      // A school's rubric can have many more items than Danielson's ten.
      max_tokens: rubric ? 16000 : 6000,
      system: rubric ? buildRubricObservationPrompt({ ...promptInput, rubric }) : buildObservationPrompt(promptInput),
      messages: [{ role: 'user', content: 'Write the observation draft now.' }],
    })
    const report = parseObservationReport(response.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n'), {
      items: evidence.items,
      answers,
      notes,
      contentNotes,
      recordingMissing: evidence.items.length === 0,
      planning,
      rubric,
    })
    if (!report) {
      await fail('Could not write the draft. Please try again.')
      return
    }
    report.overall = await writeOverall(report, o)
    await prisma.observation.update({ where: { id }, data: { status: 'draft', report } })
  } catch (error) {
    const failure = classifyModelError(error, 'Could not write the draft')
    logModelFailure('[observations] report failed:', failure, error)
    await fail(failure.message)
  }
}

const REASON_MAX = 1500

/// The closing paragraph, from the report as it stands. Null when it
/// couldn't be written: the draft is still usable without it.
async function writeOverall(
  report: ObservationReport,
  o: { teacherName: string; lessonTitle: string | null; subject: string | null; gradeLevel: string | null },
): Promise<string | null> {
  try {
    const lesson = [o.gradeLevel ? `grade ${o.gradeLevel}` : null, o.subject, o.lessonTitle ? `"${o.lessonTitle}"` : null].filter(Boolean).join(' ') || null
    const response = await anthropic.messages.create({
      model: CLAUDE_MODEL,
      max_tokens: 1200,
      system: buildOverallPrompt({ report, teacherName: o.teacherName, lesson, sharedRules: `${INSTRUCTION_PRIORITY_NOTICE}\n${PRIVACY_NOTICE}` }),
      messages: [{ role: 'user', content: 'Write the closing paragraph now.' }],
    })
    return parseOverall(response.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n'))
  } catch (error) {
    console.error('[observations] closing paragraph failed:', error)
    return null
  }
}
