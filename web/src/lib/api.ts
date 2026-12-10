import type { MeetingFormat, MeetingType, MessageFormat, MessagePurpose, MessageTone, RecipientType } from './communicationOptions'
import { preparePlanFile } from './planFile'

// A follow-up coaching chat thread, appended below a one-shot result.
// Seeded with the original submission + first reply, grown by follow-up
// turns. Same shape as Audio Coaching's AudioReflectMessage.
export type ChatMessage = { role: 'user' | 'assistant'; text: string; createdAt: string }

export type Scenario = {
  id: string
  text: string
  // One of the six focus areas (see lib/focusAreas.ts). Null on rows written
  // before the area axis existed — derive it from `category` in that case.
  focusArea: string | null
  category: string
  gradeBand: string
  subject: string | null
  /// 9-12 only — the course a subject splits into (Algebra 2, Chemistry).
  course: string | null
  /// What the teacher was teaching that week.
  topic: string | null
  /// AP | Honors | Regular.
  courseLevel: string | null
  /// "inclusion" | "english_learners" — who is in the room.
  classMakeup: string[]
  difficulty: string
  source: string
  createdAt: string
  // Only present on a generate response — true when Claude generation
  // failed and a curated scenario was served instead.
  fallback?: boolean
}

export type ScenarioAttempt = {
  id: string
  scenarioId: string
  responseText: string
  feedback: string | null
  modelResponse: string | null
  // Claude's private 1-5 self-assessment, for growth trends only — never
  // shown to the user as a literal score.
  rating: number | null
  saved: boolean
  createdAt: string
  scenario: Scenario
  conversation: ChatMessage[]
  triedAt: string | null
  reflectionNote: string | null
}

// Curated subset of Deepgram Aura-2's voice catalog for Talk It Through —
// see server/src/lib/talkVoices.ts. Same flat per-character billing
// regardless of voice, so this list is a UX choice, not a cost one.
export type TalkVoice =
  | 'harmonia'
  | 'apollo'
  | 'arcas'
  | 'andromeda'
  | 'hera'
  | 'cordelia'
  | 'vesta'
  | 'luna'
  | 'orion'
  | 'pluto'
  | 'odysseus'

export const TALK_VOICES: { value: TalkVoice; label: string; description: string }[] = [
  { value: 'harmonia', label: 'Harmonia', description: 'Empathetic and clear (default)' },
  { value: 'apollo', label: 'Apollo', description: 'Calm and confident' },
  { value: 'arcas', label: 'Arcas', description: 'Smooth and natural' },
  { value: 'andromeda', label: 'Andromeda', description: 'Casual and expressive' },
  { value: 'hera', label: 'Hera', description: 'Smooth, warm, professional' },
  { value: 'cordelia', label: 'Cordelia', description: 'Approachable and warm' },
  { value: 'vesta', label: 'Vesta', description: 'Patient and expressive' },
  { value: 'luna', label: 'Luna', description: 'Friendly and engaging' },
  { value: 'orion', label: 'Orion', description: 'Calm and polite' },
  { value: 'pluto', label: 'Pluto', description: 'Deeper, smooth and calm' },
  { value: 'odysseus', label: 'Odysseus', description: 'Calm and professional' },
]

export const DEFAULT_TALK_VOICE: TalkVoice = 'harmonia'

/// A voice the teacher chose before the list was narrowed is still in their
/// column; the server serves the default for it, so the picker has to show
/// the default as selected rather than nothing.
export function resolveTalkVoice(stored: TalkVoice | null | undefined): TalkVoice {
  return TALK_VOICES.some((v) => v.value === stored) ? (stored as TalkVoice) : DEFAULT_TALK_VOICE
}

/// A teacher's chosen My Growth focus, persisted on User.focusMetric.
///
/// Retired members are kept in the type rather than deleted: the column holds
/// whatever was chosen when it was chosen, and a value this type no longer
/// admits would be an unrenderable label on a real account. What changed is
/// which ones My Growth OFFERS — see TRENDABLE_FOCUS_METRICS.
export type FocusMetric =
  | 'talkRatio'
  | 'higherOrderPct'
  | 'avgWaitTime'
  | 'cfuCount'
  | 'followUpQuestionCount'
  | 'redirectionCount'
  | 'toneRatio'
  | 'directiveCount'
  | 'nameMentionCount'
  | 'feedbackSpecificity'
  // Added with the trend redesign.
  | 'teacherPace'
  | 'waitTime2'
  | 'longestMonologue'

export type JobTitle =
  | 'Teacher'
  | 'Instructional Coach'
  | 'Assistant Principal'
  | 'Principal'
  | 'District Leader'
  | 'Other'

export type ExperienceLevel = 'first_year' | 'early' | 'established' | 'veteran'

export type UserProfile = {
  id: string
  email: string
  name: string | null
  role: 'teacher' | 'org_admin' | 'superadmin'
  jobTitle: JobTitle | null
  schoolName: string | null
  teachingGoal: string | null
  gradeLevels: string | null
  subjects: string | null
  experienceLevel: ExperienceLevel | null
  onboardingProgress: string | null
  onboardingCompletedAt: string | null
  termsAcceptedAt: string | null
  ageConfirmedAt: string | null
  // When the teacher went through the before-your-first-recording notice;
  // null until then, and the record panel shows it first.
  recordingNoticeAt?: string | null
  audioRetentionDays: number | null
  talkVoice: TalkVoice | null
  focusMetric: FocusMetric | null
  coachMemory: string | null
  coachMemoryEnabled: boolean
  // Set when a Telegram chat is tied to this account. Already in the
  // payload — /me and /profile omit only the password hash and the
  // one-time link token — so reading it costs nothing.
  telegramChatId: string | null
  plan: 'free' | 'plus'
  planStatus: string | null
  // Why this account has Plus-level access, or null on the Free plan — covers
  // a school plan, admins and review accounts, not just a personal subscription.
  plusAccess?: 'subscription' | 'school' | 'admin' | 'demo' | null
  organizationId: string | null
  organization: { name: string } | null
  // Leader's Corner level, set only by a superadmin; null = no Leader's Corner.
  // Optional because an older server never sends it.
  leaderLevel?: LeaderLevel | null
  // How many teachers this person supervises (Self Evaluation sharing). Only /me
  // sends it.
  supervisesCount?: number
  /** Observations a supervisor sent this person (routes/observations.ts). */
  observationsReceived?: number
  /** Lesson plan reviews a supervisor sent this person. */
  planReviewsReceived?: number
  walkthroughsReceived?: number
  /** For a supervisor: also teaches, so My Coaching stays (set by the school admin). */
  alsoTeaches?: boolean
  createdAt: string
  updatedAt: string
}

export type Organization = {
  id: string
  name: string
  joinCode: string
  adminEmails: string | null
  // A free Wivoza+ pilot for every member while this is in the future.
  pilotEndsAt?: string | null
  // 'district' is a paid school-wide license.
  plan?: string | null
  teacherCount: number
}

export type TallyEntry = { count: number; teachers: number }

// The one confidence bar used for every stat on the admin Dashboard/
// Analytics pages: 'none' (<3, don't show a number), 'limited' (3-4, show
// with a badge), 'full' (5+, no badge). See dataConfidence() in
// server/src/routes/admin.ts.
export type DataConfidence = 'none' | 'limited' | 'full'

export type InstructionalAverages = {
  totalAnalyzedSessions: number
  avgWaitTimeSec: number | null
  waitTimeSampleSize: number
  waitTimeConfidence: DataConfidence
  avgWaitTime2Sec: number | null
  waitTime2SampleSize: number
  waitTime2Confidence: DataConfidence
  avgTeacherPaceWpm: number | null
  paceSampleSize: number
  paceConfidence: DataConfidence
  avgTeacherTalkPct: number | null
  avgStudentTalkPct: number | null
  talkSampleSize: number
  talkConfidence: DataConfidence
  higherOrderPct: number | null
  higherOrderSampleSize: number
  higherOrderConfidence: DataConfidence
  realLifeConnectionRatePct: number | null
  realLifeConnectionSampleSize: number
  realLifeConnectionConfidence: DataConfidence
  avgFollowUpPer10Min: number | null
  followUpSampleSize: number
  followUpConfidence: DataConfidence
  cfuRatePct: number | null
  cfuSampleSize: number
  cfuConfidence: DataConfidence
  // What the questions asked of students, in the three kinds a teacher sees
  // on Questioning & Checking (server/src/lib/questionMix.ts).
  questionMix: { recall: number; explain: number; reasoning: number }
  beyondRecallPct: number | null
  questionMixQuestions: number
  questionMixLessons: number
  questionMixConfidence: DataConfidence
}

export type ClimateAverages = {
  avgRedirectionPer10Min: number | null
  redirectionFrequencySampleSize: number
  redirectionConfidence: DataConfidence
  zeroRedirectionRatePct: number | null
  redirectionMeasuredSampleSize: number
  redirectionMeasuredConfidence: DataConfidence
  avgTransitionPer10Min: number | null
  transitionSampleSize: number
  transitionConfidence: DataConfidence
  clearDirectivesRatePct: number | null
  directiveSampleSize: number
  directiveConfidence: DataConfidence
  positiveTonePct: number | null
  toneSampleSize: number
  toneConfidence: DataConfidence
}

export type Strength = { label: string; value: number; confidence: DataConfidence }

export type BreakdownHeadlineMetrics = {
  avgWaitTimeSec: number | null
  waitTimeSampleSize: number
  waitTimeConfidence: DataConfidence
  avgWaitTime2Sec: number | null
  waitTime2SampleSize: number
  waitTime2Confidence: DataConfidence
  avgTeacherPaceWpm: number | null
  paceSampleSize: number
  paceConfidence: DataConfidence
  avgTeacherTalkPct: number | null
  talkSampleSize: number
  talkConfidence: DataConfidence
  higherOrderPct: number | null
  higherOrderSampleSize: number
  higherOrderConfidence: DataConfidence
  beyondRecallPct: number | null
  questionMixQuestions: number
  questionMixLessons: number
  questionMixConfidence: DataConfidence
  avgRedirectionPer10Min: number | null
  redirectionFrequencySampleSize: number
  redirectionConfidence: DataConfidence
  positiveTonePct: number | null
  toneSampleSize: number
  toneConfidence: DataConfidence
}

export type AdminBreakdownBucket =
  | { bucket: string; suppressed: true }
  | {
      bucket: string
      suppressed: false
      teacherCount: number
      // The smaller groups merged into this one because each had too few
      // teachers to show on its own, e.g. ["Grades 6-8", "Grades 9-12"].
      combined?: string[]
      metrics: BreakdownHeadlineMetrics
    }

export type AdminBreakdown = {
  by: 'gradeBand' | 'subject'
  minTeachers: number
  breakdown: AdminBreakdownBucket[]
  countedLessons?: number
  lowAudioLessons?: number
}

export type AdminAudioCoverage = {
  analyzedLessons: number
  countedLessons: number
  lowAudioLessons: number
}

export type AdminOverview = {
  scope: 'platform' | 'organization'
  organizationName: string | null
  totalTeachers: number
  activatedAccounts: number
  activeThisWeek: number
  returningUsers: number
  activitiesThisWeek: number
  activitiesPriorWeek: number
  periodStart: string
  periodEnd: string
  featureActivity: {
    lessonDebrief: number
    talkItThrough: number
    lessonPlanning: number
    communications: number
    practiceReflect: number
  }
  featureAdoption: {
    lessonDebrief: number
    talkItThrough: number
    lessonPlanning: number
    communications: number
    practiceReflect: number
  }
  /// Communication Coach's three tools, counted apart. The single
  /// `communications` number above cannot answer whether any one of them earns
  /// its place, which is the question it keeps being asked.
  communicationsByTool: {
    write: { activity: number; teachers: number }
    prepare: { activity: number; teachers: number }
    review: { activity: number; teachers: number }
  }
  /// Planning Coach's four tabs, counted apart for the same reason. 'build'
  /// carries the older plan rows whose mode predates the three known ones.
  planningByTool: {
    build: { activity: number; teachers: number }
    improve: { activity: number; teachers: number }
    slides: { activity: number; teachers: number }
    assignment: { activity: number; teachers: number }
  }
  categoryTally: Record<string, TallyEntry>
  challengeTally: Record<string, TallyEntry>
  messagePurposeTally: Record<string, TallyEntry>
  strengths: Strength[]
  priorityTally: Record<string, TallyEntry>
  instructionalAverages: InstructionalAverages
  climateAverages: ClimateAverages
  // Every lesson number on the dashboard rests on countedLessons alone; the
  // rest had under half their recording come through as speech. Optional
  // only so an older server's response still renders.
  audioCoverage?: AdminAudioCoverage
  contentNoteTally: Record<string, TallyEntry>
  growth: {
    recentStrong: number
    recentTotal: number
    priorStrong: number
    priorTotal: number
  }
  weeklyActivity: { weekStart: string; activeCount: number }[]
}

export type OrgMember = {
  id: string
  name: string | null
  email: string
  jobTitle: JobTitle | null
  role: 'teacher' | 'org_admin' | 'superadmin'
  suspendedAt: string | null
  createdAt: string
  lastActiveAt: string | null
  // Self Evaluation supervisor (another member of the same school), or null.
  supervisorId?: string | null
  // For a supervisor: whether they also teach (keeps My Coaching).
  alsoTeaches?: boolean
  // From their profile, comma-separated; the Department column.
  subjects?: string | null
  gradeLevels?: string | null
  /** Set by the school admin; groups the PD Plan's department view. */
  department?: string | null
}

// sessions/sharePct: the lessons in the snapshot's window and the share of
// them flagged with this theme. Missing on focus areas started before shares
// were tracked — those still show raw counts.
export type PdFocusAreaSnapshot = {
  count: number
  teachers: number
  confidence: DataConfidence
  capturedAt?: string
  sessions?: number
  sharePct?: number | null
  lowAudio?: number
}

export type PdFocusArea = {
  id: string
  themeKey: string
  title: string
  suggestedAction: string | null
  baselineSnapshot: PdFocusAreaSnapshot
  // null once archived — an archived row's story is already finished, no
  // further live recompute happens for it.
  currentSnapshot: Omit<PdFocusAreaSnapshot, 'capturedAt'> | null
  // Captured once at archive time — null while active.
  finalSnapshot: PdFocusAreaSnapshot | null
  status: 'active' | 'archived'
  createdAt: string
  archivedAt: string | null
}

export type AdminUser = {
  id: string
  name: string | null
  email: string
  role: 'teacher' | 'org_admin' | 'superadmin'
  jobTitle: JobTitle | null
  leaderLevel?: LeaderLevel | null
  // Empty = every area. Both ignored for district and building.
  leaderAreas?: LeaderArea[]
  leaderEvaluates?: boolean
  organizationId: string | null
  organizationName: string | null
  // Superadmin-assigned, same school; the person this user can share a
  // Self Evaluation with.
  supervisorId?: string | null
  suspendedAt: string | null
  createdAt: string
}

export type DebriefSource = 'ask_tab' | 'talk_to_me'

export type TalkTakeaway = { explored: string; tryNext: string; notice: string }

export type Debrief = {
  id: string
  incidentText: string
  /// Talk It Through only: the Practice attempt this conversation rehearses,
  /// when it was opened from that attempt's "Discuss with Wivoza Coach".
  practiceAttemptId?: string | null
  // The area this question belongs to — the teacher's pick, or the coach's
  // read when they didn't pick one. Null on Talk It Through rows and on rows
  // written before the area axis existed.
  focusArea: string | null
  category: string | null
  gradeBand: string | null
  subject: string | null
  course: string | null
  courseLevel: string | null
  feedback: string | null
  wordsToTry: string | null
  followUp: string | null
  rating: number | null
  source: DebriefSource | null
  saved: boolean
  shareToken: string | null
  createdAt: string
  conversation: ChatMessage[]
  talkTakeaway: TalkTakeaway | null
  triedAt: string | null
  reflectionNote: string | null
}

// tone values changed with the Communications redesign — old rows may have
// "informational"/"requesting_meeting" (requesting a meeting is now a
// `purpose`, not a tone); toneLabel() in communicationOptions.ts falls back
// to the raw value so old saved messages still render correctly.
export type ParentMessageTone = 'warm' | 'professional' | 'firm' | 'urgent'
export type StartingAction = 'new' | 'respond' | 'improve'

export type ParentMessage = {
  id: string
  startingAction: StartingAction | null
  incidentSummary: string | null
  receivedMessage: string | null
  existingDraft: string | null
  recipientType: string | null
  purpose: string | null
  format: string | null
  tone: ParentMessageTone
  draftText: string
  title: string | null
  saved: boolean
  createdAt: string
  conversation: ChatMessage[]
}

export type SharedAttempt = {
  type: 'attempt'
  scenario: Scenario
  responseText: string
  feedback: string | null
  modelResponse: string | null
  createdAt: string
}

export type SharedDebrief = {
  type: 'debrief'
  incidentText: string
  category: string | null
  feedback: string | null
  followUp: string | null
  createdAt: string
}

// mode is "feedback" (teacher's own plan + coaching), "generated" (a sample
// plan from just an objective), or "presentation" (review of an uploaded
// slide deck) — see server/prisma/schema.prisma.
export type LessonPlanMode = 'feedback' | 'generated' | 'presentation'

export type LessonPlan = {
  id: string
  mode: LessonPlanMode
  objective: string | null
  unitName: string | null
  essentialQuestion: string | null
  standard: string | null
  subject: string | null
  gradeLevel: string | null
  planText: string | null
  feedback: string | null
  rating: number | null
  doNow: string | null
  agenda: string | null
  closure: string | null
  hots: string | null
  homework: string | null
  saved: boolean
  shareToken: string | null
  createdAt: string
  conversation: ChatMessage[]
  suggestedRevision: string | null
  deliveryCoaching: LessonPlanDeliveryCoaching | null
  fileName: string | null
  slideCount: number | null
  presentationReview: LessonPlanPresentationReview | null
  // Planning Coach's Build a Lesson. planKind is null on every sample plan
  // generated before it existed — those render from doNow/agenda/closure/
  // hots/homework above and still do.
  planKind: 'full' | 'ideas' | 'week' | null
  durationMinutes: number | null
  additionalContext: string | null
  sourceMaterial: string | null
  approach: string | null
  successCriteria: string | null
  materials: string | null
  sequence: LessonStep[] | null
  checks: LessonCheck[] | null
  misconceptions: LessonMisconception[] | null
  exitTicket: LessonExitTicket | null
  quickIdeas: QuickIdea[] | null
  pendingAdaptation: PendingAdaptation | null
  /// One idea connected to a school focus the teacher chose. Screen only:
  /// never printed, copied, exported or sent to Canvas.
  schoolFocusIdea?: SchoolFocusIdea | null
  versionHistory: LessonVersion[] | null
  // The lesson plan format picked for this lesson: null = the teacher's
  // default, 'wivoza' = Wivoza's own layout, otherwise a LessonTemplate id.
  templateChoice?: string | null
  // The lesson laid out in that format. Derived on the server and replaced
  // whenever the lesson or the format changes — see layoutLessonPlan.
  templateContent?: TemplateContent | null
  // Plan a Week (planKind 'week'): the days and their objectives, then the
  // week filled in. On a lesson opened from a day, the week it came from.
  week?: WeekPlan | null
  weekPlanId?: string | null
}

