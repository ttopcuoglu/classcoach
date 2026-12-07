// A walkthrough write-up (2026-12-03): a short classroom visit, written as a
// letter from the supervisor to the teacher. The user's format: an
// introduction paragraph (positive), mostly strengths, one (at most two)
// improvements, a conclusion paragraph. (Stored as summary and closing.)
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
  warmer: {
    label: 'Warmer',
    rule: 'Warmer: more appreciation and encouragement, more personal ("I loved seeing..."), while staying professional and specific. Keep the next step, framed as something you are excited to see.',
  },
  friendlier: {
    label: 'Friendlier',
    rule: 'Friendlier: casual and conversational, like a note from a colleague who enjoys working with them. Everyday words and contractions, a light touch. Still specific; no slang, at most one exclamation point.',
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
  sharedRules: string
}): string {
  const narrative = input.format === 'narrative'
  const style = [input.format && input.format !== 'list' ? `- ${formatRule(input.format)}` : null, input.tone ? `- Tone. ${LETTER_TONES[input.tone].rule}` : null].filter(Boolean)
  const lesson = [input.grade ? `grade ${input.grade}` : null, input.lessonTitle ? `"${input.lessonTitle}"` : null].filter(Boolean).join(' ')
  return `You are helping a school leader, ${input.supervisorName}, write up a short walkthrough visit to ${input.teacherFirstName}'s classroom${lesson ? ` (${lesson})` : ''}. The write-up is a letter to the teacher, like a warm, professional email from their leader. ${input.supervisorName} reads and edits it before sending.

${input.fromObservation ? `What ${input.supervisorName} recorded during a full classroom observation: their notes, their answers to a few questions, and the draft observation write-up (which may mention a recording of the lesson):` : `What ${input.supervisorName} wrote down during the visit:`}
"""
${input.notes}
"""

How to write it:
- Write to the teacher directly ("you", "your class"), in ${input.supervisorName}'s voice ("I"). Warm, specific and encouraging, never gushing.
- Use only what the notes say. ${input.fromObservation ? 'Keep it as short as a walkthrough letter: pick the clearest strengths, not everything. Never' : 'A walkthrough is a few minutes: never'} invent a moment, a number or a detail, and never guess at what happened before or after the visit.
- Strengths are most of the letter. Name exactly what was seen and why it matters for students.
- One improvement, two only if the notes clearly point to two. Frame it as a next step to try, small and concrete, never as a failing. If the notes suggest nothing to improve, offer one small way to build on a strength.
- Never name or describe an individual student.
- No greeting and no sign-off: those are added for you. No Danielson levels or level words.

Write, in this order:
<summary>The introduction: one paragraph of 3-4 sentences (90 words at most). Thank the teacher for having you, say what you came in on (the lesson or the part of class you saw), and give your positive overall impression of the visit.</summary>
${
    narrative
      ? '<strength>one paragraph naming 2 to 4 specific strengths (130 words at most)</strength>\n<improvement>one paragraph with the next step to try, or two at most (70 words at most)</improvement>'
      : '<strength>one specific strength (40 words at most)</strength> (2 to 4 of these)\n<improvement>one next step to try (40 words at most)</improvement> (1, or 2 at most)'
  }
<closing>The conclusion: one paragraph of 3-4 sentences (80 words at most). Pull the visit together: what the strengths add up to for students, how the next step builds on them, and a warm, encouraging ending (for example, that you look forward to talking more or to seeing it next time). Don't repeat the strengths word for word.</closing>

${style.length ? `\nStyle ${input.supervisorName} chose:\n${style.join('\n')}\n` : ''}
Plain text only, no markdown.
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
  sharedRules: string
}): string {
  return `You are helping a school leader, ${input.supervisorName}, restyle a walkthrough letter to ${input.teacherFirstName}, a teacher.

${input.fromObservation ? `What ${input.supervisorName} recorded during the observation` : `What ${input.supervisorName} wrote down during the visit`}:
"""
${input.notes}
"""

The letter as it is now (${input.supervisorName} may have edited it; their edits count):
${letterAsTags(input.letter)}

Rewrite the whole letter in this style:
${input.tone ? `- Tone. ${LETTER_TONES[input.tone].rule}\n` : ''}- Format. ${formatRule(input.format)}

How to rewrite it:
- Change how it is said, not what it says. Keep every strength and next step the letter has now${input.tone === 'shorter' ? ' (except as the Shorter rule allows)' : ''}, with their facts, and add no new ones. Never invent a moment, a number or a detail.
- Keep the introduction (<summary>) and the conclusion (<closing>) as one paragraph each, and rewrite them in the tone too: every part should sound like it, not only the middle.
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
  style: { format?: LetterFormat; tone?: LetterTone | null } = {},
): WalkthroughLetter | null {
  const all = (tag: string) => [...text.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'g'))].map((m) => clean(m[1])).filter(Boolean)
  const summary = clean(extractTag(text, 'summary'))
  const strengths = all('strength').slice(0, caps.strengths)
  if (!summary || strengths.length === 0) return null
  return {
    version: 1,
    generatedAt: new Date().toISOString(),
    summary,
    strengths,
    improvements: all('improvement').slice(0, caps.improvements),
    closing: clean(extractTag(text, 'closing')),
    ...(style.format && style.format !== 'list' ? { format: style.format } : {}),
    ...(style.tone ? { tone: style.tone } : {}),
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
}): string {
  const parts: string[] = []
  if (o.notes.length) parts.push(`Notes taken while observing:\n${o.notes.map((n) => `- ${n.text}`).join('\n')}`)
  if (o.answers.length) parts.push(`Answers:\n${o.answers.map((a) => `- ${a.question}: ${a.answer}`).join('\n')}`)
  if (o.closingNote) parts.push(`Observer's own comment: ${o.closingNote}`)
  if (o.about) parts.push(`The lesson: ${o.about}`)
  const reads = o.components.filter((c) => c.reason)
  if (reads.length)
    parts.push(`The draft observation, by component:\n${reads.map((c) => `- ${c.name}: ${c.reason}${c.nextStep ? ` Next step: ${c.nextStep}` : ''}`).join('\n')}`)
  return parts.join('\n\n').slice(0, WALKTHROUGH_NOTES_MAX)
}
