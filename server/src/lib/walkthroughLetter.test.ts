import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyLetterEdits, buildWalkthroughPrompt, buildWalkthroughRestylePrompt, buildWalkthroughRevisePrompt, firstName, letterAsTags, parseWalkthroughLetter } from './walkthroughLetter.ts'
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

test('a tone or a format rewrites the whole letter and keeps its facts', () => {
  const letter = { summary: 'S', strengths: ['A', 'B'], improvements: ['X'], closing: 'C' }
  const base = { teacherFirstName: 'Jonh', supervisorName: 'Dana', notes: 'n', letter, sharedRules: '' }
  const firm = buildWalkthroughRestylePrompt({ ...base, format: 'list', tone: 'firmer' })
  assert.match(firm, /Firmer: clear and direct/)
  assert.match(firm, /never harsh/)
  assert.match(firm, /add no new ones/)
  assert.match(firm, /<strength>A<\/strength>/)
  const story = buildWalkthroughRestylePrompt({ ...base, format: 'narrative', tone: null })
  assert.match(story, /no bullet points/)
  assert.doesNotMatch(story, /Tone\./)
})

test('a narrative letter keeps its format and tone through parsing, edits, rewrites and undo', () => {
  const l = parseWalkthroughLetter('<summary>S</summary><strength>One paragraph.</strength><improvement>Try.</improvement><closing>C</closing>', undefined, { format: 'narrative', tone: 'coaching' })!
  assert.equal(l.format, 'narrative')
  assert.equal(l.tone, 'coaching')
  assert.equal(applyLetterEdits(l, { closing: 'D' }).format, 'narrative')
  const undone = applyLetterEdits(l, { format: 'list', tone: null })
  assert.equal(undone.format, 'list')
  assert.equal(undone.tone, null)
  assert.equal(applyLetterEdits(l, { tone: 'rude' }).tone, null)
  const again = buildWalkthroughPrompt({ teacherFirstName: 'J', supervisorName: 'D', lessonTitle: null, grade: null, notes: 'n', format: 'narrative', tone: 'formal', sharedRules: '' })
  assert.match(again, /one paragraph naming 2 to 4 specific strengths/)
  assert.match(again, /More formal/)
  const plain = buildWalkthroughPrompt({ teacherFirstName: 'J', supervisorName: 'D', lessonTitle: null, grade: null, notes: 'n', sharedRules: '' })
  assert.doesNotMatch(plain, /Style D chose/)
  const revise = buildWalkthroughRevisePrompt({ teacherFirstName: 'J', supervisorName: 'D', notes: 'n', letter: l, sharedRules: '' })
  assert.match(revise, /keep it that way unless asked otherwise/)
})

test('the new tones and Glow and Grow reach the prompts and survive parsing', () => {
  const letter = { summary: 'S', strengths: ['A'], improvements: ['X'], closing: 'C' }
  const base = { teacherFirstName: 'J', supervisorName: 'D', notes: 'n', letter, sharedRules: '' }
  assert.match(buildWalkthroughRestylePrompt({ ...base, format: 'list', tone: 'coaching' }), /No more than three questions/)
  assert.match(buildWalkthroughRestylePrompt({ ...base, format: 'list', tone: 'supportive' }), /ONE next step/)
  assert.match(buildWalkthroughRestylePrompt({ ...base, format: 'list', tone: 'celebratory' }), /build on it or share it/)
  assert.match(buildWalkthroughRestylePrompt({ ...base, format: 'list', tone: 'standard' }), /Undo any earlier tone/)
  assert.match(buildWalkthroughRestylePrompt({ ...base, format: 'glow', tone: null }), /Glow and Grow/)
  const l = parseWalkthroughLetter('<summary>S</summary><strength>A</strength><improvement>X</improvement>', undefined, { format: 'glow' })!
  assert.equal(l.format, 'glow')
  assert.equal(applyLetterEdits(l, { format: 'glow' }).format, 'glow')
  assert.match(buildWalkthroughRevisePrompt({ ...base, letter: l }), /Keep the Glow and Grow layout/)
  assert.match(buildWalkthroughPrompt({ teacherFirstName: 'J', supervisorName: 'D', lessonTitle: null, grade: null, notes: 'n', format: 'glow', sharedRules: '' }), /Glow and Grow/)
})

test('one rewrite can change the tone, the format and the length together', () => {
  const letter = { summary: 'S', strengths: ['A'], improvements: ['X'], closing: 'C' }
  const p = buildWalkthroughRestylePrompt({ teacherFirstName: 'J', supervisorName: 'D', notes: 'n', letter, format: 'glow', tone: 'coaching', shorter: true, sharedRules: '' })
  assert.match(p, /Tone\. Coaching/)
  assert.match(p, /Length\. Shorter/)
  assert.match(p, /Format\. Glow and Grow/)
  assert.match(p, /except as the Shorter rule allows/)
  assert.doesNotMatch(buildWalkthroughRestylePrompt({ teacherFirstName: 'J', supervisorName: 'D', notes: 'n', letter, format: 'list', tone: 'firmer', sharedRules: '' }), /Length\./)
})

