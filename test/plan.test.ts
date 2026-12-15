import assert from 'node:assert/strict'
import { test } from 'node:test'
import { nextModel } from '../server/plan.ts'

const free = 'some/model:free'
const paid = 'some/paid-model'

test('the chosen model is asked first', () => {
  assert.equal(nextModel([], free, paid), free)
})

test('a passing failure gets a second try, then the backup', () => {
  const once = [{ model: free, error: 'terminated' }]
  assert.equal(nextModel(once, free, paid), free)
  const twice = [...once, { model: free, error: 'terminated' }]
  assert.equal(nextModel(twice, free, paid), paid)
})

test('a rate limited model is not asked again; the backup is', () => {
  assert.equal(nextModel([{ model: free, error: 'This model is rate limited on OpenRouter right now.' }], free, paid), paid)
})

test('no credit for a paid model moves on to the backup', () => {
  assert.equal(nextModel([{ model: paid, error: 'The OpenRouter account has no credit for this model.' }], paid, free), free)
})

test('a refused or missing key ends the attempts', () => {
  assert.equal(nextModel([{ model: free, error: 'OpenRouter rejected the key.' }], free, paid), null)
  assert.equal(nextModel([{ model: free, error: 'No OpenRouter key is saved. Add one on the Settings page.' }], free, paid), null)
})

test('without a backup, two failures end the attempts', () => {
  const twice = [
    { model: free, error: 'terminated' },
    { model: free, error: 'terminated' },
  ]
  assert.equal(nextModel(twice, free, ''), null)
  assert.equal(nextModel(twice, free, free), null)
})

test('the backup is tried once', () => {
  const tries = [
    { model: free, error: 'This model is rate limited on OpenRouter right now.' },
    { model: paid, error: 'terminated' },
  ]
  assert.equal(nextModel(tries, free, paid), null)
})
