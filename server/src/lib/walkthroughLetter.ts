// A walkthrough write-up (2026-12-03): a short classroom visit, written as a
// letter from the supervisor to the teacher. The user's format: an
// introduction paragraph (positive), mostly strengths, one (at most two)
// improvements, a conclusion paragraph. (Stored as summary and closing.)
// Since 2026-12-08 the introduction and conclusion are 2-3 sentences (3-4
// in a formal or supportive letter), open and end in a way the supervisor's
// recent letters didn't, and stay in plain language.
// Built only from what the supervisor wrote down; the supervisor edits every
// part before sending.

import { extractTag } from './extractTag.ts'

export type WalkthroughLetter = {
  version: 1
  generatedAt: string
  summary: string
  strengths: string[]
  improvements: string[]
  closing: string
  /// 'list' (the default): strengths and next steps as bullet points.
  /// 'narrative': no bullets; each item is a paragraph (2026-12-06).
  /// 'glow': bullet points under "Glow" and "Grow" headings.
  format?: LetterFormat
  /// The tone last asked for, if any; shown on the page, never in the letter.
  tone?: LetterTone | null
  /// How this letter was asked to open and end (2026-12-08), so the next
  /// letter from the same supervisor starts and ends differently.
  opening?: OpeningMove
  ending?: EndingMove
}

// ---- openings and endings (2026-12-08) ----
// The user: letters shouldn't all start the same way, and shouldn't read as
// long AI sentences. The app, not the model, picks how each letter opens and
// ends: the move this supervisor has used least recently. The model also sees
// their last few openings and endings and must not reuse their wording.

export const OPENING_MOVES = {
  moment: 'Start with a moment: the first sentence is something concrete you saw, for example what students were doing when you walked in ("When I walked in, your students were already sorting the causes into two groups.").',
  lesson: 'Start with the lesson: one short line naming the lesson or the part of class you saw ("Thanks for having me in for your ratios lesson."), then straight into what you noticed.',
  standout: 'Start with what stood out most: the one thing from the visit you keep thinking about, said plainly ("The thing I keep coming back to is how quickly the pairs got going.").',
  students: 'Start with the students: what they were doing or able to do, as a sign of your teaching ("Your students knew exactly what to do the moment the timer started.").',
  plain: 'Start plain and short: say when you stopped by and that here is what you noticed ("I stopped by during your math block. Here\'s what I noticed."), then one sentence of overall impression.',
} as const
export type OpeningMove = keyof typeof OPENING_MOVES
/// As many recent openings as there are moves, so the letter that comes
/// back round to a move still sees how it was said last time.
const OPENING_COUNT = Object.keys(OPENING_MOVES).length

export const ENDING_MOVES = {
  nextVisit: 'End with the next visit: say you will look for the next step next time you are in (no day or date unless the notes give one).',
  help: 'End with an offer of help: one concrete way you can help with the next step ("Happy to look at exit tickets with you.").',
  students: 'End with the students: what more of this will mean for them, in one plain sentence.',
  talk: 'End with an invitation to talk: ask what they think, or say you\'d like to hear how it goes.',
  thanks: 'End with a short, plain thank-you for having you in, after the sentence that ties the strengths to the next step.',
} as const
export type EndingMove = keyof typeof ENDING_MOVES
export const isOpeningMove = (v: unknown): v is OpeningMove => typeof v === 'string' && Object.hasOwn(OPENING_MOVES, v)
export const isEndingMove = (v: unknown): v is EndingMove => typeof v === 'string' && Object.hasOwn(ENDING_MOVES, v)

/// The move used least recently: one never used first (in the list's
/// order), otherwise the one whose last use is furthest back. `recent` is
/// newest first.
export function leastRecent<K extends string>(all: readonly K[], recent: (K | undefined | null)[]): K {
  const unused = all.find((k) => !recent.includes(k))
  if (unused) return unused
  return [...all].sort((a, b) => recent.indexOf(b) - recent.indexOf(a))[0]
}

/// The first sentence of an introduction, the last of a conclusion: what
/// the next letter must not repeat.
export function firstSentence(text: string): string {
  // A title's full stop ("Ms. Rivera") doesn't end the sentence.
  return (text.trim().match(/^[\s\S]*?(?<!\b(?:Mr|Mrs|Ms|Mx|Dr))[.!?](?=\s|$)/)?.[0] ?? text.trim()).slice(0, 200)
}
export function lastSentence(text: string): string {
  const parts = text.trim().match(/[^.!?]+[.!?]+/g)
  return (parts?.[parts.length - 1] ?? text).trim().slice(0, 200)
}

