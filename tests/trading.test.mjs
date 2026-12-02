import assert from 'node:assert/strict'
import test from 'node:test'
import { parseCsv } from '../src/features/trading/csv.ts'

test('parses quoted commas, escaped quotes, and embedded newlines', () => {
  assert.deepEqual(parseCsv('symbol,notes\r\nEURUSD,"range, breakout"\r\nGBPUSD,"said ""wait""\nthen entered"'), [
    ['symbol', 'notes'],
    ['EURUSD', 'range, breakout'],
    ['GBPUSD', 'said "wait"\nthen entered'],
  ])
})

test('rejects an unclosed quoted field', () => {
  assert.throws(() => parseCsv('symbol,notes\nEURUSD,"not closed'), /unclosed quoted field/)
})
