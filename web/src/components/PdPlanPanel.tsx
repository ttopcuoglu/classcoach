import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { getSchoolPdPlan, type Organization, type PdComponent, type PdGroup, type SchoolPdPlan } from '../lib/api'
import { adminPath } from '../lib/adminNav'

// The school's PD Plan (2026-12-08): where the school is strong and where to
// focus professional learning, for the whole school and each department.
// Built on the server (lib/pdPlan.ts) from the levels supervisors set on the
// observations they sent: counts of teachers only, never names, and nothing
// for a group under the minimum. Teachers' own lessons and Self Evaluations
// never reach it.

export function PdPlanPanel({
  selectedOrgId,
  onOrgChange,
  orgs,
  isSuperadmin,
}: {
  selectedOrgId: string
  onOrgChange: (id: string) => void
  orgs: Organization[]
  isSuperadmin: boolean
}) {
  const [plan, setPlan] = useState<SchoolPdPlan | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [department, setDepartment] = useState('')
  const needsOrg = isSuperadmin && !selectedOrgId

  useEffect(() => {
    if (needsOrg) return
    let live = true
    setPlan(null)
    setError(null)
    getSchoolPdPlan(selectedOrgId || undefined)
      .then((p) => live && setPlan(p))
      .catch((e: Error) => live && setError(e.message))
    return () => {
      live = false
    }
  }, [selectedOrgId, needsOrg])

  const dept = plan?.departments.find((d) => d.name === department) ?? null

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-extrabold text-forest md:text-[34px]">
            PD plan<span className="text-gold">.</span>
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-ink-soft">
            Where your school is strong and where to focus professional learning, from the levels your supervisors set on the
            observations they sent this year. Counts of teachers only, never names.
          </p>
        </div>
        {isSuperadmin && orgs.length > 0 && (
          <select
            value={selectedOrgId}
            onChange={(e) => onOrgChange(e.target.value)}
            aria-label="School"
            className="rounded-xl border border-hairline bg-cream px-3 py-1.5 text-sm text-ink focus:border-terracotta focus:outline-none"
          >
            <option value="">Select a school</option>
            {orgs.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {needsOrg && <p className="text-sm text-ink-soft">Select a school above to see its PD plan.</p>}
      {error && <p className="text-sm text-terracotta-600">{error}</p>}
      {!needsOrg && !plan && !error && <p className="text-sm text-ink-soft">Loading…</p>}

      {plan && (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Tile label="Teachers" value={plan.coverage.teachers} sub={plan.coverage.notInWivoza ? `incl. ${plan.coverage.notInWivoza} not in Wivoza` : undefined} />
            <Tile label="Observed this year" value={plan.coverage.observed} sub={`of ${plan.coverage.teachers}`} />
            <Tile label="Observed in the last 90 days" value={plan.coverage.observedLast90Days} />
          </div>
          <p className="-mt-3 text-xs text-ink-soft">
            Each teacher counts once, from their latest observation on {plan.frameworkName}. A teacher meets a component at Level{' '}
            {plan.meetsAt} ({plan.meetsName}) or higher.
          </p>
          <NotCounted plan={plan} />

          <section className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-heading text-xl font-bold text-forest">{dept ? dept.name : 'Whole school'}</h2>
              {plan.departments.length > 0 && (
                <select
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  aria-label="Department"
                  className="rounded-xl border border-hairline bg-white px-3 py-1.5 text-sm text-ink focus:border-forest focus:outline-none"
                >
                  <option value="">Whole school</option>
                  {plan.departments.map((d) => (
                    <option key={d.name} value={d.name}>
                      {d.name} ({d.observed} of {d.teachers} observed)
                    </option>
                  ))}
                </select>
              )}
            </div>
            <GroupView group={dept ?? plan.school} plan={plan} scopeName={dept?.name ?? null} />
          </section>

          {plan.departments.length > 0 && !dept && (
            <section className="flex flex-col gap-3">
              <h2 className="font-heading text-xl font-bold text-forest">By department</h2>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {plan.departments.map((d) => (
                  <button
                    key={d.name}
                    type="button"
                    onClick={() => setDepartment(d.name)}
                    className="rounded-2xl border border-hairline bg-cream-card p-4 text-left hover:border-forest/40"
                  >
                    <p className="font-heading text-base font-bold text-forest">{d.name}</p>
                    <p className="text-xs text-ink-soft">
                      {d.observed} of {d.teachers} teacher{d.teachers === 1 ? '' : 's'} observed
                    </p>
                    {d.enough ? (
                      <p className="mt-2 text-sm text-ink">
                        {d.needs.length ? `Focus: ${d.needs.map((c) => c.name).join(', ')}` : 'No component stands out as a need.'}
                      </p>
                    ) : (
                      <p className="mt-2 text-sm text-ink-soft">Shown once {plan.minGroup} teachers are observed.</p>
                    )}
                  </button>
                ))}
              </div>
            </section>
          )}

          {plan.withoutDepartment > 0 && (
            <p className="text-sm text-ink-soft">
              {plan.withoutDepartment} teacher{plan.withoutDepartment === 1 ? ' has' : 's have'} no department yet.{' '}
              <Link to={adminPath('supervisorAssignments')} className="font-semibold text-forest underline">
                Set departments
              </Link>
            </p>
          )}
        </>
      )}
    </div>
  )
}

function Tile({ label, value, sub }: { label: string; value: number; sub?: string }) {
  return (
    <div className="rounded-2xl border border-hairline bg-cream-card p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-ink-soft">{label}</p>
      <p className="mt-1 font-heading text-2xl font-bold text-forest">
        {value}
        {sub && <span className="ml-1 text-sm font-medium text-ink-soft">{sub}</span>}
      </p>
    </div>
  )
}

function GroupView({ group, plan, scopeName }: { group: PdGroup; plan: SchoolPdPlan; scopeName: string | null }) {
  const navigate = useNavigate()
  if (!group.enough) {
    return (
      <p className="rounded-2xl border border-dashed border-hairline p-5 text-sm text-ink-soft">
        {group.observed} teacher{group.observed === 1 ? '' : 's'} observed so far. This shows once {plan.minGroup} are, so no one
        can be picked out.
      </p>
    )
  }
  const startPriority = (c: PdComponent) => {
    const where = scopeName ? `in our ${scopeName} department` : 'across our school'
    const seed = `Our observations this year show ${c.below} of ${c.rated} teachers ${where} below ${plan.meetsName} on ${c.name} (${c.code}). We want to focus our coaching on it this term.`
    navigate(`${adminPath('coachingPriorities')}?seed=${encodeURIComponent(seed)}`)
  }
  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="flex flex-col gap-3">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-soft">Where to focus</h3>
          {group.needs.length === 0 && <p className="text-sm text-ink-soft">No component has a quarter or more of teachers below {plan.meetsName}.</p>}
          {group.needs.map((c) => (
            <div key={c.code} className="rounded-2xl border border-gold/50 bg-gold-tint/30 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-md bg-gold px-2 py-0.5 text-xs font-bold text-forest">{c.code}</span>
                <p className="font-heading text-base font-bold text-forest">{c.name}</p>
              </div>
              <p className="mt-1 text-sm text-ink">
                {c.below} of {c.rated} teachers below {plan.meetsName} · average {c.average.toFixed(1)}
              </p>
              <button type="button" onClick={() => startPriority(c)} className="mt-3 rounded-xl border border-forest px-3 py-1.5 text-sm font-semibold text-forest hover:bg-mint-tint">
                Start a Coaching Priority
              </button>
            </div>
          ))}
        </div>
        <div className="flex flex-col gap-3">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-soft">Strengths to build on</h3>
          {group.strengths.length === 0 && <p className="text-sm text-ink-soft">No component is met by nearly every teacher yet.</p>}
          {group.strengths.map((c) => (
            <div key={c.code} className="rounded-2xl border border-forest/20 bg-mint-tint/30 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-md bg-gold px-2 py-0.5 text-xs font-bold text-forest">{c.code}</span>
                <p className="font-heading text-base font-bold text-forest">{c.name}</p>
              </div>
              <p className="mt-1 text-sm text-ink">
                {c.rated - c.below} of {c.rated} teachers at {plan.meetsName} or above · average {c.average.toFixed(1)}
              </p>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-2xl border border-hairline bg-white p-4">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-soft">Every component</h3>
        <ul className="mt-3 flex flex-col gap-2">
          {group.components.map((c) => {
            const meets = Math.round(((c.rated - c.below) / c.rated) * 100)
            return (
              <li key={c.code} className="grid grid-cols-[minmax(0,14rem)_minmax(0,1fr)_auto] items-center gap-3 text-sm">
                <span className="truncate text-ink" title={c.name}>
                  <span className="font-semibold">{c.code}</span> {c.name}
                </span>
                <span className="h-2.5 overflow-hidden rounded-full bg-terracotta/25" aria-hidden="true">
                  <span className="block h-full rounded-full bg-forest" style={{ width: `${meets}%` }} />
                </span>
                <span className="whitespace-nowrap text-xs text-ink-soft">
                  {c.rated - c.below} of {c.rated} meet
                </span>
              </li>
            )
          })}
        </ul>
        <p className="mt-3 text-xs text-ink-soft">Green: teachers at {plan.meetsName} or above. Components rated for fewer than {plan.minGroup} teachers are left out.</p>
      </div>
    </div>
  )
}

/// Observations that didn't count, and why, so an empty plan explains itself.
function NotCounted({ plan }: { plan: SchoolPdPlan }) {
  const n = plan.notCounted
  if (!n) return null
  const plural = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`
  const lines = [
    n.notSent ? `${plural(n.notSent, 'is', 'are')} not sent yet (a draft or still being written). Only sent observations count.` : null,
    n.typedName
      ? `${plural(n.typedName, 'was', 'were')} sent to a teacher whose name was typed in, not picked from your school's list, so ${n.typedName === 1 ? 'it isn’t' : 'they aren’t'} linked to a teacher.`
      : null,
    n.otherSchool ? `${plural(n.otherSchool, 'was', 'were')} written from an account at another school, so ${n.otherSchool === 1 ? 'it counts' : 'they count'} there, not here.` : null,
    n.older ? `${plural(n.older, 'is', 'are')} more than a year old.` : null,
    ...n.otherRubric.map((r) => `${plural(r.count, 'is', 'are')} on ${r.name}, not ${plan.frameworkName}, the rubric your school uses now.`),
  ]
    .filter((l): l is string => !!l)
    .map((l) => l.replace(/^(\d+) (is|are|was|were)/, (_m, k: string, v: string) => `${k} observation${k === '1' ? '' : 's'} ${v}`))
  if (lines.length === 0) return null
  return (
    <div className="rounded-2xl border border-gold/50 bg-gold-tint/30 p-4 text-sm text-ink">
      <p className="font-semibold text-forest">Not counted</p>
      <ul className="mt-1 list-disc pl-5">
        {lines.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
    </div>
  )
}