test('Warmer and Friendlier were removed: an old letter with one falls back to no tone', () => {
  const l = parseWalkthroughLetter('<summary>S</summary><strength>A</strength>')!
  assert.equal(applyLetterEdits(l, { tone: 'warmer' }).tone, null)
  assert.equal(applyLetterEdits(l, { tone: 'friendlier' }).tone, null)
})

test('openings and endings: the least recently used, never the last one again', async () => {
  const { pickMoves, leastRecent, firstSentence, lastSentence } = await import('./walkthroughLetter.ts')
  assert.equal(leastRecent(['a', 'b', 'c'], []), 'a')
  assert.equal(leastRecent(['a', 'b', 'c'], ['a', 'b']), 'c')
  assert.equal(leastRecent(['a', 'b', 'c'], ['c', 'a', 'b']), 'b')
  const m = pickMoves([
    { summary: 'Thanks for having me in for ratios. More text.', closing: 'It adds up. Happy to help.', opening: 'lesson', ending: 'help' },
    { summary: 'When I walked in, they were working!', closing: 'Thanks again.', opening: 'moment', ending: 'thanks' },
    null,
    { summary: 'Old letter.', closing: 'Bye.' },
  ])
  assert.equal(m.opening, 'standout')
  assert.equal(m.ending, 'nextVisit')
  assert.deepEqual(m.recentOpenings, ['Thanks for having me in for ratios.', 'When I walked in, they were working!', 'Old letter.'])
  assert.deepEqual(m.recentEndings, ['Happy to help.', 'Thanks again.', 'Bye.'])
  assert.equal(firstSentence('Ms. Rivera’s class. Next'), 'Ms. Rivera’s class.')
  assert.equal(lastSentence('One. Two!'), 'Two!')
})

test('the prompt: a paragraph frame, the picked opening, recent openings to avoid, plain language', () => {
  const p = buildWalkthroughPrompt({
    teacherFirstName: 'J', supervisorName: 'Dana', lessonTitle: null, grade: null, notes: 'n',
    opening: 'students', ending: 'talk', recentOpenings: ['Thanks for having me in.'], recentEndings: ['Happy to help.'], sharedRules: '',
  })
  assert.match(p, /3-4 sentences \(90 words at most\)/)
  assert.match(p, /Start with the students/)
  assert.match(p, /End with an invitation to talk/)
  assert.match(p, /- "Thanks for having me in\."/)
  assert.match(p, /a testament to/)
  // Shorter is the one that trims the frame.
  assert.match(buildWalkthroughPrompt({ teacherFirstName: 'J', supervisorName: 'D', lessonTitle: null, grade: null, notes: 'n', tone: 'shorter', sharedRules: '' }), /2-3 sentences \(60 words/)
  const l = parseWalkthroughLetter('<summary>S</summary><strength>A</strength>', undefined, { opening: 'moment', ending: 'help' })!
  assert.equal(l.opening, 'moment')
  assert.equal(applyLetterEdits(l, { closing: 'C' }).ending, 'help')
})

test('an introduction and conclusion written without their tags are still read', () => {
  const l = parseWalkthroughLetter('Intro line one.\n\n<strength>A</strength>\n<improvement>X</improvement>\n\nThe end.')!
  assert.equal(l.summary, 'Intro line one.')
  assert.equal(l.closing, 'The end.')
  assert.deepEqual(l.improvements, ['X'])
  // Tagged ones still win, and a reply with no strengths still fails.
  assert.equal(parseWalkthroughLetter('junk <summary>S</summary><strength>A</strength>')!.summary, 'S')
  assert.equal(parseWalkthroughLetter('Just an intro.'), null)
})

test('the "not just" tail is cut from what the model writes, not from edits', async () => {
  const { dropContrastTails } = await import('./walkthroughLetter.ts')
  assert.equal(dropContrastTails('It pushed students to explain their thinking, not just give an answer.'), 'It pushed students to explain their thinking.')
  assert.equal(dropContrastTails('They reasoned together instead of just giving answers. Good.'), 'They reasoned together. Good.')
  assert.equal(dropContrastTails('Not every group finished.'), 'Not every group finished.')
  const l = parseWalkthroughLetter('<summary>S</summary><strength>Groups reasoned together, not just alone.</strength>')!
  assert.equal(l.strengths[0], 'Groups reasoned together.')
  assert.equal(applyLetterEdits(l, { strengths: ['Mine, not just yours.'] }).strengths[0], 'Mine, not just yours.')
})
