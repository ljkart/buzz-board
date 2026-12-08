import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isArticleLink, siteOf } from '../server/articles.ts'
import { isPrivateAddress, isPublicUrl, readCapped } from '../server/net.ts'

test('private, loopback and link-local addresses are recognised', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.1.1', '172.16.0.9', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:192.168.1.1']) {
    assert.equal(isPrivateAddress(ip), true, ip)
  }
  for (const ip of ['8.8.8.8', '172.32.0.1', '1.1.1.1', '2606:4700:4700::1111']) {
    assert.equal(isPrivateAddress(ip), false, ip)
  }
})

test('links to this computer or the home network are never public', async () => {
  for (const link of [
    'http://127.0.0.1:8791/api/settings',
    'http://localhost/admin',
    'http://192.168.1.1/',
    'http://[::1]/',
    'http://printer.local/',
    'http://user:pass@8.8.8.8/',
    'file:///etc/passwd',
    'http://example.com:99999/a',
    'not a link',
  ]) {
    assert.equal(await isPublicUrl(link), false, link)
  }
  assert.equal(await isPublicUrl('https://8.8.8.8/'), true)
})

test('a malformed link is not an article link and never throws', () => {
  assert.equal(isArticleLink('http://example.com:99999/a'), false)
  assert.equal(isArticleLink('https://example.com/story'), true)
  assert.equal(isArticleLink('https://youtube.com/watch?v=1'), false)
  assert.equal(siteOf('http://example.com:99999/a'), '')
  assert.equal(siteOf('https://www.example.com/story'), 'example.com')
})

test('an oversized page is given up on', async () => {
  assert.equal(await readCapped(new Response('x'.repeat(5000)), 1000), null)
  assert.equal(await readCapped(new Response('hello'), 1000), 'hello')
  assert.equal(await readCapped(new Response('x', { headers: { 'content-length': '99999999' } }), 1000), null)
})