export type LessonStep = { minutes: number | null; title: string; teacher: string | null; students: string | null }
export type LessonCheck = { when: string; check: string; lookFor: string | null }
// Likely for this content at this grade — never a claim about the teacher's
// own students. See MISCONCEPTION_RULE in server/src/lib/lessonPlanModel.ts.
export type LessonMisconception = { belief: string; surface: string | null; response: string | null }
export type LessonExitTicket = { task: string; expected: string | null; signals: string | null; nextStep: string | null }
export type QuickIdea = { title: string; how: string }

// school_focus has no Make It Yours button: it is "Add to lesson" on the one
// school-focus idea, and only runs from there.
export type LessonAdaptation = 'simplify' | 'challenge' | 'participation' | 'time' | 'school_focus'

/// A revision Coach has drafted and the teacher has not applied. `sections`
/// carries the rewritten lesson — the structured fields for a Planning Coach
/// lesson, or `planText` for one the teacher brought themselves.
export type PendingAdaptation = {
  action: LessonAdaptation
  label: string
  summary: string | null
  minutes: number | null
  sections: LessonSections
}

export type LessonSections = {
  objective?: string | null
  successCriteria?: string | null
  materials?: string | null
  approach?: string | null
  sequence?: LessonStep[] | null
  checks?: LessonCheck[] | null
  misconceptions?: LessonMisconception[] | null
  exitTicket?: LessonExitTicket | null
  planText?: string | null
}

export type LessonVersion = { label: string; savedAt: string; sections: LessonSections; durationMinutes?: number | null }

export type LessonPlanDeliveryCoaching = {
  openingHook: string | null
  pacing: string | null
  engagementCheckpoints: string | null
  explainingTheHardPart: string | null
  closing: string | null
}

export type LessonPlanPresentationReview = {
  gradeLevelFit: string | null
  visuals: string | null
  ideas: string | null
  length: string | null
  implementation: string | null
}

export type SharedLessonPlan = {
  type: 'lesson-plan'
  mode: LessonPlanMode
  objective: string
  unitName: string | null
  essentialQuestion: string | null
  standard: string | null
  subject: string | null
  gradeLevel: string | null
  planText: string | null
  feedback: string | null
  doNow: string | null
  agenda: string | null
  closure: string | null
  hots: string | null
  homework: string | null
  planKind: 'full' | 'ideas' | null
  durationMinutes: number | null
  approach: string | null
  successCriteria: string | null
  materials: string | null
  sequence: LessonStep[] | null
  checks: LessonCheck[] | null
  misconceptions: LessonMisconception[] | null
  exitTicket: LessonExitTicket | null
  quickIdeas: QuickIdea[] | null
  createdAt: string
}

// category holds the practice challenge type (see communicationOptions.ts
// CHALLENGE_TYPES); null for review rows, which have no category picker.
// Old rows may still have a legacy value (hostile_response/phone_call) —
// challengeLabel() falls back to the raw value.
export type ConversationPrepCategory = string

// "practice" = a generated hypothetical scenario; "review" = an actual
// received message + planned response (renamed from "real").
export type ConversationPrepSource = 'practice' | 'review'

export type CoachingReportDimension = { rating: string; feedback: string }
export type CoachingReport = {
  clarity: CoachingReportDimension
  empathy: CoachingReportDimension
  evidence: CoachingReportDimension
  boundaries: CoachingReportDimension
  collaboration: CoachingReportDimension
  resolution: CoachingReportDimension
  didWell: string
  priority: string
  strongerPhrase: string
  modelResponse: string
  nextStep: string
}

export type ConversationPrep = {
  id: string
  category: ConversationPrepCategory | null
  personType: string | null
  difficulty: string | null
  reviewMode: string | null
  source: ConversationPrepSource
  gradeBand: string | null
  situationText: string
  responseText: string
  feedback: string | null
  modelResponse: string | null
  rating: number | null
  coachingReport: CoachingReport | null
  title: string | null
  saved: boolean
  shareToken: string | null
  createdAt: string
  conversation: ChatMessage[]
}

export type SharedConversationPrep = {
  type: 'conversation-prep'
  category: ConversationPrepCategory | null
  gradeBand: string | null
  situationText: string
  responseText: string
  feedback: string | null
  modelResponse: string | null
  createdAt: string
}

export type ConversationPlanContent = {
  agenda: string
  opening: string
  mainConcern: string
  facts: string
  questions: string
  reactions: string
  recommendedResponses: string
  phrasesToAvoid: string
  boundaries: string
  closing: string
  modelResponse: string
  nextSteps: string
  adminInvolvement: string
}

export type ConversationPlan = {
  id: string
  recipientType: string | null
  meetingType: string | null
  attendees: string | null
  situationText: string
  desiredOutcome: string | null
  concerns: string | null
  background: string | null
  meetingFormat: string | null
  planContent: ConversationPlanContent | null
  title: string | null
  saved: boolean
  createdAt: string
  conversation: ChatMessage[]
}

// 'create'/'improve' are retired — kept in the union only so a pre-existing
// row's mode still typechecks; the workspace falls back to Review-style
// display for anything other than 'review'/'redesign_ai'.
export type AssignmentCoachMode = 'review' | 'redesign_ai' | 'create' | 'improve'
export type AssignmentAiUseLevel = 'thinking_partner' | 'limited' | 'no_ai'
export type AssignmentType = 'classwork' | 'homework' | 'project' | 'assessment' | 'group_task' | 'exit_ticket' | 'other'
export type AssignmentReviewSummary = {
  working: string | null
  needsAttention: string | null
  suggestions: string | null
}
export type AssignmentAiResistant = {
  aiRole: { level: AssignmentAiUseLevel | null; explanation: string | null; recommended: boolean } | null
  vulnerableSteps: string | null
  thinkingSafeguards: string | null
  guidelines: string | null
  revisedAssignment: string | null
  // Pre-existing sessions only stored this field, under this name — kept
  // for backward-compat reads (render `thinkingSafeguards ?? strategies`).
  strategies?: string | null
}
export type AssignmentFinalMaterials = {
  assignment: string | null
  rubric: string | null
  scaffolds: string | null
  aiUseStatement: string | null
}
// The Review path's richer structured output — replaces AssignmentReviewSummary
// for sessions created after the auto-detected-context redesign. A
// pre-existing session may have reviewSummary set and this null instead.
export type AssignmentReviewSnapshot = {
  purpose: string | null
  gradeFit: { rating: string | null; explanation: string | null }
  rigor: { label: string | null; explanation: string | null }
  meaningfulWork: { rating: string | null; explanation: string | null; suggestion: string | null }
  aiRisk: { rating: string | null; explanation: string | null; reasons: string | null }
  workloadSummary: string | null
  mainOpportunity: { title: string | null; description: string | null }
}
export type AssignmentClarifyingQuestion = { question: string; options: string[] }
export type AssignmentCoachSession = {
  id: string
  mode: AssignmentCoachMode
  aiUseLevel: AssignmentAiUseLevel | null
  assignmentType: AssignmentType | null
  typeDetails: Record<string, string> | null
  estimatedTime: string | null
  specificNeeds: string | null
  gradeLevel: string | null
  subject: string | null
  objective: string | null
  originalText: string | null
  liveAssignmentText: string | null
  status: 'draft' | 'completed'
  title: string | null
  conversation: ChatMessage[]
  reviewSummary: AssignmentReviewSummary | null
  reviewSnapshot: AssignmentReviewSnapshot | null
  clarifyingQuestion: AssignmentClarifyingQuestion | null
  aiResistant: AssignmentAiResistant | null
  finalMaterials: AssignmentFinalMaterials | null
  saved: boolean
  createdAt: string
  updatedAt: string
}

// status is one of: setup, recording, paused, transcribing, tagging,
// analyzed, locked
/// One thinking question's pause. `sec` is null where it could not be
/// timed; `folded`: a short answer was transcribed inside the teacher's line,
/// and is inside the pause (timed to the teacher's next real sentence).
export type StoredQuestionPause = {
  timestampSec: number
  text: string
  sec: number | null
  answered: boolean
  keptTalking?: true
  folded?: true
}

export type PauseGateReason = 'no_student_voice' | 'answers_in_teacher_voice' | 'not_counted' | 'no_answers_heard' | 'too_few_answers'
export type PauseGate = { shown: true } | { shown: false; reason: PauseGateReason }

export type StoredTeacherPause = {
  version: number
  average: number | null
  reason: 'no_thinking_questions' | 'no_student_voice' | 'answers_in_teacher_voice' | 'none_timed' | null
  foldedCount: number
  questionCount: number
  thinking: StoredQuestionPause[]
}

/// Think Time: after each question, how long until anyone spoke (server
/// lib/thinkTime.ts). Needs no voices told apart.
export type StoredThinkTime = {
  version: number
  average: number | null
  reason: 'no_questions' | 'none_timed' | null
  questions: { timestampSec: number; sec: number | null }[]
}

export type AudioSessionStatus =
  | 'setup'
  | 'recording'
  | 'paused'
  | 'transcribing'
  | 'tagging'
  // The two transcript reads, running server-side while the client polls.
  | 'analyzing'
  | 'analyzed'
  // Transcription ended badly, or a restart killed it mid-flight. Carries a
  // `failureReason` the teacher can act on.
  | 'failed'
  | 'locked'

export type AudioHighlight = { label: string; timestampSec: number; excerpt: string; durationSec?: number }
export type AudioPhase = { label: string; startSec: number; endSec: number }
export type AudioQuote = { quote: string; timestampSec: number }
export type AudioQuestionLogEntry = {
  timestampSec: number
  type: 'recall' | 'higher_order'
  waitTimeSec: number | null
  /// How long before the teacher spoke again. May contain a student's answer.
  /// Absent on lessons analyzed before it was timed.
  pauseSec?: number | null
  text: string
  followUps: { timestampSec: number; text: string }[]
}
export type AudioCfuLogEntry = {
  timestampSec: number
  text: string
  whatItChecked: string
  /// Who the check asked and whether the teacher acted on what came back.
  /// Present on lessons the checks read covered (2026-10-18); absent elsewhere.
  loop?: {
    who: 'everyone' | 'few' | 'asked_if_understood' | 'not_a_check'
    acted: { how: 'adjusted' | 'confirmed'; text: string | null; atSec: number } | null
  }
}
export type AudioFeedbackLogEntry = { timestampSec: number; kind: 'generic' | 'specific'; text: string }
export type AudioDirectiveLogEntry = { timestampSec: number; text: string }
export type AudioToneLogEntry = { timestampSec: number; kind: 'positive' | 'corrective'; text: string }
export type AudioRedirectionLogEntry = { timestampSec: number; text: string }
export type AudioReflectMessage = { role: 'user' | 'assistant'; text: string; createdAt: string }

// Keyword/phrase-matched flags and quotes only — never scored.
export type AudioTopicTerm = { term: string; count: number }
export type AudioKeyTerm = { term: string; teacherCount: number; studentCount: number }
export type AudioLessonContent = {
  // string[] is the shape stored by sessions analyzed before speaker-split
  // word clouds shipped — rendered as the old flat chip list, never crashes.
  topicTerms: string[] | { teacher: AudioTopicTerm[]; student: AudioTopicTerm[] }
  /** Ways into this topic from the world students live in — ideas for next time. */
  connectionIdeas?: string[]
  statedObjective: {
    found: boolean | null
    quote: string | null
    timestampSec: number | null
    // Absent on reports analyzed before Claude read the transcript for this.
    source?: 'phrase' | 'model'
  }
  // What the lesson covered. Absent on those same older reports.
  summary?: string | null
  connections: AudioQuote[]
  vocabulary: AudioQuote[]
  // The lesson's academic vocabulary and who said it. Absent on reports
  // analyzed before this shipped, and when the lesson had none.
  keyTerms?: AudioKeyTerm[]
  subject: string | null
}

export type AudioContentNote = {
  id: string
  label: 'What worked' | 'Where it could go further' | 'Worth double-checking'
  text: string
  timestampSec: number
  excerpt: string
}
export type AudioContentNotes = {
  subject: string
  notes: AudioContentNote[]
  /** Where the first ideas were written, before they moved to lessonContent. */
  connectionIdeas?: string[]
  /** What trips students up in this topic — subject knowledge, not a reading of this lesson. */
  misconceptions?: string[]
}

// Rubric Lens — the session's evidence organised under a teaching
// framework's components. Evidence and next steps only, never a level.
export type AudioRubricEvidence = { kind: string; timestampSec: number; text: string }
export type AudioRubricComponent = {
  code: string
  name: string
  domain: string
  audibility: 'strong' | 'partial'
  /// 1-4 on the framework's scale; null = not enough evidence. Absent on a
  /// lens built before levels existed.
  level?: 1 | 2 | 3 | 4 | null
  summary: string
  nextStep: string | null
  evidence: AudioRubricEvidence[]
  /// The teacher's own note beside the level.
  teacherNote?: string | null
}

export const RUBRIC_LEVEL_NAMES: Record<1 | 2 | 3 | 4, string> = {
  1: 'Emerging',
  2: 'Worth Revisiting',
  3: 'Meeting Expectations',
  4: 'Exceeding Expectations',
}
export type AudioRubricLens = {
  framework: string
  frameworkName: string
  generatedAt: string
  scored?: boolean
  components: AudioRubricComponent[]
  notObservable: { code: string; name: string; domain: string; reason: string }[]
  /** About This Lesson, written once when the teacher first previews the supervisor report. */
  about?: { heading: string | null; text: string; generatedAt: string; usedPlan: boolean; editedByTeacher?: boolean } | null
  /** A lesson plan the teacher attached, in referable sections. */
  plan?: { source: string; label: string; lessonPlanId?: string | null; sections: PlanSection[]; attachedAt: string } | null
  /** Domain 1, read from the attached plan. */
  planning?: { generatedAt: string; components: PlanningComponent[] } | null
}

export type PlanSection = { ref: string; text: string }

export type PlanningComponent = {
  code: string
  name: string
  domain: string
  /** Null = the plan says too little to place it. */
  level: 1 | 2 | 3 | 4 | null
  explanation: string
  excerpts: { ref: string; text: string }[]
  teacherNote?: string | null
}

/** The report a teacher sends their supervisor, exactly as previewed (server lib/selfEvalReport.ts). */
export type SharedSelfEvalReport = {
  version: 1
  builtAt: string
  frameworkName: string
  about: { heading: string | null; text: string } | null
  planning: { label: string; components: PlanningComponent[]; fullPlan: PlanSection[] | null } | null
  components: (Omit<AudioRubricComponent, 'audibility' | 'level' | 'teacherNote'> & {
    level: 1 | 2 | 3 | 4 | null
    teacherNote: string | null
    contentNotes: AudioContentNote[]
  })[]
  notObservable: AudioRubricLens['notObservable']
  additionalContent: { notes: AudioContentNote[]; waysIn: string[] } | null
  /** What the teacher asked the supervisor to give feedback on. */
  feedbackRequest?: string | null
}

/** The plan and every Content Specialist note always go in; the question is the teacher's only choice. */
export type SelfEvalReportChoices = {
  /** One optional question for the supervisor, shown to them first. */
  feedbackRequest?: string
}

// The Hard Look — the least generous honest reading of the same evidence
// Rubric Lens organises. Every section comes back as either a criticism with
// quotes behind it or an explicit clear; a clear is a real result, not a
// blank, and the UI shows it as one.
export type AudioHardLookSection = 'talk' | 'questions' | 'content' | 'routines'
export type AudioHardLookCritique = {
  section: AudioHardLookSection
  headline: string
  critique: string
  likelyCost: string
  /// One concrete thing to try instead. Empty when the model left it out.
  nextStep: string
  evidence: AudioRubricEvidence[]
}
export type AudioHardLookClear = { section: AudioHardLookSection; reason: string }
export type AudioHardLook = {
  generatedAt: string
  critiques: AudioHardLookCritique[]
  cleared: AudioHardLookClear[]
}

// What the audible student talk was about — the only signal in this report
// that can tell a discussion from a room talking over itself, since both
// produce the same student talk share. Null means not measured (too few
// audible student turns), never zero.
export type AudioStudentTurnFocus = {
  timestampSec: number
  text: string
  kind: 'on_topic' | 'procedural' | 'off_topic' | 'unclear'
}
export type AudioStudentTalkFocus = {
  generatedAt: string
  classified: number
  sampled: boolean
  onTopic: number
  procedural: number
  offTopic: number
  unclear: number
  examples: AudioStudentTurnFocus[]
}

/// What the teacher's own language did, every entry a quote verified against
/// their speech (server/src/lib/teachingMoves.ts).
///
/// These are the only measures in the report that appraise rather than count.
/// That is defensible for one reason: they are all about the teacher, whose
/// voice the microphone actually has. The same judgments about students were
/// dropped because it does not.
export type AudioMoveQuote = { quote: string; timestampSec: number }
/// Bloom's revised. Rows read before this carry the earlier vocabulary
/// ('recall' | 'explain' | 'justify' | 'compare'), which is mapped for
/// display rather than migrated — a stored read is evidence of what the
/// model said at the time.
export type AudioQuestionKind =
  | 'remember' | 'understand' | 'apply' | 'analyze' | 'evaluate' | 'create'
  | 'recall' | 'explain' | 'justify' | 'compare'

/// Whether the question was also a deliberate pause to take stock, and what
/// it asked the room for. Absent means it was not one — or, on a lesson the
/// finer read never covered, that nothing was judged.
export type AudioCheckTag = 'general' | 'demonstrate' | 'probe'
export type AudioDirectionPart = 'task' | 'steps' | 'time' | 'product'
export type AudioExplanationKind = 'example' | 'analogy' | 'vocabulary' | 'modeling'
export type AudioConnectionKind = 'prior' | 'purpose' | 'closing'

