import { test } from 'node:test'
import assert from 'node:assert/strict'
import { encodeUniverse, decodeUniverse, shareUrl } from './share.ts'
import { CLUMPS, GRAVITIES, PALETTES, SHAPES, type Options } from './options.ts'
import type { Stage } from './charge.ts'

test('모든 우주 조합과 경계 씨앗이 9글자로 왕복 복원된다', () => {
  const seeds = [0, 1, 0x3fffffff, 0x40000000, 0x80000000, 0xffffffff, 0xdeadbeef]
  for (const seed of seeds) {
    for (const custom of [false, true]) {
      const opts: Options = {
        stage: ((seed % 3) + 1) as Stage,
        weight: ((seed % 101) * 2) / 100,
        palette: seed % PALETTES.length,
        shape: seed % SHAPES.length,
        clump: seed % CLUMPS.length,
        gravity: seed % GRAVITIES.length,
      }
      const token = encodeUniverse(seed, opts, custom)
      assert.equal(token.length, 9)
      assert.match(token, /^[A-Za-z0-9_-]{9}$/)
      assert.deepEqual(decodeUniverse(token), { seed, opts, custom })
    }
  }

  // 모든 선택지 끝값 검증
  const maxOpts: Options = {
    stage: 3,
    weight: 2,
    palette: PALETTES.length - 1,
    shape: SHAPES.length - 1,
    clump: CLUMPS.length - 1,
    gravity: GRAVITIES.length - 1,
  }
  const minOpts: Options = { stage: 1, weight: 0, palette: 0, shape: 0, clump: 0, gravity: 0 }
  assert.deepEqual(decodeUniverse(encodeUniverse(0xffffffff, maxOpts, true)), { seed: 0xffffffff, opts: maxOpts, custom: true })
  assert.deepEqual(decodeUniverse(encodeUniverse(0, minOpts, false)), { seed: 0, opts: minOpts, custom: false })
})

test('잘못된 토큰이나 범위 밖 값은 null을 돌려준다', () => {
  assert.equal(decodeUniverse(null), null)
  assert.equal(decodeUniverse(''), null)
  assert.equal(decodeUniverse('short'), null)
  assert.equal(decodeUniverse('too-long-10'), null)
  assert.equal(decodeUniverse('invalid!@'), null)
  assert.equal(decodeUniverse('_________'), null) // ver=1, 범위 초과
  assert.equal(decodeUniverse('gAAAAAAAA'), null) // ver=1 (0x800000)
})

test('공유 문구가 주소 뒤에 공백으로 이어 붙어도 앞의 9글자 토큰을 복원한다', () => {
  const base = decodeUniverse('AjG0OX713')
  assert.ok(base)
  assert.deepEqual(
    decodeUniverse("AjG0OX713 나는 12월 3일 10시 12분에 '성냥 우주'를 시작했다. 불씨, 별 0개. 당신의 우주는?"),
    base,
  )
})

test('shareUrl은 현재 주소를 기준으로 쿼리 u만 남긴다', () => {
  const opts: Options = { stage: 2, weight: 1.24, palette: 4, shape: 2, clump: 3, gravity: 2 }
  const u1 = shareUrl('https://you-here.ev1.life/?utm=1&u=old#top', 123456789, opts, true)
  const parsed1 = new URL(u1)
  assert.equal(parsed1.origin + parsed1.pathname, 'https://you-here.ev1.life/')
  assert.deepEqual([...parsed1.searchParams.keys()], ['u'])
  assert.equal(parsed1.hash, '')
  assert.deepEqual(decodeUniverse(parsed1.searchParams.get('u')), { seed: 123456789, opts, custom: true })

  const u2 = shareUrl('http://localhost:5173/sub/index.html#end', 42, opts, false)
  const parsed2 = new URL(u2)
  assert.equal(parsed2.origin + parsed2.pathname, 'http://localhost:5173/sub/index.html')
  assert.deepEqual(decodeUniverse(parsed2.searchParams.get('u')), { seed: 42, opts, custom: false })
})
