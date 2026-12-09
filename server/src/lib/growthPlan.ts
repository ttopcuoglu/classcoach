// A teacher's own Growth Plan (2026-12-08): two or three goals for a cycle
// of about six weeks. The teacher owns it. Wivoza drafts goals privately from
// the observations the teacher was sent and their own Self Evaluations; a
// supervisor can only suggest a focus, which the teacher accepts or declines;
// and a supervisor sees the goals only when the teacher shares them, never
// the evidence behind them.

import { extractTag } from './extractTag.ts'

export const GOALS_MAX = 3
export const GOAL_TITLE_MAX = 120
export const GOAL_WHY_MAX = 600
export const GOAL_STEP_MAX = 300
export const GOAL_STEPS_MAX = 4
export const SUGGESTION_TITLE_MAX = 120
export const SUGGESTION_NOTE_MAX = 800
export const CYCLE_DAYS = 42

export type GoalSource = 'wivoza' | 'supervisor' | 'mine'
export type GoalStatus = 'proposed' | 'active' | 'done' | 'dropped'

export type GrowthGoal = {
  id: string
  title: string
  why: string
  steps: string[]
  /// The rubric component it is about, when it is about one.
  code: string | null
  source: GoalSource
  status: GoalStatus
  suggestionId?: string | null
  createdAt: string
}

const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '')

export function newGoalId(): string {
  return Math.random().toString(36).slice(2, 10)
}

/// Goals as stored or as sent by the teacher, made safe: known fields only,
/// trimmed, and at most GOALS_MAX that aren't dropped or finished.
export function readGoals(raw: unknown): GrowthGoal[] {
  if (!Array.isArray(raw)) return []
  const out: GrowthGoal[] = []
  for (const g of raw) {
    if (!g || typeof g !== 'object') continue
    const r = g as Record<string, unknown>
    const title = clean(r.title, GOAL_TITLE_MAX)
    if (!title) continue
    const status: GoalStatus = r.status === 'proposed' || r.status === 'done' || r.status === 'dropped' ? r.status : 'active'
    const source: GoalSource = r.source === 'wivoza' || r.source === 'supervisor' ? r.source : 'mine'
    const id = typeof r.id === 'string' && /^[a-z0-9]{4,16}$/.test(r.id) ? r.id : newGoalId()
    out.push({
      id,
      title,
      why: clean(r.why, GOAL_WHY_MAX),
      steps: (Array.isArray(r.steps) ? r.steps : []).map((s) => clean(s, GOAL_STEP_MAX)).filter(Boolean).slice(0, GOAL_STEPS_MAX),
      code: typeof r.code === 'string' && /^[0-9a-z.]{1,8}$/i.test(r.code) ? r.code : null,
      source,
      status,
      suggestionId: typeof r.suggestionId === 'string' ? r.suggestionId : null,
      createdAt: typeof r.createdAt === 'string' ? r.createdAt : new Date().toISOString(),
    })
  }
  const open = out.filter((g) => g.status === 'active' || g.status === 'proposed')
  if (open.length <= GOALS_MAX * 2) return out
  // Never let a stored plan grow without bound.
  const keep = new Set(open.slice(0, GOALS_MAX * 2).map((g) => g.id))
  return out.filter((g) => !(g.status === 'active' || g.status === 'proposed') || keep.has(g.id))
}

/// What a supervisor sees of a shared plan: the goals the teacher is working
/// on and has finished, with their steps. Never where a goal came from, never
/// Wivoza's drafts the teacher hasn't taken up.
export function sharedView(goals: GrowthGoal[]): { title: string; why: string; steps: string[]; code: string | null; status: 'active' | 'done' }[] {
  return goals
    .filter((g): g is GrowthGoal & { status: 'active' | 'done' } => g.status === 'active' || g.status === 'done')
    .map((g) => ({ title: g.title, why: g.why, steps: g.steps, code: g.code, status: g.status }))
}

// ---- the draft ----

export type DraftObservation = {
  sentAt: Date
  frameworkName: string
  components: { code: string; name: string; level: number | null; note: string }[]
}

export type DraftSelfEval = {
  date: Date
  components: { code: string; name: string; level: number | null; nextStep: string | null; teacherNote: string | null }[]
}

const day = (d: Date) => d.toISOString().slice(0, 10)

export function hasDraftSources(input: { observations: DraftObservation[]; selfEvals: DraftSelfEval[] }): boolean {
  return input.observations.some((o) => o.components.some((c) => c.level != null)) || input.selfEvals.some((s) => s.components.some((c) => c.level != null))
}

