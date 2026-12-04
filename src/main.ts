import { Sim } from './sim.ts'
import * as TL from './timeline.ts'
import { chargeStage, chargeLevel, AUTO_BURST_AT, STAGE_AT, FULL_AT, STAGE_NAMES, type Stage } from './charge.ts'
import { pickNickname, makeRandom } from './nickname.ts'
import { PALETTES, SHAPES, CLUMPS, GRAVITIES, GRAVITY_SCALE, randomOptions, makeLayout, placeIn, makeVerts, type Options } from './options.ts'
import * as Col from './collection.ts'
import { SpaceSound } from './sound.ts'
import { SHARE_PARAM, decodeUniverse, shareUrl } from './share.ts'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const canvas = $<HTMLCanvasElement>('sky')
const ctx = canvas.getContext('2d')!
// 공유 단추 속의 작은 우주. 화면 크기를 정할 때 같이 새로 그린다.
const ORB = 22
const shareOrb = $<HTMLCanvasElement>('share-orb')
const octx = shareOrb.getContext('2d')!
function sizeOrb() {
  shareOrb.width = Math.round(ORB * dpr); shareOrb.height = Math.round(ORB * dpr)
  octx.setTransform(dpr, 0, 0, dpr, 0, 0)
}
const ui = {
  clock: $('clock'), stamp: $('stamp'), weight: $('weight'), weightName: $('weight-name'),
  weightRange: $<HTMLInputElement>('weight-range'), shelf: $('shelf'), shelfOpen: $('shelf-open'), shelfCount: $('shelf-count'),
  labOpen: $('lab-open'), drawer: $<HTMLDialogElement>('drawer'), drawerSum: $('drawer-sum'), drawerMeter: $('drawer-meter'),
  drawerList: $('drawer-list'), drawerClear: $('drawer-clear'), lab: $<HTMLDialogElement>('lab'), labForm: $<HTMLFormElement>('lab-form'),
  labGroups: $('lab-groups'), labRecipe: $('lab-recipe'), newOpen: $('new-open'), meta: $('meta'), visit: $('visit'), labWeight: $<HTMLInputElement>('lab-weight'), labWeightName: $('lab-weight-name'), 
  caption: $('caption'), count: $('count'), ringLabel: $('ring-label'), toast: $('toast'),
  cue: $('cue'), track: $('track'), mark: $('mark'), share: $('share'), saveImg: $('save-img'), shareMsg: $('share-msg'),
  releaseHint: $('release-hint'), releaseText: $('release-text'),
  nav: $('nav'), hero: $('hero'), cta: $('cta'), birth: $('birth'), chapter: $('chapter'), ending: $('ending'),
  sound: $('sound'), fs: $<HTMLButtonElement>('fs'),
  nick: $('nick'),
}
const navItems = [...document.querySelectorAll<HTMLButtonElement>('.nav-item')]
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)')
const TAU = Math.PI * 2
const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x))
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const easeOut = (t: number) => 1 - (1 - t) ** 3
const easeIn = (t: number) => t * t * t
const vibrate = (ms: number) => { try { navigator.vibrate?.(ms) } catch { /* 지원하지 않는 기기 */ } }

// ── 화면 크기 ──────────────────────────────────────────────
let W = 0, H = 0, dpr = 1
function resize() {
  const d = Math.min(2, window.devicePixelRatio || 1), w = canvas.clientWidth, h = canvas.clientHeight
  if (d === dpr && w === W && h === H) return // 크기가 그대로면 캔버스를 새로 만들지 않는다 (새로 만들면 그림이 지워진다)
  dpr = d; W = w; H = h
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr)
  sizeOrb()
}
window.addEventListener('resize', () => { resize(); if (universe) universe.mark = -1 })
resize()

// ── 빛 번짐: 흐림 효과 대신 미리 그린 그림을 찍는다 ─────────────
function makeGlow(r: number, g: number, b: number) {
  const s = 128
  const c = document.createElement('canvas')
  c.width = c.height = s
  const x = c.getContext('2d')!
  const grd = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2)
  grd.addColorStop(0, `rgba(${r},${g},${b},1)`)
  grd.addColorStop(0.18, `rgba(${r},${g},${b},0.55)`)
  grd.addColorStop(0.45, `rgba(${r},${g},${b},0.14)`)
  grd.addColorStop(1, `rgba(${r},${g},${b},0)`)
  x.fillStyle = grd
  x.fillRect(0, 0, s, s)
  return c
}
const GLOW = {
  white: makeGlow(255, 255, 255),
  warm: makeGlow(255, 214, 160),
  orange: makeGlow(255, 130, 50),
  star: makeGlow(255, 236, 200),
  blue: makeGlow(190, 210, 255),
}
function glow(img: HTMLCanvasElement, x: number, y: number, r: number, a: number, target = ctx) {
  if (a <= 0.003 || r < 0.5) return
  target.globalAlpha = Math.min(1, a)
  target.drawImage(img, x - r, y - r, r * 2, r * 2)
}

// 온도 한 축: 어둠 → 깊은 불씨 → 주황 → 따뜻한 흰빛 → 흰빛
const STOPS: Array<[number, number, number, number]> = [
  [0, 66, 72, 98], [0.18, 128, 58, 38], [0.42, 255, 128, 52], [0.7, 255, 214, 160], [1, 255, 255, 255],
]
function tempRGB(t: number): [number, number, number] {
  t = clamp(t)
  for (let i = 1; i < STOPS.length; i++) {
    if (t <= STOPS[i][0]) {
      const a = STOPS[i - 1], b = STOPS[i]
      const k = (t - a[0]) / (b[0] - a[0])
      return [lerp(a[1], b[1], k), lerp(a[2], b[2], k), lerp(a[3], b[3], k)]
    }
  }
  return [255, 255, 255]
}
const mix = (a: readonly number[], b: readonly number[], t: number): [number, number, number] => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]
const css3 = (c: readonly number[]) => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`
// 입자 모양 그리기: 동그라미, 꼭짓점 모양, 속이 빈 고리. 너무 작으면 동그라미로 그린다.
function drawShape(c: CanvasRenderingContext2D, v: Float32Array | null, x: number, y: number, r: number, ang: number, color: string, min = 2) {
  c.beginPath()
  if (v && !v.length && r > min) {
    c.strokeStyle = color
    c.lineWidth = Math.max(1, r * 0.34)
    c.arc(x, y, r * 0.82, 0, TAU)
    c.stroke()
    return
  }
  c.fillStyle = color
  if (v && v.length && r > min) {
    const cs = Math.cos(ang) * r, sn = Math.sin(ang) * r
    c.moveTo(x + v[0] * cs - v[1] * sn, y + v[0] * sn + v[1] * cs)
    for (let j = 2; j < v.length; j += 2) c.lineTo(x + v[j] * cs - v[j + 1] * sn, y + v[j] * sn + v[j + 1] * cs)
    c.closePath()
  } else c.arc(x, y, r, 0, TAU)
  c.fill()
}
const rgb = (c: readonly [number, number, number], a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`

// ── 상태 ──────────────────────────────────────────────────
// 우주의 무게: 0(가볍게) ~ 2(묵직하게). 사이 값은 입자 수를 이어서 잇는다.
const WEIGHTS = [
  { name: '가볍게', blobs: 80, dust: 1200 },
  { name: '알맞게', blobs: 180, dust: 3200 },
  { name: '묵직하게', blobs: 320, dust: 7000 },
]
// 우주 수집함: 이 기기에만 기록한다. 모을수록 다음 우주의 규모가 커진다.
const store = (() => { try { return window.localStorage } catch { return null } })()
let collection = Col.load(store)
let scale = Col.scaleFor(collection.length)
let current: Col.Entry | null = null // 지금 우주의 기록

// 처음 단계는 기기를 보고 고르고, 터진 뒤 실제 프레임 속도를 보고 한 번 더 고른다.
const coarse = matchMedia('(pointer: coarse)').matches
const cores = navigator.hardwareConcurrency || 4
const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4
let weight = coarse ? (cores >= 6 && memory >= 4 ? 1 : 0) : 1
let weightTouched = false // 방문자가 직접 고른 뒤에는 자동으로 올리지 않는다
const perf = { frames: 0, time: 0, slow: 0, cooldown: 0, measured: false }

const weightName = (w: number) => WEIGHTS[Math.round(w)].name
function counts(w = weight) {
  const i = Math.min(1, Math.floor(w)), t = w - i
  return {
    blobs: Math.round(lerp(WEIGHTS[i].blobs, WEIGHTS[i + 1].blobs, t)),
    dust: Math.round(lerp(WEIGHTS[i].dust, WEIGHTS[i + 1].dust, t) * scale),
  }
}
function showWeight() {
  ui.weightRange.value = String(weight)
  ui.weightRange.style.setProperty('--v', String(weight / 2))
  ui.weightRange.setAttribute('aria-valuetext', weightName(weight))
  ui.weightName.textContent = weightName(weight)
}
function setWeight(level: number, message = '') {
  weight = clamp(level, 0, 2)
  showWeight()
  // 줄이면 흘러 나가고, 늘리면 흘러 들어온다
  const c = counts()
  sim.setBlobs(c.blobs)
  sim.setDust(c.dust)
  perf.cooldown = 4
  if (universe) universe.opts.weight = weight
  if (message) toast(message)
}
let toastTimer = 0
function toast(text: string) {
  ui.toast.textContent = text
  ui.toast.style.opacity = '1'
  clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => { ui.toast.style.opacity = '0' }, text.length > 10 ? 2800 : 1300)
}
// 프레임이 2초 넘게 떨어지면 한 단계 내린다
function watchFrames(dt: number) {
  if (!universe || document.hidden) return
  perf.cooldown = Math.max(0, perf.cooldown - dt)
  perf.frames++; perf.time += dt
  if (perf.time < 0.5) return
  const fps = perf.frames / perf.time
  perf.frames = 0; perf.time = 0
  if (!perf.measured && now - universe.bornAt > 2) {
    perf.measured = true
    if (!coarse && !weightTouched && !universe.shared && cores >= 8 && fps >= 55 && weight === 1) { setWeight(2); return } // 처음 고르기는 조용히
  }
  if (perf.cooldown > 0) { perf.slow = 0; return }
  perf.slow = fps < 40 ? perf.slow + 0.5 : 0
  if (perf.slow > 2 && weight > 0) {
    perf.slow = 0
    setWeight(weight - 1, '기기가 힘들어해서 우주를 조금 가볍게 했습니다')
  }
}
// 조절기를 움직이는 대로 물질이 흘러 들어오고 나간다
function onWeightInput(e: Event) {
  weightTouched = true
  setWeight(parseFloat((e.target as HTMLInputElement).value))
  saveCurrent()
}
ui.weightRange.addEventListener('input', onWeightInput)
ui.labWeight.addEventListener('input', onWeightInput)

interface Universe {
  seed: number
  rand: () => number
  name: string
  startedAt: Date
  stage: Stage
  auto: boolean
  custom: boolean
  shared: boolean
  ox: number // 터진 화면 위치
  oy: number
  bornAt: number // performance 기준 초
  opts: Options
  clouds: Array<{ x: number; y: number; r: number; hue: number }> // 이 우주의 색 구름 (엔진 좌표)
  field: { x: Float32Array; y: Float32Array; b: Float32Array }
  mark: number // 표시가 찍히는 점 (바깥 점 번호). -1이면 아직 안 골랐다
}
let universe: Universe | null = null
const sim = new Sim()

type Press = {
  id: number | 'key'
  kind: 'charge' | 'pull'
  x: number; y: number // 누른 화면 위치
  sx: number; sy: number // 처음 누른 위치 (10픽셀 판정)
  t: number // 누른 지 몇 초
  touch: boolean
  at: number // 누른 시각 (ms)
  dragging: boolean // 충전 중 끌기로 판정됨
}
let press: Press | null = null

// 빅뱅 전 점
const dot = { x: 0, y: 0, home: true }
// 충전 연출
const charge = { hold: 0, shown: 0, stage: 0 as Stage, x: 0, y: 0, pulse: [0, 0, 0], drain: 0, implode: 0, pending: 0 as Stage }
let fizzle = 0 // "조금만 더"가 떠 있는 남은 시간
const sparks: Array<{ a: number; d: number; v: number; life: number }> = []
// 터지는 순간
const burst = {
  flash: 0, flashColor: [255, 255, 255] as [number, number, number], shock: -1, shake: 0, x: 0, y: 0, glowT: -1,
  rays: -1, rayList: [] as Array<{ a: number; len: number; w: number }>, // 터지는 순간 사방으로 뻗는 빛줄기
}
// 첫 별 켜기
type Gather = { x: number; y: number; fill: number; held: boolean; flare: number }
let gather: Gather | null = null
let gatherHintA = 0
const ignitions: Array<{ x: number; y: number; t: number; sx: number; sy: number }> = []
// 구석 점 되감기
let rewind: null | { t: number; start: number } = null // 새 우주: 모든 것이 한 점으로 되감기는 중

let pRaw = 0, p = 0 // 스크롤 진행도 (원래 값, 부드럽게 따라간 값)
let beyond = 0 // 출처를 펼쳐 트랙 끝보다 더 내려간 거리
let now = 0
let endingAt = 0 // 마지막 화면 글이 뜨기 시작한 시각 (0이면 아직)

// 트랙 끝은 주소창이 보일 때의 화면(100svh)으로 계산한다. innerHeight는 모바일 주소창이 숨고 나올 때마다 바뀌어,
// 끝에서 멈추는 자리가 움직이고 화면이 위아래로 튕긴다.
const svhProbe = document.createElement('div')
svhProbe.style.cssText = 'position:fixed;top:0;left:0;width:0;height:100vh;height:100svh;visibility:hidden;pointer-events:none'
document.body.append(svhProbe)
const trackMax = () => ui.track.offsetHeight - svhProbe.offsetHeight

function readScroll() {
  const max = trackMax()
  pRaw = max > 0 ? clamp(window.scrollY / max) : 0
  beyond = stopArmed && !stopReleased ? 0 : Math.max(0, window.scrollY - max)
}
window.addEventListener('scroll', readScroll, { passive: true })

// ── 마지막 화면에서 스크롤을 한 번 끊는다 ─────────────────
// 트랙 끝(당신의 우주)에 닿으면 한 번 튕기고 그 자리에 머문다. 계속 내려도 움직이지 않고, 새 동작(마우스·손가락·키)이 오면 구역 B로 넘어간다.
let stopArmed = false, stopReleased = false, stopFlash = false
let gest = 0, armedGest = 0, wheelAt = 0, gateTimer = 0, touchY = 0
const bumpGest = () => { gest++ }
function armStop(max: number) {
  if (stopArmed) return
  stopArmed = true; armedGest = gest
  if (window.scrollY > max) window.scrollTo(0, max)
  beyond = 0
  if (!stopFlash) {
    stopFlash = true
    clearTimeout(gateTimer)
    ui.ending.classList.remove('gate')
    void ui.ending.offsetWidth
    ui.ending.classList.add('gate')
    gateTimer = window.setTimeout(() => ui.ending.classList.remove('gate'), 900)
  }
}
window.addEventListener('wheel', (e) => {
  if ((e.target as Element)?.closest?.('dialog')) return
  const t = performance.now()
  if (t - wheelAt > 260) bumpGest() // 조금 떠 나갔다가 다시 오면 새 동작으로 센다
  wheelAt = t
  if (!universe || rewind || stopReleased) return
  const max = trackMax()
  if (max <= 0) return
  const dy = e.deltaMode === 1 ? e.deltaY * 40 : e.deltaMode === 2 ? e.deltaY * window.innerHeight : e.deltaY
  if (dy <= 0) return
  if (!stopArmed && window.scrollY + dy >= max - 0.5) {
    e.preventDefault()
    window.scrollTo(0, max)
    armStop(max)
    return
  }
  if (stopArmed && !stopReleased) {
    if (gest > armedGest) { stopReleased = true; return }
    e.preventDefault()
  }
}, { passive: false })
// 터치 기기: 끝에서 멈출 때 스크롤 잠금을 한 번만 건다. 프레임마다 scrollTo로 되돌리면 손가락이 떠난 뒤의 관성과 싸워 화면이 튕긴다.
let scrollLocked = false
const lockScroll = (on: boolean) => {
  if (scrollLocked === on) return
  scrollLocked = on
  document.documentElement.style.overflowY = on ? 'hidden' : ''
}
document.addEventListener('touchstart', (e) => {
  bumpGest()
  if (e.touches.length) touchY = e.touches[0].clientY
  if (scrollLocked) { stopReleased = true; lockScroll(false) } // 새로 닿으면 그 자리에서 바로 잠금을 해제한다
}, { passive: true })
document.addEventListener('touchmove', (e) => {
  if (!stopArmed || stopReleased || !e.cancelable || e.touches.length !== 1) return
  if ((e.target as Element)?.closest?.('dialog')) return
  const y = e.touches[0].clientY
  const dy = touchY - y
  touchY = y
  if (gest === armedGest && dy > 0) e.preventDefault()
}, { passive: false })
window.addEventListener('keydown', (e) => {
  if (e.code !== 'ArrowDown' && e.code !== 'PageDown' && e.code !== 'End' && e.code !== 'Space') return
  if (e.code === 'Space' && !universe) return
  if (document.querySelector('dialog[open]')) return
  if (stopArmed && !stopReleased) {
    if (e.repeat) { e.preventDefault(); return }
    bumpGest()
    stopReleased = true
    return
  }
  if (!e.repeat) bumpGest()
})
function updateStop() {
  if (!stopArmed || stopReleased) lockScroll(false)
  if (!universe || rewind) return
  const max = trackMax()
  if (max <= 0) return
  if (window.scrollY < max - 80) { // 분명히 위로 올라가야 다시 잠긴다 (조금 움직인 것에는 그대로)
    if (stopArmed) { stopArmed = false; stopReleased = false; stopFlash = false }
    return
  }
  if (!stopArmed && window.scrollY >= max - 0.5) armStop(max)
  if (!stopArmed || stopReleased) return
  if (window.scrollY > max) window.scrollTo(0, max) // 넘어간 만큼 한 번 되돌린다
  beyond = 0
  if (coarse) lockScroll(true) // 관성은 잠금이 끊는다
  if (gest > armedGest) stopReleased = true // 새 동작: 이제 구역 B로 넘어간다
}

