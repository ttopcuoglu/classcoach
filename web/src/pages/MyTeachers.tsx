import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { getMyTeachers, getTeacherRecord, type MyTeacherRow, type TeacherRecordView } from '../lib/api'

// My Teachers (2026-12-08): a supervisor's teachers and, for each, a record
// built only from sent observations (server: routes/myTeachers.ts). Doubles
// as a year-end evaluation summary: every component's level across the
// year's observations, its average, domain averages and an overall score,
// printable. A teacher's own lessons, Self Evaluations and Growth Plan
// evidence never reach it; their Growth Plan goals only if they shared them.

const shortDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
const longDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })
const yearLabel = (y: number) => `${y}–${String(y + 1).slice(2)}`

/// Below "meets" (the second-highest level) warm, meets mint, top forest.
function levelTone(level: number | null, top: number) {
  if (level == null) return 'bg-cream text-ink-soft'
  if (level >= top) return 'bg-forest text-cream'
  if (level >= top - 1) return 'bg-mint-tint text-forest'
  return 'bg-terracotta/15 text-terracotta-600'
}

export default function MyTeachers() {
  const { teacherId } = useParams()
  return teacherId ? <TeacherRecordPage teacherId={teacherId} /> : <TeacherList />
}

function YearPicker({ year, years, onChange }: { year: number; years: number[]; onChange: (y: number) => void }) {
  return (
    <select
      value={year}
      onChange={(e) => onChange(Number(e.target.value))}
      aria-label="School year"
      className="rounded-xl border border-hairline bg-white px-3 py-2 text-sm text-ink focus:border-forest focus:outline-none print:hidden"
    >
      {years.map((y) => (
        <option key={y} value={y}>
          {yearLabel(y)} school year
        </option>
      ))}
    </select>
  )
}

function TeacherList() {
  const [year, setYear] = useState<number | undefined>(undefined)
  const [data, setData] = useState<{ year: number; teachers: MyTeacherRow[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    getMyTeachers(year)
      .then((d) => live && setData(d))
      .catch((e: Error) => live && setError(e.message))
    return () => {
      live = false
    }
  }, [year])
  const current = data?.year ?? new Date().getFullYear()
  const years = [current, current - 1, current - 2].filter((y, i, a) => a.indexOf(y) === i)
  const assigned = data?.teachers.filter((t) => t.assigned) ?? []
  const others = data?.teachers.filter((t) => !t.assigned) ?? []
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-8 sm:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-extrabold text-forest md:text-[34px]">
            My Teachers<span className="text-gold">.</span>
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-ink-soft">
            Each teacher&rsquo;s record from the observations sent to them this year. Open a teacher for their evaluation summary.
          </p>
        </div>
        {data && <YearPicker year={data.year} years={years} onChange={setYear} />}
      </div>
      {error && <p className="text-sm text-terracotta-600">{error}</p>}
      {!data && !error && <p className="text-sm text-ink-soft">Loading…</p>}
      {data && (
        <>
          <TeacherTable title="Assigned to you" blurb="You're their supervisor: every observation sent to them counts, whoever wrote it." rows={assigned} year={data.year} empty="No teachers are assigned to you. Your school admin assigns supervisors." />
          {others.length > 0 && <TeacherTable title="Others you observed" blurb="Only the observations you sent, or finished for a teacher not in Wivoza." rows={others} year={data.year} />}
        </>
      )}
      <p className="text-xs text-ink-soft">
        From sent observations only. Teachers&rsquo; own lessons, Self Evaluations and conversations with Wivoza never appear here.
      </p>
    </div>
  )
}