export function buildGrowthPlanPrompt(input: {
  observations: DraftObservation[]
  selfEvals: DraftSelfEval[]
  currentGoals: string[]
  sharedRules: string
}): string {
  const obs = input.observations
    .map((o, i) =>
      [
        `OBSERVATION ${i + 1} (${day(o.sentAt)}, ${o.frameworkName}):`,
        ...o.components.map((c) => `- ${c.code} ${c.name}: ${c.level == null ? 'not rated' : `level ${c.level}`}. ${c.note.slice(0, 500)}`),
      ].join('\n'),
    )
    .join('\n\n')
  const self = input.selfEvals
    .map((s, i) =>
      [
        `SELF EVALUATION ${i + 1} (${day(s.date)}), the teacher's own lesson:`,
        ...s.components.map(
          (c) =>
            `- ${c.code} ${c.name}: ${c.level == null ? 'not enough evidence' : `level ${c.level}`}.${c.nextStep ? ` Next step: ${c.nextStep}` : ''}${c.teacherNote ? ` Teacher's own note: ${c.teacherNote.slice(0, 300)}` : ''}`,
        ),
      ].join('\n'),
    )
    .join('\n\n')
  return `You are a warm, practical instructional coach helping one teacher write their own Growth Plan for the next six weeks. The plan is the teacher's: they will read your draft, change it, and decide whether anyone else sees it.

What you have:
- OBSERVATIONS their supervisor sent them: levels and notes on the school's rubric. Levels run 1 (lowest) to 4 on Danielson.
- SELF EVALUATIONS of their own recorded lessons: Wivoza's levels from audio, with a next step, and sometimes the teacher's own note.
${input.currentGoals.length ? `- GOALS they already have: ${input.currentGoals.map((g) => `"${g}"`).join('; ')}. Don't repeat these.\n` : ''}
How to choose:
- Propose at most ${GOALS_MAX} goals, fewer when the sources point to fewer. One clear goal beats three vague ones.
- Prefer a component where the sources agree it is a growth area (an observation and their own lessons both point to it). A single low level is a weaker reason than a pattern.
- Where an observation and a Self Evaluation disagree, don't choose between them; you may name the gap as worth a conversation in <why>.
- Never make a goal from something only the teacher's own note mentions as a worry about a student.

Write each goal for the teacher, in "you":
- <title>: a short, plain goal (under 12 words), about what students will do or what you will do. Not a component name.
- <why>: one or two sentences on where it comes from ("Your November observation and two of your own lessons..."). Never a level number.
- <steps>: two or three small, concrete things to try in the next few lessons, one per line, each starting with a verb.
Then one sentence in <strength> on a clear strength across the sources, to build on.

${obs || 'OBSERVATIONS: none.'}

${self || 'SELF EVALUATIONS: none.'}

Return:
<goal><code>component code or none</code><title>...</title><why>...</why><steps>
step one
step two
</steps></goal>
(repeat for each goal)
<strength>...</strength>
Plain text only, no markdown. Never name or describe a student.
${input.sharedRules}`
}

export function parseGrowthDraft(text: string, now = new Date()): { goals: GrowthGoal[]; strength: string | null } {
  const goals: GrowthGoal[] = []
  for (const block of text.match(/<goal>[\s\S]*?<\/goal>/g) ?? []) {
    const title = clean(extractTag(block, 'title'), GOAL_TITLE_MAX)
    if (!title) continue
    const code = clean(extractTag(block, 'code'), 8)
    goals.push({
      id: newGoalId(),
      title,
      why: clean(extractTag(block, 'why'), GOAL_WHY_MAX),
      steps: (extractTag(block, 'steps') ?? '')
        .split('\n')
        .map((s) => clean(s.replace(/^[-•*\d.)\s]+/, ''), GOAL_STEP_MAX))
        .filter(Boolean)
        .slice(0, GOAL_STEPS_MAX),
      code: code && !/^none$/i.test(code) && /^[0-9a-z.]{1,8}$/i.test(code) ? code : null,
      source: 'wivoza',
      status: 'proposed',
      createdAt: now.toISOString(),
    })
    if (goals.length >= GOALS_MAX) break
  }
  const strength = clean(extractTag(text, 'strength'), 400)
  return { goals, strength: strength && !/^none\.?$/i.test(strength) ? strength : null }
}