// ── 좌표 변환 ──────────────────────────────────────────────
// 화면 = 원점 + 엔진 좌표 × 배율. 팽창은 덩어리를 옮기지 않고 그릴 때의 배율로 표현한다.
const view = { ox: 0, oy: 0, s: 1, sd: 1, z: 1, rot: 0 }
// 정거장 관문의 카메라 동선. 관문마다 주된 움직임은 하나만 둔다:
//   첫 몇 분: 돈다 → 첫 빛: 곡선을 그리며 옮겨 간다 → 첫 별: 그 곡선을 따라 조금 더 간다 → 지금: 제자리로 돌아온다
// 정거장 안에서도 스크롤하는 만큼 곡선 위를 천천히 미끄러진다. 마지막 정거장은 바로 선다(표시와 글자 자리가 맞아야 한다).
const CAM_ROT = [0, 0.3, 0.3, 0.3, 0] // 정거장별 각도(라디안)
const CAM_ARC = 0.8 // 곡선 위 한 칸이 도는 각
// 스크롤 위치 → 곡선 위의 자리(0이면 제자리)
function camPath(st: number, within: number) {
  return st === 2 ? 0.9 + within * 0.5 : st === 3 ? 1.7 + within * 0.5 : 0
}
const cam = { rot: 0, vrot: 0, u: 0, vu: 0, station: 0, zoom: 1, tension: 0, pulse: -1, pulseSt: 1 }
// 지금 정거장에서 끌어 우주를 입체로 돌린다.
// 수평 끌기는 모든 층을 함께 돌리고, 수직 끌기는 가까운 층을 더 많이 돌려 깊이를 보여 준다.
const orbit = { yaw: 0, pitch: 0, tyaw: 0, tpitch: 0 }
function updateOrbit(dt: number) {
  if (!universe || rewind || TL.stationAt(p) !== 4) { orbit.tyaw = 0; orbit.tpitch = 0 } // 정거장을 나가면 제자리로
  const k = 1 - Math.exp(-dt * 5)
  orbit.yaw += (orbit.tyaw - orbit.yaw) * k
  orbit.pitch += (orbit.tpitch - orbit.pitch) * k
}
function updateCamera(dt: number) {
  if (!universe) { cam.tension = 0; cam.pulse = -1; return }
  const st = TL.stationAt(p)
  if (st !== cam.station) {
    // 관문을 넘는 순간: 고리 하나가 퍼지고, 물질이 가볍게 출렁인다
    const forward = st > cam.station
    cam.station = st
    if (!reduceMotion.matches) {
      cam.pulse = 0; cam.pulseSt = st
      sim.kick(forward ? 1 : -1)
      vibrate(14)
    }
    const b = navItems[st]
    b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop')
  }
  // 다음 관문이 가까워지면 화면이 조금 조여든다
  const s0 = TL.STATION_STARTS[st], next = TL.STATION_STARTS[st + 1]
  cam.tension = st >= 1 && next ? clamp((p - (next - 0.05)) / 0.05) ** 1.5 : 0
  if (reduceMotion.matches) { cam.rot = cam.u = 0; cam.zoom = 1; return }
  // 지나치지 않고 부드럽게 다가가 멈추는 용수철 (임계 감쇠). 마지막 정거장으로 돌아올 때는 더 천천히.
  const k = st === 4 ? 5 : 9, c = 2 * Math.sqrt(k)
  cam.vrot += ((CAM_ROT[st] - cam.rot) * k - cam.vrot * c) * dt
  cam.rot += cam.vrot * dt
  const u = camPath(st, next ? clamp((p - s0) / (next - s0)) : 0)
  cam.vu += ((u - cam.u) * k - cam.vu * c) * dt
  cam.u += cam.vu * dt
  cam.zoom += (1 + cam.tension * 0.04 - cam.zoom) * (1 - Math.exp(-dt * 6))
  if (cam.pulse >= 0) { cam.pulse += dt / 1.3; if (cam.pulse > 1) cam.pulse = -1 }
}
function updateView() {
  const u = universe
  const rc = TL.recenter(p)
  let ox = W / 2, oy = H / 2
  if (u) { ox = lerp(u.ox, W / 2, rc); oy = lerp(u.oy, H / 2, rc) }
  const z = TL.recede(p)
  let s = TL.expansion(p) * z, sd = TL.dustExpansion(p) * z
  if (burst.shake > 0) {
    const a = burst.shake * 14
    ox += (Math.random() - 0.5) * a; oy += (Math.random() - 0.5) * a
  }
  // 지금도 커지고 있다: 마지막 문장이 뜬 뒤 화면 배율이 아주 천천히 늘어난다 (최대 3%)
  if (endingAt && !reduceMotion.matches) {
    const k = 1 + Math.min(0.03, Math.max(0, now - endingAt - 3) * 0.0015)
    s *= k; sd *= k
  }
  // 되감기: 모든 것이 구석 점으로 빨려 든다
  if (rewind) {
    const k = easeIn(rewind.t)
    const c = cornerPos()
    ox = lerp(ox, c.x, k); oy = lerp(oy, c.y, k)
    s *= 1 - k; sd *= 1 - k
  }
  s *= cam.zoom; sd *= cam.zoom
  // 곡선 동선: 원호 위를 따라 화면 가운데가 옮겨 간다
  if (cam.u > 0.001) {
    const arc = Math.min(W, H) * 0.15, a = cam.u * CAM_ARC, back = rewind ? 1 - easeIn(rewind.t) : 1
    ox += Math.sin(a) * arc * back; oy += (1 - Math.cos(a)) * arc * back
  }
  view.ox = ox; view.oy = oy; view.s = s; view.sd = sd; view.z = z * (rewind ? 1 - easeIn(rewind.t) : 1)
  view.rot = rewind ? cam.rot * (1 - easeIn(rewind.t)) : cam.rot
}
// 화면 → 우주 좌표. 화면이 돌아가 있으면 되돌려서 센다.
function unrot(x: number, y: number, scale: number) {
  const c = Math.cos(-view.rot), sn = Math.sin(-view.rot)
  const dx = x - view.ox, dy = y - view.oy
  return { x: (dx * c - dy * sn) / scale, y: (dx * sn + dy * c) / scale }
}
const toWorld = (x: number, y: number) => unrot(x, y, view.s)
const toDust = (x: number, y: number) => unrot(x, y, view.sd)
// 화면 밖이라 그리지 않아도 되는가
const off = (x: number, y: number, m: number) => x < -m || y < -m || x > W + m || y > H + m
// 되감길 때 모든 것이 빨려 드는 자리: 새 우주 단추
function cornerPos() {
  const r = ui.newOpen.getBoundingClientRect()
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
}

// ── 크기 ──────────────────────────────────────────────────
const ringR = () => clamp(Math.min(W, H) * 0.12, 58, 86) // 손가락에 가리지 않게 크게
// 충전 고리 셋: 불씨, 불꽃, 섬광. 나선이 가운데서 뻗어 나와 차례로 닿는다.
const ringOut = () => clamp(Math.min(W, H) * 0.19, 98, 168)
const ringAt = (i: number) => ringOut() * [0.5, 0.76, 1][i]
const SPIRAL_TURNS = 2 // 단계 하나에 도는 바퀴 수
const LEVEL_RGB: RGB[] = [[255, 138, 61], [255, 208, 122], [236, 243, 255]]
// 누른 시간 → 나선 끝의 반지름. 단계가 끝나는 순간 그 단계의 고리에 닿는다.
function spiralR(h: number) {
  const lv = Math.min(2.9999, chargeLevel(h))
  const i = Math.floor(lv)
  return lerp(i ? ringAt(i - 1) : 4, ringAt(i), lv - i)
}
const spiralA = (h: number) => -Math.PI / 2 + chargeLevel(h) * SPIRAL_TURNS * TAU
function strokeSpiral(x: number, y: number, h0: number, h1: number, k: number) {
  ctx.beginPath()
  for (let h = h0; ; h += 0.02) {
    const hh = Math.min(h, h1)
    const r = spiralR(hh) * k, a = spiralA(hh)
    if (h === h0) ctx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r)
    else ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r)
    if (h >= h1) break
  }
  ctx.stroke()
}
function showStages(stage: number) {
  ui.ringLabel.innerHTML = [1, 2, 3].map((i) => `<span class="${i <= stage ? 'on' : i === stage + 1 ? 'next' : ''}">${STAGE_NAMES[i]}</span>`).join('<i>→</i>')
}
const gatherR = () => clamp(Math.min(W, H) * 0.11, 54, 78)

// 누르는 동안의 안내: 지금 단계에서 놓으면 그 단계로 터진다.
// 단계 이름표와 꼭 같이 움직이지 않고 천천히 따라오며 조금 흐른다(누를 때마다 흐름도 다르다).
const hint = { x: 0, y: 0, k: 10, p1: 0, p2: 0, on: false, stage: 0 as Stage }
function armHint() {
  hint.k = 7 + Math.random() * 6 // 따라오는 빠르기도 누를 때마다 조금 다르다
  hint.p1 = Math.random() * TAU; hint.p2 = Math.random() * TAU
  hint.x = charge.x; hint.y = charge.y + ringOut() + 48
}
function setHint(stage: Stage, on: boolean) {
  if (on) {
    if (!hint.on || hint.stage !== stage) {
      hint.on = true; hint.stage = stage
      ui.releaseText.textContent = `지금 놓으면 ${STAGE_NAMES[stage]}${josa(stage)} 터집니다`
    }
    ui.releaseHint.classList.add('in')
  } else {
    hint.on = false
    ui.releaseHint.classList.remove('in')
  }
}

// ── 입력: 누르기 하나로 터뜨리고, 모으고, 켜고, 되감는다 ───────────
function startPress(x: number, y: number, id: number | 'key', touch: boolean) {
  if (press || rewind || charge.implode > 0 || autoCharge) return
  press = { id, kind: universe ? 'pull' : 'charge', x, y, sx: x, sy: y, t: 0, touch, at: performance.now(), dragging: false }
  if (!universe) {
    charge.hold = 0; charge.stage = 0; charge.x = x; charge.y = y; charge.drain = 0
    charge.pulse = [0, 0, 0]
    dot.home = false
    fizzle = 0
    showStages(0)
    armHint()
    scrollCharging = false
  } else if (gatherAllowed()) {
    // 방금 놓은 자리 근처를 다시 누르면 이어서 채운다
    if (gather && Math.hypot(gather.x - x, gather.y - y) < 60) { gather.x = x; gather.y = y; gather.held = true }
    else gather = { x, y, fill: 0, held: true, flare: 0 }
  }
}

function endPress(cancelled: boolean) {
  const pr = press
  if (!pr) return
  press = null
  if (pr.kind === 'charge') {
    setHint(0, false)
    if (!cancelled && charge.stage >= 1) startBurst(charge.stage)
    else fizzleOut(!cancelled)
  } else {
    if (sim.pull && universe && TL.stationAt(p) < 3) {
      sim.scatter(sim.pull.x, sim.pull.y, sim.pull.dx, sim.pull.dy)
    }
    sim.pull = null
    if (gather) gather.held = false
  }
}

function fizzleOut(showHint: boolean) {
  charge.drain = 1
  if (showHint) {
    fizzle = 1.4
    ui.ringLabel.textContent = '조금만 더'
    placeRingLabel(charge.x, charge.y + ringOut() + 18)
  }
  dot.home = true
}

const gatherAllowed = () => !!universe && TL.stationAt(p) === 3 && sim.canLightStar()
const orbitAllowed = (sx: number) => !!universe && !rewind && TL.stationAt(pRaw) === 4 && beyond < H * 0.2 && sx > 24 && sx < W - 24

document.addEventListener('pointerdown', (e) => {
  if (!e.isPrimary || e.button !== 0) return
  const target = e.target as Element
  if (target.closest('button, summary, details, input, label, dialog, a, #shelf, #visit')) return
  if (e.pointerType !== 'touch') popClick(e.clientX, e.clientY) // 어느 화면에서든 누른 곳이 살짝 터진다
  startPress(e.clientX, e.clientY, e.pointerId, e.pointerType !== 'mouse')
})
const pointer = { x: -1e4, y: -1e4 }
const par = { x: 0, y: 0 }
document.addEventListener('pointermove', (e) => {
  pointer.x = e.clientX; pointer.y = e.clientY
  if (!press || press.id !== e.pointerId) return
  // 빅뱅 충전은 끌어도 이어진다. 점과 고리가 손가락을 따라오고, 놓은 자리에서 터진다.
  if (press.kind === 'charge') {
    press.x = charge.x = e.clientX
    press.y = charge.y = e.clientY
    return
  }
  // 첫 별 모으기 중: 0.18초 이상 누르고 있으면 손가락이 조금 움직여도 취소하지 않고 따라간다.
  if (press.touch && gather && gather.held && gatherAllowed()) {
    if (performance.now() - press.at >= 180) {
      press.x = gather.x = e.clientX
      press.y = gather.y = e.clientY
      return
    }
    if (Math.hypot(e.clientX - press.sx, e.clientY - press.sy) > 12) endPress(true)
    return
  }
  // 지금 정거장: 터치로 가로 끌기를 시작하면 입체 회전으로 전환한다 (세로 끌기는 스크롤에 양보)
  if (press.touch && press.kind === 'pull' && orbitAllowed(press.sx)) {
    if (!press.dragging) {
      const dx = e.clientX - press.sx, dy = e.clientY - press.sy
      if (Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx) * 1.1) { endPress(true); return }
      if (Math.abs(dx) > 6 && Math.abs(dx) >= Math.abs(dy)) {
        press.dragging = true
        press.x = e.clientX; press.y = e.clientY
      }
      return
    }
    orbit.tyaw += (e.clientX - press.x) * 0.0052
    orbit.tpitch += (e.clientY - press.y) * 0.0042
    press.x = e.clientX; press.y = e.clientY
    return
  }
  // 그 밖의 누르기: 손가락이 10픽셀 넘게 움직이면 스크롤로 보고 취소한다.
  if (press.touch && Math.hypot(e.clientX - press.sx, e.clientY - press.sy) > 10) endPress(true)
  // 지금 정거장에서는 끌어서 우주를 입체로 돌린다
  if (press.kind === 'pull' && !press.touch && universe && TL.stationAt(pRaw) === 4) {
    orbit.tyaw += (e.clientX - press.x) * 0.004
    orbit.tpitch += (e.clientY - press.y) * 0.0032
    press.x = e.clientX; press.y = e.clientY
  }
})
// 충전·별 모으기 중 끌기가 스크롤이 되지 않게 막는다. 다만 누르자마자 쓸면 스크롤로 보고 놓아 준다.
document.addEventListener('touchmove', (e) => {
  const pr = press
  if (!pr || !pr.touch || !e.cancelable || e.touches.length > 1) return
  if (pr.kind === 'charge') {
    if (!pr.dragging) {
      const t = e.touches[0]
      const dx = t.clientX - pr.sx, dy = t.clientY - pr.sy
      if (performance.now() - pr.at < 150 && Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx) * 1.5) { endPress(true); return }
      pr.dragging = true
    }
    e.preventDefault()
    return
  }
  // 지금 정거장 입체 회전: 가로 끌기가 시작되면 스크롤을 막고 회전을 이어 간다.
  if (pr.kind === 'pull' && orbitAllowed(pr.sx)) {
    if (!pr.dragging) {
      const t = e.touches[0]
      const dx = t.clientX - pr.sx, dy = t.clientY - pr.sy
      if (Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx) * 1.1) { endPress(true); return }
      if (Math.abs(dx) > 5 && Math.abs(dx) >= Math.abs(dy)) {
        pr.dragging = true
        pr.x = t.clientX; pr.y = t.clientY
        e.preventDefault()
      }
      return
    }
    e.preventDefault()
    return
  }
  // 첫 별 모으기: 0.18초 이상 누르고 있으면 브라우저가 스크롤로 넘기지 않게 막는다.
  if (gather && gather.held && gatherAllowed() && performance.now() - pr.at >= 180) {
    e.preventDefault()
  }
}, { passive: false })
document.addEventListener('pointerup', (e) => {
  if (press && press.id === e.pointerId) endPress(false)
})
document.addEventListener('pointercancel', (e) => {
  if (press && press.id === e.pointerId) endPress(true)
})
document.addEventListener('contextmenu', (e) => {
  if (!(e.target as Element).closest('#ending')) e.preventDefault()
})
window.addEventListener('blur', () => endPress(true))

const onButton = () => !!document.activeElement?.closest('button, summary, input')

// ── 누른 곳마다 살짝 터지는 불티: 어느 화면에서든 우주가 반응한다 ──
type Pop = { x: number; y: number; t: number; parts: ReadonlyArray<{ a: number; v: number; life: number }> }
const pops: Pop[] = []
const POP_T = 0.7
function popClick(x: number, y: number) {
  if (reduceMotion.matches) return
  pops.push({ x, y, t: 0, parts: Array.from({ length: 8 }, () => ({ a: Math.random() * TAU, v: 50 + Math.random() * 150, life: 0.3 + Math.random() * 0.35 })) })
  if (pops.length > 14) pops.shift()
}
function updatePops(dt: number) {
  for (let i = pops.length - 1; i >= 0; i--) { pops[i].t += dt; if (pops[i].t >= POP_T) pops.splice(i, 1) }
}
function drawPops() {
  if (!pops.length) return
  const c0: RGB = universe ? pal[0] : ([255, 214, 160] as const)
  const c1: RGB = universe ? pal[1 % pal.length] : ([255, 236, 200] as const)
  const img = universe && palGlow.length ? palGlow[0] : GLOW.warm
  ctx.globalCompositeOperation = 'lighter'
  for (const p of pops) {
    const k = p.t / POP_T
    // 밝게 빛나는 점, 한 겹의 물결, 흩어지는 불티
    glow(img, p.x, p.y, lerp(26, 66, easeOut(Math.min(1, k * 2))), 0.4 * (1 - k) ** 1.4)
    const rk = easeOut(Math.min(1, k / 0.85))
    ctx.globalAlpha = 0.5 * (1 - rk)
    ctx.strokeStyle = css(c0)
    ctx.lineWidth = 1.4
    ctx.beginPath(); ctx.arc(p.x, p.y, lerp(5, 88, rk), 0, TAU); ctx.stroke()
    for (const s of p.parts) {
      const q = Math.min(1, p.t / s.life)
      if (q >= 1) continue
      const d = s.v * (1 - (1 - q) ** 3)
      ctx.globalAlpha = 0.85 * (1 - q)
      ctx.fillStyle = css(c1)
      ctx.beginPath(); ctx.arc(p.x + Math.cos(s.a) * d, p.y + Math.sin(s.a) * d, 1.6 * (1 - q * 0.5), 0, TAU); ctx.fill()
    }
  }
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
}
window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyF' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
    const active = document.activeElement as HTMLElement | null
    const typing = active && (active.isContentEditable || active.tagName === 'TEXTAREA' || (active.tagName === 'INPUT' && (active as HTMLInputElement).type !== 'range'))
    if (!typing) { e.preventDefault(); toggleFullscreen() }
    return
  }
  if (e.code !== 'Space' || e.repeat) return
  if (onButton() || document.querySelector('dialog[open]')) return
  e.preventDefault()
  startPress(W / 2, H / 2, 'key', false)
})
window.addEventListener('keyup', (e) => {
  if (e.code !== 'Space') return
  if (press?.id === 'key') endPress(false)
})

// ── 빅뱅 ──────────────────────────────────────────────────
function startBurst(stage: Stage) {
  // 터지기 직전 아주 짧게 안으로 오그라든다 (손맛을 위한 숨 고르기)
  charge.pending = stage
  charge.implode = 0.11
  vibrate(stage === 3 ? 40 : 22)
}

// 수집함의 우주를 다시 틀거나 실험실에서 고른 대로 터뜨릴 때 쓰는 값
interface Preset { seed: number; opts: Options; entry?: Col.Entry; custom?: boolean; shared?: boolean }
let pendingPreset: Preset | null = null
let scrollCharging = false // 스크롤로 나선을 채우는 중
let pendingAuto = false // 스크롤로 터뜨렸다 (직접 누르지 않았다)
let autoCharge: Stage | 0 = 0 // 0이 아니면 고리가 저절로 차오르는 중 (다시 보기, 실험실)

