import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { providerFailure } from '../src/lib/provider-failure'

test('an unavailable initial video stops retries and displays the response code', () => {
  for (const status of [401, 403, 404, 410, 429]) {
    assert.match(providerFailure('http-' + status, true), new RegExp('HTTP ' + status))
  }
})
test('do not abandon working video on a HEAD or segment error', () => {
  assert.equal(providerFailure('http-404', false), '')
})
test('transient and unknown responses do not halt the player or echo private data', () => {
  for (const code of ['timeout', 'network', 'http-503', 'http-404?token=secret', null]) {
    assert.equal(providerFailure(code, true), '')
  }
})
