// Try the walkthrough letter prompt on sample notes (no database).
// npx tsx --env-file=.env src/scripts/tryWalkthrough.ts
import { anthropic, CLAUDE_MODEL } from '../lib/anthropic.ts'
import { INSTRUCTION_PRIORITY_NOTICE, PRIVACY_NOTICE } from '../lib/coachPersona.ts'
import { buildWalkthroughPrompt, parseWalkthroughLetter, pickMoves, type WalkthroughLetter } from '../lib/walkthroughLetter.ts'

const notes =
  process.argv[2] ||
  '10 min visit. Do now on board, most started right away. Objective posted. Teacher circulating, asked "how do you know?" twice. Groups of 4 on ratio tables. Back corner group chatting about weekend for a few minutes. Anchor charts up. Exit ticket mentioned at end.'
// Three letters in a row from one supervisor, as the route writes them: each
// opens and ends the way the ones before it didn't.
const written: WalkthroughLetter[] = []
for (let n = 0; n < Number(process.argv[3] ?? 3); n++) {
  const moves = pickMoves([...written].reverse())
  const system = buildWalkthroughPrompt({ teacherFirstName: 'Jonh', supervisorName: 'Dana Okafor', lessonTitle: 'Math, ratios', grade: '6', notes, ...moves, sharedRules: `${INSTRUCTION_PRIORITY_NOTICE}\n${PRIVACY_NOTICE}` })
  const resp = await anthropic.messages.create({ model: CLAUDE_MODEL, max_tokens: 1500, system, messages: [{ role: 'user', content: 'Write the letter now.' }] })
  const letter = parseWalkthroughLetter(resp.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n'), undefined, { opening: moves.opening, ending: moves.ending })
  if (!letter) throw new Error(`no letter:\n${resp.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n')}`)
  written.push(letter)
  console.log(`\n=== ${moves.opening} / ${moves.ending}\n${letter.summary}\n${letter.strengths.map((x) => `• ${x}`).join('\n')}\n${letter.improvements.map((x) => `→ ${x}`).join('\n')}\n${letter.closing}`)
}