function clearShareParam() {
  try {
    const url = new URL(location.href)
    if (!url.searchParams.has(SHARE_PARAM)) return
    url.searchParams.delete(SHARE_PARAM)
    history.replaceState(null, '', url.pathname + url.search + url.hash)
  } catch { /* 막힌 주소 */ }
}

function bang(stage: Stage, x: number, y: number, auto: boolean, preset: Preset | null = null) {
  const seed = preset?.seed ?? ((Math.random() * 2 ** 32) >>> 0)
  const rand = makeRandom(seed)
  const name = pickNickname(rand)
  // 빛깔과 모양은 누른 순간 무작위로 정해진다. 다시 보기와 실험실은 정해 둔 값을 쓴다.
  // 우주의 무게도 새 우주마다 다르게 정해진다(씨앗에 따라 다시 나오고, 방문자가 직접 정했으면 그 값을 쓴다).
  const w = weightTouched ? weight : Math.round((0.3 + rand() * (coarse ? 0.9 : 1.7)) * 50) / 50
  const opts: Options = { ...randomOptions(rand, stage, w), ...preset?.opts }
  stage = opts.stage
  if (opts.weight !== weight) { weight = opts.weight; showWeight() }
  const startedAt = preset?.entry ? preset.entry.at : Date.now()
  const custom = !!(preset?.entry ? preset.entry.custom : preset?.custom)
  const shared = !!preset?.shared
  if (preset?.entry) current = preset.entry
  else if (shared) current = null
  else {
    current = { ...opts, seed, name, at: startedAt, stars: 0, custom }
    collection = Col.add(collection, current)
    Col.save(store, collection)
  }
  if (!shared) clearShareParam()
  scale = Col.scaleFor(collection.length)
  // 새 우주가 시작되면 마지막 화면에서 끊어 두던 자리도 새로 잠긴다
  stopArmed = false; stopReleased = false; stopFlash = false
  lockScroll(false)
  const c = counts()
  // 오래 누를수록 크게 터진다: 불씨는 화면 가운데에 머물고, 섬광은 구석까지 닿는다
  const spread = Math.sqrt((W * H) / (Math.PI * 0.6)) * [1, 0.62, 0.82, 1][stage]
  perf.measured = false; perf.cooldown = 2.5; perf.slow = 0
  // 색 구름은 퍼지는 꼴을 따라 놓인다. 따로 난수를 써서 물질이 놓이는 자리를 건드리지 않는다.
  const cr = makeRandom(seed ^ 0x51ed270b), cl = makeLayout(opts.clump, cr)
  const clouds = Array.from({ length: 6 }, (_, i) => {
    const pl = placeIn(cl, cr, i * 3 + 1)
    return { x: Math.cos(pl.a) * pl.d * spread * 0.85, y: Math.sin(pl.a) * pl.d * spread * 0.85, r: spread * (0.3 + cr() * 0.3), hue: i }
  })
  universe = { seed, rand, name, startedAt: new Date(startedAt), stage, auto, custom, shared, ox: x, oy: y, bornAt: now, opts, clouds, field: makeField(rand, spread, c.dust), mark: -1 }
  applyPalette()
  const slow = reduceMotion.matches ? 1.8 : 1
  sim.bang({
    stage, rand, blobs: c.blobs, dust: c.dust, slow,
    spread,
    size: clamp(Math.sqrt((W * H) / (1440 * 900)), 0.7, 1.2),
    clump: opts.clump, gravity: GRAVITY_SCALE[opts.gravity], shapeKind: opts.shape, hues: PALETTES[opts.palette].colors.length,
  })
  burst.x = x; burst.y = y
  burst.flash = [0, 0.62, 0.78, 0.95][stage]
  burst.flashColor = mix(stage === 1 ? [255, 176, 96] : stage === 2 ? [255, 228, 186] : [255, 255, 255], pal[0], 0.32)
  burst.glowT = 0
  burst.shock = stage === 3 ? 0 : -1
  burst.shake = stage === 3 && !reduceMotion.matches ? 1 : 0
  burst.rays = reduceMotion.matches ? -1 : 0
  burst.rayList = Array.from({ length: 14 + stage * 14 }, () => ({ a: Math.random() * TAU, len: 0.35 + Math.random() * 0.65, w: 0.6 + Math.random() * 1.6 }))
  showStamp(stage)
  showBirth(universe, !!preset?.entry)
  blowHero(x, y)
  renderShelf(!preset?.entry && !shared)
  gather = null
  charge.drain = 0; charge.hold = 0; charge.stage = 0
  setHint(0, false) // 저절로 터질 때는 안내가 남지 않게
  space.boom(stage) // 터진 만큼 깊게 울린다
}

// 이 우주의 빛깔: 식은 물질의 색, 이름의 색, 표시 고리의 색
type RGB = readonly [number, number, number]
let pal: ReadonlyArray<RGB> = PALETTES[0].colors
let palGlow: HTMLCanvasElement[] = []
const glowCache = new Map<string, HTMLCanvasElement>()
const css = (c: RGB) => `rgb(${c[0]},${c[1]},${c[2]})`
function applyPalette() {
  if (!universe) return
  pal = PALETTES[universe.opts.palette].colors
  palGlow = pal.map((c) => {
    const k = css(c)
    if (!glowCache.has(k)) glowCache.set(k, makeGlow(c[0], c[1], c[2]))
    return glowCache.get(k)!
  })
  document.documentElement.style.setProperty('--you1', css(pal[0]))
  document.documentElement.style.setProperty('--you2', css(pal[1]))
}
function saveCurrent() {
  if (!current || !universe) return
  Object.assign(current, universe.opts, { stars: Math.max(current.stars, sim.stars.length) })
  Col.save(store, collection)
}

// 수집함의 우주를 다시 틀거나, 실험실에서 고른 우주를 터뜨린다: 처음 화면으로 돌아가 고리가 저절로 차오른다
function launch(preset: Preset) {
  if (ui.drawer.open) ui.drawer.close()
  if (ui.lab.open) ui.lab.close()
  endPress(true)
  rewind = null
  resetUniverse()
  charge.x = W / 2; charge.y = H / 2; dot.home = false
  charge.hold = 0; charge.stage = 0; charge.drain = 0; charge.pulse = [0, 0, 0]
  fizzle = 0
  showStages(0)
  pendingPreset = preset
  autoCharge = preset.opts.stage
}

// 4번 정거장에서 물러나면 드러나는 수없이 많은 점. 실처럼 이어진 무리와 흩어진 점.
function makeField(rand: () => number, spread: number, dust: number) {
  const n = Math.min(9000, Math.round(dust * 1.6))
  const x = new Float32Array(n), y = new Float32Array(n), b = new Float32Array(n)
  const R = spread * 14
  const knots = Array.from({ length: 70 }, () => {
    const a = rand() * TAU, d = Math.sqrt(rand()) * R
    return { x: Math.cos(a) * d, y: Math.sin(a) * d, a: rand() * Math.PI, len: spread * (2 + rand() * 6) }
  })
  for (let i = 0; i < n; i++) {
    let px: number, py: number
    if (rand() < 0.72) {
      const k = knots[(rand() * knots.length) | 0]
      const t = (rand() - 0.5) * k.len
      const off = (rand() + rand() + rand() - 1.5) * spread * 0.9
      px = k.x + Math.cos(k.a) * t - Math.sin(k.a) * off
      py = k.y + Math.sin(k.a) * t + Math.cos(k.a) * off
    } else {
      const a = rand() * TAU, d = Math.sqrt(rand()) * R
      px = Math.cos(a) * d; py = Math.sin(a) * d
    }
    // 우리 물질이 있는 자리는 비워 둔다
    const d0 = Math.hypot(px, py)
    if (d0 < spread * 1.4) { const k = (spread * 1.4 + rand() * spread) / (d0 || 1); px *= k; py *= k }
    x[i] = px; y[i] = py; b[i] = 0.3 + rand() ** 2.2 * 0.7
  }
  return { x, y, b }
}

// 표시가 찍히는 점: 가장 밝은 점도, 화면 한가운데 점도 아니다. 우주에는 중심이 없다.
function pickMark(u: Universe) {
  const s = TL.expansion(1) * TL.recede(1)
  const { x, y, b } = u.field
  const cands: number[] = []
  const minD = Math.min(W, H) * 0.16
  for (let i = 0; i < x.length; i++) {
    const sx = W / 2 + x[i] * s, sy = H / 2 + y[i] * s
    if (sx < W * 0.22 || sx > W * 0.78 || sy < H * 0.15 || sy > H * 0.31) continue
    if (Math.hypot(sx - W / 2, sy - H / 2) < minD) continue
    if (b[i] < 0.4 || b[i] > 0.62) continue
    cands.push(i)
  }
  if (cands.length) return cands[(u.rand() * cands.length) | 0]
  // 마땅한 점이 없으면 평범한 밝기의 점 하나를 그 자리에 둔다
  x[0] = (W * 0.36 - W / 2) / s; y[0] = (H * 0.24 - H / 2) / s; b[0] = 0.45
  return 0
}

const josa = (stage: Stage) => (stage === 1 ? '로' : '으로') // 불씨로, 불꽃으로, 섬광으로
const ringsSVG = (n: number) =>
  [9, 6, 3].slice(3 - n).map((r) => `<circle cx="12" cy="12" r="${r + (3 - n) * 0}" />`).join('')
function showStamp(stage: Stage) {
  ui.stamp.hidden = true
  ui.stamp.querySelector('svg')!.innerHTML = ringsSVG(stage)
  ui.stamp.querySelector('span')!.textContent = `${STAGE_NAMES[stage]}${josa(stage)} 시작`
  void ui.stamp.offsetWidth
  ui.stamp.hidden = false
}

function placeRingLabel(x: number, y: number) {
  ui.ringLabel.style.left = `${x}px`
  ui.ringLabel.style.top = `${Math.min(y, H - 40)}px`
}

// ── 구석 점: 처음으로 ──────────────────────────────────────
function startRewind() {
  if (!universe || rewind) return
  endPress(true)
  lockScroll(false)
  if (reduceMotion.matches) { clearShareParam(); resetUniverse(); return }
  rewind = { t: 0, start: window.scrollY }
}
function resetUniverse() {
  universe = null
  sim.reset()
  gather = null
  gatherHintA = 0
  ignitions.length = 0
  ui.stamp.hidden = true
  ui.hero.classList.remove('blown')
  ui.birth.hidden = true
  ui.shareMsg.textContent = ''
  endingAt = 0
  current = null
  stopArmed = false; stopReleased = false; stopFlash = false
  lockScroll(false)
  orbit.tyaw = 0; orbit.tpitch = 0; orbit.yaw = 0; orbit.pitch = 0
  autoCharge = 0; pendingPreset = null; scrollCharging = false; pendingAuto = false
  cam.rot = cam.vrot = cam.u = cam.vu = 0; cam.station = 0; cam.zoom = 1
  dot.x = W / 2; dot.y = H / 2; dot.home = true
  window.scrollTo({ top: 0, behavior: 'instant' })
  readScroll(); p = pRaw
}

// ── 매 프레임 ──────────────────────────────────────────────
let last = performance.now()
function frame(ms: number) {
  const dt = Math.max(0, Math.min(0.05, (ms - last) / 1000))
  last = ms
  now = ms / 1000
  update(dt)
  render()
  drawPreview(dt)
  updateReactive(dt)
  updateObjects(dt)
  requestAnimationFrame(frame)
}

function update(dt: number) {
  readScroll()
  watchFrames(dt)
  // 빨리 스크롤해도 장면이 뭉개지지 않게 부드럽게 따라간다. 움직임 줄이기면 더 천천히.
  p += (pRaw - p) * (1 - Math.exp(-dt * (reduceMotion.matches ? 3 : 7)))
  if (Math.abs(pRaw - p) < 1e-4) p = pRaw

  // 누르지 않고 스크롤하면 화면 가운데에서 불씨로 저절로 터진다

  if (press) press.t += dt
  updateCharge(dt)
  updateStop()
  updateOrbit(dt)
  updateRewind(dt)
  updateCamera(dt)
  updateView()
  updatePull(dt)

  // 섬광은 한 번만, 0.3초 넘게 천천히 사그라든다
  burst.flash = Math.max(0, burst.flash - dt * 1.35)
  if (burst.shock >= 0) { burst.shock += dt / (reduceMotion.matches ? 1.6 : 0.9); if (burst.shock > 1) burst.shock = -1 }
  if (burst.glowT >= 0) { burst.glowT += dt / 2.2; if (burst.glowT > 1) burst.glowT = -1 }
  if (burst.rays >= 0) { burst.rays += dt / 0.75; if (burst.rays > 1) burst.rays = -1 }
  // 포인터를 따라 먼 층이 조금 밀린다 (깊이감)
  const still = coarse || reduceMotion.matches || pointer.x < -999
  par.x += ((still ? 0 : pointer.x / W - 0.5) - par.x) * (1 - Math.exp(-dt * 3))
  par.y += ((still ? 0 : pointer.y / H - 0.5) - par.y) * (1 - Math.exp(-dt * 3))
  burst.shake = Math.max(0, burst.shake - dt * 2.4)
  fizzle = Math.max(0, fizzle - dt)
  for (const g of ignitions) g.t += dt / 0.9
  // 놓으면 천천히 사그라든다. 근처를 다시 누르면 이어서 찬다.
  if (gather && !gather.held) { gather.fill -= dt / 1.6; if (gather.fill <= 0) gather = null }

  if (universe) sim.update(dt, clamp((0.42 - TL.temperature(p)) / 0.42))
  updateText()
  updatePops(dt)
}

function updateCharge(dt: number) {
  // 첫 화면에서는 마우스를 따라 한 점이 미끄러져 온다. 누르면 그 자리(누른 자리)로, 놓으면 가운데로 돌아간다.
  const follow = !coarse && !universe && !rewind && !press && !autoCharge && !scrollCharging
    && pointer.x > -999 && !document.querySelector('dialog[open]')
  const tx = dot.home ? (follow ? pointer.x : W / 2) : charge.x, ty = dot.home ? (follow ? pointer.y : H / 2) : charge.y
  const k = 1 - Math.exp(-dt * (dot.home ? (follow ? 7 : 6) : 16))
  dot.x += (tx - dot.x) * k; dot.y += (ty - dot.y) * k
  if (!dot.x) { dot.x = W / 2; dot.y = H / 2 }

  if (charge.implode > 0) {
    space.setCharge(0, false, true)
    charge.implode -= dt
    if (charge.implode <= 0) { const pre = pendingPreset, auto = pendingAuto; pendingPreset = null; pendingAuto = false; bang(charge.pending, charge.x, charge.y, auto, pre) }
    return
  }
  updateMotes(dt)
  // 누르지 않고 스크롤하면: 스크롤한 만큼 나선이 차오르고, 불씨 고리에 닿으면 터진다
  const want = !universe && !press && !autoCharge ? clamp((pRaw - 0.01) / 0.045) * (STAGE_AT[1] + 0.05) : 0
  if (press?.kind === 'charge' || autoCharge) {
    charge.hold += dt * (autoCharge ? 3 : 1)
    space.setCharge(clamp(charge.hold / STAGE_AT[3]), true)
    const st = chargeStage(charge.hold)
    if (st > charge.stage) {
      charge.stage = st
      charge.pulse[st - 1] = 1
      vibrate([0, 12, 18, 30][st])
      space.stagePing(st)
      showStages(st)
      ui.ringLabel.classList.remove('pop'); void ui.ringLabel.offsetWidth; ui.ringLabel.classList.add('pop')
    }
    placeRingLabel(charge.x, charge.y + ringOut() + 18)
    // 안내: 1단계부터도 놓아 터뜨릴 수 있다. 자리는 조금 흐르며 천천히 따라온다
    if (press?.kind === 'charge') {
      setHint(charge.stage, charge.stage >= 1)
      if (hint.on) {
        const t1 = now * 0.9 + hint.p1, t2 = now * 0.6 + hint.p2
        const tx = charge.x + Math.sin(t1) * 7 + Math.sin(t2) * 5
        const ty = Math.min(H - 26, charge.y + ringOut() + 48 + Math.cos(t1 * 0.8) * 4)
        const k = 1 - Math.exp(-dt * hint.k)
        hint.x += (tx - hint.x) * k; hint.y += (ty - hint.y) * k
        ui.releaseHint.style.left = `${hint.x.toFixed(1)}px`
        ui.releaseHint.style.top = `${hint.y.toFixed(1)}px`
      }
    } else setHint(0, false)
    if (autoCharge && charge.hold >= STAGE_AT[autoCharge] + 0.1) { const st2 = autoCharge; autoCharge = 0; startBurst(st2) }
    else if (charge.hold >= AUTO_BURST_AT) { press = null; startBurst(3) } // 버티지 못하고 저절로 터진다
    // 빛 알갱이가 점으로 빨려 든다
    const rate = 18 + charge.hold * 26
    if (Math.random() < rate * dt) sparks.push({ a: Math.random() * TAU, d: ringR() * (1.4 + Math.random()), v: 0, life: 1 })
  } else if (want > 0 || scrollCharging) {
    space.setCharge(0, false)
    if (!scrollCharging) {
      scrollCharging = true
      charge.stage = 0; charge.drain = 0; charge.pulse = [0, 0, 0]
      fizzle = 0
      showStages(0)
    }
    charge.x = W / 2; charge.y = H / 2; dot.home = true
    // 휙 넘겨도 차오르는 것이 보이게 속도를 묶는다. 다시 올리면 풀린다.
    charge.hold = want > charge.hold ? Math.min(want, charge.hold + dt * 2.2) : Math.max(want, charge.hold - dt * 3)
    placeRingLabel(charge.x, charge.y + ringOut() + 18)
    if (Math.random() < (18 + charge.hold * 26) * dt) sparks.push({ a: Math.random() * TAU, d: ringR() * (1.4 + Math.random()), v: 0, life: 1 })
    if (chargeStage(charge.hold) >= 1) {
      scrollCharging = false
      charge.stage = 1; charge.pulse[0] = 1
      showStages(1)
      pendingAuto = true
      startBurst(1)
    } else if (charge.hold <= 0 && want <= 0) scrollCharging = false
  } else if (charge.drain > 0) {
    space.setCharge(0, false)
    // 놓치면 빛이 사그라든다
    charge.hold = Math.max(0, charge.hold - dt * 2)
    if (charge.hold <= 0) { charge.drain = 0; charge.stage = 0 }
  } else {
    space.setCharge(0, false)
  }
  for (let i = 0; i < 3; i++) charge.pulse[i] = Math.max(0, charge.pulse[i] - dt * 2.5)
  for (let i = sparks.length - 1; i >= 0; i--) {
    const s = sparks[i]
    s.v += dt * 900
    s.d -= s.v * dt
    s.a += dt * 1.6
    if (s.d < 4 || !press) s.life -= dt * 4
    if (s.life <= 0 || s.d < 2) sparks.splice(i, 1)
  }
}

