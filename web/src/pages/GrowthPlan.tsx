import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  answerGrowthSuggestion,
  draftGrowthPlan,
  getGrowthPlan,
  getGrowthVisibility,
  saveGrowthGoals,
  shareGrowthPlan,
  startNewGrowthCycle,
  type GrowthGoal,
  type GrowthPlan as Plan,
  type GrowthVisibility,
} from '../lib/api'

// A teacher's own Growth Plan (2026-12-08): two or three goals for about six
// weeks. It is the teacher's: Wivoza drafts goals they can take up or not, a
// supervisor can only suggest, and nobody sees it unless the teacher shares
// their goals (never where the goals came from). The page ends with exactly
// what their supervisor can see of them.

const MAX_ACTIVE = 3
const btnPrimary = 'rounded-xl bg-forest px-4 py-2 text-sm font-semibold text-cream hover:bg-forest/90 disabled:opacity-50'
const btnSecondary = 'rounded-xl border border-hairline bg-white px-4 py-2 text-sm font-semibold text-forest hover:border-forest disabled:opacity-50'
const fieldClass = 'w-full rounded-lg border border-hairline bg-white px-3 py-2 text-sm text-ink focus:border-forest focus:outline-none'

const shortDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
const newId = () => Math.random().toString(36).slice(2, 10)