export type AudioTeachingMoves = {
  /// Questions the teacher asked and answered themselves. Counted nowhere
  /// else — the question detector excludes them by design.
  selfAnswered?: AudioMoveQuote[]
  /// Questions about logistics, not the learning ("where is it?"). Counted
  /// nowhere as questions; absent on lessons read before it existed.
  housekeeping?: AudioMoveQuote[]
  questionKinds?: (AudioMoveQuote & { kind: AudioQuestionKind; check?: AudioCheckTag })[]
  /// `parts` is what the direction actually named. An empty list is the
  /// finding, not missing data: that direction named none of the four.
  directions?: (AudioMoveQuote & { parts: AudioDirectionPart[] })[]
  explanations?: (AudioMoveQuote & { kind: AudioExplanationKind })[]
  revisionPrompts?: AudioMoveQuote[]
  /// The invitation only. Never whether anyone took it up — a microphone
  /// sitting with the teacher cannot show that.
  invitations?: AudioMoveQuote[]
  redirections?: (AudioMoveQuote & { clarity: 'actionable' | 'vague' })[]
  connections?: (AudioMoveQuote & { kind: AudioConnectionKind })[]
  /// How the teacher brought students in (server lib/participation.ts).
  /// Absent on lessons read before it existed. Names the teacher addressed
  /// students by are already "[name]".
  participation?: {
    invitations: (AudioMoveQuote & { format: 'hands' | 'call_out' | 'turn_and_talk' | 'write_first' | 'show_me' | 'choral' | 'open' })[]
    extending: (AudioMoveQuote & { kind: 'probe' | 'reasoning' | 'build_on_peer' })[]
    widening: AudioMoveQuote[]
  }
  /// The longest stretch of teacher talk, read once (server
  /// lib/stretchBreak.ts): what it was about, and a break only where the
  /// content plainly offers one.
  /// What each set of directions was for, and invitations to ask for help
  /// (server lib/routines.ts).
  routines?: {
    directionTypes: { timestampSec: number; type: 'start' | 'transition' | 'materials' | 'help' | 'finish' | 'other' }[]
    helpInvites: AudioMoveQuote[]
  }
  /// The Summary headline: the one pattern across the sections, written
  /// from the facts they show and checked (server lib/summaryHeadline.ts).
  headline?: { text: string; section?: 'talk' | 'questions' | 'content' | 'routines'; generatedAt: string }
  /// How the lesson moved, stage by stage (server lib/lessonArc.ts).
  arc?: { role: 'opened' | 'built' | 'applied' | 'practiced' | 'closed'; title: string; startSec: number; endSec: number }[]
  stretch?: {
    startSec: number
    endSec: number
    about: string | null
    breakAfter: { quote: string; atSec: number; closes: string; move: 'check' | 'pause' | 'question' } | null
  }
}

/// In order of force. The index is the severity.
export type AudioEscalationRung = 'attention' | 'behaviour' | 'named' | 'consequence' | 'removal'

/// A run of attention bids in close succession — the evidence that the first
/// one did not hold (server/src/lib/escalation.ts).
export type AudioEscalationCluster = {
  startSec: number
  endSec: number
  bidCount: number
  fromRung: AudioEscalationRung
  topRung: AudioEscalationRung
  climbed: boolean
  /// Null when the transcript's wording was too rough to put in the teacher's
  /// mouth. The moment is still real; only the quote is withheld.
  quote: string | null
}

/// Whether a bid for the room's attention HELD — not a count of redirections.
///
/// 'not_measurable' is the state that matters: on a recording the microphone
/// largely lost, "nothing happened" would be a lie, and one real lesson came
/// through at 15% while the teacher remembered redirecting the class around
/// ten times. Finding a pattern survives a patchy recording; claiming its
/// absence does not.
export type AudioEscalation = {
  state: 'found' | 'confirmed_none' | 'not_measurable'
  reason: string | null
  peakRung: AudioEscalationRung | null
  /// Most severe first. The report shows the first and not the list, because
  /// the hardest run repeats across readings and a marginal one does not.
  clusters: AudioEscalationCluster[]
  repeatedAsks: { timestampSec: number; quote: string | null }[]
  capturedSharePct: number | null
  /// Keeping learning on track: stretches where reminders came as a pattern,
  /// strongest first. Absent on reads made before it existed.
  episodes?: AudioOnTrackEpisode[]
  /// Every ask that broke into an explanation, which then resumed.
  interruptions?: { timestampSec: number; quote: string | null }[]
  /// What Climate & Routines shows. Absent on reads made before it.
  repeatedRedirections?: AudioRepeatedRedirections
}

/// "Did the teacher repeatedly address the same behavior?"
/// (server/src/lib/repeatedRedirections.ts). All copy is written on the
/// server; it never claims a correction failed and never carries a count.
export type AudioRepeatedRedirections = {
  state: 'found' | 'none' | 'not_measurable' | 'unread'
  headline: string | null
  coverageNote: string | null
  heardThroughout: boolean
  silentStretches: { startSec: number; endSec: number }[]
  findings: {
    expectation: string
    kind: 'stretch' | 'recurring'
    startSec: number
    endSec: number
    title: string
    pattern: string
    lead: { quote: string | null; timestampSec: number }
    more: { quote: string; timestampSec: number }[]
  }[]
  corrections: { quote: string | null; timestampSec: number; expectation: string; label: string }[]
}

/// One stretch of reminders that came as a pattern
/// (server/src/lib/escalation.ts findEpisodes). The copy is written on the
/// server so web and iOS say the same thing; it never carries a count.
export type AudioOnTrackEpisode = {
  startSec: number
  endSec: number
  expectation: 'talking' | 'devices' | 'attention' | 'work' | 'movement' | 'other' | null
  interruptedExplanation: boolean
  quickRepeats: boolean
  climbed: boolean
  backReference: boolean
  lead: { quote: string | null; timestampSec: number }
  more: { quote: string; timestampSec: number }[]
  title: string
  pattern: string
  nextStep: string | null
}

// The one moment most worth a second look, chosen by a read of the transcript
// (server/src/lib/momentToRevisit.ts). Only 'found' carries a moment; the
// other three are the read saying honestly that it has none to give.
export type AudioMomentToRevisit = {
  generatedAt: string
  status: 'found' | 'thin' | 'not_a_lesson' | 'clear'
  headline: string | null
  /// The transcript's own words, never a paraphrase.
  quote: string | null
  timestampSec: number | null
  whyItMatters: string | null
  tryNext: string | null
}

export type AudioSession = {
  id: string
  teacherName: string | null
  classSubject: string | null
  period: string | null
  gradeLevel: string | null
  sessionDate: string
  consentConfirmed: boolean
  status: AudioSessionStatus
  durationSec: number | null
  // Set when transcription is handed to the server; what a "Processing 41%"
  // row is drawn from on a device that never did the recording.
  // Written in the same model call as classSummary — see the Checks &
  // Feedback section. Absent on reports generated before it existed.
  checksNarrative?: string | null
  climateNarrative?: string | null
  contentNarrative?: string | null
  talkNarrative?: string | null
  questionsNarrative?: string | null
  transcribeStartedAt?: string | null
  failureReason?: string | null
  teacherTalkPct: number | null
  studentTalkPct: number | null
  questionCount: number | null
  higherOrderPct: number | null
  avgWaitTimeSec: number | null
  cfuCount: number | null
  metricsDetail: Record<string, number | null> | null
  highlights: AudioHighlight[] | null
  phases: AudioPhase[] | null
  questionLog: AudioQuestionLogEntry[] | null
  cfuLog: AudioCfuLogEntry[] | null
  feedbackLog: AudioFeedbackLogEntry[] | null
  directiveLog: AudioDirectiveLogEntry[] | null
  toneLog: AudioToneLogEntry[] | null
  redirectionLog: AudioRedirectionLogEntry[] | null
  reflectConversation: AudioReflectMessage[] | null
  lessonContent: AudioLessonContent | null
  contentNotes: AudioContentNotes | null
  rubricLens: AudioRubricLens | null
  hardLook: AudioHardLook | null
  /** Lesson Debrief's on-request idea connected to a school focus the teacher chose. On screen only. */
  schoolFocusIdea?: DebriefSchoolFocusIdea | null
  studentTalkFocus: AudioStudentTalkFocus | null
  // Absent on every report analyzed before this existed; re-analyzing fills
  // it. Null is never "no escalation" — see AudioEscalation's states.
  escalation?: AudioEscalation | null
  /// Absent on every report analyzed before this existed; re-analyzing fills
  /// it. Each category is independently absent when the read found none.
  teachingMoves?: AudioTeachingMoves | null
  /// metricsDetail's lists and text (answerLog, followUpLog, roomTrace),
  /// sent beside it so metricsDetail stays numbers-only for the iPhone app.
  metricsLogs?: {
    answerLog?: { timestampSec: number; followed: boolean }[]
    followUpLog?: { timestampSec: number; text: string }[]
    /// What each second was; see lib/roomBreakdown.ts.
    roomTrace?: string
    /// Teacher Pause Time, worked out once by the server when the lesson was
    /// analysed (server lib/teacherPause.ts). Shown as stored, never worked
    /// out again here, so it reads the same on every visit and every device.
    teacherPause?: StoredTeacherPause
    /// Whether wait time and the pause after an answer may be shown, decided
    /// by the server at analysis (server lib/pauseGates.ts).
    pauseGates?: { version: number; waitTime: PauseGate; waitTime2: PauseGate }
    /// The Summary's Think Time, stored by the server at analysis.
    thinkTime?: StoredThinkTime
    /// Each teacher line that called on a student by name (server
    /// studentsCalledOn), for Talk & Participation's Students Called On.
    calledOnLog?: { timestampSec: number }[]
    /// Students' words the transcript gave the teacher, found from the
    /// conversation (server lib/studentWords.ts); already counted in the room
    /// trace's Student Talk.
    studentSpans?: StudentSpan[]
  } | null
  /// The one focus for next lesson the teacher picked from Try next time.
  /// `lines`: the focus said simply, one per item made the focus, keyed by
  /// focusLineKey of the item's text (server lib/focusLine.ts).
  lessonFocus?: { next?: { itemId: string; chosenAt: string }; lines?: Record<string, FocusLine> } | null
  // Null or absent until the lesson has been read for it; the Summary tab
  // asks the first time it is opened.
  momentToRevisit?: AudioMomentToRevisit | null
  // One thing to do next lesson per Insights section, written with the class
  // summary. A section with nothing worth suggesting is absent; the whole
  // field is absent on reports summarized before this existed.
  nextSteps?: { talk?: string; questions?: string; climate?: string } | null
  classSummary: string | null
  strengths: string | null
  growthAreas: string | null
  nextStep: string | null
  followUpDate: string | null
  createdAt: string
  updatedAt: string
}

export type StudentSpan = { lineStartSec: number; startSec: number; endSec: number; text: string }

export type TranscriptSegment = {
  id: string
  speakerLabel: string
  rawSpeakerTag: string
  startSec: number
  endSec: number
  text: string
}

// Worked out by the server from the loudness envelope, for recordings that
// carried one. `seconds` is one character per second of the lesson: w words,
// q quiet, s sound with no words, - no reading.
export type SoundTimeline = {
  seconds: string
  wordsSec: number
  soundSec: number
  quietSec: number
  soundRuns: { startSec: number; endSec: number }[]
}

export type AudioSessionWithSegments = AudioSession & { segments: TranscriptSegment[]; soundTimeline?: SoundTimeline | null }

export type SpeakerSample = {
  rawSpeakerTag: string
  sample: string
  /** How long this voice speaks in total, and in how many turns — the clearest clue to which one is the teacher. */
  totalSec?: number
  utteranceCount?: number
  /** What this voice is tagged as now — every voice is 'student' before tagging. */
  role?: 'teacher' | 'video' | 'student'
}

// Exported so the live-transcription socket can derive its own ws:// origin
// from the same setting rather than assuming the API is same-origin.
export const API_BASE_URL = import.meta.env.VITE_API_URL ?? ''

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    ...init,
  })
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    throw apiError(body?.error ?? messageForStatus(res.status), res.status)
  }
  return res.json()
}

/// What to tell a teacher when a failure arrives with no message of its own.
///
/// Every route in this app answers a failure it chose with JSON — "Could not
/// read that file", "Could not reach your coach" — so a body-less response is
/// not the server talking at all. It is the platform in front of it, and on
/// this deployment that nearly always means the instance was restarting or
/// still waking up, which is worth saying plainly because the fix is simply
/// to try again. "Request failed with status 502" told a teacher none of
/// that, and reads as though their document broke something.
export function messageForStatus(status: number): string {
  if (status === 502 || status === 503 || status === 504) {
    return 'The server was restarting or waking up. Give it a moment and try again.'
  }
  if (status === 408) return 'That took too long to answer. Please try again.'
  if (status === 413) return 'That file is too large — the limit is 25MB.'
  if (status === 429) return 'Too many requests just now. Give it a minute and try again.'
  if (status >= 500) return 'Something went wrong at our end. Please try again.'
  return `Request failed with status ${status}`
}

// An Error that remembers the HTTP status it came from. Most callers only
// ever show the message, and they keep working unchanged; the few that need
// to tell an expected refusal from a real failure — a full conversation
// (409) is not "something went wrong" — can read `status`.
export type ApiError = Error & { status?: number }

function apiError(message: string, status: number): ApiError {
  return Object.assign(new Error(message), { status })
}