// 빅뱅 전의 한 점 둘레를 도는 티끌. 우주의 무게를 바꾸면 그만큼 모여들고 흩어진다.
const motes: Array<{ a: number; d: number; sp: number; sz: number; al: number; out: boolean }> = []
function updateMotes(dt: number) {
  if (universe) { motes.length = 0; return }
  const target = Math.round((12 + weight * 44) * scale)
  let live = 0
  for (const m of motes) if (!m.out) live++
  for (; live < target; live++) motes.push({ a: Math.random() * TAU, d: 0.16 + Math.random() ** 0.7 * 0.84, sp: 0.25 + Math.random() * 0.6, sz: 1.5 + Math.random() ** 3 * 3.5, al: 0, out: false })
  for (let i = motes.length - 1; i >= 0 && live > target; i--) if (!motes[i].out) { motes[i].out = true; live-- }
  const level = charge.hold / AUTO_BURST_AT
  for (let i = motes.length - 1; i >= 0; i--) {
    const m = motes[i]
    m.a += (m.sp / (0.3 + m.d)) * (1 + level * 5) * dt
    if (m.out) { m.d += dt * 0.9; m.al -= dt * 1.6; if (m.al <= 0) motes.splice(i, 1) }
    else m.al = Math.min(1, m.al + dt * 1.4)
  }
}

function updatePull(dt: number) {
  const wantHint = !!universe && !rewind && TL.stationAt(p) === 3 && sim.stars.length === 0 && !gather && !press
  gatherHintA += ((wantHint ? 1 : 0) - gatherHintA) * (1 - Math.exp(-dt * (wantHint ? 2.2 : 7)))
  if (gatherHintA < 0.005 && !wantHint) gatherHintA = 0
  const pr = press
  const gathering = !!pr && pr.kind === 'pull' && !!universe && !!gather && gather.held && gatherAllowed()
  space.setGather(gather ? clamp(gather.fill) : 0, gathering)
  if (!pr || pr.kind !== 'pull' || !universe) { sim.pull = null; return }
  const station = TL.stationAt(p)
  // 지금 정거장에서 끌기는 우주를 돌리는 데 쓴다
  if (station === 4 && (!pr.touch || pr.dragging)) { sim.pull = null; return }
  const w = toWorld(pr.x, pr.y), d = toDust(pr.x, pr.y)
  const strength = clamp(pr.t / 0.25)
  sim.pull = { x: w.x, y: w.y, dx: d.x, dy: d.y, strength, swirl: station >= 3 ? 0.35 : 0.15 }
  if (gather && gather.held && gatherAllowed()) {
    const rWorld = (gatherR() * 0.8) / Math.max(0.05, view.s)
    // 덩어리 5개 몫이면 다 찬다. 소용돌이쳐 들어온 먼지도 조금 보탠다.
    const dustR = (gatherR() * 0.8) / Math.max(0.05, view.sd)
    const amount = sim.gathered(w.x, w.y, rWorld) / (sim.meanArea() * 5) + sim.dustNear(d.x, d.y, dustR) * 4
    // 모인 양만큼 차고, 물질이 적은 곳도 오래 걸릴 뿐 실패하지 않는다
    const target = Math.min(1.05, amount)
    if (target > gather.fill) gather.fill += (target - gather.fill) * (1 - Math.exp(-dt * 1.5))
    gather.fill += dt * 0.07
    if (gather.fill >= 1) {
      const star = sim.ignite(w.x, w.y, rWorld)
      if (star) {
        ignitions.push({ x: star.x, y: star.y, t: 0, sx: gather.x, sy: gather.y })
        saveCurrent()
        renderShelf()
        vibrate(14)
        space.starIgnite()
      }
      gather = null
    }
  }
}

function updateRewind(dt: number) {
  const r = rewind
  if (!r) return
  r.t = Math.min(1, r.t + dt / 1.1)
  // 스크롤이 맨 위로 돌아가며 시계도 되감긴다
  const k = r.t < 0.5 ? 2 * r.t * r.t : 1 - (-2 * r.t + 2) ** 2 / 2
  window.scrollTo({ top: r.start * (1 - k), behavior: 'instant' })
  // 항상 새 우주다. 같은 우주를 다시 틀어 주지 않는다 (다시 보려면 수집함에서).
  if (r.t >= 1) { rewind = null; clearShareParam(); resetUniverse() }
}

// ── 글자 ──────────────────────────────────────────────────
let shownCaption = ''
let captionTimer = 0
function setCaption(text: string) {
  if (text === shownCaption) return
  const wasEmpty = !shownCaption
  shownCaption = text
  clearTimeout(captionTimer)
  ui.caption.classList.add('out')
  const fast = text.includes(TL.HOLD_CUE)
  captionTimer = window.setTimeout(() => {
    // 어절마다 감싸 포인터에 반응하게 한다
    ui.caption.textContent = ''
    const hasHold = text.includes(TL.HOLD_CUE)
    const dimLead = text === TL.CAPTIONS[3]
    ui.caption.classList.toggle('hold-prompt', hasHold)
    const addWords = (parent: Node, seg: string, indexed = false) => {
      seg.split(' ').forEach((word, wi) => {
        if (wi) parent.appendChild(document.createTextNode(' '))
        const w = document.createElement('span')
        w.className = 'w rx'
        if (indexed) w.style.setProperty('--i', String(wi))
        w.textContent = word
        parent.appendChild(w)
      })
    }
    text.split('\n').forEach((line, li) => {
      if (li && !(hasHold && li === 1)) ui.caption.append(document.createElement('br'))
      if (hasHold && li === 0) {
        const lead = document.createElement('span')
        lead.className = dimLead ? 'hold-top hold-lead' : 'hold-top'
        addWords(lead, line)
        ui.caption.append(lead)
      } else if (hasHold && line.includes(TL.HOLD_CUE)) {
        const idx = line.indexOf(TL.HOLD_CUE)
        const before = line.slice(0, idx).trim()
        const after = line.slice(idx + TL.HOLD_CUE.length).trim()
        if (before) { addWords(ui.caption, before); ui.caption.append(' ') }
        const cue = document.createElement('span')
        cue.className = 'hold-cue'
        addWords(cue, TL.HOLD_CUE, true)
        ui.caption.append(cue)
        if (after) {
          ui.caption.append(' ')
          const tail = document.createElement('span')
          tail.className = 'hold-tail'
          addWords(tail, after)
          ui.caption.append(tail)
        }
      } else {
        addWords(ui.caption, line)
      }
    })
    if (text) ui.caption.classList.remove('out')
  }, wasEmpty ? 0 : fast ? 220 : 550) // 첫 별 자막은 절반 이하로 빠르게 띄운다
}
let lastClock = ''
function updateText() {
  const banged = !!universe
  const charging = !!press && press.kind === 'charge' || charge.implode > 0 || autoCharge > 0 || scrollCharging
  const clock = banged ? TL.clockText(TL.cosmicSeconds(p)) : '빅뱅 전'
  if (clock !== lastClock) { ui.clock.textContent = clock; lastClock = clock }
  const capP = TL.stationAt(pRaw) === 3 ? pRaw : p
  setCaption(charging || rewind || !banged ? '' : TL.captionAt(capP, banged, sim.stars.length))
  updateLanding(banged, charging)
  const showLabel = charging || fizzle > 0
  ui.ringLabel.classList.toggle('out', !showLabel)
  if (fizzle > 0 && fizzle < 0.4) ui.ringLabel.classList.add('out')
  ui.cue.style.opacity = banged && !charging && pRaw < 0.02 && now - universe!.bornAt > 1.6 ? '1' : '0'
  // 뜨거운 안개로 바탕이 밝은 동안에는 글자를 어둡게 한다
  const heatA = clamp((TL.temperature(p) - 0.3) / 0.7)
  document.body.classList.toggle('bright', banged && !rewind && heatA * 0.34 + TL.fog(p) * 0.45 > 0.42)
  const n = sim.stars.length
  ui.count.textContent = n > 1 && TL.stationAt(p) === 3 ? `별 ${n}개` : ''
  ui.mark.style.opacity = String(markPos.a)
  if (markPos.a > 0) ui.mark.style.transform = `translate(${markPos.x}px, ${markPos.y - 8}px)`
  if (pRaw > 0.8) updateMine()
}

function bornFor(sec: number) {
  sec = Math.max(0, Math.floor(sec))
  if (sec < 60) return `${sec}초`
  if (sec < 3600) return `${Math.floor(sec / 60)}분 ${sec % 60}초`
  if (sec < 86400) return `${Math.floor(sec / 3600)}시간 ${Math.floor((sec % 3600) / 60)}분`
  return `${Math.floor(sec / 86400)}일 ${Math.floor((sec % 86400) / 3600)}시간`
}
// 다시 보는 우주는 처음 터뜨린 때부터 센다
const ageOf = (u: Universe) => bornFor((Date.now() - u.startedAt.getTime()) / 1000)
const when = (d: Date, year: boolean) =>
  `${year ? `${d.getFullYear()}년 ` : ''}${d.getMonth() + 1}월 ${d.getDate()}일 ${d.getHours()}시 ${d.getMinutes()}분`
let lastMine = ''
let metaKey = ''
let metaStars: HTMLElement | null = null, metaAge: HTMLElement | null = null
// 줄은 한 번만 감싼다(어절마다 포인터에 반응하게). 숫자는 값만 바꾼다.
function paintMeta(u: Universe) {
  const k = `${PALETTES[u.opts.palette].name}|${CLUMPS[u.opts.clump]}`
  if (k === metaKey) return
  metaKey = k
  ui.meta.innerHTML = `${PALETTES[u.opts.palette].name} 빛 · ${CLUMPS[u.opts.clump]} 꼴 · 별 <b></b>개 · 태어난 지 <b></b>`
  splitWords(ui.meta)
  const b = ui.meta.querySelectorAll('b')
  metaStars = b[0]; metaAge = b[1]
}
function updateMine() {
  const u = universe
  if (!u) return
  // "태어난 지"는 실제로 흐르는 시간이다. 구석 시계의 138억 년과 대비된다.
  const stars = sim.stars.length
  const shown = endingAt ? Math.round(stars * clamp((now - endingAt - 2.4) / 0.9)) : 0
  const key = `${u.name}|${u.stage}|${u.opts.palette}|${shown}|${ageOf(u)}`
  if (key === lastMine) return
  lastMine = key
  if (ui.nick.dataset.name !== u.name) { setNick(ui.nick, u.name); fitNick(ui.nick) }
  paintMeta(u)
  if (metaStars) metaStars.textContent = String(shown)
  if (metaAge) metaAge.textContent = ageOf(u)
  ui.nick.title = `${when(u.startedAt, true)}에 ${STAGE_NAMES[u.stage]}${josa(u.stage)} 시작`
}

// 공유: 기기의 공유 창, 실패하거나 없으면 글과 주소를 복사한다. 다른 주소로 이동하지 않는다.
ui.share.addEventListener('click', async () => {
  const u = universe
  if (!u) return
  const url = shareUrl(location.href, u.seed, u.opts, u.custom)
  const text = `나는 ${when(u.startedAt, false)}에 '${u.name}'를 시작했다. ${STAGE_NAMES[u.stage]}, 별 ${sim.stars.length}개. 당신의 우주는?`
  if (navigator.share) {
    try { await navigator.share({ title: 'YOU ARE HERE', text, url }); return }
    catch (e) { if ((e as Error).name === 'AbortError') return }
  }
  try {
    await navigator.clipboard.writeText(`${text}\n${url}`)
    ui.shareMsg.textContent = '글과 주소를 복사했습니다'
    ui.share.classList.remove('done'); void ui.share.offsetWidth; ui.share.classList.add('done')
  } catch {
    ui.shareMsg.textContent = `${text}\n${url}`
    ui.shareMsg.style.userSelect = 'text'
  }
})

// 이미지 저장: 터진 뒤 열기가 조금 식어 빛깔과 모양이 밝게 드러난 우주를 1200x1200 카드에 그려 PNG로 내려받는다.
function renderCard(u: Universe): HTMLCanvasElement {
  const S = 1200
  const out = document.createElement('canvas')
  out.width = S; out.height = S
  const c = out.getContext('2d')!
  const cx = S / 2, cy = 510
  const targetR = [0, 365, 425, 470][u.stage]
  const sc = targetR / Math.max(sim.spread, 1)
  const dsc = sc * (0.36 / 0.62)
  const rot = view.rot + orbit.yaw
  const rc = Math.cos(rot), rs = Math.sin(rot)
  const t = sim.time
  // 터진 직후(T=1)보다 아주 조금 뒤: 뜨거운 안개가 살짝 열리며 이 우주의 빛깔과 모양이 또렷해진다
  const T = 0.64
  const TH = T * STAGE_HEAT[u.stage]
  const cool = clamp((0.85 - T) / 0.6)
  const glowImg = TH > 0.75 ? GLOW.white : TH > 0.5 ? GLOW.warm : GLOW.orange
  const bgGlow = TH > 0.8 ? GLOW.white : TH > 0.5 ? GLOW.warm : GLOW.orange

  c.fillStyle = '#000'
  c.fillRect(0, 0, S, S)

  // 열기가 조금 식은 바탕 빛과 피어오르는 색 구름
  c.globalCompositeOperation = 'lighter'
  glow(bgGlow, cx, cy, S * 0.98, 0.25, c)
  glow(palGlow[0], cx, cy, S * 0.82, 0.2, c)
  const ca = t * 0.079 * sim.swirl + rot, cc = Math.cos(ca), cs2 = Math.sin(ca)
  for (const cl of u.clouds) {
    glow(palGlow[cl.hue % palGlow.length], cx + (cl.x * cc - cl.y * cs2) * sc, cy + (cl.x * cs2 + cl.y * cc) * sc, cl.r * sc, 0.14, c)
  }
  c.globalCompositeOperation = 'source-over'

  // 펼쳐진 배경 먼지 (이 우주의 빛깔이 은은하게 스민다)
  const n = sim.settledDustCount
  const dc = tempRGB(T)
  const baseDust: RGB = [lerp(dc[0], 150, 1 - T), lerp(dc[1], 160, 1 - T), lerp(dc[2], 190, 1 - T)]
  for (let k = 0; k < 3; k++) {
    c.fillStyle = css3(mix(baseDust, pal[k % pal.length], cool * 0.72))
    c.globalAlpha = 0.76
    for (let i = k; i < n; i += 3) {
      const x = cx + (sim.sdx[i] * rc - sim.sdy[i] * rs) * dsc
      const y = cy + (sim.sdx[i] * rs + sim.sdy[i] * rc) * dsc
      if (x < -4 || x > S + 4 || y < -4 || y > S + 4) continue
      const sz = sim.sdsz[i]
      const r = sz * 1.2
      if (sz > 1.55) {
        c.fillRect(x - r * 1.8, y - 0.5, r * 3.6, 1)
        c.fillRect(x - 0.5, y - r * 1.8, 1, r * 3.6)
      } else c.fillRect(x - r / 2, y - r / 2, r, r)
    }
  }

  // 펼쳐진 덩어리 (빛 번짐이 살짝 식어 제 빛깔과 모양이 밝게 빛난다)
  const stars = sim.stars
  const rScale = u.stage === 1 ? 1.02 : 1.15
  for (const b of sim.settledBlobs) {
    const x = cx + (b.x * rc - b.y * rs) * sc
    const y = cy + (b.x * rs + b.y * rc) * sc
    const r = Math.max(2, b.r * rScale)
    if (x < -r * 5 || x > S + r * 5 || y < -r * 5 || y > S + r * 5) continue
    const bt = clamp(TH - Math.abs(b.tint) * 0.12 * T)
    const pc = pal[b.hue % pal.length]
    const col = mix(tempRGB(bt), pc, Math.max(cool * 0.85, 0.44))
    c.globalCompositeOperation = 'lighter'
    glow(b.tint > 0.15 ? palGlow[b.hue % palGlow.length] : glowImg, x, y, r * 3.9, 0.26, c)
    glow(palGlow[b.hue % palGlow.length], x, y, r * 2.4, 0.14, c)
    c.globalCompositeOperation = 'source-over'
    c.globalAlpha = 0.94
    drawShape(c, b.verts, x, y, r * 0.84, b.ang + rot, rgb(col))
  }

  // 켠 별이 있으면 함께 밝힌다
  c.globalCompositeOperation = 'lighter'
  for (const st of stars) {
    const x = cx + (st.x * rc - st.y * rs) * sc, y = cy + (st.x * rs + st.y * rc) * sc
    const lv = starLevel(st)
    const r = Math.max(2, st.r * 1.15)
    glow(palGlow[1 % palGlow.length], x, y, r * 15 + 36, 0.25 * lv, c)
    glow(GLOW.star, x, y, r * 9 + 22, 0.8 * lv, c)
    glow(GLOW.white, x, y, r * 2.8, lv, c)
    const L = (r * 11 + 36) * lv
    c.globalAlpha = 0.35 * lv
    c.fillStyle = 'rgb(255,240,214)'
    c.fillRect(x - L, y - 0.8, L * 2, 1.6)
    c.fillRect(x - 0.8, y - L, 1.6, L * 2)
  }

  // 옅은 여운 안개 한 겹
  glow(GLOW.warm, cx, cy, S * 1.1, 0.03, c)
  c.globalCompositeOperation = 'source-over'
  c.globalAlpha = 1

  // 위쪽 표지 바탕 그늘
  const topFade = c.createLinearGradient(0, 0, 0, 130)
  topFade.addColorStop(0, 'rgba(0,0,0,0.48)')
  topFade.addColorStop(1, 'rgba(0,0,0,0)')
  c.fillStyle = topFade
  c.fillRect(0, 0, S, 130)

  // 아래쪽 글자 바탕 그늘
  const fade = c.createLinearGradient(0, 770, 0, S)
  fade.addColorStop(0, 'rgba(0,0,0,0)')
  fade.addColorStop(0.54, 'rgba(0,0,0,0.68)')
  fade.addColorStop(1, 'rgba(0,0,0,0.92)')
  c.fillStyle = fade
  c.fillRect(0, 770, S, S - 770)

  const font = "'Noto Serif KR', 'Apple SD Gothic Neo', 'Malgun Gothic', serif"
  c.textAlign = 'center'
  c.textBaseline = 'middle'

  // YOU ARE HERE 표식: 한가운데가 아닌 평범한 점 하나에 고리와 꺾은 선을 잇는다
  const markCands: Array<[number, number]> = []
  for (let i = 0; i < n; i++) {
    const sz = sim.sdsz[i]
    if (sz < 0.75 || sz > 1.55) continue
    const px = cx + (sim.sdx[i] * rc - sim.sdy[i] * rs) * dsc
    const py = cy + (sim.sdx[i] * rs + sim.sdy[i] * rc) * dsc
    if (px < 200 || px > 920 || py < 160 || py > 430) continue
    if (Math.hypot(px - cx, py - cy) < 165) continue
    markCands.push([px, py])
  }
  const [mx, my] = markCands.length ? markCands[u.seed % markCands.length] : [420, 270]
  const mrr = 15
  c.globalCompositeOperation = 'lighter'
  glow(GLOW.star, mx, my, mrr * 3.1, 0.48, c)
  c.globalCompositeOperation = 'source-over'
  c.fillStyle = '#fff'
  c.beginPath(); c.arc(mx, my, 2.3, 0, TAU); c.fill()
  c.strokeStyle = css(pal[0])
  c.lineWidth = 2.4
  c.beginPath(); c.arc(mx, my, mrr, 0, TAU); c.stroke()
  c.globalAlpha = 0.34
  c.lineWidth = 1.4
  c.beginPath(); c.arc(mx, my, mrr + 13, 0, TAU); c.stroke()
  c.globalAlpha = 1
  const mside = mx > 660 ? -1 : 1
  c.strokeStyle = 'rgba(244,241,234,0.92)'
  c.lineWidth = 2
  c.beginPath()
  c.moveTo(mx + mside * mrr * 0.72, my - mrr * 0.72)
  c.lineTo(mx + mside * 44, my - 44)
  c.lineTo(mx + mside * 72, my - 44)
  c.stroke()
  c.shadowColor = 'rgba(0,0,0,0.85)'
  c.shadowBlur = 12
  c.font = `500 18px ${font}`
  c.fillStyle = 'rgba(244,241,234,0.94)'
  c.textAlign = mside > 0 ? 'left' : 'right'
  c.fillText('Y O U   A R E   H E R E', mx + mside * 84, my - 44)
  c.shadowBlur = 0
  c.textAlign = 'center'

  // 우주 이름 ("우주"는 본 이름보다 작게 붙인다)
  const baseName = u.name.replace(/ 우주$/, '')
  const hasSuffix = baseName !== u.name
  let titleSize = 80
  const measureTitle = (sz: number) => {
    c.font = `600 ${sz}px ${font}`
    const w1 = c.measureText(baseName).width
    if (!hasSuffix) return { w1, w2: 0, gap: 0 }
    c.font = `500 ${Math.round(sz * 0.42)}px ${font}`
    const w2 = c.measureText('우주').width
    return { w1, w2, gap: Math.round(sz * 0.22) }
  }
  let m = measureTitle(titleSize)
  if (m.w1 + m.gap + m.w2 > S - 140) {
    titleSize = Math.floor(titleSize * ((S - 140) / (m.w1 + m.gap + m.w2)))
    m = measureTitle(titleSize)
  }
  const totalW = m.w1 + m.gap + m.w2
  const startX = cx - totalW / 2
  const grad = c.createLinearGradient(startX, 0, startX + m.w1, 0)
  grad.addColorStop(0, css(pal[0]))
  grad.addColorStop(1, css(pal[1 % pal.length]))
  c.textAlign = 'left'
  c.textBaseline = 'alphabetic'
  c.shadowColor = 'rgba(0,0,0,0.6)'
  c.shadowBlur = 18
  c.font = `600 ${titleSize}px ${font}`
  c.fillStyle = grad
  c.fillText(baseName, startX, 1028)
  if (hasSuffix) {
    c.font = `500 ${Math.round(titleSize * 0.42)}px ${font}`
    c.fillStyle = 'rgba(244,241,234,0.88)'
    c.fillText('우주', startX + m.w1 + m.gap, 1026)
  }
  c.shadowBlur = 0
  c.textAlign = 'center'
  c.textBaseline = 'middle'

  // 우주 설명과 주소
  c.font = `400 24px ${font}`
  c.fillStyle = 'rgba(244,241,234,0.78)'
  c.fillText(`${PALETTES[u.opts.palette].name} 빛 · ${CLUMPS[u.opts.clump]} 꼴 · ${STAGE_NAMES[u.stage]} · 별 ${stars.length}개`, cx, 1084)
  if (location.host) {
    c.font = `400 18px ${font}`
    c.fillStyle = 'rgba(244,241,234,0.42)'
    c.fillText(location.host, cx, 1138)
  }
  return out
}

