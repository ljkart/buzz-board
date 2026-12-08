import assert from 'node:assert/strict'
import { test } from 'node:test'
import { refusal } from '../server/guard.ts'

const local = { method: 'GET', host: '127.0.0.1:8791' }

test('a plain local request goes ahead', () => {
  assert.equal(refusal(local), null)
  assert.equal(refusal({ ...local, host: 'localhost:8791', origin: 'http://localhost:5173', secFetchSite: 'same-origin' }), null)
})

test('a foreign Host is refused (DNS rebinding)', () => {
  assert.equal(refusal({ ...local, host: 'evil.example:8791' })?.status, 403)
  assert.equal(refusal({ ...local, host: 'localhost.evil.example' })?.status, 403)
})

test('a foreign or unreadable Origin is refused', () => {
  assert.equal(refusal({ ...local, origin: 'https://evil.example' })?.status, 403)
  assert.equal(refusal({ ...local, origin: 'null' })?.status, 403)
})

test("another site's image or link cannot trigger a request", () => {
  assert.equal(refusal({ ...local, secFetchSite: 'cross-site' })?.status, 403)
  assert.equal(refusal({ ...local, secFetchSite: 'same-site' })?.status, 403)
})

test('changes must be JSON, exactly', () => {
  const post = { ...local, method: 'POST' }
  assert.equal(refusal(post)?.status, 415)
  assert.equal(refusal({ ...post, contentType: 'text/plain; application/json' })?.status, 415)
  assert.equal(refusal({ ...post, contentType: 'application/json; charset=utf-8' }), null)
})
