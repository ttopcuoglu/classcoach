import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  buildObservationPrompt,
  componentDefs,
  observationEvidence,
  observationScore,
  professionalDefaults,
  PROFESSIONAL_DOMAIN,
  observationSegments,
  OBSERVATION_QUESTIONS,
  parseObservationReport,
  readAnswers,
  readNotes,
  reportForTeacher,
  unconfirmedCodes,
  type ObservationComponent,
  type ObservationReport,
} from './observationReport.ts'

test('the five questions, each with Not observed; management speaks to 2c and 2d', () => {
  assert.deepEqual(OBSERVATION_QUESTIONS.map((q) => q.id), ['management', 'climate', 'understanding', 'physical', 'engagement'])
  assert.deepEqual(OBSERVATION_QUESTIONS.flatMap((q) => q.codes).sort(), ['2a', '2c', '2d', '2e', '3c', '3d'])
  assert.ok(OBSERVATION_QUESTIONS.every((q) => q.options.some((o) => o.key === 'not_observed' && o.noEvidence)))
  assert.deepEqual(componentDefs().map((d) => d.code), ['2a', '2b', '2c', '2d', '2e', '3a', '3b', '3c', '3d', '3e'])
})

test('only real answers to real questions are kept', () => {
  assert.deepEqual(readAnswers({ climate: 'warm', engagement: 'made-up', '2a': 'warm', management: 'not_observed' }), { climate: 'warm', management: 'not_observed' })
  assert.deepEqual(readAnswers(null), {})
})

test('notes are trimmed, capped, sorted, and tags must be real components', () => {
  const notes = readNotes([
    { atSec: 300, text: '  Anchor chart from this unit  ', code: '2e', id: 'keepme12' },
    { atSec: 60, text: 'Pairs on task', code: 'zz' },
    { atSec: 10, text: '   ' },
    'nonsense',
  ])
  assert.deepEqual(
    notes.map(({ id: _id, ...n }) => n),
    [
      { atSec: 60, text: 'Pairs on task', code: null },
      { atSec: 300, text: 'Anchor chart from this unit', code: '2e' },
    ],
  )
  assert.equal(notes[1].id, 'keepme12', 'a note keeps its id')
  assert.match(notes[0].id ?? '', /^[a-z0-9]{4,16}$/, 'one without gets one')
})

test('the voice with the most words is taken as the teacher', () => {
  const segs = observationSegments([
    { speaker: 1, startSec: 0, endSec: 5, text: 'yes' },
    { speaker: 0, startSec: 5, endSec: 20, text: 'Today we are going to explain why salt water conducts electricity and sugar water does not' },
    { speaker: 1, startSec: 20, endSec: 24, text: 'because of ions' },
  ])
  assert.deepEqual(segs.map((s) => s.speakerLabel), ['Student', 'Teacher', 'Student'])
})

test('no recording gives no evidence, and speaker-dependent counts never reach the prompt', () => {
  assert.deepEqual(observationEvidence(null), { items: [], facts: [] })
  const evidence = observationEvidence([
    { speaker: 0, startSec: 0, endSec: 30, text: 'Our goal for today is to explain why some solutions conduct. Why do you think salt water lights the bulb?' },
    { speaker: 1, startSec: 33, endSec: 40, text: 'Because the salt breaks into charged pieces that can move around in the water.' },
    { speaker: 0, startSec: 41, endSec: 60, text: 'Good. What makes you say charged? Turn and talk with your partner for one minute.' },
  ])
  assert.ok(evidence.facts.every((f) => !/talk time|second by second|followed up|uninterrupted/i.test(f)))
})

const REPLY = `<about>An 8th grade science lesson on conductivity, with a demonstration and pair work.</about>
<plan_vs_lesson>none</plan_vs_lesson>
<component><code>2a</code><recording>none</recording><notes>none</notes><level>3</level><reason>You saw warm, respectful talk in pairs.</reason><disagreement>none</disagreement><next_step>none</next_step></component>
<component><code>2b</code><recording>none</recording><notes>none</notes><level>4</level><reason>Invented.</reason><disagreement>none</disagreement><next_step>none</next_step></component>
<component><code>2c</code><recording>none</recording><notes>N1</notes><level>2</level><reason>Your note N1 says materials took time.</reason><disagreement>none</disagreement><next_step>Have materials on tables before the bell.</next_step></component>
<component><code>2d</code><recording>none</recording><notes>none</notes><level>3</level><reason>x</reason><disagreement>none</disagreement><next_step>none</next_step></component>
<component><code>2e</code><recording>none</recording><notes>none</notes><level>3</level><reason>x</reason><disagreement>none</disagreement><next_step>none</next_step></component>
<component><code>3a</code><recording>1</recording><notes>none</notes><level>3</level><reason>The goal was stated in moment 1.</reason><disagreement>none</disagreement><next_step>none</next_step></component>
<component><code>3b</code><recording>2</recording><notes>none</notes><level>3</level><reason>Students explained their thinking.</reason><disagreement>The audio heard little pair talk, but you saw most groups discussing.</disagreement><next_step>none</next_step></component>`

