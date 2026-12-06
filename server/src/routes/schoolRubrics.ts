// A school's own observation rubric (2026-12-06), for its school admins (and
// a superadmin who selected the school). Upload the file, Wivoza reads it,
// the admin checks and corrects it, then switches it on; observations started
// after that use it. Switching it off goes back to Danielson. Observations
// keep their own copy, so nothing here ever changes one already started.

import { Router, type Request, type Response } from 'express'
import multer from 'multer'
import { anthropic, CLAUDE_MODEL } from '../lib/anthropic.ts'
import { INSTRUCTION_PRIORITY_NOTICE } from '../lib/coachPersona.ts'
import { extractInChild } from '../lib/extractInChild.ts'
import { sendExtractionError } from '../lib/extractHttp.ts'
import { classifyModelError, logModelFailure } from '../lib/modelErrors.ts'
import { prisma } from '../lib/prisma.ts'
import { buildRubricReadPrompt, normalizeRubricSpec, parseRubricRead, RUBRIC_NAME_MAX, RUBRIC_TEXT_MAX } from '../lib/schoolRubric.ts'
import { checkAndLogUsage } from '../lib/usageLimit.ts'

export const schoolRubricsRouter = Router()

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } })

/// The school whose rubrics these are: an org_admin's own; a superadmin's
/// selected one (?organizationId=). Nobody else.
async function scope(req: Request, res: Response): Promise<{ userId: string; organizationId: string } | null> {
  const me = await prisma.user.findUnique({ where: { id: req.user!.userId }, select: { id: true, role: true, organizationId: true } })
  let organizationId: string | null = null
  if (me?.role === 'org_admin') organizationId = me.organizationId
  else if (me?.role === 'superadmin') organizationId = typeof req.query.organizationId === 'string' ? req.query.organizationId : null
  else {
    res.status(403).json({ error: 'Only a school admin can set the school’s rubric.' })
    return null
  }
  if (!organizationId || !(await prisma.organization.findUnique({ where: { id: organizationId }, select: { id: true } }))) {
    res.status(400).json({ error: 'Select a school first.' })
    return null
  }
  return { userId: me.id, organizationId }
}

const LIST_SELECT = { id: true, name: true, status: true, failureReason: true, sourceName: true, createdAt: true, updatedAt: true, activatedAt: true } as const

/// A read cut off by a server restart would say "reading" forever.
async function failStuckReads(organizationId: string) {
  await prisma.schoolRubric.updateMany({
    where: { organizationId, status: 'reading', updatedAt: { lt: new Date(Date.now() - 15 * 60 * 1000) } },
    data: { status: 'failed', failureReason: 'Reading the rubric was interrupted. Please upload it again.' },
  })
}

async function oneOf(id: string, organizationId: string) {
  await failStuckReads(organizationId)
  return prisma.schoolRubric.findFirst({ where: { id, organizationId }, select: { ...LIST_SELECT, spec: true } })
}

schoolRubricsRouter.get('/', async (req, res) => {
  const s = await scope(req, res)
  if (!s) return
  await failStuckReads(s.organizationId)
  const items = await prisma.schoolRubric.findMany({ where: { organizationId: s.organizationId, status: { not: 'archived' } }, orderBy: { createdAt: 'desc' }, select: LIST_SELECT })
  res.json({ items })
})

schoolRubricsRouter.get('/:id', async (req, res) => {
  const s = await scope(req, res)
  if (!s) return
  const r = await oneOf(String(req.params.id), s.organizationId)
  if (!r) {
    res.status(404).json({ error: 'Rubric not found.' })
    return
  }
  res.json(r)
})

// Upload (a file, or pasted text). Read in the background; the page polls.
schoolRubricsRouter.post('/', upload.single('file'), async (req, res) => {
  const s = await scope(req, res)
  if (!s) return
  let raw = ''
  let sourceName: string | null = null
  if (req.file) {
    try {
      raw = (await extractInChild(req.file.buffer, req.file.originalname)).text
    } catch (error) {
      if (sendExtractionError(res, error, 'school-rubric', req.file)) return
      res.status(502).json({ error: 'Could not read that file. Try a PDF or Word file, or paste the rubric’s text.' })
      return
    }
    sourceName = req.file.originalname.slice(0, 200)
  } else if (typeof req.body?.text === 'string') {
    raw = req.body.text
  }
  raw = raw.replace(/\s+\n/g, '\n').trim()
  if (raw.length < 200) {
    res.status(400).json({ error: 'There isn’t enough text in that to be a rubric.' })
    return
  }
  const denied = await checkAndLogUsage(s.userId, 'rubric_read')
  if (denied) {
    res.status(429).json({ error: denied })
    return
  }
  const created = await prisma.schoolRubric.create({
    data: { organizationId: s.organizationId, name: sourceName?.replace(/\.[a-z0-9]+$/i, '').slice(0, RUBRIC_NAME_MAX) || 'School rubric', sourceName, createdById: s.userId },
    select: LIST_SELECT,
  })
  res.status(202).json(created)
  void readRubric(created.id, raw.slice(0, RUBRIC_TEXT_MAX))
})

