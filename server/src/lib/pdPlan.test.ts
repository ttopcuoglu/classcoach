import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildSchoolPdPlan, meetsLevel, whyNotCounted } from './pdPlan.ts'
import type { ObservationReport } from './observationReport.ts'

const NOW = new Date('2026-12-08T12:00:00Z')
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 86_400_000)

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

const teachers = [
  { id: 't1', department: 'Math' },
  { id: 't2', department: 'Math' },
  { id: 't3', department: 'Math' },
  { id: 't4', department: 'Science' },
  { id: 't5', department: null },
]

test('meeting is the second-highest level: 3 of 4, 4 of 5', () => {
  assert.equal(meetsLevel(4), 3)
  assert.equal(meetsLevel(5), 4)
  assert.equal(meetsLevel(2), 1)
})

test('needs, strengths and coverage come from each teacher’s latest observation', () => {
  const plan = buildSchoolPdPlan({
    teachers,
    frameworkName: 'Danielson',
    now: NOW,
    observations: [
      // t1's older observation is replaced by its newer one.
      { teacherId: 't1', sentAt: daysAgo(200), report: report({ '2a': 1, '3b': 1 }) },
      { teacherId: 't1', sentAt: daysAgo(20), report: report({ '2a': 4, '3b': 2 }) },
      { teacherId: 't2', sentAt: daysAgo(30), report: report({ '2a': 4, '3b': 2 }) },
      { teacherId: 't3', sentAt: daysAgo(120), report: report({ '2a': 3, '3b': 3 }) },
      { teacherId: 't4', sentAt: daysAgo(10), report: report({ '2a': 4, '3b': 1, '3d': 2 }) },
    ],
  })
  assert.deepEqual(plan.coverage, { teachers: 5, observed: 4, observedLast90Days: 3, notInWivoza: 0 })
  assert.equal(plan.school.enough, true)
  assert.deepEqual(plan.school.needs.map((c) => [c.code, c.below, c.rated]), [['3b', 3, 4]])
  assert.deepEqual(plan.school.strengths.map((c) => c.code), ['2a'])
  // 3d was rated for one teacher only: never shown.
  assert.equal(plan.school.components.some((c) => c.code === '3d'), false)
  assert.equal(plan.withoutDepartment, 1)
})

test('a department under three observed teachers shows nothing', () => {
  const plan = buildSchoolPdPlan({
    teachers,
    frameworkName: 'Danielson',
    now: NOW,
    observations: ['t1', 't2', 't3', 't4'].map((id) => ({ teacherId: id, sentAt: daysAgo(5), report: report({ '2a': 2, '3b': 2 }) })),
  })
  const math = plan.departments.find((d) => d.name === 'Math')!
  const science = plan.departments.find((d) => d.name === 'Science')!
  assert.equal(math.enough, true)
  assert.equal(math.observed, 3)
  assert.deepEqual(science, { name: 'Science', teachers: 1, observed: 1, enough: false, components: [], needs: [], strengths: [] })
})

test('too few observed teachers, observations on another rubric, or older than a year are left out', () => {
  const plan = buildSchoolPdPlan({
    teachers,
    frameworkName: 'Our rubric',
    now: NOW,
    observations: [
      { teacherId: 't1', sentAt: daysAgo(5), report: report({ '2a': 2 }, 'Danielson') },
      { teacherId: 't2', sentAt: daysAgo(400), report: report({ '2a': 2 }, 'Our rubric') },
      { teacherId: 't3', sentAt: daysAgo(5), report: report({ '2a': 2 }, 'Our rubric') },
      { teacherId: 'someone-else', sentAt: daysAgo(5), report: report({ '2a': 2 }, 'Our rubric') },
    ],
  })
  assert.equal(plan.coverage.observed, 1)
  assert.equal(plan.school.enough, false)
  assert.deepEqual(plan.school.components, [])
})

test('an empty PD Plan says which observations were left out, and why', () => {
  const NOW2 = new Date('2026-12-08T12:00:00Z')
  const r = whyNotCounted({
    organizationId: 'org',
    frameworkName: 'Danielson',
    now: NOW2,
    observations: [
      { organizationId: 'org', teacherId: 't1', sentAt: null, frameworkName: 'Danielson' },
      { organizationId: 'org', teacherId: null, sentAt: NOW2, frameworkName: 'Danielson' },
      { organizationId: 'other', teacherId: 't1', sentAt: NOW2, frameworkName: 'Danielson' },
      { organizationId: 'org', teacherId: 't1', sentAt: new Date('2025-01-01'), frameworkName: 'Danielson' },
      { organizationId: 'org', teacherId: 't1', sentAt: NOW2, frameworkName: 'Our Rubric' },
      { organizationId: 'org', teacherId: 't1', sentAt: NOW2, frameworkName: 'Danielson' },
    ],
  })
  assert.deepEqual(r, { notSent: 1, typedName: 1, otherSchool: 1, older: 1, otherRubric: [{ name: 'Our Rubric', count: 1 }] })
})
