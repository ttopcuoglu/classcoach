// A supervisor's classroom observation, written up (2026-11-24): the
// recording, the supervisor's answers to ten Danielson questions, the notes
// they took while observing, and the lesson plan when attached, combined into
// one draft. The supervisor sets every final level; Wivoza only suggests.
//
// Each source covers what the others can't: the recording hears questions,
// explanations and feedback; the supervisor sees the room, behavior, student
// work and the pair talk a microphone misses. Where they disagree the report
// says so rather than averaging them.

import { analyzeTranscript, detectLessonContent, type Segment } from './audioAnalysis.ts'
import { extractTag } from './extractTag.ts'
import { buildRubricEvidence, RUBRIC_FRAMEWORKS, RUBRIC_LEVEL_NAMES, LEAN_POSITIVE_RULE, stripMomentReferences, type RubricEvidenceItem, type RubricLevel } from './rubricLens.ts'
import type { PlanSection, PlanningComponent } from './selfEvalReport.ts'
import { levelName, type ObservationRubric, type RubricScaleLevel } from './schoolRubric.ts'

// ---- the five questions ----
// The user's five (2026-11-24), each about what a recording can't capture,
// every one with "Not observed". A question can speak to more than one
// component (classroom management is 2c and 2d). What they leave out (2b,
// 3a, 3b, 3e) comes from the recording and the observer's notes. Mirrored in
// web/src/lib/observationQuestions.ts.

export type ObservationOption = { key: string; label: string; /** Saw nothing to judge: no evidence from this answer. */ noEvidence?: boolean }
export type ObservationQuestion = { id: string; codes: string[]; title: string; text: string; options: ObservationOption[] }

const NOT_OBSERVED: ObservationOption = { key: 'not_observed', label: 'Not observed', noEvidence: true }

export const OBSERVATION_QUESTIONS: ObservationQuestion[] = [
  {
    id: 'management',
    codes: ['2c', '2d'],
    title: 'Classroom management',
    text: 'How smoothly did routines, transitions, and student behavior support learning?',
    options: [{ key: 'smooth', label: 'Smoothly' }, { key: 'some', label: 'Some interruptions' }, { key: 'frequent', label: 'Frequent interruptions' }, NOT_OBSERVED],
  },
  {
    id: 'climate',
    codes: ['2a'],
    title: 'Classroom climate',
    text: 'How respectful and supportive were interactions among students and with the teacher?',
    options: [{ key: 'warm', label: 'Warm and respectful' }, { key: 'mostly', label: 'Mostly respectful' }, { key: 'unkind', label: 'Some unkind or dismissive interactions' }, NOT_OBSERVED],
  },
  {
    id: 'understanding',
    codes: ['3d'],
    title: 'Student understanding',
    text: 'Among the students whose work or responses you checked, how many showed understanding of the lesson?',
    options: [{ key: 'most', label: 'Most' }, { key: 'some', label: 'Some' }, { key: 'few', label: 'Few' }, NOT_OBSERVED],
  },
  {
    id: 'physical',
    codes: ['2e'],
    title: 'Physical organization',
    text: 'Did the room layout, visibility, and access to materials support student participation?',
    options: [{ key: 'yes', label: 'Yes' }, { key: 'partly', label: 'Partly' }, { key: 'no', label: 'No' }, NOT_OBSERVED],
  },
  {
    id: 'engagement',
    codes: ['3c'],
    title: 'Student engagement',
    text: 'About how many students were actively participating in the learning task?',
    options: [{ key: 'all', label: 'All or almost all' }, { key: 'most', label: 'Most' }, { key: 'half', label: 'About half' }, { key: 'few', label: 'Few' }, NOT_OBSERVED],
  },
]

/// The question that speaks to a component, if any.
export function questionFor(code: string): ObservationQuestion | null {
  return OBSERVATION_QUESTIONS.find((q) => q.codes.includes(code)) ?? null
}

export const OBSERVATION_NOTE_MAX = 600
export const OBSERVATION_NOTES_MAX = 60
export const OBSERVATION_CLOSING_MAX = 1500
export const OBSERVATION_COMMENTS_MAX = 3000

/// The questions an observation asks: its school's own rubric's, or Danielson's.
export function observationQuestions(rubric: ObservationRubric | null | undefined): ObservationQuestion[] {
  return rubric ? rubric.questions : OBSERVATION_QUESTIONS
}

/// The component codes a note can be tagged with on this observation.
export function noteCodes(rubric: ObservationRubric | null | undefined): Set<string> {
  return rubric ? new Set(rubric.components.filter((c) => c.observable).map((c) => c.code)) : NOTE_CODES
}

/// Only answers to the questions (keyed by question id), each one of its own options.
export function readAnswers(raw: unknown, questions: ObservationQuestion[] = OBSERVATION_QUESTIONS): Record<string, string> {
  const out: Record<string, string> = {}
  if (!raw || typeof raw !== 'object') return out
  for (const q of questions) {
    const v = (raw as Record<string, unknown>)[q.id]
    if (typeof v === 'string' && q.options.some((o) => o.key === v)) out[q.id] = v
  }
  return out
}

