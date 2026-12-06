import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildRubricObservationPrompt, observationScore, parseObservationReport } from './observationReport.ts'
import { normalizeRubricSpec, parseRubricRead, type ObservationRubric } from './schoolRubric.ts'

const MA = {
  name: 'Massachusetts Model Rubric for Teachers',
  levels: ['Unsatisfactory', 'Needs Improvement', 'Proficient', 'Exemplary'],
  components: [
    { code: 'I-A-1', name: 'Subject Matter Knowledge', domain: 'Standard I: Curriculum, Planning, and Assessment', description: 'Knows the subject.', levels: ['a', 'b', 'c', 'd'], observable: true, listensFor: 'accuracy of explanations' },
    { code: 'II-A-1', name: 'Quality of Effort and Work', domain: 'Standard II: Teaching All Students', levels: ['', '', 'Sets high expectations.', ''], observable: true, listensFor: 'expectations stated aloud' },
    { code: 'II-B-1', name: 'Safe Learning Environment', domain: 'Standard II: Teaching All Students', levels: [], observable: true },
    { code: 'III-A-1', name: 'Family Engagement', domain: 'Standard III: Family and Community Engagement', levels: [], observable: false, listensFor: 'ignored' },
  ],
  questions: [
    { id: 'climate', codes: ['II-B-1', 'nope'], title: 'Climate', text: 'Was the room safe and respectful?', options: ['Yes', 'Mostly', 'No', 'Not observed'] },
    { id: 'bad', codes: ['III-A-1'], title: 'Families', text: 'Not about the lesson', options: ['Yes', 'No'] },
  ],
}

test('a read rubric is checked into a shape observations can trust', () => {
  const read = parseRubricRead(`<rubric>${JSON.stringify(MA)}</rubric>`)
  assert.ok(!('error' in read))
  assert.equal(read.name, 'Massachusetts Model Rubric for Teachers')
  assert.deepEqual(read.spec.levels.map((l) => l.value), [1, 2, 3, 4])
  assert.equal(read.spec.components.length, 4)
  assert.deepEqual(read.spec.components[2].levels, ['', '', '', ''], 'a level per scale level, blank when undescribed')
  assert.equal(read.spec.components[3].observable, false)
  assert.equal(read.spec.components[3].listensFor, '', 'nothing to listen for on an item a lesson cannot show')
  assert.equal(read.spec.questions.length, 1, 'a question about an item a lesson cannot show is dropped')
  assert.deepEqual(read.spec.questions[0].codes, ['II-B-1'])
  assert.deepEqual(read.spec.questions[0].options.map((o) => o.label), ['Yes', 'Mostly', 'No', 'Not observed'], 'Not observed once, last')
  assert.ok('error' in parseRubricRead('<rubric>none</rubric>'))
  assert.ok('error' in parseRubricRead('<rubric>{not json</rubric>'))
  assert.match(normalizeRubricSpec({ ...MA, levels: ['Only'] }).error!, /2 and 6/)
  assert.match(normalizeRubricSpec({ ...MA, components: MA.components.map((c) => ({ ...c, observable: false })) }).error!, /classroom visit/)
  const dup = normalizeRubricSpec({ ...MA, components: [MA.components[0], MA.components[0]] }).spec!
  assert.equal(new Set(dup.components.map((c) => c.code)).size, 2, 'codes stay unique')
})

test('an observation on a school rubric: its items, its levels, the rest left to the supervisor', () => {
  const { spec } = normalizeRubricSpec({ ...MA, levels: ['Beginning', 'Developing', 'Proficient', 'Accomplished', 'Exemplary'] })
  const rubric: ObservationRubric = { id: 'r1', name: 'Our Rubric', ...spec! }
  const prompt = buildRubricObservationPrompt({
    evidence: { items: [], facts: [] },
    answers: { climate: 'o1' },
    notes: [{ atSec: 30, text: 'Calm start', code: 'II-B-1' }],
    closingNote: null,
    plan: null,
    context: { subject: null, grade: null, lessonTitle: null, durationSec: null },
    sharedRules: '',
    rubric,
  })
  assert.match(prompt, /"Our Rubric"/)
  assert.match(prompt, /5 Exemplary/)
  assert.match(prompt, /Observer's answer: Yes/)
  assert.doesNotMatch(prompt, /III-A-1/, 'an item a lesson cannot show is never asked of Claude')
  assert.doesNotMatch(prompt, /Danielson/)

  const reply = ['I-A-1', 'II-A-1', 'II-B-1']
    .map((code, i) => `<component><code>${code}</code><recording>none</recording><notes>${i === 2 ? 'N1' : 'none'}</notes><level>${i === 2 ? 5 : 4}</level><note>I saw a calm start. One thing to try: more.</note></component>`)
    .join('\n')
  const report = parseObservationReport(`<about>A lesson.</about><plan_vs_lesson>none</plan_vs_lesson>${reply}`, { items: [], answers: { climate: 'o1' }, notes: [{ atSec: 30, text: 'Calm start', code: 'II-B-1' }], recordingMissing: true, planning: null, rubric })!
  assert.equal(report.frameworkName, 'Our Rubric')
  assert.equal(report.scale!.length, 5)
  assert.deepEqual(report.components.map((c) => c.code), ['I-A-1', 'II-A-1', 'II-B-1'])
  assert.equal(report.components[2].level, 5, 'the fifth level exists on this scale')
  assert.equal(report.components[0].level, null, 'no evidence, no level, whatever the reply said')
  assert.equal(report.components[2].observed?.answer, 'Yes')
  assert.deepEqual(report.professional!.map((c) => [c.code, c.level, c.reason]), [['III-A-1', null, '']])
  const score = observationScore(report)
  assert.equal(score.level, 5)
  assert.equal(score.of, 3)
})
