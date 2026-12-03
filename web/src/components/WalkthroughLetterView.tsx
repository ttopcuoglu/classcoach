import type { Walkthrough, WalkthroughLetter } from '../lib/api'

// A walkthrough letter as the teacher reads it: like an email from their
// supervisor. Summary, strengths, one or two next steps, a warm ending.

export function walkthroughWhen(w: Pick<Walkthrough, 'visitedAt'>): string {
  return new Date(w.visitedAt).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
}

export function walkthroughSubject(w: Pick<Walkthrough, 'lessonTitle' | 'gradeLevel' | 'visitedAt'>): string {
  const lesson = [w.lessonTitle, w.gradeLevel ? `Grade ${w.gradeLevel}` : null].filter(Boolean).join(', ')
  return `Walkthrough${lesson ? `: ${lesson}` : ''} (${new Date(w.visitedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })})`
}

export function WalkthroughLetterView({ walkthrough, letter }: { walkthrough: Walkthrough; letter: WalkthroughLetter }) {
  return (
    <article className="overflow-hidden rounded-2xl border border-hairline bg-white">
      <LetterHeader walkthrough={walkthrough} />
      <div className="flex flex-col gap-5 px-6 py-6 text-[15px] leading-relaxed text-ink sm:px-8">
        <p>Dear {walkthrough.greetingName},</p>
        <p>{letter.summary}</p>
        {letter.strengths.length > 0 && (
          <div>
            <p className="font-semibold text-forest">What stood out</p>
            <ul className="mt-2 flex list-disc flex-col gap-1.5 pl-5">
              {letter.strengths.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ul>
          </div>
        )}
        {letter.improvements.length > 0 && (
          <div>
            <p className="font-semibold text-forest">{letter.improvements.length === 1 ? 'One thing to try' : 'Two things to try'}</p>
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

export function LetterHeader({ walkthrough }: { walkthrough: Walkthrough }) {
  return (
    <div className="border-b border-hairline bg-cream/50 px-6 py-4 text-sm sm:px-8">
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
  )
}
