import assert from 'node:assert/strict'
import { parseDayInput } from './timer.ts'

const cases: [string, number][] = [
  ['0,25', 0.25],
  ['0.05', 0.05],
  ['1h', 0.125],
  ['1h30', 0.1875],
  ['45min', 0.1],
  ['2h 15', 0.2875],
  ['9h-10h30', 0.1875],
  ['9:00-10:30', 0.1875],
  ['14-18', 0.5],
  ['10h-9h', 0],
  ['', 0],
  ['abc', 0]
]
for (const [input, want] of cases) assert.equal(parseDayInput(input, 8), want, input)
console.log(`parseDayInput: ${cases.length} cas OK`)
