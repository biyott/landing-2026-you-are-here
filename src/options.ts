// 한 우주를 정하는 선택지. 보통은 누른 순간 무작위로 정해지고, 실험실에서는 직접 고른다.
import type { Stage } from './charge.ts'

type RGB = [number, number, number]

// 빛깔: 식은 뒤 물질이 띠는 색 (뜨거울 때는 어느 우주나 흰빛에서 주황으로 식는다)
export const PALETTES: ReadonlyArray<{ name: string; colors: ReadonlyArray<RGB> }> = [
  { name: '불빛', colors: [[255, 138, 61], [255, 206, 140], [255, 96, 72]] },
  { name: '노을', colors: [[255, 120, 92], [255, 186, 96], [232, 104, 168]] },
  { name: '오로라', colors: [[94, 234, 190], [120, 164, 255], [190, 134, 255]] },
  { name: '심해', colors: [[72, 152, 255], [84, 222, 232], [132, 124, 255]] },
  { name: '꽃밭', colors: [[255, 134, 184], [255, 204, 124], [172, 144, 255]] },
  { name: '숲', colors: [[142, 222, 124], [232, 222, 112], [92, 204, 172]] },
  { name: '무지개', colors: [[255, 110, 110], [255, 190, 90], [120, 220, 130], [100, 170, 255], [190, 130, 255]] },
]
// 순서는 저장된 기록의 번호라 바꾸지 않는다. 새 종류는 뒤에 붙인다.
export const SHAPES = ['동그라미', '조각', '별', '섞어서', '결정', '고리'] as const
export const CLUMPS = ['고르게', '실타래', '덩어리', '소용돌이', '반지', '쌍둥이'] as const
export const GRAVITIES = ['약하게', '보통', '세게'] as const
export const GRAVITY_SCALE = [0.45, 1, 2]

export interface Options {
  stage: Stage
  weight: number // 0(가볍게) ~ 2(묵직하게), 사이 값도 된다
  palette: number
  shape: number
  clump: number
  gravity: number
}

// 누른 순간 정해지는 모양: 빛깔, 퍼지는 꼴, 입자 모양. 우주마다 생김새가 달라진다.
export function randomOptions(rand: () => number, stage: Stage, weight: number): Options {
  const a = Math.min(0.999999, rand()) * PALETTES.length
  const palette = Math.floor(a)
  const clump = Math.floor((a - palette) * CLUMPS.length) // 같은 난수의 나머지 자리로 고른다
  const s = rand()
  const shape = s < 0.4 ? 3 : s < 0.55 ? 1 : s < 0.7 ? 2 : s < 0.82 ? 4 : s < 0.92 ? 5 : 0
  return { stage, weight, palette, shape, clump, gravity: 1 }
}

// ── 퍼지는 꼴: 물질이 놓이는 자리 (각도 a, 가운데서의 거리 d: 0~1쯤) ──
export interface Layout { kind: number; centers: Array<{ a: number; d: number }>; arms: number; phase: number }
const TAU = Math.PI * 2
export function makeLayout(kind: number, rand: () => number): Layout {
  const n = kind === 1 ? 18 : kind === 2 ? 7 : 0
  return {
    kind,
    centers: Array.from({ length: n }, () => ({ a: rand() * TAU, d: Math.sqrt(rand()) * 0.95 })),
    arms: rand() < 0.6 ? 2 : 3,
    phase: rand() * TAU,
  }
}
export function placeIn(l: Layout, rand: () => number, i: number): { a: number; d: number } {
  let a: number, d: number
  if (l.kind === 1 || l.kind === 2) {
    // 실타래, 덩어리: 무리 가운데 둘레에 모인다
    const c = l.centers[i % l.centers.length], sp = l.kind === 1 ? 0.22 : 0.12
    a = c.a + (rand() - 0.5) * sp * 2.4
    d = c.d + (rand() - 0.5) * sp
  } else if (l.kind === 3) {
    // 소용돌이: 감기는 팔 위에 놓인다
    const t = rand() ** 0.8
    a = l.phase + ((i % l.arms) / l.arms) * TAU + t * 3.4 + (rand() - 0.5) * 0.55 * (1.2 - t * 0.6)
    d = 0.06 + t * 0.96
  } else if (l.kind === 4) {
    // 반지: 둘레에 모이고 가운데에 조금 남는다
    a = rand() * TAU
    d = i % 7 === 0 ? rand() * 0.22 : 0.74 + (rand() + rand() - 1) * 0.13
  } else if (l.kind === 5) {
    // 쌍둥이: 두 무더기로 갈라진다
    const side = i % 2 ? 1 : -1
    const ra = rand() * TAU, rd = Math.sqrt(rand()) * 0.34
    const x = Math.cos(l.phase) * 0.58 * side + Math.cos(ra) * rd, y = Math.sin(l.phase) * 0.58 * side + Math.sin(ra) * rd
    a = Math.atan2(y, x); d = Math.hypot(x, y)
  } else {
    a = rand() * TAU
    d = Math.sqrt(rand())
  }
  return { a, d: Math.max(0.03, Math.min(1.05, d)) }
}

// ── 입자 모양: 꼭짓점 목록(반지름 1 기준). null은 동그라미, 빈 목록은 속이 빈 고리 ──
export function makeVerts(kind: number, rand: () => number): Float32Array | null {
  const k = kind === 3 ? [0, 1, 1, 2, 2, 4, 4, 5][Math.floor(rand() * 8)] : kind
  if (k === 0) return null
  if (k === 5) return new Float32Array(0)
  const pts: number[] = []
  if (k === 1) {
    // 조각: 삐뚤빼뚤한 다각형
    const n = 5 + Math.floor(rand() * 4)
    for (let i = 0; i < n; i++) {
      const a = ((i + (rand() - 0.5) * 0.6) / n) * TAU
      const d = 0.62 + rand() * 0.5
      pts.push(Math.cos(a) * d, Math.sin(a) * d)
    }
  } else if (k === 2) {
    // 별: 뾰족한 끝 네댓 개
    const n = rand() < 0.6 ? 4 : 5
    const inner = 0.44 + rand() * 0.14
    for (let i = 0; i < n * 2; i++) {
      const a = (i / (n * 2)) * TAU
      const d = i % 2 ? inner : 1.18
      pts.push(Math.cos(a) * d, Math.sin(a) * d)
    }
  } else {
    // 결정: 길쭉한 마름모나 육각
    const w = 0.5 + rand() * 0.22
    if (rand() < 0.5) pts.push(0, -1.25, w, 0, 0, 1.25, -w, 0)
    else pts.push(0, -1.2, w, -0.5, w, 0.5, 0, 1.2, -w, 0.5, -w, -0.5)
  }
  return new Float32Array(pts)
}

const int = (v: unknown, max: number, fallback: number) =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max ? v : fallback

// 저장소에서 읽은 값은 믿지 않는다. 범위를 벗어나면 기본값으로 바꾼다.
export function cleanOptions(o: Partial<Record<keyof Options, unknown>>): Options {
  const w = typeof o.weight === 'number' && Number.isFinite(o.weight) ? Math.max(0, Math.min(2, o.weight)) : 1
  return {
    stage: (int(o.stage, 3, 1) || 1) as Stage,
    weight: w,
    palette: int(o.palette, PALETTES.length - 1, 0),
    shape: int(o.shape, SHAPES.length - 1, 3),
    clump: int(o.clump, CLUMPS.length - 1, 1),
    gravity: int(o.gravity, GRAVITIES.length - 1, 1),
  }
}