/// `id` lets one note be removed while another device adds its own
/// (2026-11-24); notes saved before it existed get one when next read.
export type ObservationNote = { id?: string; atSec: number; text: string; code: string | null }

// Notes can be tagged with any component of Domains 2 and 3, asked about or not.
export const NOTE_CODES = new Set(['2a', '2b', '2c', '2d', '2e', '3a', '3b', '3c', '3d', '3e'])

export function newNoteId(): string {
  return Math.random().toString(36).slice(2, 10)
}

export function readNotes(raw: unknown, codes: Set<string> = NOTE_CODES): ObservationNote[] {
  if (!Array.isArray(raw)) return []
  const out: ObservationNote[] = []
  for (const n of raw) {
    if (!n || typeof n !== 'object') continue
    const text = typeof (n as { text?: unknown }).text === 'string' ? (n as { text: string }).text.trim().slice(0, OBSERVATION_NOTE_MAX) : ''
    if (!text) continue
    const at = Number((n as { atSec?: unknown }).atSec)
    const code = (n as { code?: unknown }).code
    const id = (n as { id?: unknown }).id
    out.push({
      id: typeof id === 'string' && /^[a-z0-9]{4,16}$/.test(id) ? id : newNoteId(),
      atSec: Number.isFinite(at) && at >= 0 ? Math.round(at) : 0,
      text,
      code: typeof code === 'string' && codes.has(code) ? code : null,
    })
    if (out.length >= OBSERVATION_NOTES_MAX) break
  }
  return out.sort((a, b) => a.atSec - b.atSec)
}

// ---- the recording ----

export type ObservationUtterance = { speaker: number; startSec: number; endSec: number; text: string }

