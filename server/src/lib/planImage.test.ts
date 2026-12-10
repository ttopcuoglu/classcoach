import assert from 'node:assert/strict'
import { afterEach, mock, test } from 'node:test'
import { anthropic } from './anthropic.ts'
import { NoTextFoundError, UnsupportedFileError } from './extractErrors.ts'
import { extractInChild } from './extractInChild.ts'
import { imageMediaType, isPicture } from './imageText.ts'
import { maskStudentNames } from './studentNames.ts'
import { planSections } from './selfEvalReport.ts'

// A lesson plan uploaded as a picture is read by Claude, not a parser, and
// comes back as text the same pipeline a PDF's text goes through. The model
// call is stubbed: what is under test is what goes in and what comes out.

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(60)])
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(60)])
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), Buffer.alloc(60)])
function heic(): Buffer {
  const b = Buffer.alloc(64)
  b.write('ftyp', 4, 'latin1')
  b.write('heic', 8, 'latin1')
  return b
}

const PLAN_TEXT = `Lesson Plan: Photosynthesis
Grade 7 Science

Objective
Students will explain how plants turn light into chemical energy.

Do Now
Write one thing a plant needs to live.

Lesson Sequence
Time | Activity | Teacher moves
10 min | Mini-lesson | Model the equation
15 min | Lab | Circulate and question

Assessment
Exit ticket: two questions on the equation.
Cold call: Maria, what did you write? Thanks, Maria.`

type Call = { model: string; max_tokens: number; system: string; messages: { content: { type: string; source: { media_type: string; data: string } }[] }[] }

function stubClaude(reply: string): Call[] {
  const calls: Call[] = []
  mock.method(anthropic.messages, 'create', async (params: Call) => {
    calls.push(params)
    return { content: [{ type: 'text', text: reply }] }
  })
  return calls
}

afterEach(() => mock.restoreAll())

test('the picture formats a phone or a screenshot makes are pictures', () => {
  assert.equal(imageMediaType('plan.webp'), 'image/webp')
  assert.equal(isPicture('IMG_0042.HEIC', Buffer.alloc(0)), true)
  assert.equal(isPicture('plan.heif', Buffer.alloc(0)), true)
  assert.equal(isPicture('plan.pdf', Buffer.from('%PDF-1.4')), false)
  // A photo under a name that doesn't say so is caught by its bytes.
  assert.equal(isPicture('lesson-plan', JPEG), true)
})

test('a photographed plan is read with the plan prompt and comes back as its text', async () => {
  const calls = stubClaude(PLAN_TEXT)
  const out = await extractInChild(JPEG, 'IMG_0042.jpg', { reading: 'plan' })
  assert.equal(out.text, PLAN_TEXT)
  assert.equal(calls.length, 1)
  const block = calls[0].messages[0].content[0]
  assert.equal(block.type, 'image')
  assert.equal(block.source.media_type, 'image/jpeg')
  assert.equal(block.source.data, JPEG.toString('base64'))
  assert.match(calls[0].system, /lesson plan/)
  assert.match(calls[0].system, /table becomes lines/)
})

test('the bytes decide the media type, not the name', async () => {
  const calls = stubClaude(PLAN_TEXT)
  await extractInChild(PNG, 'screenshot.jpg', { reading: 'plan' })
  await extractInChild(WEBP, 'plan.webp', { reading: 'plan' })
  assert.deepEqual(
    calls.map((c) => c.messages[0].content[0].source.media_type),
    ['image/png', 'image/webp'],
  )
})

test('the text goes through the same sections and masking as a PDF', async () => {
  stubClaude(PLAN_TEXT)
  const { text } = await extractInChild(JPEG, 'plan.jpg', { reading: 'plan' })
  const masked = maskStudentNames([text]).texts[0]
  const sections = planSections(masked)
  const refs = sections.map((s) => s.ref)
  for (const heading of ['Objective', 'Do Now', 'Lesson Sequence', 'Assessment']) {
    assert.ok(refs.includes(heading), `${heading} should be a section, got ${refs.join(', ')}`)
  }
  assert.ok(!masked.includes('Maria'), 'a student name must not survive into what is kept')
})

test('a picture with nothing readable on it says so', async () => {
  stubClaude('NOTHING_READABLE')
  await assert.rejects(() => extractInChild(JPEG, 'blur.jpg', { reading: 'plan' }), (error: Error) => {
    assert.ok(error instanceof NoTextFoundError)
    assert.match(error.message, /couldn't read the plan/)
    return true
  })
})

test('a readable picture that is not a plan says so', async () => {
  stubClaude('NOT_A_PLAN')
  await assert.rejects(() => extractInChild(JPEG, 'cat.jpg', { reading: 'plan' }), (error: Error) => {
    assert.ok(error instanceof NoTextFoundError)
    assert.match(error.message, /doesn't look like a lesson plan/)
    return true
  })
})

test('a plan that merely mentions the words is not thrown away', async () => {
  const text = `${PLAN_TEXT}\nNote: this is NOT_A_PLAN for Friday.`
  stubClaude(text)
  const out = await extractInChild(JPEG, 'plan.jpg', { reading: 'plan' })
  assert.equal(out.text, text)
})

test('a HEIC photo is answered in words without calling Claude', async () => {
  const calls = stubClaude(PLAN_TEXT)
  await assert.rejects(() => extractInChild(heic(), 'IMG_0042.HEIC', { reading: 'plan' }), (error: Error) => {
    assert.ok(error instanceof UnsupportedFileError)
    assert.match(error.message, /HEIC/)
    return true
  })
  assert.equal(calls.length, 0)
})

test('a material photo still uses the material prompt', async () => {
  const calls = stubClaude('1. What is osmosis?')
  const out = await extractInChild(JPEG, 'worksheet.jpg')
  assert.equal(out.text, '1. What is osmosis?')
  assert.doesNotMatch(calls[0].system, /lesson plan/)
})
