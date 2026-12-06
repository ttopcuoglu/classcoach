// A school's own observation rubric (2026-12-06). A school admin uploads the
// rubric they use; Wivoza reads its text into the shape below; the admin
// checks and corrects it, then switches it on. Observations started after
// that use it instead of Danielson: its items, its level names, and questions
// written for it. Items a lesson can't show (professional duties, records,
// families) are left to the supervisor, like Danielson's Domain 4.
//
// Every rubric, whether read by Claude or edited by an admin, goes through
// normalizeRubricSpec, so the observation code can trust its shape.

import { extractTag } from './extractTag.ts'
import type { ObservationOption, ObservationQuestion } from './observationReport.ts'

export type RubricScaleLevel = { value: number; name: string }

export type RubricItem = {
  /// Short and unique within the rubric, as the rubric numbers it ("I-A-1", "2a").
  code: string
  name: string
  /// The standard or domain it belongs to, as the rubric names it.
  domain: string
  /// What the item is about, in a sentence or two.
  description: string
  /// What each level looks like, one per scale level, lowest first. '' when
  /// the rubric doesn't describe that level.
  levels: string[]
  /// Can a classroom visit show it? When false the supervisor rates it by hand.
  observable: boolean
  /// What a recording of the lesson could hear of it; '' when nothing.
  listensFor: string
}

export type RubricSpec = {
  levels: RubricScaleLevel[]
  components: RubricItem[]
  questions: ObservationQuestion[]
}

/// What an observation keeps: the rubric as it stood when it started.
export type ObservationRubric = RubricSpec & { id: string; name: string }

export const RUBRIC_TEXT_MAX = 90_000
export const RUBRIC_NAME_MAX = 120
const MAX_ITEMS = 60
const MAX_QUESTIONS = 8
const NOT_OBSERVED: ObservationOption = { key: 'not_observed', label: 'Not observed', noEvidence: true }

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '')

/// Any rubric, read or edited, made safe to use; null when it isn't a usable
/// rubric (too few levels, no observable item).
export function normalizeRubricSpec(raw: unknown): { spec: RubricSpec | null; error: string | null } {
  if (!raw || typeof raw !== 'object') return { spec: null, error: 'The rubric is empty.' }
  const r = raw as Record<string, unknown>

  const levelNames = (Array.isArray(r.levels) ? r.levels : []).map((l) => str(typeof l === 'string' ? l : (l as { name?: unknown })?.name, 40)).filter(Boolean)
  if (levelNames.length < 2 || levelNames.length > 6) return { spec: null, error: 'A rubric needs between 2 and 6 levels.' }
  const levels = levelNames.map((name, i) => ({ value: i + 1, name }))

  const seen = new Set<string>()
  const components: RubricItem[] = []
  for (const c of Array.isArray(r.components) ? r.components : []) {
    if (!c || typeof c !== 'object') continue
    const x = c as Record<string, unknown>
    const name = str(x.name, 120)
    if (!name) continue
    let code = str(x.code, 12).replace(/[^A-Za-z0-9.\-]/g, '')
    if (!code || seen.has(code.toLowerCase())) code = `R${components.length + 1}`
    if (seen.has(code.toLowerCase())) continue
    seen.add(code.toLowerCase())
    const descriptors = Array.isArray(x.levels) ? x.levels : []
    components.push({
      code,
      name,
      domain: str(x.domain, 120) || 'Rubric',
      description: str(x.description, 600),
      levels: levels.map((_, i) => str(descriptors[i], 800)),
      observable: x.observable !== false,
      listensFor: x.observable === false ? '' : str(x.listensFor, 300),
    })
    if (components.length >= MAX_ITEMS) break
  }
  if (!components.some((c) => c.observable)) return { spec: null, error: 'At least one item has to be something a classroom visit can show.' }

  const observable = new Set(components.filter((c) => c.observable).map((c) => c.code))
  const questions: ObservationQuestion[] = []
  const ids = new Set<string>()
  for (const q of Array.isArray(r.questions) ? r.questions : []) {
    if (!q || typeof q !== 'object') continue
    const x = q as Record<string, unknown>
    const text = str(x.text, 240)
    const codes = (Array.isArray(x.codes) ? x.codes : []).map((c) => str(c, 12)).filter((c) => observable.has(c))
    const labels = (Array.isArray(x.options) ? x.options : [])
      .map((o) => str(typeof o === 'string' ? o : (o as { label?: unknown })?.label, 60))
      .filter((l) => l && !/^not observed$/i.test(l))
      .slice(0, 5)
    if (!text || codes.length === 0 || labels.length < 2) continue
    let id = str(x.id, 24).toLowerCase().replace(/[^a-z0-9_]/g, '') || `q${questions.length + 1}`
    if (ids.has(id) || id === 'not_observed') id = `q${questions.length + 1}`
    ids.add(id)
    questions.push({
      id,
      codes: [...new Set(codes)],
      title: str(x.title, 60) || text.slice(0, 60),
      text,
      options: [...labels.map((label, i) => ({ key: `o${i + 1}`, label })), NOT_OBSERVED],
    })
    if (questions.length >= MAX_QUESTIONS) break
  }
  return { spec: { levels, components, questions }, error: null }
}

