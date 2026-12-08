import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parsePosts } from '../server/xparse.ts'

const tweet = (id: string, text: string, extra: Record<string, unknown> = {}) => ({
  rest_id: id,
  core: { user_results: { result: { core: { name: 'Ada Example', screen_name: 'ada' } } } },
  legacy: { full_text: text, created_at: 'Tue Dec 08 10:00:00 +0000 2026', conversation_id_str: id, ...extra },
})
const entry = (result: unknown, more: Record<string, unknown> = {}) => ({ content: { tweet_results: { result }, ...more } })

test('posts are found wherever they sit in the response', () => {
  const posts = parsePosts({ data: { deep: [{ a: [entry(tweet('1', 'First post'))] }, entry(tweet('2', 'Second &amp; last'))] } })
  assert.deepEqual(posts.map((p) => p.id), ['1', '2'])
  assert.equal(posts[0].handle, '@ada')
  assert.equal(posts[0].url, 'https://x.com/ada/status/1')
  assert.equal(posts[1].text, 'Second & last')
})

test('adverts are skipped and short links are expanded', () => {
  const withLink = tweet('3', 'Read https://t.co/abc', {
    entities: { urls: [{ url: 'https://t.co/abc', expanded_url: 'https://example.com/story' }] },
  })
  const posts = parsePosts([entry(tweet('9', 'Buy now'), { promotedMetadata: {} }), entry(withLink)])
  assert.equal(posts.length, 1)
  assert.equal(posts[0].text, 'Read https://example.com/story')
  assert.deepEqual(posts[0].links, ['https://example.com/story'])
})

test('a repost is stored as the original post', () => {
  const original = tweet('5', 'The original')
  const repost = tweet('6', 'RT @ada: The original', { retweeted_status_result: { result: original } })
  assert.deepEqual(parsePosts(entry(repost)).map((p) => p.id), ['5'])
})

test('unexpected shapes are ignored, not fatal', () => {
  const odd = tweet('7', 'Odd one', { entities: { urls: 'not-a-list' }, extended_entities: { media: { nope: true } } })
  assert.equal(parsePosts(entry(odd)).length, 1)
  assert.deepEqual(parsePosts(null), [])
  assert.deepEqual(parsePosts({ tweet_results: { result: { rest_id: '8' } } }), [])
})
