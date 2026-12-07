import { useState } from 'react'
import type { Walkthrough, WalkthroughLetter } from '../lib/api'

// A walkthrough letter as the teacher reads it: like an email from their
// supervisor. Summary, strengths, one or two next steps, a warm ending.

export function walkthroughWhen(w: Pick<Walkthrough, 'visitedAt'>): string {
  return new Date(w.visitedAt).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
}

export function walkthroughSubject(w: Pick<Walkthrough, 'lessonTitle' | 'gradeLevel' | 'visitedAt'>): string {
  const lesson = [w.lessonTitle, w.gradeLevel ? `Grade ${w.gradeLevel}` : null].filter(Boolean).join(', ')
  const visited = new Date(w.visitedAt)
  const today = visited.toDateString() === new Date().toDateString()
  const when = today ? 'today’s visit' : `the visit on ${visited.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`
  return `Notes from ${when}${lesson ? `: ${lesson}` : ''}`
}

export function WalkthroughLetterView({ walkthrough, letter }: { walkthrough: Walkthrough; letter: WalkthroughLetter }) {
  return (
    <article className="overflow-hidden rounded-2xl border border-hairline bg-white">
      <LetterHeader walkthrough={walkthrough} letter={letter} />
      <div className="flex flex-col gap-5 px-6 py-6 text-[15px] leading-relaxed text-ink sm:px-8">
        <p>Dear {walkthrough.greetingName},</p>
        <p>{letter.summary}</p>
        {letter.format === 'narrative' && [...letter.strengths, ...letter.improvements].map((s, i) => <p key={i}>{s}</p>)}
        {letter.format !== 'narrative' && letter.strengths.length > 0 && (
          <div>
            <p className="font-semibold text-forest">{letterHeadings(letter).strengths}</p>
            <ul className="mt-2 flex list-disc flex-col gap-1.5 pl-5">
              {letter.strengths.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ul>
          </div>
        )}
        {letter.format !== 'narrative' && letter.improvements.length > 0 && (
          <div>
            <p className="font-semibold text-forest">{letterHeadings(letter).improvements}</p>
            <ul className="mt-2 flex list-disc flex-col gap-1.5 pl-5">
              {letter.improvements.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ul>
          </div>
        )}
        {letter.closing && <p>{letter.closing}</p>}
        <p>
          Best,
          <br />
          {walkthrough.supervisorName}
        </p>
      </div>
    </article>
  )
}

/// The letter's headings, the same words on the page and in a copy.
const improvementsTitle = (n: number) => (n === 1 ? 'One thing to try' : 'Two things to try')

/// The two list headings: "Glow" and "Grow" in that format, otherwise "What
/// stood out" and "One thing to try".
export function letterHeadings(l: Pick<WalkthroughLetter, 'improvements' | 'format'>): { strengths: string; improvements: string } {
  return l.format === 'glow'
    ? { strengths: 'Glow', improvements: 'Grow' }
    : { strengths: 'What stood out', improvements: improvementsTitle(l.improvements.filter((s) => s.trim()).length) }
}

/// The whole letter, "Dear ..." to the signature, as plain text and as simple
/// HTML (so Word, Google Docs and email keep the headings and bullets).
export function letterForCopy(w: Pick<Walkthrough, 'greetingName' | 'supervisorName'>, l: Pick<WalkthroughLetter, 'summary' | 'strengths' | 'improvements' | 'closing' | 'format'>) {
  const strengths = l.strengths.filter((s) => s.trim())
  const improvements = l.improvements.filter((s) => s.trim())
  // Narrative: no headings, no bullets, every part a paragraph.
  const narrative = l.format === 'narrative'
  const heads = letterHeadings({ improvements, format: l.format })
  const text = [
    `Dear ${w.greetingName},`,
    l.summary,
    ...(narrative
      ? [...strengths, ...improvements]
      : [
          strengths.length ? `${heads.strengths}\n${strengths.map((s) => `• ${s}`).join('\n')}` : '',
          improvements.length ? `${heads.improvements}\n${improvements.map((s) => `• ${s}`).join('\n')}` : '',
        ]),
    l.closing,
    `Best,\n${w.supervisorName}`,
  ]
    .filter((p) => p.trim())
    .join('\n\n')
  const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const list = (title: string, items: string[]) => (items.length ? `<p><b>${esc(title)}</b></p><ul>${items.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>` : '')
  const html = [
    `<p>Dear ${esc(w.greetingName)},</p>`,
    `<p>${esc(l.summary)}</p>`,
    ...(narrative
      ? [...strengths, ...improvements].map((s) => `<p>${esc(s)}</p>`)
      : [list(heads.strengths, strengths), list(heads.improvements, improvements)]),
    l.closing.trim() ? `<p>${esc(l.closing)}</p>` : '',
    `<p>Best,<br>${esc(w.supervisorName)}</p>`,
  ].join('')
  return { text, html }
}

/// Rich copy first (headings and bullets survive in Word), then plain text,
/// then the old select-and-copy for browsers that refuse the clipboard API.
async function copyLetter(copy: { text: string; html: string }) {
  try {
    await navigator.clipboard.write([
      new ClipboardItem({ 'text/plain': new Blob([copy.text], { type: 'text/plain' }), 'text/html': new Blob([copy.html], { type: 'text/html' }) }),
    ])
    return
  } catch {
    /* fall through */
  }
  try {
    await navigator.clipboard.writeText(copy.text)
    return
  } catch {
    /* fall through */
  }
  const box = document.createElement('div')
  box.innerHTML = copy.html
  Object.assign(box.style, { position: 'fixed', left: '-9999px', top: '0' })
  document.body.appendChild(box)
  const range = document.createRange()
  range.selectNodeContents(box)
  const sel = window.getSelection()
  sel?.removeAllRanges()
  sel?.addRange(range)
  const ok = document.execCommand('copy')
  sel?.removeAllRanges()
  box.remove()
  if (!ok) throw new Error('copy refused')
}

export function CopyLetterButton({ walkthrough, letter }: { walkthrough: Walkthrough; letter: Pick<WalkthroughLetter, 'summary' | 'strengths' | 'improvements' | 'closing' | 'format'> }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')
  return (
    <button
      type="button"
      title="Copy the note to paste into Word, Google Docs or an email"
      className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-white px-3 py-1.5 text-xs font-semibold text-forest hover:bg-cream"
      onClick={() =>
        copyLetter(letterForCopy(walkthrough, letter))
          .then(() => setState('copied'))
          .catch(() => setState('failed'))
          .finally(() => window.setTimeout(() => setState('idle'), 2000))
      }
    >
      <svg aria-hidden viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="9" y="9" width="13" height="13" rx="2" />
        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
      </svg>
      {state === 'copied' ? 'Copied' : state === 'failed' ? 'Couldn’t copy' : 'Copy note'}
    </button>
  )
}

export function LetterHeader({ walkthrough, letter }: { walkthrough: Walkthrough; letter?: Pick<WalkthroughLetter, 'summary' | 'strengths' | 'improvements' | 'closing' | 'format'> }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-hairline bg-cream/50 px-6 py-4 text-sm sm:px-8">
      <div>
        <p>
          <span className="text-ink-soft">From</span> <span className="font-semibold text-ink">{walkthrough.supervisorName}</span>
        </p>
        <p>
          <span className="text-ink-soft">To</span> <span className="font-semibold text-ink">{walkthrough.teacherName}</span>
        </p>
        <p>
          <span className="text-ink-soft">Subject</span> <span className="font-semibold text-ink">{walkthroughSubject(walkthrough)}</span>
        </p>
      </div>
      {letter && <CopyLetterButton walkthrough={walkthrough} letter={letter} />}
    </div>
  )
}
