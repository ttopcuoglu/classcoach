// My Teachers (2026-12-08): a supervisor's record of each teacher, built
// from sent observations only (the evaluation lane), and usable as an
// evaluation summary: every component's level across the school year's
// observations, its average, domain averages and an overall score.
//
// Who sees which observations: the observer always sees their own; the
// teacher's assigned supervisor (their evaluator) also sees every
// observation sent to that teacher by anyone at the school. Nothing from a
// teacher's own lessons, Self Evaluations or Growth Plan evidence is here.

import { observationScore, reportScale, type ObservationReport } from './observationReport.ts'
import type { RubricScaleLevel } from './schoolRubric.ts'

/// A typed teacher name, for matching: case, spacing and dots ignored
/// ("Ms. Rivera" = "ms rivera"). Titles are kept, so Mr. and Ms. Smith
/// stay two teachers.
export function typedNameKey(name: string): string {
  return name.toLowerCase().replace(/[.,]/g, ' ').replace(/\s+/g, ' ').trim()
}

/// The school year a date falls in, named by the year it starts (Aug 1).
export function schoolYearOf(d: Date): number {
  return d.getUTCMonth() >= 7 ? d.getUTCFullYear() : d.getUTCFullYear() - 1
}

export function schoolYearRange(year: number): { from: Date; to: Date } {
  return { from: new Date(Date.UTC(year, 7, 1)), to: new Date(Date.UTC(year + 1, 7, 1)) }
}

export type RecordObservation = {
  id: string
  sentAt: Date
  observerId: string
  observerName: string
  lessonTitle: string | null
  report: ObservationReport
}

export type RecordComponent = {
  code: string
  name: string
  domain: string
  /// One per observation on this framework, oldest first; null = not rated.
  levels: { observationId: string; level: number | null }[]
  latest: number | null
  average: number | null
}

export type RecordFramework = {
  name: string
  scale: RubricScaleLevel[]
  /// Observation ids on this framework, oldest first (the table's columns).
  observationIds: string[]
  components: RecordComponent[]
  domains: { domain: string; average: number; rated: number }[]
  overall: { average: number; level: number; rated: number } | null
}

export type TeacherRecord = {
  observations: { id: string; date: string; observerName: string; mine: boolean; lessonTitle: string | null; frameworkName: string; average: number | null; level: number | null }[]
  frameworks: RecordFramework[]
}

const round1 = (n: number) => Math.round(n * 10) / 10
const mean = (xs: number[]) => (xs.length ? round1(xs.reduce((a, b) => a + b, 0) / xs.length) : null)

/// Every rated item of one observation: Domain 1 from the plan, the lesson's
/// components, and the observer's own Domain 4 items where they rated them.
function items(r: ObservationReport): { code: string; name: string; domain: string; level: number | null }[] {
  return [
    ...(r.planning ?? []).map((c) => ({ code: c.code, name: c.name, domain: c.domain, level: c.level as number | null })),
    ...r.components.map((c) => ({ code: c.code, name: c.name, domain: c.domain, level: c.level })),
    ...(r.professional ?? []).filter((c) => c.level != null).map((c) => ({ code: c.code, name: c.name, domain: c.domain, level: c.level })),
  ]
}

export function buildTeacherRecord(observations: RecordObservation[], viewerId: string): TeacherRecord {
  const sorted = [...observations].sort((a, b) => a.sentAt.getTime() - b.sentAt.getTime())
  const names = [...new Set(sorted.map((o) => o.report.frameworkName))]
  const frameworks: RecordFramework[] = names.map((name) => {
    const obs = sorted.filter((o) => o.report.frameworkName === name)
    const byCode = new Map<string, { code: string; name: string; domain: string }>()
    for (const o of obs) for (const c of items(o.report)) if (!byCode.has(c.code)) byCode.set(c.code, { code: c.code, name: c.name, domain: c.domain })
    const components: RecordComponent[] = [...byCode.values()]
      .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }))
      .map((def) => {
        const levels = obs.map((o) => ({ observationId: o.id, level: items(o.report).find((c) => c.code === def.code)?.level ?? null }))
        const rated = levels.flatMap((l) => (l.level == null ? [] : [l.level]))
        return { ...def, levels, latest: [...levels].reverse().find((l) => l.level != null)?.level ?? null, average: mean(rated) }
      })
      .filter((c) => c.average != null)
    const all = components.flatMap((c) => c.levels.flatMap((l) => (l.level == null ? [] : [{ domain: c.domain, level: l.level }])))
    const domains = [...new Set(components.map((c) => c.domain))].map((domain) => {
      const lv = all.filter((x) => x.domain === domain).map((x) => x.level)
      return { domain, average: mean(lv)!, rated: lv.length }
    })
    const scale = reportScale(obs[obs.length - 1].report)
    const overallAvg = mean(all.map((x) => x.level))
    return {
      name,
      scale,
      observationIds: obs.map((o) => o.id),
      components,
      domains,
      overall: overallAvg == null ? null : { average: overallAvg, level: Math.min(scale.length, Math.max(1, Math.floor(overallAvg + 0.5))), rated: all.length },
    }
  })
  // The latest observation's framework first: the school's current rubric.
  const latestName = sorted[sorted.length - 1]?.report.frameworkName
  frameworks.sort((a, b) => (a.name === latestName ? -1 : b.name === latestName ? 1 : 0))
  return {
    observations: [...sorted].reverse().map((o) => {
      const score = observationScore(o.report)
      return {
        id: o.id,
        date: o.sentAt.toISOString(),
        observerName: o.observerName,
        mine: o.observerId === viewerId,
        lessonTitle: o.lessonTitle,
        frameworkName: o.report.frameworkName,
        average: score.average,
        level: score.level,
      }
    }),
    frameworks,
  }
}