ui.saveImg.addEventListener('click', async () => {
  const u = universe
  if (!u) return
  try {
    if (document.fonts?.ready) await document.fonts.ready
    const card = renderCard(u)
    const blob = await new Promise<Blob | null>((resolve) => card.toBlob(resolve, 'image/png'))
    if (!blob) throw new Error('blob')
    const blobUrl = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = blobUrl
    a.download = `${u.name.replace(/\s+/g, '-')}.png`
    document.body.append(a)
    a.click()
    a.remove()
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000)
    ui.shareMsg.textContent = '이미지를 저장했습니다'
    ui.saveImg.classList.remove('done'); void ui.saveImg.offsetWidth; ui.saveImg.classList.add('done')
  } catch {
    ui.shareMsg.textContent = '저장에 실패했습니다'
  }
})

// ── 랜딩 글자: 머리글, 정거장 메뉴, 정거장 숫자, 이름, 마지막 화면 ─────────
// 글자를 하나씩 쪼갠다. 화면 낭독기는 원문(aria-label)을 읽는다.
function split(el: HTMLElement, text = el.textContent ?? '', react = false) {
  el.setAttribute('aria-label', text)
  el.textContent = ''
  let i = 0
  text.split(' ').forEach((word, wi) => {
    if (wi) el.append(' ')
    const w = document.createElement('span')
    w.className = 'w'
    w.setAttribute('aria-hidden', 'true')
    for (const c of word) {
      const ch = document.createElement('span')
      ch.className = react ? 'ch rx' : 'ch'
      ch.textContent = c
      ch.dataset.c = c
      ch.style.setProperty('--i', String(i++))
      w.append(ch)
    }
    el.append(w)
  })
  return [...el.querySelectorAll<HTMLElement>('.ch')]
}

// 어절 단위로 감싼다. 띄어쓰기 없이 붙은 조사는 앞 어절과 한 덩어리로 둔다.
function splitWords(el: HTMLElement) {
  const nodes = [...el.childNodes]
  el.textContent = ''
  let cur: HTMLElement | null = null
  let d = 0
  const add = (n: Node) => {
    if (!cur) {
      cur = document.createElement('span')
      cur.className = 'w rx'
      cur.style.setProperty('--d', String(d++))
      el.append(cur)
    }
    cur.append(n)
  }
  for (const n of nodes) {
    if (n.nodeName === 'BR') { el.append(n); cur = null; continue }
    if (n.nodeType !== Node.TEXT_NODE) { add(n); continue }
    for (const part of (n.textContent ?? '').split(/(\s+)/)) {
      if (!part) continue
      if (/^\s+$/.test(part)) { el.append(' '); cur = null } else add(document.createTextNode(part))
    }
  }
}

// 글자가 잠깐 다른 글자로 뒤섞였다가 왼쪽부터 제자리를 찾는다
const POOL = '가나다라마바사아자차카타파하'
function scramble(chars: HTMLElement[]) {
  if (reduceMotion.matches) return
  chars.forEach((c, i) => {
    const final = c.dataset.c ?? ''
    clearInterval(Number(c.dataset.t))
    let n = 0
    const t = window.setInterval(() => {
      if (n++ >= 3 + i) { c.textContent = final; clearInterval(t); return }
      c.textContent = POOL[(Math.random() * POOL.length) | 0]
    }, 45)
    c.dataset.t = String(t)
  })
}

function setNick(el: HTMLElement, name: string) {
  const base = name.replace(/ 우주$/, '')
  if (el.dataset.name === name) return
  el.dataset.name = name
  el.setAttribute('aria-label', name)
  el.textContent = ''
  // 글자마다 따로 빛나고 따로 밀린다. 이름은 줄을 바꾸지 않는다(fitNick이 자리에 맞게 줄인다).
  let i = 0
  let last: HTMLElement | null = null
  base.split(' ').forEach((word, wi) => {
    if (wi) el.append(' ')
    const w = document.createElement('span')
    w.className = 'w'
    w.setAttribute('aria-hidden', 'true')
    for (const c of word) {
      const ch = document.createElement('span')
      ch.className = 'ch rx'
      ch.textContent = c
      ch.style.setProperty('--i', String(i++))
      w.append(ch)
    }
    el.append(w)
    last = w
  })
  const small = document.createElement('small')
  small.textContent = '우주'
  ;(last ?? el).append(small)
}

// 이름이 한 줄에 들어가게 글자 크기를 줄인다. "민들레 홀 / 씨"처럼 어색하게 끊기지 않게.
function fitNick(el: HTMLElement) {
  if (!el.dataset.name || !el.offsetParent) return
  el.style.fontSize = ''
  el.style.animation = 'none' // 모여드는 연출 중의 넓은 글자 사이로 재지 않게
  const room = Math.min(el.parentElement!.clientWidth, window.innerWidth - 24)
  const need = el.scrollWidth
  if (need > room) el.style.fontSize = `${(parseFloat(getComputedStyle(el).fontSize) * room / need * 0.98).toFixed(1)}px`
  el.style.animation = ''
}
window.addEventListener('resize', () => { fitNick(ui.nick); fitNick(ui.birth.querySelector<HTMLElement>('.birth-name')!) })

// 터진 직후 화면 가운데에 이 우주의 이름
function showBirth(u: Universe, replay: boolean) {
  const q = (c: string) => ui.birth.querySelector<HTMLElement>(c)!
  setNick(q('.birth-name'), u.name)
  q('.birth-no').textContent = u.shared ? '공유받은 우주' : replay ? '다시 보는 우주' : `${collection.length}번째 우주`
  q('.birth-sub').textContent = `${PALETTES[u.opts.palette].name} 빛 · ${CLUMPS[u.opts.clump]} 꼴 · ${STAGE_NAMES[u.stage]}${josa(u.stage)} 시작`
  // 다음에는 더 오래 눌러 보게 이끈다
  q('.birth-hint').textContent = u.shared ? (u.custom ? '실험실에서 만든 우주입니다' : '') : replay ? '' : current?.custom ? '실험실에서 만든 우주입니다' : u.auto ? '직접 누르면 더 크게 터뜨릴 수 있습니다'
    : u.stage < 3 ? `더 오래 누르면 ${STAGE_NAMES[u.stage + 1]}까지 커집니다` : '가장 큰 폭발입니다'
  ui.birth.classList.add('out')
  ui.birth.hidden = false
  fitNick(q('.birth-name'))
}

// ── 우주 수집함과 실험실 ─────────────────────────────────────
const optsOf = (e: Options): Options => ({ stage: e.stage, weight: e.weight, palette: e.palette, shape: e.shape, clump: e.clump, gravity: e.gravity })
function orb(e: Options, cls = '') {
  const i = document.createElement('i')
  const c = PALETTES[e.palette].colors
  i.className = `orb ${cls}`
  i.style.setProperty('--c', css(c[0]))
  i.style.setProperty('--c2', css(c[1]))
  return i
}
function renderShelf(pop = false) {
  const n = collection.length
  // 모은 우주가 없을 때는 수집함 도구를 보여 주지 않는다. 판은 단추를 누를 때만 열리고 닫으면 숨는다
  ui.shelfOpen.hidden = n === 0
  ui.shelfCount.textContent = String(n)
  ui.shelfOpen.setAttribute('aria-label', `우주 수집함 열기. 우주 ${n}개`)
  ui.shelfOpen.querySelector('.orbs')!.replaceChildren(...collection.slice(0, 6).map((e, i) => orb(e, pop && i === 0 ? 'new' : '')))
  ui.labOpen.hidden = n === 0
  if (ui.drawer.open) renderDrawer()
}
function renderDrawer() {
  const n = collection.length
  ui.drawerSum.textContent = n
    ? `우주 ${n}개 · 규모 ${scale.toFixed(2)}배. 모을수록 다음 우주가 커집니다. 누르면 그 우주를 다시 봅니다.`
    : '아직 터뜨린 우주가 없습니다. 첫 화면에서 누르고 있어 보세요.'
  ui.drawerMeter.style.transform = `scaleX(${Math.min(1, n / 24)})`
  ui.drawerClear.hidden = n === 0
  ui.drawerList.replaceChildren(...collection.map((e) => {
    const li = document.createElement('li')
    const b = document.createElement('button')
    b.type = 'button'
    b.className = e === current ? 'uni now' : 'uni'
    const name = document.createElement('span')
    name.className = 'uni-name'
    name.textContent = e.name // 저장소에서 온 글자라 그대로 글자로만 넣는다
    name.style.setProperty('--c', css(PALETTES[e.palette].colors[0]))
    name.style.setProperty('--c2', css(PALETTES[e.palette].colors[1]))
    const meta = document.createElement('span')
    meta.className = 'uni-meta'
    meta.textContent = `${STAGE_NAMES[e.stage]} · ${PALETTES[e.palette].name} · ${CLUMPS[e.clump]} · 별 ${e.stars}개${e.custom ? ' · 직접 만듦' : ''} · ${when(new Date(e.at), false)}`
    const play = document.createElement('span')
    play.className = 'uni-play'
    play.textContent = e === current ? '지금 우주' : '다시 보기'
    b.append(orb(e), name, meta, play)
    b.addEventListener('click', () => launch({ seed: e.seed, opts: optsOf(e), entry: e }))
    li.append(b)
    return li
  }))
}
function openPanel(d: HTMLDialogElement) {
  endPress(true)
  for (const o of [ui.drawer, ui.lab]) if (o !== d && o.open) o.close()
  if (!d.open) d.showModal()
}
for (const d of [ui.drawer, ui.lab]) {
  d.addEventListener('click', (e) => {
    const r = d.getBoundingClientRect()
    const outside = e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
    if ((outside && e.target === d) || (e.target as Element).closest('[data-close]')) d.close()
  })
}
const openDrawer = () => { clearArmed = 0; ui.drawerClear.textContent = '수집함 비우기'; renderDrawer(); openPanel(ui.drawer) }
ui.shelfOpen.addEventListener('click', openDrawer)
// 비우기는 되돌릴 수 없어서 두 번 눌러야 한다
let clearArmed = 0
ui.drawerClear.addEventListener('click', () => {
  if (Date.now() - clearArmed > 4000) { clearArmed = Date.now(); ui.drawerClear.textContent = '정말 비울까요? 한 번 더 누르세요'; return }
  collection = []
  current = null
  Col.save(store, collection)
  scale = Col.scaleFor(0)
  clearArmed = 0
  ui.drawerClear.textContent = '수집함 비우기'
  renderShelf()
})

// 실험실: 재료를 그림 타일로 고르고, 유리구슬 속 작은 우주로 미리 본다.
// 빛깔·모양·중력·무게는 지금 우주에도 바로 비치고, 폭발 세기와 퍼지는 꼴은 새로 터뜨려야 바뀐다.
const svg = (inner: string) => `<svg viewBox="0 0 48 48" aria-hidden="true">${inner}</svg>`
const dots = (pts: Array<[number, number]>, r = 1.3) => pts.map(([x, y]) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}" fill="currentColor" stroke="none" />`).join('')
function shapeGlyph(kind: number, cx = 24, cy = 24, r = 13, seed = 5): string {
  if (kind === 3) return shapeGlyph(2, 15, 16, 7) + shapeGlyph(4, 33, 20, 7) + shapeGlyph(1, 20, 34, 7) + shapeGlyph(5, 35, 36, 4)
  const v = makeVerts(kind, makeRandom(seed))
  if (!v) return `<circle cx="${cx}" cy="${cy}" r="${r * 0.85}" fill="currentColor" stroke="none" />`
  if (!v.length) return `<circle cx="${cx}" cy="${cy}" r="${r * 0.75}" stroke-width="${r * 0.28}" />`
  let d = ''
  for (let i = 0; i < v.length; i += 2) d += `${i ? 'L' : 'M'}${(cx + v[i] * r).toFixed(1)} ${(cy + v[i + 1] * r).toFixed(1)}`
  return `<path d="${d}Z" fill="currentColor" stroke="none" />`
}
const LAB: Array<{ key: keyof Options; title: string; items: readonly string[]; base: number; live: boolean; glyph: (i: number) => string }> = [
  {
    key: 'stage', title: '폭발 세기', items: STAGE_NAMES.slice(1), base: 1, live: false,
    glyph: (i) => svg([6, 12, 18].slice(0, i + 1).map((r) => `<circle cx="24" cy="24" r="${r}" stroke="${css(LEVEL_RGB[i])}" />`).join('') + `<circle cx="24" cy="24" r="2.2" fill="${css(LEVEL_RGB[i])}" stroke="none" />`),
  },
  {
    key: 'clump', title: '퍼지는 꼴', items: CLUMPS, base: 0, live: false,
    glyph: (k) => { const r = makeRandom(11 + k), l = makeLayout(k, r); return svg(dots(Array.from({ length: 56 }, (_, i) => { const p = placeIn(l, r, i); return [24 + Math.cos(p.a) * p.d * 20, 24 + Math.sin(p.a) * p.d * 20] }))) },
  },
  {
    key: 'palette', title: '빛깔', items: PALETTES.map((x) => x.name), base: 0, live: true,
    glyph: (i) => { const c = PALETTES[i].colors; return `<i class="pal" style="--c:${css(c[0])};--c2:${css(c[1])};--c3:${css(c[c.length - 1])}"></i>` },
  },
  { key: 'shape', title: '입자 모양', items: SHAPES, base: 0, live: true, glyph: (k) => svg(shapeGlyph(k)) },
  {
    key: 'gravity', title: '중력', items: GRAVITIES, base: 0, live: true,
    glyph: (k) => svg(`<circle cx="24" cy="24" r="3" fill="currentColor" stroke="none" />` + dots(Array.from({ length: 11 }, (_, i) => { const a = i * 2.4, d = [18, 12.5, 7.5][k] * (0.8 + ((i * 7) % 5) / 12); return [24 + Math.cos(a) * d, 24 + Math.sin(a) * d] }), 1.5)),
  },
]
ui.labGroups.innerHTML = LAB.map((g) => `<fieldset><legend><span>${g.title}</span><b data-val="${g.key}"></b>${g.live ? '' : '<small>새로 터뜨릴 때</small>'}</legend><div class="tiles">${
  g.items.map((name, i) => `<label class="tile" title="${name}"><input type="radio" name="${g.key}" value="${i + g.base}" /><span class="glyph">${g.glyph(i)}</span><span class="sr">${name}</span></label>`).join('')}</div></fieldset>`).join('')
function labOpts(): Options {
  const f = new FormData(ui.labForm)
  const n = (k: keyof Options) => Number(f.get(k) ?? 0)
  return { stage: (n('stage') || 1) as Stage, weight: parseFloat(ui.labWeight.value), palette: n('palette'), shape: n('shape'), clump: n('clump'), gravity: n('gravity') }
}
function setLab(o: Options) {
  for (const g of LAB) {
    const el = ui.labForm.querySelector<HTMLInputElement>(`input[name="${g.key}"][value="${o[g.key]}"]`)
    if (el) el.checked = true
  }
  ui.labWeight.value = String(o.weight)
  syncLab()
}