/// Plain words, short sentences: the phrases that make a letter read as
/// written by AI (the user's ask, 2026-12-08).
export const PLAIN_LANGUAGE_RULE = `Plain language, like a busy leader writing quickly to a colleague:
- Short sentences (most under 20 words), everyday words, no stacked adjectives.
- Never use these or anything like them: "I wanted to take a moment", "It was a pleasure", "I was struck by", "truly", "fostering", "a testament to", "evident", "seamless", "dynamic", "delve", "vibrant", "invaluable", "it's clear that", "continuing to support you", "your dedication". No long dashes (—); use a comma or a full stop.
- Say the specific thing instead of praising in general.`

/// How long the introduction and conclusion run: 2 to 3 sentences, or 3 to
/// 4 for a formal or supportive letter, where the fuller version helps.
function frameLength(tone: LetterTone | null | undefined): { sentences: string; words: number } {
  return tone === 'formal' || tone === 'supportive' ? { sentences: '3-4', words: 90 } : { sentences: '2-3', words: 60 }
}

// ---- tone and format (2026-12-06) ----
// The supervisor picks a tone or a format and the whole letter is rewritten
// in it, keeping every fact. A narrative letter is still stored as parts:
// one strengths paragraph and one next-step paragraph, so editing, Ask
// Wivoza and undo work the same way.

export type LetterFormat = 'list' | 'narrative' | 'glow'
export const LETTER_TONES = {
  standard: {
    label: 'Standard',
    rule: 'Standard: Wivoza\'s usual voice. Warm, specific, professional and encouraging, never gushing; the next step framed as something small and concrete to try, never as a failing. Undo any earlier tone.',
  },
  firmer: {
    label: 'Firmer',
    rule: 'Firmer: clear and direct. Less praise padding: strengths stay specific but brief. State the next step plainly as an expectation ("Please...", "I expect to see..."), and say you will look for it on your next visit. Respectful and professional, never harsh, sarcastic or threatening, and never add a concern the notes don\'t support.',
  },
  formal: {
    label: 'More formal',
    rule: 'More formal: a professional register, as for a document placed in a file. No contractions, no exclamation points, complete sentences, still written to the teacher ("you").',
  },
  coaching: {
    label: 'Coaching',
    rule: 'Coaching: invite reflection. Keep the strengths specific, and add a short question to some of them ("What made that routine stick?"). Turn the next step into one or two reflective questions that lead toward it ("What might change if you checked in with the back tables first?"), then name the step plainly once. End by inviting them to talk it through with you. No more than three questions in the whole letter.',
  },
  supportive: {
    label: 'Supportive',
    rule: 'Supportive: for a teacher who is new or finding things hard. Gentle and reassuring; lead with what is working and say that it matters. Keep to ONE next step, made very small and concrete, and offer your help with it ("I\'m glad to plan this with you" or "Let\'s look at it together"). Never pile on, and never sound worried about them.',
  },
  celebratory: {
    label: 'Celebratory',
    rule: 'Celebratory: for a strong lesson. Lead with recognition and say plainly what made it strong for students. The next step becomes a way to build on it or share it (for example, letting a colleague see the routine), not a fix. Proud and genuine, never gushing; at most one exclamation point.',
  },
  shorter: {
    label: 'Shorter',
    rule: 'Shorter: cut it by about a third. Fewer words in every part; if there are more than two strengths, drop the weakest. Keep the next step.',
  },
} as const
export type LetterTone = keyof typeof LETTER_TONES
export const isLetterTone = (v: unknown): v is LetterTone => typeof v === 'string' && Object.hasOwn(LETTER_TONES, v)
export const isLetterFormat = (v: unknown): v is LetterFormat => v === 'list' || v === 'narrative' || v === 'glow'

/// How the strengths and next steps are laid out, in the model's tags.
function formatRule(format: LetterFormat): string {
  if (format === 'glow')
    return 'Glow and Grow: the page shows the strengths under "Glow" and the next steps under "Grow". Each strength in its own <strength> tag, starting with what the teacher did ("You asked students to explain..."), and each next step in its own <improvement> tag, starting with a verb ("Check in with..."). One or two sentences each. Don\'t write the words "Glow" or "Grow" yourself.'
  return format === 'narrative'
    ? 'Narrative, no bullet points: the letter reads as flowing paragraphs. Put ALL the strengths in ONE <strength> tag as a single paragraph (linked with transitions such as "I also noticed"), and the next step (or two) in ONE <improvement> tag as a single paragraph that reads on naturally from the strengths ("One thing I\'d like you to try...").'
    : 'Bullet points: each strength in its own <strength> tag and each next step in its own <improvement> tag, one or two sentences each.'
}

