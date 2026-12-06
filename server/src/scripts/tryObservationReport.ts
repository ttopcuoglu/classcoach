// Dry run of an observation draft and its closing paragraph on a real
// observation. Reads only: nothing is saved, and Content Specialist notes are
// used only if the lesson already has them.
// npx tsx --env-file=.env src/scripts/tryObservationReport.ts <observationId>
import { anthropic, CLAUDE_MODEL } from '../lib/anthropic.ts'
import { INSTRUCTION_PRIORITY_NOTICE, PRIVACY_NOTICE, TRANSCRIPT_RELIABILITY_NOTICE } from '../lib/coachPersona.ts'
import {
  buildObservationPrompt,
  buildOverallPrompt,
  observationScore,
  parseObservationReport,
  parseOverall,
  readAnswers,
  readNotes,
  type ObservationReport,
} from '../lib/observationReport.ts'
import { prisma } from '../lib/prisma.ts'
import { buildRubricEvidence } from '../lib/rubricLens.ts'

const id = process.argv[2]
if (!id) throw new Error('Pass an observation id.')
const o = await prisma.observation.findUniqueOrThrow({ where: { id }, include: { session: { select: { id: true } } } })
const lesson = o.session
  ? await prisma.audioSession.findFirst({
      where: { id: o.session.id, status: { in: ['analyzed', 'locked'] } },
      include: { segments: { where: { speakerLabel: { not: 'Video' } }, orderBy: { startSec: 'asc' } } },
    })
  : null
const e = lesson ? buildRubricEvidence({ ...lesson, segments: lesson.segments.map((x) => ({ speakerLabel: x.speakerLabel, startSec: x.startSec, endSec: x.endSec, text: x.text })) }) : { items: [], facts: [] }
const evidence = { items: e.items.slice(0, 45), facts: e.facts }
const raw = (lesson?.contentNotes as { notes?: { label?: string; text?: string; timestampSec?: number }[] } | null)?.notes ?? []
const contentNotes = raw.filter((n) => n.text).slice(0, 12).map((n) => ({ label: String(n.label ?? 'Note'), text: n.text!, timestampSec: Number(n.timestampSec) || 0 }))
console.log(`recording moments: ${evidence.items.length}, content notes: ${contentNotes.length}`)
const answers = readAnswers(o.answers)
const notes = readNotes(o.notes)
const resp = await anthropic.messages.create({
  model: CLAUDE_MODEL,
  max_tokens: 6000,
  system: buildObservationPrompt({
    evidence,
    answers,
    notes,
    contentNotes,
    closingNote: o.closingNote,
    plan: null,
    context: { subject: o.subject, grade: o.gradeLevel, lessonTitle: o.lessonTitle, durationSec: o.durationSec },
    sharedRules: `${INSTRUCTION_PRIORITY_NOTICE}\n${PRIVACY_NOTICE}\n${TRANSCRIPT_RELIABILITY_NOTICE}`,
  }),
  messages: [{ role: 'user', content: 'Write the observation draft now.' }],
})
const report = parseObservationReport(resp.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n'), {
  items: evidence.items,
  answers,
  notes,
  contentNotes,
  recordingMissing: evidence.items.length === 0,
  planning: (o.report as ObservationReport | null)?.planning ?? null,
})
if (!report) throw new Error('Could not parse the draft.')
const before = o.report as ObservationReport | null
for (const c of report.components) {
  const was = before?.components.find((x) => x.code === c.code)?.suggestedLevel
  console.log(`\n${c.code} ${c.name}: ${c.level ?? '-'} (before: ${was ?? '-'})${c.contentNotes ? ` [content: ${c.contentNotes.length}]` : ''}\n  ${c.reason}`)
}
const overall = await anthropic.messages.create({
  model: CLAUDE_MODEL,
  max_tokens: 1200,
  system: buildOverallPrompt({ report, teacherName: o.teacherName, lesson: o.lessonTitle, sharedRules: `${INSTRUCTION_PRIORITY_NOTICE}\n${PRIVACY_NOTICE}` }),
  messages: [{ role: 'user', content: 'Write the closing paragraph now.' }],
})
console.log('\nSCORE', JSON.stringify(observationScore(report)))
console.log('\nSUMMARY\n' + parseOverall(overall.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n')))
await prisma.$disconnect()
