import { useEffect, useRef, useState, type ReactNode } from 'react'
import { professionalDefaults, PROFESSIONAL_DOMAIN, RUBRIC_LEVEL_NAMES, type ObservationComponent, type ObservationProfessional, type ObservationReport, type ObservationSummary, type RubricScaleLevel } from '../lib/api'
import { RubricComponentAbout, RubricLevelBadge } from './RubricLevel'

// A classroom observation as the teacher receives it, and as the supervisor
// edits it before sending (the same view, so the draft can't show something
// the teacher won't get). Each component shows its evidence by source:
// Observed (the supervisor's answer), Observer notes, From the recording.

type Level = number | null

const DANIELSON_SCALE: RubricScaleLevel[] = ([1, 2, 3, 4] as const).map((value) => ({ value, name: RUBRIC_LEVEL_NAMES[value] }))

/// The report's levels, lowest first: the school's own rubric's, or Danielson's four.
export function reportScale(report: Pick<ObservationReport, 'scale'>): RubricScaleLevel[] {
  return report.scale?.length ? report.scale : DANIELSON_SCALE
}

const nameOf = (scale: RubricScaleLevel[], l: number) => scale.find((x) => x.value === l)?.name ?? `Level ${l}`

/// A level on a school's own rubric: its number and name, no Danielson colours or descriptions.
function ScaleBadge({ level, scale }: { level: Level; scale: RubricScaleLevel[] }) {
  return (
    <div className={`mt-3 inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold ${level == null ? 'border border-dashed border-hairline text-ink-soft' : 'bg-forest text-white'}`}>
      {level == null ? 'Not enough evidence' : `Level ${level} · ${nameOf(scale, level)}`}
    </div>
  )
}

function clock(sec: number): string {
  return `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`
}

function SourceLabel({ children }: { children: string }) {
  return <p className="text-xs font-semibold uppercase tracking-wide text-ink-soft">{children}</p>
}

/// Agree with the level as shown, or a mark that it is confirmed. Every rated
/// level needs one before the draft can be sent (2026-12-08).
function ConfirmLevel({ level, confirmed, onConfirm }: { level: Level; confirmed: boolean; onConfirm: () => void }) {
  if (level == null) return null
  return confirmed ? (
    <span className="inline-flex items-center gap-1 rounded-full bg-mint-tint px-2.5 py-1 text-xs font-semibold text-forest">✓ Confirmed</span>
  ) : (
    <button type="button" onClick={onConfirm} className="rounded-full border border-forest px-3 py-1 text-xs font-semibold text-forest hover:bg-mint-tint">
      Agree with Level {level}
    </button>
  )
}

function LevelPicker({
  value,
  suggested,
  onChange,
  scale = DANIELSON_SCALE,
  confirmed,
  onConfirm,
}: {
  value: Level
  suggested: Level
  onChange: (l: Level) => void
  scale?: RubricScaleLevel[]
  confirmed?: boolean
  onConfirm?: () => void
}) {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <label className="flex items-center gap-2 text-sm font-semibold text-forest">
        <span className="whitespace-nowrap">Your level</span>
        <select
          value={value == null ? '' : String(value)}
          onChange={(e) => onChange(e.target.value ? (Number(e.target.value) as Level) : null)}
          className="rounded-lg border border-hairline bg-white px-3 py-1.5 text-sm font-medium text-ink focus:border-forest focus:outline-none"
        >
          {[...scale].reverse().map((l) => (
            <option key={l.value} value={l.value}>
              Level {l.value} · {l.name}
            </option>
          ))}
          <option value="">Not enough evidence</option>
        </select>
      </label>
      <span className="text-xs text-ink-soft">
        Wivoza suggested {suggested == null ? 'not enough evidence' : `Level ${suggested} · ${nameOf(scale, suggested)}`}
        {value !== suggested ? ' · changed by you' : ''}
      </span>
      {onConfirm && <ConfirmLevel level={value} confirmed={!!confirmed} onConfirm={onConfirm} />}
    </div>
  )
}