test('a level needs a source; tagged notes stay with their component; references are cleaned', () => {
  const items = [
    { kind: 'Stated learning goal', timestampSec: 5, text: 'Our goal for today is to explain why some solutions conduct.' },
    { kind: 'Student response', timestampSec: 33, text: 'Because the salt breaks into charged pieces.' },
  ]
  const notes = [{ atSec: 200, text: 'Materials took four minutes to hand out', code: null }, { atSec: 400, text: 'Word wall current', code: '2e' }]
  const report = parseObservationReport(REPLY, { items, answers: { climate: 'warm', management: 'smooth', understanding: 'not_observed' }, notes, recordingMissing: false, planning: null })
  assert.ok(report)
  const by = Object.fromEntries(report!.components.map((c) => [c.code, c]))
  assert.equal(by['2a'].level, 3, 'an answer is evidence')
  assert.equal(by['2b'].level, null, 'no answer, note or moment: not enough evidence')
  assert.equal(by['2c'].level, 2)
  assert.deepEqual(by['2c'].notes.map((n) => n.atSec), [200])
  assert.ok(!by['2c'].reason.includes('N1'), 'note numbers are ours')
  assert.deepEqual(by['2e'].notes.map((n) => n.text), ['Word wall current'], 'a tagged note always sits with its component')
  assert.equal(by['2e'].level, 3)
  assert.equal(by['3a'].level, 3, 'a cited moment is evidence even when the answer is not')
  assert.ok(!/moment 1/.test(by['3a'].reason))
  assert.equal(by['3b'].disagreement, 'The audio heard little pair talk, but you saw most groups discussing.')
  assert.equal(by['3c'].level, null, 'a component the model skipped is not enough evidence')
  assert.equal(by['3b'].observed, null, '3b has no question')
  assert.equal(by['2d'].observed?.answer, 'Smoothly', 'one management answer feeds both 2c and 2d')
  assert.equal(by['2d'].level, 3)
  assert.equal(by['3d'].observed?.answer, 'Not observed')
  assert.equal(by['3d'].level, null, 'Not observed is no evidence')
  assert.equal(report!.planVsLesson, null)
})

test('a reply missing most components is refused', () => {
  assert.equal(parseObservationReport('<about>x</about>', { items: [], answers: {}, notes: [], recordingMissing: true, planning: null }), null)
})

