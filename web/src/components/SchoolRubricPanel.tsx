import { useEffect, useRef, useState } from 'react'
import {
  activateSchoolRubric,
  deactivateSchoolRubric,
  deleteSchoolRubric,
  getSchoolRubric,
  getSchoolRubrics,
  updateSchoolRubric,
  uploadSchoolRubric,
  type AdminOverview,
  type Organization,
  type RubricItem,
  type RubricQuestion,
  type RubricSpec,
  type SchoolRubric,
  type SchoolRubricSummary,
} from '../lib/api'

// A school's own observation rubric (2026-12-06), the admin side. Upload the
// rubric the school evaluates with; Wivoza reads it into items and levels;
// the admin checks and corrects that, then switches it on. Observations
// started after that use it; each keeps its own copy, so nothing here changes
// one already started. Danielson is the default when none is on.

const input = 'w-full rounded-lg border border-hairline bg-white px-3 py-2 text-sm text-ink focus:border-forest focus:outline-none'
const btnPrimary = 'rounded-xl bg-forest px-4 py-2 text-sm font-semibold text-cream hover:bg-forest/90 disabled:opacity-50'
const btnSecondary = 'rounded-xl border border-hairline bg-white px-4 py-2 text-sm font-semibold text-forest hover:border-forest disabled:opacity-50'

const STATUS: Record<SchoolRubricSummary['status'], { label: string; tone: string }> = {
  reading: { label: 'Wivoza is reading it…', tone: 'bg-gold-tint text-forest' },
  review: { label: 'Ready to check', tone: 'bg-cream text-forest border border-hairline' },
  active: { label: 'In use for observations', tone: 'bg-forest text-cream' },
  failed: { label: 'Couldn’t be read', tone: 'bg-terracotta/10 text-terracotta-600' },
  archived: { label: 'Removed', tone: 'bg-cream text-ink-soft' },
}

export function SchoolRubricPanel({
  selectedOrgId,
  onOrgChange,
  orgs,
  isSuperadmin,
  overview,
}: {
  selectedOrgId: string
  onOrgChange: (id: string) => void
  orgs: Organization[]
  isSuperadmin: boolean
  overview: AdminOverview | null
}) {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-extrabold text-forest md:text-[34px]">
            Observation Rubric<span className="text-gold">.</span>
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-ink-soft">
            Upload the rubric your school evaluates teachers with. Wivoza reads it into items and levels for you to check, and once you
            switch it on, new observations use it: its items, its level names, and quick questions written for it. Items a lesson
            can&rsquo;t show are left for the supervisor to rate. Without one, observations use the Danielson Framework for Teaching.
          </p>
        </div>
        {isSuperadmin && orgs.length > 0 && (
          <select
            value={selectedOrgId}
            onChange={(e) => onOrgChange(e.target.value)}
            className="rounded-xl border border-hairline bg-cream px-3 py-1.5 text-sm text-ink focus:border-terracotta focus:outline-none"
          >
            <option value="">Select an organization</option>
            {orgs.map((org) => (
              <option key={org.id} value={org.id}>
                {org.name}
              </option>
            ))}
          </select>
        )}
      </div>
      {!overview ? (
        <p className="text-sm text-ink-soft">Loading...</p>
      ) : overview.scope === 'organization' ? (
        <RubricContent key={selectedOrgId} organizationId={selectedOrgId || undefined} />
      ) : (
        <p className="text-sm text-ink-soft">Select an organization above to set its observation rubric.</p>
      )}
    </div>
  )
}

