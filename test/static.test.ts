import assert from 'node:assert/strict'
import path from 'node:path'
import { test } from 'node:test'
import { pageFile } from '../server/static.ts'

const root = path.resolve('/srv/pages')

test('a page address maps to a file inside the built pages', () => {
  assert.equal(pageFile(root, '/'), root)
  assert.equal(pageFile(root, '/assets/app.js'), path.join(root, 'assets', 'app.js'))
  assert.equal(pageFile(root, '/icon%20one.png'), path.join(root, 'icon one.png'))
})

test('an address cannot climb out of the built pages', () => {
  for (const address of ['/../secret', '/assets/../../secret', '/%2e%2e/secret', '/..%2f..%2fetc/passwd']) {
    const file = pageFile(root, address)
    assert.ok(file === null || file === root || file.startsWith(root + path.sep), address)
  }
  assert.equal(pageFile(root, '/%E0%A4%A'), null)
})