// "Forgot password" — always resolves, whether or not the address has an
// account, so the page can't be used to discover who is registered.
export function requestPasswordReset(email: string): Promise<{ ok: true }> {
  return request('/api/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) })
}

// Sets the new password and signs the teacher straight in.
export function resetPassword(token: string, password: string): Promise<UserProfile> {
  return request('/api/auth/reset-password', { method: 'POST', body: JSON.stringify({ token, password }) })
}

// A one-minute token for the live-transcription socket. A WebSocket cannot
// send headers, and in production the site reaches the API through a proxy
// that forwards the session cookie on ordinary requests but not on an
// upgrade — so without this the socket is refused and every turn falls back
// to uploading the recording.
// `url` is where to open it: in production the API's own origin, because
// the proxy in front of the site completes a WebSocket handshake and then
// drops the connection. Null in development, where same-origin works.
export function getWsToken(): Promise<{ token: string; url: string | null }> {
  return request('/api/auth/ws-token', { method: 'POST' })
}

// What Coach collected in a chat before handing off to a tool — see
// server/src/lib/coachHandoff.ts. The details never travel in the URL; the
// button Coach sends carries only this id.
export type CoachHandoff = {
  tool: string
  // One shape per tool whose form Coach can fill; `tool` says which, and
  // the field that is always there tells them apart.
  details:
    | { topic: string; subject?: string; gradeLevel?: string; durationMinutes?: number; kind?: 'full' | 'ideas' }
    | {
        mode: 'message'
        situation: string
        startingAction: 'new' | 'respond'
        recipient?: RecipientType
        purpose?: MessagePurpose
        tone?: MessageTone
        format?: MessageFormat
      }
    // Lifted off a photo by the server, not collected in the chat.
    | { originalText: string }
    | {
        mode: 'meeting'
        situation: string
        recipient?: RecipientType
        meetingType?: MeetingType
        meetingFormat?: MeetingFormat
        desiredOutcome?: string
        concerns?: string
      }
}

export function getCoachHandoff(id: string): Promise<CoachHandoff> {
  return request(`/api/coach-handoff/${id}`)
}

// Mini App sign-in: trades the blob Telegram signed for a session cookie,
// so opening the app from the bot's chat needs no password. See
// lib/telegramWebApp.ts for where the blob comes from.
export function signInWithTelegramWebApp(initData: string): Promise<UserProfile> {
  return request('/api/auth/telegram-webapp', { method: 'POST', body: JSON.stringify({ initData }) })
}

/// Which sign-in buttons to show: Microsoft's appears once its app is registered.
export function getAuthProviders(): Promise<{ microsoft: boolean }> {
  return request('/api/auth/providers')
}

/// A full-page redirect to Microsoft and back; `next` is where to land after.
export function microsoftSignInUrl(next: string): string {
  return `${API_BASE_URL}/api/auth/microsoft/start?next=${encodeURIComponent(next)}`
}

/// `joinCode` is sent when signing up: a new account needs one (invite-only).
export function signInWithGoogle(credential: string, joinCode?: string): Promise<UserProfile> {
  return request('/api/auth/google', { method: 'POST', body: JSON.stringify({ credential, joinCode }) })
}

export function signUp(data: {
  email: string
  password: string
  name: string
  termsAccepted: boolean
  ageConfirmed: boolean
  joinCode: string
}): Promise<UserProfile> {
  return request('/api/auth/signup', { method: 'POST', body: JSON.stringify(data) })
}

export function logIn(data: { email: string; password: string }): Promise<UserProfile> {
  return request('/api/auth/login', { method: 'POST', body: JSON.stringify(data) })
}

export function getMe(): Promise<UserProfile> {
  return request('/api/auth/me')
}

export function logout(): Promise<{ status: string }> {
  return request('/api/auth/logout', { method: 'POST' })
}

export type AdminOverviewParams = {
  organizationId?: string
  startDate?: string
  endDate?: string
  gradeBand?: string
  subject?: string
}

function buildOverviewQuery(params?: AdminOverviewParams): URLSearchParams {
  const query = new URLSearchParams()
  if (params?.organizationId) query.set('organizationId', params.organizationId)
  if (params?.startDate) query.set('startDate', params.startDate)
  if (params?.endDate) query.set('endDate', params.endDate)
  if (params?.gradeBand) query.set('gradeBand', params.gradeBand)
  if (params?.subject) query.set('subject', params.subject)
  return query
}

// Builds the download URL for the CSV export rather than fetching it —
// the caller opens this directly (window.open / an <a> click) so the
// browser handles the Content-Disposition: attachment response itself,
// same-origin cookies included automatically.
export function getAdminExportUrl(params?: AdminOverviewParams): string {
  const queryString = buildOverviewQuery(params).toString()
  return `${API_BASE_URL}/api/admin/overview/export${queryString ? `?${queryString}` : ''}`
}

export function getAdminOverview(params?: AdminOverviewParams): Promise<AdminOverview> {
  const queryString = buildOverviewQuery(params).toString()
  return request(`/api/admin/overview${queryString ? `?${queryString}` : ''}`)
}

export function getAdminBreakdown(params: {
  by: 'gradeBand' | 'subject'
  organizationId?: string
}): Promise<AdminBreakdown> {
  const query = new URLSearchParams({ by: params.by })
  if (params.organizationId) query.set('organizationId', params.organizationId)
  return request(`/api/admin/overview/breakdown?${query.toString()}`)
}

// How many teachers picked each My Growth focus (see /overview/focus-areas).
export type AdminFocusAreas =
  | { suppressed: true; minTeachers: number }
  | {
      suppressed: false
      minTeachers: number
      totalTeachers: number
      areas: { metric: FocusMetric; count: number }[]
      otherCount: number
    }

export function getAdminFocusAreas(organizationId?: string): Promise<AdminFocusAreas> {
  return request(
    `/api/admin/overview/focus-areas${organizationId ? `?organizationId=${encodeURIComponent(organizationId)}` : ''}`,
  )
}

export function getOrganizationMembers(organizationId?: string): Promise<OrgMember[]> {
  return request(`/api/admin/members${organizationId ? `?organizationId=${encodeURIComponent(organizationId)}` : ''}`)
}

// A superadmin acts on a member only within the organization they've
// selected, so it rides along as a query param; a school admin's own
// school is resolved server-side and needs none.
function memberPath(id: string, organizationId?: string, suffix = ''): string {
  const query = organizationId ? `?organizationId=${encodeURIComponent(organizationId)}` : ''
  return `/api/admin/members/${id}${suffix}${query}`
}

export type MemberEdits = {
  name?: string | null
  jobTitle?: JobTitle | null
  role?: 'teacher' | 'org_admin'
  supervisorId?: string | null
  /** For a supervisor: keeps My Coaching beside the supervisor workspace. */
  alsoTeaches?: boolean
  /** The teacher's department, for the PD Plan (null clears it). */
  department?: string | null
}

// Removes a teacher from their org (org_admin's own scoped power, or a
// superadmin acting within a selected org) — un-enrolls them, no data lost.
export function removeMember(id: string, organizationId?: string): Promise<{ status: string }> {
  return request(memberPath(id, organizationId), { method: 'DELETE' })
}

export function updateMember(id: string, edits: MemberEdits, organizationId?: string): Promise<{ status: string }> {
  return request(memberPath(id, organizationId), { method: 'PATCH', body: JSON.stringify(edits) })
}

export function suspendMember(id: string, suspended: boolean, organizationId?: string): Promise<{ status: string }> {
  return request(memberPath(id, organizationId, '/suspend'), { method: 'POST', body: JSON.stringify({ suspended }) })
}

// The remaining three are superadmin-only.
export function getAdminUsers(): Promise<AdminUser[]> {
  return request('/api/admin/users')
}

export function suspendUser(id: string, suspended: boolean): Promise<AdminUser> {
  return request(`/api/admin/users/${id}/suspend`, { method: 'POST', body: JSON.stringify({ suspended }) })
}

export function updateUser(
  id: string,
  edits: MemberEdits & {
    organizationId?: string | null
    leaderLevel?: LeaderLevel | null
    leaderAreas?: LeaderArea[]
    leaderEvaluates?: boolean
    supervisorId?: string | null
  },
): Promise<AdminUser> {
  return request(`/api/admin/users/${id}`, { method: 'PATCH', body: JSON.stringify(edits) })
}

export function deleteUser(id: string): Promise<{ status: string }> {
  return request(`/api/admin/users/${id}`, { method: 'DELETE' })
}

export function getOrganizations(): Promise<Organization[]> {
  return request('/api/admin/organizations')
}

export function createOrganization(data: { name: string; joinCode?: string; adminEmails?: string }): Promise<Organization> {
  return request('/api/admin/organizations', { method: 'POST', body: JSON.stringify(data) })
}

export function getPdFocusAreas(
  organizationId?: string,
): Promise<{ items: PdFocusArea[]; themeCounts: Record<string, TallyEntry> }> {
  return request(`/api/admin/pd-focus-areas${organizationId ? `?organizationId=${encodeURIComponent(organizationId)}` : ''}`)
}

export function createPdFocusArea(data: {
  themeKey: string
  title: string
  suggestedAction: string | null
  organizationId?: string
}): Promise<PdFocusArea> {
  const query = data.organizationId ? `?organizationId=${encodeURIComponent(data.organizationId)}` : ''
  return request(`/api/admin/pd-focus-areas${query}`, {
    method: 'POST',
    body: JSON.stringify({ themeKey: data.themeKey, title: data.title, suggestedAction: data.suggestedAction }),
  })
}

export function archivePdFocusArea(id: string, organizationId?: string): Promise<PdFocusArea> {
  const query = organizationId ? `?organizationId=${encodeURIComponent(organizationId)}` : ''
  return request(`/api/admin/pd-focus-areas/${id}${query}`, {
    method: 'PATCH',
    body: JSON.stringify({ status: 'archived' }),
  })
}

// Coaching Priorities (docs/coaching-priorities.md). The admin side never
// carries anything about a teacher's choice; the teacher side is the signed-in
// teacher's own answers only.

export type GuidanceFields = {
  name: string
  purpose: string
  looksLike: string
  whenItFits: string
  ideas: string
  whenNotToUse: string
}

export type SchoolPriority = GuidanceFields & {
  id: string
  startsOn: string | null
  endsOn: string | null
  status: 'draft' | 'active' | 'archived'
  version: number
  changeNote: string | null
  publishedAt: string | null
  createdAt: string
  updatedAt: string
}

export type SchoolPriorityEdit = Partial<GuidanceFields> & {
  startsOn?: string | null
  endsOn?: string | null
  change?: 'wording' | 'meaning'
  changeNote?: string
}

function orgQuery(organizationId?: string): string {
  return organizationId ? `?organizationId=${encodeURIComponent(organizationId)}` : ''
}

// ---- The school's PD Plan (routes/admin.ts, lib/pdPlan.ts) ----

export type PdComponent = { code: string; name: string; domain: string; rated: number; below: number; average: number }
export type PdGroup = { observed: number; enough: boolean; components: PdComponent[]; needs: PdComponent[]; strengths: PdComponent[] }
export type SchoolPdPlan = {
  frameworkName: string
  meetsAt: number
  meetsName: string
  minGroup: number
  coverage: { teachers: number; observed: number; observedLast90Days: number; notInWivoza?: number }
  school: PdGroup
  departments: (PdGroup & { name: string; teachers: number })[]
  withoutDepartment: number
  /// Observations left out, and why (counts only). Older servers omit it.
  notCounted?: { notSent: number; typedName: number; otherSchool: number; older: number; otherRubric: { name: string; count: number }[] }
}
export function getSchoolPdPlan(organizationId?: string): Promise<SchoolPdPlan> {
  return request(`/api/admin/pd-plan${orgQuery(organizationId)}`)
}

export function getCoachingPriorities(organizationId?: string): Promise<{ items: SchoolPriority[]; maxActive: number }> {
  return request(`/api/admin/coaching-priorities${orgQuery(organizationId)}`)
}

export function draftCoachingPriority(
  text: string,
  organizationId?: string,
): Promise<{ draft: Partial<GuidanceFields>; warning: string | null }> {
  return request(`/api/admin/coaching-priorities/draft${orgQuery(organizationId)}`, {
    method: 'POST',
    body: JSON.stringify({ text }),
  })
}

export function createCoachingPriority(data: SchoolPriorityEdit, organizationId?: string): Promise<SchoolPriority> {
  return request(`/api/admin/coaching-priorities${orgQuery(organizationId)}`, { method: 'POST', body: JSON.stringify(data) })
}

export function updateCoachingPriority(id: string, data: SchoolPriorityEdit, organizationId?: string): Promise<SchoolPriority> {
  return request(`/api/admin/coaching-priorities/${id}${orgQuery(organizationId)}`, { method: 'PATCH', body: JSON.stringify(data) })
}

export function publishCoachingPriority(id: string, organizationId?: string): Promise<SchoolPriority> {
  return request(`/api/admin/coaching-priorities/${id}/publish${orgQuery(organizationId)}`, { method: 'POST' })
}

export function archiveCoachingPriority(id: string, organizationId?: string): Promise<SchoolPriority> {
  return request(`/api/admin/coaching-priorities/${id}/archive${orgQuery(organizationId)}`, { method: 'POST' })
}

export type SchoolFocusState = 'on' | 'paused' | 'off' | 'later'

export type SchoolFocusItem = GuidanceFields & {
  id: string
  /// This teacher's own answer at the current version; null = not answered.
  state: SchoolFocusState | null
  needsChoice: boolean
  /// They answered an earlier version, and the school has changed what it means.
  changed: boolean
  changeNote: string | null
  startsOn: string | null
  endsOn: string | null
}

/// The idea for this lesson; or, with `skipped`, a record that the focus was
/// considered and left out — `reason` is the school's own not-fit line it
/// matched, in the school's words.
export type SchoolFocusIdea = {
  priorityId: string
  name: string
  text?: string
  skipped?: boolean
  reason?: string | null
  dismissed?: boolean
  added?: boolean
}

export function getSchoolFocus(): Promise<{ items: SchoolFocusItem[] }> {
  return request('/api/school-focus')
}

export function setSchoolFocus(priorityId: string, state: SchoolFocusState): Promise<{ items: SchoolFocusItem[] }> {
  return request(`/api/school-focus/${priorityId}`, { method: 'PUT', body: JSON.stringify({ state }) })
}

export function suggestSchoolFocusIdea(planId: string): Promise<LessonPlan> {
  return request(`/api/lesson-plans/${planId}/school-focus-idea/suggest`, { method: 'POST' })
}

export function dismissSchoolFocusIdea(planId: string): Promise<LessonPlan> {
  return request(`/api/lesson-plans/${planId}/school-focus-idea/dismiss`, { method: 'POST' })
}

export function updateOrganization(
  id: string,
  data: { name?: string; joinCode?: string; adminEmails?: string | null; pilotEndsOn?: string | null },
): Promise<Organization> {
  return request(`/api/admin/organizations/${id}`, { method: 'PATCH', body: JSON.stringify(data) })
}

export function deleteOrganization(id: string): Promise<{ status: string }> {
  return request(`/api/admin/organizations/${id}`, { method: 'DELETE' })
}

export type SchoolDeletionMember = {
  userId: string
  name: string | null
  email: string
  lessons: number
  conversations: number
  parentMessages: number
  conversationPrep: number
  conversationPlans: number
  assignmentSessions: number
  practice: number
  coachMemory: boolean
}

export type SchoolDeletionReport = { organizationId: string; organizationName: string; members: SchoolDeletionMember[] }

// What ending a school's agreement would delete (nothing is deleted).
export function previewEndAgreement(id: string): Promise<SchoolDeletionReport> {
  return request(`/api/admin/organizations/${id}/end-agreement`)
}

// Deletes the school's classroom data and the school; returns the receipt.
export function endAgreement(id: string, confirmName: string): Promise<SchoolDeletionReport & { deletedAt: string }> {
  return request(`/api/admin/organizations/${id}/end-agreement`, { method: 'POST', body: JSON.stringify({ confirmName }) })
}

export function generateScenario(opts: {
  focusArea?: string
  category?: string
  gradeBand?: string
  difficulty?: string
  subject?: string
  course?: string
  topic?: string
  courseLevel?: string
  classMakeup?: string[]
}): Promise<Scenario> {
  return request('/api/scenarios/generate', { method: 'POST', body: JSON.stringify(opts) })
}

/// Practice's "Something real": the teacher's own situation, stored privately.
/// It arrives as category `own_situation`; the coach assigns a real one on the
/// first coaching.
export function createRealScenario(opts: { text: string; gradeBand?: string }): Promise<Scenario> {
  return request('/api/scenarios/real', { method: 'POST', body: JSON.stringify(opts) })
}

export function getAttempts(params?: { saved?: boolean }): Promise<ScenarioAttempt[]> {
  const query = params?.saved ? '?saved=true' : ''
  return request(`/api/attempts${query}`)
}

export function submitAttempt(scenarioId: string, responseText: string): Promise<ScenarioAttempt> {
  return request('/api/attempts', { method: 'POST', body: JSON.stringify({ scenarioId, responseText }) })
}

export function sendAttemptChat(id: string, message: string): Promise<ScenarioAttempt> {
  return request(`/api/attempts/${id}/chat`, { method: 'POST', body: JSON.stringify({ message }) })
}

export function setAttemptSaved(id: string, saved: boolean): Promise<ScenarioAttempt> {
  return request(`/api/attempts/${id}`, { method: 'PATCH', body: JSON.stringify({ saved }) })
}

export function markAttemptTried(id: string): Promise<ScenarioAttempt> {
  return request(`/api/attempts/${id}`, { method: 'PATCH', body: JSON.stringify({ markTried: true }) })
}

export function saveAttemptReflection(id: string, reflectionNote: string): Promise<ScenarioAttempt> {
  return request(`/api/attempts/${id}`, { method: 'PATCH', body: JSON.stringify({ reflectionNote }) })
}

export function shareAttempt(id: string): Promise<{ shareToken: string }> {
  return request(`/api/attempts/${id}/share`, { method: 'POST' })
}

export function getProfile(): Promise<UserProfile> {
  return request('/api/profile')
}

// Everything Coach can draw on about this teacher, in the words it is given
// them in. digestPreview is the most a question could ever surface, not what
// any particular one did.
export type CoachKnowledge = {
  memory: string | null
  /// Whether there is an earlier version to go back to.
  hasPreviousMemory: boolean
  memoryEnabled: boolean
  digestEnabled: boolean
  digestPreview: string | null
  digestAvailable: boolean
}

export function getCoachKnowledge(): Promise<CoachKnowledge> {
  return request('/api/profile/coach-knowledge')
}

// One step back. Swaps the current note with the one it replaced, so undoing
// an undo works too.
export function restoreCoachMemory(): Promise<UserProfile> {
  return request('/api/profile/coach-memory/restore', { method: 'POST' })
}

export function updateProfile(data: {
  name?: string
  gradeLevels?: string
  subjects?: string
  experienceLevel?: ExperienceLevel | null
  onboardingProgress?: string
  audioRetentionDays?: number | null
  focusMetric?: FocusMetric | null
  talkVoice?: TalkVoice | null
  jobTitle?: JobTitle | null
  schoolName?: string
  teachingGoal?: string
  completeOnboarding?: true
  joinCode?: string
  coachMemoryEnabled?: boolean
  coachDigestEnabled?: boolean
  clearCoachMemory?: true
  acknowledgeRecordingNotice?: true
}): Promise<UserProfile> {
  return request('/api/profile', { method: 'PUT', body: JSON.stringify(data) })
}

export function resetData(): Promise<{ status: string }> {
  return request('/api/profile/reset', { method: 'POST' })
}

// Permanently deletes the signed-in user's account and everything tied
// to it — required by Apple Guideline 5.1.1(v) for any app that supports
// account creation, and offered here on web too for consistency.
export function deleteAccount(): Promise<{ status: string }> {
  return request('/api/profile', { method: 'DELETE' })
}

export function createCheckoutSession(interval: 'month' | 'year' = 'month'): Promise<{ url: string }> {
  return request('/api/billing/checkout', { method: 'POST', body: JSON.stringify({ interval }) })
}

export function createBillingPortalSession(): Promise<{ url: string }> {
  return request('/api/billing/portal', { method: 'POST' })
}

// Onboarding's live "read this aloud" demo — same multipart pattern as
// transcribeAudioSession. Purely ephemeral: nothing here is persisted.
export type DemoAnalysisTag = 'higher_order_question' | 'positive_language'
export type DemoAnalysisResult = { transcript: string; highlightedText: string | null; tag: DemoAnalysisTag | null }

export async function analyzeDemoClip(audioBlob: Blob): Promise<DemoAnalysisResult> {
  const formData = new FormData()
  formData.append('audio', audioBlob, 'demo-audio')
  const res = await fetch(`${API_BASE_URL}/api/onboarding/demo-analysis`, {
    method: 'POST',
    credentials: 'include',
    body: formData,
  })
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    throw new Error(body?.error ?? `Request failed with status ${res.status}`)
  }
  return res.json()
}

export function getDebriefs(params?: {
  saved?: boolean
  source?: DebriefSource
  focusArea?: string
}): Promise<Debrief[]> {
  const query = new URLSearchParams()
  if (params?.saved) query.set('saved', 'true')
  if (params?.source) query.set('source', params.source)
  if (params?.focusArea) query.set('focusArea', params.focusArea)
  const queryString = query.toString()
  return request(`/api/debriefs${queryString ? `?${queryString}` : ''}`)
}

export function submitDebrief(
  incidentText: string,
  opts?: {
    focusArea?: string
    gradeBand?: string
    subject?: string
    course?: string
    topic?: string
    courseLevel?: string
    classMakeup?: string[]
  },
): Promise<Debrief> {
  return request('/api/debriefs', {
    method: 'POST',
    body: JSON.stringify({ incidentText, ...opts }),
  })
}

export function sendDebriefChat(id: string, message: string): Promise<Debrief> {
  return request(`/api/debriefs/${id}/chat`, { method: 'POST', body: JSON.stringify({ message }) })
}