/// The observer's own wording of a comment: a box that looks like the text
/// and grows with it, saved when they click away (2026-12-05).
export function CommentEditor({
  value,
  label,
  onSave,
  allowEmpty = false,
  placeholder,
}: {
  value: string
  label: string
  onSave: (text: string) => void
  /** Domain 4 notes start empty and can be cleared again. */
  allowEmpty?: boolean
  placeholder?: string
}) {
  const [text, setText] = useState(value)
  const ref = useRef<HTMLTextAreaElement>(null)
  useEffect(() => setText(value), [value])
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight + 2}px`
  }, [text])
  return (
    <div className="mt-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-ink-soft">{label}</p>
      <textarea
        ref={ref}
        aria-label={label}
        value={text}
        rows={3}
        maxLength={1500}
        placeholder={placeholder}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          if ((text.trim() || allowEmpty) && text.trim() !== value.trim()) onSave(text.trim())
          else if (!text.trim()) setText(value)
        }}
        className="mt-1 w-full resize-none rounded-lg border border-hairline bg-white px-3 py-2 text-sm leading-relaxed text-ink focus:border-forest focus:outline-none"
      />
    </div>
  )
}

function ComponentCard({
  c,
  combined,
  onLevel,
  onReason,
  scale,
  confirmed,
  onConfirm,
}: {
  c: ObservationComponent
  /** A school's own rubric's levels; missing = Danielson. */
  scale?: RubricScaleLevel[]
  /** One combined note per component: its sources only behind a toggle on the draft. */
  combined?: boolean
  onLevel?: (level: Level) => void
  onReason?: (text: string) => void
  confirmed?: boolean
  onConfirm?: () => void
}) {
  const sources = (
    <>
      {c.observed && (
        <div className="mt-4 rounded-xl border border-hairline bg-white p-3">
          <SourceLabel>Observed</SourceLabel>
          <p className="mt-1 text-xs text-ink-soft">{c.observed.question}</p>
          <p className="mt-0.5 text-sm font-semibold text-ink">{c.observed.answer}</p>
        </div>
      )}
      {c.notes.length > 0 && (
        <div className="mt-3 rounded-xl border border-hairline bg-white p-3">
          <SourceLabel>Observer notes</SourceLabel>
          <ul className="mt-1 flex flex-col gap-1">
            {c.notes.map((n, i) => (
              <li key={i} className="text-sm text-ink">
                <span className="text-xs text-ink-soft">{clock(n.atSec)} · </span>
                {n.text}
              </li>
            ))}
          </ul>
        </div>
      )}
      {c.recording.length > 0 && (
        <div className="mt-3 flex flex-col gap-2">
          <SourceLabel>From the recording</SourceLabel>
          {c.recording.map((e, i) => (
            <div key={i} className="border-l-2 border-gold/60 pl-3">
              <p className="text-sm text-ink">&ldquo;{e.text}&rdquo;</p>
              <p className="mt-0.5 text-xs text-ink-soft">
                {clock(e.timestampSec)} · {e.kind}
              </p>
            </div>
          ))}
        </div>
      )}
      {c.contentNotes && c.contentNotes.length > 0 && (
        <div className="mt-3 rounded-xl border border-hairline bg-white p-3">
          <SourceLabel>Content Specialist</SourceLabel>
          <ul className="mt-1 flex flex-col gap-1">
            {c.contentNotes.map((n, i) => (
              <li key={i} className="text-sm text-ink">
                <span className="font-semibold">{n.label}: </span>
                {n.text}
              </li>
            ))}
          </ul>
        </div>
      )}
      {c.disagreement && (
        <div className="mt-3 rounded-xl border border-gold/50 bg-gold-tint/40 p-3">
          <SourceLabel>Where the sources differ</SourceLabel>
          <p className="mt-1 text-sm text-ink">{c.disagreement}</p>
        </div>
      )}
      {c.nextStep && (
        <div className="mt-4 rounded-xl bg-gold-tint/50 p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-terracotta-600">Next step</p>
          <p className="mt-1 text-sm text-ink">{c.nextStep}</p>
        </div>
      )}
    </>
  )
  return (
    <div id={`component-${c.code}`} className="scroll-mt-6 break-inside-avoid rounded-2xl border border-hairline bg-cream-card p-5 print:border-0 print:bg-white print:p-0 print:py-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-md bg-gold px-2 py-0.5 text-xs font-bold text-forest">{c.code}</span>
        <p className="font-heading text-base font-bold text-forest">{c.name}</p>
      </div>
      {!scale && <RubricComponentAbout code={c.code} />}
      {onLevel ? (
        <div className="print:hidden">
          <LevelPicker value={c.level} suggested={c.suggestedLevel} onChange={onLevel} scale={scale} confirmed={confirmed} onConfirm={onConfirm} />
        </div>
      ) : null}
      {scale ? <ScaleBadge level={c.level} scale={scale} /> : <RubricLevelBadge level={c.level as 1 | 2 | 3 | 4 | null} code={c.code} />}
      {onReason ? (
        <>
          <div className="print:hidden">
            <CommentEditor value={c.reason} label={combined ? 'Note to the teacher (edit as you like)' : 'Comment (edit as you like)'} onSave={onReason} />
          </div>
          <p className="mt-3 hidden whitespace-pre-line text-sm text-ink print:block">{c.reason}</p>
        </>
      ) : (
        <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-ink">{c.reason}</p>
      )}
      {!combined ? (
        sources
      ) : onReason ? (
        <details className="mt-3 print:hidden">
          <summary className="cursor-pointer text-xs font-semibold text-ink-soft hover:text-forest">What this note was written from (only you see this)</summary>
          {sources}
        </details>
      ) : null}
    </div>
  )
}

export function observationHeading(o: Pick<ObservationSummary, 'teacherName' | 'lessonTitle' | 'subject' | 'gradeLevel' | 'observedAt' | 'durationSec'>): string {
  // Subject and lesson are one field on the start screen; the subject from the
  // teacher's profile is shown only when the lesson doesn't already name it.
  const subject = o.subject && !(o.lessonTitle ?? '').toLowerCase().includes(o.subject.toLowerCase()) ? o.subject : null
  return [
    o.teacherName,
    o.lessonTitle,
    [o.gradeLevel ? `Grade ${o.gradeLevel.replace(/(st|nd|rd|th)$/i, '')}` : null, subject].filter(Boolean).join(' ') || null,
    new Date(o.observedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }),
    o.durationSec ? `${Math.max(1, Math.round(o.durationSec / 60))} min` : null,
  ]
    .filter(Boolean)
    .join(' · ')
}

/// The final scoring, from the levels as set: rated components only, by
/// domain and overall, halves rounding up. Mirrors observationScore in
/// server/src/lib/observationReport.ts.
export function observationScore(report: Pick<ObservationReport, 'components' | 'planning' | 'professional' | 'scale'>) {
  const top = reportScale(report).length
  // Domain 4 counts only where the supervisor rated it.
  const all = [...(report.planning ?? []), ...report.components, ...(report.professional ?? []).filter((c) => c.level != null)].map((c) => ({
    domain: c.domain,
    level: c.level,
  }))
  const round1 = (n: number) => Math.round(n * 10) / 10
  const avg = (xs: number[]) => (xs.length ? round1(xs.reduce((a, b) => a + b, 0) / xs.length) : null)
  const rated = all.flatMap((c) => (c.level == null ? [] : [c.level]))
  const average = avg(rated)
  return {
    domains: [...new Set(all.map((c) => c.domain))]
      .map((domain) => ({ domain, average: avg(all.filter((c) => c.domain === domain && c.level != null).map((c) => c.level!)) }))
      .filter((d): d is { domain: string; average: number } => d.average != null),
    average,
    level: average == null ? null : Math.min(top, Math.max(1, Math.floor(average + 0.5))),
    rated: rated.length,
    of: all.length,
  }
}

function FinalScoring({ report }: { report: Pick<ObservationReport, 'components' | 'planning' | 'professional' | 'scale'> }) {
  const score = observationScore(report)
  if (score.average == null || score.level == null) return null
  return (
    <div className="rounded-xl border border-forest/20 bg-mint-tint/30 p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-ink-soft">Final scoring</p>
      <p className="mt-1 font-heading text-xl font-bold text-forest">
        {score.average.toFixed(1)} · {nameOf(reportScale(report), score.level)}
      </p>
      <p className="text-xs text-ink-soft">
        Average of {score.rated} rated component{score.rated === 1 ? '' : 's'}
        {score.rated < score.of ? ` (${score.of - score.rated} without enough evidence not counted)` : ''}
      </p>
      <ul className="mt-2 flex flex-col gap-0.5 text-sm text-ink">
        {score.domains.map((d) => (
          <li key={d.domain} className="flex justify-between gap-3">
            <span>{d.domain}</span>
            <span className="font-semibold">{d.average.toFixed(1)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function ObservationReportView({
  observation,
  report,
  onLevel,
  onReason,
  onConfirm,
  closing,
  showComments = true,
  printButton = true,
}: {
  observation: Pick<ObservationSummary, 'teacherName' | 'lessonTitle' | 'subject' | 'gradeLevel' | 'observedAt' | 'durationSec'>
  report: ObservationReport
  /** The supervisor's draft: a level picker on every component. */
  onLevel?: (code: string, level: Level) => void
  /** The supervisor's draft: each component's comment can be reworded. */
  onReason?: (code: string, text: string) => void
  /** The supervisor's draft: Agree with a level as it stands. */
  onConfirm?: (code: string) => void
  /** The supervisor's draft: their editor for the closing paragraph. */
  closing?: ReactNode
  showComments?: boolean
  /** The draft puts its own beside Send, at the very end. */
  printButton?: boolean
}) {
  const domains = [...new Set(report.components.map((c) => c.domain))]
  const confirmedSet = new Set(report.confirmed ?? [])
  return (
    <div className="flex flex-col gap-6">
      <section className="rounded-2xl border border-forest/20 bg-mint-tint/30 p-5">
        <h2 className="font-heading text-lg font-bold text-forest">About This Lesson</h2>
        <p className="mt-0.5 text-sm text-ink-soft">{observationHeading(observation)}</p>
        {report.about && <p className="mt-2 text-sm leading-relaxed text-ink">{report.about}</p>}
        {report.planVsLesson && (
          <p className="mt-2 text-sm leading-relaxed text-ink">
            <span className="font-semibold">Plan and lesson: </span>
            {report.planVsLesson}
          </p>
        )}
        {report.recordingMissing && (
          <p className="mt-2 text-xs text-ink-soft">There was no usable recording, so this report rests on what the observer saw{report.planning ? ' and the lesson plan' : ''}.</p>
        )}
      </section>

      {showComments && report.comments && (
        <section className="rounded-2xl border border-hairline bg-white p-5">
          <h2 className="font-heading text-lg font-bold text-forest">Observer&rsquo;s comments</h2>
          <p className="mt-2 whitespace-pre-line text-sm text-ink">{report.comments}</p>
        </section>
      )}

      {report.planning && report.planning.length > 0 && (
        <section className="flex flex-col gap-3">
          <div>
            <h2 className="font-heading text-lg font-bold text-forest">Domain 1: Planning and Preparation</h2>
            <p className="text-xs text-ink-soft">From the lesson plan, as written.</p>
          </div>
          {report.planning.map((c) => (
            <div key={c.code} id={`component-${c.code}`} className="scroll-mt-6 rounded-2xl border border-hairline bg-cream-card p-5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-md bg-gold px-2 py-0.5 text-xs font-bold text-forest">{c.code}</span>
                <p className="font-heading text-base font-bold text-forest">{c.name}</p>
              </div>
              <RubricComponentAbout code={c.code} />
              {onLevel && (
                <div className="mt-3">
                  <label className="flex items-center gap-2 text-sm font-semibold text-forest">
                    <span className="whitespace-nowrap">Your level</span>
                    <select
                      value={c.level == null ? '' : String(c.level)}
                      onChange={(e) => onLevel(c.code, e.target.value ? (Number(e.target.value) as Level) : null)}
                      className="rounded-lg border border-hairline bg-white px-3 py-1.5 text-sm font-medium text-ink focus:border-forest focus:outline-none"
                    >
                      {([4, 3, 2, 1] as const).map((l) => (
                        <option key={l} value={l}>
                          Level {l} · {RUBRIC_LEVEL_NAMES[l]}
                        </option>
                      ))}
                      <option value="">Not enough evidence</option>
                    </select>
                  </label>
                  {onConfirm && (
                    <div className="mt-2">
                      <ConfirmLevel level={c.level} confirmed={confirmedSet.has(c.code)} onConfirm={() => onConfirm(c.code)} />
                    </div>
                  )}
                </div>
              )}
              <RubricLevelBadge level={c.level} source="plan" code={c.code} />
              {c.excerpts.length > 0 && (
                <div className="mt-3 flex flex-col gap-2">
                  <SourceLabel>From the plan</SourceLabel>
                  {c.excerpts.map((e, i) => (
                    <div key={i} className="border-l-2 border-gold/60 pl-3">
                      <p className="text-sm text-ink">&ldquo;{e.text}&rdquo;</p>
                      <p className="mt-0.5 text-xs text-ink-soft">Plan · {e.ref}</p>
                    </div>
                  ))}
                </div>
              )}
              {onReason ? (
                <CommentEditor value={c.explanation} label="Comment (edit as you like)" onSave={(text) => onReason(c.code, text)} />
              ) : (
                c.explanation && <p className="mt-3 text-sm text-ink">{c.explanation}</p>
              )}
            </div>
          ))}
        </section>
      )}

      {domains.map((domain) => (
        <section key={domain} className="flex flex-col gap-3">
          <h2 className="font-heading text-lg font-bold text-forest">{domain}</h2>
          {report.components
            .filter((c) => c.domain === domain)
            .map((c) => (
              <ComponentCard key={c.code} c={c} combined={report.combined} scale={report.scale?.length ? report.scale : undefined} onLevel={onLevel ? (l) => onLevel(c.code, l) : undefined} onReason={onReason ? (t) => onReason(c.code, t) : undefined} confirmed={confirmedSet.has(c.code)} onConfirm={onConfirm ? () => onConfirm(c.code) : undefined} />
            ))}
        </section>
      ))}

      <ProfessionalSection items={report.professional ?? (report.scale ? [] : undefined)} scale={report.scale?.length ? report.scale : undefined} draft={!!onLevel} onLevel={onLevel} onReason={onReason} />

      {(closing || report.overall || observationScore(report).average != null) && (
        <section className="flex break-inside-avoid flex-col gap-3 rounded-2xl border border-hairline bg-white p-5 print:border-0 print:p-0">
          <h2 className="font-heading text-lg font-bold text-forest">Summary of the evaluation</h2>
          {closing && <div className="print:hidden">{closing}</div>}
          {report.overall && <p className={`whitespace-pre-line text-sm leading-relaxed text-ink ${closing ? 'hidden print:block' : ''}`}>{report.overall}</p>}
          <FinalScoring report={report} />
        </section>
      )}

      {printButton && <PrintButton />}
    </div>
  )
}

/// Domain 4 (2026-12-06): the supervisor's own judgement of the teacher's
/// work outside the lesson. Wivoza never fills it in. On the draft all items
/// are there to fill; whatever is left blank stays out of the printout, the
/// sent report and the scoring. On a school's own rubric, the same for every
/// item the rubric marks as outside the lesson, under its own headings.
function ProfessionalSection({
  items,
  scale,
  draft,
  onLevel,
  onReason,
}: {
  items: ObservationProfessional[] | undefined
  scale?: RubricScaleLevel[]
  draft: boolean
  onLevel?: (code: string, level: Level) => void
  onReason?: (code: string, text: string) => void
}) {
  const all = items ?? (draft ? professionalDefaults() : [])
  const filled = (c: ObservationProfessional) => c.level != null || c.reason.trim() !== ''
  const shown = draft ? all : all.filter(filled)
  if (shown.length === 0) return null
  const levels = scale ?? DANIELSON_SCALE
  const domains = [...new Set(shown.map((c) => c.domain))]
  return (
    <>
      {domains.map((domain, di) => {
        const group = shown.filter((c) => c.domain === domain)
        return (
          <section key={domain} className={`flex flex-col gap-3 ${group.some(filled) ? '' : 'print:hidden'}`}>
            <div>
              <h2 className="font-heading text-lg font-bold text-forest">{domain || PROFESSIONAL_DOMAIN}</h2>
              {di === 0 && (
                <p className="text-xs text-ink-soft">
                  {draft
                    ? `Yours to fill in from what you know of their work beyond this lesson. Wivoza doesn’t rate ${scale ? 'items a lesson can’t show' : 'these'}; any you leave blank stay out of the report and the final scoring.`
                    : 'From the observer’s own knowledge of your work beyond this lesson.'}
                </p>
              )}
            </div>
            {group.map((c) => (
              <div key={c.code} id={`component-${c.code}`} className={`scroll-mt-6 rounded-2xl border border-hairline bg-cream-card p-5 ${filled(c) ? '' : 'print:hidden'}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-gold px-2 py-0.5 text-xs font-bold text-forest">{c.code}</span>
                  <p className="font-heading text-base font-bold text-forest">{c.name}</p>
                </div>
                {onLevel && (
                  <div className="mt-3 print:hidden">
                    <label className="flex items-center gap-2 text-sm font-semibold text-forest">
                      <span className="whitespace-nowrap">Your level</span>
                      <select
                        value={c.level == null ? '' : String(c.level)}
                        onChange={(e) => onLevel(c.code, e.target.value ? Number(e.target.value) : null)}
                        className="rounded-lg border border-hairline bg-white px-3 py-1.5 text-sm font-medium text-ink focus:border-forest focus:outline-none"
                      >
                        <option value="">Not rated</option>
                        {[...levels].reverse().map((l) => (
                          <option key={l.value} value={l.value}>
                            Level {l.value} · {l.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                )}
                {c.level != null && (
                  <div className={onLevel ? 'hidden print:block' : ''}>
                    {scale ? <ScaleBadge level={c.level} scale={scale} /> : <RubricLevelBadge level={c.level as 1 | 2 | 3 | 4} />}
                  </div>
                )}
                {onReason ? (
                  <>
                    <div className="print:hidden">
                      <CommentEditor value={c.reason} label="Your note" allowEmpty placeholder="Optional. Write what you have seen of this." onSave={(text) => onReason(c.code, text)} />
                    </div>
                    {c.reason && <p className="mt-3 hidden text-sm text-ink print:block">{c.reason}</p>}
                  </>
                ) : (
                  c.reason && <p className="mt-3 text-sm text-ink">{c.reason}</p>
                )}
              </div>
            ))}
          </section>
        )
      })}
    </>
  )
}

/// The browser's print dialog, where Save as PDF lives. Editing controls are
/// hidden on paper; the notes print as text.
export function PrintButton() {
  return (
    <div className="print:hidden">
      <button type="button" onClick={() => window.print()} className="rounded-xl border border-hairline bg-white px-4 py-2.5 text-sm font-semibold text-forest hover:bg-cream">
        Print or save as PDF
      </button>
    </div>
  )
}
