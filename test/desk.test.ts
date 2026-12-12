import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'

// Settings are read from this folder, so the tests never touch a real one. Everything that reads
// settings is loaded after it is set: an ordinary import would run first and find the real folder.
process.env.BUZZ_BOARD_HOME = mkdtempSync(path.join(tmpdir(), 'buzz-board-test-'))
const { cleanDesk, desks } = await import('../server/config.ts')
const { pulseLevel } = await import('../server/pulse.ts')
const { reportToPosts } = await import('../server/research.ts')

test('a story on one platform with one item is quiet', () => {
  assert.equal(pulseLevel(1, 1), 1)
})

test('more places and more items raise the pulse, up to five', () => {
  assert.equal(pulseLevel(2, 2), 2)
  assert.equal(pulseLevel(2, 5), 3)
  assert.equal(pulseLevel(3, 13), 5)
  assert.equal(pulseLevel(5, 40), 5)
})

test('a report becomes posts that name the place they came from', () => {
  const posts = reportToPosts({
    hackernews: [
      {
        title: 'A new model',
        url: 'https://example.com/article',
        hn_url: 'https://news.ycombinator.com/item?id=1',
        author: 'someone',
        date: '2026-12-01',
        engagement: { score: 120, num_comments: 40 },
        top_comments: [{ author: 'reader', excerpt: 'Worth a look.' }],
        score: 80,
      },
    ],
    reddit: [{ title: 'Thread', url: 'https://reddit.com/r/x/1', subreddit: 'LocalLLaMA', date: '2026-12-02', score: 60 }],
  })
  assert.equal(posts.length, 2)
  const [hn, reddit] = posts
  assert.equal(hn.handle, 'Hacker News')
  assert.equal(hn.url, 'https://news.ycombinator.com/item?id=1')
  // The linked article is kept, so it can be read.
  assert.deepEqual(hn.links, ['https://example.com/article'])
  assert.match(hn.text, /120 points, 40 comments on Hacker News/)
  assert.match(hn.text, /reader: Worth a look\./)
  assert.equal(reddit.name, 'r/LocalLLaMA')
})

test('an item with no date or no link is left out', () => {
  const posts = reportToPosts({
    web: [
      { title: 'No date', url: 'https://example.com/a', date: null },
      { title: 'No link', date: '2026-12-01' },
    ],
  })
  assert.equal(posts.length, 0)
})

test('a YouTube item carries what the Watch section needs', () => {
  const [post] = reportToPosts({
    youtube: [
      {
        title: 'A talk',
        url: 'https://www.youtube.com/watch?v=abc123XYZ_-',
        channel_name: 'A channel',
        date: '2026-12-03',
        engagement: { views: 5000 },
        transcript_snippet: 'Hello and welcome.',
      },
    ],
  })
  assert.deepEqual(post.video, {
    videoId: 'abc123XYZ_-',
    title: 'A talk',
    channel: 'A channel',
    views: 5000,
    excerpt: 'Hello and welcome.',
  })
})

test('with nothing saved there is one desk: AI', () => {
  assert.deepEqual(desks().map((desk) => desk.id), ['ai'])
})

test('a desk is tidied: a unique id, trimmed topics and a catch-all section', () => {
  const desk = cleanDesk(
    { name: '  Formula 1 ', topics: ['F1 race results', ' F1 race results ', '', 'F1 driver moves'], every: 'day', sections: [{ name: 'Race weekend', about: 'Results' }] },
    new Set(['formula-1']),
  )
  assert.ok(desk)
  assert.equal(desk.id, 'formula-1-2')
  assert.equal(desk.name, 'Formula 1')
  assert.deepEqual(desk.topics, ['F1 race results', 'F1 driver moves'])
  assert.equal(desk.limit, 10)
  assert.deepEqual(desk.sections.map((section) => section.id), ['race-weekend', 'other'])
})

test('a desk with no name or nothing to search for is refused', () => {
  assert.equal(cleanDesk({ name: 'Empty', topics: [] }, new Set()), null)
  assert.equal(cleanDesk({ topics: ['something'] }, new Set()), null)
})

test('failures that only reach the skill log are read by source', async () => {
  const { logErrors } = await import('../server/research.ts')
  const errors = logErrors(
    [
      '[Reddit] Global search error (urllib): HTTP 402: Payment Required',
      '[Bird] Bird error: Bird search failed',
      '\u001b[91m✗ Error:\u001b[0m Bluesky search timed out after 30s',
      '[Web] Exa: 8 results',
    ].join('\n'),
  )
  assert.match(errors.reddit, /402/)
  assert.match(logErrors('[Reddit] Global search error: 402 Client Error: Payment Required for url: x').reddit, /402/)
  assert.match(errors.x, /failed/)
  assert.match(errors.bluesky, /timed out/)
  assert.equal(errors.web, undefined)
})