// Streams a spoken coaching reply sentence by sentence (see the NDJSON
// contract in server/src/routes/debrief.ts). `onSentence` fires the moment
// each sentence is complete, so speech synthesis can start on sentence one
// while Claude is still writing the rest; the promise resolves with the
// saved Debrief once the whole reply has been generated and persisted.
//
// Pass no `id` to start a new Talk It Through; pass one to continue it.
// `message` is null only when Coach opens the conversation: the server reads
// a missing message as "greet them first", which is why it has to be left out
// of the body rather than sent as an empty string.
export async function streamCoachReply(
  id: string | null,
  message: string | null,
  onSentence: (sentence: string) => void,
  followUpId?: string | null,
  // Aborted when the teacher turns out not to have finished talking. The
  // server watches for that disconnect and drops the half-written reply
  // instead of saving a turn nobody heard — see streamCoachReply in
  // server/src/routes/debrief.ts.
  signal?: AbortSignal,
  // Practice's "Discuss with Wivoza Coach": only read when starting, since
  // the server keeps it on the conversation from then on.
  practiceAttemptId?: string | null,
): Promise<Debrief> {
  const path = id ? `/api/debriefs/${id}/chat/stream` : '/api/debriefs/talk/stream'
  const res = await fetch(`${API_BASE_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(
      id
        ? { message }
        : {
            ...(message == null ? {} : { message }),
            followUpId: followUpId ?? undefined,
            practiceAttemptId: practiceAttemptId ?? undefined,
          },
    ),
    signal,
  })
  // Everything the caller can act on (turn cap, daily limit) is rejected
  // before the stream starts, so it still arrives as a normal status code.
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    throw apiError(body?.error ?? `Request failed with status ${res.status}`, res.status)
  }
  if (!res.body) throw new Error('Could not reach Coach. Please try again.')

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let debrief: Debrief | null = null

  // Frames are newline-delimited, and a chunk can split one anywhere, so
  // only whole lines are parsed and the remainder carries to the next read.
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    let newline: number
    while ((newline = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, newline).trim()
      buffer = buffer.slice(newline + 1)
      if (!line) continue
      const frame = JSON.parse(line) as
        | { type: 'sentence'; text: string }
        | { type: 'done'; debrief: Debrief }
        | { type: 'error'; error: string }
      if (frame.type === 'sentence') onSentence(frame.text)
      else if (frame.type === 'done') debrief = frame.debrief
      else throw new Error(frame.error)
    }
  }

  if (!debrief) throw new Error('Could not reach Coach. Please try again.')
  return debrief
}

export function startTalkToMe(
  message: string,
  followUpId?: string | null,
  practiceAttemptId?: string | null,
): Promise<Debrief> {
  return request('/api/debriefs/talk', {
    method: 'POST',
    body: JSON.stringify({ message, followUpId: followUpId ?? undefined, practiceAttemptId: practiceAttemptId ?? undefined }),
  })
}

// Coach's check-in on a step the teacher planned in Talk It Through.
export type CoachFollowUp = {
  id: string
  plan: string
  checkInQuestion: string
  dueAt: string
  status: 'pending' | 'talked' | 'dismissed'
  createdAt: string
  sourceDebriefId: string
}

export function getDueFollowUps(): Promise<CoachFollowUp[]> {
  return request('/api/follow-ups/due')
}

export function getFollowUp(id: string): Promise<CoachFollowUp> {
  return request(`/api/follow-ups/${id}`)
}

// "Don't check in on this" on a Talk It Through takeaway.
export function dismissFollowUpForDebrief(debriefId: string): Promise<{ count: number }> {
  return request(`/api/follow-ups/by-debrief/${debriefId}/dismiss`, { method: 'POST' })
}

// Superadmin testing only — see POST /api/follow-ups/test/due-now.
export function makeFollowUpsDueNow(): Promise<{ count: number }> {
  return request('/api/follow-ups/test/due-now', { method: 'POST' })
}

export function updateFollowUp(id: string, action: 'snooze' | 'dismiss'): Promise<CoachFollowUp> {
  return request(`/api/follow-ups/${id}`, { method: 'PATCH', body: JSON.stringify({ action }) })
}

// Talk It Through over Telegram — see server/src/routes/telegram.ts.
// `available` is false when the server has no bot configured.
export type TelegramStatus = { available: boolean; linked: boolean; linkedAt: string | null }

export function getTelegramStatus(): Promise<TelegramStatus> {
  return request('/api/telegram')
}

// A one-time t.me link (valid 15 minutes) that connects the chat it's opened
// in, plus the same link as a QR code image (data URL) to scan from a computer.
export function createTelegramLink(): Promise<{ url: string; qr: string }> {
  return request('/api/telegram/link', { method: 'POST' })
}

export function disconnectTelegram(): Promise<{ linked: false }> {
  return request('/api/telegram/link', { method: 'DELETE' })
}

// Removes one conversation for good, along with any check-in scheduled from it.
export function deleteDebrief(id: string): Promise<{ deleted: true }> {
  return request(`/api/debriefs/${id}`, { method: 'DELETE' })
}

export function generateTalkTakeaway(id: string): Promise<Debrief> {
  return request(`/api/debriefs/${id}/takeaway`, { method: 'POST' })
}

// Same multipart pattern as analyzeDemoClip — records audio client-side via
// MediaRecorder and transcribes it server-side, since iOS Safari never
// implements the Web Speech API this used to rely on.
export async function transcribeTalkToMeAudio(audioBlob: Blob): Promise<{ transcript: string }> {
  const formData = new FormData()
  formData.append('audio', audioBlob, 'talk-audio')
  const res = await fetch(`${API_BASE_URL}/api/debriefs/transcribe`, {
    method: 'POST',
    credentials: 'include',
    body: formData,
  })
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    throw new Error(body?.error ?? `Request failed with status ${res.status}`)
  }
  return res.json()
}

// A URL, not a fetch call — pointing an <audio> element's src directly at
// this lets the browser stream Deepgram's response natively (playback can
// start from the first byte) instead of buffering the whole clip via
// fetch().blob() first.
// Thinking sounds are served with a day of client caching, and their URL is
// just the phrase — so when what we bake into a clip changes (a hum instead
// of a breath, a pause before the words), a teacher keeps yesterday's audio
// for up to a day and sees none of it. This is the version of that baking.
// Bump it whenever the audio for an unchanged phrase changes.
//
// The server ignores it. It exists purely to be part of the URL.
export const SPEECH_REVISION = '9'

export function buildSpeechUrl(text: string, voice?: TalkVoice | null): string {
  const query = new URLSearchParams({ text })
  if (voice) query.set('voice', voice)
  query.set('rev', SPEECH_REVISION)
  return `${API_BASE_URL}/api/tts?${query.toString()}`
}

/// The short hum Coach makes between its own sentences. No text — one clip
/// per voice, cached hard on both sides.
export function setDebriefSaved(id: string, saved: boolean): Promise<Debrief> {
  return request(`/api/debriefs/${id}`, { method: 'PATCH', body: JSON.stringify({ saved }) })
}

export function markDebriefTried(id: string): Promise<Debrief> {
  return request(`/api/debriefs/${id}`, { method: 'PATCH', body: JSON.stringify({ markTried: true }) })
}

export function saveDebriefReflection(id: string, reflectionNote: string): Promise<Debrief> {
  return request(`/api/debriefs/${id}`, { method: 'PATCH', body: JSON.stringify({ reflectionNote }) })
}

export function shareDebrief(id: string): Promise<{ shareToken: string }> {
  return request(`/api/debriefs/${id}/share`, { method: 'POST' })
}

export function getParentMessages(params?: { saved?: boolean }): Promise<ParentMessage[]> {
  const query = params?.saved ? '?saved=true' : ''
  return request(`/api/parent-messages${query}`)
}

export type DraftMessageInput = {
  startingAction: StartingAction
  incidentSummary?: string
  receivedMessage?: string
  contextNotes?: string
  existingDraft?: string
  recipientType?: string
  purpose?: string
  format?: string
  tone: ParentMessageTone
}

export function draftParentMessage(input: DraftMessageInput): Promise<ParentMessage> {
  return request('/api/parent-messages', { method: 'POST', body: JSON.stringify(input) })
}

export function sendParentMessageChat(id: string, message: string): Promise<ParentMessage> {
  return request(`/api/parent-messages/${id}/chat`, { method: 'POST', body: JSON.stringify({ message }) })
}

export function setParentMessageSaved(id: string, saved: boolean): Promise<ParentMessage> {
  return request(`/api/parent-messages/${id}`, { method: 'PATCH', body: JSON.stringify({ saved }) })
}

export function renameParentMessage(id: string, title: string): Promise<ParentMessage> {
  return request(`/api/parent-messages/${id}`, { method: 'PATCH', body: JSON.stringify({ title }) })
}

export function deleteParentMessage(id: string): Promise<void> {
  return request(`/api/parent-messages/${id}`, { method: 'DELETE' })
}

export function getSharedAttempt(token: string): Promise<SharedAttempt> {
  return request(`/api/share/attempt/${token}`)
}

export function getSharedDebrief(token: string): Promise<SharedDebrief> {
  return request(`/api/share/debrief/${token}`)
}

export function getSharedLessonPlan(token: string): Promise<SharedLessonPlan> {
  return request(`/api/share/lesson-plan/${token}`)
}

export function getSharedConversationPrep(token: string): Promise<SharedConversationPrep> {
  return request(`/api/share/conversation-prep/${token}`)
}

export function getConversationPreps(params?: { saved?: boolean; source?: ConversationPrepSource }): Promise<ConversationPrep[]> {
  const query = new URLSearchParams()
  if (params?.saved) query.set('saved', 'true')
  if (params?.source) query.set('source', params.source)
  const qs = query.toString()
  return request(`/api/conversation-prep${qs ? `?${qs}` : ''}`)
}

export type SubmitConversationPrepInput = {
  situationText: string
  responseText: string
  source: ConversationPrepSource
  category?: string
  gradeBand?: string
  personType?: string
  difficulty?: string
  reviewMode?: string
}

export function submitConversationPrep(input: SubmitConversationPrepInput): Promise<ConversationPrep> {
  return request('/api/conversation-prep', { method: 'POST', body: JSON.stringify(input) })
}

export function sendConversationPrepChat(id: string, message: string): Promise<ConversationPrep> {
  return request(`/api/conversation-prep/${id}/chat`, { method: 'POST', body: JSON.stringify({ message }) })
}

export function generateConversationScenario(input: {
  category: string
  gradeBand?: string
  personType?: string
  difficulty?: string
}): Promise<{ situationText: string; gradeBand: string }> {
  return request('/api/conversation-prep/generate-scenario', { method: 'POST', body: JSON.stringify(input) })
}

export function setConversationPrepSaved(id: string, saved: boolean): Promise<ConversationPrep> {
  return request(`/api/conversation-prep/${id}`, { method: 'PATCH', body: JSON.stringify({ saved }) })
}

export function renameConversationPrep(id: string, title: string): Promise<ConversationPrep> {
  return request(`/api/conversation-prep/${id}`, { method: 'PATCH', body: JSON.stringify({ title }) })
}

export function deleteConversationPrep(id: string): Promise<void> {
  return request(`/api/conversation-prep/${id}`, { method: 'DELETE' })
}

export function shareConversationPrep(id: string): Promise<{ shareToken: string }> {
  return request(`/api/conversation-prep/${id}/share`, { method: 'POST' })
}

export type SubmitConversationPlanInput = {
  situationText: string
  recipientType?: string
  meetingType?: string
  attendees?: string
  desiredOutcome?: string
  concerns?: string
  background?: string
  meetingFormat?: string
}

export function getConversationPlans(params?: { saved?: boolean }): Promise<ConversationPlan[]> {
  const query = params?.saved ? '?saved=true' : ''
  return request(`/api/conversation-plans${query}`)
}

export function submitConversationPlan(input: SubmitConversationPlanInput): Promise<ConversationPlan> {
  return request('/api/conversation-plans', { method: 'POST', body: JSON.stringify(input) })
}

/// `mode: 'rehearse'` puts Coach in character as the other person, judging each
/// reply against this plan's own boundaries and phrases-to-avoid. Same thread as
/// the revision chat on purpose — preparing and rehearsing are one session.
export function sendConversationPlanChat(
  id: string,
  message: string,
  mode?: 'rehearse',
): Promise<ConversationPlan> {
  return request(`/api/conversation-plans/${id}/chat`, {
    method: 'POST',
    body: JSON.stringify(mode ? { message, mode } : { message }),
  })
}

export function setConversationPlanSaved(id: string, saved: boolean): Promise<ConversationPlan> {
  return request(`/api/conversation-plans/${id}`, { method: 'PATCH', body: JSON.stringify({ saved }) })
}

export function renameConversationPlan(id: string, title: string): Promise<ConversationPlan> {
  return request(`/api/conversation-plans/${id}`, { method: 'PATCH', body: JSON.stringify({ title }) })
}

export function deleteConversationPlan(id: string): Promise<void> {
  return request(`/api/conversation-plans/${id}`, { method: 'DELETE' })
}

export function getAssignmentCoachSessions(params?: { saved?: boolean }): Promise<AssignmentCoachSession[]> {
  const query = params?.saved ? '?saved=true' : ''
  return request(`/api/assignment-coach${query}`)
}

export function getAssignmentCoachSession(id: string): Promise<AssignmentCoachSession> {
  return request(`/api/assignment-coach/${id}`)
}

// Grade level, subject, assignment type, estimated time, and objective are
// no longer sent here — Wivoza detects them from originalText itself in
// the same call that produces the review/redesign. aiUseLevel is the one
// real exception: it's a policy choice, not a fact to infer.
export function startAssignmentCoach(input: {
  mode: 'review' | 'redesign_ai'
  aiUseLevel?: AssignmentAiUseLevel
  letWivozaChooseAiUseLevel?: boolean
  originalText: string
  extraNote?: string
}): Promise<AssignmentCoachSession> {
  return request('/api/assignment-coach', { method: 'POST', body: JSON.stringify(input) })
}

// Answers the one optional clarifying question from the initial analysis —
// never blocks the review/redesign, which is always already showing.
export function refineAssignmentCoach(id: string, answer: string): Promise<AssignmentCoachSession> {
  return request(`/api/assignment-coach/${id}/refine`, { method: 'POST', body: JSON.stringify({ answer }) })
}

export function sendAssignmentCoachChat(id: string, message: string): Promise<AssignmentCoachSession> {
  return request(`/api/assignment-coach/${id}/chat`, { method: 'POST', body: JSON.stringify({ message }) })
}

export function reviewAssignmentCoach(id: string): Promise<AssignmentCoachSession> {
  return request(`/api/assignment-coach/${id}/review`, { method: 'POST' })
}

export function reviseAssignmentCoach(id: string): Promise<AssignmentCoachSession & { revisionSummary?: string[] }> {
  return request(`/api/assignment-coach/${id}/revise`, { method: 'POST' })
}

export type ExportImage = { url: string; width: number; height: number; credit: string; original?: boolean }
export type ExportDocBlock =
  | { type: 'heading'; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'bullets'; items: string[] }
  | { type: 'numbered'; items: string[] }
  | { type: 'callout'; label: string; text: string }
  | { type: 'image'; image: ExportImage }
export type ExportDoc = { title: string; subtitle: string | null; blocks: ExportDocBlock[] }

export type ExportSlideLayout = 'title' | 'cards' | 'split' | 'keyterm' | 'prompt' | 'steps' | 'compare' | 'visual'
export type ExportSlide = {
  title: string
  bullets: string[]
  notes: string | null
  layout: ExportSlideLayout
  icon: string | null
  visual: string | null
  imageQuery: string | null
  // A real, openly licensed picture found for a 'visual' slide.
  image: ExportImage | null
  sourceSlide: number | null
}

export type ExportTheme = 'wivoza' | 'history' | 'science' | 'math' | 'ela' | 'arts' | 'early' | 'wellness'
export type ExportDeck = { theme: ExportTheme; variant: number; slides: ExportSlide[]; changes: string[] }

export type ExportKind = 'document' | 'slides'
export type ExportFormat = 'docx' | 'pdf' | 'pptx'

// Step 1: Claude lays `text` out as a document or slide deck to preview. With
// the teacher's original file attached, its own pictures are carried into the
// layout — read for this one request and never stored.
export function getExportPreview(id: string, kind: 'document', text: string, originalFile?: File | null): Promise<{ kind: 'document'; model: ExportDoc }>
export function getExportPreview(id: string, kind: 'slides', text: string, originalFile?: File | null): Promise<{ kind: 'slides'; model: ExportDeck }>
export async function getExportPreview(id: string, kind: ExportKind, text: string, originalFile?: File | null) {
  if (!originalFile) return request(`/api/assignment-coach/${id}/export-preview`, { method: 'POST', body: JSON.stringify({ kind, text }) })
  const formData = new FormData()
  formData.append('kind', kind)
  formData.append('text', text)
  formData.append('file', originalFile)
  const res = await fetch(`${API_BASE_URL}/api/assignment-coach/${id}/export-preview`, {
    method: 'POST',
    credentials: 'include',
    body: formData,
  })
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    throw apiError(body?.error ?? `Request failed with status ${res.status}`, res.status)
  }
  return res.json()
}

// Step 2: render the previewed model to a real file and save it. No Claude
// call, so downloading several formats from one preview is free.
export async function downloadExportFile(format: ExportFormat, model: ExportDoc | ExportDeck): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/api/assignment-coach/export-file`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ format, model }),
  })
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    throw apiError(body?.error ?? `Request failed with status ${res.status}`, res.status)
  }
  const url = URL.createObjectURL(await res.blob())
  const link = document.createElement('a')
  link.href = url
  link.download = format === 'pptx' ? 'wivoza-slides.pptx' : `wivoza-assignment.${format}`
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

// Builds an improved, themed deck from a saved presentation review (applying
// every recommendation). Preview it, then download through downloadExportFile.
export async function generatePresentation(planId: string, originalFile?: File): Promise<{ kind: 'slides'; model: ExportDeck }> {
  if (!originalFile) return request(`/api/lesson-plans/${planId}/presentation-generate`, { method: 'POST' })
  // With the teacher's original file attached, their own pictures are copied
  // into the new deck. It's read for this one request and never stored.
  const formData = new FormData()
  formData.append('file', originalFile)
  const res = await fetch(`${API_BASE_URL}/api/lesson-plans/${planId}/presentation-generate`, {
    method: 'POST',
    credentials: 'include',
    body: formData,
  })
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    throw apiError(body?.error ?? `Request failed with status ${res.status}`, res.status)
  }
  return res.json()
}

// Builds a classroom-ready lesson deck from a plan and its delivery coaching.
export function generateLessonDeck(planId: string): Promise<{ kind: 'slides'; model: ExportDeck }> {
  return request(`/api/lesson-plans/${planId}/lesson-deck`, { method: 'POST' })
}

export function runAiResistant(id: string): Promise<AssignmentCoachSession> {
  return request(`/api/assignment-coach/${id}/ai-resistant`, { method: 'POST' })
}

// Multipart upload for the "Upload a file" intake path — same convention
// as analyzeDemoClip: bypasses the JSON-only request() helper.
export async function extractAssignmentText(file: File): Promise<{ text: string }> {
  const formData = new FormData()
  formData.append('file', file)
  const res = await fetch(`${API_BASE_URL}/api/assignment-coach/extract-text`, {
    method: 'POST',
    credentials: 'include',
    body: formData,
  })
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    throw new Error(body?.error ?? messageForStatus(res.status))
  }
  return res.json()
}

export function updateAssignmentCoachSession(
  id: string,
  data: {
    saved?: boolean
    title?: string
    liveAssignmentText?: string
    status?: 'draft' | 'completed'
    assignmentType?: AssignmentType
    gradeLevel?: string
    subject?: string
    estimatedTime?: string
  },
): Promise<AssignmentCoachSession> {
  return request(`/api/assignment-coach/${id}`, { method: 'PATCH', body: JSON.stringify(data) })
}

export function deleteAssignmentCoachSession(id: string): Promise<void> {
  return request(`/api/assignment-coach/${id}`, { method: 'DELETE' })
}

export type LessonPlanContext = {
  objective: string
  unitName?: string
  essentialQuestion?: string
  standard?: string
  subject?: string
  gradeLevel?: string
}

/// What Build a Lesson sends. Only one of `objective` and `sourceMaterial`
/// has to carry anything — a teacher who uploaded their worksheet does not
/// have to also type what it is about.
export type BuildLessonRequest = LessonPlanContext & {
  additionalContext?: string
  sourceMaterial?: string
  durationMinutes?: number
  kind: 'full' | 'ideas'
  /** Opening one day of a week as a full lesson. */
  weekPlanId?: string
  weekDay?: number
}

export function getLessonPlans(params?: { saved?: boolean; mode?: LessonPlanMode; includeWeeks?: boolean }): Promise<LessonPlan[]> {
  const query = new URLSearchParams()
  if (params?.saved) query.set('saved', 'true')
  if (params?.mode) query.set('mode', params.mode)
  if (params?.includeWeeks) query.set('includeWeeks', 'true')
  const qs = query.toString()
  return request(`/api/lesson-plans${qs ? `?${qs}` : ''}`)
}

export function getLessonPlan(id: string): Promise<LessonPlan> {
  return request(`/api/lesson-plans/${id}`)
}

export function submitLessonPlanFeedback(context: LessonPlanContext, planText: string): Promise<LessonPlan> {
  return request('/api/lesson-plans/feedback', {
    method: 'POST',
    body: JSON.stringify({ ...context, planText }),
  })
}

export function sendLessonPlanChat(id: string, message: string): Promise<LessonPlan> {
  return request(`/api/lesson-plans/${id}/chat`, { method: 'POST', body: JSON.stringify({ message }) })
}

export function applyLessonPlanRevision(id: string): Promise<LessonPlan> {
  return request(`/api/lesson-plans/${id}/apply-revision`, { method: 'POST' })
}

export function getPresentationFeedback(id: string): Promise<LessonPlan> {
  return request(`/api/lesson-plans/${id}/presentation-feedback`, { method: 'POST' })
}

// Multipart upload, same convention as extractAssignmentText — bypasses
// the JSON-only request() helper.
export async function extractPresentationText(
  file: File,
): Promise<{ text: string; slideCount: number; fileName: string }> {
  const formData = new FormData()
  formData.append('file', file)
  const res = await fetch(`${API_BASE_URL}/api/lesson-plans/extract-presentation`, {
    method: 'POST',
    credentials: 'include',
    body: formData,
  })
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    throw new Error(body?.error ?? `Request failed with status ${res.status}`)
  }
  return res.json()
}

export function submitPresentationReview(data: {
  text: string
  fileName?: string
  slideCount?: number
  gradeLevel?: string
  subject?: string
  objective?: string
}): Promise<LessonPlan> {
  return request('/api/lesson-plans/presentation-review', { method: 'POST', body: JSON.stringify(data) })
}

export function generateLessonPlan(context: BuildLessonRequest): Promise<LessonPlan> {
  return request('/api/lesson-plans/generate', { method: 'POST', body: JSON.stringify(context) })
}