async function readRubric(id: string, text: string) {
  try {
    // A long rubric is a long answer: streamed, so the SDK allows it.
    const response = await anthropic.messages
      .stream({
      model: CLAUDE_MODEL,
      max_tokens: 32000,
      system: buildRubricReadPrompt(INSTRUCTION_PRIORITY_NOTICE),
      messages: [{ role: 'user', content: `The rubric's text:\n\n${text}` }],
    })
      .finalMessage()
    const read = parseRubricRead(response.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n'))
    if ('error' in read) {
      await prisma.schoolRubric.update({ where: { id }, data: { status: 'failed', failureReason: read.error } })
      return
    }
    await prisma.schoolRubric.update({ where: { id }, data: { status: 'review', name: read.name, spec: read.spec, failureReason: null } })
  } catch (error) {
    const failure = classifyModelError(error, 'Could not read the rubric')
    logModelFailure('[school-rubrics] read failed:', failure, error)
    await prisma.schoolRubric.update({ where: { id }, data: { status: 'failed', failureReason: failure.message } }).catch(() => null)
  }
}

// The admin's corrections: its name, and the whole rubric as edited.
schoolRubricsRouter.put('/:id', async (req, res) => {
  const s = await scope(req, res)
  if (!s) return
  const r = await oneOf(String(req.params.id), s.organizationId)
  if (!r || !['review', 'active'].includes(r.status)) {
    res.status(r ? 400 : 404).json({ error: r ? 'This rubric can’t be edited yet.' : 'Rubric not found.' })
    return
  }
  const data: { name?: string; spec?: object } = {}
  if (typeof req.body?.name === 'string') {
    const name = req.body.name.replace(/\s+/g, ' ').trim().slice(0, RUBRIC_NAME_MAX)
    if (!name) {
      res.status(400).json({ error: 'Give the rubric a name.' })
      return
    }
    data.name = name
  }
  if (req.body?.spec !== undefined) {
    const { spec, error } = normalizeRubricSpec(req.body.spec)
    if (!spec) {
      res.status(400).json({ error })
      return
    }
    data.spec = spec
  }
  await prisma.schoolRubric.update({ where: { id: r.id }, data })
  res.json(await oneOf(r.id, s.organizationId))
})

// Use it for every observation started from now on. One at a time.
schoolRubricsRouter.post('/:id/activate', async (req, res) => {
  const s = await scope(req, res)
  if (!s) return
  const r = await oneOf(String(req.params.id), s.organizationId)
  if (!r || !['review', 'active'].includes(r.status) || !normalizeRubricSpec(r.spec).spec) {
    res.status(r ? 400 : 404).json({ error: r ? 'This rubric isn’t ready to use.' : 'Rubric not found.' })
    return
  }
  await prisma.$transaction([
    prisma.schoolRubric.updateMany({ where: { organizationId: s.organizationId, status: 'active', id: { not: r.id } }, data: { status: 'review' } }),
    prisma.schoolRubric.update({ where: { id: r.id }, data: { status: 'active', activatedAt: new Date() } }),
  ])
  res.json(await oneOf(r.id, s.organizationId))
})

// Back to Danielson for new observations. The rubric is kept.
schoolRubricsRouter.post('/:id/deactivate', async (req, res) => {
  const s = await scope(req, res)
  if (!s) return
  const r = await oneOf(String(req.params.id), s.organizationId)
  if (!r) {
    res.status(404).json({ error: 'Rubric not found.' })
    return
  }
  if (r.status === 'active') await prisma.schoolRubric.update({ where: { id: r.id }, data: { status: 'review' } })
  res.json(await oneOf(r.id, s.organizationId))
})

// Removed from the list. Observations that used it keep their own copy.
schoolRubricsRouter.delete('/:id', async (req, res) => {
  const s = await scope(req, res)
  if (!s) return
  const r = await oneOf(String(req.params.id), s.organizationId)
  if (!r) {
    res.status(404).json({ error: 'Rubric not found.' })
    return
  }
  await prisma.schoolRubric.update({ where: { id: r.id }, data: { status: 'archived' } })
  res.status(204).end()
})
