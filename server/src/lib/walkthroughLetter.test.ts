import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyLetterEdits, buildWalkthroughPrompt, buildWalkthroughRevisePrompt, firstName, letterAsTags, parseWalkthroughLetter } from './walkthroughLetter.ts'
import { LEAN_POSITIVE_RULE } from './rubricLens.ts'

test('a letter needs a summary and a strength; improvements are capped at two', () => {
  assert.equal(parseWalkthroughLetter('<strength>Good.</strength>'), null)
  assert.equal(parseWalkthroughLetter('<summary>Nice visit.</summary>'), null)
  const l = parseWalkthroughLetter(
    '<summary>Nice **visit**.</summary><strength>A</strength><strength>B</strength><improvement>X</improvement><improvement>Y</improvement><improvement>Z</improvement><closing>none</closing>',
  )!
  assert.equal(l.summary, 'Nice visit.')
  assert.deepEqual(l.strengths, ['A', 'B'])
  assert.deepEqual(l.improvements, ['X', 'Y'])
  assert.equal(l.closing, '')
})

test('edits keep what was not sent and ignore wrong types', () => {
  const l = parseWalkthroughLetter('<summary>S</summary><strength>A</strength><closing>C</closing>')!
  const e = applyLetterEdits(l, { closing: '  Thanks  ', strengths: 'not a list', improvements: ['One', 3, ''] })
  assert.equal(e.closing, 'Thanks')
  assert.deepEqual(e.strengths, ['A'])
  assert.deepEqual(e.improvements, ['One'])
})

test('the prompt keeps the format the user asked for', () => {
  const p = buildWalkthroughPrompt({ teacherFirstName: 'Jonh', supervisorName: 'Dana', lessonTitle: null, grade: '6', notes: 'n', sharedRules: '' })
  assert.match(p, /Strengths are most of the letter/)
  assert.match(p, /One improvement, two only if/)
  assert.match(p, /<closing>/)
  assert.match(LEAN_POSITIVE_RULE, /give the higher one/)
})

test('the greeting name', () => {
  assert.equal(firstName('Jonh Typol'), 'Jonh')
  assert.equal(firstName('Ms. Ana Rivera'), 'Ms. Rivera')
  assert.equal(firstName('maya@school.org'), 'maya@school.org')
})

test('a change request: the letter goes in as tags and comes back the same shape', () => {
  const letter = { summary: 'A calm room.', strengths: ['Routine.', 'Questions.'], improvements: ['Check back tables.'], closing: '' }
  const back = parseWalkthroughLetter(letterAsTags(letter), { strengths: 6, improvements: 2 })!
  assert.deepEqual([back.summary, back.strengths, back.improvements, back.closing], [letter.summary, letter.strengths, letter.improvements, ''])
  const p = buildWalkthroughRevisePrompt({ teacherFirstName: 'Ms. Then', supervisorName: 'Dana', notes: 'n', letter, sharedRules: '' })
  assert.match(p, /<strength>Questions\.<\/strength>/)
  assert.match(p, /only that\. Keep every other part word for word/)
  const six = '<summary>S</summary>' + '<strength>A</strength>'.repeat(7)
  assert.equal(parseWalkthroughLetter(six, { strengths: 6, improvements: 2 })!.strengths.length, 6)
})
