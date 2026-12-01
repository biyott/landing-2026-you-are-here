import { test } from 'node:test'
import assert from 'node:assert/strict'
import { load, save, add, scaleFor, KEY, CAP, type Entry } from './collection.ts'
import { randomOptions, cleanOptions, makeLayout, placeIn, PALETTES, CLUMPS, SHAPES } from './options.ts'
import { makeRandom } from './nickname.ts'

const fake = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init))
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m }
}
const entry = (i: number): Entry => ({ seed: i, name: `${i} 우주`, at: 1000 + i, stars: 0, custom: false, stage: 1, weight: 1, palette: 0, shape: 3, clump: 2, gravity: 1 })

test('수집함은 저장하고 다시 읽으면 그대로다', () => {
  const s = fake()
  const list = add(add([], entry(1)), entry(2))
  assert.equal(save(s, list), true)
  assert.deepEqual(load(s), list)
  assert.equal(load(s)[0].seed, 2) // 새 우주가 맨 앞
})

test('깨진 저장소, 막힌 저장소는 빈 수집함', () => {
  assert.deepEqual(load(fake({ [KEY]: '{oops' })), [])
  assert.deepEqual(load(fake({ [KEY]: '{"a":1}' })), [])
  assert.deepEqual(load(null), [])
  assert.deepEqual(load({ getItem() { throw new Error('denied') }, setItem() {}, removeItem() {} }), [])
  assert.equal(save({ getItem: () => null, setItem() { throw new Error('quota') }, removeItem() {} }, [entry(1)]), false)
})

test('범위를 벗어난 값은 기본값으로 바뀌고, 모양이 틀린 항목은 버린다', () => {
  const s = fake({ [KEY]: JSON.stringify([{ ...entry(1), stage: 9, palette: -1, weight: 99, stars: 500, name: 'x'.repeat(100) }, { seed: 'no' }, null]) })
  const [e, ...rest] = load(s)
  assert.equal(rest.length, 0)
  assert.deepEqual([e.stage, e.palette, e.weight, e.stars, e.name.length], [1, 0, 2, 12, 24])
})

test(`${CAP}개까지만 쌓이고, 다 비우면 저장소에서도 지운다`, () => {
  let list: Entry[] = []
  for (let i = 0; i < CAP + 5; i++) list = add(list, entry(i))
  assert.equal(list.length, CAP)
  assert.equal(list[0].seed, CAP + 4)
  const s = fake()
  save(s, list); save(s, [])
  assert.equal(s.m.has(KEY), false)
})

test('모을수록 규모가 커지고 1.6배에서 멈춘다', () => {
  assert.equal(scaleFor(0), 1)
  assert.ok(scaleFor(5) > scaleFor(1))
  assert.equal(scaleFor(24), 1.6)
  assert.equal(scaleFor(999), 1.6)
})

test('같은 씨앗은 같은 선택지, 씨앗이 다르면 빛깔·꼴·모양이 고루 나온다', () => {
  assert.deepEqual(randomOptions(makeRandom(3), 2, 1), randomOptions(makeRandom(3), 2, 1))
  const pal = new Set<number>(), clump = new Set<number>(), shape = new Set<number>()
  for (let s = 0; s < 400; s++) { const o = randomOptions(makeRandom(s), 1, 1); pal.add(o.palette); clump.add(o.clump); shape.add(o.shape) }
  assert.deepEqual([pal.size, clump.size, shape.size], [PALETTES.length, CLUMPS.length, SHAPES.length])
  // 놓이는 자리는 어느 꼴이든 화면 안쪽(거리 0~1.05)이다
  for (let k = 0; k < CLUMPS.length; k++) {
    const r = makeRandom(k), l = makeLayout(k, r)
    for (let i = 0; i < 200; i++) { const { a, d } = placeIn(l, r, i); assert.ok(Number.isFinite(a) && d >= 0.03 && d <= 1.05, `꼴 ${k}`) }
  }
  assert.equal(cleanOptions({}).stage, 1)
})
