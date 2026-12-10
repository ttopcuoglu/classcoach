/// Runs document extraction in a child process, so a document that is too
/// heavy to read kills only that process.
///
/// The parent half of extractChild.ts. Every failure becomes a sentence: a
/// child that runs out of memory, hangs, or dies for any other reason is a
/// result here, not a dead server.

import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { NoTextFoundError, UnsupportedFileError } from './extractErrors.ts'
import { imageMediaType, isPicture, MAX_IMAGE_BYTES, readImageText, readPlanImage, sniffImage } from './imageText.ts'

export class ExtractionTooHeavyError extends Error {}
export class ExtractionTimeoutError extends Error {}

const CHILD = fileURLToPath(new URL('./extractChild.ts', import.meta.url))

/// How long one document gets. Generous, because OCR on a photographed page
/// is genuinely slow, and the point of the cap is to end a hang rather than
/// to hurry a reader.
const TIMEOUT_MS = 90_000

/// The child's heap ceiling, sized against the room the container actually
/// has rather than guessed.
///
/// This was a flat 700MB, which is worse than useless inside a 512MB
/// container: V8 would never self-limit, so the kernel got there first and
/// killed whichever process it liked — which in a server is usually the
/// server. The point of a cap is to lose the child predictably.
///
/// What is left is the container's limit, less what the parent is already
/// holding, less a margin for the request in flight and the platform's own
/// overhead.
function childHeapMb(): number {
  const limit = containerLimitMb()
  if (limit == null) return 700
  const parentMb = Math.round(process.memoryUsage().rss / 1024 / 1024)
  const MARGIN_MB = 64
  return Math.max(128, limit - parentMb - MARGIN_MB)
}

function containerLimitMb(): number | null {
  for (const path of ['/sys/fs/cgroup/memory.max', '/sys/fs/cgroup/memory/memory.limit_in_bytes']) {
    try {
      const raw = readFileSync(path, 'utf8').trim()
      if (raw === 'max') continue
      const bytes = Number(raw)
      if (Number.isFinite(bytes) && bytes > 0 && bytes < 64 * 1024 * 1024 * 1024) {
        return Math.round(bytes / 1024 / 1024)
      }
    } catch {
      // Not this kernel's layout, or not readable. Try the next.
    }
  }
  return null
}

export type Extracted = { text: string; pageCount: number | null }

/// What a file is being read as. A picture of a lesson plan is read with a
/// prompt that keeps the plan's headings, so planSections() can find them;
/// anything else is read as classroom material.
export type ExtractOptions = { reading?: 'material' | 'plan' }

async function readPhoto(buffer: Buffer, fileName: string, reading: 'material' | 'plan'): Promise<Extracted> {
  // The bytes win over the name: the iOS app posts an iPhone photo as
  // "assignment-photo.jpg" and iPhone photos are HEIC.
  const sniffed = sniffImage(buffer)
  if (sniffed === 'heic') {
    throw new UnsupportedFileError(
      "That photo is in Apple's HEIC format, which can't be read here. A screenshot of it works, or export it as a JPEG.",
    )
  }
  const mediaType = sniffed ?? imageMediaType(fileName)
  if (!mediaType) {
    throw new UnsupportedFileError("That picture couldn't be opened. A JPEG, PNG or a screenshot works.")
  }
  // Far larger than any phone photo, and the uploads allow 25MB, so this
  // is a real case rather than a guard against nothing.
  if (buffer.byteLength > MAX_IMAGE_BYTES) {
    throw new ExtractionTooHeavyError(
      'That picture is larger than I can take in. A photo straight from a phone camera is usually fine — a very high-resolution scan may need exporting smaller.',
    )
  }
  if (reading === 'plan') {
    const read = await readPlanImage(buffer, mediaType)
    if ('text' in read) return { text: read.text, pageCount: null }
    throw new NoTextFoundError(
      read.problem === 'not_a_plan'
        ? "That picture doesn't look like a lesson plan. Take a photo of the plan itself, or a screenshot of it."
        : "I couldn't read the plan in that picture clearly enough to use. More light, a straighter angle and the whole page in frame usually does it.",
    )
  }
  const text = await readImageText(buffer, mediaType)
  if (!text) {
    throw new NoTextFoundError(
      "I couldn't read that one clearly enough to use — if it's a photo, more light and a straighter angle usually does it.",
    )
  }
  return { text, pageCount: null }
}

export function extractInChild(buffer: Buffer, fileName: string, options: ExtractOptions = {}): Promise<Extracted> {
  // A photograph doesn't go to a parser at all — it goes to the model that
  // can see it (imageText.ts). No child process for that: the ceiling here
  // protects against a parser eating the container, and a network call
  // can't. It also means the teacher stops waiting on OCR.
  // By name or by bytes: a photo posted under a name that doesn't say so is
  // still a photo, and a parser would only fail on it.
  if (isPicture(fileName, buffer)) return readPhoto(buffer, fileName, options.reading ?? 'material')

  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      ['--import', 'tsx', `--max-old-space-size=${childHeapMb()}`, CHILD],
      { stdio: ['pipe', 'pipe', 'pipe'] },
    )

    let out = ''
    let err = ''
    let settled = false

    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      child.kill('SIGKILL')
      reject(new ExtractionTimeoutError('That took too long to read.'))
    }, TIMEOUT_MS)

    const finish = (fn: () => void) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      fn()
    }

    child.stdout.on('data', (d: Buffer) => {
      out += d.toString()
    })
    child.stderr.on('data', (d: Buffer) => {
      err += d.toString()
    })

    child.on('error', (error) => {
      finish(() => reject(error))
    })

    child.on('close', (code, signal) => {
      finish(() => {
        // No JSON back means it did not get to answer: out of memory, or
        // killed. Either way the document was too heavy to read here, which is
        // a thing we can say rather than a thing that takes the server down.
        if (!out.trim()) {
          console.error('[extract] child died', { code, signal, stderr: err.slice(0, 500), fileName })
          reject(new ExtractionTooHeavyError('That file was too heavy to read.'))
          return
        }
        let parsed: { text?: string; pageCount?: number | null; error?: string; kind?: string }
        try {
          parsed = JSON.parse(out)
        } catch {
          reject(new ExtractionTooHeavyError('That file could not be read.'))
          return
        }
        if (parsed.error) {
          if (parsed.kind === 'unsupported') reject(new UnsupportedFileError(parsed.error))
          else if (parsed.kind === 'no_text') reject(new NoTextFoundError(parsed.error))
          else reject(new Error(parsed.error))
          return
        }
        resolve({ text: parsed.text ?? '', pageCount: parsed.pageCount ?? null })
      })
    })

    child.stdin.on('error', () => {
      // A child that died before the document finished arriving is handled by
      // `close` above; swallowing EPIPE here keeps that the one path.
    })
    child.stdin.end(JSON.stringify({ fileName, base64: buffer.toString('base64') }))
  })
}