function TeacherTable({ title, blurb, rows, year, empty }: { title: string; blurb: string; rows: MyTeacherRow[]; year: number; empty?: string }) {
  return (
    <section className="flex flex-col gap-2">
      <div>
        <h2 className="font-heading text-lg font-bold text-forest">{title}</h2>
        <p className="text-xs text-ink-soft">{blurb}</p>
      </div>
      {rows.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-hairline p-5 text-sm text-ink-soft">{empty}</p>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-hairline bg-white">
          <div className="hidden grid-cols-[1.6fr_6rem_7rem_1.2fr_6rem] gap-4 border-b border-hairline bg-cream/50 px-5 py-3 text-sm text-ink-soft md:grid">
            <span>Teacher</span>
            <span>Observations</span>
            <span>Last sent</span>
            <span>Overall this year</span>
            <span>Growth Plan</span>
          </div>
          {rows.map((r) => (
            <Link
              key={r.teacherId}
              to={`/admin/my-teachers/${r.teacherId}?year=${year}`}
              className="grid gap-1 border-b border-hairline px-5 py-3 text-sm last:border-b-0 hover:bg-cream/40 md:grid-cols-[1.6fr_6rem_7rem_1.2fr_6rem] md:items-center md:gap-4"
            >
              <span>
                <span className="font-semibold text-forest">{r.teacherName}</span>
                {r.department && <span className="ml-2 text-xs text-ink-soft">{r.department}</span>}
                {r.notInWivoza && <span className="ml-2 rounded-full bg-cream px-2 py-0.5 text-xs text-ink-soft">not in Wivoza</span>}
              </span>
              <span className="text-ink">{r.observations}</span>
              <span className="text-ink-soft">{r.lastObservedAt ? shortDate(r.lastObservedAt) : '—'}</span>
              <span className="text-ink">
                {r.overall ? (
                  <>
                    <span className="font-semibold">{r.overall.average.toFixed(1)}</span>
                    {r.scaleName && <span className="ml-2 text-ink-soft">{r.scaleName}</span>}
                  </>
                ) : (
                  <span className="text-ink-soft">Not observed yet</span>
                )}
              </span>
              <span className="text-ink-soft">{r.growthPlanShared ? 'Shared' : '—'}</span>
            </Link>
          ))}
        </div>
      )}
    </section>
  )
}