test('a source says what state it is in', async () => {
  const { statusOf, plainError } = await import('../server/sources.ts')
  assert.equal(statusOf('x', 'X', false, undefined).state, 'off')
  assert.equal(statusOf('x', 'X', true, undefined).state, 'ready')
  assert.equal(statusOf('x', 'X', true, { items: 0, error: null }).state, 'empty')
  assert.equal(statusOf('x', 'X', true, { items: 4, error: null }).state, 'working')
  assert.equal(statusOf('reddit', 'Reddit', true, { items: 0, error: 'HTTP 402: Payment Required' }).state, 'failing')
  assert.match(plainError('reddit', 'HTTP 402: Payment Required'), /credits/)
})

test('the sources that answered are read from the skill log', async () => {
  const { answered } = await import('../server/research.ts')
  const done = answered(['✓ \u001b[93mReddit\u001b[0m Found 0 threads', '\u001b[91m✗ Error:\u001b[0m X error: Bird search failed', '[web] 8 results', '✓ HN Found 0 stories'].join('\n'))
  assert.deepEqual([...done].sort(), ['hackernews', 'reddit', 'web', 'x'])
})

test('a Reddit thread becomes a post with its top comments', async () => {
  const { threadToPost } = await import('../server/reddit.ts')
  const post = threadToPost(
    { id: 'abc', title: 'New model out', selftext: '', subreddit: 'LocalLLaMA', permalink: '/r/LocalLLaMA/comments/abc/new/', url: 'https://example.com/a', is_self: false, score: 1200, num_comments: 300, created_utc: 1796700000 },
    [{ author: 'AutoModerator', body: 'rules' }, { author: 'sam', body: 'Runs  well\non a laptop' }],
  )
  assert.equal(post.handle, 'Reddit')
  assert.equal(post.name, 'r/LocalLLaMA')
  assert.deepEqual(post.links, ['https://example.com/a'])
  assert.match(post.text, /sam: Runs well on a laptop/)
  assert.doesNotMatch(post.text, /rules/)
  assert.ok(post.rank > 60 && post.rank <= 95)
})

test('a Reddit network block is not blamed on the key', async () => {
  const { plainError } = await import('../server/sources.ts')
  assert.match(plainError('reddit', 'Reddit blocked the request (network security).'), /not your sign-in or key/)
  assert.match(plainError('reddit', 'Reddit answered 401 to the app ID'), /refused the app ID or secret/)
})

test('posts are split into equal parts and repeated stories are joined', async () => {
  const { batches, combine } = await import('../server/write.ts')
  assert.deepEqual(batches([1, 2, 3, 4, 5], 2).map((part) => part.length), [2, 2, 1])
  assert.deepEqual(batches(Array.from({ length: 401 }, (_, i) => i), 200).map((part) => part.length), [134, 134, 133])
  const draft = (id: string, postIds: string[]) =>
    ({ id, section: 'other', headline: id, summary: '', why: '', detail: '', topic: null, update: null, concluded: false, debate: null, postIds })
  const joined = combine([draft('a', ['1']), draft('b', ['2', '3']), draft('a', ['4']), draft('c', ['3', '5'])], [[0, 9], [1, 3]])
  assert.deepEqual(joined.map((d) => d.id), ['a', 'b', 'a-2'])
  assert.deepEqual(joined[1].postIds, ['2', '3', '5'])
})

test('a desk is daily: its slot is the last time its hour passed, and it has a story limit', async () => {
  const { lastSlot, cleanDesk } = await import('../server/config.ts')
  const morning = new Date(2026, 11, 11, 5, 30)
  assert.equal(lastSlot(6, morning).getDate(), 10)
  assert.equal(lastSlot(6, new Date(2026, 11, 11, 6, 0)).getDate(), 11)
  assert.equal(lastSlot(6, morning).getHours(), 6)
  const desk = cleanDesk({ name: 'F1', topics: ['Formula 1'], limit: 7, hour: 30, every: 'week' }, new Set())
  assert.equal(desk?.limit, 10)
  assert.equal(desk?.hour, 6)
  assert.equal(cleanDesk({ name: 'F1', topics: ['Formula 1'], limit: 5, hour: 21 }, new Set())?.limit, 5)
})

test('a search phrase cannot start like a command option', () => {
  const desk = cleanDesk({ name: 'Cars', topics: ['--store', '-- electric cars'] }, new Set())
  assert.deepEqual(desk?.topics, ['store', 'electric cars'])
})
