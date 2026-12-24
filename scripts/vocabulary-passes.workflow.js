export const meta = {
  name: 'emoji-vocabulary-passes',
  description: 'Haiku agents write search vocabulary for every emoji, one question per pass',
  phases: [
    { title: 'Feelings', detail: 'what you feel or react to when sending it', model: 'haiku' },
    { title: 'Slang', detail: 'slang, abbreviations and phrases that go with it', model: 'haiku' },
    { title: 'Vibe', detail: 'ironic and symbolic use, and visible details', model: 'haiku' },
    { title: 'Plain', detail: 'one pass for literal emoji and flags', model: 'haiku' },
    { title: 'Searches', detail: 'moods and situations people search for', model: 'haiku' },
    { title: 'Reverse', detail: 'which emoji fit each mood or situation', model: 'haiku' },
  ],
}

const DIR = args.dir
const pad = (n) => String(n).padStart(2, '0')
const names = (set, count) => Array.from({ length: count }, (_, i) => `${set}-${pad(i)}`)

const PHRASES = {
  type: 'object',
  required: ['items'],
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        required: ['line', 'emoji', 'phrases'],
        properties: { line: { type: 'integer' }, emoji: { type: 'string' }, phrases: { type: 'array', items: { type: 'string' } } },
      },
    },
  },
}
const SEARCHES = {
  type: 'object',
  required: ['searches'],
  properties: { searches: { type: 'array', items: { type: 'string' } } },
}
const MATCHES = {
  type: 'object',
  required: ['items'],
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        required: ['search', 'emojis'],
        properties: { search: { type: 'string' }, emojis: { type: 'array', items: { type: 'string' } } },
      },
    },
  },
}

const RULES = `Rules:
- Read the file with the Read tool. Each line is: line number, emoji, official name. Cover every line, in order. Return the line number and the emoji copied exactly, so the phrases can be checked against the right emoji.
- Phrases are what someone would type into an emoji search box: lowercase, 1 to 4 words, no emoji, no hashtags.
- Judge how people really use the emoji in chats today, not only what its official name says. Think about each emoji on its own; don't reuse one list for similar ones.
- Only write a phrase if this emoji would be a satisfying answer to it. Skip words that fit dozens of emoji, such as "face", "emotion" or "symbol".
- Swearing, flirting and dark humour are fine where people really use them.
- Do nothing besides reading the file and answering.`

const QUESTIONS = {
  Feelings: `For each emoji: what are you feeling, reacting to, or going through when you send it? Write 12 to 18 phrases: feelings, moods, reactions, and the situations that make someone reach for it.`,
  Slang: `For each emoji: which slang goes with it? Write 12 to 18 phrases: current internet and texting slang, gen z and millennial words, abbreviations, one-word exclamations, meme phrases, and things people say out loud when they'd send it. Give fewer if little real slang exists for it; never invent slang.`,
  Vibe: `For each emoji: what does it stand for beyond the literal picture? Write 12 to 18 phrases covering: how it's used ironically, sarcastically or melodramatically; what it symbolises; which other emoji or feeling it stands in for; and the visible details, parts and actions someone would describe if they forgot its name.`,
  Plain: `For each emoji: what would someone type to find it? Write 8 to 14 phrases: everyday names and nicknames, related things and activities, occasions for sending it, and any slang or joke meaning it really has.`,
}

const describe = (phaseName, batch) =>
  agent(`You are writing search vocabulary for an emoji picker.\n\nFile: ${DIR}/${batch}.txt\n\n${QUESTIONS[phaseName]}\n\n${RULES}`, {
    label: `${phaseName.toLowerCase()}:${batch}`,
    phase: phaseName,
    model: 'haiku',
    effort: 'low',
    schema: PHRASES,
  }).then((r) => ({ pass: phaseName, batch, items: r ? r.items.length : 0 }))

const PEOPLE = [
  'a 19-year-old who lives in group chats and memes',
  'someone in their late twenties texting close friends about work, dating and money',
  'someone flirting, or gossiping about a crush',
  'someone having a bad week who jokes about it instead of saying it straight',
  'a gamer and online-video fan reacting to clips, wins and fails',
  'someone messaging family and coworkers: celebrations, thanks, bad news, small talk',
  'someone who types single words for moods: exclamations, sounds, adjectives',
  'someone who searches by body language and gestures: what the face or hands are doing',
]

if (args.trial) {
  const done = await parallel([
    () => describe('Feelings', 'mood-03'),
    () => describe('Slang', 'mood-03'),
    () => describe('Vibe', 'mood-03'),
  ])
  return done
}

const described = [
  ...['Feelings', 'Slang', 'Vibe'].flatMap((p) => names('mood', args.mood).map((b) => () => describe(p, b))),
  ...names('plain', args.plain).concat(names('flag', args.flag)).map((b) => () => describe('Plain', b)),
]

const reverse = async () => {
  // A barrier on purpose: duplicates across people have to go before anyone matches emoji to them.
  const lists = await parallel(PEOPLE.map((who, i) => () =>
    agent(`You are ${who}. You search for emoji by mood, reaction, slang or situation, never by the emoji's name.\n\nWrite 90 different things you would type into an emoji search box: lowercase, 1 to 4 words, no emoji. Mix single words and short phrases, common ones and personal ones. Don't use any tools besides giving your answer.`, {
      label: `searches:${i + 1}`, phase: 'Searches', model: 'haiku', effort: 'low', schema: SEARCHES,
    })))
  const all = [...new Set(lists.filter(Boolean).flatMap((l) => l.searches.map((s) => s.trim().toLowerCase())))].filter(Boolean)
  const count = Math.ceil(all.length / 35)
  log(`${all.length} different searches to match`)
  return parallel(Array.from({ length: count }, (_, b) => () =>
    agent(`For each search below, someone typed it into an emoji picker because of a mood, reaction, slang or situation. Give the 3 to 8 emoji they would be happiest to see, best first, judged by how people really use emoji in chats today, including ironic use. Copy each search exactly. Use plain emoji without skin tones. Don't use any tools besides giving your answer.\n\n${all.filter((_, i) => i % count === b).map((s) => `- ${s}`).join('\n')}`, {
      label: `reverse:${b + 1}`, phase: 'Reverse', model: 'haiku', effort: 'low', schema: MATCHES,
    }).then((r) => ({ pass: 'Reverse', batch: b, items: r ? r.items.length : 0 }))))
}

const [first, second] = await Promise.all([parallel(described), reverse()])
const results = [...first, ...second]
const empty = results.filter((r) => !r || !r.items)
log(`${results.length - empty.length} of ${results.length} batches answered`)
return { batches: results.length, empty, items: results.filter(Boolean).reduce((n, r) => n + r.items, 0) }