// 유리구슬 속 작은 우주: 고른 재료대로 입자가 자리를 옮기고 색과 모양이 바뀐다
interface Part { u: number[]; x: number; y: number; tx: number; ty: number; hue: number; sz: number; verts: Float32Array | null; al: number; spin: number }
const pv = {
  cv: $<HTMLCanvasElement>('lab-preview'), parts: [] as Part[], rot: 0, opts: null as Options | null, size: 0, shake: 0,
  clouds: [] as Array<{ x: number; y: number }>,
}
function syncLab() {
  const o = labOpts()
  const prev = pv.opts
  if (!pv.parts.length) {
    for (let i = 0; i < 200; i++) pv.parts.push({ u: [Math.random(), Math.random(), Math.random(), Math.random()], x: 0, y: 0, tx: 0, ty: 0, hue: i, sz: 1.3 + Math.random() ** 2 * 2.4, verts: null, al: 0, spin: (Math.random() - 0.5) * 2 })
  }
  if (!prev || prev.clump !== o.clump || prev.stage !== o.stage || prev.gravity !== o.gravity) {
    const r = makeRandom(11 + o.clump), l = makeLayout(o.clump, r)
    const sc = [1, 0.6, 0.8, 1][o.stage]
    pv.parts.forEach((p, i) => {
      let j = 0
      const pl = placeIn(l, () => p.u[j++ % 4], i)
      p.tx = Math.cos(pl.a) * pl.d * sc; p.ty = Math.sin(pl.a) * pl.d * sc
    })
    // 중력이 셀수록 가까운 무리로 끌려 모인다
    const g = [0, 0.2, 0.5][o.gravity]
    const cs = pv.parts.slice(0, 9).map((p) => ({ x: p.tx, y: p.ty }))
    pv.clouds = cs.slice(0, 3)
    pv.parts.forEach((p, i) => { if (i >= 9) { const c = cs[i % 9]; p.tx = lerp(p.tx, c.x, g); p.ty = lerp(p.ty, c.y, g) } })
  }
  if (!prev || prev.shape !== o.shape) for (const p of pv.parts) p.verts = makeVerts(o.shape, Math.random)
  pv.opts = o
  const c = PALETTES[o.palette].colors
  ui.lab.style.setProperty('--lab1', css(c[0]))
  ui.lab.style.setProperty('--lab2', css(c[1]))
  for (const g of LAB) ui.labForm.querySelector(`[data-val="${g.key}"]`)!.textContent = g.items[(o[g.key] as number) - g.base]
  ui.labWeightName.textContent = weightName(o.weight)
  ui.labWeight.style.setProperty('--v', String(o.weight / 2))
  ui.labRecipe.textContent = `${STAGE_NAMES[o.stage]} · ${CLUMPS[o.clump]} · ${PALETTES[o.palette].name} · ${SHAPES[o.shape]} · 중력 ${GRAVITIES[o.gravity]} · ${weightName(o.weight)}`
}
function glowOf(c: RGB) {
  const k = css(c)
  if (!glowCache.has(k)) glowCache.set(k, makeGlow(c[0], c[1], c[2]))
  return glowCache.get(k)!
}
function drawPreview(dt: number) {
  const o = pv.opts
  if (!o || !ui.lab.open) return
  const size = pv.cv.clientWidth
  if (!size) return
  if (size !== pv.size) { pv.size = size; pv.cv.width = pv.cv.height = Math.round(size * dpr) }
  const c = pv.cv.getContext('2d')!
  c.setTransform(dpr, 0, 0, dpr, 0, 0)
  c.clearRect(0, 0, size, size)
  const still = reduceMotion.matches
  if (!still) pv.rot += dt * (o.clump === 3 ? 0.4 : o.clump === 4 ? 0.22 : 0.07)
  pv.shake = Math.max(0, pv.shake - dt * 2)
  const R = size * 0.43, cx = size / 2, cy = size / 2
  const cs = Math.cos(pv.rot), sn = Math.sin(pv.rot)
  const colors = PALETTES[o.palette].colors
  const active = Math.round(70 + o.weight * 65)
  const img = (g: HTMLCanvasElement, x: number, y: number, r: number, a: number) => { c.globalAlpha = Math.min(1, a); c.drawImage(g, x - r, y - r, r * 2, r * 2) }
  c.globalCompositeOperation = 'lighter'
  // 색 구름과 한가운데의 불씨
  pv.clouds.forEach((p, i) => img(glowOf(colors[i % colors.length]), cx + (p.x * cs - p.y * sn) * R, cy + (p.x * sn + p.y * cs) * R, R * 0.75, 0.2))
  img(glowOf(LEVEL_RGB[o.stage - 1]), cx, cy, R * (0.3 + o.stage * 0.14) * (1 + Math.sin(now * 2.2) * 0.05), 0.55)
  const k = still ? 1 : 1 - Math.exp(-dt * 4.5)
  pv.parts.forEach((p, i) => {
    p.x += (p.tx - p.x) * k; p.y += (p.ty - p.y) * k
    p.al += ((i < active ? 1 : 0) - p.al) * (still ? 1 : 1 - Math.exp(-dt * 5))
    if (p.al < 0.02) return
    const jx = (Math.random() - 0.5) * pv.shake * 14, jy = (Math.random() - 0.5) * pv.shake * 14
    const x = cx + (p.x * cs - p.y * sn) * R + jx, y = cy + (p.x * sn + p.y * cs) * R + jy
    const col = colors[p.hue % colors.length]
    img(glowOf(col), x, y, p.sz * 3.4, 0.4 * p.al)
    c.globalAlpha = 0.95 * p.al
    drawShape(c, p.verts, x, y, p.sz * 1.25, pv.rot * 2 + now * p.spin, css(col), 1.2)
  })
  c.globalCompositeOperation = 'source-over'
  c.globalAlpha = 1
}
// 방금 누른 재료가 바로 비치는 것이면(빛깔·모양·중력) 지금 우주에도 입힌다
function applyLive(key: string) {
  syncLab()
  const u = universe
  const o = labOpts()
  if (!u || !LAB.find((g) => g.key === key)?.live) return
  if (key === 'shape') { u.opts.shape = o.shape; sim.reshape(o.shape) }
  if (key === 'palette') { u.opts.palette = o.palette; applyPalette() }
  if (key === 'gravity') { u.opts.gravity = o.gravity; if (sim.shape) sim.shape.gravity = GRAVITY_SCALE[o.gravity] }
  u.custom = true
  if (current) current.custom = true
  saveCurrent()
  renderShelf()
}
ui.labForm.addEventListener('change', (e) => { const t = e.target as HTMLInputElement; if (t.type === 'radio') applyLive(t.name) })
ui.labWeight.addEventListener('input', syncLab)
ui.labForm.addEventListener('submit', (e) => {
  e.preventDefault()
  launch({ seed: (Math.random() * 2 ** 32) >>> 0, opts: labOpts(), custom: true })
})
// 모든 재료를 아무렇게나. 휴대폰에서는 너무 무겁지 않게 고른다.
const randomAll = (): Options => {
  const r = Math.random
  return { ...randomOptions(r, (1 + Math.floor(r() * 3)) as Stage, Math.round((0.3 + r() * (coarse ? 0.9 : 1.7)) * 50) / 50), gravity: Math.floor(r() * GRAVITIES.length) }
}
$('lab-random').addEventListener('click', () => { setLab(randomAll()); pv.shake = 1 })
// 실험실은 열 때마다 재료가 새로 섞여 있다. 지금 우주는 직접 누른 재료만 따라 바뀐다.
const openLab = () => { pv.opts = null; setLab(randomAll()); openPanel(ui.lab) }
// 수집함의 "무작위 새 우주": 아무 재료로나 바로 터뜨린다
$('drawer-random').addEventListener('click', () => launch({ seed: (Math.random() * 2 ** 32) >>> 0, opts: { ...randomAll(), weight } }))
// 새 우주: 지금 우주가 이 단추로 빨려 들며 되감기고, 처음 화면에서 직접 다시 터뜨린다
ui.newOpen.addEventListener('click', startRewind)
for (const id of ['lab-open', 'drawer-lab', 'lab-end']) $(id).addEventListener('click', openLab)

// 머리글은 빅뱅의 첫 번째 피해자: 터진 자리에서 사방으로 날아간다
const heroChars = split(ui.hero.querySelector<HTMLElement>('.headline')!, undefined, true)
let heroShaking = false
function blowHero(x: number, y: number) {
  ui.hero.classList.remove('shake')
  heroChars.forEach((c) => {
    c.style.transform = ''
    const r = c.getBoundingClientRect()
    const vx = r.left + r.width / 2 - x, vy = r.top + r.height / 2 - y
    const d = Math.hypot(vx, vy) || 1
    const f = 120 + Math.random() * 280
    c.style.setProperty('--dx', `${(vx / d) * f}px`)
    c.style.setProperty('--dy', `${(vy / d) * f}px`)
    c.style.setProperty('--rot', `${(Math.random() - 0.5) * 120}deg`)
  })
  heroShaking = false
  void ui.hero.offsetWidth
  ui.hero.classList.add('blown')
}

// 정거장 메뉴
const NAV_AT = [0, 0.12, 0.33, 0.55, 1] // 누르면 가는 자리 (스크롤 진행도)
const ST_COLOR = ['#f4f1ea', '#ffd9a8', '#ff8a3d', '#ffe3a6', '#c9d8ff']
const navChars = navItems.map((b, i) => {
  b.style.setProperty('--c', ST_COLOR[i])
  return split(b)
})
navItems.forEach((b, i) => {
  b.addEventListener('click', () => {
    if (rewind) return
    lockScroll(false)
    const max = trackMax()
    window.scrollTo({ top: NAV_AT[i] * max, behavior: reduceMotion.matches ? 'auto' : 'smooth' })
  })
  b.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') scramble(navChars[i]) })
  b.addEventListener('focus', () => scramble(navChars[i]))
})
const navK = navItems.map(() => -1)
let navStation = -1
let navEx = -1
// 마지막 단계 표식: 내용을 미리 알려 주지 않는 작은 표식. 누르면 구역 B로 간다
const navVisit = document.querySelector<HTMLButtonElement>('.nav-visit')!
navVisit.addEventListener('click', () => {
  if (rewind) return
  const max = trackMax()
  stopReleased = true // 한 번 끊은 자리를 풀고 안내 구역으로 간다
  lockScroll(false)
  window.scrollTo({ top: max + window.innerHeight * 0.8, behavior: reduceMotion.matches ? 'auto' : 'smooth' })
})
let navTension = -1

// 정거장 숫자: 정거장마다 문장 하나와 숫자 하나
const CHAPTERS: Array<[string, string] | null> = [null, ['01 · 첫 몇 분', '100억 도'], ['02 · 첫 빛', '38만 년'], ['03 · 첫 별', '2억 년'], ['04 · 지금', '138억 년']]
let chapterShown = -1
let chapterTimer = 0
function setChapter(st: number) {
  if (st === chapterShown) return
  chapterShown = st
  clearTimeout(chapterTimer)
  const wasIn = ui.chapter.classList.contains('in')
  ui.chapter.classList.remove('in')
  chapterTimer = window.setTimeout(() => {
    const c = CHAPTERS[st]
    if (!c) return
    ui.chapter.style.setProperty('--c', ST_COLOR[st])
    ui.chapter.querySelector('.ch-no')!.textContent = c[0]
    split(ui.chapter.querySelector<HTMLElement>('.ch-big')!, c[1], true)
    void ui.chapter.offsetWidth
    ui.chapter.classList.add('in')
  }, wasIn ? (st === 3 ? 450 : 1100) : 0) // 첫 별 제목은 빠르게, 나머지는 느리게 사그라든 뒤 띄운다
}

for (const el of document.querySelectorAll<HTMLElement>('.words, #visit h2, .card-label, .btn-label')) splitWords(el)
split(ui.mark, undefined, true)

// ── 포인터에 반응하는 글자: 가까이 가면 빛깔이 물들고, 밀려나거나 부딪혀 움직였다가 제자리로 돌아온다 ──
const rxEls = document.getElementsByClassName('rx') as HTMLCollectionOf<HTMLElement>
const rxState = new WeakMap<HTMLElement, { ox: number; oy: number; vx: number; vy: number; g: number }>()
const ptr = { px: -1e4, py: -1e4, gx: -1e4, gy: -1e4, busy: false }
const RX_R = 130 // 포인터가 닿는 반지름
function updateReactive(dt: number) {
  if (coarse) return // 손가락에는 떠 있는 포인터가 없다
  const on = pointer.x > -999 && !document.querySelector('dialog[open]')
  const pvx = on && ptr.px > -999 ? (pointer.x - ptr.px) / Math.max(dt, 0.004) : 0
  const pvy = on && ptr.px > -999 ? (pointer.y - ptr.py) / Math.max(dt, 0.004) : 0
  ptr.px = pointer.x; ptr.py = pointer.y
  // 캔버스의 빛은 포인터를 조금 늦게 따라온다
  if (on) { ptr.gx = ptr.gx < -999 ? pointer.x : lerp(ptr.gx, pointer.x, 1 - Math.exp(-dt * 14)); ptr.gy = ptr.gy < -999 ? pointer.y : lerp(ptr.gy, pointer.y, 1 - Math.exp(-dt * 14)) }
  else ptr.gx = -1e4
  if (!ptr.busy && pvx === 0 && pvy === 0) return
  const n = rxEls.length
  const still = reduceMotion.matches
  // 먼저 자리를 모두 읽고, 그다음에 한꺼번에 쓴다 (읽고 쓰기를 섞으면 프레임마다 여러 번 다시 계산한다)
  const cx = new Float32Array(n), cy = new Float32Array(n), hh = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const el = rxEls[i]
    const st = rxState.get(el)
    const r = el.getBoundingClientRect()
    if (!r.width || r.bottom < -60 || r.top > H + 60) { cx[i] = NaN; continue }
    cx[i] = r.left + r.width / 2 - (st?.ox ?? 0); cy[i] = r.top + r.height / 2 - (st?.oy ?? 0); hh[i] = r.height
  }
  let busy = false
  for (let i = 0; i < n; i++) {
    const el = rxEls[i]
    let st = rxState.get(el)
    const dx = cx[i] - pointer.x, dy = cy[i] - pointer.y
    const d = Number.isNaN(cx[i]) || !on ? Infinity : Math.hypot(dx, dy)
    if (d >= RX_R && !st) continue
    if (!st) { st = { ox: 0, oy: 0, vx: 0, vy: 0, g: 0 }; rxState.set(el, st) }
    let tx = 0, ty = 0, g = 0
    if (d < RX_R) {
      const f = 1 - d / RX_R
      g = f
      if (!still) {
        // 큰 글자일수록 크게 밀린다. 빠르게 스치면 그 방향으로 튕긴다.
        const push = f * f * clamp(hh[i] * 0.42, 3, 34)
        tx = (dx / (d || 1)) * push; ty = (dy / (d || 1)) * push
        st.vx += pvx * f * 2.6 * dt; st.vy += pvy * f * 2.6 * dt
      }
    }
    st.vx += (tx - st.ox) * 130 * dt; st.vy += (ty - st.oy) * 130 * dt
    const damp = Math.exp(-dt * 9)
    st.vx *= damp; st.vy *= damp
    st.ox = clamp(st.ox + st.vx * dt, -70, 70); st.oy = clamp(st.oy + st.vy * dt, -70, 70)
    st.g += (g - st.g) * Math.min(1, dt * 9)
    if (Math.abs(st.ox) < 0.05 && Math.abs(st.oy) < 0.05 && Math.abs(st.vx) < 1 && Math.abs(st.vy) < 1 && st.g < 0.01) {
      el.style.removeProperty('translate'); el.style.removeProperty('rotate'); el.style.removeProperty('--g')
      rxState.delete(el)
      continue
    }
    busy = true
    el.style.translate = `${st.ox.toFixed(1)}px ${st.oy.toFixed(1)}px`
    el.style.rotate = `${(st.ox * 0.35).toFixed(1)}deg`
    el.style.setProperty('--g', st.g.toFixed(2))
  }
  ptr.busy = busy
}
document.documentElement.addEventListener('mouseleave', () => { pointer.x = pointer.y = -1e4 })

// ── 마지막 화면의 두 단추: 유리 물체처럼 기울고, 공유 단추 속에는 이 우주의 구슬이 돈다 ──
const rgba = (c: RGB, a: number) => `rgba(${c[0]},${c[1]},${c[2]},${a})`
function drawOrb() {
  if (!universe || !ui.ending.classList.contains('in')) { octx.clearRect(0, 0, ORB, ORB); return }
  const c = ORB / 2, r = ORB / 2 - 1.2
  octx.clearRect(0, 0, ORB, ORB)
  // 이 우주의 빛깔을 띤 작은 구슬
  const g = octx.createRadialGradient(c - r * 0.4, c - r * 0.45, r * 0.08, c, c, r)
  g.addColorStop(0, 'rgba(255,255,255,0.95)')
  g.addColorStop(0.4, rgba(pal[0], 0.92))
  g.addColorStop(1, rgba(pal[1 % pal.length], 0.2))
  octx.fillStyle = g
  octx.beginPath(); octx.arc(c, c, r, 0, TAU); octx.fill()
  // 안을 도는 별. 켠 별이 많을수록 많게 (최대 6개)
  const n = Math.min(6, Math.max(2, sim.stars.length))
  octx.fillStyle = 'rgba(255,255,255,0.8)'
  for (let i = 0; i < n; i++) {
    const a = now * 0.5 + (i * TAU) / n, rr = r * (0.3 + 0.22 * (i % 3))
    octx.beginPath(); octx.arc(c + Math.cos(a) * rr, c + Math.sin(a) * rr * 0.45, 0.9, 0, TAU); octx.fill()
  }
  octx.strokeStyle = 'rgba(255,255,255,0.28)'; octx.lineWidth = 0.8
  octx.beginPath(); octx.arc(c, c, r, 0, TAU); octx.stroke()
}
const objEls = [...document.querySelectorAll<HTMLElement>('#share, #save-img, #lab-end')]
const objState = new WeakMap<HTMLElement, { tx: number; ty: number; lit: number }>()
const OBJ_R = 175, OBJ_TILT = 9
function updateObjects(dt: number) {
  drawOrb()
  const on = !coarse && !reduceMotion.matches && pointer.x > -999 && !document.querySelector('dialog[open]')
  for (const el of objEls) {
    const r = el.getBoundingClientRect()
    const vis = r.width > 0 && r.bottom > -40 && r.top < H + 40
    const d = on && vis ? Math.hypot(r.left + r.width / 2 - pointer.x, r.top + r.height / 2 - pointer.y) : Infinity
    let st = objState.get(el)
    if (d >= OBJ_R && !st) continue
    if (!st) { st = { tx: 0, ty: 0, lit: 0 }; objState.set(el, st) }
    const f = d < OBJ_R ? 1 - d / OBJ_R : 0
    const ttx = f ? clamp(((r.top + r.height / 2 - pointer.y) / OBJ_R) * -OBJ_TILT, -OBJ_TILT, OBJ_TILT) : 0
    const tty = f ? clamp(((r.left + r.width / 2 - pointer.x) / OBJ_R) * OBJ_TILT, -OBJ_TILT, OBJ_TILT) : 0
    const k = 1 - Math.exp(-dt * 11)
    st.tx += (ttx - st.tx) * k; st.ty += (tty - st.ty) * k; st.lit += (f - st.lit) * k
    if (Math.abs(st.tx) < 0.05 && Math.abs(st.ty) < 0.05 && st.lit < 0.01) {
      for (const v of ['--tx', '--ty', '--lx', '--ly', '--lit']) el.style.removeProperty(v)
      objState.delete(el)
      continue
    }
    el.style.setProperty('--tx', `${st.tx.toFixed(2)}deg`)
    el.style.setProperty('--ty', `${st.ty.toFixed(2)}deg`)
    el.style.setProperty('--lx', `${(clamp((pointer.x - r.left) / r.width) * 100).toFixed(1)}%`)
    el.style.setProperty('--ly', `${(clamp((pointer.y - r.top) / r.height) * 100).toFixed(1)}%`)
    el.style.setProperty('--lit', st.lit.toFixed(2))
  }
}

