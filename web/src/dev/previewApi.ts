// Development only. Answers /api/* from canned data so the real pages can be
// opened and clicked through on a laptop without a backend.
//
// This exists because the local server's .env points at the production
// database, so it is never run here — which used to mean the only way to see a
// page was a standalone mock outside the real Layout, and a standalone mock
// cannot catch anything about the page's actual shell, routing, or the forms
// as they are really wired. So the preview is turned on at the real address
// instead: /lesson-planning?preview=1 renders the real route, inside the real
// Layout, through the real components, and only the network is fake.
//
// Never reaches production: main.tsx imports this dynamically behind
// `import.meta.env.DEV`, which the build replaces with `false`.

import { focusLineKey } from '../lib/focusLine'
import { OBSERVATION_QUESTIONS } from '../lib/observationQuestions'
import { unconfirmedCodes, type ObservationReport } from '../lib/api'

type Json = Record<string, unknown>

const PROFILE: Json = {
  id: 'preview',
  email: 'preview.teacher@wivoza.com',
  name: 'Preview Teacher',
  // `?admin=1` makes the preview an org admin, which is what the /admin route
  // guard checks — without it the page redirects home and cannot be looked at.
  // `?superadmin=1` opens Wivoza's own pages (Platform users).
  role: new URLSearchParams(window.location.search).has('superadmin')
    ? 'superadmin'
    : new URLSearchParams(window.location.search).has('admin')
      ? 'org_admin'
      : 'teacher',
  // `?leader=assistant` (or district, building, teacher_leader) turns on
  // Leader's Corner at that level, as a superadmin would.
  leaderLevel: new URLSearchParams(window.location.search).get('leader'),
  // `?supervisor=1` makes this account someone's supervisor, so Shared
  // Self Evaluations appears in the sidebar.
  supervisesCount: new URLSearchParams(window.location.search).has('supervisor') ? 2 : 0,
  observationsReceived: new URLSearchParams(window.location.search).has('observed') ? 1 : 0,
  planReviewsReceived: new URLSearchParams(window.location.search).has('observed') ? 1 : 0,
  walkthroughsReceived: new URLSearchParams(window.location.search).has('observed') ? 1 : 0,
  // `?teaches=1` makes the preview supervisor one who also teaches.
  alsoTeaches: new URLSearchParams(window.location.search).has('teaches'),
  jobTitle: 'Teacher',
  schoolName: 'Preview Middle School',
  teachingGoal: null,
  // Two grades and two subjects, so the "pick the one this lesson is for"
  // chips actually appear.
  gradeLevels: '7th,8th',
  subjects: 'Science,Math',
  experienceLevel: 'early',
  onboardingProgress: null,
  onboardingCompletedAt: '2026-01-01T00:00:00.000Z',
  termsAcceptedAt: '2026-01-01T00:00:00.000Z',
  ageConfirmedAt: '2026-01-01T00:00:00.000Z',
  audioRetentionDays: null,
  talkVoice: null,
  focusMetric: null,
  coachMemory: null,
  coachMemoryEnabled: true,
  // `?free=1` is a teacher on the Free plan, so the upgrade buttons, prices
  // and the sidebar's Plus card can be looked at before they ship.
  plan: new URLSearchParams(window.location.search).has('free') ? 'free' : 'plus',
  planStatus: 'active',
  plusAccess: new URLSearchParams(window.location.search).has('free') ? null : 'subscription',
  // `?focus=1` puts the preview teacher in a school with a shared Coaching
  // Priority, so the invitation, the Profile control and the labelled idea in
  // a built lesson can be looked at.
  organizationId: new URLSearchParams(window.location.search).has('focus') ? 'preview-org' : null,
  organization: new URLSearchParams(window.location.search).has('focus') ? { name: 'Maple Ridge Academy' } : null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

const SEQUENCE = [
  {
    minutes: 7,
    title: 'Launch: the bag that leaks',
    teacher: 'Hold up the dialysis bag. Ask what they expect to happen to the iodine and why.',
    students: 'Write one prediction and one reason in their notebooks, then share with a partner.',
  },
  {
    minutes: 18,
    title: 'Investigation',
    teacher: 'Circulate. Ask each pair what their evidence rules out, not just what they saw.',
    students: 'Run the test in pairs and record what changes colour and what does not.',
  },
  {
    minutes: 12,
    title: 'Make sense of it together',
    teacher: 'Collect what pairs noticed. Ask: if the membrane blocked everything, what would we have seen?',
    students: 'Argue for one explanation using their own data.',
  },
  {
    minutes: 8,
    title: 'Name the idea, then exit ticket',
    teacher: 'Introduce "selectively permeable". Connect it back to the predictions on the board.',
    students: 'Write the exit ticket on their own.',
  },
]

const PREVIEW_FOCUS = {
  name: 'Academic Discussions',
  purpose: 'Students explain their reasoning, build on each other\'s ideas, and test claims with evidence.',
  looksLike: 'A question goes to pairs before anyone answers it.\nStudents respond to each other, not only to the teacher.\n"I agree, and…" / "I see it differently because…"',
  whenItFits: 'A question with more than one defensible answer.\nComparing sources, methods or solutions.',
  ideas: 'Two minutes of turn-and-talk before taking answers.\n"Who can add to what was just said?"\nOne claim, one piece of evidence, one challenge.',
  whenNotToUse: 'Introducing brand-new vocabulary or procedures.\nTimed practice, assessments, safety instructions.',
}

/// The teacher's own answer in this preview, kept for the page's lifetime.
// `?focus=on` starts with the teacher already having turned it on.
let previewDebriefIdea: Json | null = null
let previewFocusState: string | null = new URLSearchParams(window.location.search).get('focus') === 'on' ? 'on' : null

function previewSchoolFocus(method: string, body: Json): Json {
  // Like the real route: a teacher with no school has no school focus.
  if (!new URLSearchParams(window.location.search).has('focus')) return { items: [] }
  if (method === 'PUT') previewFocusState = String(body.state)
  return {
    items: [
      {
        id: 'preview-priority',
        ...PREVIEW_FOCUS,
        state: previewFocusState,
        needsChoice: previewFocusState == null,
        changed: false,
        changeNote: null,
        startsOn: '2026-10-27T00:00:00.000Z',
        endsOn: '2027-01-23T00:00:00.000Z',
      },
    ],
  }
}

/// Coaching Priorities on the admin side, as an in-memory list so drafting,
/// saving and sharing can be clicked through.
const previewPriorities: Json[] = []

function previewAdminPriorities(path: string, method: string, body: Json): Json {
  const clean = path.split('?')[0]
  const now = new Date().toISOString()
  if (clean.endsWith('/draft')) {
    return { draft: PREVIEW_FOCUS, warning: null }
  }
  const publish = clean.match(/coaching-priorities\/([^/]+)\/publish$/)
  const archive = clean.match(/coaching-priorities\/([^/]+)\/archive$/)
  const one = clean.match(/coaching-priorities\/([^/]+)$/)
  const find = (id: string) => previewPriorities.find((p) => p.id === id)
  if (publish) return Object.assign(find(publish[1]) ?? {}, { status: 'active', publishedAt: now })
  if (archive) return Object.assign(find(archive[1]) ?? {}, { status: 'archived' })
  if (one && method === 'PATCH') {
    const p = find(one[1]) ?? {}
    if (body.change === 'meaning') Object.assign(p, { version: Number(p.version ?? 1) + 1, changeNote: body.changeNote })
    const { change: _c, changeNote: _n, ...fields } = body
    return Object.assign(p, fields, { updatedAt: now })
  }
  if (method === 'POST') {
    const created = { id: `preview-priority-${previewPriorities.length + 1}`, status: 'draft', version: 1, changeNote: null, publishedAt: null, createdAt: now, updatedAt: now, ...body }
    previewPriorities.push(created)
    return created
  }
  return { items: previewPriorities, maxActive: 2 }
}

function lesson(overrides: Json = {}): Json {
  return {
    // `?focus=skip`: the focus was considered and left out of this lesson.
    ...(new URLSearchParams(window.location.search).get('focus') === 'skip'
      ? {
          schoolFocusIdea: {
            priorityId: 'preview-priority',
            name: 'Academic Discussions',
            skipped: true,
            reason: 'Introducing brand-new vocabulary or procedures.',
          },
        }
      : {}),
    ...(new URLSearchParams(window.location.search).has('focus') && new URLSearchParams(window.location.search).get('focus') !== 'skip'
      ? {
          schoolFocusIdea: {
            priorityId: 'preview-priority',
            name: 'Academic Discussions',
            text: 'If it fits your goal, end the dialysis bag lab with three minutes in pairs: each pair agrees on why the starch stayed in the bag, then the next pair to share has to add to or challenge the last answer. It uses what they just saw, so it adds minutes, not a new activity.',
          },
        }
      : {}),
    id: 'preview-lesson',
    mode: 'generated',
    objective: 'Students will be able to explain why a cell membrane lets some things through and not others.',
    unitName: 'Cells & Systems',
    essentialQuestion: 'What makes something alive?',
    standard: 'MS-LS1-2',
    subject: 'Science',
    gradeLevel: '7th',
    planText: null,
    feedback: null,
    rating: null,
    doNow: null,
    agenda: null,
    closure: null,
    hots: null,
    homework: null,
    saved: false,
    shareToken: null,
    createdAt: new Date().toISOString(),
    conversation: [],
    suggestedRevision: null,
    deliveryCoaching: null,
    fileName: null,
    slideCount: null,
    presentationReview: null,
    planKind: 'full',
    durationMinutes: 45,
    additionalContext: null,
    sourceMaterial: null,
    approach: 'Inquiry, then naming the idea',
    successCriteria: '- I can name two things a membrane does\n- I can explain what would happen without one',
    materials: '- Dialysis tubing, iodine, starch solution\n- One beaker per pair',
    sequence: SEQUENCE,
    checks: [
      {
        when: 'After the prediction',
        check: 'Pairs hold up a whiteboard with their prediction and one reason.',
        lookFor: 'A reason that names what crosses the barrier, not just "it leaks".',
      },
      {
        when: 'During the sense-making discussion',
        check: 'Ask two pairs to say what their data rules out.',
        lookFor: 'Students using their own observation as evidence rather than repeating the textbook phrase.',
      },
    ],
    misconceptions: [
      {
        belief: 'Students often think the membrane is a solid wall that blocks everything.',
        surface: 'Ask whether water gets in, and how they know from today’s results.',
        response: 'Compare it to a screen door rather than a brick wall, then point back to the iodine.',
      },
      {
        belief: 'Students often treat "semi-permeable" as a property of the liquid rather than the membrane.',
        surface: 'Swap the liquids in a hypothetical and ask what changes.',
        response: 'Keep the liquid fixed and change the barrier, so the variable is visible.',
      },
    ],
    exitTicket: {
      task: 'In two sentences, explain why a cell without a membrane could not survive.',
      expected: 'Names control of what enters and leaves the cell.',
      signals: 'A strong answer names selectivity. A partial one says "it holds things in". A confused one describes the membrane as a wall.',
      nextStep: 'If most answers stop at "it holds things in", open tomorrow with the screen-door comparison.',
    },
    quickIdeas: null,
    pendingAdaptation: null,
    versionHistory: null,
    ...overrides,
  }
}

const IDEAS: Json = lesson({
  id: 'preview-ideas',
  planKind: 'ideas',
  approach: null,
  successCriteria: null,
  materials: null,
  sequence: null,
  checks: null,
  misconceptions: null,
  exitTicket: null,
  quickIdeas: [
    { title: 'The bag that leaks', how: 'Set up dialysis tubing with starch and drop it in iodine before you say anything. Students predict, then watch. You get the whole idea of selective permeability from one demo they argued about first.' },
    { title: 'Screen door, not brick wall', how: 'Give pairs two pictures and ask which one a membrane is more like, and why. The wrong answer is the common misconception, so you hear it early rather than on the test.' },
    { title: 'Sort the molecules', how: 'Cards with oxygen, water, glucose, starch, sodium. Pairs sort them into "gets through" and "needs help", then defend one borderline card to the class.' },
  ],
})

const ADAPTED_SEQUENCE = [
  { minutes: 5, title: 'Launch: the bag that leaks', teacher: 'Hold up the bag. One question: what will happen, and why?', students: 'Write a prediction and one reason.' },
  { minutes: 13, title: 'Investigation', teacher: 'Circulate. Ask what their evidence rules out.', students: 'Run the test in pairs and record what changes.' },
  { minutes: 8, title: 'Name the idea, then exit ticket', teacher: 'Introduce "selectively permeable" and tie it to the board.', students: 'Write the exit ticket.' },
  { minutes: 4, title: 'Exit ticket', teacher: 'Collect at the door.', students: 'Two sentences, on their own.' },
]

const FEEDBACK: Json = lesson({
  id: 'preview-feedback',
  mode: 'feedback',
  planKind: null,
  approach: null,
  durationMinutes: null,
  successCriteria: null,
  materials: null,
  sequence: null,
  checks: null,
  misconceptions: null,
  exitTicket: null,
  objective: null,
  planText: 'Do Now: three questions on the board.\n\nMini-lesson: explain diffusion, then the membrane.\n\nGroup work: the dialysis bag lab.\n\nExit: what did you learn?',
  feedback:
    'The lab is doing real work here — students see the thing before they are asked to name it, and that order is right.\n\nTwo places it will wobble. The mini-lesson gives away the answer before the bag goes in the beaker, so the lab becomes confirmation rather than investigation. And "what did you learn?" will get you a sentence about the colour, not about selectivity.',
  conversation: [
    { role: 'user', text: 'my plan' },
    { role: 'assistant', text: 'Here is my read of it.' },
  ],
})

// Home's "Your next step" is a priority list, and only one rule fires at a
// time, so a single fixture can only ever show one of them. `?home=` names
// which tools the preview teacher has already used, and everything Home reads
// answers from that — `?preview=1&home=talk,planning` is a teacher who has
// used those two and nothing else. Empty means a brand-new teacher.
function homeTools(): Set<string> {
  const raw = new URLSearchParams(window.location.search).get('home')
  return new Set((raw ?? '').split(',').map((t) => t.trim()).filter(Boolean))
}

function daysAgo(n: number): string {
  return new Date(Date.now() - n * 24 * 60 * 60 * 1000).toISOString()
}

// A recorded lesson that finished analysis. `reflect` is what Home's
// "reflect on your last lesson" rule looks for.
function audioSession(id: string, studentTalkPct: number, days: number, reflected: boolean): Json {
  return {
    id,
    teacherName: 'Preview Teacher',
    classSubject: 'Science',
    period: '3',
    gradeLevel: '7th',
    sessionDate: daysAgo(days),
    consentConfirmed: true,
    status: 'analyzed',
    durationSec: 2700,
    teacherTalkPct: 100 - studentTalkPct,
    studentTalkPct,
    questionCount: 14,
    higherOrderPct: 36,
    avgWaitTimeSec: 2.4,
    cfuCount: 5,
    metricsDetail: {
      teacherWordsPerMinute: 150 + ((days * 7) % 70),
      longestTeacherMonologueSec: 120 + ((days * 23) % 300),
      waitTime2Sec: Math.round((0.4 + ((days * 3) % 25) / 10) * 10) / 10,
      waitTime2SampleCount: 4 + (days % 9),
      higherOrderQuestionCount: (days * 3) % 9,
      followUpQuestionCount: days % 5,
      studentVoiceSegments: 8 + (days % 20),
    },
    highlights: null,
    phases: null,
    questionLog: null,
    cfuLog: null,
    feedbackLog: null,
    reflectConversation: reflected ? [{ role: 'coach', text: 'What stood out?' }] : [],
    createdAt: daysAgo(days),
    updatedAt: daysAgo(days),
  }
}

/// A whole analyzed lesson, rich enough that every Insights section has
/// something in it — including the two lenses and the student-talk focus card,
/// which are the parts whose placement is easiest to get wrong and impossible
/// to check from a list of sessions.
// The escalation read (server/src/lib/escalation.ts), with the real shape of
// a found spiral: a run of asks climbing from a named consequence to a student
// being separated, plus the teacher's own back-reference to an earlier ask.
// Numbers deliberately absent from the copy — only the moment and the rung.
function escalationFixture(): Json {
  const tools = homeTools()
  if (tools.has('escalation_unheard')) {
    return {
      state: 'not_measurable',
      reason:
        'Only about 15% of this recording came through as speech the microphone could resolve, so this can\u2019t tell you whether attention held. A quiet transcript here means the mic lost the room — group work, distance, voices over each other — not that the room was quiet.',
      peakRung: null,
      clusters: [],
      repeatedAsks: [],
      capturedSharePct: 15,
    }
  }
  if (tools.has('escalation_none')) {
    return { state: 'confirmed_none', reason: null, peakRung: null, clusters: [], repeatedAsks: [], capturedSharePct: 67 }
  }
  return {
    state: 'found',
    reason: null,
    peakRung: 'removal',
    clusters: [
      {
        startSec: 794,
        endSec: 835,
        bidCount: 5,
        fromRung: 'consequence',
        topRung: 'removal',
        climbed: true,
        quote: 'We\u2019re not working together today.',
      },
      // A second, milder run — stored but never shown, so this fixture also
      // proves the page shows one moment rather than the list.
      { startSec: 587, endSec: 598, bidCount: 3, fromRung: 'attention', topRung: 'behaviour', climbed: true, quote: null },
    ],
    repeatedAsks: [{ timestampSec: 587, quote: 'Excuse me? What did I say?' }],
    capturedSharePct: 48,
    // Keeping learning on track. The second episode is the read of the real
    // lesson (13:14-13:55); the first is illustrative — on the real lesson
    // only 20:16 was confirmed as a break in the explanation, which on its
    // own is routine. `home=ontrack_routine` shows exactly that.
    episodes: [
      ...(tools.has('ontrack_routine')
        ? []
        : [
            {
              startSec: 1216, endSec: 1228, expectation: 'talking', interruptedExplanation: true, quickRepeats: false, climbed: false, backReference: false,
              lead: { quote: 'Gotta keep it down, everybody.', timestampSec: 1216 },
              more: [{ quote: 'Eyes forward, buddy.', timestampSec: 1228 }],
              title: 'Reminders about talking broke into your explanation',
              pattern: 'Between 20:16 and 20:28 you stopped your explanation more than once to address behavior (mostly talking), then picked it back up. Whether students settled each time can\u2019t be heard on the recording.',
              nextStep: 'Before the next explanation, set the voice level once and wait for it to hold before you start, so it doesn\u2019t need saying mid-sentence.',
            },
          ]),
      {
        startSec: 794, endSec: 835, expectation: null, interruptedExplanation: false, quickRepeats: true, climbed: true, backReference: false,
        lead: { quote: 'We\u2019re not working together today.', timestampSec: 825 },
        more: [
          { quote: 'Robert and Aramis, if I have to talk to you guys again, it\u2019s going to be a DBS.', timestampSec: 794 },
          { quote: 'Working alone on this one.', timestampSec: 827 },
          { quote: 'I don\u2019t wanna start giving out DPSs.', timestampSec: 835 },
        ],
        title: 'It took several asks to get the room back',
        pattern: 'Between 13:14 and 13:55 you asked several times in quick succession: the first ask didn\u2019t hold, and the asks grew firmer as they went. Whether students settled each time can\u2019t be heard on the recording.',
        nextStep: 'Decide ahead of time what follows a second reminder, so a third ask doesn\u2019t have to carry more force.',
      },
    ],
    interruptions: [{ timestampSec: 1216, quote: 'Gotta keep it down, everybody.' }, ...(tools.has('ontrack_routine') ? [] : [{ timestampSec: 1228, quote: null }])],
    // Repeated redirections, as the real read of this lesson returned it
    // (2026-10-20). `home=redirect_none` shows the empty state.
    repeatedRedirections: tools.has('redirect_none')
      ? {
          state: 'none',
          headline: 'No repeated redirection pattern detected in the captured speech.',
          coverageNote: 'Your voice was heard throughout this recording.',
          heardThroughout: true,
          silentStretches: [],
          findings: [],
          corrections: [{ quote: "Don't don't feel comfortable. Can you get your Chromebook up on your desk and get working on", timestampSec: 798, expectation: 'devices', label: 'Phones and devices' }],
        }
      : {
          state: 'found',
          headline: null,
          coverageNote: 'No speech was captured from 0:00 to 4:29.',
          heardThroughout: false,
          silentStretches: [{ startSec: 0, endSec: 269 }],
          findings: [
            {
              expectation: 'talking', kind: 'recurring', startSec: 587, endSec: 1216,
              title: 'Repeated reminders about talking',
              pattern: 'Across the lesson, from 9:47 to 20:16, you returned several times to asking students to stop talking.',
              lead: { quote: 'Robert and Aramis, if I have to talk to you guys again, it\u2019s going to be a DBS.', timestampSec: 794 },
              more: [
                { quote: 'I don\u2019t wanna start giving out DPSs.', timestampSec: 835 },
                { quote: 'Gotta keep it down, everybody.', timestampSec: 1216 },
              ],
            },
          ],
          corrections: [
            { quote: null, timestampSec: 587, expectation: 'talking', label: 'Talking' },
            { quote: 'Robert and Aramis, if I have to talk to you guys again, it\u2019s going to be a DBS.', timestampSec: 794, expectation: 'talking', label: 'Talking' },
            { quote: 'We\u2019re not working together today.', timestampSec: 825, expectation: 'work', label: 'Getting back to work' },
            { quote: 'I don\u2019t wanna start giving out DPSs.', timestampSec: 835, expectation: 'talking', label: 'Talking' },
            { quote: 'So, guys, why are we standing up and walking?', timestampSec: 1105, expectation: 'seats', label: 'Staying in seats' },
            { quote: 'Gotta keep it down, everybody.', timestampSec: 1216, expectation: 'talking', label: 'Talking' },
            { quote: 'Eyes up front, River.', timestampSec: 1336, expectation: 'attention', label: 'Attention' },
          ],
        },
  }
}

/// `?climate=1`: the creative writing warm-up's directions — a time cue, two
/// materials instructions and the one that started the work — with their
/// routine types, so Climate & Routines' scoring can be looked at.
function withClimate(report: Json): Json {
  if (!new URLSearchParams(window.location.search).has('climate')) return report
  const moves = (report.teachingMoves ?? {}) as Json
  return {
    ...report,
    teachingMoves: {
      ...moves,
      directions: [
        { quote: 'One more minute.', timestampSec: 373, parts: ['time'] },
        { quote: 'If you do not have a Trevor Noah book, get up and get it.', timestampSec: 690, parts: ['task'] },
        { quote: "We're only gonna listen to the first half of the chapter, then you'll do a reflection after.", timestampSec: 704, parts: ['task', 'steps', 'product'] },
        { quote: 'If you do not have a physical book, I would like you to grab one.', timestampSec: 734, parts: ['task'] },
      ],
      routines: {
        directionTypes: [
          { timestampSec: 373, type: 'finish' },
          { timestampSec: 690, type: 'materials' },
          { timestampSec: 704, type: 'start' },
          { timestampSec: 734, type: 'materials' },
        ],
        helpInvites: [],
      },
    },
  }
}

/// `?nostudents=1`: every line put down to the teacher, as when the
/// transcription told no student apart, so the report's handling of a lesson
/// with no student voice can be looked at.
function withNoStudents(report: Json): Json {
  if (!new URLSearchParams(window.location.search).has('nostudents')) return report
  const segments = (report.segments ?? []) as Json[]
  return { ...report, segments: segments.map((seg) => ({ ...seg, speakerLabel: 'Teacher' })) }
}

function previewReport(): Json {
  const previewSoundTimeline = (): Json => {
    const words = [60, 120, 240, 300, 310, 340, 420, 505, 540, 620, 640, 700, 900, 980]
    let seconds = ''
    let wordsSec = 0
    let soundSec = 0
    let quietSec = 0
    for (let sec = 0; sec < 1380; sec++) {
      const c = words.some((w) => sec >= w && sec < w + 6)
        ? 'w'
        : sec < 60 || (sec >= 720 && sec < 900) || sec >= 1250
          ? 's'
          : 'q'
      seconds += c
      if (c === 'w') wordsSec++
      else if (c === 's') soundSec++
      else quietSec++
    }
    return {
      seconds,
      wordsSec,
      soundSec,
      quietSec,
      soundRuns: [
        { startSec: 0, endSec: 60 },
        { startSec: 720, endSec: 900 },
        { startSec: 1250, endSec: 1380 },
      ],
    }
  }
  // The real transcript carries its own end time per segment. seg() forced a
  // uniform six seconds, which made anything derived from segment DURATION —
  // words a minute, a pause between turns — an artifact of the fixture rather
  // than a reading of a lesson.
  const realSeg = (speakerLabel: 'Teacher' | 'Student', startSec: number, endSec: number, text: string): Json => ({
    id: `seg-${startSec}`,
    speakerLabel,
    startSec,
    endSec,
    text,
  })
  return {
    ...(audioSession('preview-report', 22, 1, true) as Record<string, unknown>),
    teacherTalkPct: 34.3,
    studentTalkPct: 13.5,
    durationSec: 1358,
    // `?room=1`: the per-second breakdown, so the five voices (tiles and
    // strip) can be looked at; without it the report shows the older split.
    metricsLogs: {
      ...(new URLSearchParams(window.location.search).has('room')
        ? { roomTrace: 'q'.repeat(40) + ('t'.repeat(60) + 'g'.repeat(40) + 's'.repeat(10) + 'x'.repeat(30) + 'o'.repeat(20) + 'q'.repeat(10)).repeat(8) + 't'.repeat(78) }
        : {}),
      // As the server stores them (server lib/pauseGates.ts, teacherPause.ts);
      // the page only shows them.
      pauseGates: { version: 1, waitTime: { shown: true }, waitTime2: { shown: true } },
      calledOnLog: [{ timestampSec: 319.8 }],
      // As server lib/studentWords.ts stores them: students' words inside a
      // teacher line, cut out for the Student Talk transcript.
      studentSpans: [
        { lineStartSec: 319.79, startSec: 319.79, endSec: 321.6, text: 'an iron that was a meter.' },
        { lineStartSec: 319.79, startSec: 329.4, endSec: 331.55, text: 'Oh, I actually also said the' },
      ],
      thinkTime: {
        version: 1,
        average: 1.4,
        reason: null,
        questions: [
          { timestampSec: 1127.2749, sec: 2.1 },
          { timestampSec: 1154.435, sec: 0.7 },
        ],
      },
      teacherPause: {
        version: 1,
        average: 3.7,
        reason: null,
        foldedCount: 1,
        questionCount: 7,
        thinking: [
          { timestampSec: 1127.2749, text: 'Based on the past, what do you think was the main cause for the fall of the bromine business?', sec: 4.2, answered: true },
          { timestampSec: 1154.435, text: 'So of the six right here, which one would you think would fall under earthquakes?', sec: 3.1, answered: false },
        ],
      },
    },
    status: 'analyzed',
    classSubject: 'World history',
    metricsDetail: {
      totalDurationSec: 1358,
      // The low-capture mode has to lower these too, not just the escalation
      // state: the header's trust line reads coverage from here, and a
      // fixture where the card says 15% while the header says nine of nine
      // metrics measured confidently is exactly the contradiction this whole
      // change exists to remove.
      ...(homeTools().has('escalation_unheard')
        ? { teacherTalkSec: 129, studentTalkSec: 73 }
        : { teacherTalkSec: 466, studentTalkSec: 183.6 }),
      // The envelope's split of the rest, as the server stores it. With
      // `home=split` the Summary shows Sound, no words and Quiet as two tiles.
      ...(homeTools().has('split') ? { quietSec: 480, unresolvedSec: 229 } : {}),
      studentVoiceSegments: 67,
      longestTeacherMonologueSec: 80,
      recallQuestionCount: 3,
      higherOrderQuestionCount: 4,
      followUpQuestionCount: 3,
      waitTimeSampleCount: 4,
      teacherWordsPerMinute: 214,
      waitTime2Sec: 2,
      waitTime2SampleCount: 24,
      firstWordSec: 270,
      // `home=split` shows the quiet / could-not-make-out breakdown that a
      // recording with a loudness envelope produces. Without the flag the
      // fixture has no envelope, which is every lesson recorded before this
      // shipped — and that path must keep showing one combined slice.
      ...(homeTools().has('split') ? { quietSec: 200, unresolvedSec: 324 } : {}),
      // `home=imbalance` reproduces the real lesson that prompted this card:
      // six redirections and no detected encouragement. It is the case the
      // wording has to get right, because a zero here is a detector limit far
      // more often than it is a fact about the teacher.
      ...(homeTools().has('imbalance')
        ? { redirectionCount: 6, positivePhraseCount: 0, correctivePhraseCount: 1 }
        : { redirectionCount: 3, positivePhraseCount: 2, correctivePhraseCount: 1 }),
      firstRedirectionTimestampSec: 588,
      transitionCount: 4,
      directiveCount: 6,
      positiveToCorrectiveRatio: 2,
      genericFeedbackCount: 2,
      specificFeedbackCount: 1,
      nameMentionCount: 6,
      answersHeardCount: 9,
      answersFollowedUpCount: 3,
      answerLog: [100, 240, 520, 705, 870, 1030, 1150, 1190, 1260].map((t, i) => ({ timestampSec: t, followed: i === 3 || i === 5 || i === 7 })) as never,
      followUpLog: [{ timestampSec: 712, text: 'Why do you think that happened?' }, { timestampSec: 1040, text: 'So what does abandoned mean' }, { timestampSec: 1196, text: 'Can you say more about the trade routes?' }] as never,
      uniqueNameCount: 4,
      studentsCalledOn: 4,
    },
    questionLog: [
      {
        "text": "So what was it? So which two?",
        "type": "recall",
        "followUps": [],
        "waitTimeSec": 0.32,
        "pauseSec": 0.6,
        "timestampSec": 1020.97003
      },
      {
        "text": "Based on the past, what do you think was the main cause for the fall of the bromine business?",
        "type": "higher_order",
        "followUps": [],
        "waitTimeSec": 14.39,
        "pauseSec": 4.2,
        "heldOpen": { "outcome": "closed", "questionType": "explain", "sec": 21.4, "closedBy": "Yes.", "closedAtSec": 1150, "how": "confirmed" },
        "timestampSec": 1127.2749
      },
      {
        "text": "So of the six right here, which one would you think would fall under earthquakes?",
        "type": "higher_order",
        "followUps": [],
        "waitTimeSec": null,
        "pauseSec": 3.1,
        "heldOpen": { "outcome": "closed", "questionType": "explain", "sec": 6.2, "closedBy": "Okay.", "closedAtSec": 1162, "how": "moved_on" },
        "timestampSec": 1154.435
      },
      {
        "text": "Shania, what do you think is the meaning of the word abandoned?",
        "type": "recall",
        "followUps": [],
        "waitTimeSec": 0.4,
        "pauseSec": 0.9,
        "timestampSec": 1181.355
      },
      {
        "text": "So with that in mind, what do you think happened to the Moroccan civilization, or what's the most likely thing that happened to them?",
        "type": "higher_order",
        "followUps": [],
        "waitTimeSec": 0.4,
        "pauseSec": 1.2,
        "heldOpen": { "outcome": "closed", "questionType": "explain", "sec": 1.2, "closedBy": "Natural climate change caused them to what?", "closedAtSec": 1198, "how": "gave_answer" },
        "timestampSec": 1184.395
      },
      {
        "text": "Yeah. Natural climate change caused them to what?",
        "type": "recall",
        "followUps": [],
        "waitTimeSec": null,
        "pauseSec": 5,
        "timestampSec": 1198.04
      },
      {
        "text": "So who here knows what a transitional phrase is?",
        "type": "higher_order",
        "followUps": [],
        "waitTimeSec": null,
        "pauseSec": 0.5,
        "heldOpen": { "outcome": "open", "questionType": "explain", "sec": null, "closedBy": null, "closedAtSec": null, "how": null },
        "timestampSec": 1322.595
      }
    ],
    cfuLog: [
      {
        "text": "So who here knows what a transitional phrase is?",
        "timestampSec": 1322.595,
        "whatItChecked": "whether students understood the term \"transitional phrase\""
      }
    ],
    feedbackLog: [
      {
        "kind": "specific",
        "text": "Yeah. Natural climate change. So the main problem they came across was one.",
        "timestampSec": 1161.235
      },
      {
        "kind": "generic",
        "text": "Being left behind. Very good.",
        "timestampSec": 1184.395
      }
    ],
    directiveLog: [
      {
        "text": "So what we got, I'm gonna give you guys about five ish minutes.",
        "timestampSec": 760.295
      },
      {
        "text": "I want you guys to read over that and answer these two questions down here.",
        "timestampSec": 769.73004
      },
      {
        "text": "Circle one of the reasons for the decline of the empire.",
        "timestampSec": 780.37
      },
      {
        "text": "Now you gotta take three different causes for decline.",
        "timestampSec": 1312.05
      },
      {
        "text": "Also, I want you guys in the passage to underline two to three transitional phrases used in the passage.",
        "timestampSec": 1315.73
      },
      {
        "text": "I'll give you another five minutes.",
        "timestampSec": 1351.9
      }
    ],
    toneLog: [
      {
        "kind": "corrective",
        "text": "No. Disease had nothing to do with it. It was just climate change.",
        "timestampSec": 1043.705
      }
    ],
    redirectionLog: [
      {
        "text": "Excuse me? What did I say?",
        "timestampSec": 587.99506
      },
      {
        "text": "Don't wanna hear any more conversation.",
        "timestampSec": 598.395
      },
      {
        "text": "Robert and Aramis, if I have to talk to you guys again, it's going to be a DBS.",
        "timestampSec": 794.39996
      },
      {
        "text": "We're not working together today. Working alone on this one.",
        "timestampSec": 825.08
      },
      {
        "text": "Gotta keep it down, everybody.",
        "timestampSec": 1216.535
      },
      {
        "text": "Eyes up front, River.",
        "timestampSec": 1336.195
      }
    ],
    lessonContent: {
      topicTerms: { teacher: [], student: [] },
      statedObjective: { found: true, quote: 'So what we got today, we\u2019re going to be doing another little simulation.', timestampSec: 60, source: 'model' },
      summary: 'The decline and fall of the ancient Indian empires, through reading passages and a two-day simulation.',
      connections: [{ quote: 'Remember what we said about supply and demand last week.', timestampSec: 420 }],
      vocabulary: [{ quote: 'Overgrazing just means too many animals on too little land.', timestampSec: 240 }],
      keyTerms: [
        { term: 'black death', teacherCount: 9, studentCount: 2 },
        { term: 'wages', teacherCount: 7, studentCount: 3 },
        { term: 'supply and demand', teacherCount: 5, studentCount: 0 },
        { term: 'feudalism', teacherCount: 3, studentCount: 0 },
        { term: 'serf', teacherCount: 2, studentCount: 1 },
      ],
      connectionIdeas: [
        'Open with a town that emptied when its factory closed: what made people leave, and was it one cause or several?',
        'Compare an empire to a sports dynasty that faded: which causes came from inside the team, which from outside?',
      ],
      subject: 'world history',
    },
    contentNotes: {
      "notes": [
        {
          "id": "1791892079418-0",
          "text": "Grounding the Gupta \"golden age\" in concrete, memorable examples—zero as a number and rust-resistant iron—gives students tangible evidence rather than just a label, which helps the achievement actually stick before you pivot to decline.",
          "label": "What worked",
          "excerpt": "an iron that was a meter. No. Resistance of rust. Very good. So they created a number system that used zero as an actual number, and they created metal that was persistent to us. Harlem? Oh, I actually also said the",
          "timestampSec": 319.79
        },
        {
          "id": "1791892079418-1",
          "text": "Explicitly naming all three empires (Indus Valley, Mauryan, Gupta) right before launching the simulation is a nice anchor—it reminds students of the full set they're choosing among, which should make the \"figure out which one\" task more solvable.",
          "label": "What worked",
          "excerpt": "that simulated the fall of one of the major",
          "timestampSec": 454.435
        },
        {
          "id": "1791892079418-2",
          "text": "The framing of internal bad choices versus external forces is a strong organizing lens for comparing why empires fall—next time you could have students sort the specific causes (climate shift, earthquakes, river course changes, leadership decisions) into those two buckets for each empire before the simulation starts, so the categories are active tools rather than background narration.",
          "label": "Where it could go further",
          "excerpt": "Empires fall for a variety of reasons. Sometimes leaders just make bad choices. Sometimes forces from outside the empire's control causes the empire to collapse. And in the case of the Indus River civilization, the Mauryans and the Gupta,",
          "timestampSec": 545.13995
        },
        {
          "id": "1791892079418-3",
          "text": "Having students define \"abandoned\" is a good vocabulary check for the Harappan passage—you could extend it by asking whether the evidence suggests a sudden abandonment or a slow decline, since that distinction is central to how historians actually debate the Indus Valley's end.",
          "label": "Where it could go further",
          "excerpt": "me. Circle one of the reasons for the decline of the empire. So what was the big one? And from the next part, a one two two essentially define the word abandoned. I'm gonna give you guys five minutes to just work on the Harappan part.",
          "timestampSec": 780.37
        },
        {
          "id": "1791892079419-4",
          "text": "When poetry comes up as a Gupta achievement, naming a specific example or figure could help it land alongside the more concrete items like zero and the iron pillar, so literature doesn't feel like a thinner category by comparison.",
          "label": "Where it could go further",
          "excerpt": "But about literature, I meant, like, mainly poetry. Yep. So you made a lot of poetry. We'll do Willow then.",
          "timestampSec": 343
        }
      ],
      "subject": "world history",
      "misconceptions": [
        "Students often assume the Indus Valley decline was a single dramatic event (like an invasion) rather than a gradual process involving multiple environmental factors, so emphasizing the combination of causes over time helps correct that.",
        "Learners can conflate \"decline\" with \"disappearance,\" missing that Harappan culture and people likely persisted and dispersed rather than vanishing, which is worth distinguishing explicitly.",
        "Students sometimes assume all three empires fell the same way, so contrasting the specific mix of causes for each (climate/river shift for Indus, administrative overextension for Mauryan, invasions/fragmentation for Gupta) prevents a one-size-fits-all explanation."
      ]
    },
    nextSteps: {
      "talk": "Before explaining the simulation setup, ask pairs to predict one rule from the empires studied, then build your explanation around their answers.",
      "questions": "After the transitional-phrases question, add one follow-up \"why does that phrase signal a cause?\" before moving on."
    },
    momentToRevisit: {
      generatedAt: new Date().toISOString(),
      status: 'found',
      headline: 'You asked what overgrazing is, waited, and then explained it yourself.',
      quote: 'What is overgrazing?',
      timestampSec: 547,
      whyItMatters: 'The examples that followed were built on a term nobody in the room had yet had to explain.',
      tryNext: 'Ask it, give pairs thirty seconds to write a one-line guess, and take two answers before you explain.',
    },
    questionCount: 7,
    higherOrderPct: 57,
    avgWaitTimeSec: 3.88,
    cfuCount: 1,
    classSummary: "The lesson covers the decline and fall of ancient Indian empires—the Harappan (Indus River Valley), Mauryan, and Gupta civilizations—examining causes such as natural climate change, earthquakes, and rivers changing course, through reading passages and a simulation activity.\n\nYour framing of internal choices versus external forces gave students a lens they could use: several answers reached for it on their own when explaining the Harappan decline.\n\nNext time, you could ask students to sort each cause into internal or external before the simulation starts, so the categories become tools they use while playing rather than a frame you narrate.",
    // Long on purpose, so the note's "Read more" has something to fold.
    talkNarrative: "Teacher talk ran well ahead of student talk in what the microphone caught, with several extended stretches of you explaining the simulation’s setup, task, and empires involved — explanatory talk rather than rapid-fire pacing. Students got the floor mainly through a couple of read-aloud moments and brief responses to direct questions; what else was said in partner work during the five-minute reading task is likely underrepresented here, since paired talk is hardest for a single microphone to pick up. This doesn’t tell us whether the room was quiet or simply out of the mic’s reach — only you know which.",
    questionsNarrative: "Of the 33 questions asked, several were invitations to read or volunteer rather than probes into content, and at least one placed the thinking back on you rather than leaving it with students — after asking “So what was it? So which two?” you supplied the answer yourself rather than waiting it out. With wait time averaging under three seconds, there’s limited room for a student to gather a fuller response before the question moves on or gets answered by you. It’s not clear from the recording how many of the 33 pushed into reasoning versus simply directing attention or inviting a reader.",
    checksNarrative: "No spoken checks for understanding were picked up, so there’s no pattern of when they happened to point to. The feedback that is visible is mixed: some moments named something specific a student said, like tying their answer to zero as a number and a durable metal, while others were brief acknowledgments (“Alright,” “So”) that don’t show what was being affirmed. It’s worth asking whether understanding was being checked silently — by eye contact or circulating during the reading task — since that leaves no trace here.",
    climateNarrative: "Transitions were handled directly: when conversation got out of hand during partner work, you named it plainly (“Don’t wanna hear any more conversation”) and moved the group along rather than letting it stall the lesson. Directions were layered clearly, naming the task, steps, and timeframe together for the simulation. You called on students by name repeatedly and opened the floor for volunteers to read aloud, which invites participation beyond just the loudest voices. Quieter encouragement or a settling look wouldn’t show up here, so this is only what carried to the mic.",
    // All three escalation states, because the one that is easiest to get
    // wrong is the one that looks like good news. `home=escalation_none`
    // shows a lesson where the asking held; `home=escalation_unheard` shows
    // the recording the microphone lost, which must never read as calm.
    escalation: escalationFixture(),
    // Quotes taken from the real lessons this was built against, so the
    // layout is exercised by the kind of sentences teachers actually say
    // rather than tidy invented ones.
    teachingMoves: {
      headline: {
        text: 'These counts come from part of the lesson. You explained the empires with care and 3 of 5 key terms came back from students; the open question is whether students got to use those terms to reason about why the empires fell.',
        section: 'content',
        generatedAt: new Date().toISOString(),
      },
      "directions": [
        {
          "parts": [
            "task",
            "steps",
            "time"
          ],
          "quote": "So what we're gonna do, we're gonna have a little simulation. I'm gonna explain the rules in a bit. So, basically, just go over how all three of these empires fell. Then for today and tomorrow, we're gonna play a little game and see if you guys can run a simulation with one of the empires on how they fall and figure out which one it is.",
          "timestampSec": 474.575
        }
      ],
      "invitations": [
        {
          "quote": "Does anybody here wanna read, like, this little sentence up here real quick?",
          "timestampSec": 518.32
        }
      ],
      arc: [
        { role: 'opened', title: 'Reviewing prior empire topics', startSec: 0, endSec: 429 },
        { role: 'built', title: 'Introducing the fall-of-empires simulation', startSec: 429, endSec: 648 },
        { role: 'applied', title: 'Harappan decline reading and questions', startSec: 648, endSec: 1358 },
      ] as never,
      participation: {
        invitations: [
          { quote: 'Does anybody here wanna read, like, this little sentence up here real quick?', timestampSec: 518.32, format: 'hands' },
          { quote: 'Turn to your neighbor and tell them which empire you think fell first.', timestampSec: 700, format: 'turn_and_talk' },
        ],
        extending: [{ quote: 'So with that in mind, what do you think happened to the Moroccan civilization?', timestampSec: 1184, kind: 'reasoning' }],
        widening: [{ quote: "Let's hear from someone who hasn't shared yet.", timestampSec: 1210 }],
      } as never,
      "explanations": [
        {
          "kind": "example",
          "quote": "So they created a number system that used zero as an actual number, and they created metal that was persistent to us.",
          "timestampSec": 319.79
        }
      ],
      "redirections": [
        {
          "quote": "Excuse me? What did I say? We're working You said something else. And quiet.",
          "clarity": "vague",
          "timestampSec": 587.99506
        }
      ],
      "selfAnswered": [
        {
          "quote": "So what was it? So which two?",
          "timestampSec": 1020.97003
        }
      ],
      "questionKinds": [
        {
          "kind": "recall",
          "quote": "What do you think abandoned means?",
          "timestampSec": 877.325
        }
      ],
      "revisionPrompts": []
    },
    studentTalkFocus: {
      generatedAt: new Date().toISOString(),
      classified: 14,
      sampled: false,
      onTopic: 9,
      procedural: 2,
      offTopic: 2,
      unclear: 1,
      examples: [
        { timestampSec: 310, text: 'Because there were fewer people left to do the work', kind: 'on_topic' },
        { timestampSec: 640, text: 'Do we need to write this part down', kind: 'procedural' },
        { timestampSec: 505, text: 'did you see the game last night', kind: 'off_topic' },
        { timestampSec: 980, text: "I'm not here. I don't have anything on this.", kind: 'off_topic' },
      ],
    },
    hardLook: {
      generatedAt: new Date().toISOString(),
      critiques: [
        {
          section: 'talk',
          headline: 'You held the floor for six straight minutes early on.',
          critique: 'The longest unbroken stretch of teacher talk ran about six minutes starting around 1:00, inside an overall 64% share. Whatever was in it, no student voice broke it.',
          likelyCost: 'Students who lost the thread early had no point to re-enter or ask something for six minutes.',
          nextStep: 'Break the opening explanation at three minutes and take one question before continuing.',
          evidence: [],
        },
        {
          section: 'questions',
          headline: 'A recall question got four tenths of a second before an answer.',
          critique: 'The average wait of 3.1 seconds is carried by one higher-order question; the recall check about the year got 0.4 seconds, which is not processing time.',
          likelyCost: 'Students who needed a beat to retrieve the date were likely passed over for whoever answered fastest.',
          nextStep: 'Ask the question, then count to five silently before taking a hand.',
          evidence: [{ kind: 'Recall question, about 0.4s before a student answered', timestampSec: 620, text: 'What year did it reach England?' }],
        },
        {
          section: 'questions',
          headline: 'Only one of seven questions was followed up.',
          critique: 'Six questions were asked and answered and then left there. The one follow-up came after the wages question, which is also the only place a student built on their own answer.',
          likelyCost: 'Partial answers stayed partial, and the class moved on with a shakier grasp than it looked.',
          nextStep: 'After any answer you accept, ask "what makes you say that?" before moving on.',
          evidence: [{ kind: 'Higher-order question', timestampSec: 300, text: 'Why do you think wages went up after the plague?' }],
        },
        {
          section: 'routines',
          headline: 'Three redirections, all about the same noise.',
          critique: 'All three addressed volume rather than content, which suggests the first one did not land.',
          likelyCost: 'Repeated redirection on one issue eats instructional time and signals the first request was optional.',
          nextStep: 'Pair the next redirection with what to do instead, not just what to stop.',
          evidence: [{ kind: 'Redirection', timestampSec: 540, text: 'Eyes up here for a second.' }],
        },
      ],
      cleared: [
        {
          section: 'content',
          reason: 'The objective was stated out loud, vocabulary was defined when introduced, and the lesson tied back to prior work twice — the audible evidence shows no clarity problem.',
        },
      ],
    },
    // `home=split` also carries the per-second timeline the server works out
    // from the envelope, laid out so the Talk flow strip shows all four kinds:
    // a lost opening minute, a lost stretch mid-lesson, a quiet work block.
    ...(homeTools().has('split') ? { soundTimeline: previewSoundTimeline() } : {}),
    segments: [
      realSeg('Student', 269.95, 271.88, "That's such a good dance. Know."),
      realSeg('Student', 272.6, 276.75, "What are you doing? You did it. It's"),
      realSeg('Student', 276.75, 279.31, "just right here. Hey. Right here. I know. Yeah. It's like"),
      realSeg('Student', 280.12, 283.95, "Alright. No. Good job. I bet she wasn't even finished. No. I know."),
      realSeg('Student', 314.91, 318.99, "Create a decimal set and say zero as an actual number, and they also made"),
      realSeg('Teacher', 319.79, 331.55, "an iron that was a meter. No. Resistance of rust. Very good. So they created a number system that used zero as an actual number, and they created metal that was persistent to us. Harlem? Oh, I actually also said the"),
      realSeg('Student', 331.94, 332.91, "numerical"),
      realSeg('Student', 333.06, 334.43, "decimal system,"),
      realSeg('Student', 334.75, 336.19, "but I also said"),
      realSeg('Student', 337.38, 339.38, "it could also be the..."),
      realSeg('Student', 339.96, 341.32, "Either the roads"),
      realSeg('Student', 341.48, 342.92, "or the literature."),
      realSeg('Teacher', 343, 349.48, "But about literature, I meant, like, mainly poetry. Yep. So you made a lot of poetry. We'll do Willow then."),
      realSeg('Student', 349.88, 351, "Oh, trading."),
      realSeg('Student', 351.16, 351.8, "Antonio."),
      realSeg('Student', 353.16, 365.38, "Hey. Here, miss. Knock it off. Trading. Trading what specifically? What's going on? We're not. They were like... They have, like, these things where basically, like... I think it was like, you could, like, sleep sleep, like, eat,"),
      realSeg('Student', 365.62, 372.84, "and, like, you could, like, go there for, like, a day or two and, like, freshen up before you go back to trading there. Alright. Very good. Anaya?"),
      realSeg('Student', 373.56, 375.64, "They have, like, the golden age,"),
      realSeg('Student', 375.8, 378.44, "and they also have the, like, the..."),
      realSeg('Student', 379.16, 382.84, "Don't"),
      realSeg('Teacher', 382.84, 383.64, "know. Let me see."),
      realSeg('Student', 386.45, 389.34, "Just wanna make sure it's so good for you."),
      realSeg('Teacher', 389.81, 390.77, "Fuck up in."),
      realSeg('Teacher', 392.54, 394.46, "Fuck up in. Fuck"),
      realSeg('Teacher', 395.5, 397.42, "up in. We'll say that. Alright."),
      realSeg('Teacher', 397.57, 398.45, "We'll do one more."),
      realSeg('Teacher', 416.2, 418.61, "System. Very good. Alright, guys. So"),
      realSeg('Teacher', 419.25, 420.52, "what we got today? Hey, Jordan."),
      realSeg('Student', 420.93, 421.49, "Hey."),
      realSeg('Student', 422.44, 427.25, "I'm not here. I don't have anything on this. Yo. There's no question. Why are people talking?"),
      realSeg('Teacher', 428.22, 429.18, "So"),
      realSeg('Teacher', 429.18, 430.46, "what we got today,"),
      realSeg('Teacher', 431.58, 436.94, "we're going to be doing another little simulation. This is going to be a two day thing. So"),
      realSeg('Teacher', 437.58, 444.27, "this will take A day? Two day. I got it. Can pass out... Tell you what. You can pass out Can I pass out some?"),
      realSeg('Teacher', 445.07, 454.28, "This half of the room. So Not right now. So what we got... This will probably be done both today and tomorrow. What we're gonna do is that we're actually gonna look at a simulation"),
      realSeg('Teacher', 454.44, 456.75, "that simulated the fall of one of the major"),
      realSeg('Teacher', 457.24, 459.5, "Indian empires we talked about. We"),
      realSeg('Teacher', 459.98, 465.42, "talked about the Indus... Snow River Valley. We've talked about the Gupta, and we've talked about the Morians."),
      realSeg('Teacher', 465.58, 467.34, "So what we're gonna do Ow."),
      realSeg('Teacher', 467.66, 471.5, "Wait. Don't They're getting rid tires. Say he was kidding me. My Hell. Was this."),
      realSeg('Teacher', 474.57, 486.33, "So what we're gonna do, we're gonna have a little simulation. I'm gonna explain the rules in a bit. So, basically, just go over how all three of these empires fell. Then for today and tomorrow, we're gonna play a little game and see if you guys can"),
      realSeg('Teacher', 486.98, 489.46, "run a simulation with one of the"),
      realSeg('Teacher', 490.9, 501.3, "empires on how they fall and figure out which one it is. We'll go through the first part first, and then we will... Thank you. And then we will go through the simulation game. So first things first,"),
      realSeg('Teacher', 503.44, 504.96, "What you guys should have"),
      realSeg('Teacher', 505.92, 509.75, "is a packet that goes over the simulation. The front page should be a"),
      realSeg('Teacher', 511.44, 515.36, "series of passages. So here are the rules. Oh my gosh."),
      realSeg('Teacher', 516.72, 518, "So first off,"),
      realSeg('Teacher', 518.32, 524, "we're going to set the stage. Does anybody here wanna read, like, this little sentence up here real quick? Let's go. Hunter, go ahead. Throughout"),
      realSeg('Student', 525.52, 535.15, "history, empires have risen and fallen. Each empire and leader often believes that their empire will last forever. Very good. So so throughout"),
      realSeg('Teacher', 535.24, 537.96, "history, different empires have risen and fallen."),
      realSeg('Teacher', 538.27, 544.43, "Numerous times, many empires thought they'd be the ones that would last forever, and rulers thought their empire would last forever. It basically never happened."),
      realSeg('Teacher', 545.14, 557.14, "Empires fall for a variety of reasons. Sometimes leaders just make bad choices. Sometimes forces from outside the empire's control causes the empire to collapse. And in the case of the Indus River civilization, the Mauryans and the Gupta,"),
      realSeg('Teacher', 557.74, 561.98, "all of them had eventually developed problems that caused their empires to fall."),
      realSeg('Teacher', 562.77, 564.62, "So in the simulation,"),
      realSeg('Teacher', 564.94, 580.94, "you are going to experience the forces that contribute to the climb of one of the major empires that we talked about. Hang on, Malaysia. You're going to work with your partner to try to keep your empire alive and determine which empire you're simulating the fall of. So we're actually going to simulate the fall of one of the empires that we've talked about,"),
      realSeg('Teacher', 582.14, 587.44, "and you guys will be working in partners... Fly by us. You guys will be working in partners just to figure out which one..."),
      realSeg('Teacher', 588.0, 592.15, "Excuse me? What did I say? We're working You said something else. And quiet."),
      realSeg('Student', 592.48, 594.96, "So you can hear We didn't hear that."),
      realSeg('Teacher', 598.39, 602.54, "Don't wanna hear any more conversation. So I am so. Okay."),
      realSeg('Student', 603.42, 606.94, "We'll play this game. What do I do? I didn't say nothing."),
      realSeg('Student', 607.1, 610.78, "This is... I didn't say anything to start with. Damn. Already? Yo."),
      realSeg('Student', 611.34, 614.3, "Watch your mom. Well, smart. You wanna go with them? Why is your one? Hey. Yo."),
      realSeg('Teacher', 627.95, 635.15, "Alright. What did I do? What did I even do to start with? That's right. We're just gonna take them out the hallway real quick with this board just so. Alright,"),
      realSeg('Teacher', 635.63, 637.23, "guys. So, like I said,"),
      realSeg('Teacher', 637.95, 642.26, "I'll be simulating the fall of one of the major Indian empires I'm talking about as"),
      realSeg('Teacher', 642.66, 648.66, "well as just going over a little game for today and tomorrow. So first thing we're going to do is think that I borrow yours. No."),
      realSeg('Teacher', 648.99, 655.78, "No. It's not. Good. It's got being arranged for no reason. So on the front page, I have a couple reading passages for you. Yo. Three months."),
      realSeg('Teacher', 656.56, 658.64, "Four three two..."),
      realSeg('Teacher', 660.96, 668.24, "Alright. I'm being sensitive. So This is going to go over a couple of a couple of the empires that we talked about. Specifically,"),
      realSeg('Teacher', 669.6, 671.44, "Indian empire. I got it, Antonio. Thank you."),
      realSeg('Teacher', 672.6, 673.15, "So"),
      realSeg('Student', 673.71, 675.15, "I didn't do anything. Alright."),
      realSeg('Teacher', 676.19, 677.24, "So A"),
      realSeg('Student', 677.55, 679.95, "free mom. What we're going to do I didn't do anything."),
      realSeg('Teacher', 680.91, 682.67, "Is going with him. So first"),
      realSeg('Teacher', 683.15, 683.63, "things first."),
      realSeg('Teacher', 685.07, 693.87, "We're gonna go over the Harappan empire. So first things first, does anybody wanna read the passage up here for me? Reading passage. Adya, go ahead. No."),
      realSeg('Student', 694.43, 696.75, "What is lying? I didn't do shit."),
      realSeg('Student', 699.49, 705.8, "Anyone who loves goes with it. Can I read it from my thing? Yes. Okay. I am. The Harp Con"),
      realSeg('Student', 705.96, 706.76, "civilization"),
      realSeg('Student', 707.49, 708.45, "Harlem. Is"),
      realSeg('Student', 708.92, 710.68, "I'm trying to get my things out. Around"),
      realSeg('Student', 727.26, 729.67, "are unsure of the causes."),
      realSeg('Student', 729.75, 734.07, "Theories include massive earthquakes of a valley or vast"),
      realSeg('Student', 734.23, 736.3, "navy rivers"),
      realSeg('Student', 736.3, 737.35, "changing"),
      realSeg('Student', 738.14, 740.35, "changing court course."),
      realSeg('Student', 740.75, 742.27, "Whatever the cause"),
      realSeg('Student', 742.91, 743.79, "through"),
      realSeg('Student', 743.87, 747.55, "the... Well, whatever the cause, though, her her"),
      realSeg('Student', 747.63, 748.59, "puns"),
      realSeg('Student', 748.83, 750.03, "were fortune,"),
      realSeg('Student', 750.03, 752.27, "and they just broke it. Alright."),
      realSeg('Teacher', 754.11, 759.1, "So thank you for that, Anaya. What we got? Hang on one sec. Can I can I use the doctor?"),
      realSeg('Teacher', 760.29, 766.05, "For me to call on you before asking you a question. But as the line went down, we'll be later than you. So what we got,"),
      realSeg('Teacher', 766.62, 769.58, "I'm gonna give you guys about five ish minutes."),
      realSeg('Teacher', 769.73, 774.21, "I want you guys to read over that and answer these two questions down here. One,"),
      realSeg('Teacher', 774.77, 775.49, "what was..."),
      realSeg('Teacher', 775.81, 779.81, "So for the first part, it'll be circle one of the... Excuse"),
      realSeg('Teacher', 780.37, 792.83, "me. Circle one of the reasons for the decline of the empire. So what was the big one? And from the next part, a one two two essentially define the word abandoned. I'm gonna give you guys five minutes to just work on the Harappan part."),
      realSeg('Teacher', 794.4, 801.76, "Just go over that real quick. Alright. Robert and Aramis, if I have to talk to you guys again, it's going to be a DBS. Oh, Harley."),
      realSeg('Student', 801.84, 803.28, "It's too good to be asked."),
      realSeg('Teacher', 804.48, 805.28, "Alright."),
      realSeg('Teacher', 806.16, 808.4, "Robert, you have something to do? There"),
      realSeg('Student', 808.48, 809.2, "you go. Alright."),
      realSeg('Teacher', 825.08, 826.6, "We're not working together today."),
      realSeg('Teacher', 827.08, 830.92, "Working alone on this one. Did y'all say partners? Did y'all partners? Not yet."),
      realSeg('Student', 831.24, 834.04, "Oh, I get it. Did you specify that?"),
      realSeg('Student', 834.76, 835.64, "Both"),
      realSeg('Teacher', 835.96, 840.04, "of you. I don't wanna start giving out DPSs. Alright. So who's behaving so far? What's up?"),
      realSeg('Student', 855.1, 860.94, "What don't you understand? I do... I... My brain can't develop this amount of So here's what you need to do. --."),
      realSeg('Teacher', 861.58, 863.34, "Hey. Let's find our business. So,"),
      realSeg('Teacher', 863.9, 868.46, "basically, this passage right here. This talks about how the Harappan civilization fell. Right?"),
      realSeg('Teacher', 869.57, 871.17, "All you need to do is read through it."),
      realSeg('Teacher', 871.64, 875.88, "Circle which one of these was the fall... Cause of the fall of the Harappans,"),
      realSeg('Teacher', 876.45, 877.0, "and"),
      realSeg('Teacher', 877.33, 888.41, "it mentions this word abandoned. So it says right here, whatever the cause, though, the were forced to move, and their cities were abandoned. So So do I underline that? Nope. You were just right. What do you think abandoned means?"),
      realSeg('Student', 888.57, 892.09, "What is the Getting abandoned and left behind. Okay."),
      realSeg('Teacher', 892.41, 899.46, "So what does abandoned mean? It's abandoned in the definition of abandoned. There you go. What's up? So we're alright."),
      realSeg('Teacher', 901.45, 905.7, "Partners are going to be late, and it will be something nice. Bye."),
      realSeg('Teacher', 906.1, 907.45, "We'll go over it when we get over."),
      realSeg('Teacher', 968.45, 972.61, "Okay. Level number one. What's the cause of the decline of the Harappans? We circle one. Do"),
      realSeg('Student', 974.93, 977.89, "I... Can I circle up the whole center to check one word? So"),
      realSeg('Student', 1007.83, 1009.02, "So mister Hey,."),
      realSeg('Student', 1009.5, 1010.54, "What's"),
      realSeg('Student', 1010.54, 1017.9, "up? Oh, so what I what I just read, it looks like both of these are the only two reasons"),
      realSeg('Student', 1017.99, 1020.38, "of what was causing the earthquakes."),
      realSeg('Teacher', 1020.97, 1022.89, "So what was it? So which two?"),
      realSeg('Student', 1023.21, 1026.33, "These two are... The only reason why there's two"),
      realSeg('Student', 1026.97, 1031.29, "two, like, options because it's the only two options"),
      realSeg('Student', 1031.29, 1032.89, "that we can cause the earthquakes."),
      realSeg('Teacher', 1034.11, 1034.74, "So"),
      realSeg('Teacher', 1034.9, 1039.07, "think about it. What causes earthquakes or what causes rivers to There"),
      realSeg('Teacher', 1039.22, 1039.86, "you go."),
      realSeg('Student', 1040.59, 1043.22, "You got it. You're No. No. I'm a serve a disease."),
      realSeg('Teacher', 1043.7, 1046.03, "No. Disease had nothing to do with it. It was just climate change."),
      realSeg('Teacher', 1105.85, 1114.01, "Alright. So, guys, why are we standing up and walking? Shut up. Is real quick. He asked you. I was like Okay. You can set up your seat and wait for that. Alright. Here you go, Harlem."),
      realSeg('Teacher', 1117.37, 1120.87, "Yeah. Can't get up till I get your So let's go for"),
      realSeg('Teacher', 1121.84, 1122.79, "Caleb."),
      realSeg('Teacher', 1122.79, 1125.99, "Can I go to the bathroom? Let's answer this question first. See."),
      realSeg('Teacher', 1127.27, 1135.96, "And I don't even know how to answer that. I don't know how to answer that. So, Caleb, what do you think? Based on the past, what do you think was the main cause for the fall of the bromine business?"),
      realSeg('Student', 1150.36, 1151.63, "Okay."),
      realSeg('Teacher', 1154.43, 1158.12, "So of the six right here, which one would you think would fall under earthquakes?"),
      realSeg('Student', 1159.08, 1161.23, "Natural climate change."),
      realSeg('Teacher', 1161.23, 1165.47, "Very good. Yeah. Natural climate change. So the main problem they came across was"),
      realSeg('Teacher', 1165.47, 1165.88, "one."),
      realSeg('Teacher', 1167.9, 1171.18, "Well, actually, to the list. So the main problems for that one --."),
      realSeg('Teacher', 1174.14, 1176.3, "Earthquakes, you haven't seen in the area."),
      realSeg('Teacher', 1176.7, 1180.95, "Okay. Two, the rivers change course. The rivers change direction. So for number two,"),
      realSeg('Teacher', 1181.36, 1184.39, "Shania, what do you think is the meaning of the word abandoned?"),
      realSeg('Teacher', 1184.39, 1189.12, "Being left behind. Being left behind. Very good. So with that in mind,"),
      realSeg('Teacher', 1189.6, 1194.44, "what do you think happened to the Moroccan civilization, or what's the most likely thing that happened to them?"),
      realSeg('Student', 1194.84, 1197.56, "Margaret? Just natural climate change."),
      realSeg('Teacher', 1198.04, 1200.92, "Yeah. Natural climate change caused them to what?"),
      realSeg('Student', 1201.24, 1202.44, "The earthquake."),
      realSeg('Student', 1203.16, 1203.88, "Okay."),
      realSeg('Teacher', 1205.08, 1207.64, "Anaya? They caused them to move. Yep."),
      realSeg('Teacher', 1208.7, 1214.78, "So, yeah, basically, the best idea we have is that climate change basically caused the people who live here to move."),
      realSeg('Teacher', 1216.54, 1220.13, "Gotta keep it down, everybody. So climate change basically caused the people to move."),
      realSeg('Teacher', 1220.97, 1227.21, "The river changing torture earthquakes, the best idea we have is that that actually caused people to move away from their home."),
      realSeg('Teacher', 1227.85, 1228.57, "Alright."),
      realSeg('Teacher', 1228.65, 1237.2, "River, ice forward, buddy. Alright. Next up. So natural climate change, and left behind. So the best idea we have is"),
      realSeg('Teacher', 1238.16, 1240.09, "essentially that... Excuse"),
      realSeg('Teacher', 1240.97, 1252.75, "me. Because of natural climate change, like, river changed directions and people didn't have water anymore and because of the earthquakes, people had to get up and leave. Willis, do have a question? Oh, I was gonna say what I put in front of me."),
      realSeg('Teacher', 1254.11, 1258.99, "So here's the next one. We'll do the Morians. Who wants to read the paragraph for this one? Me."),
      realSeg('Student', 1259.95, 1264.75, "Let's go with... Go go ahead. No. The two hundred year region"),
      realSeg('Student', 1264.83, 1266.35, "of the block that"),
      realSeg('Teacher', 1309.57, 1311.49, "Very good. So this time..."),
      realSeg('Teacher', 1312.05, 1315.73, "For this one, we'll give you guys another five minutes. Now you gotta take three"),
      realSeg('Teacher', 1315.73, 1322.05, "different causes for decline. So Morians had three causes for their decline. So circle which tree you think they are. Also,"),
      realSeg('Teacher', 1322.6, 1331.79, "I want you guys in the passage to underline two to three transitional phrases used in the passage. So who here knows what a transitional phrase is? Me."),
      realSeg('Student', 1331.88, 1335.47, "Margaret? No. No. I don't what that was. Anyone got any ideas?"),
      realSeg('Teacher', 1336.19, 1339.1, "Eyes up front, River. Anaia, what do you got? Like"),
      realSeg('Teacher', 1339.42, 1351.9, "like, to go on to the next, you know, the sentence to go on to Yeah. So a sentence to go on to another topic or a sentence to go on to something else. So I want you guys to try to underline in the little passage two or three transitional phrases."),
      realSeg('Teacher', 1351.9, 1353.18, "I'll give you another five minutes."),
      realSeg('Teacher', 1354.09, 1355.68, "Once I find the timer..."),
      realSeg('Teacher', 1355.92, 1358.01, "Oh, it's too much. My bad. My bad."),
    ],
  }
}

/// A school's admin overview, with numbers taken from the seeded demo school
/// rather than invented — so the page is looked at against roughly what a
/// real one produces.
///
/// Deliberately mixed confidence: wait time and talk are 'full', the two
/// newest metrics 'limited', and one metric has none at all. A fixture where
/// everything is confident would never show the suppression and badge paths,
/// which are most of what makes this page honest.
function adminOverview(): Json {
  const tally = (count: number, teachers: number) => ({ count, teachers })
  return {
    scope: 'organization',
    organizationName: 'Preview Middle School',
    totalTeachers: 34,
    activatedAccounts: 27,
    activeThisWeek: 14,
    returningUsers: 11,
    activitiesThisWeek: 96,
    activitiesPriorWeek: 78,
    periodStart: daysAgo(7),
    periodEnd: daysAgo(0),
    featureActivity: { lessonDebrief: 38, talkItThrough: 24, lessonPlanning: 19, communications: 9, practiceReflect: 6 },
    featureAdoption: { lessonDebrief: 12, talkItThrough: 9, lessonPlanning: 7, communications: 4, practiceReflect: 3 },
    communicationsByTool: {
      write: { activity: 5, teachers: 3 },
      prepare: { activity: 3, teachers: 2 },
      review: { activity: 1, teachers: 1 },
    },
    planningByTool: {
      build: { activity: 9, teachers: 5 },
      improve: { activity: 5, teachers: 3 },
      slides: { activity: 3, teachers: 2 },
      assignment: { activity: 2, teachers: 2 },
    },
    categoryTally: { disruption: tally(14, 6), engagement: tally(9, 5), pacing: tally(4, 3) },
    challengeTally: { 'off-task talk': tally(11, 5), 'low participation': tally(7, 4) },
    messagePurposeTally: { 'progress update': tally(6, 4), concern: tally(3, 2) },
    strengths: [
      { label: 'Clear directions', value: 18, confidence: 'full' },
      { label: 'Encouraging tone', value: 11, confidence: 'full' },
      { label: 'Checks for understanding', value: 4, confidence: 'limited' },
    ],
    priorityTally: { 'wait time': tally(12, 7), 'student talk': tally(8, 5) },
    // What the seeded demo school's plan reports: 3 of its 71 lessons fall
    // under the coverage bar.
    audioCoverage: { analyzedLessons: 71, countedLessons: 68, lowAudioLessons: 3 },
    instructionalAverages: {
      totalAnalyzedSessions: 68,
      // Taken from the seeded demo school's own backfilled values.
      avgWaitTimeSec: 2.9,
      waitTimeSampleSize: 71,
      waitTimeConfidence: 'full',
      avgWaitTime2Sec: 0.8,
      waitTime2SampleSize: 4,
      waitTime2Confidence: 'limited',
      avgTeacherPaceWpm: 142,
      paceSampleSize: 71,
      paceConfidence: 'full',
      avgTeacherTalkPct: 68,
      avgStudentTalkPct: 14,
      talkSampleSize: 71,
      talkConfidence: 'full',
      higherOrderPct: 24,
      higherOrderSampleSize: 410,
      higherOrderConfidence: 'full',
      realLifeConnectionRatePct: 38,
      realLifeConnectionSampleSize: 66,
      realLifeConnectionConfidence: 'full',
      avgFollowUpPer10Min: 0.6,
      followUpSampleSize: 71,
      followUpConfidence: 'full',
      cfuRatePct: 41,
      cfuSampleSize: 64,
      cfuConfidence: 'full',
      questionMix: { recall: 254, explain: 102, reasoning: 54 },
      beyondRecallPct: 38,
      questionMixQuestions: 410,
      questionMixLessons: 66,
      questionMixConfidence: 'full',
    },
    climateAverages: {
      avgRedirectionPer10Min: 1.4,
      redirectionFrequencySampleSize: 71,
      redirectionConfidence: 'full',
      zeroRedirectionRatePct: 31,
      redirectionMeasuredSampleSize: 71,
      redirectionMeasuredConfidence: 'full',
      avgTransitionPer10Min: 1.1,
      transitionSampleSize: 71,
      transitionConfidence: 'full',
      clearDirectivesRatePct: 72,
      directiveSampleSize: 71,
      directiveConfidence: 'full',
      positiveTonePct: 64,
      toneSampleSize: 55,
      toneConfidence: 'full',
    },
    contentNoteTally: { 'Where it could go further': tally(21, 9), 'What worked': tally(19, 9) },
    growth: { recentStrong: 9, recentTotal: 22, priorStrong: 5, priorTotal: 20 },
    weeklyActivity: Array.from({ length: 8 }, (_, i) => ({
      weekStart: daysAgo((7 - i) * 7),
      activeCount: 6 + ((i * 3) % 9),
    })),
  }
}

/// Grade and subject buckets, including a suppressed one and a combined one —
/// the two paths that keep an individual teacher from being identifiable, and
/// the ones a fixture where every bucket is full would never exercise.
function adminBreakdown(): Json {
  const metrics = (wait: number | null, wait2: number | null, pace: number | null) => ({
    avgWaitTimeSec: wait,
    waitTimeSampleSize: wait == null ? 0 : 24,
    waitTimeConfidence: wait == null ? 'none' : 'full',
    avgWaitTime2Sec: wait2,
    waitTime2SampleSize: wait2 == null ? 0 : 4,
    waitTime2Confidence: wait2 == null ? 'none' : 'limited',
    avgTeacherPaceWpm: pace,
    paceSampleSize: pace == null ? 0 : 24,
    paceConfidence: pace == null ? 'none' : 'full',
    avgTeacherTalkPct: 66,
    talkSampleSize: 24,
    talkConfidence: 'full',
    higherOrderPct: 22,
    higherOrderSampleSize: 140,
    higherOrderConfidence: 'full',
    beyondRecallPct: 34,
    questionMixQuestions: 140,
    questionMixLessons: 22,
    questionMixConfidence: 'full',
    avgRedirectionPer10Min: 1.2,
    redirectionFrequencySampleSize: 24,
    redirectionConfidence: 'full',
    positiveTonePct: 61,
    toneSampleSize: 20,
    toneConfidence: 'full',
  })
  return {
    minTeachers: 3,
    countedLessons: 68,
    lowAudioLessons: 3,
    breakdown: [
      { bucket: '7th grade', suppressed: false, metrics: metrics(3.1, 0.9, 138) },
      { bucket: '8th grade', suppressed: false, metrics: metrics(2.4, 0.6, 151) },
      { bucket: 'Science + Math', suppressed: false, combined: ['Science', 'Math'], metrics: metrics(2.8, null, 144) },
      { bucket: 'Art', suppressed: true, metrics: metrics(null, null, null) },
    ],
  }
}

function debrief(id: string, source: string, text: string, days: number): Json {
  return {
    id,
    incidentText: text,
    focusArea: null,
    category: null,
    gradeBand: null,
    subject: null,
    course: null,
    source,
    saved: false,
    createdAt: daysAgo(days),
    updatedAt: daysAgo(days),
  }
}

// Lesson plan formats. `?formats=school` starts with a school format already
// set up (and `?admin` makes the viewer the admin who manages it); without it
// there are none, which is how the "Set up your format" prompt is reached.
// Kept for the page's lifetime so uploads, edits and deletes can be clicked
// through.
const PREVIEW_SCHOOL = 'Preview Middle School'
const previewFormats = new URLSearchParams(window.location.search).get('formats')
const previewTemplates: Json[] = previewFormats === 'school' || previewFormats === 'weekly'
  ? [
      {
        id: 'tpl-school',
        organizationId: 'org-preview',
        userId: null,
        name: 'Preview Middle daily lesson plan',
        cadence: 'daily',
        sections: [
          { id: 's1', title: 'Teacher / Date / Period', kind: 'details', prompt: null },
          { id: 's2', title: 'MA Standard(s)', kind: 'standards', prompt: 'Write the full standard code' },
          { id: 's3', title: 'Learning Target', kind: 'objective', prompt: '"I can" statement' },
          { id: 's4', title: 'Do Now', kind: 'opening', prompt: null },
          { id: 's5', title: 'Mini-Lesson', kind: 'instruction', prompt: null },
          { id: 's6', title: 'Work Time', kind: 'independent_practice', prompt: null },
          { id: 's7', title: 'CFU', kind: 'checks', prompt: null },
          { id: 's8', title: 'Differentiation', kind: 'differentiation', prompt: null },
          { id: 's9', title: 'Accommodations (IEP/504)', kind: 'teacher_fills', prompt: 'List students' },
          { id: 's10', title: 'Exit Ticket', kind: 'exit_ticket', prompt: null },
          { id: 's11', title: 'Homework', kind: 'homework', prompt: null },
        ],
        sourceFileName: 'daily-plan.docx',
        isDefault: true,
        createdAt: daysAgo(20),
        updatedAt: daysAgo(20),
      },
      ...(previewFormats === 'weekly'
        ? [
            {
              id: 'tpl-weekly',
              organizationId: 'org-preview',
              userId: null,
              name: 'Preview Middle weekly plan',
              cadence: 'weekly',
              sections: [
                { id: 's1', title: 'Teacher / Course / Week of', kind: 'details', prompt: null, scope: 'week' },
                { id: 's2', title: 'Standards this week', kind: 'standards', prompt: null, scope: 'week' },
                { id: 's3', title: 'Learning Objective', kind: 'objective', prompt: null, scope: 'day' },
                { id: 's4', title: 'Warm-Up', kind: 'opening', prompt: null, scope: 'day' },
                { id: 's5', title: 'Instructional Activities', kind: 'activities', prompt: null, scope: 'day' },
                { id: 's6', title: 'Assessment / CFU', kind: 'assessment', prompt: null, scope: 'day' },
                { id: 's7', title: 'Homework', kind: 'homework', prompt: null, scope: 'day' },
                { id: 's8', title: 'Reflection on the week', kind: 'teacher_fills', prompt: null, scope: 'week' },
              ],
              sourceFileName: 'weekly-plan.docx',
              isDefault: false,
              createdAt: daysAgo(10),
              updatedAt: daysAgo(10),
            },
          ]
        : []),
    ]
  : []
let previewTemplateChoice: string | null = null

function previewTemplateList(): Json {
  const live = previewTemplates.filter((t) => !t.archived)
  const personal = live.filter((t) => t.userId)
  const school = live.filter((t) => t.organizationId)
  return {
    personal,
    school,
    schoolName: PREVIEW_SCHOOL,
    canManageSchool: new URLSearchParams(window.location.search).has('admin'),
    defaultId: (personal.find((t) => t.isDefault) ?? school.find((t) => t.isDefault))?.id ?? null,
  }
}

/// A stand-in for what the model writes into each kind of section.
const PREVIEW_SECTION_TEXT: Record<string, string> = {
  details: 'Teacher:\nDate:\nPeriod: Science, 7th',
  standards: 'MS-LS1-2',
  objective: 'I can explain why a cell membrane lets some things through and not others.',
  checks: '- After the prediction: pairs hold up a whiteboard with their prediction and one reason.\n- During the lab: listen for what crosses the barrier, not just "it leaks".',
  differentiation:
    'Support: a sentence starter for the prediction, and the lab directions as four numbered steps.\n\nStretch: predict what would happen with a larger molecule, and say why.',
  exit_ticket: 'In two sentences, explain why a cell without a membrane could not survive.\n\nExpected: names control of what enters and leaves the cell.',
  homework: '',
}

function previewLayout(path: string, body: Json): Json {
  if ('choice' in body) previewTemplateChoice = (body.choice as string | null) ?? null
  const list = previewTemplateList() as { personal: Json[]; school: Json[]; defaultId: string | null }
  const all = [...list.personal, ...list.school]
  const template =
    previewTemplateChoice === 'wivoza' ? null : (all.find((t) => t.id === previewTemplateChoice) ?? all.find((t) => t.id === list.defaultId) ?? null)
  if (path.includes('preview-feedback')) {
    const brought = { ...FEEDBACK, templateChoice: previewTemplateChoice }
    if (!template) return { plan: brought, appliedTemplateId: null }
    // The teacher's own lines, moved into the form as they wrote them.
    const own: Record<string, string> = {
      opening: 'Do Now: three questions on the board.',
      instruction: 'Mini-lesson: diffusion, then the membrane.',
      independent_practice: 'Group work: the dialysis bag lab.',
      exit_ticket: 'Exit: what does a membrane do?',
    }
    return {
      plan: {
        ...brought,
        templateContent: {
          templateId: template.id,
          templateName: template.name,
          sourceKey: `own:${template.id}`,
          sections: (template.sections as Json[]).map((section) => ({ ...section, text: own[String(section.kind)] ?? '' })),
        },
      },
      appliedTemplateId: template.id,
    }
  }
  const plan = lesson({ templateChoice: previewTemplateChoice })
  if (!template) return { plan, appliedTemplateId: null }
  const steps = SEQUENCE as unknown as { title: string; minutes: number; teacher: string; students: string }[]
  const stepKinds = new Set(['opening', 'instruction', 'guided_practice', 'independent_practice', 'activities', 'closing'])
  const stepSections = (template.sections as Json[]).filter((s) => stepKinds.has(String(s.kind)))
  const text = (section: Json): string => {
    if (section.kind === 'teacher_fills') return ''
    if (stepKinds.has(String(section.kind))) {
      const at = stepSections.indexOf(section)
      const share = steps.filter((_, i) => Math.min(Math.floor((i * stepSections.length) / steps.length), stepSections.length - 1) === at)
      return share.map((st) => `${st.title} (${st.minutes} min)\nTeacher: ${st.teacher}\nStudents: ${st.students}`).join('\n\n')
    }
    return PREVIEW_SECTION_TEXT[String(section.kind)] ?? ''
  }
  return {
    plan: {
      ...plan,
      templateContent: {
        templateId: template.id,
        templateName: template.name,
        sourceKey: `${template.id}:${template.updatedAt}`,
        sections: (template.sections as Json[]).map((section) => ({ ...section, text: text(section) })),
      },
    },
    appliedTemplateId: template.id,
  }
}

// Plan a Week. One week per preview page, kept so filling it in and opening
// its days can be clicked through.
const PREVIEW_OBJECTIVES = [
  'Students will be able to identify the degree, leading coefficient and end behavior of a polynomial from its equation or graph.',
  'Students will be able to find the real zeros of a polynomial by factoring and using the zero product property.',
  'Students will be able to determine the multiplicity of each zero and describe how the graph behaves at each x-intercept.',
  'Students will be able to show on a quiz that they can find zeros, multiplicity and end behavior of a polynomial.',
  'Students will be able to interpret the key values of a polynomial to describe its graph in context.',
]
let previewWeek: Json | null = null

function startPreviewWeek(body: Json): Json {
  const days = (body.days as Json[]).map((d, i) => ({
    label: d.label,
    minutes: Number(body.durationMinutes) || 50,
    note: (d.note as string | undefined) ?? null,
    objective: PREVIEW_OBJECTIVES[i % PREVIEW_OBJECTIVES.length],
    lessonPlanId: null,
  }))
  previewWeek = lesson({
    id: 'preview-week',
    planKind: 'week',
    objective: body.objective,
    subject: body.subject ?? 'Algebra 2',
    gradeLevel: body.gradeLevel ?? '11th',
    sequence: null,
    checks: null,
    misconceptions: null,
    exitTicket: null,
    week: { days, content: null },
  })
  return previewWeek
}

function fillPreviewWeek(body: Json): Json {
  const week = previewWeek!.week as { days: Json[] }
  const objectives = body.objectives as string[] | undefined
  const days = week.days.map((d, i) => (objectives?.[i] && objectives[i] !== d.objective ? { ...d, objective: objectives[i], lessonPlanId: null } : d))
  const template = body.choice === 'wivoza' ? null : previewTemplates.find((t) => t.id === body.choice && t.cadence === 'weekly' && !t.archived)
  const sections: Json[] = template
    ? (template.sections as Json[])
    : [
        { id: 'w1', title: 'This week', kind: 'other', scope: 'week' },
        { id: 'w2', title: 'Standards', kind: 'standards', scope: 'week' },
        { id: 'd1', title: 'Objective', kind: 'objective', scope: 'day' },
        { id: 'd2', title: 'Opening', kind: 'opening', scope: 'day' },
        { id: 'd3', title: 'Activities', kind: 'activities', scope: 'day' },
        { id: 'd4', title: 'Check for understanding', kind: 'checks', scope: 'day' },
        { id: 'd5', title: 'Materials', kind: 'materials', scope: 'day' },
        { id: 'd6', title: 'Homework', kind: 'homework', scope: 'day' },
      ]
  const text = (s: Json, day: Json | null): string => {
    if (s.kind === 'teacher_fills') return ''
    if (!day) return s.kind === 'details' ? 'Teacher:\nCourse: Algebra 2, 11th\nWeek of:' : s.kind === 'standards' ? '' : 'From end behavior to zeros to sketching, then a quiz and an interpretation day.'
    if (s.kind === 'objective') return String(day.objective)
    if (s.kind === 'opening') return 'Do Now: three equations on the board — name the degree and leading coefficient of each.'
    if (s.kind === 'activities') return '- Mini-lesson with two worked examples\n- Partners sort 12 graphs by end behavior\n- Whole-class debrief on the hardest two'
    if (s.kind === 'checks' || s.kind === 'assessment') return 'Exit ticket: state the end behavior of f(x) = -3x^6 + 2x^2 - 7 and say why. Look for even degree and a negative leading coefficient.'
    if (s.kind === 'homework') return String(day.note ?? '').includes('quiz') ? '' : 'Practice set: 6 polynomials, degree and end behavior.'
    return ''
  }
  previewWeek = {
    ...previewWeek!,
    templateChoice: body.choice ?? null,
    week: {
      days,
      content: {
        templateId: template?.id ?? null,
        templateName: template?.name ?? 'Wivoza weekly plan',
        shared: sections.filter((s) => s.scope === 'week').map((s) => ({ id: s.id, title: s.title, kind: s.kind, text: text(s, null) })),
        days: days.map((d) => ({
          label: d.label,
          sections: sections.filter((s) => s.scope === 'day').map((s) => ({ id: s.id, title: s.title, kind: s.kind, text: text(s, d) })),
        })),
      },
    },
  }
  return previewWeek
}

// Canvas. `?canvas=connected` starts with one install; `?canvas=send` with
// one that Send to Canvas is set up on, and a teacher who has allowed it. The
// connect page is reached at /lti/connect?token=anything.
const previewCanvasMode = new URLSearchParams(window.location.search).get('canvas')
const previewCanvas: Json[] =
  previewCanvasMode === 'connected' || previewCanvasMode === 'send'
    ? [
        {
          id: 'lti-1',
          name: 'Canvas',
          environment: 'production',
          clientId: '10000000000123',
          createdAt: daysAgo(3),
          connectedTeachers: 7,
          canvasUrl: previewCanvasMode === 'send' ? 'https://preview.instructure.com' : null,
          apiClientId: previewCanvasMode === 'send' ? '170000000000042' : null,
          sendReady: previewCanvasMode === 'send',
          sendingTeachers: previewCanvasMode === 'send' ? 4 : 0,
        },
      ]
    : []

let previewCanvasDisconnected = false

function previewCanvasSend(path: string, body: Json): Json | Json[] | null {
  if (path === '/api/canvas/status') {
    const on = previewCanvasMode === 'send' && !previewCanvasDisconnected
    return { available: previewCanvasMode === 'send', connected: on, linked: on, canvasName: 'Canvas' }
  }
  if (path === '/api/canvas/connection') {
    previewCanvasDisconnected = true
    return {}
  }
  if (path === '/api/canvas/courses') return [{ id: '12', name: 'Algebra 2 — Period 3', courseCode: 'ALG2-3' }, { id: '14', name: 'Algebra 2 — Period 5', courseCode: 'ALG2-5' }]
  if (/^\/api\/canvas\/courses\/\d+\/modules$/.test(path)) return [{ id: '5', name: 'Unit 3: Polynomials' }, { id: '6', name: 'Unit 4: Rational functions' }]
  if (path === '/api/canvas/send') return { pageUrl: 'https://preview.instructure.com/courses/12/pages/lesson', addedToModule: !!body.moduleId, published: body.published === true }
  return null
}

function previewLti(path: string, method: string, body: Json): Json | null {
  // `?school=member|other` shows the connect page for a teacher already in
  // this school, or in another; the default offers joining it.
  if (path.startsWith('/api/lti/pending')) {
    const school = new URLSearchParams(window.location.search).get('school') ?? 'offer'
    return { canvasName: 'Canvas', lmsName: 'Canvas', schoolName: PREVIEW_SCHOOL, nameInCanvas: 'Jordan Rivera', school }
  }
  if (path === '/api/lti/connect') return { ok: true, canvasName: 'Canvas', joinedSchool: body.joinSchool === true, schoolName: body.joinSchool === true ? PREVIEW_SCHOOL : null }
  if (path === '/api/lti/platforms' && method === 'GET') {
    return {
      configUrl: 'https://www.wivoza.com/api/lti/config.json',
      toolUrls: {
        login: 'https://www.wivoza.com/api/lti/login',
        launch: 'https://www.wivoza.com/api/lti/launch',
        jwks: 'https://www.wivoza.com/api/lti/jwks',
        domain: 'www.wivoza.com',
      },
      // Blackboard registered, Schoology not yet: both states can be seen.
      vendorApps: { schoology: null, blackboard: 'preview-blackboard-app-id' },
      platforms: previewCanvas.filter((p) => !p.archived),
    }
  }
  if (path === '/api/lti/platforms' && method === 'POST') {
    const lms = String(body.lms ?? 'canvas')
    const label: Record<string, string> = { canvas: 'Canvas', schoology: 'Schoology', brightspace: 'Brightspace', moodle: 'Moodle', blackboard: 'Blackboard' }
    const created = {
      id: `lti-${previewCanvas.length + 1}`,
      name: body.name ?? label[lms],
      lms,
      environment: body.environment ?? (lms === 'canvas' ? 'production' : lms),
      clientId: body.clientId ?? (lms === 'blackboard' ? 'preview-blackboard-app-id' : ''),
      deploymentId: body.deploymentId ?? null,
      createdAt: new Date().toISOString(),
      connectedTeachers: 0,
    }
    previewCanvas.unshift(created)
    return created
  }
  if (path.startsWith('/api/lti/platforms/') && method === 'PATCH') {
    const found = previewCanvas.find((p) => p.id === path.split('/').pop())
    if (found) Object.assign(found, { canvasUrl: body.canvasUrl, apiClientId: body.apiClientId, sendReady: true })
    return { ok: true }
  }
  if (path.startsWith('/api/lti/platforms/') && method === 'DELETE') {
    const found = previewCanvas.find((p) => p.id === path.split('/').pop())
    if (found) found.archived = true
    return {}
  }
  return null
}

function previewTemplates_(path: string, method: string, body: Json): Json | null {
  const id = path.replace('/api/lesson-templates', '').replace(/^\//, '')
  if (method === 'GET') return previewTemplateList()
  if (id === 'read') {
    return {
      name: 'Hampden Valley daily lesson plan',
      cadence: 'daily',
      note: 'The bottom of the second page was cut off, so check nothing is missing after Homework.',
      sourceFileName: 'lesson-plan-template.docx',
      sections: [
        { id: 's1', title: 'Teacher / Date / Course / Room', kind: 'details', prompt: null },
        { id: 's2', title: 'MA Curriculum Framework Standard(s)', kind: 'standards', prompt: 'Write the full standard code' },
        { id: 's3', title: 'Learning Target', kind: 'objective', prompt: 'Student-friendly "I can" statement, posted in the room' },
        { id: 's4', title: 'Academic Vocabulary', kind: 'vocabulary', prompt: null },
        { id: 's5', title: 'Do Now (5 min)', kind: 'opening', prompt: 'Independent, silent, on the board when students enter' },
        { id: 's6', title: 'I Do', kind: 'instruction', prompt: 'Teacher modeling' },
        { id: 's7', title: 'We Do', kind: 'guided_practice', prompt: 'Guided practice' },
        { id: 's8', title: 'You Do', kind: 'independent_practice', prompt: 'Independent practice' },
        { id: 's9', title: 'CFU Strategies', kind: 'checks', prompt: 'How will you know they got it during the lesson?' },
        { id: 's10', title: 'Differentiation / ELL Supports', kind: 'differentiation', prompt: null },
        { id: 's11', title: 'Accommodations (IEP/504)', kind: 'teacher_fills', prompt: 'List students and accommodations' },
        { id: 's12', title: 'Exit Ticket', kind: 'exit_ticket', prompt: null },
        { id: 's13', title: 'Homework', kind: 'homework', prompt: null },
        { id: 's14', title: 'Reflection (complete after teaching)', kind: 'teacher_fills', prompt: null },
      ],
    }
  }
  if (method === 'POST') {
    const school = body.scope === 'school'
    const owner = (t: Json) => (school ? !!t.organizationId : !!t.userId)
    const created: Json = {
      id: `tpl-${previewTemplates.length + 1}`,
      organizationId: school ? 'org-preview' : null,
      userId: school ? null : 'preview-user',
      name: body.name,
      cadence: body.cadence,
      sections: body.sections,
      sourceFileName: body.sourceFileName ?? null,
      isDefault: !previewTemplates.some((t) => owner(t) && !t.archived && t.isDefault),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }
    previewTemplates.unshift(created)
    return created
  }
  const template = previewTemplates.find((t) => t.id === id)
  if (!template) return null
  if (method === 'DELETE') {
    template.archived = true
    template.isDefault = false
    return {}
  }
  if (body.isDefault === true) {
    for (const t of previewTemplates) if (!!t.organizationId === !!template.organizationId) t.isDefault = false
  }
  Object.assign(template, body, { updatedAt: new Date().toISOString() })
  return template
}

// Canned answers, matched longest-path-first so '/api/lesson-plans/x/adapt'
// does not get answered by '/api/lesson-plans'.
/// "Not right?" flags left in this preview, kept for the page's lifetime.
const previewQuoteFlags: Json[] = []


// The last "Something I'm facing" coaching, so Talk It Through can find it
// when the preview follows Discuss with Wivoza Coach.
let lastRealAttempt: Json | null = null

// ---- Leader's Corner ----
// A few of each level's scenarios, enough to click through the page; the
// real bank is server/src/lib/leaderScenarios.ts.
const PREVIEW_LEADER_SCENARIOS: Json[] = [
  { id: 'assistant-suspension-meeting', audience: 'families', title: 'A suspension meeting with a parent who feels their child is targeted', text: 'You are meeting with a parent about a two-day suspension for a fight. The parent says: “Every time something happens, it’s my daughter who gets punished.” You cannot discuss the other student’s consequence.' },
  { id: 'assistant-restorative', audience: 'students', title: 'A restorative conversation after a conflict', text: 'You are leading a restorative conversation between two 9th graders after a fight. Five minutes in, one says: “This is stupid. She knows what she did,” and pushes back from the table.' },
  { id: 'assistant-referrals', audience: 'staff', title: 'A teacher who sends too many referrals', text: 'One teacher has written more office referrals this quarter than the rest of the grade level combined. They say: “If you backed me up instead of sending them right back, I wouldn’t have to keep writing them.”' },
  { id: 'assistant-attendance', audience: 'families', title: 'A chronic-absence meeting', text: 'A 10th grader has missed 22 days this semester. Their mother, who works nights, says: “I wake him up before I leave. I can’t make him get on the bus.”' },
  { id: 'assistant-grade-dispute', audience: 'families', title: 'A parent disputes a final grade', text: 'A parent says: “That C+ costs her the honors scholarship. Two of the labs were graded unfairly and the teacher won’t even answer me.”' },
  { id: 'assistant-curriculum-pushback', audience: 'staff', title: 'A department pushes back on common assessments', text: 'At the first department meeting, a teacher says: “So now we all teach to the same test? This is how you kill good teaching,” and two others agree.' },
]
// Generate a scenario, in the preview: a few canned ones in turn.
const PREVIEW_GENERATED = [
  { audience: 'families', title: 'A grandparent asks for a different bus stop', text: 'A grandparent raising two children stops you in the parking lot: “The new bus stop is a mile from our house and there’s no sidewalk. I’ve called three times. Does anybody here care?” Bus routes are set by the district.' },
  { audience: 'staff', title: 'A coach wants a player’s grade raised', text: 'The varsity basketball coach comes to your office: “He’s two points from eligible. One retake and he plays Friday. You know what this season means to him.” The teacher has already said no.' },
]
const previewGenerated: Json[] = []
const LEADER_LEVEL_LABELS: Record<string, [string, string]> = {
  district: ['District', 'District Leader'],
  building: ['Building', 'Principal'],
  assistant: ['Assistant', 'Assistant Principal, Vice Principal, Dean of Students, Dean of Academics'],
  teacher_leader: ['Teacher-leader', 'Curriculum Supervisor, Department Head, Instructional Coach'],
}
const previewLeaderAttempts: Json[] = []
const PREVIEW_USERS: Json[] = [
  // The preview account itself, so editing your own row can be tried.
  { id: 'preview', name: 'Preview Teacher', email: 'preview.teacher@wivoza.com', role: 'superadmin', jobTitle: 'Teacher', leaderLevel: null, leaderAreas: [], leaderEvaluates: false, organizationId: null, organizationName: null, suspendedAt: null, createdAt: '2026-01-01T00:00:00.000Z' },
  { id: 'u1', name: 'Preview Principal', email: 'principal@maple.example', role: 'org_admin', jobTitle: 'Principal', leaderLevel: 'building', leaderAreas: [], leaderEvaluates: false, organizationId: 'preview-org', organizationName: 'Maple Ridge Academy', suspendedAt: null, createdAt: '2026-09-01T00:00:00.000Z' },
  { id: 'u2', name: 'Preview Dept Head', email: 'dept@maple.example', role: 'teacher', jobTitle: 'Instructional Coach', leaderLevel: null, leaderAreas: [], leaderEvaluates: false, organizationId: 'preview-org', organizationName: 'Maple Ridge Academy', suspendedAt: null, createdAt: '2026-09-02T00:00:00.000Z' },
  { id: 'u3', name: 'Preview Science Teacher', email: 'science@maple.example', role: 'teacher', jobTitle: 'Teacher', leaderLevel: null, leaderAreas: [], leaderEvaluates: false, organizationId: 'preview-org', organizationName: 'Maple Ridge Academy', supervisorId: 'u2', subjects: 'Science', gradeLevels: '7th', suspendedAt: null, createdAt: '2026-09-03T00:00:00.000Z' },
  // Supervisor Assignments: a few more teachers, two without a supervisor.
  { id: 'u4', name: 'Maya Chen', email: 'maya@maple.example', role: 'teacher', jobTitle: 'Teacher', leaderLevel: null, leaderAreas: [], leaderEvaluates: false, organizationId: 'preview-org', organizationName: 'Maple Ridge Academy', supervisorId: 'u2', subjects: 'Science', gradeLevels: '8th', suspendedAt: null, createdAt: '2026-09-04T00:00:00.000Z' },
  { id: 'u5', name: 'Daniel Brooks', email: 'daniel@maple.example', role: 'teacher', jobTitle: 'Teacher', leaderLevel: null, leaderAreas: [], leaderEvaluates: false, organizationId: 'preview-org', organizationName: 'Maple Ridge Academy', supervisorId: 'u1', subjects: 'Math', gradeLevels: '10th', suspendedAt: null, createdAt: '2026-09-05T00:00:00.000Z' },
  { id: 'u6', name: 'Aisha Patel', email: 'aisha@maple.example', role: 'teacher', jobTitle: 'Teacher', leaderLevel: null, leaderAreas: [], leaderEvaluates: false, organizationId: 'preview-org', organizationName: 'Maple Ridge Academy', supervisorId: null, subjects: 'ELA', gradeLevels: '7th', suspendedAt: null, createdAt: '2026-09-06T00:00:00.000Z' },
  { id: 'u7', name: 'Elena Ruiz', email: 'elena@maple.example', role: 'teacher', jobTitle: 'Teacher', leaderLevel: null, leaderAreas: [], leaderEvaluates: false, organizationId: 'preview-org', organizationName: 'Maple Ridge Academy', supervisorId: null, subjects: 'Math', gradeLevels: '6th', suspendedAt: null, createdAt: '2026-09-07T00:00:00.000Z' },
]

function previewLeaders(path: string, method: string, body: Json): Json | Json[] | null {
  const level = String(PROFILE.leaderLevel ?? '')
  if (!LEADER_LEVEL_LABELS[level]) return null
  if (path.startsWith('/api/leaders/scenarios/') && path.endsWith('/hint')) {
    const n = Array.isArray(body.previous) ? body.previous.length : 0
    return {
      hint: [
        'Before defending the decision, name what the other person is afraid of losing.',
        'Decide what you can promise today and what you have to take forward.',
      ][n % 2],
    }
  }
  if (path === '/api/leaders/scenarios/generate' && method === 'POST') {
    const next = PREVIEW_GENERATED[previewGenerated.length % PREVIEW_GENERATED.length]
    const made: Json = { id: `gen.preview-${previewGenerated.length + 1}`, ...next }
    previewGenerated.push(made)
    return made
  }
  if (path === '/api/leaders/scenarios') {
    const [label, titles] = LEADER_LEVEL_LABELS[level]
    return {
      level: { value: level, label, titles },
      audiences: [
        { value: 'families', label: 'Families' },
        { value: 'students', label: 'Students' },
        { value: 'staff', label: 'Staff' },
        { value: 'community', label: 'Board & community' },
        { value: 'up_the_chain', label: 'Your supervisor' },
      ],
      scenarios: PREVIEW_LEADER_SCENARIOS,
    }
  }
  if (path === '/api/leaders/attempts' && method === 'POST') {
    const curated = [...PREVIEW_LEADER_SCENARIOS, ...previewGenerated].find((s) => s.id === body.scenarioId)
    const response = body.walkThrough === true ? '' : String(body.responseText ?? '')
    const scenarioText = String(curated?.text ?? body.situationText ?? '')
    const attempt: Json = {
      id: `preview-leader-${previewLeaderAttempts.length + 1}`,
      level,
      source: !curated ? 'own' : String(curated.id).startsWith('gen.') ? 'generated' : 'curated',
      curatedId: curated && !String(curated.id).startsWith('gen.') ? curated.id : null,
      audience: curated?.audience ?? null,
      scenarioText,
      responseText: response,
      feedback: response
        ? 'Opening with what you know and what you can’t share was the right first move — it keeps the parent from hearing silence as a cover-up.\n\n- Name the feeling before the facts: “It sounds like this feels unfair to you.”\n- Say plainly what you will look into, and when you will call back.'
        : 'What matters most here is that the parent leaves feeling heard, even if the outcome stands.\n\n- Start by listening, not explaining.\n- Say what you can and can’t share, once.\n- End with a specific follow-up.\n\nTry saying it in your own words below.',
      modelResponse: '“Thank you for coming in. I can hear how frustrating this is. I can’t talk about another student’s consequence, but I can walk you through exactly what happened with your daughter and why — and I want to hear what you think we missed.”',
      conversation: [
        { role: 'user', text: scenarioText, createdAt: new Date().toISOString() },
        response
          ? { role: 'assistant', text: 'seed', createdAt: new Date().toISOString() }
          : { role: 'assistant', text: 'The parent needs to feel heard before anything else lands. What do you most want them to walk away knowing?', createdAt: new Date().toISOString() },
      ],
      saved: false,
      createdAt: new Date().toISOString(),
    }
    if (!response) {
      // Walk me through it: a conversation first, coaching on Get coaching.
      attempt.feedback = null
      attempt.modelResponse = null
    }
    previewLeaderAttempts.unshift(attempt)
    return attempt
  }
  const coachingFor = path.match(/^\/api\/leaders\/attempts\/([^/]+)\/coaching$/)
  if (coachingFor && method === 'POST') {
    const found = previewLeaderAttempts.find((a) => a.id === coachingFor[1])
    if (!found) return null
    found.feedback = 'You worked out the most important thing yourself: lead with listening, then be clear about what you can share.\n\n- Open by naming what you heard.\n- Say once what you can’t discuss, and why.\n- End with a specific follow-up and a time.'
    found.modelResponse = '“Thank you for coming in. I can hear how much this matters to you. Here is what I can tell you today, and here is when I will call you back.”'
    return found
  }
  const chat = path.match(/^\/api\/leaders\/attempts\/([^/]+)\/chat$/)
  if (chat) {
    const attempt = previewLeaderAttempts.find((a) => a.id === chat[1])
    if (!attempt) return null
    const now = new Date().toISOString()
    attempt.conversation = [
      ...(attempt.conversation as Json[]),
      { role: 'user', text: String(body.message ?? ''), createdAt: now },
      {
        role: 'assistant',
        text: attempt.feedback
          ? 'That version holds the line and still sounds like you. One thing to sharpen: give a day for the follow-up call, not “soon”.'
          : 'Good — that is the heart of it. So what is the very first thing you would say when they sit down?',
        createdAt: now,
      },
    ]
    return attempt
  }
  const one = path.match(/^\/api\/leaders\/attempts\/([^/]+)$/)
  if (one && method === 'PATCH') {
    const attempt = previewLeaderAttempts.find((a) => a.id === one[1])
    if (attempt) attempt.saved = body.saved === true
    return attempt ?? null
  }
  if (path === '/api/leaders/attempts') return previewLeaderAttempts
  return null
}

function previewRealAttempt(body: Json): Json {
  const situation = 'A student keeps calling out answers before anyone else can think, and the quieter kids have stopped trying.'
  const response = String(body.responseText ?? '')
  return {
    id: 'preview-real-attempt', scenarioId: String(body.scenarioId ?? 'preview-real'), responseText: response,
    feedback: 'Naming the pattern privately rather than in front of the class protects the relationship, and that is the right instinct.\n\nTwo things to strengthen:\n- Give him a job for his speed: he writes his answer down and holds it until you call on him.\n- Change the structure, not just the student: a few seconds of silent think time before anyone answers makes room for the quieter kids without singling him out.',
    modelResponse: '"I love how fast you get there. Today I need you to write it down and hold it — I\u2019m going to call on you for the second question, not the first."',
    rating: 4, saved: false, createdAt: new Date().toISOString(),
    scenario: { id: 'preview-real', text: situation, focusArea: 'classroom_management', category: 'disengagement', gradeBand: '6-8', difficulty: 'intermediate', source: 'teacher', createdAt: new Date().toISOString() },
    conversation: [{ role: 'user', text: situation }, { role: 'assistant', text: 'seed' }],
    triedAt: null, reflectionNote: null,
  }
}

function answer(path: string, method: string, body: Json): Json | Json[] | null | typeof PREVIEW_JSON_NULL {
  // Practice's "Something real", end to end: the situation is stored, then
  // coached and classified on the first response.
  if (path === '/api/conversation-prep/generate-scenario' && method === 'POST') {
    return { situationText: 'A parent emails asking why their child got a C on the last essay when they worked on it all weekend.', gradeBand: String(body.gradeBand ?? '6-8') }
  }
  // "Make one up for me": a fixed scenario, so the response box can be seen.
  if (path === '/api/scenarios/generate' && method === 'POST') {
    return {
      id: 'preview-generated', text: 'Your assistant principal stops by during your planning period and asks you to stop sending students to the office for phone violations unless it is the third offense.',
      focusArea: 'professionalism', category: 'admin', gradeBand: String(body.gradeBand ?? '6-8'), difficulty: 'beginner',
      source: 'generated', createdAt: new Date().toISOString(),
    }
  }
  if (path === '/api/scenarios/real' && method === 'POST') {
    return {
      id: 'preview-real', text: String(body.text ?? ''), focusArea: null, category: 'own_situation',
      gradeBand: String(body.gradeBand ?? '6-8'), difficulty: 'intermediate', source: 'teacher',
      createdAt: new Date().toISOString(),
    }
  }
  if (path === '/api/attempts' && method === 'POST') {
    lastRealAttempt = previewRealAttempt(body)
    return lastRealAttempt
  }
  if (path.startsWith('/api/leaders/')) return previewLeaders(path, method, body)
  if (path.startsWith('/api/school-focus')) return previewSchoolFocus(method, body)
  if (path.endsWith('/school-focus-idea/dismiss')) return lesson({ schoolFocusIdea: null })
  if (path.endsWith('/school-focus-idea/suggest')) {
    return lesson({
      schoolFocusIdea: {
        priorityId: 'preview-priority',
        name: 'Academic Discussions',
        text: 'If it fits your goal, the pair sort in step 4 is the place: before pairs place a card, each partner says why that function goes with that organelle, and the other adds to it or questions it.',
      },
    })
  }
  // `?signedout` shows the signed-out pages (the sign-in card); `?microsoft`
  // shows its Microsoft button, as when the Microsoft app is registered.
  if (path.startsWith('/api/auth/providers')) return { microsoft: new URLSearchParams(window.location.search).has('microsoft') }
  if (path.startsWith('/api/auth/me') && new URLSearchParams(window.location.search).has('signedout')) return null
  // The recording notice: unseen until acknowledged in this tab, so it can be
  // clicked through on every reload.
  if (path === '/api/profile' && method === 'PUT' && body.acknowledgeRecordingNotice === true) {
    PROFILE.recordingNoticeAt = new Date().toISOString()
  }
  if (path.startsWith('/api/auth/me') || path.startsWith('/api/profile')) return PROFILE
  if (path.startsWith('/api/lti/')) return previewLti(path, method, body)
  if (path.startsWith('/api/canvas/')) return previewCanvasSend(path, body)
  if (path.startsWith('/api/lesson-templates')) return previewTemplates_(path, method, body)
  if (path === '/api/lesson-plans/week') return startPreviewWeek(body)
  if (path.endsWith('/week/fill')) return fillPreviewWeek(body)
  if (path.endsWith('/lesson-plans/generate') && body.weekPlanId && previewWeek) {
    const index = Number(body.weekDay)
    const id = `preview-week-day-${index}`
    const week = previewWeek.week as { days: Json[] }
    week.days[index] = { ...week.days[index], lessonPlanId: id }
    return lesson({ id, objective: body.objective, weekPlanId: previewWeek.id, subject: 'Algebra 2', gradeLevel: '11th' })
  }
  if (path.startsWith('/api/lesson-plans/preview-week-day-') && method === 'GET') {
    return lesson({ id: path.split('/').pop(), weekPlanId: 'preview-week', subject: 'Algebra 2', gradeLevel: '11th' })
  }
  if (path === '/api/lesson-plans/preview-week' && method === 'GET') return previewWeek
  if (path.startsWith('/api/lesson-plans/') && path.endsWith('/layout')) return previewLayout(path, body)
  if (path.endsWith('/adapt')) {
    const action = String(body.action ?? 'simplify')
    // A plan the teacher brought themselves is revised as prose, not as the
    // structured sections — same split the real route makes.
    if (path.includes('preview-feedback')) {
      return {
        ...FEEDBACK,
        pendingAdaptation: {
          action,
          label: action === 'simplify' ? 'Simplify' : 'Add Challenge',
          minutes: null,
          summary: '- Moved the mini-lesson after the lab so the bag is the first thing they meet\n- Replaced the exit question with one that asks for selectivity by name',
          sections: {
            planText:
              'Do Now: three questions on the board.\n\nGroup work: the dialysis bag lab — predict first, in writing.\n\nMini-lesson: name what they saw. Diffusion, then the membrane.\n\nExit: in two sentences, why can a cell not survive without a membrane?',
          },
        },
      }
    }
    const minutes = Number(body.targetMinutes) || null
    const label =
      action === 'simplify' ? 'Simplify' : action === 'challenge' ? 'Add Challenge' : action === 'participation' ? 'Increase Participation' : 'Adjust Time'
    return lesson({
      pendingAdaptation: {
        action,
        label,
        minutes,
        summary:
          action === 'time'
            ? `- Cut the sense-making discussion and folded its question into the naming step\n- Retimed every part to add up to ${minutes ?? 30} minutes\n- Protected the investigation and the exit ticket`
            : '- Broke the investigation directions into four numbered steps\n- Added a sentence starter for the prediction\n- Kept the learning goal and the exit ticket as they were',
        sections: {
          objective: 'Students will be able to explain why a cell membrane lets some things through and not others.',
          successCriteria: '- I can name two things a membrane does\n- I can explain what would happen without one',
          approach: 'Inquiry, then naming the idea',
          sequence: action === 'time' ? ADAPTED_SEQUENCE : SEQUENCE,
          exitTicket: {
            task: 'In two sentences, explain why a cell without a membrane could not survive.',
            expected: 'Names control of what enters and leaves the cell.',
            signals: null,
            nextStep: null,
          },
        },
      },
    })
  }
  // The rest of a brought plan's cycle stays a brought plan, so Improve a
  // Lesson can be clicked through without turning into a built lesson.
  if (path.includes('preview-feedback') && method !== 'GET') {
    if (path.endsWith('/apply-adaptation')) {
      return {
        ...FEEDBACK,
        planText:
          'Do Now: three questions on the board.\n\nGroup work: the dialysis bag lab — predict first, in writing.\n\nMini-lesson: name what they saw. Diffusion, then the membrane.\n\nExit: in two sentences, why can a cell not survive without a membrane?',
        versionHistory: [{ label: 'Original', savedAt: new Date().toISOString(), sections: { planText: FEEDBACK.planText }, durationMinutes: null }],
      }
    }
    if (path.endsWith('/presentation-feedback')) {
      return {
        ...FEEDBACK,
        deliveryCoaching: {
          openingHook: 'Start with the bag in the beaker before the mini-lesson.',
          pacing: 'Give the lab the most time; the Do Now can be five minutes.',
          engagementCheckpoints: 'Predictions on whiteboards before the lab.',
          explainingTheHardPart: 'Name selectivity after they have seen it.',
          closing: 'An exit ticket that asks why, not what.',
        },
      }
    }
    return FEEDBACK
  }
  if (path.endsWith('/apply-adaptation')) {
    return lesson({
      durationMinutes: 30,
      sequence: ADAPTED_SEQUENCE,
      versionHistory: [{ label: 'Original', savedAt: new Date().toISOString(), sections: { sequence: SEQUENCE }, durationMinutes: 45 }],
    })
  }
  if (path.endsWith('/presentation-feedback')) {
    return lesson({
      deliveryCoaching: {
        openingHook: 'Hold the bag up before you say a word and ask what will happen.',
        pacing: 'Protect the 12 minutes of sense-making; cut the launch short before you cut that.',
        engagementCheckpoints: 'Whiteboards after the prediction; two pairs report what their data rules out.',
        explainingTheHardPart: 'Name "selectively permeable" only after students have argued for it.',
        closing: 'Exit ticket on their own, collected at the door.',
      },
    })
  }
  if (path.endsWith('/discard-adaptation') || path.endsWith('/revert') || path.endsWith('/undo-adaptation')) return lesson()
  if (path.endsWith('/infer-context')) {
    return { topic: 'Cell membranes and diffusion', subject: 'Science', gradeLevel: '7th grade', followUp: 'What do you want students to be able to do with this reading by the end?' }
  }
  if (path.endsWith('/lesson-plans/generate')) return body.kind === 'ideas' ? IDEAS : lesson()
  if (path.endsWith('/lesson-plans/feedback')) return FEEDBACK
  if (path.startsWith('/api/lesson-plans')) {
    if (method !== 'GET') return lesson()
    // A GET with an id is one plan (the printable report); without one it is
    // the history list.
    const id = path.replace('/api/lesson-plans', '').split('?')[0].replace(/^\//, '')
    if (!id) return homeTools().has('planning') ? [lesson({ createdAt: daysAgo(8) })] : []
    return id === 'preview-ideas' ? IDEAS : id === 'preview-feedback' ? FEEDBACK : lesson()
  }

  if (path.startsWith('/api/admin/overview/breakdown')) return adminBreakdown()
  // Which My Growth focus teachers picked. Worth a real fixture rather than an
  // empty one: this is the surface that shows whether the seven metrics the
  // trend redesign kept are the ones teachers actually choose.
  if (path.startsWith('/api/admin/overview/focus-areas')) {
    return {
      suppressed: false,
      minTeachers: 3,
      totalTeachers: 27,
      areas: [
        { metric: 'talkRatio', count: 7 },
        { metric: 'waitTime2', count: 5 },
        { metric: 'teacherPace', count: 4 },
        { metric: 'higherOrderPct', count: 3 },
        // A teacher who chose a metric before it was retired. It still has to
        // render, which is why retired members were kept in the type.
        { metric: 'avgWaitTime', count: 2 },
      ],
      otherCount: 6,
    }
  }
  // A DIFFERENT endpoint with a different shape — the card reads `.items`, and
  // returning a bare array here took the whole page to a blank screen rather
  // than failing one card.
  if (path.startsWith('/api/admin/pd-focus-areas')) return { items: [], themeCounts: {} }
  if (path.startsWith('/api/admin/coaching-priorities')) return previewAdminPriorities(path, method, body)
  // The school roster: the principal's own members, with a supervisor picker.
  const editMember = path.match(/^\/api\/admin\/members\/([A-Za-z0-9-]+)$/)
  if (editMember && method === 'PATCH') {
    const target = PREVIEW_USERS.find((u) => u.id === editMember[1])
    if (target) Object.assign(target, body)
    return { status: 'ok' }
  }
  {
    const member = path.match(/^\/api\/admin\/members\/([^/]+)$/)
    if (member && method === 'PATCH') {
      const row = PREVIEW_USERS.find((u) => u.id === member[1]) as Json | undefined
      if (row) Object.assign(row, body)
      return { status: 'ok' }
    }
  }
  // My Teachers (routes/myTeachers.ts).
  if (path === '/api/my-teachers') {
    return {
      year: 2026,
      teachers: [
        { teacherId: 'u4', teacherName: 'Maya Chen', department: 'Science', assigned: true, observations: 3, lastObservedAt: '2026-12-06T00:00:00.000Z', frameworkName: 'Danielson Framework for Teaching (2022)', overall: { average: 2.8, level: 3, rated: 24 }, scaleName: 'Proficient', growthPlanShared: previewGrowth.shared },
        { teacherId: 'u5', teacherName: 'Jordan Ellis', department: 'Math', assigned: true, observations: 1, lastObservedAt: '2026-10-14T00:00:00.000Z', frameworkName: 'Danielson Framework for Teaching (2022)', overall: { average: 3.3, level: 3, rated: 9 }, scaleName: 'Proficient', growthPlanShared: false },
        { teacherId: 'u6', teacherName: 'Sam Rivera', department: 'Math', assigned: true, observations: 0, lastObservedAt: null, frameworkName: null, overall: null, scaleName: null, growthPlanShared: false },
        { teacherId: 'u7', teacherName: 'Priya Nair', department: 'English', assigned: false, observations: 1, lastObservedAt: '2026-11-03T00:00:00.000Z', frameworkName: 'Danielson Framework for Teaching (2022)', overall: { average: 2.4, level: 2, rated: 9 }, scaleName: 'Basic', growthPlanShared: false },
      ],
    }
  }
  if (path.startsWith('/api/my-teachers/')) {
    const codes: [string, string, string][] = [
      ['2a', 'Cultivating Respectful and Affirming Environments', 'Domain 2'],
      ['2b', 'Fostering a Culture for Learning', 'Domain 2'],
      ['2c', 'Maintaining Purposeful Environments', 'Domain 2'],
      ['2d', 'Supporting Positive Student Behavior', 'Domain 2'],
      ['3a', 'Communicating About Purpose and Content', 'Domain 3'],
      ['3b', 'Using Questioning and Discussion Techniques', 'Domain 3'],
      ['3c', 'Engaging Students in Learning', 'Domain 3'],
      ['3d', 'Using Assessment for Learning', 'Domain 3'],
    ]
    const grid: Record<string, (number | null)[]> = { '2a': [3, 4, 4], '2b': [3, 3, 3], '2c': [2, 2, 3], '2d': [3, 3, null], '3a': [3, 3, 3], '3b': [2, 2, 3], '3c': [2, 3, 3], '3d': [1, 2, 2] }
    const ids = ['o1', 'o2', 'preview-obs-sent']
    const comps = codes.map(([code, name, domain]) => {
      const lv = grid[code]
      const rated = lv.filter((x): x is number => x != null)
      return { code, name, domain, levels: ids.map((id, i) => ({ observationId: id, level: lv[i] })), latest: [...rated].pop() ?? null, average: Math.round((rated.reduce((a, b) => a + b, 0) / rated.length) * 10) / 10 }
    })
    return {
      teacher: { id: 'u4', name: 'Maya Chen', department: 'Science', subject: 'Science', gradeLevel: '8th' },
      assigned: true,
      year: 2026,
      years: [2026, 2025],
      record: {
        observations: [
          { id: 'preview-obs-sent', date: '2026-12-06T00:00:00.000Z', observerName: 'Preview Dept Head', mine: true, lessonTitle: 'Why salt water conducts', frameworkName: 'Danielson', average: 3, level: 3 },
          { id: 'o2', date: '2026-10-20T00:00:00.000Z', observerName: 'Dr. Alvarez', mine: false, lessonTitle: 'Density lab', frameworkName: 'Danielson', average: 2.8, level: 3 },
          { id: 'o1', date: '2026-09-18T00:00:00.000Z', observerName: 'Preview Dept Head', mine: true, lessonTitle: 'Lab safety', frameworkName: 'Danielson', average: 2.4, level: 2 },
        ],
        frameworks: [
          {
            name: 'Danielson Framework for Teaching (2022)',
            scale: [{ value: 1, name: 'Emerging' }, { value: 2, name: 'Basic' }, { value: 3, name: 'Proficient' }, { value: 4, name: 'Distinguished' }],
            observationIds: ids,
            components: comps,
            domains: [{ domain: 'Domain 2', average: 3, rated: 11 }, { domain: 'Domain 3', average: 2.6, rated: 12 }],
            overall: { average: 2.8, level: 3, rated: 23 },
          },
        ],
      },
      growthPlan: previewGrowth.shared ? { goals: previewGrowth.goals.filter((g) => g.status === 'active' || g.status === 'done').map((g) => ({ title: g.title, code: g.code, status: g.status as 'active' | 'done' })), sharedAt: new Date().toISOString() } : null,
    }
  }
  // The teacher's own Growth Plan (routes/growthPlan.ts).
  if (path.startsWith('/api/growth-plan')) {
    const g = previewGrowth
    const view = () => ({ ...g, goals: g.goals, suggestions: g.suggestions.filter((x) => x.status === 'pending') })
    if (path === '/api/growth-plan' && method === 'GET') return view()
    if (path === '/api/growth-plan' && method === 'PUT') {
      g.goals = (body.goals ?? []) as typeof g.goals
      if (!g.startsOn && g.goals.some((x) => x.status === 'active')) {
        g.startsOn = new Date().toISOString()
        g.endsOn = new Date(Date.now() + 42 * 86_400_000).toISOString()
      }
      return view()
    }
    if (path === '/api/growth-plan/draft') {
      g.goals = [
        ...g.goals.filter((x) => x.status !== 'proposed'),
        { id: 'p1', title: 'Give every question more thinking time', why: 'Your November observation and two of your own lessons point to quick answers from the same few students.', steps: ['Wait three seconds before calling on anyone', 'Ask students to tell a partner first'], code: '3b', source: 'wivoza', status: 'proposed', createdAt: new Date().toISOString() },
        { id: 'p2', title: 'End each lesson with a quick check', why: 'Your Self Evaluations rarely heard a check on what students learned.', steps: ['Use one exit ticket question', 'Sort answers into got it / not yet'], code: '3d', source: 'wivoza', status: 'proposed', createdAt: new Date().toISOString() },
      ]
      g.strength = 'Students feel safe to try: your warm, respectful classroom shows up in every source.'
      g.draftedAt = new Date().toISOString()
      return view()
    }
    if (path === '/api/growth-plan/share') {
      g.shared = body.share === true
      return view()
    }
    if (path === '/api/growth-plan/new-cycle') {
      g.goals = g.goals.filter((x) => x.status === 'active' || x.status === 'proposed')
      return view()
    }
    const answer = path.match(/^\/api\/growth-plan\/suggestions\/([^/]+)$/)
    if (answer) {
      const sug = g.suggestions.find((x) => x.id === answer[1])
      if (sug) {
        sug.status = body.accept ? 'accepted' : 'declined'
        if (body.accept) g.goals.push({ id: `s-${sug.id}`, title: sug.title, why: sug.note, steps: [], code: sug.code, source: 'supervisor', status: 'active', createdAt: new Date().toISOString() })
      }
      return view()
    }
    if (path === '/api/growth-plan/visibility') {
      return {
        supervisorName: g.supervisorName,
        growthPlan: g.shared ? { sharedAt: new Date().toISOString(), goals: g.goals.filter((x) => x.status === 'active' || x.status === 'done') } : null,
        selfEvaluations: [{ sessionId: 'preview-report', date: '2026-11-20T00:00:00.000Z', subject: 'Science', sharedAt: '2026-11-21T00:00:00.000Z' }],
        sentToYou: { observations: 1, walkthroughs: 1, planReviews: 0 },
      }
    }
    if (path === '/api/growth-plan/suggest') {
      g.suggestions.unshift({ id: `sug-${g.suggestions.length + 1}`, title: String(body.title), note: String(body.note ?? ''), code: (body.code as string) ?? null, createdAt: new Date().toISOString(), supervisorName: 'Preview Dept Head', status: 'pending' })
      return { status: 'ok' }
    }
    if (path.startsWith('/api/growth-plan/teacher/')) {
      return {
        teacherName: 'Jordan Ellis',
        plan: g.shared ? { sharedAt: new Date().toISOString(), startsOn: g.startsOn, endsOn: g.endsOn, goals: g.goals.filter((x) => x.status === 'active' || x.status === 'done').map(({ title, why, steps, code, status }) => ({ title, why, steps, code, status })) } : null,
        suggestions: g.suggestions.map(({ id, title, code, status, createdAt }) => ({ id, title, code, status, createdAt })),
      }
    }
  }
  // The school's PD Plan (lib/pdPlan.ts): 14 of 20 teachers observed.
  if (path.startsWith('/api/admin/pd-plan')) {
    const c = (code: string, name: string, domain: string, rated: number, below: number, average: number) => ({ code, name, domain, rated, below, average })
    const env = 'Domain 2: Learning Environments'
    const exp = 'Domain 3: Learning Experiences'
    const all = [
      c('2a', 'Cultivating Respectful and Affirming Environments', env, 14, 0, 3.4),
      c('2b', 'Fostering a Culture for Learning', env, 14, 2, 3.0),
      c('2c', 'Maintaining Purposeful Environments', env, 14, 3, 2.9),
      c('2d', 'Supporting Positive Student Behavior', env, 13, 1, 3.1),
      c('3a', 'Communicating About Purpose and Content', exp, 14, 2, 3.0),
      c('3b', 'Using Questioning and Discussion Techniques', exp, 14, 9, 2.4),
      c('3c', 'Engaging Students in Learning', exp, 14, 4, 2.8),
      c('3d', 'Using Assessment for Learning', exp, 14, 7, 2.5),
    ]
    const school = { observed: 14, enough: true, components: all, needs: [all[5], all[7], all[6]], strengths: [all[0], all[3]] }
    return {
      frameworkName: 'Danielson Framework for Teaching (2022)',
      meetsAt: 3,
      meetsName: 'Meeting Expectations',
      minGroup: 3,
      coverage: { teachers: 20, observed: 14, observedLast90Days: 9 },
      school,
      departments: [
        { name: 'Math', teachers: 6, ...school, observed: 5, needs: [all[7]], strengths: [all[0]] },
        { name: 'Science', teachers: 4, ...school, observed: 4, needs: [all[5]], strengths: [all[3]] },
        { name: 'Art', teachers: 2, observed: 1, enough: false, components: [], needs: [], strengths: [] },
      ],
      withoutDepartment: 3,
      notCounted: { notSent: 2, typedName: 1, otherSchool: 1, older: 0, otherRubric: [] },
    }
  }
  if (path.startsWith('/api/admin/members')) {
    return PREVIEW_USERS.filter((u) => u.organizationId === 'preview-org').map((u) => ({
      id: u.id, name: u.name, email: u.email, jobTitle: u.jobTitle, role: u.role, suspendedAt: u.suspendedAt,
      createdAt: u.createdAt, lastActiveAt: '2026-11-14T00:00:00.000Z', supervisorId: u.supervisorId ?? null,
      subjects: u.subjects ?? null, gradeLevels: u.gradeLevels ?? null, department: (u as Json).department ?? null,
    }))
  }
  if (path === '/api/admin/users') return PREVIEW_USERS
  const editUser = path.match(/^\/api\/admin\/users\/([A-Za-z0-9-]+)$/)
  if (editUser && method === 'PATCH') {
    const target = PREVIEW_USERS.find((u) => u.id === editUser[1])
    if (target) Object.assign(target, body)
    return target ?? null
  }
  {
    const user = path.match(/^\/api\/admin\/users\/([^/]+)$/)
    if (user && method === 'PATCH') {
      const row = PREVIEW_USERS.find((u) => u.id === user[1])
      if (row) Object.assign(row, body)
      if (row?.id === 'preview' && 'leaderLevel' in body) PROFILE.leaderLevel = body.leaderLevel
      return row ?? null
    }
  }
  if (path === '/api/admin/organizations') return [{ id: 'preview-org', name: 'Maple Ridge Academy', joinCode: 'MAPLE', adminEmails: null, teacherCount: 2 }]
  if (path === '/api/admin/organizations/preview-org/end-agreement') {
    const report = {
      organizationId: 'preview-org',
      organizationName: 'Maple Ridge Academy',
      members: [
        { userId: 'p1', name: 'Dana Reyes', email: 'dana@maple.example', lessons: 12, conversations: 7, parentMessages: 2, conversationPrep: 1, conversationPlans: 0, assignmentSessions: 3, practice: 4, coachMemory: true },
        { userId: 'p2', name: null, email: 'sam@maple.example', lessons: 0, conversations: 0, parentMessages: 0, conversationPrep: 0, conversationPlans: 0, assignmentSessions: 0, practice: 0, coachMemory: false },
      ],
    }
    return method === 'POST' ? { ...report, deletedAt: new Date().toISOString() } : report
  }
  if (path.startsWith('/api/admin/overview')) return adminOverview()
  if (path.startsWith('/api/admin/')) return []

  // --- Home ---
  const tools = homeTools()
  if (path.startsWith('/api/follow-ups/due')) {
    return tools.has('checkin')
      ? [{ id: 'preview-followup', checkInQuestion: 'How did the seating change go with 3rd period?', createdAt: daysAgo(2) }]
      : []
  }
  // One finished report, so the Lesson Debrief page itself can be opened and
  // clicked through — the list fixture below only ever fed Home's cards, which
  // is why a layout change inside the report could not be looked at before it
  // shipped. `?preview=1` at /audio-coaching/preview-report opens it.
  // The v3 coach notes. The real ones are written by a model on the server;
  // this stands in with a note per section built from the findings sent, so
  // the layout and the before -> after can be looked at without one.
  if (/^\/api\/audio-sessions\/[A-Za-z0-9-]+\/insights-notes$/.test(path) && method === 'POST') {
    type Ev = { id: string; polarity: string; quote: string }
    type Fi = { key: string; label: string; state: string; value: string | null; evidence: Ev[] }
    const sections: Record<string, Json> = {}
    for (const sec of (body.sections ?? []) as { key: string; findings: Fi[] }[]) {
      const measured = sec.findings.filter((f) => f.state === 'measured' && f.value)
      if (measured.length === 0) {
        sections[sec.key] = { lead: null, more: [], findingRefs: [], keep: null, try: null, source: 'unavailable' }
        continue
      }
      const all = sec.findings.flatMap((f) => f.evidence)
      const keep = all.find((e) => e.polarity !== 'growth')
      const growth = all.find((e) => e.polarity === 'growth')
      sections[sec.key] = {
        lead: `${measured[0].label}: ${measured[0].value}. (Preview note — the real one is written on the server.)`,
        more: ['A second paragraph would sit here, behind Read more.'],
        findingRefs: [measured[0].key],
        keep: keep ? { evidenceId: keep.id, text: 'This line is worth keeping.' } : null,
        try: growth ? { evidenceId: growth.id, text: 'Try a pause before the big idea.', rewrite: 'Here is the key idea. (pause) ' + growth.quote.split(' ').slice(0, 8).join(' ') } : null,
        // The first stuck item linked to the first Take it further line.
        guidanceLinks:
          sec.key === 'content_lens' && (sec as { stuck?: string[] }).stuck?.length
            ? (sec.findings.find((f) => f.key === 'take_it_further')?.evidence ?? []).slice(0, 1).map((e) => ({ stuckIndex: 0, evidenceId: e.id }))
            : [],
        source: 'model',
      }
    }
    return { version: 1, inputHash: 'preview', generatedAt: new Date().toISOString(), sections }
  }
  // The focus loop. A made-up focus "from last lesson" so the check-in card
  // shows, and whatever is picked here kept for the page's lifetime.
  if (/^\/api\/audio-sessions\/[A-Za-z0-9-]+\/lesson-focus\/previous$/.test(path)) {
    return {
      previous: {
        sessionId: 'preview-a1',
        sessionDate: daysAgo(7),
        next: {
          findingKey: 'directions',
          findingLabel: 'Directions',
          text: 'Name the time and the product in every set of directions.',
          value: '0 of 3 complete',
          line: null,
          rewrite: null,
          pickedAt: daysAgo(6),
        },
      },
    }
  }
  if (/^\/api\/audio-sessions\/[A-Za-z0-9-]+\/lesson-focus\/next$/.test(path) && method === 'PUT') {
    return { next: { ...body, pickedAt: new Date().toISOString() } }
  }
  if (/^\/api\/audio-sessions\/[A-Za-z0-9-]+\/lesson-focus\/check-in$/.test(path)) {
    return { checkIn: { ...body, checkedAt: new Date().toISOString() } }
  }
  // "Not right?" flags, kept for the page's lifetime only.
  if (/^\/api\/audio-sessions\/[A-Za-z0-9-]+\/quote-flags$/.test(path)) {
    if (method === 'POST') {
      const flag = { findingKey: String(body.findingKey), segmentId: String(body.segmentId), createdAt: new Date().toISOString() }
      previewQuoteFlags.push(flag)
      return flag
    }
    return previewQuoteFlags
  }
  // The focus said simply. The real line is written by a model on the server
  // (lib/focusLine.ts); this stands in so the card can be looked at.
  if (/^\/api\/audio-sessions\/[A-Za-z0-9-]+\/focus-line$/.test(path) && method === 'POST') {
    return {
      key: focusLineKey(String(body.text ?? '')),
      line: {
        well: 'Your “bad choices vs. outside forces” framing gave students a strong lens.',
        try: 'Have pairs sort the causes into those two groups before the simulation starts.',
      },
    }
  }
  // Lesson Debrief's on-request school-focus idea: an idea, or `?focusidea=none`.
  if (path === '/api/audio-sessions/preview-report/school-focus-idea' && method === 'POST') {
    const none = new URLSearchParams(window.location.search).get('focusidea') === 'none'
    previewDebriefIdea = {
      priorityId: 'preview-priority',
      name: String(PREVIEW_FOCUS.name),
      generatedAt: new Date().toISOString(),
      quote: none ? null : { atSec: 426, text: 'Great point. Who else — what did your pair put down?' },
      text: none ? null : 'One option next time: before moving to the next pair, try asking the class "Does anyone agree or disagree with that claim, and why?" so pairs respond to each other\'s thinking.',
      none: none ? 'Most of what was captured was you explaining the steps, so there was no clear moment for this.' : null,
    }
    return { ...(previewReport() as Record<string, unknown>), schoolFocusIdea: previewDebriefIdea }
  }
  // Self Evaluation sharing: `?nosupervisor=1` for a teacher with none assigned.
  if (path === '/api/audio-sessions/preview-report/self-eval/share') {
    const supervisorName = new URLSearchParams(window.location.search).has('nosupervisor') ? null : 'Preview Dept Head'
    if (method === 'POST') {
      previewSelfEvalSharedAt = body.share === true && supervisorName ? new Date().toISOString() : null
      previewSentReport = body.share === true ? previewBuildReport(currentPreviewLens() as PreviewSelfEvalLens, body as never, body.previewed === true) : null
    }
    return {
      supervisorName,
      sharedAt: supervisorName ? previewSelfEvalSharedAt : null,
      feedback: { text: 'The way you came back to the pairs after the simulation was exactly what 3b asks for. Next time, try asking one pair to respond to another before you sum up.', fromName: 'Preview Dept Head', at: daysAgo(1) },
    }
  }
  // The supervisor's Evaluations page (`?supervisor=1`): an inbox, the
  // teachers they supervise, reports, and feedback written back.
  if (path === '/api/self-eval-shares') return previewShareSummaries()
  if (path === '/api/self-eval-shares/teachers') {
    const shares = previewShareSummaries()
    return [
      { teacherId: 'u4', teacherName: 'Maya Chen', subjects: ['Science'], gradeLevels: ['8th'], shares: shares.filter((x) => x.teacherId === 'u4') },
      { teacherId: 'u8', teacherName: 'Jordan Ellis', subjects: ['Social Studies'], gradeLevels: ['9th'], shares: shares.filter((x) => x.teacherId === 'u8') },
      { teacherId: 'u3', teacherName: 'Preview Science Teacher', subjects: ['Science'], gradeLevels: ['7th'], shares: [] },
    ]
  }
  // Observations (`?supervisor=1`): a supervisor's list, the Teacher box, the
  // recording, the questions, a draft written a few seconds after the answers,
  // and sending. `?observed=1` gives the teacher one received observation.
  // Lesson Plan Eval (`?supervisor=1`): a list, a new review written a few
  // seconds after it is made, levels, sending. `?observed=1` gives the teacher
  // one received review too.
  // Walkthroughs (`?supervisor=1`): a list, a letter written a few seconds
  // after the notes, edits, sending. `?observed=1` gives the teacher one.
  if (path.startsWith('/api/walkthroughs')) {
    const route = path.split('?')[0]
    const asTeacher = (w: PreviewWalkthrough) => {
      const { notes: _n, since: _s, ...rest } = w
      return rest
    }
    if (route === '/api/walkthroughs/received') return previewWalkthroughs.filter((w) => w.sentAt).map(asTeacher)
    const got = route.match(/^\/api\/walkthroughs\/received\/([\w-]+)$/)
    if (got) {
      const w = previewWalkthroughs.find((x) => x.id === got[1] && x.sentAt)
      return w ? asTeacher(w) : null
    }
    const fromObs = route.match(/^\/api\/walkthroughs\/from-observation\/([\w-]+)$/)
    if (fromObs) {
      let w = previewWalkthroughs.find((x) => x.observationId === fromObs[1])
      if (method === 'POST') {
        if (!w) {
          w = {
            id: `preview-walk-${previewWalkthroughs.length + 1}`,
            observationId: fromObs[1],
            teacherId: 'u4',
            teacherName: 'Maya Chen',
            greetingName: 'Maya',
            supervisorName: 'Preview Dept Head',
            lessonTitle: 'Why salt water conducts',
            gradeLevel: '8',
            visitedAt: new Date().toISOString(),
            notes: 'Notes taken while observing:\n- Pairs testing solutions\n\nAnswers:\n- Classroom climate: Warm and respectful',
            status: 'generating',
            failureReason: null,
            letter: null,
            sentAt: null,
            createdAt: new Date().toISOString(),
            since: Date.now(),
          }
          previewWalkthroughs.unshift(w)
        } else {
          w.status = 'generating'
          w.since = Date.now()
        }
      }
      if (w && w.status === 'generating' && Date.now() - w.since > 2000) {
        w.status = 'draft'
        w.letter = previewWalkthroughLetter()
      }
      return w ?? PREVIEW_JSON_NULL
    }
    if (route === '/api/walkthroughs' && method === 'GET') return previewWalkthroughs
    if (route === '/api/walkthroughs' && method === 'POST') {
      const name = String(body.teacherName ?? 'Maya Chen')
      const w: PreviewWalkthrough = {
        id: `preview-walk-${previewWalkthroughs.length + 1}`,
        teacherId: (body.teacherId as string | null) ?? null,
        teacherName: name,
        greetingName: name.split(/\s+/)[0],
        supervisorName: 'Preview Dept Head',
        lessonTitle: (body.lessonTitle as string) ?? null,
        gradeLevel: (body.gradeLevel as string) ?? null,
        visitedAt: new Date().toISOString(),
        notes: String(body.notes ?? ''),
        status: 'generating',
        failureReason: null,
        letter: null,
        sentAt: null,
        createdAt: new Date().toISOString(),
        since: Date.now(),
      }
      previewWalkthroughs.unshift(w)
      return w
    }
    const one = route.match(/^\/api\/walkthroughs\/([\w-]+)(?:\/(letter|generate|send|revise|restyle))?$/)
    const w = one ? previewWalkthroughs.find((x) => x.id === one[1]) : undefined
    if (!one || !w) return null
    if (!one[2] && method === 'DELETE') {
      previewWalkthroughs.splice(previewWalkthroughs.indexOf(w), 1)
      return { ok: true }
    }
    if (!one[2] && method === 'PATCH' && typeof body.notes === 'string') w.notes = body.notes
    if (one[2] === 'generate') {
      w.status = 'generating'
      w.since = Date.now()
    }
    if (one[2] === 'letter' && w.letter) w.letter = { ...w.letter, ...(body as object) }
    // "Ask Wivoza" in the preview: a canned, visible change.
    if (one[2] === 'revise' && w.letter) {
      const l = { ...w.letter, ...((body.letter as object) ?? {}) }
      w.letter = { ...l, summary: `${l.summary.split('. ')[0]}.`, closing: `${l.closing} (Changed as asked: ${String(body.request ?? '').slice(0, 60)})` }
    }
    // Tone and format in the preview: narrative joins the parts into
    // paragraphs; a tone is marked on the closing.
    if (one[2] === 'restyle' && w.letter) {
      const l = { ...w.letter, ...((body.letter as object) ?? {}) }
      const format = body.format === 'narrative' || body.format === 'list' || body.format === 'glow' ? body.format : (l.format ?? 'list')
      const tone = typeof body.tone === 'string' ? body.tone : (l.tone ?? null)
      const strengths = format === 'narrative' && l.format !== 'narrative' ? [l.strengths.join(' I also noticed that ')] : l.strengths
      const improvements = format === 'narrative' && l.format !== 'narrative' ? [l.improvements.join(' ')] : l.improvements
      w.letter = { ...l, strengths, improvements, format, tone, closing: typeof body.tone === 'string' || body.shorter ? `${l.closing} (Rewritten: ${[body.tone, body.shorter ? 'shorter' : null].filter(Boolean).join(', ')})` : l.closing }
    }
    if (one[2] === 'send') {
      w.status = 'sent'
      w.sentAt = new Date().toISOString()
    }
    if (w.status === 'generating' && Date.now() - w.since > 2000) {
      w.status = 'draft'
      w.letter = previewWalkthroughLetter()
    }
    // A copy, as the real server sends: the page sees every change.
    return { ...w }
  }
  if (path.startsWith('/api/plan-reviews')) {
    const route = path.split('?')[0]
    if (route === '/api/plan-reviews/received') return previewPlanReviews.filter((r) => r.sentAt).map((r) => ({ ...r, reviewerName: 'Preview Dept Head' }))
    const got = route.match(/^\/api\/plan-reviews\/received\/([\w-]+)$/)
    if (got) {
      const r = previewPlanReviews.find((x) => x.id === got[1] && x.sentAt)
      return r ? { ...r, reviewerName: 'Preview Dept Head' } : null
    }
    if (route === '/api/plan-reviews' && method === 'GET') return previewPlanReviews
    if (route === '/api/plan-reviews' && method === 'POST') {
      const r: PreviewPlanReview = {
        id: `preview-plan-${previewPlanReviews.length + 1}`,
        teacherId: 'u4',
        teacherName: 'Maya Chen',
        lessonTitle: 'Science',
        gradeLevel: '8',
        planLabel: 'Pasted plan',
        status: 'generating',
        sentAt: null,
        createdAt: new Date().toISOString(),
        failureReason: null,
        plan: previewPlanFixture().sections,
        report: null,
        since: Date.now(),
      }
      previewPlanReviews.unshift(r)
      return r
    }
    const one = route.match(/^\/api\/plan-reviews\/([\w-]+)(?:\/(report|generate|send))?$/)
    const r = one ? previewPlanReviews.find((x) => x.id === one[1]) : undefined
    if (!one || !r) return null
    if (!one[2] && method === 'DELETE') {
      previewPlanReviews.splice(previewPlanReviews.indexOf(r), 1)
      return { ok: true }
    }
    if (one[2] === 'generate') {
      r.status = 'generating'
      r.since = Date.now()
    }
    if (one[2] === 'report' && r.report) {
      const levels = (body.levels ?? {}) as Record<string, number | null>
      r.report = {
        ...r.report,
        planning: r.report.planning.map((c) => (c.code in levels ? { ...c, level: levels[c.code] } : c)),
        comments: 'comments' in body ? String(body.comments ?? '') || null : r.report.comments,
      }
    }
    if (one[2] === 'send') {
      r.status = 'sent'
      r.sentAt = new Date().toISOString()
    }
    if (r.status === 'generating' && Date.now() - r.since > 2500) {
      r.status = 'draft'
      r.report = previewPlanReviewReport()
    }
    return r
  }
  if (path.startsWith('/api/school-rubrics')) {
    const route = path.split('?')[0]
    const m = route.match(/^\/api\/school-rubrics\/([\w-]+)(?:\/(activate|deactivate))?$/)
    const list = () => ({ items: previewRubrics.filter((r) => r.status !== 'archived').map(({ spec: _s, ...r }) => r) })
    if (!m) {
      if (method === 'POST') {
        const r = { id: `preview-rubric-${previewRubrics.length + 1}`, name: 'Uploaded rubric', status: 'review', failureReason: null, sourceName: 'rubric.pdf', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), activatedAt: null, spec: PREVIEW_RUBRIC_SPEC }
        previewRubrics.unshift(r)
        return r
      }
      return list()
    }
    const r = previewRubrics.find((x) => x.id === m[1])
    if (!r) return null
    if (method === 'DELETE') {
      r.status = 'archived'
      return null
    }
    if (m[2] === 'activate') {
      for (const x of previewRubrics) if (x.status === 'active') x.status = 'review'
      r.status = 'active'
      r.activatedAt = new Date().toISOString()
    }
    if (m[2] === 'deactivate' && r.status === 'active') r.status = 'review'
    if (method === 'PUT') {
      if (typeof body.name === 'string') r.name = body.name
      if (body.spec) r.spec = body.spec as typeof PREVIEW_RUBRIC_SPEC
    }
    return r
  }
  if (path.startsWith('/api/observations')) {
    const route = path.split('?')[0]
    const q = new URLSearchParams(path.split('?')[1] ?? '').get('q')?.toLowerCase() ?? ''
    if (route === '/api/observations/teachers') {
      const all = [
        { id: 'u4', name: 'Maya Chen', email: 'maya.chen@preview.example', subject: 'Science', gradeLevel: '8th', mine: true },
        { id: 'u8', name: 'Jordan Ellis', email: 'jordan.ellis@preview.example', subject: 'Social Studies', gradeLevel: '9th', mine: true },
        { id: 'u9', name: 'Michael Tork', email: 'michael.tork@preview.example', subject: 'Math', gradeLevel: '6th', mine: false },
      ]
      return all.filter((t) => !q || t.name.toLowerCase().includes(q) || t.email.includes(q))
    }
    if (/^\/api\/observations\/received\/[\w-]+\/lesson$/.test(route)) return { ...previewReport(), status: 'locked' }
    if (route === '/api/observations/received') return previewObservations.filter((o) => o.sentAt).map((o) => ({ ...previewObservationOut(o), observerName: 'Preview Dept Head' }))
    const received = route.match(/^\/api\/observations\/received\/([\w-]+)$/)
    if (received) {
      const o = previewObservations.find((x) => x.id === received[1] && x.sentAt)
      return o ? { ...previewObservationOut(o), observerName: 'Preview Dept Head' } : null
    }
    if (route === '/api/observations' && method === 'GET')
      return previewObservations.map((o) => {
        const out = previewObservationOut(o)
        // As the server's observationStep, for the list's label.
        const ss = out.sessionStatus
        const step = ss === 'tagging' && !['draft', 'sent', 'failed', 'pending', 'generating'].includes(o.status) ? 'pick_voice'
          : o.status !== 'recording' ? null
          : ss === 'transcribing' || ss === 'analyzing' ? 'processing'
          : ss === 'analyzed' || ss === 'failed' ? 'add_answers'
          : 'not_recorded'
        return { ...out, durationSec: o.durationSec ?? (o.id === 'preview-obs-watch' ? 1383 : null), step }
      })
    if (route === '/api/observations' && method === 'POST') {
      const teacher = body.teacherId ? { u4: 'Maya Chen', u8: 'Jordan Ellis', u9: 'Michael Tork' }[String(body.teacherId) as 'u4'] : null
      const o: PreviewObservation = {
        id: `preview-obs-${previewObservations.length + 1}`,
        teacherId: teacher ? String(body.teacherId) : null,
        teacherName: teacher ?? String(body.teacherName ?? ''),
        lessonTitle: (body.lessonTitle as string) ?? null,
        subject: (body.subject as string) ?? null,
        gradeLevel: (body.gradeLevel as string) ?? null,
        observedAt: new Date().toISOString(),
        durationSec: null,
        status: 'recording',
        sentAt: null,
        failureReason: null,
        answers: null,
        notes: null,
        closingNote: null,
        answeredAt: null,
        hasRecording: false,
        plan: null,
        report: null,
        generatingSince: 0,
      }
      previewObservations.unshift(o)
      return previewObservationOut(o)
    }
    // One note at a time, from either device.
    const noteRoute = route.match(/^\/api\/observations\/([\w-]+)\/notes(?:\/([\w-]+))?$/)
    if (noteRoute) {
      const target = previewObservations.find((x) => x.id === noteRoute[1])
      if (!target) return null
      const list = target.notes ?? []
      if (method === 'POST') {
        const atSec = Math.max(0, Math.round((Date.now() - new Date(target.observedAt).getTime()) / 1000))
        target.notes = [...list, { id: Math.random().toString(36).slice(2, 10), atSec, text: String(body.text ?? ''), code: (body.code as string) ?? null }].sort((a, b) => a.atSec - b.atSec)
      } else if (method === 'DELETE') target.notes = list.filter((x) => x.id !== noteRoute[2])
      return { notes: target.notes ?? [] }
    }
    const one = route.match(/^\/api\/observations\/([\w-]+)(?:\/(audio|plan|answers|generate|report|send|overall|finish|link))?$/)
    const o = one ? previewObservations.find((x) => x.id === one[1]) : undefined
    if (!one || !o) return null
    const action = one[2]
    if (!action && method === 'DELETE') {
      previewObservations.splice(previewObservations.indexOf(o), 1)
      return { ok: true }
    }
    if (!action && method === 'PATCH') {
      if (body.teacherId) {
        o.teacherId = String(body.teacherId)
        o.teacherName = { u4: 'Maya Chen', u8: 'Jordan Ellis', u9: 'Michael Tork' }[o.teacherId as 'u4'] ?? o.teacherName
      } else if ('teacherId' in body) {
        o.teacherId = null
        if (typeof body.teacherName === 'string' && body.teacherName.trim()) o.teacherName = body.teacherName.trim()
      }
      if ('lessonTitle' in body) o.lessonTitle = (body.lessonTitle as string | null) ?? null
      if ('gradeLevel' in body) o.gradeLevel = (body.gradeLevel as string | null) ?? null
      if (typeof body.observedAt === 'string') o.observedAt = body.observedAt
      if (body.recording === true) {
        o.observedAt = new Date().toISOString()
        o.recordingLive = true
      }
    }
    if (action === 'audio') {
      o.recordingLive = false
      o.status = 'transcribed'
      o.hasRecording = true
      o.durationSec = 1260
    }
    if (action === 'plan') o.plan = method === 'DELETE' ? null : { label: 'Pasted plan', sections: 3 }
    if (action === 'answers') {
      o.answers = body.answers as Record<string, string>
      o.notes = body.notes as PreviewObservation['notes']
      o.closingNote = (body.closingNote as string) || null
      o.answeredAt = new Date().toISOString()
      if (body.recording === false) o.status = 'no_recording'
      o.status = 'generating'
      o.generatingSince = Date.now()
    }
    if (action === 'generate') {
      o.status = 'generating'
      o.generatingSince = Date.now()
    }
    if (action === 'report' && o.report) {
      const levels = (body.levels ?? {}) as Record<string, number | null>
      const reasons = (body.reasons ?? {}) as Record<string, string>
      o.report = {
        ...o.report,
        components: o.report.components.map((c) => ({
          ...c,
          ...(c.code in levels ? { level: levels[c.code] } : {}),
          ...(reasons[c.code]?.trim() ? { reason: reasons[c.code].trim() } : {}),
        })),
        comments: 'comments' in body ? String(body.comments ?? '') || null : o.report.comments,
        overall: 'overall' in body ? String(body.overall ?? '') || null : o.report.overall,
        // As the server: a level set, a note reworded, or Agree confirms it.
        confirmed: [...new Set([...(o.report.confirmed ?? []), ...Object.keys(levels), ...Object.keys(reasons), ...((body.confirm ?? []) as string[])])],
      }
    }
    if (action === 'overall' && o.report) {
      o.report = { ...o.report, overall: `${o.report.overall ?? ''} (Written again from your levels.)`.trim() }
    }
    if (action === 'send') {
      // As the server: refused while a rated level is unconfirmed.
      if (o.report && unconfirmedCodes(o.report as unknown as ObservationReport).length) return previewObservationOut(o)
      o.status = 'sent'
      o.sentAt = new Date().toISOString()
    }
    if (action === 'finish') {
      if (o.report && unconfirmedCodes(o.report as unknown as ObservationReport).length) return previewObservationOut(o)
      o.status = 'finished' as typeof o.status
    }
    if (action === 'link') {
      o.status = 'sent'
      o.teacherId = String(body.teacherId)
      o.sentAt = new Date().toISOString()
      return { ...previewObservationOut(o), linked: 1 }
    }
    if (o.status === 'generating' && Date.now() - o.generatingSince > 2500) {
      o.status = 'draft'
      o.report = previewObservationReport(o)
    }
    return previewObservationOut(o)
  }
  if (path === '/api/self-eval-shares/workspace') {
    const shares = previewShareSummaries()
    const lens = previewScoredLens()
    const planning = previewPlanningFixture()
    const notes = (previewReport() as { contentNotes?: { notes?: { id: string; label: string; text: string; excerpt: string; timestampSec: number }[] } }).contentNotes?.notes ?? []
    return {
      teachers: [
        { teacherId: 'u4', teacherName: 'Maya Chen', subjects: ['Science'], gradeLevels: ['8th'] },
        { teacherId: 'u8', teacherName: 'Jordan Ellis', subjects: ['Social Studies'], gradeLevels: ['9th'] },
        { teacherId: 'u3', teacherName: 'Preview Science Teacher', subjects: ['Science'], gradeLevels: ['7th'] },
      ],
      // Older lessons a level lower on some components, as in /report.
      shares: shares.map((x, i) => {
        const older = i >= shares.length / 2
        const fb = previewShareFeedback[x.sessionId] ?? (x.status === 'replied' ? { text: 'Thank you for sharing this one. The pairs routine is working; keep the share-out short.', at: x.sharedAt } : null)
        return {
          ...x,
          hasPlanning: x.sessionId === 'preview-shared-1',
          feedback: fb?.text ?? null,
          feedbackAt: fb?.at ?? null,
          components: [
            ...(x.sessionId === 'preview-shared-1'
              ? planning.components.map((c) => ({ code: c.code, name: c.name, domain: c.domain, level: c.level, evidence: c.excerpts[0] ? { text: c.excerpts[0].text, timestampSec: null, source: 'plan', ref: c.excerpts[0].ref } : null }))
              : []),
            ...lens.components.map((c, j) => {
              const shift = older && j % 3 !== 2 ? -1 : j % 3 === 2 && !older ? -1 : 0
              const level = (j + i) % 4 === 3 || c.level == null ? null : Math.max(1, Math.min(4, c.level + shift))
              return { code: c.code, name: c.name, domain: c.domain, level, evidence: c.evidence[0] ? { ...c.evidence[0], source: 'recording', ref: null } : null }
            }),
          ],
          notes: i < 3 ? notes.map((n) => ({ ...n, code: null })) : [],
        }
      }),
    }
  }
  if (path.startsWith('/api/self-eval-shares/report')) {
    const q = new URLSearchParams(path.split('?')[1] ?? '')
    const teacherId = q.get('teacherId')
    const from = q.get('from') ? new Date(q.get('from')!).getTime() : -Infinity
    const to = q.get('to') ? new Date(q.get('to')!).getTime() : Infinity
    const shares = previewShareSummaries().filter((x) => (!teacherId || x.teacherId === teacherId) && new Date(x.sessionDate).getTime() >= from && new Date(x.sessionDate).getTime() <= to)
    const lens = previewScoredLens()
    // Oldest lessons a level lower on some components, so the growth view
    // has something to show; every fourth cell has no level.
    const lessons = shares.map((x, i) => ({
      sessionId: x.sessionId,
      lessonTitle: x.lessonTitle,
      sessionDate: x.sessionDate,
      teacherName: x.teacherName,
      levels: Object.fromEntries(
        lens.components.map((c, j) => {
          if ((j + i) % 4 === 3 || c.level == null) return [c.code, null]
          const older = i >= shares.length / 2
          const shift = older && j % 3 !== 2 ? -1 : j % 3 === 2 && !older ? -1 : 0
          return [c.code, Math.max(1, Math.min(4, c.level + shift))]
        }),
      ),
    }))
    const components = lens.components.map((c) => {
      const levels: Record<string, number> = { '1': 0, '2': 0, '3': 0, '4': 0 }
      let notEnough = 0
      for (const l of lessons) {
        const v = l.levels[c.code]
        if (v == null) notEnough += 1
        else levels[String(v)] += 1
      }
      return { code: c.code, name: c.name, domain: c.domain, levels, notEnough, notes: c.code === '3b' ? 1 : 0 }
    })
    return {
      teacherId,
      activity: { shared: shares.length, awaiting: shares.filter((x) => x.status === 'awaiting').length, replied: shares.filter((x) => x.status === 'replied').length },
      components: shares.length ? components : [],
      lessons: [...lessons].reverse(),
    }
  }
  const sharedReviewed = path.match(/^\/api\/self-eval-shares\/([A-Za-z0-9-]+)\/reviewed$/)
  if (sharedReviewed && method === 'PUT') {
    previewReviewedShares[sharedReviewed[1]] = body.reviewed === true
    return { reviewed: body.reviewed === true }
  }
  const sharedFeedback = path.match(/^\/api\/self-eval-shares\/([A-Za-z0-9-]+)\/feedback$/)
  if (sharedFeedback && method === 'PUT') {
    const text = String(body.feedback ?? '').trim()
    previewShareFeedback[sharedFeedback[1]] = text ? { text, at: new Date().toISOString() } : null
    return { feedback: text || null, feedbackAt: text ? previewShareFeedback[sharedFeedback[1]]!.at : null }
  }
  const sharedOne = path.match(/^\/api\/self-eval-shares\/([A-Za-z0-9-]+)$/)
  if (sharedOne) {
    previewSeenShares.add(sharedOne[1])
    const lens = previewScoredLens()
    lens.components[5].teacherNote = 'Most of my reasoning questions were in pairs, away from the microphone.'
    const summary = previewShareSummaries().find((x) => x.sessionId === sharedOne[1]) ?? previewShareSummaries()[0]
    const fb = previewShareFeedback[summary.sessionId]
    const full = { ...lens, about: PREVIEW_ABOUT, plan: previewPlanFixture(), planning: previewPlanningFixture() }
    const report = previewSentReport ?? previewBuildReport(full, { feedbackRequest: summary.sessionId === 'preview-shared-1' ? 'I tried pairs reporting back this time. Did the share out move their thinking, or just repeat it?' : undefined } as never, true)
    return { ...summary, report, feedback: fb?.text ?? null, feedbackAt: fb?.at ?? null }
  }
  // The supervisor report preview, About This Lesson and an attached plan.
  if (path === '/api/audio-sessions/preview-report/self-eval/preview' && method === 'POST') {
    const lens = currentPreviewLens() as PreviewSelfEvalLens | null
    if (lens && lens.about === undefined) lens.about = PREVIEW_ABOUT
    return { supervisorName: 'Preview Dept Head', report: previewBuildReport(lens!, body as never, true), aboutError: lens?.about ? null : 'Could not write About This Lesson. Please try again.' }
  }
  if (path === '/api/audio-sessions/preview-report/self-eval/about' && method === 'PUT') {
    const lens = currentPreviewLens() as PreviewSelfEvalLens | null
    const text = String(body.text ?? '').trim()
    if (lens) lens.about = text ? { ...PREVIEW_ABOUT, text, editedByTeacher: true } : undefined
    return { ok: true }
  }
  if (path === '/api/audio-sessions/preview-report/self-eval/plan') {
    const lens = currentPreviewLens() as PreviewSelfEvalLens | null
    if (lens && method === 'POST') {
      lens.plan = previewPlanFixture()
      lens.planning = previewPlanningFixture()
    }
    if (lens && method === 'DELETE') {
      lens.plan = null
      lens.planning = null
    }
    return { ...(previewReport() as Record<string, unknown>), rubricLens: lens, schoolFocusIdea: previewDebriefIdea }
  }
  // Rubric Lens with Danielson levels: built on request (`?rubric=old` starts
  // from a lens made before levels), and a note can be saved per component.
  if (path === '/api/audio-sessions/preview-report/rubric-lens' && method === 'POST') {
    previewRubricLens = previewScoredLens()
    return { ...(previewReport() as Record<string, unknown>), rubricLens: previewRubricLens, schoolFocusIdea: previewDebriefIdea }
  }
  if (path === '/api/audio-sessions/preview-report/rubric-lens/note' && method === 'PUT') {
    const lens = currentPreviewLens()
    const target = lens?.components.find((c) => c.code === String(body.code)) ?? (lens as PreviewSelfEvalLens | null)?.planning?.components.find((c) => c.code === String(body.code))
    if (lens && target) {
      const note = String(body.note ?? '').trim()
      target.teacherNote = note || null
    }
    return { ...(previewReport() as Record<string, unknown>), rubricLens: lens, schoolFocusIdea: previewDebriefIdea }
  }
  const reportMatch = path.match(/^\/api\/audio-sessions\/(preview-report)$/)
  if (reportMatch) return withNoStudents(withClimate({ ...(previewReport() as Record<string, unknown>), rubricLens: currentPreviewLens(), schoolFocusIdea: previewDebriefIdea }))
  // Any OTHER session id fetched on its own. Without this the request fell
  // through to the list handler below and answered with an ARRAY, so opening
  // any row but the first handed the report page a session with no segments
  // and the whole page went blank on `segments is not iterable`.
  const anySession = path.match(/^\/api\/audio-sessions\/([A-Za-z0-9-]+)$/)
  if (anySession && method === 'GET') {
    return { ...(audioSession(anySession[1], 20, 7, true) as Record<string, unknown>), segments: [] }
  }
  // Creating a session has to answer with ONE session in 'setup', not the
  // list. Returning the list here meant pressing Record handed the page an
  // array, which fell through to an "Untitled lesson / Invalid Date" report
  // and made the recording panel itself unreachable in preview — so the live
  // mic meter, the quiet warning and the thin-capture notice could not be
  // looked at before they shipped.
  if (path === '/api/audio-sessions' && method === 'POST') {
    return {
      ...(audioSession('preview-new', 0, 0, false) as Record<string, unknown>),
      status: 'setup',
      durationSec: null,
      teacherTalkPct: null,
      studentTalkPct: null,
      sessionDate: new Date().toISOString(),
      classSubject: 'World history',
      period: '3',
    }
  }
  if (path.startsWith('/api/audio-sessions')) {
    if (!tools.has('debrief')) return []
    // Five analyzed lessons so the sparkline draws, with the newest either
    // reflected on or not depending on whether the reflect rule is wanted.
    const reflected = !tools.has('unreflected')
    return [
      // Newest, and the only one with a full report behind it — opening this
      // row is how the report page itself gets looked at.
      previewReport(),
      audioSession('preview-a1', 18, 40, true),
      audioSession('preview-a2', 21, 31, true),
      audioSession('preview-a3', 19, 24, true),
      audioSession('preview-a4', 26, 11, true),
      audioSession('preview-a5', 29, 4, reflected),
    ]
  }
  if (path.startsWith('/api/attempts') && lastRealAttempt) return [lastRealAttempt]
  if (path.startsWith('/api/attempts')) {
    return tools.has('practice')
      ? [{
          id: 'preview-attempt',
          scenario: { id: 'preview-scenario', text: 'A student refuses to put their phone away and the class is watching.', category: 'disruption' },
          rating: 4,
          createdAt: daysAgo(6),
        }]
      : []
  }
  if (path.startsWith('/api/debriefs')) {
    const rows: Json[] = []
    // A busy Talk It Through week on purpose: four rows close together is the
    // case that used to fill every slot in the list.
    if (tools.has('talk')) {
      rows.push(debrief('preview-talk-1', 'talk_to_me', 'A student told me to remove the grades from my grading book and I said no.', 1))
      rows.push(debrief('preview-talk-2', 'talk_to_me', 'I have a parent who keeps complaining no matter how much support I offer.', 2))
      rows.push(debrief('preview-talk-3', 'talk_to_me', 'A student cursed at a classmate and I had to take him out of class.', 3))
      rows.push(debrief('preview-talk-4', 'talk_to_me', 'A co-teacher keeps telling me what to do and I don\u2019t want to hurt his feelings.', 12))
    }
    if (tools.has('ask')) rows.push(debrief('preview-ask', 'ask_tab', 'What do I do about a student who will not start the work?', 9))
    return rows
  }
  if (path.startsWith('/api/conversation-plans')) {
    return tools.has('communication')
      ? [{
          id: 'preview-conv-plan',
          recipientType: 'parent',
          situationText: 'A parent has asked for a meeting about their child\u2019s grade in my class.',
          title: null,
          planContent: null,
          saved: false,
          conversation: [],
          createdAt: daysAgo(5),
        }]
      : []
  }
  if (path.startsWith('/api/assignment-coach')) {
    // The whole point of the Planning Coach fix: assignment rows alone mean
    // the tool has been opened.
    // No title, so Recent work falls through to the objective — the fallback
    // chain is the point of showing this one here.
    return tools.has('assignment')
      ? [{
          id: 'preview-assignment',
          mode: 'review',
          title: null,
          objective: 'A lab write-up on diffusion that students can\u2019t finish with a chatbot.',
          originalText: null,
          status: 'completed',
          conversation: [],
          saved: false,
          // Planning Coach is the quietest tool in this fixture, so it is what
          // the all-tools-used card names. `freshplan` makes it the newest
          // instead, which is how that card is shown to rotate.
          createdAt: tools.has('freshplan') ? daysAgo(0) : daysAgo(7),
        }]
      : []
  }
  return null
}

type PreviewRubricComponent = {
  code: string
  name: string
  domain: string
  audibility: 'strong' | 'partial'
  level?: 1 | 2 | 3 | 4 | null
  summary: string
  nextStep: string | null
  evidence: { kind: string; timestampSec: number; text: string }[]
  teacherNote?: string | null
}
type PreviewRubricLens = {
  framework: string
  frameworkName: string
  generatedAt: string
  scored?: boolean
  components: PreviewRubricComponent[]
  notObservable: { code: string; name: string; domain: string; reason: string }[]
}
let previewRubricLens: PreviewRubricLens | null = null
let previewSelfEvalSharedAt: string | null = null
let previewSentReport: unknown = null

type PreviewSelfEvalLens = PreviewRubricLens & {
  about?: { heading: string | null; text: string; generatedAt: string; usedPlan: boolean; editedByTeacher?: boolean }
  plan?: { source: string; label: string; sections: { ref: string; text: string }[]; attachedAt: string } | null
  planning?: { generatedAt: string; components: { code: string; name: string; domain: string; level: 1 | 2 | 3 | 4 | null; explanation: string; excerpts: { ref: string; text: string }[]; teacherNote?: string | null }[] } | null
}

const PREVIEW_ABOUT = {
  heading: 'Grade 9 World History',
  text: 'The lesson was about why three ancient Indian empires (the Indus Valley civilization, the Mauryan Empire and the Gupta Empire) declined. After a review of the Gupta golden age, students were asked to sort causes of decline into choices leaders made and forces outside the empire’s control, then worked through a simulation in pairs to work out which empire it described. A student explained one placement: “we put taxes under outside forces because the army needed money.”',
  generatedAt: new Date().toISOString(),
  usedPlan: false,
}

function previewPlanFixture() {
  return {
    source: 'upload',
    label: 'Decline of Indian Empires - lesson plan.docx',
    attachedAt: new Date().toISOString(),
    sections: [
      { ref: 'Objective', text: 'Students will be able to explain the internal and external causes of the decline of the Indus Valley, Mauryan and Gupta empires, using evidence from the readings.' },
      { ref: 'Materials', text: 'Empire simulation cards, Harappan reading, cause-sorting organizer.' },
      { ref: 'Sequence', text: 'Do Now (5 min). Review of the Gupta golden age (10 min). Simulation in pairs (20 min). Share out (10 min).' },
      { ref: 'Exit ticket', text: 'Circle one of the reasons for the decline of the empire and explain it in two sentences.' },
    ],
  }
}

type PreviewObservation = {
  id: string
  teacherId: string | null
  teacherName: string
  lessonTitle: string | null
  subject: string | null
  gradeLevel: string | null
  observedAt: string
  durationSec: number | null
  status: string
  sentAt: string | null
  failureReason: string | null
  answers: Record<string, string> | null
  notes: { id?: string; atSec: number; text: string; code: string | null }[] | null
  closingNote: string | null
  answeredAt: string | null
  hasRecording: boolean
  plan: { label: string; sections: number } | null
  report: (ReturnType<typeof previewObservationReport> & { confirmed?: string[] }) | null
  generatingSince: number
  recordingLive?: boolean
  rubric?: typeof PREVIEW_RUBRIC_OBS | null
}

function previewObservationOut(o: PreviewObservation) {
  const { generatingSince: _g, ...rest } = o
  // The two seeded observations carry the sample lesson, so their Summary,
  // Insights and Content Specialist tabs can be looked at; a new one has none.
  const seeded = o.id === 'preview-obs-sent' || o.id === 'preview-obs-draft'
  // A new one's lesson starts in "setup", as in production.
  return { ...rest, sessionId: seeded ? 'preview-report' : null, sessionStatus: seeded ? 'analyzed' : o.recordingLive ? 'recording' : o.hasRecording ? 'analyzed' : 'setup', hasLesson: seeded, recordingNow: !!o.recordingLive }
}

function previewObservationReport(o: Pick<PreviewObservation, 'answers' | 'notes' | 'hasRecording'>) {
  const env = 'Domain 2: Learning Environments'
  const exp = 'Domain 3: Learning Experiences'
  // The five questions: a component's answer is its question's, if it has one.
  const answer = (code: string, ..._legacy: unknown[]) => {
    const q = OBSERVATION_QUESTIONS.find((x) => x.codes.includes(code))
    const opt = q?.options.find((x) => x.key === o.answers?.[q.id])
    return q && opt ? { question: q.text, answer: opt.label } : null
  }
  const notesFor = (code: string) => (o.notes ?? []).filter((n) => n.code === code)
  const rec = (t: number, kind: string, text: string) => (o.hasRecording ? [{ timestampSec: t, kind, text }] : [])
  const c = (code: string, name: string, domain: string, level: number | null, reason: string, extra: Record<string, unknown> = {}) => ({
    code, name, domain, suggestedLevel: level, level, reason, observed: null, notes: notesFor(code), recording: [], disagreement: null, nextStep: null, ...extra,
  })
  return {
    version: 1 as const,
    generatedAt: new Date().toISOString(),
    frameworkName: 'Danielson Framework for Teaching (2022)',
    about: 'An 8th grade science lesson on why salt water conducts electricity: a short demonstration, pairs testing four solutions, and a whole-class discussion of the pattern.',
    planVsLesson: null as string | null,
    planning: null,
    comments: null as string | null,
    overall:
      'This was a well-run, engaging science lesson. The teacher set up routines that let pairs test solutions with little lost time, and asked questions that pushed students to explain the pattern they found. The clearest next step is to build in a quick check of every pair before the whole-class discussion, so no group falls behind unnoticed. Final scoring: 3.3 on average over 10 rated components, which is Effective overall. By domain: Domain 2: Learning Environments 3.4; Domain 3: Learning Experiences 3.2.' as string | null,
    recordingMissing: !o.hasRecording,
    combined: true,
    components: [
      c('2a', 'Cultivating Respectful and Affirming Environments', env, 3, 'You saw warm, respectful talk in pairs, and the recording heard encouraging language when a student was unsure.', { observed: answer('2a', 'How did students treat each other and the teacher?', { warm: 'Warm and respectful', mostly: 'Mostly respectful', unkind: 'Some unkind or dismissive moments' }), recording: rec(212, 'Encouraging language', 'I love that you tried that, let’s look at it together.') }),
      c('2b', 'Fostering a Culture for Learning', env, 3, 'You saw most students sticking with the hard part of the lab.', { observed: answer('2b', 'Did students show effort and care about getting it right?', { most: 'Most students', some: 'Some students', few: 'Few students' }) }),
      c('2c', 'Maintaining Purposeful Environments', env, 2, 'You noted some lost time handing out materials; the recording heard clear directions for each step.', { observed: answer('2c', 'How did routines, transitions and materials run?', { smooth: 'Smoothly, students ran them', mostly: 'Mostly smooth, some lost time', lost: 'Frequent lost time' }), recording: rec(140, 'How an activity was set up', 'With your partner, you have four minutes to test all four cups.'), nextStep: 'Put lab materials on each table before class so pairs can start the moment directions end.' }),
      c('2d', 'Supporting Positive Student Behavior', env, 3, 'You saw students respond quickly to nonverbal cues; only one brief redirection was heard.', { observed: answer('2d', 'How did students respond to expectations?', { self: 'Students managed themselves', cues: 'Responded quickly to cues', repeated: 'Needed repeated redirection' }) }),
      c('2e', 'Organizing Spaces for Learning', env, 3, 'From your answer and note: the room was arranged for pair lab work and the walls showed this unit.', { observed: answer('2e', 'Did the room support the lesson?', { yes: 'Yes, clearly', partly: 'Partly', no: 'Not really' }) }),
      c('3a', 'Communicating About Purpose and Content', exp, 3, 'The goal was stated at the start, and students could explain what they were learning when you asked.', { observed: answer('3a', 'Could students explain what they were learning and why?', { clearly: 'Clearly', partly: 'Partly', no: 'Not really', not_asked: 'I didn’t ask' }), recording: rec(35, 'Stated learning goal', 'Our goal for today is to explain why some solutions conduct electricity.'), contentNotes: [{ label: 'Accurate and clear', text: 'The explanation of ions carrying charge was accurate and pitched well for grade 8.' }] }),
      c('3b', 'Using Questioning and Discussion Techniques', exp, 3, 'From the recording, most questions asked students to explain; you saw most pairs discussing the content.', { observed: answer('3b', 'Were students discussing the content with each other?', { most: 'Most groups', some: 'Some groups', few: 'Few groups', none: 'No pair or group work' }), recording: rec(426, 'Question asking students to explain or reason', 'Why do you think the salt water lit the bulb and the sugar water didn’t?'), disagreement: o.hasRecording ? 'The recording heard little pair talk, but you saw most pairs discussing; pair talk rarely reaches the microphone.' : null }),
      c('3c', 'Engaging Students in Learning', exp, 3, 'You saw most students actively working during the lab.', { observed: answer('3c', 'About how many students were actively thinking and working?', { all: 'All or almost all', most: 'Most', half: 'About half', few: 'Few' }) }),
      c('3d', 'Using Assessment for Learning', exp, 2, 'The recording heard one whole-class check; you saw some students getting it from their data tables.', { observed: answer('3d', 'How many students were getting it?', { most: 'Most', some: 'Some', few: 'Few', not_seen: 'I didn’t see student work' }), recording: rec(905, 'Check for understanding (whole class)', 'Thumbs up if that makes sense.'), nextStep: 'Swap the thumbs-up for a one-sentence written prediction you can scan as you walk the room.' }),
      c('3e', 'Responding Flexibly to Student Needs', exp, null, 'There was too little from the recording, your answers or your notes to judge this component.', { observed: answer('3e', 'Did students get help or a next step?', { yes: 'Yes, adjusted for students or groups', sometimes: 'Sometimes', no: 'No', no_need: 'There was no need' }) }),
    ],
  }
}

const PREVIEW_RUBRIC_SPEC = {
  levels: [
    { value: 1, name: 'Unsatisfactory' },
    { value: 2, name: 'Needs Improvement' },
    { value: 3, name: 'Proficient' },
    { value: 4, name: 'Exemplary' },
  ],
  components: [
    { code: 'II-A-1', name: 'Quality of Effort and Work', domain: 'Standard II: Teaching All Students', description: 'Sets high expectations for the quality of student work and the effort required.', levels: ['Accepts poor work.', 'Expectations unclear.', 'Consistently defines high expectations.', 'Students hold themselves to high standards.'], observable: true, listensFor: 'expectations the teacher states aloud' },
    { code: 'II-A-2', name: 'Student Engagement', domain: 'Standard II: Teaching All Students', description: 'Uses instructional practices that engage all students.', levels: ['', '', 'Most students are engaged.', 'All students are engaged and take initiative.'], observable: true, listensFor: 'student talk and participation' },
    { code: 'II-A-3', name: 'Meeting Diverse Needs', domain: 'Standard II: Teaching All Students', description: 'Differentiates for students’ needs.', levels: ['', '', '', ''], observable: true, listensFor: 'adjustments after students respond' },
    { code: 'II-B-1', name: 'Safe Learning Environment', domain: 'Standard II: Teaching All Students', description: 'Creates a safe, respectful environment.', levels: ['', '', '', ''], observable: true, listensFor: 'tone and redirections' },
    { code: 'III-A-1', name: 'Parent/Family Engagement', domain: 'Standard III: Family and Community Engagement', description: 'Welcomes and encourages families.', levels: ['', '', '', ''], observable: false, listensFor: '' },
    { code: 'IV-A-1', name: 'Reflection', domain: 'Standard IV: Professional Culture', description: 'Reflects on the effectiveness of lessons.', levels: ['', '', '', ''], observable: false, listensFor: '' },
  ],
  questions: [
    { id: 'climate', codes: ['II-B-1'], title: 'Classroom climate', text: 'Was the room safe and respectful for every student?', options: [{ key: 'o1', label: 'Yes' }, { key: 'o2', label: 'Mostly' }, { key: 'o3', label: 'No' }, { key: 'not_observed', label: 'Not observed', noEvidence: true }] },
    { id: 'engaged', codes: ['II-A-2'], title: 'Engagement', text: 'About how many students were engaged in the task?', options: [{ key: 'o1', label: 'All' }, { key: 'o2', label: 'Most' }, { key: 'o3', label: 'Some' }, { key: 'not_observed', label: 'Not observed', noEvidence: true }] },
  ],
}
const PREVIEW_RUBRIC_OBS = { id: 'preview-rubric-active', name: 'Massachusetts Model Rubric for Teachers', ...PREVIEW_RUBRIC_SPEC }

const previewObservations: PreviewObservation[] = (() => {
  const notes = [
    { atSec: 95, text: 'Objective posted on the board; anchor chart from this unit on the side wall.', code: '2e' },
    { atSec: 610, text: '4 of 6 pairs talking about the bulb results; 2 pairs off task near the window.', code: '3b' },
  ]
  const base = (id: string, status: string, sentAt: string | null): PreviewObservation => ({
    id,
    teacherId: 'u4',
    teacherName: 'Maya Chen',
    lessonTitle: 'Why salt water conducts',
    subject: 'Science',
    gradeLevel: '8th',
    observedAt: daysAgo(3),
    durationSec: 1320,
    status,
    sentAt,
    failureReason: null,
    answers: { management: 'some', climate: 'warm', understanding: 'some', physical: 'yes', engagement: 'most' },
    notes,
    closingNote: null,
    answeredAt: daysAgo(3),
    hasRecording: true,
    plan: null,
    report: null,
    generatingSince: 0,
  })
  const sent = base('preview-obs-sent', 'sent', daysAgo(2))
  sent.report = { ...previewObservationReport(sent), comments: 'The pairs lab was well set up and most pairs were really reasoning. Next time, try a written prediction as your check so you can see every student.' }
  const draft = { ...base('preview-obs-draft', 'draft', null), lessonTitle: 'Comparing primary sources', teacherId: 'u8', teacherName: 'Jordan Ellis', subject: 'Social Studies', gradeLevel: '9th', observedAt: daysAgo(1) }
  draft.report = previewObservationReport(draft)
  // On a school's own rubric (2026-12-06): its questions, items and levels.
  const onRubric: PreviewObservation = {
    ...base('preview-obs-rubric', 'draft', null),
    lessonTitle: 'Linear equations in context',
    teacherId: 'u9',
    teacherName: 'Michael Tork',
    subject: 'Math',
    gradeLevel: '6th',
    observedAt: daysAgo(0),
    answers: { climate: 'o1', engaged: 'o2' },
    notes: [{ atSec: 300, text: 'Clear agenda posted; every pair had a whiteboard.', code: 'II-A-1' }],
    rubric: PREVIEW_RUBRIC_OBS,
  }
  const std2 = 'Standard II: Teaching All Students'
  const rc = (code: string, name: string, level: number | null, reason: string) => ({ code, name, domain: std2, suggestedLevel: level, level, reason, observed: null, notes: [], recording: [], disagreement: null, nextStep: null })
  onRubric.report = {
    ...previewObservationReport(onRubric),
    frameworkName: PREVIEW_RUBRIC_OBS.name,
    scale: PREVIEW_RUBRIC_OBS.levels,
    overall: null,
    components: [
      rc('II-A-1', 'Quality of Effort and Work', 3, 'I saw every pair working on the whiteboards from the start, and you held them to showing each step. One thing to try: ask one pair to explain a mistake they fixed.'),
      rc('II-A-2', 'Student Engagement', 4, 'Most students were talking about the problems with their partners, and several explained their thinking to the class. One thing to try: give the quieter pairs the first turn to share.'),
      rc('II-A-3', 'Meeting Diverse Needs', 3, 'You offered a simpler starting problem to two pairs who were stuck. One thing to try: have an extension card ready for pairs who finish early.'),
      rc('II-B-1', 'Safe Learning Environment', 3, 'The room felt calm and respectful; students corrected each other kindly. One thing to try: name a norm for disagreeing before group work.'),
    ],
    professional: [
      { code: 'IV-A-1', name: 'Reflection', domain: 'Standard IV: Professional Culture', level: null, reason: '' },
      { code: 'III-A-1', name: 'Parent/Family Engagement', domain: 'Standard III: Family and Community Engagement', level: null, reason: '' },
    ],
  } as PreviewObservation['report']
  // Recorded on a watch (2026-12-07): uploaded and read, nobody named and
  // no questions answered yet, so its status is still "recording".
  const fromWatch: PreviewObservation = {
    ...base('preview-obs-watch', 'recording', null),
    teacherId: null,
    teacherName: '',
    lessonTitle: null,
    subject: null,
    gradeLevel: null,
    observedAt: daysAgo(0),
    durationSec: null,
    answers: null,
    notes: [],
    answeredAt: null,
  }
  return [fromWatch, onRubric, draft, sent]
})()

const previewRubrics: { id: string; name: string; status: string; failureReason: string | null; sourceName: string | null; createdAt: string; updatedAt: string; activatedAt: string | null; spec: typeof PREVIEW_RUBRIC_SPEC | null }[] = [
  { id: 'preview-rubric-active', name: 'Massachusetts Model Rubric for Teachers', status: 'active', failureReason: null, sourceName: 'MA Model Teacher Rubric.pdf', createdAt: daysAgo(6), updatedAt: daysAgo(6), activatedAt: daysAgo(6), spec: PREVIEW_RUBRIC_SPEC },
  { id: 'preview-rubric-review', name: 'Hampden walkthrough rubric', status: 'review', failureReason: null, sourceName: 'walkthrough rubric.docx', createdAt: daysAgo(1), updatedAt: daysAgo(1), activatedAt: null, spec: PREVIEW_RUBRIC_SPEC },
]

type PreviewPlanReview = {
  id: string
  teacherId: string | null
  teacherName: string
  lessonTitle: string | null
  gradeLevel: string | null
  planLabel: string
  status: string
  sentAt: string | null
  createdAt: string
  failureReason: string | null
  plan: { ref: string; text: string }[]
  report: ReturnType<typeof previewPlanReviewReport> | null
  since: number
}

function previewPlanReviewReport() {
  return {
    version: 1 as const,
    generatedAt: new Date().toISOString(),
    about: 'An 8th grade science lesson on why salt water conducts electricity: a prediction, a pairs lab with four solutions, and a written explanation.',
    planning: previewPlanningFixture().components as { code: string; name: string; domain: string; level: number | null; explanation: string; excerpts: { ref: string; text: string }[] }[],
    format: {
      name: 'Maple Ridge Daily Plan',
      sections: [
        { title: 'Objective', status: 'present', note: 'Clear and measurable.' },
        { title: 'Do Now', status: 'present', note: null },
        { title: 'Differentiation', status: 'missing', note: 'No supports or extensions are named.' },
        { title: 'Exit Ticket', status: 'thin', note: 'The prompt is there, but not what a strong answer looks like.' },
      ],
    },
    strengths: ['The objective names what students will explain, not just the activity.', 'The lab builds from a prediction to evidence students collect themselves.'],
    nextSteps: ['Add one support for students who struggle with the reading, and one extension.', 'Write what a strong exit ticket answer includes, so you can sort them quickly.'],
    comments: null as string | null,
  }
}

const previewPlanReviews: PreviewPlanReview[] = (() => {
  const sent: PreviewPlanReview = {
    id: 'preview-plan-sent',
    teacherId: 'u4',
    teacherName: 'Maya Chen',
    lessonTitle: 'Why salt water conducts',
    gradeLevel: '8',
    planLabel: 'conductivity-lab.docx',
    status: 'sent',
    sentAt: daysAgo(1),
    createdAt: daysAgo(2),
    failureReason: null,
    plan: [],
    report: null,
    since: 0,
  }
  sent.report = { ...previewPlanReviewReport(), comments: 'A clear, well-sequenced plan. Let us talk about differentiation for the two reading groups.' }
  return [sent]
})()

function previewPlanningFixture() {
  const d = 'Domain 1: Planning and Preparation'
  return {
    generatedAt: new Date().toISOString(),
    components: [
      { code: '1a', name: 'Applying Knowledge of Content and Pedagogy', domain: d, level: 3 as const, explanation: 'The plan organises the content around causes of decline, a sound frame for comparing empires.', excerpts: [{ ref: 'Objective', text: 'explain the internal and external causes of the decline' }] },
      { code: '1b', name: 'Knowing and Valuing Students', domain: d, level: null, explanation: 'The plan does not mention these students, their prior knowledge or any supports.', excerpts: [] },
      { code: '1c', name: 'Setting Instructional Outcomes', domain: d, level: 3 as const, explanation: 'The outcome names what students will be able to do and asks them to use evidence.', excerpts: [{ ref: 'Objective', text: 'Students will be able to explain the internal and external causes' }] },
      { code: '1d', name: 'Using Resources Effectively', domain: d, level: 2 as const, explanation: 'Materials are listed, but the plan does not say how the reading serves the outcome.', excerpts: [{ ref: 'Materials', text: 'Empire simulation cards, Harappan reading, cause-sorting organizer.' }] },
      { code: '1e', name: 'Planning Coherent Instruction', domain: d, level: 3 as const, explanation: 'The timed sequence moves from review to an applied task and a share out.', excerpts: [{ ref: 'Sequence', text: 'Simulation in pairs (20 min). Share out (10 min).' }] },
      { code: '1f', name: 'Designing and Analyzing Assessments', domain: d, level: 2 as const, explanation: 'There is an exit ticket, but the plan does not say what a strong answer looks like or how results will be used.', excerpts: [{ ref: 'Exit ticket', text: 'Circle one of the reasons for the decline of the empire' }] },
    ],
  }
}

/// The preview's copy of server lib/selfEvalReport.ts buildSupervisorReport.
function previewBuildReport(
  lens: PreviewSelfEvalLens,
  choices: { feedbackRequest?: string },
  previewed: boolean,
) {
  const all = ((previewReport() as { contentNotes?: { notes?: { id: string; label: string; text: string; excerpt: string; timestampSec: number }[] } }).contentNotes?.notes ?? [])
  const notes = previewed ? all : []
  const beside = new Map<string, typeof notes>()
  for (const n of notes) {
    if (n.label === 'Worth double-checking') continue
    let best: { code: string; gap: number } | null = null
    for (const c of lens.components) {
      if (c.level == null) continue
      for (const e of c.evidence) {
        const gap = Math.abs(e.timestampSec - n.timestampSec)
        if (gap <= 30 && (!best || gap < best.gap)) best = { code: c.code, gap }
      }
    }
    if (best) beside.set(best.code, [...(beside.get(best.code) ?? []), n])
  }
  const attached = new Set([...beside.values()].flat().map((n) => n.id))
  return {
    version: 1,
    builtAt: new Date().toISOString(),
    frameworkName: lens.frameworkName,
    about: previewed && lens.about ? { heading: lens.about.heading, text: lens.about.text } : null,
    planning: previewed && lens.plan && lens.planning ? { label: lens.plan.label, components: lens.planning.components, fullPlan: lens.plan.sections } : null,
    components: lens.components.map((c) => ({ code: c.code, name: c.name, domain: c.domain, level: c.level ?? null, summary: c.summary, evidence: c.evidence, nextStep: c.nextStep, teacherNote: c.teacherNote ?? null, contentNotes: beside.get(c.code) ?? [] })),
    notObservable: lens.notObservable,
    feedbackRequest: previewed ? (choices as { feedbackRequest?: string }).feedbackRequest ?? null : null,
    additionalContent: previewed ? { notes: notes.filter((n) => !attached.has(n.id)), waysIn: ['Compare an empire to a sports dynasty that faded: which causes came from inside the team, which from outside?'] } : null,
  }
}
const previewShareFeedback: Record<string, { text: string; at: string } | null> = {
  'preview-shared-2': { text: 'Your source comparison was strong. Let us talk about the discussion piece on Thursday.', at: daysAgo(3) },
}

const previewSeenShares = new Set<string>()
const previewReviewedShares: Record<string, boolean> = {}

function previewShareSummaries() {
  const base = [
    { sessionId: 'preview-shared-1', teacherId: 'u4', teacherName: 'Maya Chen', lessonTitle: 'Salt, sugar, and conductivity', classSubject: 'Science', period: '3', gradeLevel: '8th', sessionDate: daysAgo(2), sharedAt: daysAgo(1) },
    { sessionId: 'preview-shared-2', teacherId: 'u8', teacherName: 'Jordan Ellis', lessonTitle: 'Comparing primary sources', classSubject: 'Social Studies', period: '5', gradeLevel: '9th', sessionDate: daysAgo(5), sharedAt: daysAgo(4) },
    { sessionId: 'preview-shared-3', teacherId: 'u4', teacherName: 'Maya Chen', lessonTitle: 'Density and floating objects', classSubject: 'Science', period: '3', gradeLevel: '8th', sessionDate: daysAgo(12), sharedAt: daysAgo(11) },
    // Earlier in the semester, so a full term of one teacher can be previewed.
    ...['Mixtures and solutions', 'Measuring mass and volume', 'States of matter lab', 'Particle model of heat', 'Lab safety and the scientific method', 'Graphing temperature change', 'Chemical vs physical change'].map((title, i) => ({
      sessionId: `preview-shared-m${i + 1}`,
      teacherId: 'u4',
      teacherName: 'Maya Chen',
      lessonTitle: title,
      classSubject: 'Science',
      period: '3',
      gradeLevel: '8th',
      sessionDate: daysAgo(20 + i * 11),
      sharedAt: daysAgo(19 + i * 11),
    })),
  ]
  return base.map((x) => ({
    ...x,
    status: previewShareFeedback[x.sessionId] || x.sessionId === 'preview-shared-3' || x.sessionId.startsWith('preview-shared-m') ? ('replied' as const) : ('awaiting' as const),
    // The two newest are New until opened; the oldest few are ticked Reviewed.
    isNew: (x.sessionId === 'preview-shared-1' || x.sessionId === 'preview-shared-2') && !previewSeenShares.has(x.sessionId),
    reviewed: previewReviewedShares[x.sessionId] ?? ['preview-shared-m6', 'preview-shared-m7'].includes(x.sessionId),
  }))
}

function currentPreviewLens(): PreviewRubricLens | null {
  if (previewRubricLens) return previewRubricLens
  if (new URLSearchParams(window.location.search).get('rubric') === 'old') {
    const old = previewScoredLens()
    previewRubricLens = { ...old, scored: undefined, components: old.components.map(({ level: _l, ...c }) => c) }
  }
  return previewRubricLens
}

function previewScoredLens(): PreviewRubricLens {
  const env = 'Domain 2: Learning Environments'
  const exp = 'Domain 3: Learning Experiences'
  const q = (t: number, kind: string, text: string) => ({ kind, timestampSec: t, text })
  return {
    framework: 'danielson_2022',
    frameworkName: 'Danielson Framework for Teaching (2022)',
    generatedAt: new Date().toISOString(),
    scored: true,
    components: [
      { code: '2a', name: 'Cultivating Respectful and Affirming Environments', domain: env, audibility: 'partial', level: 3, summary: 'Your language toward students stayed warm throughout, including when you corrected a wrong answer.', nextStep: 'Name one specific thing a student did well each time you correct someone.', evidence: [q(212, 'Encouraging language', 'I love that you tried that, let\'s look at it together.')] },
      { code: '2b', name: 'Fostering a Culture for Learning', domain: env, audibility: 'partial', level: 2, summary: 'Praise was mostly general, and expectations about effort were mentioned once at the start.', nextStep: 'Swap one "good job" for a sentence that names the reasoning you liked.', evidence: [q(305, 'General praise', 'Good job, everybody.')] },
      { code: '2c', name: 'Maintaining Purposeful Environments', domain: env, audibility: 'partial', level: 3, summary: 'Each activity was set up with clear steps and a time limit.', nextStep: null, evidence: [q(140, 'How an activity was set up', 'With your partner, you have four minutes to list three causes.')] },
      { code: '2d', name: 'Supporting Positive Student Behavior', domain: env, audibility: 'partial', level: null, summary: 'Only a couple of brief redirections were heard, so there is little to go on here.', nextStep: null, evidence: [] },
      { code: '3a', name: 'Communicating About Purpose and Content', domain: exp, audibility: 'strong', level: 3, summary: 'You stated the goal at the start and linked it to last week\'s reading.', nextStep: 'Return to the goal at the end and ask students how today moved them toward it.', evidence: [q(35, 'Stated learning goal', 'Today we\'re figuring out why the empire fell, not just when.')] },
      { code: '3b', name: 'Using Questioning and Discussion Techniques', domain: exp, audibility: 'strong', level: 2, summary: 'Most questions asked students to recall facts, with two that asked them to explain.', nextStep: 'Plan two "why do you think" questions and wait before calling on anyone.', evidence: [q(410, 'Recall question', 'What year did Rome fall?'), q(426, 'Question asking students to explain or reason', 'Why might that have mattered more than the invasions?')] },
      { code: '3c', name: 'Engaging Students in Learning', domain: exp, audibility: 'partial', level: 3, summary: 'Pairs worked on a sorting task and reported back with their reasons.', nextStep: null, evidence: [q(520, 'Student response', 'We put taxes under outside forces because the army needed money.')] },
      { code: '3d', name: 'Using Assessment for Learning', domain: exp, audibility: 'strong', level: 2, summary: 'There was one whole-class check, and the response was not followed up.', nextStep: 'After the check, ask a student who answered differently to explain their thinking.', evidence: [q(600, 'Check for understanding (key idea)', 'Thumbs up if you can name one cause.')] },
      { code: '3e', name: 'Responding Flexibly to Student Needs', domain: exp, audibility: 'partial', level: 4, summary: 'When students mixed up two causes, you stopped, re-explained with a new example, and students then corrected each other.', nextStep: null, evidence: [q(640, 'Follow-up after a student answer', 'Okay, let me try it a different way. Think of a family budget.'), q(700, 'Student response', 'No wait, that one is inside the empire, so it goes on the other side.')] },
    ],
    notObservable: [{ code: '2e', name: 'Organizing Spaces for Learning', domain: env, reason: "Room arrangement and materials are visual, so a recording can't show them." }],
  }
}

export function installPreviewApi() {
  const real = window.fetch.bind(window)
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
    const path = url.startsWith('http') ? new URL(url).pathname : url
    if (!path.startsWith('/api/')) return real(input, init)

    const method = (init?.method ?? (typeof input === 'object' && 'method' in input ? input.method : 'GET')) || 'GET'
    let body: Json = {}
    try {
      body = init?.body && typeof init.body === 'string' ? JSON.parse(init.body) : {}
    } catch {
      body = {}
    }

    const result = answer(path, method, body)
    // A deliberate pause, so the progress rings and disabled states are
    // visible rather than flashing past.
    await new Promise((resolve) => setTimeout(resolve, 350))
    if (result === PREVIEW_JSON_NULL) return new Response('null', { status: 200, headers: { 'Content-Type': 'application/json' } })
    if (result == null) return new Response(JSON.stringify({ error: `No preview answer for ${method} ${path}` }), { status: 501 })
    return new Response(JSON.stringify(result), { status: 200, headers: { 'content-type': 'application/json' } })
  }
  console.info('[preview] /api/* is answering from canned data (dev only)')
}

type PreviewWalkthrough = {
  id: string
  observationId?: string
  teacherId: string | null
  teacherName: string
  greetingName: string
  supervisorName: string
  lessonTitle: string | null
  gradeLevel: string | null
  visitedAt: string
  notes: string
  status: string
  failureReason: string | null
  letter: { version: 1; generatedAt: string; summary: string; strengths: string[]; improvements: string[]; closing: string; format?: string; tone?: string | null } | null
  sentAt: string | null
  createdAt: string
  since: number
}

function previewWalkthroughLetter(): NonNullable<PreviewWalkthrough['letter']> {
  return {
    version: 1,
    generatedAt: new Date().toISOString(),
    summary:
      'Thank you for welcoming me into your class this morning. It was a pleasure to see students settle in quickly and get straight to work on the warm-up, and the room had a calm, focused energy the whole time I was there.',
    strengths: [
      'Your entry routine is clearly established: students picked up the warm-up and started without any prompting, which gave you the first minutes of class for learning.',
      'You asked students to explain how they got their answers, not just what the answer was, and several students built on a classmate’s reasoning.',
      'The anchor chart on ratios was visible and students referred to it while working, so the wall was doing real work for them.',
    ],
    improvements: ['During partner work, try a quick check-in with the two back tables first; a few students there waited a while before getting started.'],
    closing: 'Thank you for the care you put into this class. I look forward to coming back and seeing how the unit develops.',
  }
}

const previewWalkthroughs: PreviewWalkthrough[] = new URLSearchParams(window.location.search).has('observed')
  ? [
      {
        id: 'preview-walk-sent',
        teacherId: 'preview-user',
        teacherName: 'Preview Teacher',
        greetingName: 'Preview',
        supervisorName: 'Preview Dept Head',
        lessonTitle: 'Math, ratios',
        gradeLevel: '6',
        visitedAt: new Date(Date.now() - 2 * 86400000).toISOString(),
        notes: 'Warm-up running on entry. Students explaining reasoning.',
        status: 'sent',
        failureReason: null,
        letter: previewWalkthroughLetter(),
        sentAt: new Date(Date.now() - 2 * 86400000).toISOString(),
        createdAt: new Date(Date.now() - 2 * 86400000).toISOString(),
        since: 0,
      },
    ]
  : []

/// A real JSON null from the server ("nothing yet"), told apart from "no preview answer".
const PREVIEW_JSON_NULL: unique symbol = Symbol('json-null')

type PreviewGrowthGoal = { id: string; title: string; why: string; steps: string[]; code: string | null; source: 'wivoza' | 'supervisor' | 'mine'; status: 'proposed' | 'active' | 'done' | 'dropped'; createdAt: string }
const previewGrowth: {
  goals: PreviewGrowthGoal[]
  strength: string | null
  startsOn: string | null
  endsOn: string | null
  draftedAt: string | null
  shared: boolean
  supervisorName: string | null
  suggestions: { id: string; title: string; note: string; code: string | null; createdAt: string; supervisorName: string; status: string }[]
} = {
  goals: [],
  strength: null,
  startsOn: null,
  endsOn: null,
  draftedAt: null,
  shared: false,
  supervisorName: 'Preview Dept Head',
  suggestions: [
    { id: 'sug-1', title: 'Try a quick exit ticket', note: 'From your November observation. One thing to try: one question at the door.', code: '3d', createdAt: '2026-12-02T00:00:00.000Z', supervisorName: 'Preview Dept Head', status: 'pending' },
  ],
}