export function buildRubricReadPrompt(sharedRules: string): string {
  return `You are reading a school's classroom observation rubric so an observation tool can use it. The rubric's text, extracted from the school's file, is in the user message. Copy the rubric's own structure and wording; never invent items, levels or descriptions it doesn't have.

Return one JSON object inside <rubric></rubric>, with these fields:
- "name": the rubric's title, as it names itself (for example "Massachusetts Model Rubric for Teachers").
- "levels": the performance level names, LOWEST first, exactly as the rubric names them (for example ["Unsatisfactory", "Needs Improvement", "Proficient", "Exemplary"]).
- "components": every item a teacher is rated on, in the rubric's order. Use the finest level the rubric rates at (elements or components, not whole standards), but no more than 60. Each:
  - "code": the rubric's own number for it (for example "I-A-1" or "2a"); make one up only if it has none.
  - "name": its name.
  - "domain": the standard, domain or section it belongs to, with its number (for example "Standard I: Curriculum, Planning, and Assessment").
  - "description": one or two sentences on what it is about, from the rubric.
  - "levels": what each level looks like, one string per level, LOWEST first, in the rubric's words (shortened to 600 characters at most). "" for a level it doesn't describe.
  - "observable": true when a supervisor visiting one lesson could see or hear it (instruction, questioning, climate, routines, engagement, checks for understanding); false when it is about work outside the lesson (planning documents, records, families, colleagues, professional growth, attendance).
  - "listensFor": for an observable item, what an audio recording of the lesson could hear of it, in a short phrase (for example "the teacher's questions and how students answer"); "" when audio can't speak to it.
- "questions": 4 to 8 quick questions the supervisor answers right after the visit, each about something a recording can't capture (the room, behavior, who was working, student work). Each: "id" (a short lowercase word), "codes" (the observable item codes it speaks to), "title" (2-4 words), "text" (one question), "options" (3 or 4 short answers, from best to worst for the teacher; never include "Not observed", it is added). Every question judges quality, so its first answer is plainly the strongest; never ask a purely descriptive question such as how students were seated.

If the text is not a teacher observation rubric, return <rubric>none</rubric>.
${sharedRules}`
}

export type RubricRead = { name: string; spec: RubricSpec }

export function parseRubricRead(text: string): RubricRead | { error: string } {
  const body = extractTag(text, 'rubric')?.trim()
  if (!body || body.toLowerCase() === 'none') return { error: 'That doesn’t look like a teacher observation rubric.' }
  let raw: unknown
  try {
    raw = JSON.parse(body.replace(/^```(?:json)?\s*|\s*```$/g, ''))
  } catch {
    return { error: 'Wivoza couldn’t read the rubric’s structure. Please try again.' }
  }
  const { spec, error } = normalizeRubricSpec(raw)
  if (!spec) return { error: error ?? 'Wivoza couldn’t read the rubric.' }
  return { name: str((raw as { name?: unknown }).name, RUBRIC_NAME_MAX) || 'School rubric', spec }
}

/// The level's name on this scale.
export function levelName(levels: RubricScaleLevel[], value: number): string {
  return levels.find((l) => l.value === value)?.name ?? `Level ${value}`
}