function updateLanding(banged: boolean, charging: boolean) {
  const u = universe
  // 첫 화면: 머리글과 누르기 안내
  const heroGone = banged ? now - u!.bornAt > 1 : pRaw > 0.03 || !!rewind
  ui.hero.classList.toggle('gone', heroGone)
  const shake = charging && !reduceMotion.matches && !banged
  if (shake) {
    const amp = [0.6, 1.2, 2.2, 3.6][charge.stage]
    heroChars.forEach((c) => { c.style.transform = `translate(${(Math.random() - 0.5) * amp}px, ${(Math.random() - 0.5) * amp}px)` })
    if (!heroShaking) ui.hero.classList.add('shake')
    heroShaking = true
  } else if (heroShaking) {
    heroShaking = false
    ui.hero.classList.remove('shake')
    heroChars.forEach((c) => { c.style.transform = '' })
  }
  ui.cta.classList.toggle('out', banged || charging || charge.hold > 0 || fizzle > 0 || pRaw > 0.03 || !!rewind)

  // 터진 직후의 이름: 스크롤을 시작하면 사라진다
  if (banged && !ui.birth.hidden) ui.birth.classList.toggle('out', now - u!.bornAt < 0.7 || pRaw > 0.035 || !!rewind)

  // 정거장 메뉴: 지금 정거장, 정거장 안 진행도, 팽창에 따라 벌어지는 글자 사이
  const st = TL.stationAt(pRaw)
  navItems.forEach((b, i) => {
    const s0 = TL.STATION_STARTS[i], s1 = TL.STATION_STARTS[i + 1] ?? 1
    const k = banged ? Math.round(clamp((pRaw - s0) / (s1 - s0)) * 200) / 200 : 0
    if (k !== navK[i]) { b.style.setProperty('--k', String(k)); navK[i] = k }
    b.classList.toggle('on', i === st)
    b.classList.toggle('past', banged && i < st)
    if (i === st) b.setAttribute('aria-current', 'step')
    else b.removeAttribute('aria-current')
  })
  if (st !== navStation) { if (navStation >= 0 && banged) scramble(navChars[st]); navStation = st }
  const ex = banged ? Math.round(clamp((TL.expansion(p) - 0.55) / 0.5) * 50) / 50 : 0
  if (ex !== navEx) { ui.nav.style.setProperty('--ex', String(ex)); navEx = ex }
  ui.nav.classList.toggle('dim', !banged)
  ui.nav.classList.toggle('hide', charging || !!rewind)
  ui.shelf.classList.toggle('hide', charging)
  const tn = Math.round(cam.tension * 20) / 20
  if (tn !== navTension) { document.body.style.setProperty('--tension', String(tn)); navTension = tn }
  navItems.forEach((b, i) => b.classList.toggle('next', cam.tension > 0.2 && i === st + 1))
  const past = H > 0 ? clamp(beyond / (H * 0.55)) : 0 // 구역 A에서 B로 넘어가는 한 번의 스크롤
  const visitIn = past > 0.5
  ui.ending.style.setProperty('--out', past.toFixed(3))
  ui.visit.classList.toggle('in', visitIn)
  document.body.classList.toggle('below', visitIn)
  navVisit.classList.toggle('on', visitIn)
  // 지금 정거장부터: 새 우주 단추가 커지고 빛나며 감도는 화살표가 다가온다 (전시 안내 구역에서도 그대로)
  ui.newOpen.classList.toggle('em', banged && !rewind && st === 4)
  if (ui.newOpen.hidden === banged) ui.newOpen.hidden = !banged

  // 정거장 숫자
  const s0 = TL.STATION_STARTS[st], s1 = TL.STATION_STARTS[st + 1] ?? 1
  const showCh = banged && !rewind && st >= 1 && pRaw > s0 + 0.012 && pRaw < (st === 4 ? 0.8 : s1 - 0.015)
  setChapter(showCh ? st : 0)

  // 마지막 화면: 지금 정거장의 앞쪽에서 벌써 글이 다 환해지고, 뒤쪽 절반부터는 이 우주의 빛깔로 번진다
  const endIn = banged && !rewind && (pRaw >= 0.8 || (endingAt > 0 && pRaw > 0.74))
  if (endIn && !endingAt) endingAt = now
  if (!endIn) endingAt = 0
  ui.ending.classList.toggle('in', endIn)
  ui.ending.style.setProperty('--glow', clamp((pRaw - 0.85) / 0.15).toFixed(3))
}

// ── 그리기 ────────────────────────────────────────────────
function render() {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.globalCompositeOperation = 'source-over'
  ctx.globalAlpha = 1
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, W, H)

  markPos.a = 0
  if (universe) drawUniverse()
  drawCharge()
  drawGather()
  drawBurst()
  drawPops()
  // 포인터 둘레가 이 우주의 빛깔로 은은하게 빛난다
  if (ptr.gx > -999) {
    ctx.globalCompositeOperation = 'lighter'
    glow(universe ? palGlow[0] : GLOW.warm, ptr.gx, ptr.gy, 170, 0.12)
    glow(universe ? palGlow[1 % palGlow.length] : GLOW.white, ptr.gx, ptr.gy, 56, 0.1)
    ctx.globalCompositeOperation = 'source-over'
    ctx.globalAlpha = 1
  }
}

const STAGE_HEAT = [1, 0.6, 0.82, 1]
function drawUniverse() {
  const T = TL.temperature(p)
  const TH = T * STAGE_HEAT[universe!.stage] // 이 우주의 빛깔
  const { ox, oy, s, sd, z } = view
  const fogA = TL.fog(p)
  // 뜨거운 바탕: 평평한 회색이 되지 않게 가운데가 밝은 빛으로 깐다
  if (T > 0.3 || fogA > 0.005) {
    const heatA = clamp((T - 0.3) / 0.7)
    ctx.globalCompositeOperation = 'lighter'
    glow(TH > 0.8 ? GLOW.white : TH > 0.5 ? GLOW.warm : GLOW.orange, ox, oy, Math.max(W, H) * 1.05, heatA * 0.42 + fogA * 0.45)
    // 뜨거운 빛에도 이 우주의 빛깔이 비친다
    glow(palGlow[0], ox, oy, Math.max(W, H) * 0.8, (heatA * 0.42 + fogA * 0.45) * 0.4)
    ctx.globalCompositeOperation = 'source-over'
  }
  // 정거장 관문에서 화면이 돈다. 캔버스를 통째로 돌리면 먼지 수천 개가 비스듬한 네모가 되어 느려지므로, 자리만 돌려서 그린다.
  // 끌어 온 입체 회전: 모든 층이 함께 돌고(orbit.yaw), 가까운 층은 기울기(orbit.pitch)까지 더 받는다.
  const rot = view.rot + orbit.yaw
  const rc = Math.cos(rot), rs = Math.sin(rot)
  const nc = Math.cos(rot + orbit.pitch), ns = Math.sin(rot + orbit.pitch)
  const rdc = Math.cos(rot + orbit.pitch * 0.55), rds = Math.sin(rot + orbit.pitch * 0.55)
  // 색 구름: 식을수록 드러난다. 소용돌이 우주에서는 물질과 함께 돈다.
  const cloudA = clamp((0.95 - T) / 0.5) * clamp(z * 1.5) * 0.17
  if (cloudA > 0.004) {
    const ca = sim.time * 0.079 * sim.swirl + rot + orbit.pitch * 0.85, cc = Math.cos(ca), cs2 = Math.sin(ca)
    ctx.globalCompositeOperation = 'lighter'
    for (const c of universe!.clouds) {
      glow(palGlow[c.hue % palGlow.length], ox - par.x * 18 + (c.x * cc - c.y * cs2) * s, oy - par.y * 18 + (c.x * cs2 + c.y * cc) * s, c.r * s, cloudA)
    }
    ctx.globalCompositeOperation = 'source-over'
  }

  // 배경 먼지 (엔진 밖). 식으면 이 우주의 빛깔을 띤다.
  const dc = tempRGB(Math.max(T, 0.08))
  const dustA = (0.35 + T * 0.55) * clamp(z * 1.6 - 0.1)
  const cool = clamp((0.85 - T) / 0.6) // 0 뜨거움 ~ 1 식음
  if (dustA > 0.01) {
    const n = sim.dustCount
    const dx = sim.dx, dy = sim.dy, dsz = sim.dsz, life = sim.dlife
    const zs = Math.max(0.6, z)
    const dox = ox - par.x * 12, doy = oy - par.y * 12
    const base: RGB = [lerp(dc[0], 150, 1 - T), lerp(dc[1], 160, 1 - T), lerp(dc[2], 190, 1 - T)]
    const K = 3
    for (let k = 0; k < K; k++) {
      ctx.fillStyle = css3(mix(base, pal[k % pal.length], cool * 0.7))
      ctx.globalAlpha = dustA
      for (let i = k; i < n; i += K) {
        const l = life[i]
        if (l < 0) continue
        const x = dox + (dx[i] * rdc - dy[i] * rds) * sd, y = doy + (dx[i] * rds + dy[i] * rdc) * sd
        if (off(x, y, 4)) continue
        const r = dsz[i] * zs
        if (l < 1) ctx.globalAlpha = dustA * l
        if (dsz[i] > 1.55) {
          // 큰 티끌은 십자로 반짝인다
          ctx.fillRect(x - r * 1.7, y - 0.4, r * 3.4, 0.8)
          ctx.fillRect(x - 0.4, y - r * 1.7, 0.8, r * 3.4)
        } else ctx.fillRect(x - r / 2, y - r / 2, r, r)
        if (l < 1) ctx.globalAlpha = dustA
      }
    }
  }

  // 덩어리 (엔진)
  const t = sim.time
  const jitter = T > 0.35 && !reduceMotion.matches ? (T - 0.35) * 2.4 : 0
  const stars = sim.stars
  const hot = T > 0.25
  const glowImg = TH > 0.75 ? GLOW.white : TH > 0.5 ? GLOW.warm : GLOW.orange
  for (const b of sim.blobs) {
    let wx = b.body.position.x, wy = b.body.position.y
    let shrink = 1
    if (b.merging) {
      const k = easeIn(b.merging.t)
      wx = lerp(b.merging.x, b.merging.star.x, k); wy = lerp(b.merging.y, b.merging.star.y, k)
      shrink = 1 - k
    }
    let x = ox + (wx * nc - wy * ns) * s, y = oy + (wx * ns + wy * nc) * s
    if (jitter) { x += Math.sin(t * 11 + b.phase) * jitter; y += Math.cos(t * 13 + b.phase * 1.7) * jitter }
    const r = Math.max(0.7, b.r * z * shrink)
    if (off(x, y, r * 4)) continue
    let alpha = b.leaving ? clamp(b.leaving / 2.5) : 1
    // 별빛을 받는 정도
    let lit = 0
    for (const st of stars) {
      const d2 = (st.x - wx) ** 2 + (st.y - wy) ** 2
      lit += starLevel(st) * 4000 / (4000 + d2)
    }
    lit = clamp(lit)
    const heat = b.heat
    const bt = clamp(TH - Math.abs(b.tint) * 0.12 * T + heat * 0.55 * (1 - T))
    // 식은 물질은 제 빛깔을 띤다. 캄캄한 정거장에서는 어둡고, 달아오르거나 별빛을 받으면 밝아진다.
    const pc = pal[b.hue % pal.length]
    const dim = 0.5 + 0.5 * Math.max(clamp(T * 2.2), lit, heat)
    let c = mix(tempRGB(bt), [pc[0] * dim, pc[1] * dim, pc[2] * dim], Math.max(cool * 0.85, 0.22))
    if (lit > 0.01) c = [lerp(c[0], 240, lit * 0.3), lerp(c[1], 214, lit * 0.3), lerp(c[2], 180, lit * 0.3)]
    if (hot || heat > 0.1) {
      ctx.globalCompositeOperation = 'lighter'
      glow(heat > 0.1 && !hot ? GLOW.orange : b.tint > 0.15 ? palGlow[b.hue % palGlow.length] : glowImg, x, y, r * 4.4, alpha * (hot ? (T - 0.25) * 0.6 : heat * 0.5))
      ctx.globalCompositeOperation = 'source-over'
    }
    // 뜨거울 때는 빛 알갱이처럼 작게, 식으면 덩어리 크기 그대로
    const cr = r * (1 - 0.3 * clamp((T - 0.3) / 0.7))
    if (T < 0.2 && lit < 0.5) {
      // 식은 가스: 희미하게 번지는 덩어리
      ctx.globalCompositeOperation = 'lighter'
      glow(palGlow[b.hue % palGlow.length] ?? GLOW.blue, x, y, r * 3, alpha * 0.1 * (1 - T * 5))
      ctx.globalCompositeOperation = 'source-over'
    }
    ctx.globalAlpha = alpha * (0.66 + 0.34 * Math.max(T, lit, heat))
    // 조각·별·결정은 부딪치면 엔진이 돌린 각도 그대로 돈다
    drawShape(ctx, b.verts, x, y, cr, b.body.angle + b.spin * t + rot, rgb(c))
  }

  // 별
  ctx.globalCompositeOperation = 'lighter'
  for (const st of stars) {
    const x = ox + (st.x * nc - st.y * ns) * s, y = oy + (st.x * ns + st.y * nc) * s
    const lv = starLevel(st)
    const tw = 1 + Math.sin(now * 2.3 + st.x) * 0.05
    const r = Math.max(1, st.r * z)
    glow(palGlow[1 % palGlow.length], x, y, (r * 15 + 30 * z) * tw, 0.22 * lv)
    glow(GLOW.star, x, y, (r * 9 + 18 * z) * tw, 0.75 * lv)
    glow(GLOW.white, x, y, r * 2.6, lv)
    // 십자로 뻗는 별빛
    const L = (r * 11 + 30 * z) * tw * lv
    ctx.globalAlpha = 0.3 * lv
    ctx.fillStyle = 'rgb(255,240,214)'
    ctx.fillRect(x - L, y - 0.5, L * 2, 1)
    ctx.fillRect(x - 0.5, y - L, 1, L * 2)
  }
  // 켜지는 순간: 약한 번짐 한 번
  for (let i = ignitions.length - 1; i >= 0; i--) {
    const g = ignitions[i]
    if (g.t >= 1) { ignitions.splice(i, 1); continue }
    const x = ox + (g.x * nc - g.y * ns) * s, y = oy + (g.x * ns + g.y * nc) * s
    glow(GLOW.star, x, y, 40 + easeOut(g.t) * 200, 0.32 * (1 - g.t))
    // 다 찬 고리가 바깥으로 풀려나며 사라진다
    const R = gatherR()
    ctx.globalAlpha = 0.85 * (1 - g.t) ** 2
    ctx.strokeStyle = 'rgb(255,236,200)'
    ctx.lineWidth = 2.4 * (1 - g.t) + 0.4
    ctx.beginPath(); ctx.arc(x, y, R + easeOut(g.t) * 46, 0, TAU); ctx.stroke()
  }
  ctx.globalCompositeOperation = 'source-over'

  if (z < 0.93) drawField(universe!)
  drawGate()

  // 뜨거워 뿌연 안개: 덩어리 위에 한 겹 더
  if (fogA > 0.005) {
    ctx.globalCompositeOperation = 'lighter'
    glow(T > 0.7 ? GLOW.white : GLOW.warm, ox, oy, Math.max(W, H) * 1.2, fogA * 0.7)
    ctx.globalAlpha = fogA * 0.28
    ctx.fillStyle = rgb(tempRGB(0.62 + T * 0.38))
    ctx.fillRect(0, 0, W, H)
    ctx.globalCompositeOperation = 'source-over'
  }
  ctx.globalAlpha = 1
}

// 관문: 다가가면 다음 정거장 빛깔의 고리가 조여들고, 넘는 순간 고리가 퍼져 나간다
function drawGate() {
  const { ox, oy } = view
  const far = Math.hypot(W, H) * 0.62, near = Math.min(W, H) * 0.34
  ctx.globalCompositeOperation = 'lighter'
  if (cam.tension > 0.01) {
    ctx.strokeStyle = ST_COLOR[Math.min(4, cam.station + 1)]
    ctx.globalAlpha = cam.tension * 0.3
    ctx.lineWidth = 1 + cam.tension
    ctx.setLineDash([2, 10])
    ctx.lineDashOffset = -now * 30
    ctx.beginPath(); ctx.arc(ox, oy, lerp(far, near, cam.tension), 0, TAU); ctx.stroke()
    ctx.setLineDash([])
  }
  if (cam.pulse >= 0) {
    const k = easeOut(cam.pulse)
    ctx.strokeStyle = ST_COLOR[cam.pulseSt]
    ctx.globalAlpha = (1 - k) * 0.5
    ctx.lineWidth = 1.6
    ctx.beginPath(); ctx.arc(ox, oy, lerp(near, far * 1.3, k), 0, TAU); ctx.stroke()
  }
  ctx.globalCompositeOperation = 'source-over'
  ctx.globalAlpha = 1
}

