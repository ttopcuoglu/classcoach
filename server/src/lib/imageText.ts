// Reading what is on a photograph, with the model that can actually see.
//
// This used to be OCR (tesseract), which is the right tool for a clean
// scan and the wrong one for what teachers actually send: a page shot at
// an angle on a desk, handwriting, a worksheet where the layout is half
// the meaning. The model reads those; OCR guesses at them, slowly — the
// upload screens budget eighteen seconds for a photo against six for a
// document, and most of that is tesseract.
//
// It also takes a parser out of a container that has had memory trouble:
// a network call needs no heap ceiling and no child process.
//
// OCR still runs for a scanned PDF, where there are many pages and the
// cost of looking at each one is a different trade.

import { anthropic, CLAUDE_MODEL } from './anthropic.ts'

export type ImageMediaType = 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif'

export const IMAGE_MEDIA_TYPES: Record<string, ImageMediaType> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
}

/// Apple's photo formats. A picture, so it goes to readPhoto rather than a
/// parser — where it is caught by its bytes and answered in words, since
/// Claude does not read HEIC and the server has nothing to convert it with.
/// Both apps convert before they upload; this is for anything that didn't.
const HEIC_EXTENSIONS = ['.heic', '.heif']

function extensionOf(fileName: string): string | null {
  const dot = fileName.lastIndexOf('.')
  return dot === -1 ? null : fileName.slice(dot).toLowerCase()
}

export function imageMediaType(fileName: string): ImageMediaType | null {
  const ext = extensionOf(fileName)
  return ext ? (IMAGE_MEDIA_TYPES[ext] ?? null) : null
}

/// Whether an upload is a picture at all — by its name, or failing that by
/// its bytes (a photo posted under a name that doesn't say so).
export function isPicture(fileName: string, buffer: Buffer): boolean {
  const ext = extensionOf(fileName)
  if (ext && (IMAGE_MEDIA_TYPES[ext] || HEIC_EXTENSIONS.includes(ext))) return true
  return sniffImage(buffer) != null
}

export type SniffedImage = 'image/jpeg' | 'image/png' | 'image/gif' | 'image/webp' | 'heic' | null

/// What the bytes actually are, which is not always what the name says.
///
/// The iOS app writes a picked photo to "assignment-photo.jpg" and posts
/// the data it was given — and an iPhone's own photos are HEIC, so the
/// name is a jpg and the bytes are not. Trusting the name there means
/// telling the model an image is JPEG when it isn't, and the request
/// fails with nothing a teacher could act on.
export function sniffImage(buffer: Buffer): SniffedImage {
  if (buffer.length < 12) return null
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg'
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png'
  if (buffer.subarray(0, 4).toString('latin1') === 'GIF8') return 'image/gif'
  if (buffer.subarray(0, 4).toString('latin1') === 'RIFF' && buffer.subarray(8, 12).toString('latin1') === 'WEBP') {
    return 'image/webp'
  }
  // ISO base media: 'ftyp' at byte 4, then the brand. HEIC and its
  // relatives all land here, and none of them is a format Claude reads.
  if (buffer.subarray(4, 8).toString('latin1') === 'ftyp') {
    const brand = buffer.subarray(8, 12).toString('latin1')
    if (['heic', 'heix', 'hevc', 'heim', 'heis', 'hevm', 'hevs', 'mif1', 'msf1'].includes(brand)) return 'heic'
  }
  return null
}

/// Claude's own ceiling for one image. The upload routes allow far larger
/// files, so this is checked by the caller, which owns the wording.
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024

const READ_PROMPT = `You are reading a photograph of something from a teacher's classroom — a worksheet, a handout, a page of notes, what is written on the board. Write out everything on it as plain text, in order: titles, instructions, every question or prompt, point values where they are shown. Keep the structure readable, with each question on its own line.

Transcribe, don't summarise, don't comment, and never add anything that isn't there. If the page is too blurred, too dark or too small in frame to read with confidence, reply with exactly NOTHING_READABLE and nothing else — a wrong transcription is worse than none, because everything downstream will treat it as what the teacher wrote.`

const PLAN_PROMPT = `You are reading a picture of a teacher's lesson plan — a phone photo of a printed or handwritten page, or a screenshot. Write out all of its text as plain text, in reading order, exactly as written.

- Each heading or section label (Objective, Standards, Do Now, Lesson Sequence, Assessment, and so on) goes on its own line, exactly as the plan words it, with that section's text on the lines under it. Leave one blank line between sections.
- A table becomes lines: one line per row, its cells joined with " | ", header row first. A table whose first column names the parts of the lesson is the plan's structure — keep those names at the start of each line.
- Keep lists as lists, one item per line. Keep times, page numbers, standards codes and vocabulary exactly.
- If the page has columns, finish one column before the next.

Transcribe, don't summarise, don't comment, and never add anything that isn't there.

If the text is too blurred, too dark or too small in frame to read with confidence, reply with exactly NOTHING_READABLE and nothing else — a wrong transcription is worse than none, because everything downstream will treat it as what the teacher wrote. If the text is readable but this is plainly not a lesson plan or a lesson plan template (a photo of a room, a student's work, a receipt), reply with exactly NOT_A_PLAN and nothing else.`

const MAX_TOKENS = 1500
/// A full plan runs longer than a worksheet; a dense two-column page can
/// be four thousand words. Plans are cut at PLAN_TEXT_MAX characters anyway.
const PLAN_MAX_TOKENS = 8000
const UNREADABLE = 'NOTHING_READABLE'
const NOT_A_PLAN = 'NOT_A_PLAN'

async function transcribe(image: Buffer, mediaType: ImageMediaType, system: string, maxTokens: number): Promise<string> {
  const response = await anthropic.messages.create({
    model: CLAUDE_MODEL,
    max_tokens: maxTokens,
    thinking: { type: 'disabled' },
    system,
    messages: [
      {
        role: 'user',
        content: [{ type: 'image', source: { type: 'base64', media_type: mediaType, data: image.toString('base64') } }],
      },
    ],
  })
  return response.content
    .filter((block) => block.type === 'text')
    .map((block) => block.text)
    .join('\n')
    .trim()
}

/// The text on an image, or '' when there is nothing readable on it.
export async function readImageText(image: Buffer, mediaType: ImageMediaType): Promise<string> {
  const text = await transcribe(image, mediaType, READ_PROMPT, MAX_TOKENS)
  return text.includes(UNREADABLE) ? '' : text
}

export type PlanImageRead = { text: string } | { problem: 'unreadable' | 'not_a_plan' }

/// A lesson plan's text from a picture of it, laid out so planSections()
/// finds its headings the way it does in a PDF's text.
export async function readPlanImage(image: Buffer, mediaType: ImageMediaType): Promise<PlanImageRead> {
  const text = await transcribe(image, mediaType, PLAN_PROMPT, PLAN_MAX_TOKENS)
  // The sentinels on their own, not anywhere in the text: a plan can say
  // "not a plan" in passing, and a long one should never be thrown away
  // for it.
  if (!text || text === UNREADABLE || (text.length < 40 && text.includes(UNREADABLE))) return { problem: 'unreadable' }
  if (text === NOT_A_PLAN || (text.length < 40 && text.includes(NOT_A_PLAN))) return { problem: 'not_a_plan' }
  return { text }
}
