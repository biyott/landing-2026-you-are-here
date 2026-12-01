// 우주 수집함: 터뜨린 우주를 기기에 기록한다. 서버로 보내지 않는다.
import { cleanOptions, type Options } from './options.ts'

export interface Entry extends Options {
  seed: number
  name: string
  at: number // 시작 시각 (ms)
  stars: number
  custom: boolean // 실험실에서 만든 우주
}

export const KEY = 'you-are-here:universes'
export const CAP = 60

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

// 저장소가 막혀 있거나(사생활 보호 모드) 내용이 깨져 있으면 빈 수집함으로 시작한다.
export function load(store: Store | null): Entry[] {
  try {
    const raw = JSON.parse(store?.getItem(KEY) ?? '[]')
    if (!Array.isArray(raw)) return []
    return raw
      .filter((e) => e && typeof e.seed === 'number' && typeof e.name === 'string' && typeof e.at === 'number')
      .slice(0, CAP)
      .map((e) => ({
        ...cleanOptions(e),
        seed: e.seed >>> 0,
        name: e.name.slice(0, 24),
        at: e.at,
        stars: Math.max(0, Math.min(12, Number(e.stars) | 0)),
        custom: e.custom === true,
      }))
  } catch {
    return []
  }
}

export function save(store: Store | null, list: Entry[]): boolean {
  try {
    if (list.length) store?.setItem(KEY, JSON.stringify(list))
    else store?.removeItem(KEY)
    return !!store
  } catch {
    return false // 가득 찼거나 막혀 있다. 이번 방문 동안만 기억한다.
  }
}

// 새 우주가 맨 앞. CAP을 넘으면 가장 오래된 것부터 덜어 낸다.
export const add = (list: Entry[], e: Entry): Entry[] => [e, ...list].slice(0, CAP)

// 모을수록 우주가 커진다: 0개 1배 → 24개부터 1.6배
export const scaleFor = (count: number) => 1 + (Math.min(Math.max(count, 0), 24) / 24) * 0.6