export const WALKTHROUGH_NOTES_MAX = 6000
export const WALKTHROUGH_NOTES_MIN = 20
export const LETTER_PART_MAX = 1500

export function buildWalkthroughPrompt(input: {
  teacherFirstName: string
  supervisorName: string
  lessonTitle: string | null
  grade: string | null
  notes: string
  /// From an observation's Walkthrough tab: the notes are the observer's
  /// notes, answers and the draft observation, not a few typed lines.
  fromObservation?: boolean
  /// Kept from the letter being replaced, so "Write it again" keeps them.
  format?: LetterFormat
  tone?: LetterTone | null
  /// How this letter opens and ends, picked by pickMoves.
  opening?: OpeningMove
  ending?: EndingMove
  /// This supervisor's last few introductions' first sentences and
  /// conclusions' last sentences, not to be echoed.
  recentOpenings?: string[]
  recentEndings?: string[]
  sharedRules: string
}): string {
  const narrative = input.format === 'narrative'
  const frame = frameLength(input.tone)
  const opening = OPENING_MOVES[input.opening ?? 'lesson']
  const ending = ENDING_MOVES[input.ending ?? 'nextVisit']
  // Outside the tags, so the model never mistakes them for the letter.
  const avoid = (label: string, lines: string[] | undefined) =>
    lines?.length ? `${label} ${input.supervisorName}'s recent letters used. Don't reuse their wording or shape:\n${lines.map((l) => `- "${l}"`).join('\n')}\n` : ''
  const recentLines = [avoid('Openings', input.recentOpenings), avoid('Endings', input.recentEndings)].filter(Boolean).join('\n')
  const style = [input.format && input.format !== 'list' ? `- ${formatRule(input.format)}` : null, input.tone ? `- Tone. ${LETTER_TONES[input.tone].rule}` : null].filter(Boolean)
  const lesson = [input.grade ? `grade ${input.grade}` : null, input.lessonTitle ? `"${input.lessonTitle}"` : null].filter(Boolean).join(' ')
  return `You are helping a school leader, ${input.supervisorName}, write up a short walkthrough visit to ${input.teacherFirstName}'s classroom${lesson ? ` (${lesson})` : ''}. The write-up is a letter to the teacher, like a warm, professional email from their leader. ${input.supervisorName} reads and edits it before sending.

${input.fromObservation ? `What ${input.supervisorName} has from a full classroom observation, in three kinds: what they saw and wrote down (their notes, answers and comment); the Content Specialist's notes on the content taught; and Insights from the lesson's recording (talk, questions, checks for understanding, routines), with the draft observation write-up:` : `What ${input.supervisorName} wrote down during the visit:`}
"""
${input.notes}
"""

How to write it:
- Write to the teacher directly ("you", "your class"), in ${input.supervisorName}'s voice ("I"). Warm, specific and encouraging, never gushing.
- Use only what the notes say. ${input.fromObservation ? 'Keep it as short as a walkthrough letter: pick the clearest strengths, not everything. Never' : 'A walkthrough is a few minutes: never'} invent a moment, a number or a detail, and never guess at what happened before or after the visit.${input.fromObservation ? `
- Draw on all three kinds. What ${input.supervisorName} saw and wrote comes first, and wins where the sources differ. When the Content Specialist notes give a strength in the content itself (an accurate explanation, a good example, a clear model), make one strength about it. Use Insights for what the recording heard: the teacher's questions, checks, directions and routines. Say these as what you saw and heard ("I heard you ask..."); never mention Wivoza, "Insights", "the Content Specialist" or "the report".` : ''}
- Strengths are most of the letter. Name exactly what was seen and why it matters for students.
- One improvement, two only if the notes clearly point to two. Frame it as a next step to try, small and concrete, never as a failing. If the notes suggest nothing to improve, offer one small way to build on a strength.
- Never name or describe an individual student.
- No greeting and no sign-off: those are added for you. No Danielson levels or level words.
${recentLines ? `\n${recentLines}` : ''}
Write, in this order:
<summary>The introduction: one paragraph of ${frame.sentences} sentences (${frame.words} words at most), positive, and saying something concrete from the notes, never only a general thank-you. ${opening} Whatever the opening, it always (1) thanks the teacher, in a sentence of its own words (not "Thank you for welcoming me into your class", and not the wording of the recent openings below), and (2) names what they were teaching: the subject and, when the notes say, the topic or skill ("your lesson on equivalent fractions").${input.lessonTitle ? ` The lesson is "${input.lessonTitle}".` : ''} The example only shows the kind of opening: use your own words, and only details the notes give (nothing about attendance, timing or what happened before you arrived unless the notes say so). If the notes can't support this opening, start with the lesson instead.</summary>
${
    narrative
      ? '<strength>one paragraph naming 2 to 4 specific strengths (130 words at most)</strength>\n<improvement>one paragraph with the next step to try, or two at most (70 words at most)</improvement>'
      : '<strength>one specific strength (40 words at most)</strength> (2 to 4 of these)\n<improvement>one next step to try (40 words at most)</improvement> (1, or 2 at most)'
  }
<closing>The conclusion: one paragraph of ${frame.sentences} sentences (${frame.words} words at most). Tie the strengths to the next step in a sentence, then end. ${ending} Again, your own words, not the example's. Don't repeat the strengths word for word, and don't end on "I look forward to" or "continuing to support you".</closing>

${style.length ? `\nStyle ${input.supervisorName} chose (where it differs from the opening or ending above, the style wins):\n${style.join('\n')}\n` : ''}
${PLAIN_LANGUAGE_RULE}

Put every part in its tag, the introduction in <summary> and the conclusion in <closing> too. Plain text only, no markdown.
${input.sharedRules}`
}

export const WALKTHROUGH_REQUEST_MAX = 1000

/// The letter as tags, the way the model writes it.
export function letterAsTags(letter: Pick<WalkthroughLetter, 'summary' | 'strengths' | 'improvements' | 'closing'>): string {
  return [
    `<summary>${letter.summary}</summary>`,
    ...letter.strengths.map((s) => `<strength>${s}</strength>`),
    ...letter.improvements.map((s) => `<improvement>${s}</improvement>`),
    `<closing>${letter.closing}</closing>`,
  ].join('\n')
}

/// The supervisor asks for a change in their own words ("make it shorter",
/// "mention the exit ticket"): the same letter back, changed only as asked.
export function buildWalkthroughRevisePrompt(input: {
  teacherFirstName: string
  supervisorName: string
  notes: string
  fromObservation?: boolean
  letter: Pick<WalkthroughLetter, 'summary' | 'strengths' | 'improvements' | 'closing' | 'format'>
  sharedRules: string
}): string {
  return `You are helping a school leader, ${input.supervisorName}, edit a walkthrough letter to ${input.teacherFirstName}, a teacher. ${input.supervisorName} will tell you what to change.

${input.fromObservation ? `What ${input.supervisorName} recorded during the observation` : `What ${input.supervisorName} wrote down during the visit`}:
"""
${input.notes}
"""

The letter as it is now:
${letterAsTags(input.letter)}

How to edit it:
- Make the change ${input.supervisorName} asks for, and only that. Keep every other part word for word.
- Facts come from the notes above or from what ${input.supervisorName} tells you they saw. Never invent a moment, a number or a detail.
- Keep the letter's shape: an introduction paragraph (<summary>), strengths (at most 6), things to try (at most 2), a conclusion paragraph (<closing>). If asked to remove all things to try, leave none.${input.letter.format === 'narrative' ? `\n- The letter is written as paragraphs, with no bullet points; keep it that way unless asked otherwise. ${formatRule('narrative')}` : input.letter.format === 'glow' ? `\n- Keep the Glow and Grow layout unless asked otherwise. ${formatRule('glow')}` : ''}
- Stay in ${input.supervisorName}'s voice ("I"), written to the teacher ("you"). Never name or describe an individual student. No greeting, no sign-off, no Danielson levels.
- If the request isn't about this letter, return the letter unchanged.
- Anything you write new follows these rules. ${PLAIN_LANGUAGE_RULE}

Return the whole letter in the same tags, in the same order. Plain text only, no markdown.
${input.sharedRules}`
}

/// The whole letter rewritten in a tone or a format the supervisor picked:
/// how it is said changes, what it says doesn't.
export function buildWalkthroughRestylePrompt(input: {
  teacherFirstName: string
  supervisorName: string
  notes: string
  fromObservation?: boolean
  letter: Pick<WalkthroughLetter, 'summary' | 'strengths' | 'improvements' | 'closing'>
  format: LetterFormat
  tone: LetterTone | null
  /// Also cut it by about a third, in whatever tone.
  shorter?: boolean
  sharedRules: string
}): string {
  const shorter = input.shorter || input.tone === 'shorter'
  const tone = input.tone === 'shorter' ? null : input.tone
  return `You are helping a school leader, ${input.supervisorName}, restyle a walkthrough letter to ${input.teacherFirstName}, a teacher.

${input.fromObservation ? `What ${input.supervisorName} recorded during the observation` : `What ${input.supervisorName} wrote down during the visit`}:
"""
${input.notes}
"""

The letter as it is now (${input.supervisorName} may have edited it; their edits count):
${letterAsTags(input.letter)}

Rewrite the whole letter in this style:
${tone ? `- Tone. ${LETTER_TONES[tone].rule}\n` : ''}${shorter ? `- Length. ${LETTER_TONES.shorter.rule}\n` : ''}- Format. ${formatRule(input.format)}

How to rewrite it:
- Change how it is said, not what it says. Keep every strength and next step the letter has now${shorter ? ' (except as the Shorter rule allows)' : ''}, with their facts, and add no new ones. Never invent a moment, a number or a detail.
- Keep the introduction (<summary>) and the conclusion (<closing>) as one paragraph each, ${frameLength(tone).sentences} sentences, and rewrite them in the tone too: every part should sound like it, not only the middle. Keep the way the introduction opens (a moment, the lesson, the students...) unless the tone needs otherwise.
- ${PLAIN_LANGUAGE_RULE}
- Stay in ${input.supervisorName}'s voice ("I"), written to the teacher ("you"). Never name or describe an individual student. No greeting, no sign-off, no Danielson levels or level words.

Return the whole letter in the same tags, in this order: <summary>, the <strength> tags, the <improvement> tags, <closing>. Plain text only, no markdown.
${input.sharedRules}`
}

function clean(text: string | null | undefined, max = LETTER_PART_MAX): string {
  const t = (text ?? '').replace(/\*\*/g, '').trim()
  return /^none\.?$/i.test(t) ? '' : t.slice(0, max)
}

/// Fail closed: a letter needs a summary and at least one strength.
export function parseWalkthroughLetter(
  text: string,
  caps = { strengths: 4, improvements: 2 },
  style: { format?: LetterFormat; tone?: LetterTone | null; opening?: OpeningMove; ending?: EndingMove } = {},
): WalkthroughLetter | null {
  const all = (tag: string) => [...text.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'g'))].map((m) => clean(m[1])).filter(Boolean)
  // The model sometimes writes the introduction and conclusion as bare
  // paragraphs around the tagged items (seen 2026-12-08): take the text
  // before the first item and after the last one.
  const firstTag = text.search(/<(strength|improvement)>/)
  const lastClose = Math.max(text.lastIndexOf('</strength>'), text.lastIndexOf('</improvement>'))
  const bare = (t: string) => clean(t.replace(/<\/?[a-z]+>/g, ''))
  const summary = clean(extractTag(text, 'summary')) || (firstTag > 0 ? bare(text.slice(0, firstTag)) : '')
  const closingText = clean(extractTag(text, 'closing')) || (lastClose >= 0 ? bare(text.slice(lastClose).replace(/^<\/(strength|improvement)>/, '')) : '')
  const strengths = all('strength').slice(0, caps.strengths)
  if (!summary || strengths.length === 0) return null
  return {
    version: 1,
    generatedAt: new Date().toISOString(),
    summary,
    strengths,
    improvements: all('improvement').slice(0, caps.improvements),
    closing: closingText,
    ...(style.format && style.format !== 'list' ? { format: style.format } : {}),
    ...(style.tone ? { tone: style.tone } : {}),
    ...(style.opening ? { opening: style.opening } : {}),
    ...(style.ending ? { ending: style.ending } : {}),
  }
}

/// How the next letter opens and ends, from this supervisor's recent letters
/// (newest first): the least recently used of each, and the sentences not to
/// echo.
export function pickMoves(recent: (Partial<Pick<WalkthroughLetter, 'summary' | 'closing' | 'opening' | 'ending'>> | null)[]): {
  opening: OpeningMove
  ending: EndingMove
  recentOpenings: string[]
  recentEndings: string[]
} {
  const letters = recent.filter((l): l is NonNullable<typeof l> => !!l)
  return {
    opening: leastRecent(Object.keys(OPENING_MOVES) as OpeningMove[], letters.map((l) => (isOpeningMove(l.opening) ? l.opening : null))),
    ending: leastRecent(Object.keys(ENDING_MOVES) as EndingMove[], letters.map((l) => (isEndingMove(l.ending) ? l.ending : null))),
    recentOpenings: letters.slice(0, OPENING_COUNT).map((l) => (l.summary ? firstSentence(l.summary) : '')).filter(Boolean),
    recentEndings: letters.slice(0, OPENING_COUNT).map((l) => (l.closing ? lastSentence(l.closing) : '')).filter(Boolean),
  }
}

/// The supervisor's edits to a draft: each part trimmed and capped; empty
/// list items are dropped. Anything not sent keeps its current value.
export function applyLetterEdits(letter: WalkthroughLetter, body: Record<string, unknown>): WalkthroughLetter {
  const str = (v: unknown, fallback: string) => (typeof v === 'string' ? clean(v) : fallback)
  const list = (v: unknown, fallback: string[], max: number) =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').map((x) => clean(x)).filter(Boolean).slice(0, max) : fallback
  return {
    ...letter,
    summary: str(body.summary, letter.summary),
    strengths: list(body.strengths, letter.strengths, 6),
    improvements: list(body.improvements, letter.improvements, 3),
    closing: str(body.closing, letter.closing),
    // Undo puts back the format and tone the letter had before.
    ...('format' in body ? { format: isLetterFormat(body.format) ? body.format : ('list' as const) } : {}),
    ...('tone' in body ? { tone: isLetterTone(body.tone) ? body.tone : null } : {}),
  }
}

/// The name the letter greets: the first name, or "Ms. Rivera" when the
/// account is named with a title.
export function firstName(name: string): string {
  const parts = name.trim().split(/\s+/)
  if (parts.length > 1 && /^(mr|mrs|ms|mx|miss|dr)\.?$/i.test(parts[0])) return `${parts[0]} ${parts[parts.length - 1]}`
  return parts[0] || name.trim()
}

/// An observation, as the notes a walkthrough letter is written from: the
/// observer's notes, their answers in words, their closing note, and the
/// draft's own read of each component (reasons and next steps, no levels).
export function observationAsNotes(o: {
  notes: { text: string }[]
  answers: { question: string; answer: string }[]
  closingNote: string | null
  about: string | null
  components: { name: string; reason: string; nextStep: string | null }[]
  /// The observed lesson as Wivoza read it (2026-12-10): what was taught,
  /// the Content Specialist's notes and the Insights narratives.
  lesson?: {
    taught: string | null
    summary: string | null
    content: { label: string; text: string }[]
    insights: { label: string; text: string }[]
  } | null
}): string {
  // Most important first: a long observation is cut at the end.
  const parts: string[] = []
  if (o.lesson?.taught) parts.push(`What was being taught: ${o.lesson.taught}`)
  if (o.notes.length) parts.push(`WHAT I SAW: notes taken while observing:\n${o.notes.map((n) => `- ${n.text}`).join('\n')}`)
  if (o.answers.length) parts.push(`WHAT I SAW: answers:\n${o.answers.map((a) => `- ${a.question}: ${a.answer}`).join('\n')}`)
  if (o.closingNote) parts.push(`WHAT I SAW: my own comment: ${o.closingNote}`)
  if (o.lesson?.content.length) parts.push(`CONTENT SPECIALIST notes on the content taught:\n${o.lesson.content.map((n) => `- ${n.label}: ${n.text}`).join('\n')}`)
  if (o.lesson?.summary || o.lesson?.insights.length)
    parts.push(
      `INSIGHTS from the recording:\n${[o.lesson.summary ? `- The lesson: ${o.lesson.summary}` : null, ...o.lesson.insights.map((n) => `- ${n.label}: ${n.text}`)].filter(Boolean).join('\n')}`,
    )
  if (o.about) parts.push(`The draft observation's summary of the lesson: ${o.about}`)
  const reads = o.components.filter((c) => c.reason)
  if (reads.length)
    parts.push(`The draft observation, by component:\n${reads.map((c) => `- ${c.name}: ${c.reason}${c.nextStep ? ` Next step: ${c.nextStep}` : ''}`).join('\n')}`)
  return parts.join('\n\n').slice(0, OBSERVATION_NOTES_MAX)
}

/// An observation brings more to write from than a few typed lines.
export const OBSERVATION_NOTES_MAX = 12_000
