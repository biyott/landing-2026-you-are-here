// 우주 공유 주소: 한 우주의 씨앗과 선택지를 54비트(9글자)로 줄여 주소 뒤에 담는다.
import { CLUMPS, GRAVITIES, PALETTES, SHAPES, cleanOptions, type Options } from './options.ts'
import type { Stage } from './charge.ts'

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
export const SHARE_PARAM = 'u'

export interface SharedUniverse {
  seed: number
  opts: Options
  custom: boolean
}

const enc = (n: number, len: number) => {
  let s = ''
  for (let i = len - 1; i >= 0; i--) s += B64[(n >>> (i * 6)) & 63]
  return s
}

const dec = (s: string, start: number, len: number) => {
  let n = 0
  for (let i = 0; i < len; i++) {
    const v = B64.indexOf(s[start + i])
    if (v < 0) return -1
    n = (n << 6) | v
  }
  return n
}

// hi(24비트): ver(1) custom(1) stage-1(2) weight*50(7) palette(3) shape(3) clump(3) gravity(2) seed[31:30](2)
// lo(30비트): seed[29:0]
export function encodeUniverse(seed: number, opts: Options, custom = false): string {
  const o = cleanOptions(opts)
  const s = seed >>> 0
  const w = Math.max(0, Math.min(100, Math.round(o.weight * 50)))
  const hi =
    ((custom ? 1 : 0) << 22) |
    ((o.stage - 1) << 20) |
    (w << 13) |
    (o.palette << 10) |
    (o.shape << 7) |
    (o.clump << 4) |
    (o.gravity << 2) |
    (s >>> 30)
  const lo = s & 0x3fffffff
  return enc(hi, 4) + enc(lo, 5)
}

export function decodeUniverse(token: string | null | undefined): SharedUniverse | null {
  const clean = token?.trim().split(/\s+/)[0]
  if (!clean || clean.length !== 9) return null
  const hi = dec(clean, 0, 4)
  const lo = dec(clean, 4, 5)
  if (hi < 0 || lo < 0) return null
  if ((hi >>> 23) & 1) return null
  const stage = ((hi >>> 20) & 3) + 1
  const w = (hi >>> 13) & 127
  const palette = (hi >>> 10) & 7
  const shape = (hi >>> 7) & 7
  const clump = (hi >>> 4) & 7
  const gravity = (hi >>> 2) & 3
  if (
    stage > 3 ||
    w > 100 ||
    palette >= PALETTES.length ||
    shape >= SHAPES.length ||
    clump >= CLUMPS.length ||
    gravity >= GRAVITIES.length
  ) {
    return null
  }
  const seed = (((hi & 3) << 30) | lo) >>> 0
  return {
    seed,
    opts: cleanOptions({ stage: stage as Stage, weight: w / 50, palette, shape, clump, gravity }),
    custom: ((hi >>> 22) & 1) === 1,
  }
}

// 현재 페이지 주소를 바탕으로 공유 주소를 만든다. 앞선 매개값과 해시는 지운다.
export function shareUrl(href: string, seed: number, opts: Options, custom = false): string {
  const url = new URL(href)
  url.hash = ''
  url.search = ''
  url.searchParams.set(SHARE_PARAM, encodeUniverse(seed, opts, custom))
  return url.toString()
}