function RubricContent({ organizationId }: { organizationId?: string }) {
  const [items, setItems] = useState<SchoolRubricSummary[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState<SchoolRubric | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  const refresh = () =>
    getSchoolRubrics(organizationId)
      .then((d) => setItems(d.items))
      .catch((e: Error) => setError(e.message))

  useEffect(() => {
    void refresh()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [organizationId])

  // While one is being read, check back every few seconds.
  const reading = items?.some((i) => i.status === 'reading')
  useEffect(() => {
    if (!reading) return
    const t = setInterval(() => void refresh(), 4000)
    return () => clearInterval(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reading])

  const run = async (id: string, action: () => Promise<unknown>) => {
    setBusy(id)
    setError(null)
    try {
      await action()
      await refresh()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  const openOne = (id: string) =>
    run(id, async () => {
      setOpen(await getSchoolRubric(id, organizationId))
    })

  if (!items) return <p className="text-sm text-ink-soft">{error ?? 'Loading...'}</p>
  const active = items.find((i) => i.status === 'active')

  if (open) {
    return (
      <RubricEditor
        rubric={open}
        organizationId={organizationId}
        onClose={() => {
          setOpen(null)
          void refresh()
        }}
      />
    )
  }

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <p className="rounded-xl bg-mint-tint/40 px-4 py-3 text-sm text-forest">
        New observations use <span className="font-semibold">{active ? active.name : 'the Danielson Framework for Teaching (2022)'}</span>
        {active ? '.' : ', the default.'}
      </p>
      {error && <p className="text-sm text-terracotta-600">{error}</p>}
      <UploadBox organizationId={organizationId} onUploaded={() => void refresh()} />
      {items.length > 0 && (
        <section className="overflow-hidden rounded-2xl border border-hairline bg-white">
          {items.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline/70 px-5 py-4 last:border-0">
              <div className="min-w-0">
                <p className="font-semibold text-ink">{r.name}</p>
                <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-ink-soft">
                  <span className={`rounded-full px-2 py-0.5 font-semibold ${STATUS[r.status].tone}`}>{STATUS[r.status].label}</span>
                  {r.sourceName && <span>{r.sourceName}</span>}
                  <span>{new Date(r.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</span>
                </p>
                {r.status === 'failed' && r.failureReason && <p className="mt-1 text-xs text-terracotta-600">{r.failureReason}</p>}
              </div>
              <div className="flex flex-wrap gap-2">
                {(r.status === 'review' || r.status === 'active') && (
                  <button type="button" className={btnSecondary} disabled={busy === r.id} onClick={() => void openOne(r.id)}>
                    {r.status === 'review' ? 'Check it' : 'View or edit'}
                  </button>
                )}
                {r.status === 'review' && (
                  <button type="button" className={btnPrimary} disabled={busy === r.id} onClick={() => void run(r.id, () => activateSchoolRubric(r.id, organizationId))}>
                    Use for observations
                  </button>
                )}
                {r.status === 'active' && (
                  <button type="button" className={btnSecondary} disabled={busy === r.id} onClick={() => void run(r.id, () => deactivateSchoolRubric(r.id, organizationId))}>
                    Go back to Danielson
                  </button>
                )}
                {r.status !== 'reading' && (
                  <button
                    type="button"
                    className="px-2 text-sm font-semibold text-terracotta-600 hover:underline disabled:opacity-50"
                    disabled={busy === r.id}
                    onClick={() => {
                      if (window.confirm(`Remove "${r.name}"? Observations that already used it keep their copy.`)) void run(r.id, () => deleteSchoolRubric(r.id, organizationId))
                    }}
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>
          ))}
        </section>
      )}
    </div>
  )
}

function UploadBox({ organizationId, onUploaded }: { organizationId?: string; onUploaded: () => void }) {
  const [paste, setPaste] = useState(false)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const send = async (from: { file: File } | { text: string }) => {
    setBusy(true)
    setError(null)
    try {
      await uploadSchoolRubric(from, organizationId)
      setText('')
      setPaste(false)
      if (file.current) file.current.value = ''
      onUploaded()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-hairline bg-cream-card p-5">
      <h2 className="font-heading text-lg font-bold text-forest">Upload a rubric</h2>
      <p className="text-sm text-ink-soft">A PDF or Word file of the whole rubric, with its level descriptions. Reading a long rubric takes a minute or two.</p>
      {paste ? (
        <>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={8} className={input} placeholder="Paste the rubric's text" aria-label="The rubric's text" />
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btnPrimary} disabled={busy || text.trim().length < 200} onClick={() => void send({ text })}>
              {busy ? 'Sending...' : 'Read this rubric'}
            </button>
            <button type="button" className={btnSecondary} onClick={() => setPaste(false)}>
              Upload a file instead
            </button>
          </div>
        </>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={file}
            type="file"
            accept=".pdf,.doc,.docx,.txt"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) void send({ file: f })
            }}
          />
          <button type="button" className={btnPrimary} disabled={busy} onClick={() => file.current?.click()}>
            {busy ? 'Uploading...' : 'Choose a file'}
          </button>
          <button type="button" className={btnSecondary} disabled={busy} onClick={() => setPaste(true)}>
            Paste the text
          </button>
        </div>
      )}
      {error && <p className="text-sm text-terracotta-600">{error}</p>}
    </section>
  )
}

const list = (v: string) => v.split(',').map((x) => x.trim()).filter(Boolean)

/// The rubric as Wivoza read it, for the admin to check and correct.
function RubricEditor({ rubric, organizationId, onClose }: { rubric: SchoolRubric; organizationId?: string; onClose: () => void }) {
  const [name, setName] = useState(rubric.name)
  const [spec, setSpec] = useState<RubricSpec>(rubric.spec ?? { levels: [], components: [], questions: [] })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const domains = [...new Set(spec.components.map((c) => c.domain))]

  const setItem = (i: number, patch: Partial<RubricItem>) => {
    setSaved(false)
    setSpec((s) => ({ ...s, components: s.components.map((c, j) => (j === i ? { ...c, ...patch } : c)) }))
  }
  const setQuestion = (i: number, patch: Partial<RubricQuestion>) => {
    setSaved(false)
    setSpec((s) => ({ ...s, questions: s.questions.map((q, j) => (j === i ? { ...q, ...patch } : q)) }))
  }
  const save = async (andUse: boolean) => {
    setBusy(true)
    setError(null)
    try {
      // Options go up as labels: the server adds "Not observed" and the keys.
      const body = { ...spec, questions: spec.questions.map((q) => ({ ...q, options: q.options.filter((o) => !o.noEvidence) })) }
      const next = await updateSchoolRubric(rubric.id, { name, spec: body as RubricSpec }, organizationId)
      if (next.spec) setSpec(next.spec)
      if (andUse) {
        await activateSchoolRubric(rubric.id, organizationId)
        onClose()
        return
      }
      setSaved(true)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <button type="button" onClick={onClose} className="self-start text-sm text-ink-soft hover:text-forest">
        ← All rubrics
      </button>
      <p className="rounded-xl border border-dashed border-hairline px-4 py-3 text-sm text-ink-soft">
        Check what Wivoza read against your rubric and correct anything it got wrong. Changes apply to observations started after you save;
        ones already started keep the rubric they began with.
      </p>

      <section className="flex flex-col gap-3 rounded-2xl border border-hairline bg-white p-5">
        <label className="flex flex-col gap-1 text-sm font-semibold text-forest">
          Name
          <input value={name} onChange={(e) => (setName(e.target.value), setSaved(false))} className={input} maxLength={120} />
        </label>
        <div>
          <p className="text-sm font-semibold text-forest">Levels, lowest first</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {spec.levels.map((l, i) => (
              <div key={i} className="flex items-center gap-1">
                <span className="text-xs font-semibold text-ink-soft">{i + 1}</span>
                <input
                  aria-label={`Level ${i + 1} name`}
                  value={l.name}
                  maxLength={40}
                  onChange={(e) => {
                    setSaved(false)
                    setSpec((s) => ({ ...s, levels: s.levels.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) }))
                  }}
                  className="w-40 rounded-lg border border-hairline bg-white px-2 py-1.5 text-sm text-ink focus:border-forest focus:outline-none"
                />
              </div>
            ))}
          </div>
        </div>
      </section>

      {domains.map((domain) => (
        <section key={domain} className="flex flex-col gap-3">
          <h2 className="font-heading text-lg font-bold text-forest">{domain}</h2>
          {spec.components.map((c, i) =>
            c.domain !== domain ? null : (
              <div key={i} className="flex flex-col gap-2 rounded-2xl border border-hairline bg-cream-card p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <input aria-label="Code" value={c.code} maxLength={12} onChange={(e) => setItem(i, { code: e.target.value })} className="w-24 rounded-lg border border-hairline bg-white px-2 py-1.5 text-sm font-bold text-forest" />
                  <input aria-label="Name" value={c.name} maxLength={120} onChange={(e) => setItem(i, { name: e.target.value })} className="min-w-0 flex-1 rounded-lg border border-hairline bg-white px-2 py-1.5 text-sm font-semibold text-ink" />
                  <button
                    type="button"
                    className="text-xs font-semibold text-terracotta-600 hover:underline"
                    onClick={() => {
                      setSaved(false)
                      setSpec((s) => ({ ...s, components: s.components.filter((_, j) => j !== i) }))
                    }}
                  >
                    Remove
                  </button>
                </div>
                <label className="flex items-center gap-2 text-sm text-ink">
                  <input type="checkbox" checked={c.observable} onChange={(e) => setItem(i, { observable: e.target.checked })} />
                  A classroom visit can show this
                  <span className="text-xs text-ink-soft">{c.observable ? '(Wivoza suggests a level)' : '(the supervisor rates it by hand)'}</span>
                </label>
                <details>
                  <summary className="cursor-pointer text-xs font-semibold text-ink-soft hover:text-forest">Description and levels</summary>
                  <div className="mt-2 flex flex-col gap-2">
                    <textarea aria-label="Description" value={c.description} rows={2} maxLength={600} onChange={(e) => setItem(i, { description: e.target.value })} className={input} />
                    <label className="flex flex-col gap-1 text-xs font-semibold text-ink-soft">
                      Domain
                      <input value={c.domain} maxLength={120} onChange={(e) => setItem(i, { domain: e.target.value })} className={input} />
                    </label>
                    {spec.levels.map((l, li) => (
                      <label key={li} className="flex flex-col gap-1 text-xs font-semibold text-ink-soft">
                        {li + 1} {l.name}
                        <textarea
                          value={c.levels[li] ?? ''}
                          rows={2}
                          maxLength={800}
                          onChange={(e) => setItem(i, { levels: spec.levels.map((_, k) => (k === li ? e.target.value : (c.levels[k] ?? ''))) })}
                          className={input}
                        />
                      </label>
                    ))}
                  </div>
                </details>
              </div>
            ),
          )}
        </section>
      ))}

      <section className="flex flex-col gap-3 rounded-2xl border border-hairline bg-white p-5">
        <div>
          <h2 className="font-heading text-lg font-bold text-forest">Quick questions</h2>
          <p className="text-xs text-ink-soft">
            Asked after each visit, about what a recording can&rsquo;t capture. &ldquo;Not observed&rdquo; is always added. Items: the codes
            each question speaks to, separated by commas.
          </p>
        </div>
        {spec.questions.map((q, i) => (
          <div key={i} className="flex flex-col gap-2 border-t border-hairline/70 pt-3 first:border-0 first:pt-0">
            <div className="flex flex-wrap gap-2">
              <input aria-label="Title" value={q.title} maxLength={60} onChange={(e) => setQuestion(i, { title: e.target.value })} className="w-48 rounded-lg border border-hairline bg-white px-2 py-1.5 text-sm font-semibold" />
              <input aria-label="Question" value={q.text} maxLength={240} onChange={(e) => setQuestion(i, { text: e.target.value })} className="min-w-0 flex-1 rounded-lg border border-hairline bg-white px-2 py-1.5 text-sm" />
            </div>
            <div className="flex flex-wrap gap-2">
              <label className="flex items-center gap-1 text-xs font-semibold text-ink-soft">
                Items
                <input value={q.codes.join(', ')} onChange={(e) => setQuestion(i, { codes: list(e.target.value) })} className="w-40 rounded-lg border border-hairline bg-white px-2 py-1 text-sm" />
              </label>
              <label className="flex min-w-0 flex-1 items-center gap-1 text-xs font-semibold text-ink-soft">
                Answers
                <input
                  value={q.options.filter((o) => !o.noEvidence).map((o) => o.label).join(', ')}
                  onChange={(e) => setQuestion(i, { options: list(e.target.value).map((label, k) => ({ key: `o${k + 1}`, label })) })}
                  className="min-w-0 flex-1 rounded-lg border border-hairline bg-white px-2 py-1 text-sm"
                />
              </label>
              <button
                type="button"
                className="text-xs font-semibold text-terracotta-600 hover:underline"
                onClick={() => {
                  setSaved(false)
                  setSpec((s) => ({ ...s, questions: s.questions.filter((_, j) => j !== i) }))
                }}
              >
                Remove
              </button>
            </div>
          </div>
        ))}
      </section>

      {error && <p className="text-sm text-terracotta-600">{error}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={btnSecondary} disabled={busy} onClick={() => void save(false)}>
          {busy ? 'Saving...' : 'Save changes'}
        </button>
        {rubric.status !== 'active' && (
          <button type="button" className={btnPrimary} disabled={busy} onClick={() => void save(true)}>
            Save and use for observations
          </button>
        )}
        {saved && <span className="text-sm text-forest">Saved.</span>}
      </div>
    </div>
  )
}
