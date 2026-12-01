// 빅뱅 충전: 누른 시간 → 단계. 순수 계산.
// 고리 하나가 차는 시간은 뒤로 갈수록 조금 빨라진다. 정해 둔 값에서 다시 5% 빠르게 했다: 불씨 1.026초, 불꽃 0.912초, 섬광 0.9006초
export const RING_SECONDS: ReadonlyArray<number> = [1.026, 0.912, 0.9006] // 고리 하나가 차는 시간
export const STAGE_AT: ReadonlyArray<number> = [0, 1.026, 1.938, 2.8386] // 각 단계가 시작되는 시각
export const FULL_AT = 2.8386 // 세 고리가 모두 차는 시각
export const AUTO_BURST_AT = 4.6 // 버티지 못하고 저절로 터지는 시간
export const STAGE_NAMES = ['', '불씨', '불꽃', '섬광'] as const
export type Stage = 0 | 1 | 2 | 3

export function chargeStage(holdSec: number): Stage {
  for (let s = 3; s >= 1; s--) if (holdSec >= STAGE_AT[s] - 1e-9) return s as Stage
  return 0
}

// i번째 고리(0~2)가 찬 정도
export function ringFill(holdSec: number, i: number): number {
  const t0 = STAGE_AT[i], t1 = STAGE_AT[i + 1]
  return Math.max(0, Math.min(1, (holdSec - t0) / (t1 - t0)))
}

// 나선이 지나 온 자리(0~3): 몇 번째 고리 안에 있고 그 안에서 찬 정도
export function chargeLevel(holdSec: number): number {
  const st = chargeStage(holdSec)
  return st >= 3 ? 3 : st + ringFill(holdSec, st)
}
