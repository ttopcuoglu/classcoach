// The school's PD Plan (2026-12-08): where the school is strong and where it
// needs professional development, read from the observations supervisors
// sent this year, never from teachers' own lessons or Self Evaluations.
//
// Built only from levels a supervisor set and sent (every one confirmed
// since 2026-12-08), from each teacher's latest observation on the school's
// current rubric. No names: counts of teachers only, and nothing at all for
// a group of fewer than MIN_GROUP observed teachers, so no one can be picked
// out of a small department.

import { reportScale, type ObservationReport } from './observationReport.ts'

export const MIN_GROUP = 3
export const PD_WINDOW_DAYS = 365

export type PdTeacher = { id: string; department: string | null }
export type PdObservation = { teacherId: string; sentAt: Date; report: ObservationReport }

export type PdComponent = {
  code: string
  name: string
  domain: string
  /// Teachers with a level on this component.
  rated: number
  /// Of them, below the scale's "meeting" level (3 of 4 on Danielson).
  below: number
  average: number
}

export type PdGroup = {
  /// Observed teachers in the group (latest observation in the window).
  observed: number
  /// Fewer than MIN_GROUP observed: nothing else is shown.
  enough: boolean
  components: PdComponent[]
  /// The components most teachers are below on, most first (at most 3).
  needs: PdComponent[]
  /// The components almost everyone meets, highest average first (at most 2).
  strengths: PdComponent[]
}

export type PdDepartment = PdGroup & { name: string; teachers: number }

export type SchoolPdPlan = {
  frameworkName: string
  /// The level at or above which a teacher counts as meeting it.
  meetsAt: number
  meetsName: string
  minGroup: number
  /// notInWivoza: teachers counted under a typed name (finished, not sent).
  coverage: { teachers: number; observed: number; observedLast90Days: number; notInWivoza: number }
  school: PdGroup
  departments: PdDepartment[]
  /// Teachers with no department set, so the admin knows to fill them in.
  withoutDepartment: number
}

const round1 = (n: number) => Math.round(n * 10) / 10

/// The level a teacher must reach to count as meeting a component: the
/// second-highest on the scale, 3 on Danielson's four.
export function meetsLevel(top: number): number {
  return Math.max(1, top - 1)
}

function group(latest: { report: ObservationReport }[], meetsAt: number): PdGroup {
  const observed = latest.length
  if (observed < MIN_GROUP) return { observed, enough: false, components: [], needs: [], strengths: [] }
  const byCode = new Map<string, { code: string; name: string; domain: string; levels: number[] }>()
  for (const { report } of latest) {
    for (const c of [...(report.planning ?? []), ...report.components]) {
      if (c.level == null) continue
      const row = byCode.get(c.code) ?? { code: c.code, name: c.name, domain: c.domain, levels: [] }
      row.levels.push(c.level)
      byCode.set(c.code, row)
    }
  }
  const components: PdComponent[] = [...byCode.values()]
    // A component only a couple of teachers were rated on says nothing about the school.
    .filter((r) => r.levels.length >= MIN_GROUP)
    .map((r) => ({
      code: r.code,
      name: r.name,
      domain: r.domain,
      rated: r.levels.length,
      below: r.levels.filter((l) => l < meetsAt).length,
      average: round1(r.levels.reduce((a, b) => a + b, 0) / r.levels.length),
    }))
    .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }))
  const share = (c: PdComponent) => c.below / c.rated
  const needs = components
    .filter((c) => c.below >= 2 && share(c) >= 0.25)
    .sort((a, b) => share(b) - share(a) || a.average - b.average)
    .slice(0, 3)
  const strengths = components
    .filter((c) => share(c) <= 0.1 && !needs.includes(c))
    .sort((a, b) => b.average - a.average || a.code.localeCompare(b.code))
    .slice(0, 2)
  return { observed, enough: true, components, needs, strengths }
}

export function buildSchoolPdPlan(input: {
  teachers: PdTeacher[]
  observations: PdObservation[]
  frameworkName: string
  now?: Date
}): SchoolPdPlan {
  const now = input.now ?? new Date()
  const since = new Date(now.getTime() - PD_WINDOW_DAYS * 86_400_000)
  const recent = new Date(now.getTime() - 90 * 86_400_000)
  const known = new Map(input.teachers.map((t) => [t.id, t]))
  // Each teacher's latest sent observation on the school's current rubric.
  const latestBy = new Map<string, PdObservation>()
  for (const o of input.observations) {
    if (!known.has(o.teacherId) || o.sentAt < since || o.report.frameworkName !== input.frameworkName) continue
    const prev = latestBy.get(o.teacherId)
    if (!prev || prev.sentAt < o.sentAt) latestBy.set(o.teacherId, o)
  }
  const latest = [...latestBy.values()]
  const top = latest[0] ? reportScale(latest[0].report).length : 4
  const scale = latest[0] ? reportScale(latest[0].report) : reportScale({})
  const meetsAt = meetsLevel(top)

  const names = [...new Set(input.teachers.map((t) => t.department).filter((d): d is string => !!d))].sort((a, b) => a.localeCompare(b))
  const departments: PdDepartment[] = names.map((name) => {
    const members = input.teachers.filter((t) => t.department === name)
    return { name, teachers: members.length, ...group(latest.filter((o) => known.get(o.teacherId)?.department === name), meetsAt) }
  })

  return {
    frameworkName: input.frameworkName,
    meetsAt,
    meetsName: scale.find((l) => l.value === meetsAt)?.name ?? `Level ${meetsAt}`,
    minGroup: MIN_GROUP,
    coverage: {
      teachers: input.teachers.length,
      observed: latest.length,
      observedLast90Days: latest.filter((o) => o.sentAt >= recent).length,
      notInWivoza: input.teachers.filter((t) => t.id.startsWith('name:')).length,
    },
    school: group(latest, meetsAt),
    departments,
    // A typed-name teacher has no account, so no department to set.
    withoutDepartment: input.teachers.filter((t) => !t.department && !t.id.startsWith('name:')).length,
  }
}

/// Why observations didn't count (2026-12-08), so an empty PD Plan explains
/// itself. Counts only. "otherSchool": sent to one of this school's teachers
/// but filed under another school (made from an account at another school).
export type PdNotCounted = {
  notSent: number
  typedName: number
  otherSchool: number
  older: number
  otherRubric: { name: string; count: number }[]
}

export function whyNotCounted(input: {
  organizationId: string
  frameworkName: string
  observations: { organizationId: string | null; teacherId: string | null; sentAt: Date | null; frameworkName: string | null }[]
  now?: Date
}): PdNotCounted {
  const since = new Date((input.now ?? new Date()).getTime() - PD_WINDOW_DAYS * 86_400_000)
  const out: PdNotCounted = { notSent: 0, typedName: 0, otherSchool: 0, older: 0, otherRubric: [] }
  const rubrics = new Map<string, number>()
  for (const o of input.observations) {
    if (!o.sentAt) out.notSent++
    else if (!o.teacherId) out.typedName++
    else if (o.organizationId !== input.organizationId) out.otherSchool++
    else if (o.sentAt < since) out.older++
    else if (o.frameworkName !== input.frameworkName) rubrics.set(o.frameworkName ?? 'No report', (rubrics.get(o.frameworkName ?? 'No report') ?? 0) + 1)
  }
  out.otherRubric = [...rubrics].map(([name, count]) => ({ name, count }))
  return out
}
