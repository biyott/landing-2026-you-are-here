// 터지거나, 빛나거나, 흩어지거나, 아주 작은 것들. 확정안 5장 목록 그대로.
export const NICKNAMES = [
  '뻥튀기', '팝콘', '달고나', '붕어빵', '호빵', '군고구마', '누룽지', '보리차', '솜사탕', '비눗방울',
  '민들레 홀씨', '성냥', '양초', '모닥불', '연탄', '숯', '불티', '폭죽', '풍선', '유리구슬',
  '단추', '보푸라기', '먼지', '깨소금', '설탕', '후추', '콩나물', '도토리', '솔방울', '밤송이',
  '조약돌', '모래알', '씨앗', '눈송이', '이슬', '안개', '물수제비', '귤껍질', '종이컵', '양말 한 짝',
]

export function pickNickname(rand: () => number): string {
  return NICKNAMES[Math.min(NICKNAMES.length - 1, Math.floor(rand() * NICKNAMES.length))] + ' 우주'
}

// 한 우주의 모양을 정하는 작은 난수기 (mulberry32).
export function makeRandom(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
