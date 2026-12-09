import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildGrowthPlanPrompt, GOALS_MAX, hasDraftSources, parseGrowthDraft, readGoals, sharedView } from './growthPlan.ts'

test('goals are trimmed to known fields; a title is required', () => {
  const goals = readGoals([
    { title: '  Wait   longer ', why: 'x'.repeat(900), steps: ['a', '', 'b', 'c', 'd', 'e'], code: '3b', source: 'hacker', status: 'weird', extra: 1 },
    { title: '', why: 'no title' },
    'not an object',
  ])
  assert.equal(goals.length, 1)
  assert.equal(goals[0].title, 'Wait longer')
  assert.equal(goals[0].why.length, 600)
  assert.deepEqual(goals[0].steps, ['a', 'b', 'c', 'd'])
  assert.equal(goals[0].source, 'mine')
  assert.equal(goals[0].status, 'active')
  assert.equal('extra' in goals[0], false)
})

test('a supervisor’s view: active and finished goals only, without their source', () => {
  const view = sharedView(
    readGoals([
      { title: 'Mine', status: 'active', source: 'mine' },
      { title: 'Draft', status: 'proposed', source: 'wivoza' },
      { title: 'Done', status: 'done', source: 'supervisor' },
      { title: 'Dropped', status: 'dropped' },
    ]),
  )
  assert.deepEqual(view.map((g) => g.title), ['Mine', 'Done'])
  assert.equal(JSON.stringify(view).includes('source'), false)
})

test('the draft is parsed into at most three proposed goals', () => {
  const block = (n: number) => `<goal><code>3b</code><title>Goal ${n}</title><why>Because.</why><steps>
- Ask why
2. Wait
</steps></goal>`
  const { goals, strength } = parseGrowthDraft(`${[1, 2, 3, 4].map(block).join('\n')}<strength>Warm climate.</strength>`)
  assert.equal(goals.length, GOALS_MAX)
  assert.deepEqual(goals[0].steps, ['Ask why', 'Wait'])
  assert.equal(goals[0].status, 'proposed')
  assert.equal(goals[0].source, 'wivoza')
  assert.equal(strength, 'Warm climate.')
  assert.equal(parseGrowthDraft('<goal><code>none</code><title>T</title></goal>').goals[0].code, null)
})

test('nothing to draft from without a rated level', () => {
  assert.equal(hasDraftSources({ observations: [], selfEvals: [] }), false)
  assert.equal(hasDraftSources({ observations: [{ sentAt: new Date(), frameworkName: 'D', components: [{ code: '3b', name: 'Q', level: null, note: '' }] }], selfEvals: [] }), false)
  assert.equal(hasDraftSources({ observations: [], selfEvals: [{ date: new Date(), components: [{ code: '3b', name: 'Q', level: 2, nextStep: null, teacherNote: null }] }] }), true)
})

test('the prompt carries both sources and the goals to skip', () => {
  const prompt = buildGrowthPlanPrompt({
    observations: [{ sentAt: new Date('2026-11-14'), frameworkName: 'Danielson', components: [{ code: '3b', name: 'Questioning', level: 2, note: 'One thing to try: wait.' }] }],
    selfEvals: [{ date: new Date('2026-12-01'), components: [{ code: '3b', name: 'Questioning', level: 2, nextStep: 'Ask why.', teacherNote: 'Pairs off mic.' }] }],
    currentGoals: ['Use exit tickets'],
    sharedRules: 'RULES',
  })
  for (const s of ['2026-11-14', 'level 2', 'Ask why.', 'Pairs off mic.', '"Use exit tickets"', 'RULES']) assert.ok(prompt.includes(s), s)
})
