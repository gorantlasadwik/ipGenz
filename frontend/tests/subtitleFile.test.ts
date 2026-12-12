import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { activeCue, textCues, lyricCues } from '../src/lib/subtitleFile'

test('SRT, WebVTT and SBV share one clock with precise cue boundaries', () => {
  const cues = textCues('1\r\n00:00:01,050 --> 00:00:02,500\r\n<i>Hello</i>\r\nWorld\r\n\r\n' +
    '00:02.500 --> 00:04.000 line:20%\nNext\n\n0:00:04.000,0:00:05.000\nLast\n')
  assert.equal(cues.length, 3)
  assert.equal(activeCue(cues, 1.049), '')
  assert.equal(activeCue(cues, 1.05), 'Hello\nWorld')
  assert.equal(activeCue(cues, 2.5), 'Next')
  assert.equal(activeCue(cues, 4), 'Last')
  assert.equal(activeCue(cues, 5), '')
})

test('repeated lyric timestamps, backward seeks and offsets', () => {
  const cues = lyricCues('[00:01.02][00:12.40]chorus\n[00:05.00]verse')
  assert.equal(activeCue(cues, 12.5), 'chorus')
  assert.equal(activeCue(cues, 5.1), 'verse')
  assert.equal(activeCue(cues, 5.1 - 0.25), 'chorus')
  assert.equal(activeCue(cues, -1), '')
})