test('the prompt carries the answers, notes and plan, and says when there is no recording', () => {
  const prompt = buildObservationPrompt({
    evidence: { items: [], facts: [] },
    answers: { engagement: 'half' },
    notes: [{ atSec: 125, text: 'Back table off task', code: '3c' }],
    closingNote: 'Fire drill cut the end short.',
    plan: [{ ref: 'Objective', text: 'Students will explain conductivity.' }],
    context: { subject: 'Science', grade: '8th', lessonTitle: 'Conductivity', durationSec: 1500 },
    sharedRules: '',
  })
  assert.match(prompt, /3c \(Student engagement\) — .* Observer's answer: About half/)
  assert.match(prompt, /N1 \(2:05, tagged 3c\) Back table off task/)
  assert.match(prompt, /Fire drill cut the end short/)
  assert.match(prompt, /\(1\) Objective: Students will explain conductivity/)
  assert.match(prompt, /No usable recording/)
})

test('the final scoring: rated components only, by domain, halves round up', () => {
  const c = (domain: string, level: 1 | 2 | 3 | 4 | null) => ({ domain, level }) as never
  const score = observationScore({
    planning: [c('Domain 1', 4), c('Domain 1', null)],
    components: [c('Domain 2', 3), c('Domain 2', 4), c('Domain 3', 3), c('Domain 3', 2)],
  })
  assert.equal(score.rated, 5)
  assert.equal(score.of, 6)
  assert.equal(score.average, 3.2)
  assert.equal(score.level, 3)
  assert.deepEqual(score.domains.map((d) => [d.domain, d.average]), [['Domain 1', 4], ['Domain 2', 3.5], ['Domain 3', 2.5]])
  assert.equal(observationScore({ planning: null, components: [c('Domain 2', 3), c('Domain 2', 4)] }).level, 4, '3.5 is 4')
  assert.equal(observationScore({ planning: null, components: [c('Domain 2', null)] }).average, null)
})

test('Domain 4 is the supervisor’s alone: it starts empty and counts only where rated', () => {
  const blank = professionalDefaults()
  assert.deepEqual(blank.map((c) => c.code), ['4a', '4b', '4c', '4d', '4e', '4f'])
  assert.ok(blank.every((c) => c.level == null && c.reason === ''))
  const c = (domain: string, level: 1 | 2 | 3 | 4 | null) => ({ domain, level }) as never
  const unrated = observationScore({ planning: null, components: [c('Domain 2', 3)], professional: blank })
  assert.equal(unrated.of, 1, 'an untouched Domain 4 is left out, not counted as "not enough evidence"')
  const rated = observationScore({ planning: null, components: [c('Domain 2', 3)], professional: [{ ...blank[0], level: 4 }, ...blank.slice(1)] })
  assert.equal(rated.average, 3.5)
  assert.equal(rated.domains.at(-1)!.domain, PROFESSIONAL_DOMAIN)
})

test('Content Specialist notes are a source: cited ones count as evidence and never leak their numbers', () => {
  const reply = componentDefs()
    .map((d) => `<component><code>${d.code}</code><recording>none</recording><notes>none</notes><content>${d.code === '3a' ? 'C1' : 'none'}</content><level>${d.code === '3a' ? 4 : 3}</level><note>From (C1, C2) the explanation was accurate.</note></component>`)
    .join('')
  const report = parseObservationReport(`<about>A lesson.</about>${reply}`, {
    items: [],
    answers: {},
    notes: [],
    contentNotes: [{ label: 'Accurate', text: 'Ions explained correctly.', timestampSec: 60 }],
    recordingMissing: true,
    planning: null,
  })!
  const by = Object.fromEntries(report.components.map((x) => [x.code, x]))
  assert.equal(by['3a'].level, 4)
  assert.deepEqual(by['3a'].contentNotes, [{ label: 'Accurate', text: 'Ions explained correctly.' }])
  assert.equal(by['3b'].level, null, 'no source cited: not enough evidence')
  assert.ok(!by['3a'].reason.includes('C1'))
  assert.equal(by['3a'].reason, 'From, the explanation was accurate.'.replace('From,', 'From'), 'no brackets or commas left behind')
  const prompt = buildObservationPrompt({
    evidence: { items: [], facts: [] },
    answers: {},
    notes: [],
    contentNotes: [{ label: 'Accurate', text: 'Ions explained correctly.', timestampSec: 60 }],
    closingNote: null,
    plan: null,
    context: { subject: null, grade: null, lessonTitle: null, durationSec: null },
    sharedRules: '',
  })
  assert.match(prompt, /C1 \(1:00, Accurate\) Ions explained correctly\./)
  assert.match(prompt, /Lean high\. 3 is the starting point/)
  assert.match(prompt, /Never go lower because the recording heard little/)
  assert.match(prompt, /write it AS the supervisor, to the teacher/)
  assert.match(prompt, /One thing to try:/)
  assert.equal(report.combined, true)
})

function comp(code: string, level: number | null, extra: Partial<ObservationComponent> = {}): ObservationComponent {
  return {
    code, name: code, domain: 'Domain 3', suggestedLevel: level, level, reason: 'I saw...',
    observed: { question: 'Q?', answer: 'Smoothly' }, notes: [{ atSec: 5, text: 'note', code }],
    recording: [{ kind: 'question', timestampSec: 10, text: 'Why?' } as never], disagreement: 'differs', nextStep: null,
    contentNotes: [{ label: 'Accuracy', text: 'ok' }], ...extra,
  }
}

test('every rated level must be confirmed; unrated items and Domain 4 never need it', () => {
  const report = { components: [comp('3a', 3), comp('3b', null), comp('3c', 2)], planning: null, confirmed: ['3a'] }
  assert.deepEqual(unconfirmedCodes(report), ['3c'])
  assert.deepEqual(unconfirmedCodes({ ...report, confirmed: undefined }), ['3a', '3c'])
  assert.deepEqual(unconfirmedCodes({ ...report, confirmed: ['3a', '3c'] }), [])
})

test('the teacher copy carries the observer\'s level only, and no sources on a combined report', () => {
  const base: ObservationReport = {
    version: 1, generatedAt: '', frameworkName: 'F', about: '', planVsLesson: null, planning: null,
    components: [comp('3b', 3, { suggestedLevel: 2 })], comments: null, recordingMissing: false, confirmed: ['3b'], combined: true,
  }
  const t = reportForTeacher(base)
  assert.equal(t.components[0].suggestedLevel, 3)
  assert.equal(t.components[0].level, 3)
  assert.deepEqual([t.components[0].notes, t.components[0].recording, t.components[0].observed, t.components[0].disagreement, t.components[0].contentNotes], [[], [], null, null, undefined])
  assert.equal('confirmed' in t, false)
  // Older, uncombined reports showed their sources to the teacher: kept.
  const old = reportForTeacher({ ...base, combined: false })
  assert.equal(old.components[0].notes.length, 1)
  assert.equal(old.components[0].suggestedLevel, 3)
})
