import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { TeacherBox, type TeacherPick } from '../../components/SchoolTeacherBox'
import { LetterHeader, WalkthroughLetterView, letterHeadings, walkthroughWhen } from '../../components/WalkthroughLetterView'
import {
  createWalkthrough,
  deleteWalkthrough,
  getWalkthrough,
  getObservationWalkthrough,
  getWalkthroughs,
  regenerateWalkthrough,
  restyleWalkthrough,
  reviseWalkthrough,
  saveWalkthroughLetter,
  sendWalkthrough,
  updateWalkthrough,
  writeObservationWalkthrough,
  type Walkthrough,
  type WalkthroughLetter,
  type WalkthroughLetterEdit,
  type WalkthroughFormat,
  type WalkthroughTone,
  type WalkthroughStatus,
  type WalkthroughSummary,
} from '../../lib/api'
import { PageHeader } from '../evaluations/common'

// Walkthroughs (School Workspace > Observe > Walkthroughs, 2026-12-03): a
// supervisor or principal writes down what they saw on a short visit, and
// Wivoza drafts a letter to the teacher: a positive summary, mostly
// strengths, one or two things to try, a warm ending. They edit every part
// and send it; the teacher reads it under "From my supervisor".

export default function WalkthroughPages() {
  const { id } = useParams()
  if (id === 'new') return <NewWalkthrough />
  return id ? <WalkthroughFlow id={id} /> : <WalkthroughList />
}

const btnPrimary = 'rounded-xl bg-forest px-5 py-2.5 text-sm font-semibold text-cream hover:bg-forest/90 disabled:bg-hairline disabled:text-ink-soft'
const btnSecondary = 'rounded-xl border border-hairline bg-white px-4 py-2.5 text-sm font-semibold text-forest hover:border-forest disabled:opacity-50'
const input = 'w-full rounded-xl border border-hairline bg-white px-4 py-2.5 text-sm text-ink focus:border-forest focus:outline-none'
const GRADES = ['6', '7', '8', '9', '10', '11', '12']
const NOTES_MIN = 20
const NOTES_PLACEHOLDER =
  'What you saw and heard: how the lesson opened, what students were doing, routines, questions, the room. Short phrases are fine.'

const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function Shell({ children, back }: { children: ReactNode; back?: boolean }) {
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6 px-4 py-8 sm:px-8">
      {back && (
        <Link to="/admin/walkthroughs" className="text-sm text-ink-soft hover:text-forest">
          ← All walkthroughs
        </Link>
      )}
      {children}
    </div>
  )
}

const STATUS: Record<WalkthroughStatus, { label: string; tone: string }> = {
  generating: { label: 'Writing', tone: 'bg-gold-tint text-terracotta-600' },
  draft: { label: 'Draft', tone: 'bg-mint-tint/70 text-forest' },
  failed: { label: 'Needs a retry', tone: 'bg-terracotta/15 text-terracotta-600' },
  sent: { label: 'Sent', tone: 'bg-forest text-cream' },
}

// ---- the list ----