/// Reads uploaded material for what it appears to be about. Suggestions the
/// teacher sees and edits — never applied on their behalf. A failure here
/// comes back as all-nulls rather than an error, because the teacher can
/// always just type the topic.
export function inferLessonContext(text: string): Promise<{
  topic: string | null
  subject: string | null
  gradeLevel: string | null
  followUp: string | null
}> {
  return request('/api/lesson-plans/infer-context', { method: 'POST', body: JSON.stringify({ text }) })
}

export function adaptLessonPlan(id: string, action: LessonAdaptation, targetMinutes?: number): Promise<LessonPlan> {
  return request(`/api/lesson-plans/${id}/adapt`, {
    method: 'POST',
    body: JSON.stringify({ action, ...(targetMinutes ? { targetMinutes } : {}) }),
  })
}

export function applyLessonAdaptation(id: string): Promise<LessonPlan> {
  return request(`/api/lesson-plans/${id}/apply-adaptation`, { method: 'POST' })
}

export function discardLessonAdaptation(id: string): Promise<LessonPlan> {
  return request(`/api/lesson-plans/${id}/discard-adaptation`, { method: 'POST' })
}

/// Back to the lesson as it was first drafted, however many adaptations have
/// been applied since.
export function revertLessonPlan(id: string): Promise<LessonPlan> {
  return request(`/api/lesson-plans/${id}/revert`, { method: 'POST' })
}

/// Puts back the version the most recent applied adaptation replaced.
export function undoLessonAdaptation(id: string): Promise<LessonPlan> {
  return request(`/api/lesson-plans/${id}/undo-adaptation`, { method: 'POST' })
}

export function setLessonPlanSaved(id: string, saved: boolean): Promise<LessonPlan> {
  return request(`/api/lesson-plans/${id}`, { method: 'PATCH', body: JSON.stringify({ saved }) })
}

export function shareLessonPlan(id: string): Promise<{ shareToken: string }> {
  return request(`/api/lesson-plans/${id}/share`, { method: 'POST' })
}

// ---------------------------------------------------------------------------
// Lesson plan formats (a school's or a teacher's own template)
// ---------------------------------------------------------------------------

export type TemplateSectionKind =
  | 'details'
  | 'objective'
  | 'standards'
  | 'essential_question'
  | 'success_criteria'
  | 'vocabulary'
  | 'materials'
  | 'opening'
  | 'instruction'
  | 'guided_practice'
  | 'independent_practice'
  | 'activities'
  | 'closing'
  | 'checks'
  | 'assessment'
  | 'misconceptions'
  | 'differentiation'
  | 'exit_ticket'
  | 'homework'
  | 'other'
  | 'teacher_fills'

/// `scope` matters on a weekly form: 'week' is filled once, 'day' once per day.
export type TemplateSection = { id: string; title: string; kind: TemplateSectionKind; prompt: string | null; scope?: 'week' | 'day' }
export type TemplateCadence = 'daily' | 'weekly'

export type LessonTemplate = {
  id: string
  organizationId: string | null
  userId: string | null
  name: string
  cadence: TemplateCadence
  sections: TemplateSection[]
  sourceFileName: string | null
  isDefault: boolean
  createdAt: string
  updatedAt: string
}

export type LessonTemplates = {
  personal: LessonTemplate[]
  school: LessonTemplate[]
  schoolName: string | null
  canManageSchool: boolean
  defaultId: string | null
}

export type TemplateContent = {
  templateId: string
  templateName: string
  sourceKey: string
  sections: { id: string; title: string; kind: TemplateSectionKind; text: string }[]
}

export type WeekDayName = 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday' | 'Sunday'
export type WeekDay = { label: WeekDayName; minutes: number; note: string | null; objective: string; lessonPlanId?: string | null }
export type LaidOutSection = { id: string; title: string; kind: TemplateSectionKind; text: string }
export type WeekContent = {
  templateId: string | null
  templateName: string
  shared: LaidOutSection[]
  days: { label: WeekDayName; sections: LaidOutSection[] }[]
}
export type WeekPlan = { days: WeekDay[]; content: WeekContent | null }

/// Plan a Week, step one: an objective for each day, saved as a week with
/// nothing filled in yet.
export function startWeekPlan(
  context: Omit<BuildLessonRequest, 'kind' | 'weekPlanId' | 'weekDay'> & { days: { label: WeekDayName; minutes?: number; note?: string }[] },
): Promise<LessonPlan> {
  return request('/api/lesson-plans/week', { method: 'POST', body: JSON.stringify(context) })
}

/// Step two: the week filled in, with the objectives as the teacher left
/// them and, when given, the format to use (a weekly format id or 'wivoza').
export function fillWeekPlan(id: string, data: { objectives?: string[]; choice?: string | null }): Promise<LessonPlan> {
  return request(`/api/lesson-plans/${id}/week/fill`, { method: 'POST', body: JSON.stringify(data) })
}

// ---------------------------------------------------------------------------
// Canvas (LTI 1.3)
// ---------------------------------------------------------------------------

/// A Canvas launch waiting for the signed-in teacher to confirm it is them.
/// `school`: "member" (already in the LMS's school on Wivoza), "offer" (may
/// join it while connecting), "other" (in a different school; nothing offered).
export type LtiPending = { canvasName: string; lmsName?: string; schoolName: string; nameInCanvas: string | null; school?: 'member' | 'offer' | 'other' }

export function getLtiPending(token: string): Promise<LtiPending> {
  return request(`/api/lti/pending?token=${encodeURIComponent(token)}`)
}

export function connectLti(token: string, joinSchool = false): Promise<{ ok: true; canvasName: string; joinedSchool?: boolean; schoolName?: string | null }> {
  return request('/api/lti/connect', { method: 'POST', body: JSON.stringify({ token, joinSchool }) })
}

export type CanvasEnvironment = 'production' | 'beta' | 'test'
export type LmsKind = 'canvas' | 'schoology' | 'brightspace' | 'moodle' | 'blackboard'
export type CanvasInstall = {
  id: string
  name: string
  /** Older rows, from before other LMSs, have no lms and are Canvas. */
  lms?: LmsKind
  environment: string
  clientId: string
  deploymentId?: string | null
  createdAt: string
  connectedTeachers: number
  // Send to Canvas's half: the school's Canvas address and its API key. The
  // key's secret never comes back; sendReady says whether one is set.
  canvasUrl?: string | null
  apiClientId?: string | null
  sendReady?: boolean
  sendingTeachers?: number
}

export type LmsInstalls = {
  configUrl: string
  oauthRedirectUri?: string
  /** What an LMS admin types into an LMS that has no configuration URL. */
  toolUrls?: { login: string; launch: string; jwks: string; domain: string }
  /** Wivoza's own app in Schoology and Blackboard; null until it is registered. */
  vendorApps?: { schoology: string | null; blackboard: string | null }
  platforms: CanvasInstall[]
}

export function getCanvasInstalls(): Promise<LmsInstalls> {
  return request('/api/lti/platforms')
}

export function setCanvasApiKey(id: string, data: { canvasUrl: string; apiClientId: string; apiClientSecret?: string }): Promise<{ ok: true }> {
  return request(`/api/lti/platforms/${id}`, { method: 'PATCH', body: JSON.stringify(data) })
}

// Send to Canvas: a plan as a page in one of the teacher's Canvas courses.
/// available: the school can send to Canvas. connected: this teacher has
/// allowed Wivoza to add pages. linked: Canvas opens Wivoza signed in.
export type CanvasStatus = { available: boolean; connected: boolean; linked?: boolean; canvasName: string | null; lms?: LmsKind | null }

/// Undoes both: Canvas stops signing them in, and Wivoza loses (and revokes
/// in Canvas) its permission to add pages. Pages already sent stay.
export async function disconnectCanvas(): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/api/canvas/connection`, { method: 'DELETE', credentials: 'include' })
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    throw apiError(body?.error ?? messageForStatus(res.status), res.status)
  }
}
export type CanvasCourse = { id: string; name: string; courseCode: string | null }

export function getCanvasStatus(): Promise<CanvasStatus> {
  return request('/api/canvas/status')
}

/// Opened in a pop-up: Canvas's own screen where the teacher allows Wivoza.
export const CANVAS_CONNECT_URL = `${API_BASE_URL}/api/canvas/oauth/start`

export function getCanvasCourses(): Promise<CanvasCourse[]> {
  return request('/api/canvas/courses')
}

export function getCanvasModules(courseId: string): Promise<{ id: string; name: string }[]> {
  return request(`/api/canvas/courses/${encodeURIComponent(courseId)}/modules`)
}

export function sendToCanvas(data: {
  planId: string
  courseId: string
  moduleId?: string | null
  title: string
  published: boolean
  useFormat: boolean
}): Promise<{ pageUrl: string; addedToModule: boolean; published: boolean }> {
  return request('/api/canvas/send', { method: 'POST', body: JSON.stringify(data) })
}

export function addCanvasInstall(data: {
  lms?: LmsKind
  clientId?: string
  name?: string
  environment?: CanvasEnvironment
  deploymentId?: string
  issuer?: string
  authUrl?: string
  jwksUrl?: string
}): Promise<CanvasInstall> {
  return request('/api/lti/platforms', { method: 'POST', body: JSON.stringify(data) })
}

export async function removeCanvasInstall(id: string): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/api/lti/platforms/${id}`, { method: 'DELETE', credentials: 'include' })
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    throw apiError(body?.error ?? messageForStatus(res.status), res.status)
  }
}

/// What Wivoza read from an uploaded form. Nothing is saved until it is
/// checked and passed to createLessonTemplate.
export type ReadTemplate = {
  name: string | null
  cadence: TemplateCadence
  sections: TemplateSection[]
  note: string | null
  sourceFileName: string
}

export function getLessonTemplates(): Promise<LessonTemplates> {
  return request('/api/lesson-templates')
}

export async function readLessonTemplate(file: File): Promise<ReadTemplate> {
  const formData = new FormData()
  formData.append('file', await preparePlanFile(file))
  const res = await fetch(`${API_BASE_URL}/api/lesson-templates/read`, {
    method: 'POST',
    credentials: 'include',
    body: formData,
  })
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    throw apiError(body?.error ?? messageForStatus(res.status), res.status)
  }
  return res.json()
}

export function createLessonTemplate(data: {
  scope: 'school' | 'personal'
  name: string
  cadence: TemplateCadence
  sections: TemplateSection[]
  sourceFileName?: string | null
}): Promise<LessonTemplate> {
  return request('/api/lesson-templates', { method: 'POST', body: JSON.stringify(data) })
}

export function updateLessonTemplate(
  id: string,
  data: Partial<{ name: string; cadence: TemplateCadence; sections: TemplateSection[]; isDefault: boolean }>,
): Promise<LessonTemplate> {
  return request(`/api/lesson-templates/${id}`, { method: 'PATCH', body: JSON.stringify(data) })
}

export async function deleteLessonTemplate(id: string): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/api/lesson-templates/${id}`, { method: 'DELETE', credentials: 'include' })
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    throw apiError(body?.error ?? messageForStatus(res.status), res.status)
  }
}

/// The lesson laid out in its format. Pass `choice` to change the format
/// (a template id, 'wivoza', or null for the default); leave it out to just
/// get the current layout, which is free when nothing has changed.
export function layoutLessonPlan(
  id: string,
  choice?: string | null,
): Promise<{ plan: LessonPlan; appliedTemplateId: string | null }> {
  return request(`/api/lesson-plans/${id}/layout`, {
    method: 'POST',
    body: JSON.stringify(choice === undefined ? {} : { choice }),
  })
}

export function getAudioSessions(): Promise<AudioSession[]> {
  return request('/api/audio-sessions')
}

export function getAudioSession(id: string): Promise<AudioSessionWithSegments> {
  return request(`/api/audio-sessions/${id}`)
}

export function createAudioSession(data: {
  teacherName?: string
  classSubject?: string
  period?: string
  gradeLevel?: string
  sessionDate?: string
  consentConfirmed: boolean
}): Promise<AudioSession> {
  return request('/api/audio-sessions', { method: 'POST', body: JSON.stringify(data) })
}

export function updateAudioSession(
  id: string,
  data: Partial<{
    teacherName: string
    classSubject: string
    period: string
    gradeLevel: string
    sessionDate: string
    status: AudioSessionStatus
    strengths: string
    growthAreas: string
    nextStep: string
    followUpDate: string | null
    phases: AudioPhase[]
    durationSec: number
    /// A Try next time item's id; null goes back to the suggested focus.
    focusItemId: string | null
  }>,
): Promise<AudioSession> {
  return request(`/api/audio-sessions/${id}`, { method: 'PATCH', body: JSON.stringify(data) })
}

// Uses fetch directly rather than the JSON-only request() helper, since it
// needs to send FormData (the recorded audio blob), not a JSON body.
/// Hands the audio over and returns as soon as the server has it. Deepgram
/// takes roughly 0.15x the recording's length — eight minutes for a fifty
/// minute class — and the teacher is not made to watch that: the session goes
/// on transcribing server-side and the list row reports it.
///
/// `durationSec` is sent so the row can draw a progress estimate on a device
/// that never did the recording.
export async function startTranscription(
  id: string,
  audioBlob: Blob,
  durationSec: number,
  /// One averaged level per second of recording. NOT audio — a 1Hz amplitude
  /// curve cannot be turned back into speech — and the only thing that can
  /// tell a room that settles when asked from one that does not, since
  /// diarization resolves crosstalk away before the transcript is written.
  /// Omitted when the device could not measure its own input.
  levelTrace?: number[],
): Promise<void> {
  const formData = new FormData()
  formData.append('audio', audioBlob, 'session-audio')
  formData.append('mode', 'async')
  formData.append('durationSec', String(Math.round(durationSec)))
  if (levelTrace && levelTrace.length > 0) {
    formData.append('levelTrace', JSON.stringify(levelTrace.map((v) => Math.round(v * 100) / 100)))
  }
  const res = await fetch(`${API_BASE_URL}/api/audio-sessions/${id}/transcribe`, {
    method: 'POST',
    credentials: 'include',
    body: formData,
  })
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    throw new Error(body?.error ?? `Request failed with status ${res.status}`)
  }
}

/// The speaker cards, once transcription has finished. Separate from the
/// upload now that the upload no longer waits around to return them.
export function getSpeakerSamples(id: string): Promise<{ speakers: SpeakerSample[] }> {
  return request(`/api/audio-sessions/${id}/speakers`)
}

/// Tags the speakers and leaves the analysis running server-side: the row
/// goes to `analyzing` and this answers 202, because the two transcript reads
/// behind it are long enough on a full class period to outlast the request.
/// Poll `getAudioSession` until the status moves off `analyzing`. Voices in
/// `videoSpeakerTags` were a video playing, and are left out of the lesson.
export function tagSpeakers(id: string, rawSpeakerTags: string[], videoSpeakerTags: string[] = []): Promise<{ status: string }> {
  return request(`/api/audio-sessions/${id}/tag-speaker`, {
    method: 'POST',
    body: JSON.stringify({ rawSpeakerTags, videoSpeakerTags, mode: 'async' }),
  })
}

export function deleteAudioSession(id: string): Promise<{ status: string }> {
  return request(`/api/audio-sessions/${id}`, { method: 'DELETE' })
}

export type ReflectChatErrorKind = 'locked' | 'turn_cap' | 'daily_limit' | 'other'

export async function sendReflectMessage(
  id: string,
  // `spoken` tells the coach it is being heard rather than read, which changes
  // how it writes: one or two sentences, one question, no lists.
  data: { message?: string; context: string[]; spoken?: boolean },
): Promise<AudioSession> {
  const res = await fetch(`${API_BASE_URL}/api/audio-sessions/${id}/reflect-chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(data),
  })
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    const kind: ReflectChatErrorKind =
      res.status === 403 ? 'locked' : res.status === 409 ? 'turn_cap' : res.status === 429 ? 'daily_limit' : 'other'
    throw Object.assign(new Error(body?.error ?? `Request failed with status ${res.status}`), { kind })
  }
  return res.json()
}