/// The supervisor's phone can't be told who the teacher is, so the voice
/// that spoke the most words is taken as the teacher. Speaker-dependent
/// counts (talk share, follow-ups) are then left out of the prompt: on a
/// phone at the back of the room that guess is the first thing to fail.
export function observationSegments(utterances: ObservationUtterance[]): Segment[] {
  const words = new Map<number, number>()
  for (const u of utterances) words.set(u.speaker, (words.get(u.speaker) ?? 0) + u.text.split(/\s+/).filter(Boolean).length)
  const teacher = [...words.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
  return utterances.map((u) => ({ speakerLabel: u.speaker === teacher ? 'Teacher' : 'Student', startSec: u.startSec, endSec: u.endSec, text: u.text }))
}

const SAFE_FACT = /^(Recording length|Questions left with students|Checks for understanding|Responses to students|Activities set up|Redirections)/

export function observationEvidence(utterances: ObservationUtterance[] | null): { items: RubricEvidenceItem[]; facts: string[] } {
  if (!utterances || utterances.length === 0) return { items: [], facts: [] }
  const segments = observationSegments(utterances)
  const analysis = analyzeTranscript(segments)
  const durationSec = Math.round(Math.max(...segments.map((s) => s.endSec)))
  const evidence = buildRubricEvidence({
    ...analysis,
    durationSec,
    lessonContent: detectLessonContent(segments, analysis.phases),
    segments,
  } as Parameters<typeof buildRubricEvidence>[0])
  return { items: evidence.items.slice(0, 45), facts: evidence.facts.filter((f) => SAFE_FACT.test(f)) }
}

// ---- the report ----

export type ObservationSource = 'observed' | 'note' | 'recording' | 'plan'

export type ObservationComponent = {
  code: string
  name: string
  domain: string
  /// What Wivoza suggested. Null = not enough evidence from any source.
  /// 1-4 on Danielson; 1 to the scale's length on a school's own rubric.
  suggestedLevel: number | null
  /// The supervisor's level; starts as the suggestion.
  level: number | null
  reason: string
  /// The supervisor's answer to this component's question, as shown.
  observed: { question: string; answer: string } | null
  notes: ObservationNote[]
  recording: RubricEvidenceItem[]
  /// Where the recording and what was seen point different ways.
  disagreement: string | null
  nextStep: string | null
  /// The Content Specialist notes the comment draws on (2026-12-05).
  contentNotes?: { label: string; text: string }[]
}

/// Domain 4 (2026-12-06): the supervisor's own judgement of the teacher's
/// professional work outside the lesson. Wivoza never writes or rates these;
/// they start empty and only the supervisor fills them in.
export type ProfessionalComponent = {
  code: string
  name: string
  domain: string
  level: number | null
  reason: string
}

export const PROFESSIONAL_DOMAIN = 'Domain 4: Principled Teaching'

const PROFESSIONAL_DEFS: [string, string][] = [
  ['4a', 'Engaging in Reflective Practice'],
  ['4b', 'Documenting Student Progress'],
  ['4c', 'Engaging Families and Communities'],
  ['4d', 'Contributing to School Community and Culture'],
  ['4e', 'Growing and Developing Professionally'],
  ['4f', 'Acting in Service of Students'],
]

export function professionalDefaults(): ProfessionalComponent[] {
  return PROFESSIONAL_DEFS.map(([code, name]) => ({ code, name, domain: PROFESSIONAL_DOMAIN, level: null, reason: '' }))
}

export type ObservationReport = {
  version: 1
  generatedAt: string
  frameworkName: string
  about: string
  planVsLesson: string | null
  planning: PlanningComponent[] | null
  components: ObservationComponent[]
  /// The supervisor's overall comments, written before sending.
  comments: string | null
  /// The closing paragraph: the whole evaluation and its final scoring
  /// (2026-12-05). Written from the levels as set; the observer can edit it
  /// or have it written again after changing levels.
  overall?: string | null
  /// Each component carries one combined note (its reason) written as the
  /// supervisor to the teacher; its sources are kept for the observer only.
  combined?: boolean
  /// Domain 4, filled in by the supervisor only. Missing on drafts written
  /// before 2026-12-06: treat as professionalDefaults().
  professional?: ProfessionalComponent[]
  /// The school's own rubric's levels, lowest first (2026-12-06). Missing =
  /// Danielson's four.
  scale?: RubricScaleLevel[]
  /// No usable recording: the report rests on what was seen and the plan.
  recordingMissing: boolean
  /// Codes whose level the observer has confirmed (2026-12-08): by Agree,
  /// by setting a level, or by rewording its note. A draft can't be sent
  /// while a rated item is missing from it. Missing = none confirmed.
  confirmed?: string[]
}

/// The rated items (Domain 1 from the plan, and the lesson's components)
/// whose level the observer hasn't confirmed yet. Domain 4 is the
/// observer's own from the start, and an unrated item doesn't count toward
/// the scoring, so neither needs confirming.
export function unconfirmedCodes(report: Pick<ObservationReport, 'components' | 'planning' | 'confirmed'>): string[] {
  const done = new Set(report.confirmed ?? [])
  return [...(report.planning ?? []), ...report.components].filter((c) => c.level != null && !done.has(c.code)).map((c) => c.code)
}

/// The report as the teacher receives it (2026-12-08): the observer's
/// levels only, never Wivoza's suggestion, and on a combined report none of
/// the sources the observer's notes were written from. Same shape, so older
/// apps still read it.
export function reportForTeacher(report: ObservationReport): ObservationReport {
  const { confirmed: _confirmed, ...rest } = report
  return {
    ...rest,
    components: report.components.map((c) => {
      const base = { ...c, suggestedLevel: c.level }
      if (!report.combined) return base
      const { contentNotes: _content, ...trimmed } = base
      return { ...trimmed, observed: null, notes: [], recording: [], disagreement: null }
    }),
  }
}

const DANIELSON_SCALE: RubricScaleLevel[] = ([1, 2, 3, 4] as const).map((value) => ({ value, name: RUBRIC_LEVEL_NAMES[value] }))

/// The report's levels, lowest first.
export function reportScale(report: Pick<ObservationReport, 'scale'>): RubricScaleLevel[] {
  return report.scale?.length ? report.scale : DANIELSON_SCALE
}

export function componentDefs(): { code: string; name: string; domain: string; listensFor: string }[] {
  const framework = RUBRIC_FRAMEWORKS.danielson_2022
  const all = [
    ...framework.components.map((c) => ({ code: c.code, name: c.name, domain: c.domain, listensFor: c.listensFor })),
    ...framework.notObservable.map((c) => ({ code: c.code, name: c.name, domain: c.domain, listensFor: 'nothing: only the observer can see this' })),
  ]
  return all.sort((a, b) => a.code.localeCompare(b.code))
}

function clock(sec: number): string {
  return `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`
}

/// A Content Specialist note on the lesson, as the observation reads it.
export type ObservationContentNote = { label: string; text: string; timestampSec: number }

/// Observations lean high (the user, 2026-12-05), on top of LEAN_POSITIVE_RULE.
export const OBSERVATION_LEAN_HIGHER_RULE = [
  '- Lean high. 3 is the starting point for any component the sources show at all. Give 4 when students carried part of it anywhere in the sources (they ran a routine, built on an idea, explained their thinking, checked their own work), even briefly.',
  '- When the supervisor\'s answer for a component is the positive one (smoothly, warm and respectful, most or all students, yes), give 3 or 4.',
  '- Go below 3 only when the supervisor\'s own answer or notes point lower, or the recording shows something working against the component. Never go lower because the recording heard little of something: the supervisor\'s phone misses much of a lesson, so a low count (few questions, no spoken checks) is not evidence that it didn\'t happen. A missed opportunity is a next step, not a reason to lower the level.',
].join('\n')

export function buildObservationPrompt(input: {
  evidence: { items: RubricEvidenceItem[]; facts: string[] }
  answers: Record<string, string>
  notes: ObservationNote[]
  /// The Content Specialist notes on the lesson, when the recording has them.
  contentNotes?: ObservationContentNote[]
  closingNote: string | null
  plan: PlanSection[] | null
  context: { subject: string | null; grade: string | null; lessonTitle: string | null; durationSec: number | null }
  sharedRules: string
}): string {
  const defs = componentDefs()
  const levelWords = Object.values(RUBRIC_LEVEL_NAMES).map((w) => w.toLowerCase()).join(', ')
  const answerLines = OBSERVATION_QUESTIONS.map((q) => {
    const key = input.answers[q.id]
    const option = q.options.find((o) => o.key === key)
    return `${q.codes.join(' and ')} (${q.title}) — "${q.text}" Observer's answer: ${option ? option.label : 'not answered'}`
  }).join('\n')
  const noteLines = input.notes.map((n, i) => `N${i + 1} (${clock(n.atSec)}${n.code ? `, tagged ${n.code}` : ''}) ${n.text}`).join('\n')
  const lesson = [input.context.grade ? `grade ${input.context.grade}` : null, input.context.subject, input.context.lessonTitle ? `"${input.context.lessonTitle}"` : null].filter(Boolean).join(' ')

  return `You are a fair, practical instructional coach helping a school supervisor write up a classroom observation through Domains 2 and 3 of the Danielson Framework for Teaching (2022). The supervisor was in the room; Wivoza recorded the audio. You combine both into a draft. The supervisor reviews every level, changes any they disagree with, and decides what the teacher receives.
${lesson ? `\nThe lesson: ${lesson}${input.context.durationSec ? `, observed for about ${Math.max(1, Math.round(input.context.durationSec / 60))} minutes` : ''}.\n` : ''}
Your sources, and what each can show:
- RECORDING: numbered moments [1], [2]... are exact quotes from an automatic transcript. They show what was said: questions, explanations, directions, feedback, redirections. The recorder was the supervisor's device, so quiet students and pair talk are often missing. The observer picked which voice was the teacher's.
- OBSERVED: the supervisor's answers to five questions about what audio can't capture. Classroom management speaks to both 2c and 2d. 2b, 3a, 3b and 3e have no question: for those, rely on the recording and the notes.
- NOTES: what the supervisor wrote while observing, numbered N1, N2..., with the minute they were written.
- CLOSING NOTE: anything else the supervisor saw.
${input.contentNotes?.length ? '- CONTENT SPECIALIST: Wivoza\'s subject-matter notes on the lesson, numbered C1, C2..., about the accuracy and clarity of the content taught. They bear most on 3a (communicating with students), 3b (questioning) and 3d (feedback).\n' : ''}${input.plan ? '- PLAN: the teacher\'s lesson plan, used here only to compare what was planned with what happened.\n' : ''}
How to weigh them:
- For what can only be seen (2a body language and peer interactions, 2c routines and materials, 2d nonverbal behavior, 2e the room, 3c who was working, 3d student work), the supervisor's answer and notes carry the most weight.
- For what can be heard (3a explanations, 3b questioning, 3d spoken checks and feedback), the recording carries the most weight, with the supervisor's answer adding what audio missed.
- When the recording and what the supervisor saw point different ways, do not average them. Say so in one sentence of the note, and lean the level toward the source that can actually see or hear that part of the component.
- "Not observed" is not evidence either way.
- For 3b, pair and group talk rarely reaches the microphone: a quiet recording is not evidence that students weren't discussing. Use the notes when they describe it.

The levels, judged on this one lesson:
1 ${RUBRIC_LEVEL_NAMES[1]}: what was seen or heard works against this component.
2 ${RUBRIC_LEVEL_NAMES[2]}: the component is attempted, but unevenly or only in part.
3 ${RUBRIC_LEVEL_NAMES[3]}: the component is consistently and clearly present.
4 ${RUBRIC_LEVEL_NAMES[4]}: everything in 3, and students themselves carry part of it (they run routines, build on each other's ideas, check their own work).
Rules:
- Give a level only when at least one source bears on the component (a cited moment, a cited note, or an answer that is evidence). Otherwise the level is not_enough. That is better than a guess.
${LEAN_POSITIVE_RULE}
${OBSERVATION_LEAN_HIGHER_RULE}
- Never put a level number or a level word (${levelWords}, unsatisfactory, basic, proficient, distinguished, effective) in <note>.
- Each <note> is the one note the teacher reads for that component, so it carries everything: write it AS the supervisor, to the teacher ("I saw...", "you..."). Weave into one paragraph what I saw and wrote down, my answer to the question, what the recording caught${input.contentNotes?.length ? ', and the Content Specialist\'s read where it touches this component' : ''}. Quote the recording only when a short quote helps, at most two, in quotation marks. Mostly what went well. End with one small, concrete next step as the last sentence, beginning "One thing to try:". Never mention "the supervisor", "Wivoza", "the sources" or note numbers.
- Never name or describe an individual student, and never quote a stand-in name like Student-A.
- <about> and <plan_vs_lesson> describe the lesson in the third person.

The components:
${defs.map((d) => `${d.code} ${d.name}: from audio, look only at ${d.listensFor}.`).join('\n')}

OBSERVED (the five questions):
${answerLines}

NOTES:
${noteLines || '- None.'}
${input.contentNotes?.length ? `\nCONTENT SPECIALIST:\n${input.contentNotes.map((n, i) => `C${i + 1} (${clock(n.timestampSec)}, ${n.label}) ${n.text}`).join('\n')}\n` : ''}
CLOSING NOTE:
${input.closingNote?.trim() || '- None.'}

RECORDING, automatic counts (estimates):
${input.evidence.facts.length ? input.evidence.facts.map((f) => `- ${f}`).join('\n') : '- None available.'}

RECORDING, numbered moments:
${input.evidence.items.length ? input.evidence.items.map((m, i) => `[${i + 1}] (${clock(m.timestampSec)}, ${m.kind}) ${m.text}`).join('\n') : '- No usable recording. Rely on what the supervisor saw; never invent anything that might have been said.'}
${
  input.plan
    ? `\nPLAN, in numbered sections:\n${input.plan.map((s, i) => `(${i + 1}) ${s.ref}: ${s.text.slice(0, 1200)}`).join('\n')}\n`
    : ''
}
Write, in this order:
<about>2-3 sentences (60 words at most) on what the lesson was about and how it was organised, from the sources only.</about>
<plan_vs_lesson>${input.plan ? '2-3 sentences (60 words at most): where the lesson followed the plan and where it changed, including whether the plan\'s goal showed up in what students said or in the supervisor\'s answer to 3a. Never guess what happened outside the sources.' : 'none'}</plan_vs_lesson>
Then for every component above, in order, exactly one block:
<component>
<code>2a</code>
<recording>up to 3 moment numbers, comma-separated, or none</recording>
<notes>note numbers such as N2, N5, or none</notes>
${input.contentNotes?.length ? '<content>Content Specialist note numbers such as C1, C3, or none</content>\n' : ''}<level>1, 2, 3, 4, or not_enough</level>
<note>One paragraph, 4-6 sentences (130 words at most), ending "One thing to try: ...". If there is not enough to judge, one sentence saying what I didn't get to see, and no next step.</note>
</component>

Use moment, note and Content Specialist numbers only inside <recording>, <notes> and <content>; never write them anywhere else. Don't invent a moment, a note or a detail. Plain text only, no markdown.
${input.sharedRules}`
}

/// The same draft on a school's own rubric (2026-12-06): its observable
/// items, its level names and descriptions, and the questions written for it.
/// The items a lesson can't show are left out: the supervisor rates them.
export function buildRubricObservationPrompt(input: Parameters<typeof buildObservationPrompt>[0] & { rubric: ObservationRubric }): string {
  const { rubric } = input
  const items = rubric.components.filter((c) => c.observable)
  const top = rubric.levels.length
  const start = Math.max(1, top - 1)
  const levelWords = rubric.levels.map((l) => l.name.toLowerCase()).join(', ')
  const answerLines = rubric.questions
    .map((q) => {
      const option = q.options.find((o) => o.key === input.answers[q.id])
      return `${q.codes.join(' and ')} (${q.title}) — "${q.text}" Observer's answer: ${option ? option.label : 'not answered'}`
    })
    .join('\n')
  const asked = new Set(rubric.questions.flatMap((q) => q.codes))
  const noteLines = input.notes.map((n, i) => `N${i + 1} (${clock(n.atSec)}${n.code ? `, tagged ${n.code}` : ''}) ${n.text}`).join('\n')
  const lesson = [input.context.grade ? `grade ${input.context.grade}` : null, input.context.subject, input.context.lessonTitle ? `"${input.context.lessonTitle}"` : null].filter(Boolean).join(' ')
  const itemLines = items
    .map((c) => {
      const lv = c.levels.map((d, i) => (d ? `   ${i + 1} ${rubric.levels[i].name}: ${d}` : '')).filter(Boolean).join('\n')
      return `${c.code} ${c.name} (${c.domain})${c.description ? `: ${c.description}` : ''}\n   From audio: ${c.listensFor || 'nothing; rely on what the supervisor saw and wrote'}.${lv ? `\n${lv}` : ''}`
    })
    .join('\n')

  return `You are a fair, practical instructional coach helping a school supervisor write up a classroom observation using the school's own rubric, "${rubric.name}". The supervisor was in the room; Wivoza recorded the audio. You combine both into a draft. The supervisor reviews every level, changes any they disagree with, and decides what the teacher receives.
${lesson ? `\nThe lesson: ${lesson}${input.context.durationSec ? `, observed for about ${Math.max(1, Math.round(input.context.durationSec / 60))} minutes` : ''}.\n` : ''}
Your sources, and what each can show:
- RECORDING: numbered moments [1], [2]... are exact quotes from an automatic transcript. They show what was said: questions, explanations, directions, feedback, redirections. The recorder was the supervisor's device, so quiet students and pair talk are often missing. The observer picked which voice was the teacher's.
- OBSERVED: the supervisor's answers to quick questions about what audio can't capture.${items.some((c) => !asked.has(c.code)) ? ` Items with no question rely on the recording and the notes.` : ''}
- NOTES: what the supervisor wrote while observing, numbered N1, N2..., with the minute they were written.
- CLOSING NOTE: anything else the supervisor saw.
${input.contentNotes?.length ? "- CONTENT SPECIALIST: Wivoza's subject-matter notes on the lesson, numbered C1, C2..., about the accuracy and clarity of the content taught. They bear most on explanations, questioning and feedback.\n" : ''}${input.plan ? "- PLAN: the teacher's lesson plan, used here only to compare what was planned with what happened.\n" : ''}
How to weigh them:
- For what can only be seen (the room, body language, routines, behavior, who was working, student work), the supervisor's answer and notes carry the most weight.
- For what can be heard (explanations, questioning, spoken checks and feedback), the recording carries the most weight, with the supervisor's answer adding what audio missed.
- When the recording and what the supervisor saw point different ways, do not average them. Say so in one sentence of the note, and lean the level toward the source that can actually see or hear that part of the item.
- "Not observed" is not evidence either way. Pair and group talk rarely reaches the microphone: a quiet recording is not evidence that students weren't discussing.

The levels, lowest first, judged on this one lesson against each item's own descriptions below:
${rubric.levels.map((l) => `${l.value} ${l.name}`).join('\n')}
Rules:
- Give a level only when at least one source bears on the item (a cited moment, a cited note, or an answer that is evidence). Otherwise the level is not_enough. That is better than a guess.
${LEAN_POSITIVE_RULE}
- Lean high. ${start} is the starting point for any item the sources show at all.${top > start ? ` Give ${top} when students carried part of it anywhere in the sources (they ran a routine, built on an idea, explained their thinking, checked their own work), even briefly.` : ''}
- When the supervisor's answer for an item is the most positive one, give ${start} or higher.
- Go below ${start} only when the supervisor's own answer or notes point lower, or the recording shows something working against the item. Never go lower because the recording heard little of something: the supervisor's phone misses much of a lesson. A missed opportunity is a next step, not a reason to lower the level.
- Never put a level number or a level word (${levelWords}) in <note>.
- Each <note> is the one note the teacher reads for that item, so it carries everything: write it AS the supervisor, to the teacher ("I saw...", "you..."). Weave into one paragraph what I saw and wrote down, my answer to the question, what the recording caught${input.contentNotes?.length ? ", and the Content Specialist's read where it touches this item" : ''}. Quote the recording only when a short quote helps, at most two, in quotation marks. Mostly what went well. End with one small, concrete next step as the last sentence, beginning "One thing to try:". Never mention "the supervisor", "Wivoza", "the sources" or note numbers.
- Never name or describe an individual student, and never quote a stand-in name like Student-A.
- <about> and <plan_vs_lesson> describe the lesson in the third person.

The items, with what each level looks like:
${itemLines}

OBSERVED (the questions):
${answerLines || '- None asked.'}

NOTES:
${noteLines || '- None.'}
${input.contentNotes?.length ? `\nCONTENT SPECIALIST:\n${input.contentNotes.map((n, i) => `C${i + 1} (${clock(n.timestampSec)}, ${n.label}) ${n.text}`).join('\n')}\n` : ''}
CLOSING NOTE:
${input.closingNote?.trim() || '- None.'}

RECORDING, automatic counts (estimates):
${input.evidence.facts.length ? input.evidence.facts.map((f) => `- ${f}`).join('\n') : '- None available.'}

RECORDING, numbered moments:
${input.evidence.items.length ? input.evidence.items.map((m, i) => `[${i + 1}] (${clock(m.timestampSec)}, ${m.kind}) ${m.text}`).join('\n') : "- No usable recording. Rely on what the supervisor saw; never invent anything that might have been said."}
${input.plan ? `\nPLAN, in numbered sections:\n${input.plan.map((s, i) => `(${i + 1}) ${s.ref}: ${s.text.slice(0, 1200)}`).join('\n')}\n` : ''}
Write, in this order:
<about>2-3 sentences (60 words at most) on what the lesson was about and how it was organised, from the sources only.</about>
<plan_vs_lesson>${input.plan ? "2-3 sentences (60 words at most): where the lesson followed the plan and where it changed. Never guess what happened outside the sources." : 'none'}</plan_vs_lesson>
Then for every item above, in order, exactly one block:
<component>
<code>${items[0].code}</code>
<recording>up to 3 moment numbers, comma-separated, or none</recording>
<notes>note numbers such as N2, N5, or none</notes>
${input.contentNotes?.length ? '<content>Content Specialist note numbers such as C1, C3, or none</content>\n' : ''}<level>a level number from 1 to ${top}, or not_enough</level>
<note>One paragraph, 3-5 sentences (110 words at most), ending "One thing to try: ...". If there is not enough to judge, one sentence saying what I didn't get to see, and no next step.</note>
</component>

Use moment, note and Content Specialist numbers only inside <recording>, <notes> and <content>; never write them anywhere else. Don't invent a moment, a note or a detail. Plain text only, no markdown.
${input.sharedRules}`
}

function parseRefs(raw: string | null, prefix: '' | 'N' | 'C', max: number): number[] {
  const out: number[] = []
  const pattern = prefix === 'N' ? /N\s*(\d+)/gi : prefix === 'C' ? /C\s*(\d+)/gi : /\d+/g
  for (const m of (raw ?? '').matchAll(pattern)) {
    const i = Number(m[1] ?? m[0]) - 1
    if (i >= 0 && i < max && !out.includes(i)) out.push(i)
    if (out.length >= 3) break
  }
  return out
}

function noneToNull(text: string | null): string | null {
  const t = text?.trim()
  if (!t || /^none\.?$/i.test(t)) return null
  // Note numbers are ours: removed, with the brackets and commas they leave.
  const cleaned = t
    .replace(/\b[NC]\d+\b/g, '')
    .replace(/\(\s*[,;\s]*\)/g, '')
    .replace(/\s+([,.;:])/g, '$1')
    .replace(/,\s*,/g, ',')
    .replace(/\s{2,}/g, ' ')
    .trim()
  return stripMomentReferences(cleaned)
}

/// Fail closed: a level needs a cited moment, a cited note, or an answer that
/// is evidence. Whatever the model wrote, a level with none of them is "not
/// enough evidence".
export function parseObservationReport(
  text: string,
  input: {
    items: RubricEvidenceItem[]
    answers: Record<string, string>
    notes: ObservationNote[]
    contentNotes?: ObservationContentNote[]
    recordingMissing: boolean
    planning: PlanningComponent[] | null
    /// The school's own rubric, when the observation uses one.
    rubric?: ObservationRubric | null
  },
): ObservationReport | null {
  const rubric = input.rubric ?? null
  const top = rubric ? rubric.levels.length : 4
  const defs = rubric ? rubric.components.filter((c) => c.observable) : componentDefs()
  const questions = observationQuestions(rubric)
  const blocks = new Map<string, string>()
  for (const block of text.match(/<component>[\s\S]*?<\/component>/g) ?? []) {
    const code = extractTag(block, 'code')?.toLowerCase().trim()
    if (code && !blocks.has(code)) blocks.set(code, block)
  }
  const components: ObservationComponent[] = []
  for (const def of defs) {
    const block = blocks.get(def.code.toLowerCase())
    const question = questions.find((q) => q.codes.includes(def.code)) ?? null
    const option = question?.options.find((o) => o.key === input.answers[question.id])
    const recording = block ? parseRefs(extractTag(block, 'recording'), '', input.items.length).map((i) => input.items[i]) : []
    const notes = block ? parseRefs(extractTag(block, 'notes'), 'N', input.notes.length).map((i) => input.notes[i]) : []
    // A note the supervisor tagged with this component always sits with it.
    for (const n of input.notes) if (n.code === def.code && !notes.includes(n)) notes.push(n)
    notes.sort((a, b) => a.atSec - b.atSec)
    const content = block ? parseRefs(extractTag(block, 'content'), 'C', input.contentNotes?.length ?? 0).map((i) => input.contentNotes![i]) : []
    const hasEvidence = recording.length > 0 || notes.length > 0 || content.length > 0 || (option != null && !option.noEvidence)
    const raw = block ? extractTag(block, 'level')?.trim().match(/^\d\b/) : null
    const level = hasEvidence && raw && Number(raw[0]) >= 1 && Number(raw[0]) <= top ? Number(raw[0]) : null
    components.push({
      code: def.code,
      name: def.name,
      domain: def.domain,
      suggestedLevel: level,
      level,
      // One combined note per component since 2026-12-06 (<note>); drafts
      // written before keep their separate reason, disagreement and next step.
      reason: noneToNull(block ? (extractTag(block, 'note') ?? extractTag(block, 'reason')) : null) ?? 'I didn’t see enough of this in the visit to judge it.',
      observed: question && option ? { question: question.text, answer: option.label } : null,
      notes,
      recording,
      disagreement: block ? noneToNull(extractTag(block, 'disagreement')) : null,
      nextStep: block ? noneToNull(extractTag(block, 'next_step')) : null,
      ...(content.length ? { contentNotes: content.map((n) => ({ label: n.label, text: n.text })) } : {}),
    })
  }
  if (blocks.size < (rubric ? Math.ceil(defs.length * 0.7) : 7)) return null
  const about = noneToNull(extractTag(text, 'about'))
  return {
    version: 1,
    generatedAt: new Date().toISOString(),
    frameworkName: rubric ? rubric.name : RUBRIC_FRAMEWORKS.danielson_2022.name,
    ...(rubric ? { scale: rubric.levels } : {}),
    about: about ?? '',
    planVsLesson: noneToNull(extractTag(text, 'plan_vs_lesson')),
    planning: input.planning,
    components,
    comments: null,
    overall: null,
    recordingMissing: input.recordingMissing,
    combined: true,
    // The items a lesson can't show are the supervisor's alone: Domain 4 on
    // Danielson, and whatever the school's rubric marked so.
    professional: rubric
      ? rubric.components.filter((c) => !c.observable).map((c) => ({ code: c.code, name: c.name, domain: c.domain, level: null, reason: '' }))
      : professionalDefaults(),
  }
}

// ---- the closing paragraph and the final scoring ----

export type ObservationScore = {
  domains: { domain: string; average: number; rated: number; of: number }[]
  /// Over every rated component, Domain 1 included when the plan was read.
  average: number | null
  /// The average rounded to a level, halves up (3.5 is 4).
  level: number | null
  rated: number
  of: number
}

const round1 = (n: number) => Math.round(n * 10) / 10

/// The final scoring, from the levels as the observer set them. Components
/// left at "not enough evidence" don't count either way. Mirrored in
/// web/src/components/ObservationReportView.tsx.
export function observationScore(report: Pick<ObservationReport, 'components' | 'planning' | 'professional' | 'scale'>): ObservationScore {
  const top = reportScale(report).length
  const all = [
    ...(report.planning ?? []).map((c) => ({ domain: c.domain, level: c.level })),
    ...report.components.map((c) => ({ domain: c.domain, level: c.level })),
    // Domain 4 counts only where the supervisor rated it.
    ...(report.professional ?? []).filter((c) => c.level != null).map((c) => ({ domain: c.domain, level: c.level })),
  ]
  const domains = [...new Set(all.map((c) => c.domain))].map((domain) => {
    const levels = all.filter((c) => c.domain === domain)
    const rated = levels.flatMap((c) => (c.level == null ? [] : [c.level]))
    return { domain, average: rated.length ? round1(rated.reduce((a, b) => a + b, 0) / rated.length) : 0, rated: rated.length, of: levels.length }
  })
  const rated = all.flatMap((c) => (c.level == null ? [] : [c.level]))
  const average = rated.length ? round1(rated.reduce((a, b) => a + b, 0) / rated.length) : null
  return {
    domains: domains.filter((d) => d.rated > 0),
    average,
    level: average == null ? null : Math.min(top, Math.max(1, Math.floor(average + 0.5))),
    rated: rated.length,
    of: all.length,
  }
}

/// The closing paragraph: the whole evaluation pulled together, ending on the
/// final scoring. Written from the report as it stands, the observer's levels
/// and comments included.
export function buildOverallPrompt(input: {
  report: ObservationReport
  teacherName: string
  lesson: string | null
  sharedRules: string
}): string {
  const score = observationScore(input.report)
  const scale = reportScale(input.report)
  const lines = [
    ...(input.report.planning ?? []).map((c) => `${c.code} ${c.name}: ${c.level == null ? 'not enough evidence' : `${c.level} (${levelName(scale, c.level)})`}. ${c.explanation ?? ''}`),
    ...input.report.components.map((c) => `${c.code} ${c.name}: ${c.level == null ? 'not enough evidence' : `${c.level} (${levelName(scale, c.level)})`}. ${c.reason}${c.nextStep ? ` Next step: ${c.nextStep}` : ''}`),
    ...(input.report.professional ?? [])
      .filter((c) => c.level != null || c.reason.trim())
      .map((c) => `${c.code} ${c.name} (the supervisor's own judgement, outside the lesson): ${c.level == null ? 'not rated' : `${c.level} (${levelName(scale, c.level)})`}. ${c.reason}`),
  ]
  const scoring = score.average == null
    ? 'No component was rated.'
    : `Final scoring: ${score.average.toFixed(1)} on average over ${score.rated} rated components, which is ${levelName(scale, score.level!)} overall. By domain: ${score.domains.map((d) => `${d.domain} ${d.average.toFixed(1)}`).join('; ')}.`
  return `You are helping a school supervisor finish a classroom observation of ${input.teacherName}${input.lesson ? ` (${input.lesson})` : ''} through the ${input.report.frameworkName || 'Danielson Framework for Teaching'}. Write the closing paragraph of the evaluation.

The evaluation, component by component, with the supervisor's final levels:
${lines.join('\n')}
${input.report.about ? `\nThe lesson: ${input.report.about}` : ''}
${input.report.comments ? `\nThe supervisor's own comments: ${input.report.comments}` : ''}

${scoring}

Write one paragraph of 5-7 sentences (150 words at most):
- Start with the overall picture of the lesson and its clearest strengths, by name of the practice (not component codes).
- The component notes above are written to the teacher; write this paragraph the same way.
- Then the one or two areas to grow, framed as next steps.
- End with the final scoring exactly as given above: the overall average and its level, and the domain averages. Use these numbers only; never work out your own.
- Write it AS the supervisor, to the teacher ("I", "you"). Warm, professional, specific. Never name or describe an individual student.

Return only the paragraph inside <overall></overall>. Plain text only, no markdown.
${input.sharedRules}`
}

export function parseOverall(text: string): string | null {
  const t = noneToNull(extractTag(text, 'overall'))
  return t ? t.slice(0, OBSERVATION_COMMENTS_MAX) : null
}
