import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cosmicSeconds, clockText, stationAt, captionAt, CLOCK_ANCHORS, CAPTIONS, FIRST_STAR, SUN } from './timeline.ts'
import { chargeStage, ringFill, chargeLevel, AUTO_BURST_AT } from './charge.ts'

const at = (p: number) => clockText(cosmicSeconds(p))

test('시계는 정거장 사이를 1초 → 5분 → 38만 년 → 2억 년 → 92억 년 → 138억 년으로 흐른다', () => {
  assert.equal(at(0), '빅뱅 직후')
  assert.equal(at(0.08), '빅뱅 후 1초')
  assert.equal(at(0.2), '빅뱅 후 5분')
  assert.equal(at(0.35), '빅뱅 후 38만 년')
  assert.equal(at(0.55), '빅뱅 후 2억 년')
  assert.equal(at(0.85), '빅뱅 후 92억 년')
  assert.equal(at(0.95), '빅뱅 후 138억 년')
  assert.equal(at(1), '빅뱅 후 138억 년')
})

test('시계는 스크롤을 내릴수록 앞으로만 간다', () => {
  let prev = 0
  for (let p = 0; p <= 1; p += 0.001) {
    const s = cosmicSeconds(p)
    assert.ok(s >= prev, `p=${p}`)
    prev = s
  }
  assert.ok(CLOCK_ANCHORS.length >= 6)
})

test('단위 경계 문구', () => {
  assert.equal(clockText(59.9), '빅뱅 후 59초')
  assert.equal(clockText(3600 * 5), '빅뱅 후 5시간')
  assert.equal(clockText(86400 * 3), '빅뱅 후 3일')
  assert.equal(clockText(365.25 * 86400 * 2500), '빅뱅 후 2500년')
})

test('정거장 경계', () => {
  assert.deepEqual([0, 0.079, 0.08, 0.25, 0.449, 0.45, 0.724, 0.725, 1].map(stationAt), [0, 0, 1, 2, 2, 3, 3, 4, 4])
})

test('자막', () => {
  assert.equal(captionAt(0, false, 0), CAPTIONS[0])
  assert.equal(captionAt(0.1, true, 0), CAPTIONS[1])
  assert.equal(captionAt(0.5, true, 0), CAPTIONS[3])
  assert.equal(captionAt(0.5, true, 2), FIRST_STAR)
  assert.equal(captionAt(0.85, true, 2), SUN)
  assert.equal(captionAt(0.97, true, 2), '')
})

test('누른 시간 → 폭발 단계', () => {
  assert.equal(chargeStage(0), 0)
  assert.equal(chargeStage(1.02), 0)
  assert.equal(chargeStage(1.026), 1) // 불씨: 앞 시간표에서 다시 5% 빠르다
  assert.equal(chargeStage(1.93), 1)
  assert.equal(chargeStage(1.938), 2) // 불꽃까지
  assert.equal(chargeStage(2.83), 2)
  assert.equal(chargeStage(2.8386), 3) // 섬광까지
  assert.equal(chargeStage(AUTO_BURST_AT), 3)
  assert.equal(chargeStage(99), 3)
  assert.ok(Math.abs(ringFill(0.513, 0) - 0.5) < 1e-9)
  assert.equal(ringFill(0.513, 1), 0)
  assert.equal(ringFill(3, 1), 1)
  assert.equal(chargeLevel(0), 0)
  assert.equal(chargeLevel(1.026), 1)
  assert.ok(Math.abs(chargeLevel(1.482) - 1.5) < 1e-9) // 불꽃 고리의 절반
  assert.equal(chargeLevel(4), 3)
})