/// The same turn, streamed: each sentence arrives as Coach writes it, so the
/// teacher reads the first line while the rest is still being written instead
/// of watching a ring until the whole reply exists. Talk It Through has worked
/// this way for a while; Reflect sat behind one blocking request.
export async function streamReflectMessage(
  id: string,
  data: { message?: string; context: string[]; spoken?: boolean },
  onSentence: (sentence: string) => void,
  signal?: AbortSignal,
): Promise<AudioSession> {
  const res = await fetch(`${API_BASE_URL}/api/audio-sessions/${id}/reflect-chat/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(data),
    signal,
  })
  // Turn cap, locked report and the daily limit are all rejected before the
  // stream starts, so they still arrive as status codes the caller can act on.
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    const kind: ReflectChatErrorKind =
      res.status === 403 ? 'locked' : res.status === 409 ? 'turn_cap' : res.status === 429 ? 'daily_limit' : 'other'
    throw Object.assign(new Error(body?.error ?? `Request failed with status ${res.status}`), { kind })
  }
  if (!res.body) throw Object.assign(new Error('Could not reach your coach. Please try again.'), { kind: 'other' })

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let session: AudioSession | null = null

  // Newline-delimited frames, and a chunk can split one anywhere, so only
  // whole lines are parsed and the remainder carries to the next read.
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    let newline: number
    while ((newline = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, newline).trim()
      buffer = buffer.slice(newline + 1)
      if (!line) continue
      const frame = JSON.parse(line) as
        | { type: 'sentence'; text: string }
        | { type: 'done'; session: AudioSession }
        | { type: 'error'; error: string }
      if (frame.type === 'sentence') onSentence(frame.text)
      else if (frame.type === 'done') session = frame.session
      else throw Object.assign(new Error(frame.error), { kind: 'other' as ReflectChatErrorKind })
    }
  }

  if (!session) throw Object.assign(new Error('Could not reach your coach. Please try again.'), { kind: 'other' })
  return session
}

export function summarizeReflectConversation(
  id: string,
): Promise<{ strengths: string | null; growthAreas: string | null; nextStep: string | null }> {
  return request(`/api/audio-sessions/${id}/reflect-summary`, { method: 'POST' })
}

export function generateContentNotes(id: string): Promise<AudioSession> {
  return request(`/api/audio-sessions/${id}/content-notes`, { method: 'POST' })
}

export function generateRubricLens(id: string): Promise<AudioSessionWithSegments> {
  return request(`/api/audio-sessions/${id}/rubric-lens`, { method: 'POST' })
}

// Self Evaluation sharing with the supervisor a superadmin assigned.
export type SelfEvalFeedback = { text: string; fromName: string | null; at: string | null }

export type SelfEvalShareState = {
  supervisorName: string | null
  sharedAt: string | null
  /** The supervisor's written feedback; stays the teacher's after sharing stops. */
  feedback?: SelfEvalFeedback | null
}

export function getSelfEvalShare(id: string): Promise<SelfEvalShareState> {
  return request(`/api/audio-sessions/${id}/self-eval/share`)
}

/** Sharing sends the report the preview showed: pass the same choices. */
export function setSelfEvalShare(id: string, share: boolean, choices?: SelfEvalReportChoices): Promise<SelfEvalShareState> {
  return request(`/api/audio-sessions/${id}/self-eval/share`, {
    method: 'POST',
    body: JSON.stringify(share && choices ? { share, previewed: true, ...choices } : { share }),
  })
}

export function previewSelfEvalReport(
  id: string,
): Promise<{ supervisorName: string | null; report: SharedSelfEvalReport; aboutError: string | null }> {
  return request(`/api/audio-sessions/${id}/self-eval/preview`, { method: 'POST', body: '{}' })
}

/** The teacher's own wording for About This Lesson; empty has it written again. */
export function saveSelfEvalAbout(id: string, text: string): Promise<{ ok: true }> {
  return request(`/api/audio-sessions/${id}/self-eval/about`, { method: 'PUT', body: JSON.stringify({ text }) })
}

export async function attachSelfEvalPlan(
  id: string,
  from: { file: File } | { text: string } | { lessonPlanId: string },
): Promise<AudioSessionWithSegments> {
  if (!('file' in from)) return request(`/api/audio-sessions/${id}/self-eval/plan`, { method: 'POST', body: JSON.stringify(from) })
  const formData = new FormData()
  formData.append('file', await preparePlanFile(from.file))
  const res = await fetch(`${API_BASE_URL}/api/audio-sessions/${id}/self-eval/plan`, { method: 'POST', credentials: 'include', body: formData })
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    throw apiError(body?.error ?? messageForStatus(res.status), res.status)
  }
  return res.json()
}

export function removeSelfEvalPlan(id: string): Promise<AudioSessionWithSegments> {
  return request(`/api/audio-sessions/${id}/self-eval/plan`, { method: 'DELETE' })
}

export type SharedSelfEvalSummary = {
  sessionId: string
  teacherId: string
  teacherName: string
  lessonTitle: string
  classSubject: string | null
  period: string | null
  gradeLevel: string | null
  sessionDate: string
  sharedAt: string
  /** awaiting = no feedback from me since the teacher last shared it. */
  status: 'awaiting' | 'replied'
  /** Shared (or shared again) since I last opened it. */
  isNew?: boolean
  /** My own Reviewed checkmark. */
  reviewed?: boolean
}

export type SharedSelfEvalDetail = SharedSelfEvalSummary & {
  report: SharedSelfEvalReport
  feedback: string | null
  feedbackAt: string | null
}

export type SupervisedTeacher = {
  teacherId: string
  teacherName: string
  subjects: string[]
  gradeLevels: string[]
  shares: SharedSelfEvalSummary[]
}

export type SelfEvalReportComponent = {
  code: string
  name: string
  domain: string
  levels: Record<'1' | '2' | '3' | '4', number>
  notEnough: number
  notes: number
}

export type SelfEvalReport = {
  teacherId: string | null
  activity: { shared: number; awaiting: number; replied: number }
  components: SelfEvalReportComponent[]
  lessons: { sessionId: string; lessonTitle: string; sessionDate: string; teacherName: string; levels: Record<string, number | null> }[]
}

export function getSharedSelfEvals(): Promise<SharedSelfEvalSummary[]> {
  return request('/api/self-eval-shares')
}

/** One component of a shared lesson, with the first piece of evidence behind its level. */
export type WorkspaceComponent = {
  code: string
  name: string
  domain: string
  level: 1 | 2 | 3 | 4 | null
  evidence: { text: string; timestampSec: number | null; source: 'recording' | 'plan'; ref: string | null } | null
}
export type WorkspaceShare = SharedSelfEvalSummary & {
  /** Domain 1 is included (the teacher attached a plan). */
  hasPlanning: boolean
  /** My own feedback, if I wrote any. */
  feedback: string | null
  feedbackAt: string | null
  components: WorkspaceComponent[]
  notes: (AudioContentNote & { code: string | null })[]
}
export type SupervisorWorkspace = {
  teachers: Omit<SupervisedTeacher, 'shares'>[]
  shares: WorkspaceShare[]
}

// ---- Observations (routes/observations.ts) ----

export type ObservationStatus = 'recording' | 'transcribing' | 'transcribed' | 'no_recording' | 'pending' | 'generating' | 'draft' | 'failed' | 'sent'
  /** Finished without sending: the teacher isn't in Wivoza (2026-12-08). */
  | 'finished'
export type ObservationNote = { id?: string; atSec: number; text: string; code: string | null }
export type ObservationEvidenceMoment = { kind: string; timestampSec: number; text: string }
export type ObservationComponent = {
  code: string
  name: string
  domain: string
  /** 1-4 on Danielson; 1 to the scale's length on a school's own rubric. */
  suggestedLevel: number | null
  level: number | null
  reason: string
  observed: { question: string; answer: string } | null
  notes: ObservationNote[]
  recording: ObservationEvidenceMoment[]
  disagreement: string | null
  nextStep: string | null
  /** The Content Specialist notes the comment draws on. */
  contentNotes?: { label: string; text: string }[]
}
export type ObservationReport = {
  version: 1
  generatedAt: string
  frameworkName: string
  about: string
  planVsLesson: string | null
  planning: PlanningComponent[] | null
  components: ObservationComponent[]
  comments: string | null
  /** The closing paragraph: the whole evaluation and its final scoring. */
  overall?: string | null
  /** One combined note per component (its reason), written to the teacher. */
  combined?: boolean
  /** Domain 4, filled in by the supervisor only; missing on older drafts. */
  professional?: ObservationProfessional[]
  /** The school's own rubric's levels, lowest first; missing = Danielson's four. */
  scale?: RubricScaleLevel[]
  recordingMissing: boolean
  /** Codes whose level the observer confirmed; a draft can't be sent until every rated one is. */
  confirmed?: string[]
}
/** Rated items whose level the observer hasn't confirmed. Mirrors unconfirmedCodes on the server. */
export function unconfirmedCodes(report: Pick<ObservationReport, 'components' | 'planning' | 'confirmed'>): string[] {
  const done = new Set(report.confirmed ?? [])
  return [...(report.planning ?? []), ...report.components].filter((c) => c.level != null && !done.has(c.code)).map((c) => c.code)
}
export type ObservationProfessional = { code: string; name: string; domain: string; level: number | null; reason: string }
/** Domain 4 as a draft starts it: Wivoza never rates or writes these. */
export const PROFESSIONAL_DOMAIN = 'Domain 4: Principled Teaching'
export function professionalDefaults(): ObservationProfessional[] {
  return [
    ['4a', 'Engaging in Reflective Practice'],
    ['4b', 'Documenting Student Progress'],
    ['4c', 'Engaging Families and Communities'],
    ['4d', 'Contributing to School Community and Culture'],
    ['4e', 'Growing and Developing Professionally'],
    ['4f', 'Acting in Service of Students'],
  ].map(([code, name]) => ({ code, name, domain: PROFESSIONAL_DOMAIN, level: null, reason: '' }))
}
export type ObservationSummary = {
  id: string
  teacherId: string | null
  teacherName: string
  lessonTitle: string | null
  subject: string | null
  gradeLevel: string | null
  observedAt: string
  durationSec: number | null
  status: ObservationStatus
  sentAt: string | null
  /** Being recorded on some device right now (the list only): Record is locked elsewhere. */
  recordingNow?: boolean
  /** The list only: what's really next when the status alone would mislead
   *  (server observationStep). */
  step?: 'not_recorded' | 'processing' | 'pick_voice' | 'add_answers' | null
}
export type Observation = ObservationSummary & {
  failureReason: string | null
  answers: Record<string, string> | null
  notes: ObservationNote[] | null
  closingNote: string | null
  answeredAt: string | null
  hasRecording: boolean
  /** The recording as a lesson (Summary, Insights, Content Specialist), and
   *  where its transcription and analysis are: transcribing, tagging (pick the
   *  teacher's voice), analyzing, analyzed, failed. */
  sessionId: string | null
  sessionStatus: string | null
  plan: { label: string; sections: number } | null
  /** The school's own rubric as it stood when this observation started; null = Danielson. */
  rubric?: ObservationRubric | null
  report: ObservationReport | null
}
export type ReceivedObservation = ObservationSummary & { observerName: string; report?: ObservationReport; hasLesson?: boolean }
export type ObservableTeacher = { id: string; name: string; email: string; subject: string | null; gradeLevel: string | null; mine: boolean }

export function getObservations(): Promise<ObservationSummary[]> {
  return request('/api/observations')
}
export function getObservation(id: string): Promise<Observation> {
  return request(`/api/observations/${id}`)
}
export function findObservableTeachers(q: string): Promise<ObservableTeacher[]> {
  return request(`/api/observations/teachers${q ? `?q=${encodeURIComponent(q)}` : ''}`)
}
export function createObservation(data: { teacherId?: string | null; teacherName?: string; lessonTitle?: string; subject?: string; gradeLevel?: string; force?: boolean }): Promise<Observation> {
  return request('/api/observations', { method: 'POST', body: JSON.stringify(data) })
}
export function updateObservation(
  id: string,
  data: { teacherId?: string | null; teacherName?: string; lessonTitle?: string | null; subject?: string | null; gradeLevel?: string | null; observedAt?: string; recording?: boolean; takeOver?: boolean },
): Promise<Observation> {
  return request(`/api/observations/${id}`, { method: 'PATCH', body: JSON.stringify(data) })
}
/** Hands the recording over; the server transcribes it while the questions are answered. */
export async function uploadObservationAudio(id: string, audio: Blob, durationSec: number): Promise<void> {
  const form = new FormData()
  form.append('audio', audio, 'observation-audio')
  form.append('durationSec', String(Math.round(durationSec)))
  const res = await fetch(`${API_BASE_URL}/api/observations/${id}/audio`, { method: 'POST', credentials: 'include', body: form })
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    throw apiError(body?.error ?? messageForStatus(res.status), res.status)
  }
}
export async function attachObservationPlan(id: string, plan: { file?: File; text?: string }): Promise<Observation> {
  if (plan.file) {
    const form = new FormData()
    form.append('file', await preparePlanFile(plan.file))
    const res = await fetch(`${API_BASE_URL}/api/observations/${id}/plan`, { method: 'POST', credentials: 'include', body: form })
    const body = await res.json().catch(() => null)
    if (!res.ok) throw apiError(body?.error ?? messageForStatus(res.status), res.status)
    return body
  }
  return request(`/api/observations/${id}/plan`, { method: 'POST', body: JSON.stringify({ text: plan.text ?? '' }) })
}
export function removeObservationPlan(id: string): Promise<Observation> {
  return request(`/api/observations/${id}/plan`, { method: 'DELETE' })
}
export function submitObservationAnswers(
  id: string,
  data: { answers: Record<string, string>; notes?: ObservationNote[]; closingNote: string; recording?: boolean },
): Promise<Observation> {
  return request(`/api/observations/${id}/answers`, { method: 'POST', body: JSON.stringify(data) })
}
/** One note, saved at once so every device shows it; its time is counted from when recording started. */
export function addObservationNote(id: string, note: { text: string; code: string | null }): Promise<{ notes: ObservationNote[] }> {
  return request(`/api/observations/${id}/notes`, { method: 'POST', body: JSON.stringify(note) })
}
export function removeObservationNote(id: string, noteId: string): Promise<{ notes: ObservationNote[] }> {
  return request(`/api/observations/${id}/notes/${noteId}`, { method: 'DELETE' })
}
export function regenerateObservation(id: string): Promise<Observation> {
  return request(`/api/observations/${id}/generate`, { method: 'POST' })
}
export function saveObservationReport(
  id: string,
  data: { levels?: Record<string, number | null>; reasons?: Record<string, string>; confirm?: string[]; comments?: string; overall?: string },
): Promise<Observation> {
  return request(`/api/observations/${id}/report`, { method: 'PUT', body: JSON.stringify(data) })
}
/** The closing paragraph written again from the draft's current levels and comments. */
export function rewriteObservationOverall(id: string): Promise<Observation> {
  return request(`/api/observations/${id}/overall`, { method: 'POST' })
}
export function sendObservation(id: string): Promise<Observation> {
  return request(`/api/observations/${id}/send`, { method: 'POST' })
}
/** Finish without sending, for a teacher who isn't in Wivoza (2026-12-08). */
export function finishObservation(id: string): Promise<Observation> {
  return request(`/api/observations/${id}/finish`, { method: 'POST' })
}
/** Link a finished observation's teacher: sends it, and every other one finished under that name. */
export function linkObservation(id: string, teacherId: string): Promise<Observation & { linked: number }> {
  return request(`/api/observations/${id}/link`, { method: 'POST', body: JSON.stringify({ teacherId }) })
}
export function deleteObservation(id: string): Promise<{ ok: true }> {
  return request(`/api/observations/${id}`, { method: 'DELETE' })
}
export function getReceivedObservations(): Promise<ReceivedObservation[]> {
  return request('/api/observations/received')
}
export function getReceivedObservation(id: string): Promise<ReceivedObservation> {
  return request(`/api/observations/received/${id}`)
}
/** The observed lesson, read-only (it comes back locked), for its Summary, Insights and Content Specialist tabs. */
export function getReceivedObservationLesson(id: string): Promise<AudioSessionWithSegments> {
  return request(`/api/observations/received/${id}/lesson`)
}

// ---- Lesson Plan Eval (routes/planReviews.ts) ----

export type PlanReviewStatus = 'pending' | 'generating' | 'draft' | 'failed' | 'sent'
export type PlanReviewReport = {
  version: 1
  generatedAt: string
  about: string
  planning: PlanningComponent[] | null
  format: { name: string; sections: { title: string; status: 'present' | 'thin' | 'missing'; note: string | null }[] } | null
  strengths: string[]
  nextSteps: string[]
  comments: string | null
}
export type PlanReviewSummary = {
  id: string
  teacherId: string | null
  teacherName: string
  lessonTitle: string | null
  gradeLevel: string | null
  planLabel: string
  status: PlanReviewStatus
  sentAt: string | null
  createdAt: string
}
export type PlanReview = PlanReviewSummary & {
  failureReason: string | null
  plan: PlanSection[]
  report: PlanReviewReport | null
}
export type ReceivedPlanReview = PlanReview & { reviewerName: string }

export function getPlanReviews(): Promise<PlanReviewSummary[]> {
  return request('/api/plan-reviews')
}
export function getPlanReview(id: string): Promise<PlanReview> {
  return request(`/api/plan-reviews/${id}`)
}
/** A new review from a file or pasted text; the draft is written in the background. */
export async function createPlanReview(data: { teacherId: string | null; teacherName: string; lessonTitle?: string; gradeLevel?: string; file?: File; text?: string }): Promise<PlanReview> {
  const form = new FormData()
  if (data.teacherId) form.append('teacherId', data.teacherId)
  form.append('teacherName', data.teacherName)
  if (data.lessonTitle) form.append('lessonTitle', data.lessonTitle)
  if (data.gradeLevel) form.append('gradeLevel', data.gradeLevel)
  if (data.file) form.append('file', await preparePlanFile(data.file))
  else form.append('text', data.text ?? '')
  const res = await fetch(`${API_BASE_URL}/api/plan-reviews`, { method: 'POST', credentials: 'include', body: form })
  const body = await res.json().catch(() => null)
  if (!res.ok) throw apiError(body?.error ?? messageForStatus(res.status), res.status)
  return body
}
export function updatePlanReview(id: string, data: { teacherId?: string | null; teacherName?: string; lessonTitle?: string | null; gradeLevel?: string | null }): Promise<PlanReview> {
  return request(`/api/plan-reviews/${id}`, { method: 'PATCH', body: JSON.stringify(data) })
}
export function savePlanReviewReport(id: string, data: { levels?: Record<string, 1 | 2 | 3 | 4 | null>; comments?: string }): Promise<PlanReview> {
  return request(`/api/plan-reviews/${id}/report`, { method: 'PUT', body: JSON.stringify(data) })
}
export function regeneratePlanReview(id: string): Promise<PlanReview> {
  return request(`/api/plan-reviews/${id}/generate`, { method: 'POST' })
}
export function sendPlanReview(id: string): Promise<PlanReview> {
  return request(`/api/plan-reviews/${id}/send`, { method: 'POST' })
}
export function deletePlanReview(id: string): Promise<{ ok: true }> {
  return request(`/api/plan-reviews/${id}`, { method: 'DELETE' })
}
export function getReceivedPlanReviews(): Promise<(PlanReviewSummary & { reviewerName: string })[]> {
  return request('/api/plan-reviews/received')
}
export function getReceivedPlanReview(id: string): Promise<ReceivedPlanReview> {
  return request(`/api/plan-reviews/received/${id}`)
}

/** Everything the supervisor's Overview, My Teachers and Reports draw from. */
export function getSupervisorWorkspace(): Promise<SupervisorWorkspace> {
  return request('/api/self-eval-shares/workspace')
}

/** The supervisor's own Reviewed checkmark on a shared Self Evaluation. */
export function setSelfEvalReviewed(sessionId: string, reviewed: boolean): Promise<{ reviewed: boolean }> {
  return request(`/api/self-eval-shares/${sessionId}/reviewed`, { method: 'PUT', body: JSON.stringify({ reviewed }) })
}

export function getSupervisedTeachers(): Promise<SupervisedTeacher[]> {
  return request('/api/self-eval-shares/teachers')
}

/** from/to bound the lesson date (inclusive); either may be left open. */
export function getSelfEvalReport(teacherId?: string, range?: { from: Date | null; to: Date | null }): Promise<SelfEvalReport> {
  const q = new URLSearchParams()
  if (teacherId) q.set('teacherId', teacherId)
  if (range?.from) q.set('from', range.from.toISOString())
  if (range?.to) q.set('to', range.to.toISOString())
  const qs = q.toString()
  return request(`/api/self-eval-shares/report${qs ? `?${qs}` : ''}`)
}

export function getSharedSelfEval(sessionId: string): Promise<SharedSelfEvalDetail> {
  return request(`/api/self-eval-shares/${sessionId}`)
}

export function saveSelfEvalFeedback(sessionId: string, feedback: string): Promise<{ feedback: string | null; feedbackAt: string | null }> {
  return request(`/api/self-eval-shares/${sessionId}/feedback`, { method: 'PUT', body: JSON.stringify({ feedback }) })
}

export function saveRubricLensNote(id: string, code: string, note: string): Promise<AudioSessionWithSegments> {
  return request(`/api/audio-sessions/${id}/rubric-lens/note`, { method: 'PUT', body: JSON.stringify({ code, note }) })
}

export type DebriefSchoolFocusIdea = {
  priorityId: string
  name: string
  generatedAt: string
  quote: { atSec: number; text: string } | null
  text: string | null
  none: string | null
  dismissed?: boolean
}

/// One idea for next time connected to a school focus the teacher has on —
/// asked for from Try next time, kept once made.
export function requestSchoolFocusDebriefIdea(id: string, priorityId?: string): Promise<AudioSessionWithSegments> {
  return request(`/api/audio-sessions/${id}/school-focus-idea`, { method: 'POST', body: JSON.stringify(priorityId ? { priorityId } : {}) })
}

export async function dismissSchoolFocusDebriefIdea(id: string): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/api/audio-sessions/${id}/school-focus-idea/dismiss`, { method: 'POST', credentials: 'include' })
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    throw apiError(body?.error ?? messageForStatus(res.status), res.status)
  }
}