function TeacherRecordPage({ teacherId }: { teacherId: string }) {
  const initial = Number(new URLSearchParams(window.location.search).get('year')) || undefined
  const [year, setYear] = useState<number | undefined>(initial)
  const [view, setView] = useState<TeacherRecordView | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    getTeacherRecord(teacherId, year)
      .then((v) => live && setView(v))
      .catch((e: Error) => live && setError(e.message))
    return () => {
      live = false
    }
  }, [teacherId, year])

  const back = (
    <Link to="/admin/my-teachers" className="inline-flex w-fit items-center gap-2 text-sm font-semibold text-forest hover:underline print:hidden">
      <span aria-hidden="true">←</span> My Teachers
    </Link>
  )
  if (error) return <div className="mx-auto flex max-w-5xl flex-col gap-4 px-4 py-8 sm:px-8">{back}<p className="text-sm text-terracotta-600">{error}</p></div>
  if (!view) return <div className="mx-auto max-w-5xl px-4 py-8 sm:px-8"><p className="text-sm text-ink-soft">Loading…</p></div>

  const { teacher, record } = view
  const main = record.frameworks[0] ?? null
  const dates = new Map(record.observations.map((o) => [o.id, o]))
  const about = [...new Set([teacher.department, teacher.subject, teacher.gradeLevel].filter(Boolean))].join(' · ')

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-8 sm:px-8 print:max-w-none print:px-0 print:py-0">
      {back}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-soft">Evaluation summary · {yearLabel(view.year)} school year</p>
          <h1 className="font-heading text-2xl font-extrabold text-forest md:text-[34px]">{teacher.name}</h1>
          {about && <p className="mt-1 text-sm text-ink-soft">{about}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <YearPicker year={view.year} years={view.years} onChange={setYear} />
          <button type="button" onClick={() => window.print()} className="rounded-xl border border-hairline bg-white px-4 py-2 text-sm font-semibold text-forest hover:border-forest">
            Print
          </button>
        </div>
      </div>

      {view.notInWivoza ? (
        <p className="rounded-xl bg-cream px-4 py-3 text-sm text-ink-soft print:hidden">
          {teacher.name} isn&rsquo;t in Wivoza: these are the observations you finished without sending under this name. Once they join, link them on an
          observation to send them all.
        </p>
      ) : !view.assigned && (
        <p className="rounded-xl bg-cream px-4 py-3 text-sm text-ink-soft print:hidden">
          You&rsquo;re not {teacher.name}&rsquo;s supervisor, so this shows only the observations you sent them.
        </p>
      )}

      {!main ? (
        <p className="rounded-2xl border border-dashed border-hairline p-5 text-sm text-ink-soft">No observations were sent to {teacher.name} in the {yearLabel(view.year)} school year.</p>
      ) : (
        <>
          <section className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-hairline bg-white p-5">
              <p className="text-xs text-ink-soft">Overall, {main.name}</p>
              {main.overall ? (
                <>
                  <p className="mt-1 font-heading text-3xl font-extrabold text-forest">{main.overall.average.toFixed(1)}</p>
                  <p className="text-sm text-ink">
                    Level {main.overall.level}
                    {main.scale[main.overall.level - 1] && `: ${main.scale[main.overall.level - 1].name}`}
                  </p>
                </>
              ) : (
                <p className="mt-1 text-sm text-ink-soft">No levels set</p>
              )}
            </div>
            <div className="rounded-2xl border border-hairline bg-white p-5">
              <p className="text-xs text-ink-soft">Observations</p>
              <p className="mt-1 font-heading text-3xl font-extrabold text-forest">{main.observationIds.length}</p>
              <p className="text-sm text-ink">{main.overall?.rated ?? 0} levels set in all</p>
            </div>
            <div className="rounded-2xl border border-hairline bg-white p-5">
              <p className="text-xs text-ink-soft">By domain</p>
              <ul className="mt-1 flex flex-col gap-1 text-sm text-ink">
                {main.domains.map((d) => (
                  <li key={d.domain} className="flex justify-between gap-2">
                    <span className="truncate">{d.domain}</span>
                    <span className="font-semibold">{d.average.toFixed(1)}</span>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          <section className="flex flex-col gap-2">
            <h2 className="font-heading text-lg font-bold text-forest">Every component, across the year</h2>
            <p className="text-xs text-ink-soft">
              The level set on each observation, oldest first. {main.scale.map((s, i) => `${i + 1} ${s.name}`).join(' · ')}.
            </p>
            <div className="overflow-x-auto rounded-2xl border border-hairline bg-white">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-hairline bg-cream/50 text-left text-ink-soft">
                    <th className="px-4 py-3 font-normal">Component</th>
                    {main.observationIds.map((id) => (
                      <th key={id} className="px-2 py-3 text-center font-normal">
                        {dates.get(id) ? shortDate(dates.get(id)!.date) : ''}
                      </th>
                    ))}
                    <th className="px-3 py-3 text-center font-normal">Average</th>
                  </tr>
                </thead>
                <tbody>
                  {main.components.map((c) => (
                    <tr key={c.code} className="border-b border-hairline last:border-b-0">
                      <td className="px-4 py-2">
                        <span className="mr-2 font-semibold text-forest">{c.code}</span>
                        <span className="text-ink">{c.name}</span>
                      </td>
                      {c.levels.map((l) => (
                        <td key={l.observationId} className="px-2 py-2 text-center">
                          <span className={`inline-block min-w-7 rounded-md px-2 py-0.5 text-xs font-bold ${levelTone(l.level, main.scale.length)}`}>{l.level ?? '–'}</span>
                        </td>
                      ))}
                      <td className="px-3 py-2 text-center font-semibold text-ink">{c.average?.toFixed(1) ?? '–'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {record.frameworks.length > 1 && (
            <p className="text-xs text-ink-soft">
              Also this year on another rubric: {record.frameworks.slice(1).map((f) => `${f.name} (${f.observationIds.length})`).join(', ')}. Those aren&rsquo;t mixed into the scores above.
            </p>
          )}
        </>
      )}

      {record.observations.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="font-heading text-lg font-bold text-forest">Observations</h2>
          <ul className="overflow-hidden rounded-2xl border border-hairline bg-white">
            {record.observations.map((o) => {
              const row = (
                <>
                  <span className="text-ink">
                    {longDate(o.date)}
                    {o.lessonTitle && <span className="ml-2 text-ink-soft">{o.lessonTitle}</span>}
                  </span>
                  <span className="text-ink-soft">{o.mine ? 'You' : o.observerName}</span>
                  <span className="text-ink">{o.average != null ? `${o.average.toFixed(1)} · Level ${o.level}` : '—'}</span>
                </>
              )
              const cls = 'grid gap-1 border-b border-hairline px-5 py-3 text-sm last:border-b-0 md:grid-cols-[1.6fr_1fr_8rem] md:gap-4'
              return (
                <li key={o.id}>
                  {o.mine ? (
                    <Link to={`/admin/observations/${o.id}`} className={`${cls} hover:bg-cream/40`}>
                      {row}
                    </Link>
                  ) : (
                    <div className={cls}>{row}</div>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {view.assigned && (
        <section className="flex flex-col gap-2 rounded-2xl border border-hairline bg-white p-5 print:hidden">
          <h2 className="font-heading text-lg font-bold text-forest">{teacher.name}&rsquo;s Growth Plan</h2>
          {view.growthPlan ? (
            <ul className="flex flex-col gap-1 text-sm text-ink">
              {view.growthPlan.goals.map((g, i) => (
                <li key={i}>
                  {g.status === 'done' ? '✓ ' : '• '}
                  {g.code && <span className="mr-1 font-semibold">{g.code}</span>}
                  {g.title}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-ink-soft">Not shared with you. Their Growth Plan is theirs; you can suggest a focus from a sent observation.</p>
          )}
        </section>
      )}

      <p className="text-xs text-ink-soft">
        From sent observations only{view.assigned ? ', by any observer at your school' : ', the ones you sent'}. {teacher.name}&rsquo;s own lessons, Self Evaluations and
        conversations with Wivoza are never part of this record.
      </p>
    </div>
  )
}