export default function GrowthPlan() {
  const [plan, setPlan] = useState<Plan | null>(null)
  const [visibility, setVisibility] = useState<GrowthVisibility | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const refreshVisibility = () => void getGrowthVisibility().then(setVisibility).catch(() => null)
  useEffect(() => {
    getGrowthPlan()
      .then(setPlan)
      .catch((e: Error) => setError(e.message))
    refreshVisibility()
  }, [])

  const run = async (key: string, fn: () => Promise<Plan>) => {
    setBusy(key)
    setError(null)
    try {
      setPlan(await fn())
      refreshVisibility()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(null)
    }
  }
  const save = (goals: GrowthGoal[]) => {
    if (!plan) return
    setPlan({ ...plan, goals })
    void run('save', () => saveGrowthGoals(goals))
  }
  const update = (id: string, patch: Partial<GrowthGoal>) => plan && save(plan.goals.map((g) => (g.id === id ? { ...g, ...patch } : g)))

  if (!plan) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-8">
        <p className="text-sm text-ink-soft">{error ?? 'Loading…'}</p>
      </div>
    )
  }

  const active = plan.goals.filter((g) => g.status === 'active')
  const proposed = plan.goals.filter((g) => g.status === 'proposed')
  const done = plan.goals.filter((g) => g.status === 'done')
  const full = active.length >= MAX_ACTIVE
  const ended = plan.endsOn ? new Date(plan.endsOn) < new Date() : false

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6 px-4 py-8 sm:px-8">
      <div>
        <h1 className="font-heading text-3xl font-extrabold text-forest md:text-4xl">
          My Growth Plan<span className="text-gold">.</span>
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-ink-soft">
          Two or three goals for the next six weeks. It&rsquo;s yours: only you see it unless you choose to share your goals.
        </p>
        {plan.startsOn && plan.endsOn && (
          <p className="mt-2 text-sm text-ink">
            This cycle: {shortDate(plan.startsOn)} to {shortDate(plan.endsOn)}
            {ended && <span className="ml-2 font-semibold text-terracotta-600">ended</span>}
          </p>
        )}
      </div>

      {error && <p className="text-sm text-terracotta-600">{error}</p>}

      {plan.suggestions.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="font-heading text-lg font-bold text-forest">Suggested by your supervisor</h2>
          {plan.suggestions.map((s) => (
            <div key={s.id} className="rounded-2xl border border-gold/50 bg-gold-tint/30 p-4">
              <p className="text-xs text-ink-soft">
                {s.supervisorName} · {shortDate(s.createdAt)}
              </p>
              <p className="mt-1 font-heading text-base font-bold text-forest">
                {s.code && <span className="mr-2 rounded-md bg-gold px-2 py-0.5 text-xs font-bold text-forest">{s.code}</span>}
                {s.title}
              </p>
              {s.note && <p className="mt-1 text-sm text-ink">{s.note}</p>}
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" disabled={!!busy || full} className={btnPrimary} onClick={() => void run(`s-${s.id}`, () => answerGrowthSuggestion(s.id, true))}>
                  Add to my goals
                </button>
                <button type="button" disabled={!!busy} className={btnSecondary} onClick={() => void run(`s-${s.id}`, () => answerGrowthSuggestion(s.id, false))}>
                  Not for now
                </button>
              </div>
              {full && <p className="mt-2 text-xs text-ink-soft">You have {MAX_ACTIVE} goals. Finish or drop one to add this.</p>}
            </div>
          ))}
        </section>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="font-heading text-lg font-bold text-forest">My goals</h2>
        {active.length === 0 && (
          <p className="rounded-2xl border border-dashed border-hairline p-5 text-sm text-ink-soft">
            No goals yet. Let Wivoza draft some from your observations and Self Evaluations, or write your own.
          </p>
        )}
        {active.map((g) => (
          <GoalCard key={g.id} goal={g} disabled={!!busy} onChange={(p) => update(g.id, p)} />
        ))}
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={!!busy} className={btnSecondary} onClick={() => void run('draft', () => draftGrowthPlan())}>
            {busy === 'draft' ? 'Drafting…' : proposed.length ? 'Draft again' : 'Draft goals with Wivoza'}
          </button>
          <button
            type="button"
            disabled={!!busy || full}
            className={btnSecondary}
            onClick={() => save([...plan.goals, { id: newId(), title: 'My new goal', why: '', steps: [], code: null, source: 'mine', status: 'active', createdAt: new Date().toISOString() }])}
          >
            Add my own goal
          </button>
          {(ended || done.length > 0) && (
            <button type="button" disabled={!!busy} className={btnSecondary} onClick={() => void run('cycle', () => startNewGrowthCycle())}>
              Start a new cycle
            </button>
          )}
        </div>
      </section>

      {proposed.length > 0 && (
        <section className="flex flex-col gap-3">
          <div>
            <h2 className="font-heading text-lg font-bold text-forest">Wivoza&rsquo;s draft</h2>
            <p className="text-xs text-ink-soft">From the observations sent to you and your own Self Evaluations. Only you see these.</p>
          </div>
          {plan.strength && (
            <p className="rounded-2xl border border-forest/20 bg-mint-tint/30 p-4 text-sm text-ink">
              <span className="font-semibold text-forest">A strength to build on: </span>
              {plan.strength}
            </p>
          )}
          {proposed.map((g) => (
            <div key={g.id} className="rounded-2xl border border-dashed border-forest/30 bg-cream-card p-4">
              <p className="font-heading text-base font-bold text-forest">
                {g.code && <span className="mr-2 rounded-md bg-gold px-2 py-0.5 text-xs font-bold text-forest">{g.code}</span>}
                {g.title}
              </p>
              {g.why && <p className="mt-1 text-sm text-ink-soft">{g.why}</p>}
              {g.steps.length > 0 && (
                <ul className="mt-2 list-disc pl-5 text-sm text-ink">
                  {g.steps.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" disabled={!!busy || full} className={btnPrimary} onClick={() => update(g.id, { status: 'active' })}>
                  Make it a goal
                </button>
                <button type="button" disabled={!!busy} className={btnSecondary} onClick={() => save(plan.goals.filter((x) => x.id !== g.id))}>
                  Not this one
                </button>
              </div>
            </div>
          ))}
        </section>
      )}

      {done.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="font-heading text-lg font-bold text-forest">Done this cycle</h2>
          {done.map((g) => (
            <div key={g.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-hairline bg-white px-4 py-3 text-sm">
              <span className="text-ink">✓ {g.title}</span>
              <button type="button" disabled={!!busy || full} className="text-xs font-semibold text-forest hover:underline" onClick={() => update(g.id, { status: 'active' })}>
                Keep working on it
              </button>
            </div>
          ))}
        </section>
      )}

      <section className="flex flex-col gap-3 rounded-2xl border border-hairline bg-white p-5">
        <h2 className="font-heading text-lg font-bold text-forest">Sharing</h2>
        {plan.supervisorName ? (
          <>
            <label className="flex items-start gap-3 text-sm text-ink">
              <input
                type="checkbox"
                className="mt-1 h-4 w-4 accent-forest"
                checked={plan.shared}
                disabled={!!busy}
                onChange={(e) => void run('share', () => shareGrowthPlan(e.target.checked))}
              />
              <span>
                Share my goals with {plan.supervisorName}
                <span className="block text-xs text-ink-soft">
                  They&rsquo;ll see your goals, their steps, and which are done. Never Wivoza&rsquo;s drafts, where a goal came from, or anything from your lessons.
                  You can stop sharing at any time.
                </span>
              </span>
            </label>
          </>
        ) : (
          <p className="text-sm text-ink-soft">You don&rsquo;t have a supervisor in Wivoza yet, so your plan stays with you.</p>
        )}
      </section>

      {visibility && <WhatTheySee visibility={visibility} />}
    </div>
  )
}

function GoalCard({ goal, disabled, onChange }: { goal: GrowthGoal; disabled: boolean; onChange: (patch: Partial<GrowthGoal>) => void }) {
  const [title, setTitle] = useState(goal.title)
  const [why, setWhy] = useState(goal.why)
  const [steps, setSteps] = useState(goal.steps.join('\n'))
  useEffect(() => {
    setTitle(goal.title)
    setWhy(goal.why)
    setSteps(goal.steps.join('\n'))
  }, [goal.title, goal.why, goal.steps])
  const stepList = (text: string) => text.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 4)
  return (
    <div className="rounded-2xl border border-hairline bg-cream-card p-4">
      <div className="flex flex-wrap items-center gap-2">
        {goal.code && <span className="rounded-md bg-gold px-2 py-0.5 text-xs font-bold text-forest">{goal.code}</span>}
        {goal.source === 'supervisor' && <span className="text-xs text-ink-soft">Suggested by your supervisor</span>}
        {goal.source === 'wivoza' && <span className="text-xs text-ink-soft">From Wivoza&rsquo;s draft</span>}
      </div>
      <input
        aria-label="Goal"
        value={title}
        maxLength={120}
        onChange={(e) => setTitle(e.target.value)}
        onBlur={() => title.trim() && title.trim() !== goal.title && onChange({ title: title.trim() })}
        className={`${fieldClass} mt-2 font-heading text-base font-bold text-forest`}
      />
      <textarea
        aria-label="Why this goal"
        value={why}
        rows={2}
        maxLength={600}
        placeholder="Why this matters to you (optional)"
        onChange={(e) => setWhy(e.target.value)}
        onBlur={() => why.trim() !== goal.why && onChange({ why: why.trim() })}
        className={`${fieldClass} mt-2 resize-none`}
      />
      <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-ink-soft">Steps to try, one per line</p>
      <textarea
        aria-label="Steps"
        value={steps}
        rows={3}
        placeholder="Wait three seconds after each question"
        onChange={(e) => setSteps(e.target.value)}
        onBlur={() => {
          const next = stepList(steps)
          if (next.join('\n') !== goal.steps.join('\n')) onChange({ steps: next })
        }}
        className={`${fieldClass} mt-1 resize-none`}
      />
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" disabled={disabled} className={btnSecondary} onClick={() => onChange({ status: 'done' })}>
          Mark done
        </button>
        <button type="button" disabled={disabled} className="rounded-xl px-3 py-2 text-sm font-semibold text-terracotta-600 hover:underline" onClick={() => onChange({ status: 'dropped' })}>
          Drop it
        </button>
      </div>
    </div>
  )
}

/// Exactly what reaches the teacher's supervisor, with the way to take each back.
function WhatTheySee({ visibility }: { visibility: GrowthVisibility }) {
  const sent = visibility.sentToYou
  const sentLine = [
    sent.observations ? `${sent.observations} observation${sent.observations === 1 ? '' : 's'}` : null,
    sent.walkthroughs ? `${sent.walkthroughs} walkthrough note${sent.walkthroughs === 1 ? '' : 's'}` : null,
    sent.planReviews ? `${sent.planReviews} lesson plan review${sent.planReviews === 1 ? '' : 's'}` : null,
  ].filter(Boolean)
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-forest/20 bg-mint-tint/20 p-5">
      <h2 className="font-heading text-lg font-bold text-forest">What your supervisor can see</h2>
      {!visibility.supervisorName ? (
        <p className="text-sm text-ink">Nobody. You don&rsquo;t have a supervisor in Wivoza, and nothing from your lessons is shared.</p>
      ) : (
        <ul className="flex flex-col gap-2 text-sm text-ink">
          <li>
            <span className="font-semibold">Your Growth Plan: </span>
            {visibility.growthPlan ? `your ${visibility.growthPlan.goals.length} goal${visibility.growthPlan.goals.length === 1 ? '' : 's'} and their steps, shared ${shortDate(visibility.growthPlan.sharedAt)}. Untick Sharing above to stop.` : 'not shared.'}
          </li>
          <li>
            <span className="font-semibold">Self Evaluations: </span>
            {visibility.selfEvaluations.length === 0 ? (
              'none shared.'
            ) : (
              <>
                {visibility.selfEvaluations.map((s) => `${s.subject ? `${s.subject}, ` : ''}${shortDate(s.date)}`).join('; ')}.{' '}
                To stop sharing one, open that lesson in{' '}
                <Link to="/audio-coaching" className="font-semibold text-forest underline">
                  Lesson Debrief
                </Link>
                .
              </>
            )}
          </li>
          <li>
            <span className="font-semibold">Nothing else from your lessons: </span>
            no recordings, transcripts, Insights, Content Specialist notes or conversations with Wivoza.
          </li>
          {sentLine.length > 0 && (
            <li className="text-ink-soft">
              Supervisors also have what they wrote and sent you: {sentLine.join(', ')}.
            </li>
          )}
        </ul>
      )}
      <p className="text-xs text-ink-soft">Your supervisor is {visibility.supervisorName ?? 'not assigned'}. Your school admin assigns supervisors.</p>
    </section>
  )
}
