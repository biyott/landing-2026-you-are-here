import { test } from 'node:test'
import assert from 'node:assert/strict'
import { NICKNAMES, pickNickname, makeRandom } from './nickname.ts'

test('별명은 목록 40개 중 하나에 "우주"를 붙인다', () => {
  assert.equal(NICKNAMES.length, 40)
  assert.equal(pickNickname(() => 0), '뻥튀기 우주')
  assert.equal(pickNickname(() => 0.9999999), '양말 한 짝 우주')
  assert.equal(pickNickname(() => 1), '양말 한 짝 우주')
})

test('같은 씨앗은 같은 우주, 다른 씨앗은 대체로 다른 별명', () => {
  assert.equal(pickNickname(makeRandom(7)), pickNickname(makeRandom(7)))
  const seen = new Set<string>()
  for (let s = 0; s < 200; s++) seen.add(pickNickname(makeRandom(s)))
  assert.ok(seen.size > 30)
})
