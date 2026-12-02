// 스크롤 위치(0~1) → 시점, 시계 문구, 색, 간격. 순수 계산만 둔다.

// 정거장 시작 위치: 한 점, 첫 몇 분, 첫 빛, 첫 별, 지금 (첫 별 구간 0.25 → 0.275, +10%)
export const STATION_STARTS = [0, 0.08, 0.25, 0.45, 0.725]

export function stationAt(p: number): number {
  let s = 0
  for (let i = 0; i < STATION_STARTS.length; i++) if (p >= STATION_STARTS[i]) s = i
  return s
}

const YEAR = 365.25 * 86400

// (스크롤 위치, 빅뱅 후 초). 사이는 로그 눈금으로 잇는다.
export const CLOCK_ANCHORS: ReadonlyArray<readonly [number, number]> = [
  [0, 0.01],
  [0.08, 1],
  [0.2, 300],
  [0.35, 38e4 * YEAR],
  [0.55, 2e8 * YEAR],
  [0.725, 1e9 * YEAR],
  [0.85, 92e8 * YEAR],
  [0.95, 138e8 * YEAR],
]

export function cosmicSeconds(p: number): number {
  const a = CLOCK_ANCHORS
  if (p <= a[0][0]) return a[0][1]
  for (let i = 1; i < a.length; i++) {
    if (p <= a[i][0]) {
      const t = (p - a[i - 1][0]) / (a[i][0] - a[i - 1][0])
      return 10 ** (Math.log10(a[i - 1][1]) * (1 - t) + Math.log10(a[i][1]) * t)
    }
  }
  return a[a.length - 1][1]
}

// 부동소수 오차로 38이 37.999…가 되어 한 칸 내려가지 않게 아주 조금 올려서 내린다.
const down = (x: number) => Math.floor(x * (1 + 1e-9))

export function clockText(sec: number): string {
  if (sec < 1) return '빅뱅 직후'
  const y = sec / YEAR
  let s: string
  if (sec < 60) s = `${down(sec)}초`
  else if (sec < 3600) s = `${down(sec / 60)}분`
  else if (sec < 86400) s = `${down(sec / 3600)}시간`
  else if (y < 1) s = `${down(sec / 86400)}일`
  else if (y < 1e4) s = `${down(y)}년`
  else if (y < 1e8) s = `${down(y / 1e4)}만 년`
  else s = `${down(y / 1e8)}억 년`
  return `빅뱅 후 ${s}`
}

// 구간별 직선 보간
export function curve(points: ReadonlyArray<readonly [number, number]>, p: number): number {
  if (p <= points[0][0]) return points[0][1]
  for (let i = 1; i < points.length; i++) {
    if (p <= points[i][0]) {
      const t = (p - points[i - 1][0]) / (points[i][0] - points[i - 1][0])
      const s = t * t * (3 - 2 * t)
      return points[i - 1][1] * (1 - s) + points[i][1] * s
    }
  }
  return points[points.length - 1][1]
}

// 온도: 1 흰빛 → 0.5 주황 → 0 어둠
export const temperature = (p: number) => curve([[0, 1], [0.08, 1], [0.25, 0.78], [0.36, 0.42], [0.45, 0.12], [0.52, 0]], p)
// 뜨거운 안개
export const fog = (p: number) => curve([[0, 0.06], [0.08, 0.4], [0.22, 0.42], [0.31, 0.12], [0.38, 0]], p)
// 덩어리 사이 간격 배율. 3번 정거장에서 1이 되어야 그린 크기와 충돌 크기가 맞는다.
export const expansion = (p: number) => curve([[0, 0.55], [0.08, 0.56], [0.25, 0.72], [0.45, 0.97], [0.725, 1.04]], p)
// 배경 먼지는 엔진 밖이라 더 크게 벌어져도 된다.
export const dustExpansion = (p: number) => curve([[0, 0.28], [0.08, 0.3], [0.25, 0.5], [0.45, 0.9], [0.725, 1]], p)
// 4번 정거장: 화면이 뒤로 물러난다.
export const recede = (p: number) => curve([[0.725, 1], [0.95, 0.07]], p)
// 터진 자리를 화면 가운데로 옮겨 오는 정도
export const recenter = (p: number) => curve([[0.02, 0], [0.25, 1]], p)

export const HOLD_CUE = '어둠 속을 누르고 있으면'
const HOLD_LINE = `${HOLD_CUE} 그 자리로 가스가 모입니다.`
export const CAPTIONS = [
  '누르고 있으세요.\n놓으면 우주가 시작됩니다.',
  '1초 뒤, 온도는 100억 도.\n몇 분 만에 수소와 헬륨이 만들어졌습니다.',
  '38만 년 뒤, 우주가 처음으로 투명해졌습니다.\n이때의 빛을 우리는 지금도 봅니다.',
  `2억 년 동안 우주는 캄캄했습니다.\n${HOLD_LINE}`,
]
export const FIRST_STAR = `첫 별이 켜졌습니다.\n${HOLD_LINE}`
export const SUN = '92억 년째, 태양이 켜졌습니다.'

// 지금 띄울 자막. 빈 문자열이면 자막 없음.
export function captionAt(p: number, banged: boolean, stars: number): string {
  if (!banged) return p < 0.05 ? CAPTIONS[0] : ''
  const s = stationAt(p)
  if (s === 0) return ''
  if (s === 3) return stars > 0 ? FIRST_STAR : CAPTIONS[3]
  if (s === 4) return p > 0.8 && p < 0.9 ? SUN : ''
  return CAPTIONS[s]
}