function drawField(u: Universe) {
  const { s, z } = view
  const ox = view.ox - par.x * 26, oy = view.oy - par.y * 26
  const show = clamp((0.93 - z) / 0.45)
  const rc = Math.cos(view.rot + orbit.yaw + orbit.pitch * 0.35), rs = Math.sin(view.rot + orbit.yaw + orbit.pitch * 0.35)
  const { x, y, b } = u.field
  // 대부분은 흰 점, 몇은 이 우주의 빛깔
  const K = pal.length + 3
  for (let k = 0; k < K; k++) {
    ctx.fillStyle = k < pal.length ? css3(mix(pal[k], [240, 236, 228], 0.35)) : 'rgb(240,236,228)'
    for (let i = k; i < x.length; i += K) {
      const sx = ox + (x[i] * rc - y[i] * rs) * s, sy = oy + (x[i] * rs + y[i] * rc) * s
      if (off(sx, sy, 2)) continue
      ctx.globalAlpha = show * Math.min(1, b[i] * 1.25)
      const r = 0.9 + b[i] * 1.5
      ctx.fillRect(sx - r / 2, sy - r / 2, r, r)
    }
  }
  // 밝은 점 몇 개는 은은하게 번진다
  ctx.globalCompositeOperation = 'lighter'
  for (let i = 0; i < x.length; i += 7) {
    if (b[i] < 0.75) continue
    const sx = ox + (x[i] * rc - y[i] * rs) * s, sy = oy + (x[i] * rs + y[i] * rc) * s
    if (off(sx, sy, 10)) continue
    glow(GLOW.star, sx, sy, 7 + b[i] * 5, show * 0.35)
  }
  ctx.globalCompositeOperation = 'source-over'
  ctx.globalAlpha = 1
  // 평범한 점 하나에 표시: 구역 B에 내려가도 그대로 밝게 남는다
  const markA = clamp((p - 0.88) / 0.06)
  if (markA > 0 && !rewind) {
    if (u.mark < 0) u.mark = pickMark(u)
    const mc = Math.cos(view.rot + orbit.yaw + orbit.pitch), ms = Math.sin(view.rot + orbit.yaw + orbit.pitch)
    const mx = ox + (x[u.mark] * mc - y[u.mark] * ms) * s, my = oy + (x[u.mark] * ms + y[u.mark] * mc) * s
    // 원이 느리게 오르내리고, 원을 감싸는 빛이 머문다
    const breathe = reduceMotion.matches ? 0 : Math.sin(now * 1.1) * 1.8
    const rr = 9 + (1 - easeOut(markA)) * 30 + breathe
    ctx.globalCompositeOperation = 'lighter'
    glow(GLOW.star, mx, my, rr * 2.8, markA * 0.4)
    ctx.globalCompositeOperation = 'source-over'
    ctx.globalAlpha = markA
    ctx.strokeStyle = css(pal[0])
    ctx.lineWidth = 1.7
    ctx.beginPath(); ctx.arc(mx, my, rr, 0, TAU); ctx.stroke()
    if (!reduceMotion.matches) {
      const ph = (now % 2.4) / 2.4
      ctx.globalAlpha = markA * 0.8 * (1 - ph)
      ctx.lineWidth = 1.4
      ctx.beginPath(); ctx.arc(mx, my, rr + ph * 30, 0, TAU); ctx.stroke()
    }
    ctx.strokeStyle = 'rgb(244,241,234)'
    ctx.globalAlpha = markA
    // 오른쪽에 자리가 없으면 왼쪽으로 꺾는다
    const lw = ui.mark.offsetWidth || 120
    const side = mx + 46 + lw > W - 10 ? -1 : 1
    ctx.beginPath(); ctx.moveTo(mx + side * rr * 0.72, my - rr * 0.72); ctx.lineTo(mx + side * 26, my - 26); ctx.lineTo(mx + side * 40, my - 26); ctx.stroke()
    ctx.globalAlpha = 1
    markPos.x = side > 0 ? mx + 46 : mx - 46 - lw; markPos.y = my - 26; markPos.a = markA
  }
}
const markPos = { x: 0, y: 0, a: 0 }

function starLevel(st: { born: number }) {
  const a = clamp((sim.time - st.born) / 0.7)
  return a < 1 ? easeOut(a) * (1 + 0.25 * Math.sin(a * Math.PI)) : 1
}

function drawCharge() {
  if (universe && charge.implode <= 0) return
  const R = ringR()
  const hold = charge.hold
  const x = dot.x, y = dot.y
  const imp = charge.implode > 0 ? 1 - charge.implode / 0.11 : 0
  const stage = charge.implode > 0 ? charge.pending : charge.stage
  // 점의 떨림: 단계가 오를수록 커진다
  const amp = reduceMotion.matches ? 0 : [0.25, 1.1, 2.4, 5.2][stage] * (hold > 0 ? 1 : 0)
  const jx = (Math.random() - 0.5) * amp, jy = (Math.random() - 0.5) * amp
  const level = hold / AUTO_BURST_AT

  // 화면 전체도 함께 밝아진다. 가장자리는 검정으로 남겨 빛으로 보이게 한다.
  ctx.lineCap = 'round'
  if (hold > 0) {
    ctx.globalCompositeOperation = 'lighter'
    glow(level > 0.6 ? GLOW.white : GLOW.warm, x, y, Math.max(W, H) * (0.5 + level * 0.35), 0.05 + level * 0.34)
    ctx.globalCompositeOperation = 'source-over'
  }
  const k = 1 - imp * 0.85
  const rx = x + jx * 0.6, ry = y + jy * 0.6
  const idle = !universe && !press && !autoCharge && hold <= 0 && charge.implode <= 0 && fizzle <= 0 && pRaw < 0.03
  const near = idle && Math.hypot(pointer.x - x, pointer.y - y) < ringOut() * 1.2

  // 고리 셋의 옅은 윤곽: 세 단계까지 있다는 것을 처음부터 보여 준다. 닿은 고리는 그 단계의 빛깔로 켜진다.
  ctx.lineCap = 'round'
  for (let i = 0; i < 3; i++) {
    const r = ringAt(i) * k + charge.pulse[i] * 7
    const reached = stage > i
    if (reached) {
      ctx.globalCompositeOperation = 'lighter'
      ctx.strokeStyle = css(LEVEL_RGB[i])
      ctx.globalAlpha = 0.2 + charge.pulse[i] * 0.45
      ctx.lineWidth = 7 + charge.pulse[i] * 9
      ctx.beginPath(); ctx.arc(rx, ry, r, 0, TAU); ctx.stroke()
      ctx.globalAlpha = 0.95
      ctx.lineWidth = 2
      ctx.beginPath(); ctx.arc(rx, ry, r, 0, TAU); ctx.stroke()
      ctx.globalCompositeOperation = 'source-over'
    } else {
      // 다음에 닿을 고리는 조금 더 또렷하게
      ctx.globalAlpha = (i === stage && hold > 0 ? 0.34 : [0.2, 0.14, 0.1][i]) * (near ? 1.6 : 1)
      ctx.strokeStyle = css(LEVEL_RGB[i])
      ctx.lineWidth = 1
      ctx.beginPath(); ctx.arc(rx, ry, r, 0, TAU); ctx.stroke()
    }
  }

  // 나선: 힘이 가운데서 바깥으로 감겨 나간다. 단계마다 빛깔이 다르다.
  ctx.globalCompositeOperation = 'lighter'
  const drawTo = (h: number, alpha: number) => {
    for (let i = 0; i < 3 && h > STAGE_AT[i]; i++) {
      const h0 = STAGE_AT[i], h1 = Math.min(h, STAGE_AT[i + 1])
      ctx.strokeStyle = css(LEVEL_RGB[i])
      ctx.globalAlpha = 0.2 * alpha
      ctx.lineWidth = 8
      strokeSpiral(rx, ry, h0, h1, k)
      ctx.globalAlpha = 0.95 * alpha
      ctx.lineWidth = 2.4
      strokeSpiral(rx, ry, h0, h1, k)
    }
    const hh = Math.min(h, FULL_AT)
    const tr = spiralR(hh) * k, ta = spiralA(hh)
    glow(GLOW.white, rx + Math.cos(ta) * tr, ry + Math.sin(ta) * tr, 13, 0.95 * alpha)
  }
  if (hold > 0) drawTo(hold, 1)
  else if (idle) {
    // 기다리는 동안: 나선이 조금 감겨 나왔다 사라지며 누르는 법을 보여 준다
    const cyc = now % 3.4
    const t = reduceMotion.matches ? 1 : clamp(cyc / 1.5)
    const a = reduceMotion.matches ? 0.7 : 0.75 * (cyc < 1.5 ? 1 : clamp(1 - (cyc - 1.5) / 0.5))
    if (a > 0) drawTo(0.62 * (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2), a)
  }
  // 한 점 둘레를 도는 티끌
  const pullIn = 1 - clamp(level * 1.3) * 0.8
  for (const m of motes) {
    const d = m.d * ringAt(0) * pullIn * k
    glow(GLOW.warm, rx + Math.cos(m.a) * d, ry + Math.sin(m.a) * d, m.sz * 2.4, m.al * 0.6)
  }
  ctx.globalCompositeOperation = 'source-over'
  ctx.globalAlpha = 1

  // 빨려 드는 빛 알갱이
  ctx.globalCompositeOperation = 'lighter'
  for (const s of sparks) {
    const sx = x + Math.cos(s.a) * s.d, sy = y + Math.sin(s.a) * s.d
    glow(GLOW.warm, sx, sy, 5, s.life * 0.8)
  }
  // 점
  const pulse = hold > 0 ? 0 : Math.sin(now * 2.4) * 0.5 + 0.5 // 기다리는 동안의 맥박
  const core = (3 + weight * 0.5 + pulse * 0.6 + level * 4) * (1 - imp * 0.7)
  glow(GLOW.warm, x + jx, y + jy, core * (5 + level * 7) + pulse * 6, 0.35 + level * 0.6)
  glow(GLOW.white, x + jx, y + jy, core * 2.4, 1)
  ctx.globalCompositeOperation = 'source-over'
  ctx.globalAlpha = 1
  ctx.fillStyle = '#fff'
  ctx.beginPath(); ctx.arc(x + jx, y + jy, core, 0, TAU); ctx.fill()
}

function drawGatherHint() {
  if (gatherHintA <= 0.005 || !universe) return
  const a = gatherHintA
  const R = gatherR()
  const x = W * 0.5, y = H * 0.43
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  const breath = reduceMotion.matches ? 0.5 : 0.5 - 0.5 * Math.cos(now * 2.2)
  glow(palGlow[0], x, y, 24 + breath * 16, (0.22 + breath * 0.16) * a)
  glow(GLOW.star, x, y, 8 + breath * 6, (0.35 + breath * 0.25) * a)
  ctx.strokeStyle = 'rgb(255,232,190)'
  if (reduceMotion.matches) {
    ctx.globalAlpha = 0.22 * a
    ctx.lineWidth = 1.1
    ctx.beginPath(); ctx.arc(x, y, R * 0.65, 0, TAU); ctx.stroke()
  } else {
    for (let i = 0; i < 2; i++) {
      const ph = ((now / 2.8) + i * 0.5) % 1
      const r = R * (0.22 + (1 - (1 - ph) ** 2) * 0.85)
      ctx.globalAlpha = Math.sin(ph * Math.PI) * 0.34 * a
      ctx.lineWidth = 1.15
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke()
    }
  }
  ctx.globalAlpha = (0.5 + breath * 0.32) * a
  ctx.fillStyle = '#fff5dc'
  ctx.beginPath(); ctx.arc(x, y, 2.5 + breath * 1.1, 0, TAU); ctx.fill()
  ctx.restore()
}

function drawGather() {
  drawGatherHint()
  const g = gather
  if (!g || !universe) return
  if (g.fill <= 0) return
  const R = gatherR()
  const x = g.x, y = g.y
  const f = clamp(g.fill)
  const a = g.held ? 1 : clamp(g.fill * 2)
  ctx.globalAlpha = 0.14 * a
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = 1.2
  ctx.beginPath(); ctx.arc(x, y, R, 0, TAU); ctx.stroke()
  // 모일수록 한가운데가 달아오른다
  ctx.globalCompositeOperation = 'lighter'
  glow(GLOW.orange, x, y, 20 + f * 50, f * f * 0.5 * a)
  glow(GLOW.star, x, y, 8 + f * 18, f ** 3 * 0.7 * a)
  if (f > 0) {
    const a0 = -Math.PI / 2, a1 = a0 + f * TAU
    ctx.strokeStyle = 'rgb(255,232,190)'
    ctx.lineCap = 'round'
    ctx.globalAlpha = 0.2 * a
    ctx.lineWidth = 7
    ctx.beginPath(); ctx.arc(x, y, R, a0, a1); ctx.stroke()
    ctx.globalAlpha = 0.9 * a
    ctx.lineWidth = 2.2
    ctx.beginPath(); ctx.arc(x, y, R, a0, a1); ctx.stroke()
    glow(GLOW.star, x + Math.cos(a1) * R, y + Math.sin(a1) * R, 12, 0.8 * a)
  }
  ctx.globalCompositeOperation = 'source-over'
  ctx.globalAlpha = 1
}

function drawBurst() {
  const x = universe ? view.ox : burst.x, y = universe ? view.oy : burst.y
  ctx.globalCompositeOperation = 'lighter'
  if (burst.glowT >= 0 && universe) {
    const k = burst.glowT
    glow(universe.stage === 1 ? GLOW.orange : universe.stage === 2 ? GLOW.warm : GLOW.white, x, y, 60 + easeOut(k) * Math.max(W, H) * 0.8, (1 - k) * 0.9)
    glow(palGlow[0], x, y, 60 + easeOut(k) * Math.max(W, H) * 0.95, (1 - k) * 0.5)
  }
  if (burst.rays >= 0) {
    const k = burst.rays, e = easeOut(k)
    const far = Math.hypot(W, H) * 0.7
    ctx.strokeStyle = rgb(burst.flashColor)
    ctx.lineCap = 'round'
    for (const r of burst.rayList) {
      ctx.globalAlpha = (1 - k) ** 1.5 * 0.55
      ctx.lineWidth = r.w
      const d0 = 30 + e * far * r.len * 0.55, d1 = 40 + e * far * r.len
      ctx.beginPath()
      ctx.moveTo(x + Math.cos(r.a) * d0, y + Math.sin(r.a) * d0)
      ctx.lineTo(x + Math.cos(r.a) * d1, y + Math.sin(r.a) * d1)
      ctx.stroke()
    }
  }
  if (burst.shock >= 0) {
    const k = easeOut(burst.shock)
    ctx.globalAlpha = (1 - burst.shock) * 0.85
    ctx.strokeStyle = '#fff'
    ctx.lineWidth = 2 + (1 - burst.shock) * 6
    ctx.beginPath(); ctx.arc(x, y, 20 + k * Math.hypot(W, H) * 0.75, 0, TAU); ctx.stroke()
  }
  ctx.globalCompositeOperation = 'source-over'
  // 섬광은 한 번만, 천천히 사그라든다
  if (burst.flash > 0) {
    ctx.globalCompositeOperation = 'lighter'
    ctx.globalAlpha = Math.min(1, burst.flash)
    ctx.fillStyle = rgb(burst.flashColor)
    ctx.fillRect(0, 0, W, H)
    ctx.globalCompositeOperation = 'source-over'
  }
  ctx.globalAlpha = 1
}

// ── 시작 ──────────────────────────────────────────────────
const setRingVar = () => document.documentElement.style.setProperty('--ring', `${ringOut()}px`)
window.addEventListener('resize', setRingVar)
setRingVar()
// 새로 고침하면 브라우저가 스크롤 위치를 되살려 곧바로 저절로 터진다. 항상 첫 화면에서 시작한다.
history.scrollRestoration = 'manual'
window.scrollTo(0, 0)
showWeight()
renderShelf()
dot.x = W / 2; dot.y = H / 2
readScroll(); p = pRaw
requestAnimationFrame(frame)

// ── 전체 화면: F 키와 오른쪽 위 단추로 켜고 끈다 ──────────
type FullscreenDoc = Document & { webkitFullscreenElement?: Element | null; webkitFullscreenEnabled?: boolean; webkitExitFullscreen?: () => Promise<void> | void }
type FullscreenEl = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void }
const fsDoc = document as FullscreenDoc
const fsRoot = document.documentElement as FullscreenEl
const isFullscreen = () => !!(fsDoc.fullscreenElement || fsDoc.webkitFullscreenElement)
const canFullscreen = () =>
  fsDoc.fullscreenEnabled === true ||
  fsDoc.webkitFullscreenEnabled === true ||
  (fsDoc.fullscreenEnabled === undefined && fsDoc.webkitFullscreenEnabled === undefined && !!(fsRoot.requestFullscreen || fsRoot.webkitRequestFullscreen))
function syncFullscreen() {
  const on = isFullscreen()
  ui.fs.setAttribute('aria-pressed', on ? 'true' : 'false')
  ui.fs.setAttribute('aria-label', on ? '전체 화면 끄기 (F)' : '전체 화면 켜기 (F)')
  ui.fs.title = on ? '전체 화면 끄기 (F)' : '전체 화면 (F)'
}
async function toggleFullscreen() {
  if (!canFullscreen()) return
  try {
    if (isFullscreen()) await (fsDoc.exitFullscreen?.() ?? fsDoc.webkitExitFullscreen?.())
    else await (fsRoot.requestFullscreen?.() ?? fsRoot.webkitRequestFullscreen?.())
  } catch { /* 막힌 화면 */ }
}
ui.fs.hidden = !canFullscreen()
ui.fs.addEventListener('click', (e) => {
  if (e.detail > 0) ui.fs.blur()
  toggleFullscreen()
})
const onFullscreenChange = () => { syncFullscreen(); resize(); setRingVar() }
document.addEventListener('fullscreenchange', onFullscreenChange)
document.addEventListener('webkitfullscreenchange', onFullscreenChange)
syncFullscreen()

// ── 배경 소리: 소리는 기본으로 켜 둔다. 첫 손짓에 깨어난다 ──
const SOUND_KEY = 'you-are-here:sound'
let soundWant = true
try { if (localStorage.getItem(SOUND_KEY) === '0') soundWant = false } catch { /* 막힌 저장소 */ }
const space = new SpaceSound(soundWant)
// 알약은 소리가 켜져 있으면 늘 뜬다. 아직 흐르지 않았으면 부르는 문구, 흐르면 알리는 문구로 바뀐다.
function syncSound() {
  ui.sound.setAttribute('aria-pressed', space.enabled ? 'true' : 'false')
  ui.sound.setAttribute('aria-label', space.enabled ? '우주 소리 끄기' : '우주 소리 켜기')
}
ui.sound.addEventListener('click', () => {
  space.toggle()
  try { localStorage.setItem(SOUND_KEY, space.enabled ? '1' : '0') } catch { /* 막힌 저장소 */ }
  syncSound()
})
// 첫 손짓이 오면 소리를 깨운다. 브라우저는 소리를 사람의 손짓 뒤에만 시작하게 한다.
const wakeSound = () => space.wake()
document.addEventListener('pointerdown', wakeSound)
window.addEventListener('keydown', wakeSound)
// 페이지를 여는 순간부터 곧바로 흐르게 해 본다: 허락하는 브라우저(전에 이곳에서 소리를 들은 경우)에서는 처음부터 울린다.
space.tryStart()
syncSound()

// 주소에 공유된 우주가 있으면 첫 화면에서 곧바로 그 우주를 터뜨린다
const rawShare = new URLSearchParams(location.search).get(SHARE_PARAM)
const shared = decodeUniverse(rawShare)
if (shared) {
  const cleanTok = rawShare?.trim().split(/\s+/)[0]
  if (cleanTok && rawShare !== cleanTok) {
    try {
      const u = new URL(location.href)
      u.searchParams.set(SHARE_PARAM, cleanTok)
      history.replaceState(null, '', u.pathname + u.search + u.hash)
    } catch { /* 막힌 주소 */ }
  }
  launch({ ...shared, shared: true })
}

// 확인용: 자동 검사에서 상태를 읽는다
;(window as unknown as { __yah: unknown }).__yah = { sim, get universe() { return universe }, get p() { return p }, WEIGHTS, get weight() { return weight }, get collection() { return collection }, get scale() { return scale }, get dot() { return dot }, get pops() { return pops }, get soundOn() { return space.enabled }, get orbit() { return orbit }, soundInfo: () => space.info(), launch, cam, view }

// 남아 있던 묶음 때문에 새 판이 늦게 보이지 않게: HTML은 매번 먼저 네트워크로 받고, 자원은 저장소에서 꺼 쓴다 (public/sw.js)
if ('serviceWorker' in navigator && location.hostname.endsWith('github.io')) navigator.serviceWorker.register('./sw.js').catch(() => {})