export function generateHardLook(id: string): Promise<AudioSessionWithSegments> {
  return request(`/api/audio-sessions/${id}/hard-look`, { method: 'POST' })
}

export function generateMomentToRevisit(id: string): Promise<AudioSession> {
  return request(`/api/audio-sessions/${id}/moment-to-revisit`, { method: 'POST' })
}

/// The one focus for next lesson, said simply: what went well (when the
/// suggestion says so) and one thing to do.
export type FocusLine = { well: string | null; try: string }

/// `pauseSec` is the lesson's Teacher Pause Time, so the line never asks for a
/// pause the lesson already shows.
export function writeFocusLine(id: string, text: string, from: string, pauseSec: number | null): Promise<{ key: string; line: FocusLine }> {
  return request(`/api/audio-sessions/${id}/focus-line`, { method: 'POST', body: JSON.stringify({ text, from, pauseSec }) })
}

/// Rewrites a stored Try next time line that asks for a pause the lesson's
/// Teacher Pause Time already shows.
export function rewriteNextStepWithoutPause(
  id: string,
  key: 'talk' | 'questions' | 'climate',
  pauseSec: number,
): Promise<{ nextSteps: AudioSession['nextSteps'] }> {
  return request(`/api/audio-sessions/${id}/next-steps/without-pause`, { method: 'POST', body: JSON.stringify({ key, pauseSec }) })
}

export function generateNextSteps(id: string): Promise<AudioSession> {
  return request(`/api/audio-sessions/${id}/next-steps`, { method: 'POST' })
}

export function generateClassSummary(id: string): Promise<AudioSession> {
  return request(`/api/audio-sessions/${id}/class-summary`, { method: 'POST' })
}

export type SupportTurn = { role: 'user' | 'assistant'; text: string }

// The website chatbot's endpoint is public (no session) and deliberately
// never throws: a rate limit or a Claude outage still returns a usable
// `reply` pointing the visitor at the contact email, so the widget can show
// one thing in every case instead of branching on status codes.
export async function sendSupportChat(message: string, history: SupportTurn[]): Promise<string> {
  const res = await fetch(`${API_BASE_URL}/api/support/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, history }),
  })
  const data = (await res.json().catch(() => null)) as { reply?: string; error?: string } | null
  return (
    data?.reply ??
    data?.error ??
    'Sorry — something went wrong. Email hello@wivoza.com and a person will reply.'
  )
}

// Public /for-schools form, and the superadmin inbox that reads it.
export type SchoolInquiryInput = {
  name: string
  email: string
  role: string
  organizationName: string
  organizationType: 'school' | 'district' | 'network' | 'other'
  teacherCount?: '1-25' | '26-100' | '101-500' | '500+'
  message?: string
  // Honeypot — always empty from a real visitor.
  website?: string
}

export type SchoolInquiry = Omit<SchoolInquiryInput, 'website' | 'teacherCount' | 'message'> & {
  id: string
  state: string | null
  teacherCount: string | null
  interests: string | null
  message: string | null
  status: 'new' | 'contacted' | 'closed'
  createdAt: string
  updatedAt: string
}

export function submitSchoolInquiry(data: SchoolInquiryInput): Promise<{ ok: true }> {
  return request('/api/school-inquiries', { method: 'POST', body: JSON.stringify(data) })
}

export function getSchoolInquiries(): Promise<SchoolInquiry[]> {
  return request('/api/school-inquiries')
}

export function updateSchoolInquiryStatus(id: string, status: SchoolInquiry['status']): Promise<SchoolInquiry> {
  return request(`/api/school-inquiries/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) })
}

// ---- Leader's Corner ----
//
// A superadmin-assigned level decides which scenarios a leader can open; the
// server sends only their own level's (routes/leaders.ts).

export type LeaderLevel = 'district' | 'building' | 'assistant' | 'teacher_leader'

export type LeaderArea = 'student_life' | 'academics'

export type LeaderAudience = 'families' | 'students' | 'staff' | 'community' | 'up_the_chain'

export type LeaderScenario = { id: string; audience: LeaderAudience; title: string; text: string }

export type LeaderScenarios = {
  level: { value: LeaderLevel; label: string; titles: string }
  areas?: { value: LeaderArea; label: string }[]
  evaluates?: boolean
  audiences: { value: LeaderAudience; label: string }[]
  scenarios: LeaderScenario[]
}

export type LeaderAttempt = {
  id: string
  level: LeaderLevel
  source: 'curated' | 'generated' | 'own'
  curatedId: string | null
  audience: LeaderAudience | null
  scenarioText: string
  responseText: string
  feedback: string | null
  modelResponse: string | null
  conversation: ChatMessage[] | null
  saved: boolean
  createdAt: string
}

export function getLeaderScenarios(): Promise<LeaderScenarios> {
  return request('/api/leaders/scenarios')
}

export function getLeaderAttempts(): Promise<LeaderAttempt[]> {
  return request('/api/leaders/attempts')
}

export function createLeaderAttempt(
  body: { scenarioId: string; responseText: string; walkThrough?: boolean } | { situationText: string; responseText: string },
): Promise<LeaderAttempt> {
  return request('/api/leaders/attempts', { method: 'POST', body: JSON.stringify(body) })
}

// "Get a hint" on a curated scenario. `previous` is what the page already
// showed, so another hint points somewhere new. Never stored.
// "Generate a scenario": a new one for this leader's level. Its id is signed by
// the server, so hints and feedback take it like a curated one. `previous` is
// the titles already generated this visit, so the next is a new situation.
export function generateLeaderScenario(audience: LeaderAudience | null, previous: string[]): Promise<LeaderScenario> {
  return request('/api/leaders/scenarios/generate', { method: 'POST', body: JSON.stringify({ audience, previous }) })
}

export function getLeaderHint(scenarioId: string, previous: string[]): Promise<{ hint: string }> {
  return request(`/api/leaders/scenarios/${encodeURIComponent(scenarioId)}/hint`, { method: 'POST', body: JSON.stringify({ previous }) })
}

// Get coaching: ends a Walk me through it conversation with the coaching and
// what they could say.
export function getLeaderCoaching(id: string): Promise<LeaderAttempt> {
  return request(`/api/leaders/attempts/${id}/coaching`, { method: 'POST' })
}

export function sendLeaderChat(id: string, message: string): Promise<LeaderAttempt> {
  return request(`/api/leaders/attempts/${id}/chat`, { method: 'POST', body: JSON.stringify({ message }) })
}

export function setLeaderAttemptSaved(id: string, saved: boolean): Promise<LeaderAttempt> {
  return request(`/api/leaders/attempts/${id}`, { method: 'PATCH', body: JSON.stringify({ saved }) })
}

// ---- Walkthroughs (routes/walkthroughs.ts) ----

export type WalkthroughStatus = 'generating' | 'draft' | 'failed' | 'sent'
export type WalkthroughFormat = 'list' | 'narrative' | 'glow'
export type WalkthroughTone = 'standard' | 'firmer' | 'formal' | 'coaching' | 'supportive' | 'celebratory' | 'shorter'
export type WalkthroughLetter = {
  version: 1
  generatedAt: string
  summary: string
  strengths: string[]
  improvements: string[]
  closing: string
  /// 'narrative': no bullet points, each item a paragraph. Missing = 'list'.
  format?: WalkthroughFormat
  tone?: WalkthroughTone | null
}
export type WalkthroughSummary = {
  id: string
  teacherId: string | null
  teacherName: string
  lessonTitle: string | null
  gradeLevel: string | null
  visitedAt: string
  status: WalkthroughStatus
  sentAt: string | null
  createdAt: string
}
export type Walkthrough = WalkthroughSummary & {
  /// The supervisor's own notes; never sent to the teacher.
  notes?: string
  failureReason?: string | null
  letter: WalkthroughLetter | null
  supervisorName: string
  greetingName: string
  /// Written from an observation's Walkthrough tab.
  observationId?: string | null
}
export type WalkthroughLetterEdit = Partial<Pick<WalkthroughLetter, 'summary' | 'strengths' | 'improvements' | 'closing' | 'format' | 'tone'>>

export function getWalkthroughs(): Promise<WalkthroughSummary[]> {
  return request('/api/walkthroughs')
}
export function getWalkthrough(id: string): Promise<Walkthrough> {
  return request(`/api/walkthroughs/${id}`)
}
export function createWalkthrough(data: { teacherId: string | null; teacherName: string; lessonTitle?: string; gradeLevel?: string; visitedAt?: string; notes: string }): Promise<Walkthrough> {
  return request('/api/walkthroughs', { method: 'POST', body: JSON.stringify(data) })
}
export function updateWalkthrough(
  id: string,
  data: { teacherId?: string | null; teacherName?: string; lessonTitle?: string | null; gradeLevel?: string | null; visitedAt?: string; notes?: string },
): Promise<Walkthrough> {
  return request(`/api/walkthroughs/${id}`, { method: 'PATCH', body: JSON.stringify(data) })
}
export function saveWalkthroughLetter(id: string, data: WalkthroughLetterEdit): Promise<Walkthrough> {
  return request(`/api/walkthroughs/${id}/letter`, { method: 'PUT', body: JSON.stringify(data) })
}
export function regenerateWalkthrough(id: string): Promise<Walkthrough> {
  return request(`/api/walkthroughs/${id}/generate`, { method: 'POST' })
}
/** The whole letter rewritten in a tone, or as bullet points or narrative paragraphs. */
export function restyleWalkthrough(id: string, style: { tone?: WalkthroughTone; format?: WalkthroughFormat; shorter?: boolean }, letter: WalkthroughLetterEdit): Promise<Walkthrough> {
  return request(`/api/walkthroughs/${id}/restyle`, { method: 'POST', body: JSON.stringify({ ...style, letter }) })
}
/** "Ask Wivoza": a change in the supervisor's own words, applied to the letter as it is on screen. */
export function reviseWalkthrough(id: string, ask: string, letter: WalkthroughLetterEdit): Promise<Walkthrough> {
  return request(`/api/walkthroughs/${id}/revise`, { method: 'POST', body: JSON.stringify({ request: ask, letter }) })
}
export function sendWalkthrough(id: string): Promise<Walkthrough> {
  return request(`/api/walkthroughs/${id}/send`, { method: 'POST' })
}
export function deleteWalkthrough(id: string): Promise<{ ok: true }> {
  return request(`/api/walkthroughs/${id}`, { method: 'DELETE' })
}
export function getReceivedWalkthroughs(): Promise<(WalkthroughSummary & { supervisorName: string })[]> {
  return request('/api/walkthroughs/received')
}
export function getReceivedWalkthrough(id: string): Promise<Walkthrough> {
  return request(`/api/walkthroughs/received/${id}`)
}
/** An observation's Walkthrough tab: its letter, or null before one is written. */
export function getObservationWalkthrough(observationId: string): Promise<Walkthrough | null> {
  return request(`/api/walkthroughs/from-observation/${observationId}`)
}
/** Write (or write again) the letter from the observation as it is now. */
export function writeObservationWalkthrough(observationId: string): Promise<Walkthrough> {
  return request(`/api/walkthroughs/from-observation/${observationId}`, { method: 'POST' })
}

// ---- a school's own observation rubric (2026-12-06) ----

export type RubricScaleLevel = { value: number; name: string }
export type RubricItem = {
  code: string
  name: string
  domain: string
  description: string
  /** What each level looks like, lowest first; '' when the rubric doesn't say. */
  levels: string[]
  /** False: a lesson can't show it, so the supervisor rates it by hand. */
  observable: boolean
  listensFor: string
}
export type RubricQuestion = { id: string; codes: string[]; title: string; text: string; options: { key: string; label: string; noEvidence?: boolean }[] }
export type RubricSpec = { levels: RubricScaleLevel[]; components: RubricItem[]; questions: RubricQuestion[] }
export type ObservationRubric = RubricSpec & { id: string; name: string }
export type SchoolRubricStatus = 'reading' | 'review' | 'active' | 'failed' | 'archived'
export type SchoolRubricSummary = {
  id: string
  name: string
  status: SchoolRubricStatus
  failureReason: string | null
  sourceName: string | null
  createdAt: string
  updatedAt: string
  activatedAt: string | null
}
export type SchoolRubric = SchoolRubricSummary & { spec: RubricSpec | null }

export function getSchoolRubrics(organizationId?: string): Promise<{ items: SchoolRubricSummary[] }> {
  return request(`/api/school-rubrics${orgQuery(organizationId)}`)
}
export function getSchoolRubric(id: string, organizationId?: string): Promise<SchoolRubric> {
  return request(`/api/school-rubrics/${id}${orgQuery(organizationId)}`)
}
export async function uploadSchoolRubric(from: { file: File } | { text: string }, organizationId?: string): Promise<SchoolRubricSummary> {
  if (!('file' in from)) return request(`/api/school-rubrics${orgQuery(organizationId)}`, { method: 'POST', body: JSON.stringify(from) })
  const form = new FormData()
  form.append('file', from.file)
  const res = await fetch(`${API_BASE_URL}/api/school-rubrics${orgQuery(organizationId)}`, { method: 'POST', credentials: 'include', body: form })
  const body = await res.json().catch(() => null)
  if (!res.ok) throw apiError(body?.error ?? messageForStatus(res.status), res.status)
  return body
}
export function updateSchoolRubric(id: string, data: { name?: string; spec?: RubricSpec }, organizationId?: string): Promise<SchoolRubric> {
  return request(`/api/school-rubrics/${id}${orgQuery(organizationId)}`, { method: 'PUT', body: JSON.stringify(data) })
}
export function activateSchoolRubric(id: string, organizationId?: string): Promise<SchoolRubric> {
  return request(`/api/school-rubrics/${id}/activate${orgQuery(organizationId)}`, { method: 'POST', body: '{}' })
}
export function deactivateSchoolRubric(id: string, organizationId?: string): Promise<SchoolRubric> {
  return request(`/api/school-rubrics/${id}/deactivate${orgQuery(organizationId)}`, { method: 'POST', body: '{}' })
}
export async function deleteSchoolRubric(id: string, organizationId?: string): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/api/school-rubrics/${id}${orgQuery(organizationId)}`, { method: 'DELETE', credentials: 'include' })
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    throw apiError(body?.error ?? messageForStatus(res.status), res.status)
  }
}

// ---- A teacher's own Growth Plan (routes/growthPlan.ts) ----

export type GrowthGoalSource = 'wivoza' | 'supervisor' | 'mine'
export type GrowthGoalStatus = 'proposed' | 'active' | 'done' | 'dropped'
export type GrowthGoal = {
  id: string
  title: string
  why: string
  steps: string[]
  code: string | null
  source: GrowthGoalSource
  status: GrowthGoalStatus
  suggestionId?: string | null
  createdAt: string
}
export type GrowthSuggestion = { id: string; title: string; note: string; code: string | null; createdAt: string; supervisorName: string }
export type GrowthPlan = {
  goals: GrowthGoal[]
  strength: string | null
  startsOn: string | null
  endsOn: string | null
  draftedAt: string | null
  shared: boolean
  supervisorName: string | null
  suggestions: GrowthSuggestion[]
}
export type SharedGrowthGoal = { title: string; why: string; steps: string[]; code: string | null; status: 'active' | 'done' }
export type GrowthVisibility = {
  supervisorName: string | null
  growthPlan: { sharedAt: string; goals: SharedGrowthGoal[] } | null
  selfEvaluations: { sessionId: string; date: string; subject: string | null; sharedAt: string | null }[]
  sentToYou: { observations: number; walkthroughs: number; planReviews: number }
}
export type TeacherGrowthView = {
  teacherName: string
  plan: { sharedAt: string; startsOn: string | null; endsOn: string | null; goals: SharedGrowthGoal[] } | null
  suggestions: { id: string; title: string; code: string | null; status: 'pending' | 'accepted' | 'declined'; createdAt: string }[]
}

export function getGrowthPlan(): Promise<GrowthPlan> {
  return request('/api/growth-plan')
}
export function saveGrowthGoals(goals: GrowthGoal[]): Promise<GrowthPlan> {
  return request('/api/growth-plan', { method: 'PUT', body: JSON.stringify({ goals }) })
}
export function draftGrowthPlan(): Promise<GrowthPlan> {
  return request('/api/growth-plan/draft', { method: 'POST' })
}
export function startNewGrowthCycle(): Promise<GrowthPlan> {
  return request('/api/growth-plan/new-cycle', { method: 'POST' })
}
export function shareGrowthPlan(share: boolean): Promise<GrowthPlan> {
  return request('/api/growth-plan/share', { method: 'POST', body: JSON.stringify({ share }) })
}
export function answerGrowthSuggestion(id: string, accept: boolean): Promise<GrowthPlan> {
  return request(`/api/growth-plan/suggestions/${id}`, { method: 'POST', body: JSON.stringify({ accept }) })
}
export function getGrowthVisibility(): Promise<GrowthVisibility> {
  return request('/api/growth-plan/visibility')
}
export function suggestGrowthFocus(data: { teacherId: string; title: string; note: string; code?: string | null; observationId?: string | null }): Promise<{ status: string }> {
  return request('/api/growth-plan/suggest', { method: 'POST', body: JSON.stringify(data) })
}
export function getTeacherGrowth(teacherId: string): Promise<TeacherGrowthView> {
  return request(`/api/growth-plan/teacher/${teacherId}`)
}

// ---- My Teachers (routes/myTeachers.ts, 2026-12-08) ----

export type MyTeacherRow = {
  teacherId: string
  teacherName: string
  department: string | null
  assigned: boolean
  observations: number
  lastObservedAt: string | null
  frameworkName: string | null
  overall: { average: number; level: number; rated: number } | null
  scaleName: string | null
  growthPlanShared: boolean
  /** Finished without sending: a typed name, not a Wivoza account. */
  notInWivoza?: boolean
}

export type RecordComponent = {
  code: string
  name: string
  domain: string
  levels: { observationId: string; level: number | null }[]
  latest: number | null
  average: number | null
}

export type TeacherRecordView = {
  teacher: { id: string; name: string; department: string | null; subject: string | null; gradeLevel: string | null }
  assigned: boolean
  notInWivoza?: boolean
  year: number
  years: number[]
  record: {
    observations: { id: string; date: string; observerName: string; mine: boolean; lessonTitle: string | null; frameworkName: string; average: number | null; level: number | null }[]
    frameworks: {
      name: string
      scale: RubricScaleLevel[]
      observationIds: string[]
      components: RecordComponent[]
      domains: { domain: string; average: number; rated: number }[]
      overall: { average: number; level: number; rated: number } | null
    }[]
  }
  growthPlan: { goals: { title: string; code: string | null; status: 'active' | 'done' }[]; sharedAt: string | null } | null
}

export function getMyTeachers(year?: number): Promise<{ year: number; teachers: MyTeacherRow[] }> {
  return request(`/api/my-teachers${year ? `?year=${year}` : ''}`)
}

export function getTeacherRecord(teacherId: string, year?: number): Promise<TeacherRecordView> {
  return request(`/api/my-teachers/${encodeURIComponent(teacherId)}${year ? `?year=${year}` : ''}`)
}