function WalkthroughList() {
  const [rows, setRows] = useState<WalkthroughSummary[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    getWalkthroughs()
      .then(setRows)
      .catch((e: Error) => setError(e.message))
  }, [])
  return (
    <Shell>
      <PageHeader
        crumb="Walkthrough Notes"
        title="Walkthrough Notes"
        blurb="A short note to the teacher after a visit, ideally the same day, so they don’t wait for the meeting. Write down what you saw; Wivoza drafts the note, and you edit it and send it."
        aside={
          <Link to="/admin/walkthroughs/new" className={btnPrimary}>
            New Walkthrough Note
          </Link>
        }
      />
      {error && <p className="text-sm text-terracotta-600">{error}</p>}
      {!rows && !error && <p className="text-sm text-ink-soft">Loading...</p>}
      {rows && rows.length === 0 && <div className="rounded-2xl border border-dashed border-hairline p-6 text-sm text-ink-soft">No walkthrough notes yet.</div>}
      {rows && rows.length > 0 && (
        <section className="overflow-hidden rounded-2xl border border-hairline bg-white">
          {rows.map((r) => (
            <div key={r.id} className="flex items-center gap-2 border-b border-hairline/70 pr-3 last:border-0 hover:bg-cream/40">
              <Link to={`/admin/walkthroughs/${r.id}`} className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-3 px-5 py-4">
                <div className="min-w-0">
                  <p className="font-semibold text-ink">{r.teacherName}</p>
                  <p className="text-sm text-ink-soft">
                    {[r.lessonTitle, r.gradeLevel ? `Grade ${r.gradeLevel}` : null, new Date(r.visitedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
                <span className={`rounded-full px-3 py-1 text-xs font-semibold ${STATUS[r.status].tone}`}>{STATUS[r.status].label}</span>
              </Link>
              <button
                type="button"
                aria-label={`Delete the walkthrough note for ${r.teacherName}`}
                className="shrink-0 rounded-lg px-3 py-2 text-sm font-semibold text-terracotta-600 hover:bg-terracotta/10"
                onClick={async () => {
                  const ask = r.sentAt
                    ? `Delete the walkthrough note sent to ${r.teacherName}? It will also disappear from their page. This can’t be undone.`
                    : `Delete the walkthrough note for ${r.teacherName}? This can’t be undone.`
                  if (!window.confirm(ask)) return
                  try {
                    await deleteWalkthrough(r.id)
                    setRows((list) => (list ? list.filter((x) => x.id !== r.id) : list))
                  } catch (e) {
                    setError((e as Error).message)
                  }
                }}
              >
                Delete
              </button>
            </div>
          ))}
        </section>
      )}
    </Shell>
  )
}

// ---- a new walkthrough ----

function NewWalkthrough() {
  const navigate = useNavigate()
  const [teacher, setTeacher] = useState<TeacherPick>({ id: null, name: '' })
  const [lesson, setLesson] = useState('')
  const [grade, setGrade] = useState('')
  const [date, setDate] = useState(today())
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const optional = <span className="font-normal text-ink-soft"> (optional)</span>
  const ready = !!teacher.name.trim() && notes.trim().length >= NOTES_MIN

  return (
    <Shell back>
      <PageHeader crumb="Walkthrough Notes" title="New Walkthrough Note" blurb="Who you visited and what you saw. Wivoza turns what you jotted down into a note you can edit before sending." />
      <section className="flex flex-col gap-5 rounded-2xl border border-hairline bg-white p-6">
        <label className="flex flex-col gap-1.5 text-sm font-semibold text-forest">
          Teacher
          <TeacherBox
            value={teacher}
            onChange={(t) => {
              setTeacher(t)
              if (t.id) {
                if (!lesson.trim() && t.subject) setLesson(t.subject)
                const g = (t.gradeLevel ?? '').replace(/(st|nd|rd|th)$/i, '')
                if (!grade && GRADES.includes(g)) setGrade(g)
              }
            }}
          />
        </label>
        <div className="grid gap-4 sm:grid-cols-[1fr_10rem_11rem]">
          <label className="flex flex-col gap-1.5 text-sm font-semibold text-forest">
            <span>Subject/Lesson{optional}</span>
            <input value={lesson} onChange={(e) => setLesson(e.target.value)} placeholder="For example: Math, ratios" className={input} />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-semibold text-forest">
            <span>Grade{optional}</span>
            <select value={grade} onChange={(e) => setGrade(e.target.value)} className={input}>
              <option value="">Choose</option>
              {GRADES.map((g) => (
                <option key={g} value={g}>
                  Grade {g}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-semibold text-forest">
            <span>Date</span>
            <input type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value || today())} className={input} />
          </label>
        </div>
        <label className="flex flex-col gap-1.5 text-sm font-semibold text-forest">
          What you saw
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={8} maxLength={6000} placeholder={NOTES_PLACEHOLDER} className={input} />
          <span className="text-xs font-normal text-ink-soft">Only you see these. The teacher receives the note.</span>
        </label>
        {error && <p className="text-sm text-terracotta-600">{error}</p>}
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={busy || !ready}
            className={btnPrimary}
            onClick={async () => {
              setBusy(true)
              setError(null)
              try {
                const w = await createWalkthrough({
                  teacherId: teacher.id,
                  teacherName: teacher.name.trim(),
                  lessonTitle: lesson.trim() || undefined,
                  gradeLevel: grade || undefined,
                  visitedAt: date,
                  notes,
                })
                navigate(`/admin/walkthroughs/${w.id}`)
              } catch (e) {
                setError((e as Error).message)
                setBusy(false)
              }
            }}
          >
            {busy ? 'Starting...' : 'Write the note'}
          </button>
          {!teacher.name.trim() ? (
            <span className="text-sm text-ink-soft">Add the teacher first.</span>
          ) : (
            notes.trim().length < NOTES_MIN && <span className="text-sm text-ink-soft">Write a few words about what you saw.</span>
          )}
        </div>
      </section>
    </Shell>
  )
}

// ---- one walkthrough, whatever step it is at ----

function WalkthroughFlow({ id }: { id: string }) {
  const navigate = useNavigate()
  const [w, setW] = useState<Walkthrough | null>(null)
  const [error, setError] = useState<string | null>(null)
  const reload = useCallback(() => getWalkthrough(id).then(setW).catch((e: Error) => setError(e.message)), [id])
  useEffect(() => {
    void reload()
  }, [reload])
  const writing = w?.status === 'generating'
  useEffect(() => {
    if (!writing) return
    const t = window.setInterval(() => void reload(), 2500)
    return () => window.clearInterval(t)
  }, [writing, reload])

  if (error && !w) {
    return (
      <Shell back>
        <p className="text-sm text-terracotta-600">{error}</p>
      </Shell>
    )
  }
  if (!w) {
    return (
      <Shell back>
        <p className="text-sm text-ink-soft">Loading...</p>
      </Shell>
    )
  }
  const header = <PageHeader crumb="Walkthrough Notes" title={w.teacherName} blurb={[w.lessonTitle, w.gradeLevel ? `Grade ${w.gradeLevel}` : null, walkthroughWhen(w)].filter(Boolean).join(' · ')} />

  if (writing) {
    return (
      <Shell back>
        {header}
        <section className="rounded-2xl border border-hairline bg-white p-6">
          <p className="font-heading text-lg font-bold text-forest">Writing the note...</p>
          <p className="mt-1 text-sm text-ink-soft">This usually takes a few seconds.</p>
        </section>
      </Shell>
    )
  }
  if (w.status === 'failed') {
    return (
      <Shell back>
        {header}
        <section className="rounded-2xl border border-terracotta/30 bg-white p-6">
          <p className="font-heading text-lg font-bold text-forest">The note couldn&rsquo;t be written</p>
          <p className="mt-1 text-sm text-ink-soft">{w.failureReason ?? 'Something went wrong.'} Your notes are saved.</p>
          <button type="button" className={`${btnPrimary} mt-4`} onClick={() => regenerateWalkthrough(w.id).then(setW).catch((e: Error) => setError(e.message))}>
            Try again
          </button>
        </section>
      </Shell>
    )
  }
  if (w.status === 'sent' || !w.letter) {
    return (
      <Shell back>
        {header}
        {w.sentAt && (
          <p className="rounded-xl bg-mint-tint/40 px-4 py-3 text-sm text-forest">
            Sent to {w.teacherName} on {new Date(w.sentAt).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })}.
          </p>
        )}
        {w.letter && <WalkthroughLetterView walkthrough={w} letter={w.letter} />}
        {w.notes && <NotesBox walkthrough={w} />}
      </Shell>
    )
  }
  return (
    <Shell back>
      {header}
      <DraftEditor walkthrough={w} onChanged={setW} onDeleted={() => navigate('/admin/walkthroughs')} />
    </Shell>
  )
}

/// The supervisor's own notes: read-only once sent, editable (then rewrite)
/// on a draft.
function NotesBox({ walkthrough, onRewrite }: { walkthrough: Walkthrough; onRewrite?: (notes: string) => Promise<void> }) {
  const fromObservation = !!walkthrough.observationId
  const [editing, setEditing] = useState(false)
  const [notes, setNotes] = useState(walkthrough.notes ?? '')
  const [busy, setBusy] = useState(false)
  return (
    <details className="rounded-2xl border border-hairline bg-white p-5" open={editing || undefined}>
      <summary className="cursor-pointer text-sm font-semibold text-forest">
        {fromObservation ? 'What the note was written from: your observation (only you see this)' : 'What you saw on the visit (only you see this)'}
      </summary>
      {editing ? (
        <div className="mt-3 flex flex-col gap-3">
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={7} maxLength={6000} className={input} />
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled={busy || notes.trim().length < NOTES_MIN}
              className={btnPrimary}
              onClick={async () => {
                setBusy(true)
                await onRewrite?.(notes)
                setBusy(false)
                setEditing(false)
              }}
            >
              Save and write the note again
            </button>
            <button type="button" className={btnSecondary} onClick={() => (setNotes(walkthrough.notes ?? ''), setEditing(false))}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <>
          <p className="mt-3 whitespace-pre-wrap text-sm text-ink">{walkthrough.notes}</p>
          {onRewrite && (
            <button type="button" className={`${btnSecondary} mt-3`} onClick={() => setEditing(true)}>
              Edit notes
            </button>
          )}
        </>
      )}
    </details>
  )
}

function DraftEditor({
  walkthrough,
  onChanged,
  onDeleted,
  rewrite,
}: {
  walkthrough: Walkthrough
  onChanged: (w: Walkthrough) => void
  onDeleted: () => void
  /// From an observation: write it again from the observation as it is now.
  rewrite?: () => Promise<Walkthrough>
}) {
  const [letter, setLetter] = useState<WalkthroughLetter>(walkthrough.letter!)
  const [teacher, setTeacher] = useState<TeacherPick>({ id: walkthrough.teacherId, name: walkthrough.teacherName })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const letterRef = useRef(letter)
  letterRef.current = letter
  // A rewrite brings a new letter from the server.
  useEffect(() => setLetter(walkthrough.letter!), [walkthrough.letter])

  const run = async (fn: () => Promise<Walkthrough>) => {
    setBusy(true)
    setError(null)
    try {
      onChanged(await fn())
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const edit = (patch: WalkthroughLetterEdit) => setLetter((l) => ({ ...l, ...patch }))
  const save = (patch: WalkthroughLetterEdit) => void saveWalkthroughLetter(walkthrough.id, patch).catch((e: Error) => setError(e.message))
  /// The letter as it is on screen, with its format and tone, so an undo
  /// puts all of it back.
  const snapshot = (): WalkthroughLetterEdit => {
    const { summary, strengths, improvements, closing, format, tone } = letterRef.current
    return { summary, strengths, improvements, closing, format: format ?? 'list', tone: tone ?? null }
  }
  const narrative = letter.format === 'narrative'
  const saveAll = () => {
    const { summary, strengths, improvements, closing } = letterRef.current
    return saveWalkthroughLetter(walkthrough.id, { summary, strengths, improvements, closing })
  }

  return (
    <div className="flex flex-col gap-6">
      <p className="rounded-xl border border-dashed border-hairline px-4 py-3 text-sm text-ink-soft">
        Draft. Only you can see it until you send it. Change any part of the note; it saves as you go.
      </p>
      {!walkthrough.teacherId && (
        <section className="flex flex-col gap-3 rounded-2xl border border-gold/50 bg-gold-tint/30 p-5">
          <p className="text-sm text-ink">
            <b>{walkthrough.teacherName}</b> isn&rsquo;t linked to a Wivoza account. Choose them from your school to send the note.
          </p>
          <TeacherBox value={teacher} onChange={setTeacher} />
          <div>
            <button type="button" disabled={busy || !teacher.id} className={btnSecondary} onClick={() => run(() => updateWalkthrough(walkthrough.id, { teacherId: teacher.id }))}>
              Link teacher
            </button>
          </div>
        </section>
      )}

      <StyleBar walkthrough={walkthrough} letter={letter} current={snapshot} onChanged={onChanged} />

      <article className="overflow-hidden rounded-2xl border border-hairline bg-white">
        <LetterHeader walkthrough={walkthrough} letter={letter} />
        <div className="flex flex-col gap-5 px-6 py-6 text-[15px] text-ink sm:px-8">
          <p>Dear {walkthrough.greetingName},</p>
          <Grow value={letter.summary} label="Introduction" onChange={(summary) => edit({ summary })} onBlur={() => save({ summary: letterRef.current.summary })} />
          <ListPart
            title={narrative ? 'Strengths paragraph' : letterHeadings(letter).strengths}
            narrative={narrative}
            items={letter.strengths}
            max={6}
            addLabel={narrative ? 'Add a paragraph about strengths' : 'Add a strength'}
            onChange={(strengths) => edit({ strengths })}
            onSave={(strengths) => save({ strengths })}
          />
          <ListPart
            title={narrative ? 'Next step paragraph' : letterHeadings(letter).improvements}
            narrative={narrative}
            items={letter.improvements}
            max={2}
            addLabel={narrative ? 'Add a next-step paragraph' : 'Add a next step'}
            onChange={(improvements) => edit({ improvements })}
            onSave={(improvements) => save({ improvements })}
          />
          <Grow value={letter.closing} label="Conclusion" onChange={(closing) => edit({ closing })} onBlur={() => save({ closing: letterRef.current.closing })} />
          <p>
            Best,
            <br />
            {walkthrough.supervisorName}
          </p>
        </div>
      </article>

      <AskWivoza walkthrough={walkthrough} current={snapshot} onChanged={onChanged} />

      <NotesBox
        walkthrough={walkthrough}
        onRewrite={rewrite ? undefined : async (notes) => {
          if (!window.confirm('Save what you saw and write the note again? Your edits to the note will be replaced.')) return
          await run(async () => {
            await updateWalkthrough(walkthrough.id, { notes })
            return regenerateWalkthrough(walkthrough.id)
          })
        }}
      />

      {error && <p className="text-sm text-terracotta-600">{error}</p>}
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          disabled={busy || !walkthrough.teacherId || !letter.summary.trim()}
          className={btnPrimary}
          onClick={async () => {
            if (!window.confirm(`Send this note to ${walkthrough.teacherName}? It can't be changed after sending.`)) return
            await saveAll().catch(() => null)
            await run(() => sendWalkthrough(walkthrough.id))
          }}
        >
          Send to {walkthrough.teacherName}
        </button>
        <button
          type="button"
          disabled={busy}
          className={btnSecondary}
          onClick={() => {
            if (window.confirm(`Write the note again from ${rewrite ? 'your observation' : 'what you saw'}? Your edits will be replaced.`)) void run(rewrite ?? (() => regenerateWalkthrough(walkthrough.id)))
          }}
        >
          Write it again
        </button>
        <button
          type="button"
          disabled={busy}
          className="rounded-xl px-4 py-2.5 text-sm font-semibold text-terracotta-600 hover:underline"
          onClick={async () => {
            if (!window.confirm('Delete this draft? This can’t be undone.')) return
            await deleteWalkthrough(walkthrough.id).catch(() => null)
            onDeleted()
          }}
        >
          Delete draft
        </button>
      </div>
    </div>
  )
}

type ToneChoice = Exclude<WalkthroughTone, 'shorter'>
/// Grouped by what the supervisor is trying to do. Length is its own
/// checkbox, so any tone can also be shorter.
const TONE_GROUPS: { label: string; tones: { key: ToneChoice; label: string; hint: string }[] }[] = [
  {
    label: 'For the teacher',
    tones: [
      { key: 'standard', label: 'Standard', hint: 'Wivoza’s usual voice: warm, specific and professional.' },
      { key: 'coaching', label: 'Coaching', hint: 'Reflective questions that lead the teacher to the next step.' },
      { key: 'supportive', label: 'Supportive', hint: 'For a new or struggling teacher: one small step and an offer of help.' },
      { key: 'celebratory', label: 'Celebratory', hint: 'For a strong lesson: recognition, and a way to build on it or share it.' },
    ],
  },
  {
    label: 'For the record',
    tones: [
      { key: 'firmer', label: 'Firmer', hint: 'Direct: the next step as a clear expectation you will look for.' },
      { key: 'formal', label: 'More formal', hint: 'A professional register, for a document in the file.' },
    ],
  },
]
const ALL_TONES = TONE_GROUPS.flatMap((g) => g.tones)
const FORMATS: { key: WalkthroughFormat; label: string; hint: string }[] = [
  { key: 'list', label: 'Bullet points', hint: 'Strengths and next steps as bullet points.' },
  { key: 'glow', label: 'Glow and Grow', hint: 'Bullet points under “Glow” and “Grow”.' },
  { key: 'narrative', label: 'Narrative', hint: 'Paragraphs only, no bullet points.' },
]
/// The letter's tone as the menu shows it; a tone no longer offered (Warmer
/// and Friendlier, removed 2026-12-06) reads as Standard.
const toneOf = (l: WalkthroughLetter): ToneChoice => ALL_TONES.find((t) => t.key === l.tone)?.key ?? 'standard'

/// Tone and format: pick a tone, a format and whether to make it shorter,
/// then one rewrite applies them all. Every fact stays; only how it is said
/// changes. One step of undo, like Ask Wivoza.
function StyleBar({
  walkthrough,
  letter,
  current,
  onChanged,
}: {
  walkthrough: Walkthrough
  letter: WalkthroughLetter
  current: () => WalkthroughLetterEdit
  onChanged: (w: Walkthrough) => void
}) {
  const nowTone = toneOf(letter)
  const nowFormat = letter.format ?? 'list'
  const [tone, setTone] = useState<ToneChoice>(nowTone)
  const [format, setFormat] = useState<WalkthroughFormat>(nowFormat)
  const [shorter, setShorter] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [before, setBefore] = useState<WalkthroughLetterEdit | null>(null)
  // A new letter (a rewrite, an undo, Write it again) resets the choices to it.
  useEffect(() => {
    setTone(nowTone)
    setFormat(nowFormat)
    setShorter(false)
  }, [nowTone, nowFormat, letter.generatedAt])

  const changed = tone !== nowTone || format !== nowFormat || shorter
  const hint = ALL_TONES.find((t) => t.key === tone)?.hint
  const apply = async () => {
    if (busy || !changed) return
    setBusy(true)
    setError(null)
    const was = current()
    try {
      onChanged(
        await restyleWalkthrough(
          walkthrough.id,
          { ...(tone !== nowTone ? { tone } : {}), ...(format !== nowFormat ? { format } : {}), ...(shorter ? { shorter: true } : {}) },
          was,
        ),
      )
      setBefore(was)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const label = 'text-xs font-semibold uppercase tracking-wide text-ink-soft'
  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-hairline bg-white p-5" aria-busy={busy}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <div>
          <p className="font-semibold text-forest">Tone and format</p>
          <p className="text-sm text-ink-soft">Choose how the note should sound and look, then rewrite it. Everything it says is kept, including your edits.</p>
        </div>
        <p className="text-xs text-ink-soft">
          Now: <span className="font-semibold text-ink">{ALL_TONES.find((t) => t.key === nowTone)?.label}</span> ·{' '}
          <span className="font-semibold text-ink">{FORMATS.find((f) => f.key === nowFormat)?.label}</span>
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_auto]">
        <label className="flex min-w-0 flex-col gap-1.5">
          <span className={label}>Tone</span>
          <select value={tone} disabled={busy} onChange={(e) => setTone(e.target.value as ToneChoice)} className={input}>
            {TONE_GROUPS.map((g) => (
              <optgroup key={g.label} label={g.label}>
                {g.tones.map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.label}
                    {t.key === nowTone ? ' (now)' : ''}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          {hint && <span className="text-xs text-ink-soft">{hint}</span>}
        </label>

        <div className="flex flex-col gap-1.5">
          <span className={label} id="format-label">
            Format
          </span>
          <div role="radiogroup" aria-labelledby="format-label" className="inline-flex w-fit overflow-hidden rounded-xl border border-hairline">
            {FORMATS.map((f, i) => (
              <button
                key={f.key}
                type="button"
                role="radio"
                aria-checked={format === f.key}
                title={f.hint}
                disabled={busy}
                onClick={() => setFormat(f.key)}
                className={`px-3.5 py-2.5 text-sm font-semibold ${i > 0 ? 'border-l border-hairline' : ''} ${format === f.key ? 'bg-forest text-cream' : 'bg-white text-forest hover:bg-cream'}`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <span className="text-xs text-ink-soft">{FORMATS.find((f) => f.key === format)?.hint}</span>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-4">
        <label className="inline-flex items-center gap-2 text-sm text-ink">
          <input type="checkbox" checked={shorter} disabled={busy} onChange={(e) => setShorter(e.target.checked)} className="h-4 w-4 accent-forest" />
          Also make it shorter
        </label>
        <div className="flex flex-wrap items-center gap-2">
          {before && !busy && (
            <button
              type="button"
              className={btnSecondary}
              onClick={async () => {
                try {
                  onChanged(await saveWalkthroughLetter(walkthrough.id, before))
                  setBefore(null)
                } catch (e) {
                  setError((e as Error).message)
                }
              }}
            >
              Undo the rewrite
            </button>
          )}
          <button type="button" disabled={busy || !changed} className={btnPrimary} onClick={() => void apply()}>
            {busy ? 'Rewriting...' : 'Rewrite the note'}
          </button>
        </div>
      </div>
      {error && <p className="text-sm text-terracotta-600">{error}</p>}
    </section>
  )
}

/// "Ask Wivoza": the principal says what to change in their own words, and
/// the letter comes back changed only as asked. One step of undo.
function AskWivoza({ walkthrough, current, onChanged }: { walkthrough: Walkthrough; current: () => WalkthroughLetterEdit; onChanged: (w: Walkthrough) => void }) {
  const [ask, setAsk] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [before, setBefore] = useState<WalkthroughLetterEdit | null>(null)
  const submit = async () => {
    if (!ask.trim() || busy) return
    setBusy(true)
    setError(null)
    const was = current()
    try {
      onChanged(await reviseWalkthrough(walkthrough.id, ask.trim(), was))
      setBefore(was)
      setAsk('')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-hairline bg-white p-5">
      <div>
        <p className="font-semibold text-forest">Ask Wivoza to change it</p>
        <p className="text-sm text-ink-soft">Say what you&rsquo;d like in your own words. Wivoza changes only that and keeps the rest.</p>
      </div>
      <textarea
        value={ask}
        onChange={(e) => setAsk(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void submit()
        }}
        rows={3}
        maxLength={1000}
        disabled={busy}
        placeholder="For example: make it shorter, mention the exit ticket, or sound a little more formal."
        className={input}
      />
      {error && <p className="text-sm text-terracotta-600">{error}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={busy || !ask.trim()} className={btnPrimary} onClick={() => void submit()}>
          {busy ? 'Changing the note...' : 'Make the change'}
        </button>
        {before && !busy && (
          <button
            type="button"
            className={btnSecondary}
            onClick={async () => {
              try {
                onChanged(await saveWalkthroughLetter(walkthrough.id, before))
                setBefore(null)
              } catch (e) {
                setError((e as Error).message)
              }
            }}
          >
            Undo the change
          </button>
        )}
      </div>
    </section>
  )
}

/// A textarea that looks like the letter's own paragraph and grows with it.
function Grow({ value, label, onChange, onBlur }: { value: string; label: string; onChange: (v: string) => void; onBlur: () => void }) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight + 2}px`
  }, [value])
  return (
    <textarea
      ref={ref}
      aria-label={label}
      value={value}
      rows={2}
      maxLength={1500}
      onChange={(e) => onChange(e.target.value)}
      onBlur={onBlur}
      className="w-full resize-none rounded-lg border border-transparent bg-cream/30 px-3 py-2 leading-relaxed text-ink hover:border-hairline focus:border-forest focus:bg-white focus:outline-none"
    />
  )
}

function ListPart({
  title,
  narrative,
  items,
  max,
  addLabel,
  onChange,
  onSave,
}: {
  title: string
  /// Paragraphs: no heading and no bullets, as the teacher will see it.
  narrative?: boolean
  items: string[]
  max: number
  addLabel: string
  onChange: (items: string[]) => void
  onSave: (items: string[]) => void
}) {
  const latest = useRef(items)
  latest.current = items
  return (
    <div>
      {!narrative && <p className="font-semibold text-forest">{title}</p>}
      <div className={`flex flex-col gap-2 ${narrative ? '' : 'mt-2'}`}>
        {items.map((s, i) => (
          <div key={i} className="flex items-start gap-2">
            {!narrative && <span className="mt-2.5 text-forest">•</span>}
            <div className="flex-1">
              <Grow value={s} label={`${title} ${i + 1}`} onChange={(v) => onChange(items.map((x, j) => (j === i ? v : x)))} onBlur={() => onSave(latest.current.filter((x) => x.trim()))} />
            </div>
            <button
              type="button"
              aria-label={`Remove ${title.toLowerCase()} ${i + 1}`}
              className="mt-1.5 rounded-lg px-2 py-1 text-sm text-ink-soft hover:bg-terracotta/10 hover:text-terracotta-600"
              onClick={() => {
                const next = items.filter((_, j) => j !== i)
                onChange(next)
                onSave(next)
              }}
            >
              ✕
            </button>
          </div>
        ))}
        {items.length < max && (
          <button type="button" className="w-fit rounded-lg px-2 py-1 text-sm font-semibold text-forest hover:bg-mint-tint/50" onClick={() => onChange([...items, ''])}>
            + {addLabel}
          </button>
        )}
      </div>
    </div>
  )
}

// ---- an observation's Walkthrough tab ----

/// The observation written up as a walkthrough letter: written on request
/// from the observer's notes, answers and the draft report, then edited and
/// sent like any walkthrough (it is listed under Walkthroughs too).
export function ObservationWalkthrough({ observationId, canWrite }: { observationId: string; canWrite: boolean }) {
  const [w, setW] = useState<Walkthrough | null | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const reload = useCallback(
    () =>
      getObservationWalkthrough(observationId)
        .then(setW)
        .catch((e: Error) => setError(e.message)),
    [observationId],
  )
  useEffect(() => {
    void reload()
  }, [reload])
  const writing = w?.status === 'generating'
  useEffect(() => {
    if (!writing) return
    const t = window.setInterval(() => void reload(), 2500)
    return () => window.clearInterval(t)
  }, [writing, reload])
  const write = () => writeObservationWalkthrough(observationId)

  if (w === undefined) return <p className="text-sm text-ink-soft">{error ?? 'Loading...'}</p>
  if (w === null) {
    return (
      <section className="flex flex-col gap-3 rounded-2xl border border-hairline bg-white p-6">
        <h2 className="font-heading text-lg font-bold text-forest">Walkthrough note</h2>
        <p className="text-sm text-ink-soft">
          Turn this observation into a short note to the teacher, ideally the same day: a positive summary, mostly strengths, one thing to try, and a warm ending. Wivoza writes it from
          your notes, your answers and the report; you edit it and send it.
        </p>
        {error && <p className="text-sm text-terracotta-600">{error}</p>}
        <div>
          <button
            type="button"
            disabled={busy || !canWrite}
            className={btnPrimary}
            onClick={async () => {
              setBusy(true)
              setError(null)
              try {
                setW(await write())
              } catch (e) {
                setError((e as Error).message)
              } finally {
                setBusy(false)
              }
            }}
          >
            {busy ? 'Starting...' : 'Write the walkthrough note'}
          </button>
        </div>
        {!canWrite && <p className="text-xs text-ink-soft">Available once the observation report is ready.</p>}
      </section>
    )
  }
  if (writing) {
    return (
      <section className="rounded-2xl border border-hairline bg-white p-6">
        <p className="font-heading text-lg font-bold text-forest">Writing the note...</p>
        <p className="mt-1 text-sm text-ink-soft">This usually takes a few seconds.</p>
      </section>
    )
  }
  if (w.status === 'failed') {
    return (
      <section className="rounded-2xl border border-terracotta/30 bg-white p-6">
        <p className="font-heading text-lg font-bold text-forest">The note couldn&rsquo;t be written</p>
        <p className="mt-1 text-sm text-ink-soft">{w.failureReason ?? 'Something went wrong.'}</p>
        <button type="button" className={`${btnPrimary} mt-4`} onClick={() => write().then(setW).catch((e: Error) => setError(e.message))}>
          Try again
        </button>
      </section>
    )
  }
  if (w.status === 'sent' || !w.letter) {
    return (
      <div className="flex flex-col gap-4">
        {w.sentAt && (
          <p className="rounded-xl bg-mint-tint/40 px-4 py-3 text-sm text-forest">
            Sent to {w.teacherName} on {new Date(w.sentAt).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })}.
          </p>
        )}
        {w.letter && <WalkthroughLetterView walkthrough={w} letter={w.letter} />}
      </div>
    )
  }
  return <DraftEditor walkthrough={w} onChanged={setW} onDeleted={() => setW(null)} rewrite={write} />
}
