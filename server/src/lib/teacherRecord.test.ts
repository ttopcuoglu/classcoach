import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildTeacherRecord, schoolYearOf, schoolYearRange } from './teacherRecord.ts'
import type { ObservationReport } from './observationReport.ts'

function report(levels: Record<string, number | null>, frameworkName = 'Danielson'): ObservationReport {
  return {
    version: 1,
    generatedAt: '',
    frameworkName,
    about: '',
    planVsLesson: null,
    planning: null,
    comments: null,
    recordingMissing: false,
    components: Object.entries(levels).map(([code, level]) => ({
      code, name: `Name ${code}`, domain: code.startsWith('2') ? 'Domain 2' : 'Domain 3',
      suggestedLevel: level, level, reason: '', observed: null, notes: [], recording: [], disagreement: null, nextStep: null,
    })),
  }
}
const obs = (id: string, date: string, levels: Record<string, number | null>, observerId = 'me', frameworkName = 'Danielson') => ({
  id, sentAt: new Date(date), observerId, observerName: observerId, lessonTitle: null, report: report(levels, frameworkName),
})

test('school years start on August 1', () => {
  assert.equal(schoolYearOf(new Date('2026-12-08')), 2026)
  assert.equal(schoolYearOf(new Date('2027-03-01')), 2026)
  assert.equal(schoolYearOf(new Date('2026-07-31')), 2025)
  assert.deepEqual(schoolYearRange(2026).from.toISOString(), '2026-08-01T00:00:00.000Z')
})

test('a component’s levels across the year, its latest and average, and the overall score', () => {
  const r = buildTeacherRecord(
    [obs('b', '2026-11-01', { '2a': 3, '3b': 2 }, 'other'), obs('a', '2026-09-15', { '2a': 2, '3b': null })],
    'me',
  )
  assert.equal(r.observations[0].id, 'b', 'newest first')
  assert.equal(r.observations[0].mine, false)
  const f = r.frameworks[0]
  assert.deepEqual(f.observationIds, ['a', 'b'], 'columns oldest first')
  const a2 = f.components.find((c) => c.code === '2a')!
  assert.deepEqual(a2.levels.map((l) => l.level), [2, 3])
  assert.equal(a2.latest, 3)
  assert.equal(a2.average, 2.5)
  const b3 = f.components.find((c) => c.code === '3b')!
  assert.equal(b3.latest, 2)
  assert.equal(b3.average, 2, 'unrated does not count')
  assert.equal(f.overall!.average, 2.3)
  assert.equal(f.overall!.level, 2)
  assert.equal(f.overall!.rated, 3)
})

test('each framework is kept apart, the latest one first', () => {
  const r = buildTeacherRecord([obs('a', '2026-09-01', { '2a': 2 }), obs('b', '2026-12-01', { '2a': 4 }, 'me', 'Our Rubric')], 'me')
  assert.deepEqual(r.frameworks.map((f) => f.name), ['Our Rubric', 'Danielson'])
  assert.equal(r.frameworks[0].components[0].average, 4)
})

test('no observations, no record', () => {
  const r = buildTeacherRecord([], 'me')
  assert.deepEqual(r, { observations: [], frameworks: [] })
})
