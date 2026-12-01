// 물질: 엔진이 맡는 덩어리(Matter.js)와 엔진 밖의 배경 먼지, 그리고 켜진 별.
import Matter from 'matter-js'
import type { Stage } from './charge.ts'
import { makeLayout, placeIn, makeVerts, type Layout } from './options.ts'

const { Engine, Bodies, Body, Composite } = Matter

const STEP = 1000 / 60
const STEP2 = STEP * STEP // Matter.js는 힘/질량에 이 값을 곱해 속도를 바꾼다
const MAX_STARS = 12

export interface Blob {
  body: Matter.Body
  r: number
  tint: number // 덩어리마다 색 치우침 (-1~1)
  phase: number // 뜨거울 때 떨림 위상
  leaving: number // 0이 아니면 화면 밖으로 흘러 나가는 중 (남은 초)
  merging: null | { x: number; y: number; t: number; star: Star } // 별로 빨려 드는 중
  heat: number // 모여서 달아오른 정도 0~1
  verts: Float32Array | null // 모양의 꼭짓점 (반지름 1 기준). null이면 동그라미, 비어 있으면 속이 빈 고리
  hue: number // 빛깔 번호
  spin: number // 그릴 때 도는 속도 (초당 라디안)
}

export interface Star {
  x: number
  y: number
  r: number
  born: number // 켜진 시각(초)
  body: Matter.Body
}

export interface BangShape {
  stage: Stage
  rand: () => number
  blobs: number
  dust: number
  spread: number // 덩어리가 퍼지는 반지름(엔진 좌표)
  size: number // 화면 크기에 따른 덩어리 크기 배율
  slow: number // 움직임 줄이기: 1보다 크면 느리게
  clump: number // 퍼지는 꼴 (options.ts의 CLUMPS)
  gravity: number // 식은 뒤 서로 끌어당기는 세기 배율
  shapeKind: number // 입자 모양 (options.ts의 SHAPES)
  hues: number // 빛깔 가짓수
}

// 단계마다 폭발이 다르다: 불씨는 느리고 큼직하게 뭉치고, 섬광은 빠르고 잘게 흩어진다.
const STAGE_SHAPE = {
  1: { friction: 0.014, rMin: 6, rMax: 19 },
  2: { friction: 0.024, rMin: 4.5, rMax: 14 },
  3: { friction: 0.04, rMin: 3.2, rMax: 10 },
} as const

export interface SettledBlob {
  x: number
  y: number
  r: number
  tint: number
  hue: number
  verts: Float32Array | null
  ang: number
}

export class Sim {
  engine = Engine.create({ gravity: { x: 0, y: 0, scale: 0 }, enableSleeping: false })
  blobs: Blob[] = []
  settledBlobs: SettledBlob[] = []
  stars: Star[] = []
  time = 0
  spread = 400
  size = 1
  shape: BangShape | null = null
  layout: Layout | null = null
  swirl = 0 // 0이 아니면 온 우주가 천천히 돈다 (소용돌이, 반지)
  private acc = 0

  // 배경 먼지: 엔진 밖. 위치는 먼지 좌표(그릴 때 간격 배율이 따로 붙는다).
  dx = new Float32Array(0)
  dy = new Float32Array(0)
  dvx = new Float32Array(0)
  dvy = new Float32Array(0)
  dsz = new Float32Array(0)
  dlife = new Float32Array(0) // 1 보통, 0~1 흘러 나가며 사라지는 중, -1 빈칸
  dustCount = 0
  dustFriction = 0.03
  // 터진 직후 퍼져 놓인 먼지 자리(이미지 저장에 쓴다)
  sdx = new Float32Array(0)
  sdy = new Float32Array(0)
  sdsz = new Float32Array(0)
  settledDustCount = 0

  reset() {
    Composite.clear(this.engine.world, false)
    this.blobs = []
    this.settledBlobs = []
    this.stars = []
    this.dustCount = 0
    this.settledDustCount = 0
    this.shape = null
    this.time = 0
  }

  bang(shape: BangShape) {
    this.reset()
    this.shape = shape
    this.spread = shape.spread
    this.size = shape.size
    const { rand, stage } = shape
    const st = STAGE_SHAPE[stage as 1 | 2 | 3]
    // 우주마다 다른 모양: 퍼지는 꼴과 방향의 치우침
    const skewA = rand() * Math.PI * 2
    const skew = shape.clump >= 3 ? 0 : 0.15 + rand() * 0.35
    const layout = makeLayout(shape.clump, rand)
    this.layout = layout
    this.swirl = shape.clump === 3 ? 1 : shape.clump === 4 ? 0.45 : 0
    const friction = st.friction / shape.slow
    for (let i = 0; i < shape.blobs; i++) {
      const pl = placeIn(layout, rand, i)
      const a = pl.a
      const d = pl.d * shape.spread
      const k = 1 + skew * Math.cos(2 * (a - skewA))
      const baseR = st.rMin + (st.rMax - st.rMin) * rand() ** 1.8
      const r = baseR * shape.size
      const x0 = Math.cos(a) * (4 + rand() * 10)
      const y0 = Math.sin(a) * (4 + rand() * 10)
      const body = Bodies.circle(x0, y0, r, {
        frictionAir: friction,
        friction: 0.02,
        restitution: 0.25,
        collisionFilter: { group: 0, category: 1, mask: 0 }, // 처음 몇 프레임은 충돌을 끈다
      })
      // 날아갈 거리 ≈ 처음 속도 / 공기 저항
      const v = d * k * friction * 1.02
      Body.setVelocity(body, { x: Math.cos(a) * v, y: Math.sin(a) * v })
      Composite.add(this.engine.world, body)
      const b = this.newBlob(body, r, rand)
      this.blobs.push(b)
      this.settledBlobs.push({
        x: Math.cos(a) * d * k,
        y: Math.sin(a) * d * k,
        r: baseR,
        tint: b.tint,
        hue: b.hue,
        verts: b.verts,
        ang: b.phase,
      })
    }
    this.setDust(shape.dust, true)
  }

  private newBlob(body: Matter.Body, r: number, rand: () => number): Blob {
    const shape = this.shape!
    return {
      body, r, tint: rand() * 2 - 1, phase: rand() * 100, leaving: 0, merging: null, heat: 0,
      verts: makeVerts(shape.shapeKind, rand), hue: Math.floor(rand() * shape.hues), spin: (rand() - 0.5) * 1.2,
    }
  }

  // 배경 먼지 개수 바꾸기. 처음이면 폭발로 뿌리고, 아니면 바깥에서 흘러 들어오거나 흘러 나간다.
  setDust(n: number, burst = false) {
    const shape = this.shape
    if (!shape) return
    const rand = Math.random
    if (n > this.dx.length) {
      const grow = (a: Float32Array) => { const b = new Float32Array(n); b.set(a); return b }
      this.dx = grow(this.dx); this.dy = grow(this.dy); this.dvx = grow(this.dvx); this.dvy = grow(this.dvy)
      this.dsz = grow(this.dsz); this.dlife = grow(this.dlife)
    }
    const R = shape.spread * 2.2 // 먼지 좌표에서 퍼지는 반지름
    this.dustFriction = STAGE_SHAPE[shape.stage as 1 | 2 | 3].friction * 1.1 / shape.slow
    if (burst) {
      this.sdx = new Float32Array(n)
      this.sdy = new Float32Array(n)
      this.sdsz = new Float32Array(n)
      for (let i = 0; i < n; i++) {
        // 열에 여섯은 퍼지는 꼴을 따르고(조금 흐트러뜨려서), 나머지는 고르게 깔린다
        let a = rand() * Math.PI * 2
        let d = Math.sqrt(rand()) * R
        if (this.layout && this.layout.kind > 0 && i % 5 < 3) {
          const pl = placeIn(this.layout, rand, i)
          a = pl.a + (rand() - 0.5) * 0.3
          d = (pl.d + (rand() - 0.5) * 0.16) * R * 0.62
        }
        const v = d * this.dustFriction
        const sz = 0.5 + rand() ** 3 * 1.4
        this.dx[i] = 0; this.dy[i] = 0
        this.dvx[i] = Math.cos(a) * v; this.dvy[i] = Math.sin(a) * v
        this.dsz[i] = sz
        this.dlife[i] = 1
        this.sdx[i] = Math.cos(a) * d
        this.sdy[i] = Math.sin(a) * d
        this.sdsz[i] = sz
      }
      this.dustCount = n
      this.settledDustCount = n
      return
    }
    // 흘러 나가던 먼지는 되돌려 세운다 (조절기를 왔다 갔다 할 때 끊기지 않게)
    for (let i = 0; i < Math.min(n, this.dustCount); i++) {
      if (this.dlife[i] === 1) continue
      if (this.dlife[i] > 0) { this.dlife[i] = 1; this.dvx[i] *= -0.4; this.dvy[i] *= -0.4; continue }
      const a = rand() * Math.PI * 2
      const from = R * (1.3 + rand() * 0.3)
      const v = (from - Math.sqrt(rand()) * R) * 0.03
      this.dx[i] = Math.cos(a) * from; this.dy[i] = Math.sin(a) * from
      this.dvx[i] = -Math.cos(a) * v; this.dvy[i] = -Math.sin(a) * v
      this.dlife[i] = 1
    }
    if (n > this.dustCount) {
      for (let i = this.dustCount; i < n; i++) {
        const a = rand() * Math.PI * 2
        const from = R * (1.3 + rand() * 0.3)
        const to = Math.sqrt(rand()) * R
        this.dx[i] = Math.cos(a) * from; this.dy[i] = Math.sin(a) * from
        const v = (from - to) * 0.03
        this.dvx[i] = -Math.cos(a) * v; this.dvy[i] = -Math.sin(a) * v
        this.dsz[i] = 0.5 + rand() ** 3 * 1.4
        this.dlife[i] = 1
      }
      this.dustCount = n
    } else {
      for (let i = n; i < this.dustCount; i++) {
        if (this.dlife[i] !== 1) continue
        this.dlife[i] = 0.999
        const a = Math.atan2(this.dy[i], this.dx[i])
        this.dvx[i] += Math.cos(a) * 9; this.dvy[i] += Math.sin(a) * 9
      }
    }
  }

  // 덩어리 개수 바꾸기: 줄이면 흘러 나가고, 늘리면 흘러 들어온다.
  setBlobs(n: number) {
    const shape = this.shape
    if (!shape) return
    let live = this.blobs.filter((b) => !b.leaving && !b.merging)
    // 흘러 나가던 덩어리부터 되돌려 세운다
    for (const b of this.blobs) {
      if (live.length >= n) break
      if (!b.leaving) continue
      b.leaving = 0
      b.body.frictionAir = 0.03
      Body.setVelocity(b.body, { x: -b.body.velocity.x * 0.5, y: -b.body.velocity.y * 0.5 })
      live = [...live, b]
    }
    if (n < live.length) {
      for (const b of live.slice(n)) {
        b.leaving = 2.5
        b.body.collisionFilter.mask = 0
        const p = b.body.position
        const a = Math.atan2(p.y, p.x)
        Body.setVelocity(b.body, { x: Math.cos(a) * 14, y: Math.sin(a) * 14 })
        b.body.frictionAir = 0
      }
    } else {
      const st = STAGE_SHAPE[shape.stage as 1 | 2 | 3]
      for (let i = live.length; i < n; i++) {
        const a = Math.random() * Math.PI * 2
        const from = this.spread * 1.6
        const to = Math.sqrt(Math.random()) * this.spread * 0.9
        const r = (st.rMin + (st.rMax - st.rMin) * Math.random() ** 1.8) * this.size
        const body = Bodies.circle(Math.cos(a) * from, Math.sin(a) * from, r, {
          frictionAir: 0.03, friction: 0.02, restitution: 0.25,
          collisionFilter: { group: 0, category: 1, mask: 0 },
        })
        const v = (from - to) * 0.03
        Body.setVelocity(body, { x: -Math.cos(a) * v, y: -Math.sin(a) * v })
        Composite.add(this.engine.world, body)
        this.blobs.push(this.newBlob(body, r, Math.random))
      }
    }
  }

  // 덩어리 모양을 통째로 바꾼다 (실험실)
  reshape(kind: number) {
    if (!this.shape) return
    this.shape.shapeKind = kind
    for (const b of this.blobs) b.verts = makeVerts(kind, Math.random)
  }

  // 정거장 관문을 넘는 순간 온 우주가 가볍게 출렁인다: 옆으로 조금 쓸리고 바깥으로 조금 밀린다
  kick(dir: number) {
    for (const b of this.blobs) {
      if (b.leaving || b.merging) continue
      const p = b.body.position, r = Math.hypot(p.x, p.y) || 1
      Body.setVelocity(b.body, { x: b.body.velocity.x + ((-p.y / r) * 1.1 * dir + (p.x / r) * 0.5), y: b.body.velocity.y + ((p.x / r) * 1.1 * dir + (p.y / r) * 0.5) })
    }
    for (let i = 0; i < this.dustCount; i++) {
      const x = this.dx[i], y = this.dy[i], r = Math.hypot(x, y) || 1
      this.dvx[i] += (-y / r) * 1.5 * dir + (x / r) * 0.7
      this.dvy[i] += (x / r) * 1.5 * dir + (y / r) * 0.7
    }
  }

  liveBlobCount() {
    return this.blobs.filter((b) => !b.leaving && !b.merging).length
  }

  // 누른 자리로 끌어당기기. point는 엔진 좌표, dustPoint는 먼지 좌표. strength 0~1.
  pull: null | { x: number; y: number; dx: number; dy: number; strength: number; swirl: number } = null

  // 놓았을 때 다시 흩어진다 (3번 정거장 전)
  scatter(x: number, y: number, dxp: number, dyp: number) {
    for (const b of this.blobs) {
      const p = b.body.position
      const ox = p.x - x, oy = p.y - y
      const d = Math.hypot(ox, oy) || 1
      if (d > 260) continue
      const k = (1 - d / 260) * 4.5
      Body.setVelocity(b.body, { x: b.body.velocity.x + (ox / d) * k, y: b.body.velocity.y + (oy / d) * k })
    }
    for (let i = 0; i < this.dustCount; i++) {
      const ox = this.dx[i] - dxp, oy = this.dy[i] - dyp
      const d = Math.hypot(ox, oy) || 1
      if (d > 300) continue
      const k = (1 - d / 300) * 6
      this.dvx[i] += (ox / d) * k; this.dvy[i] += (oy / d) * k
    }
  }

  // 누른 자리 둘레에 모인 물질의 양(덩어리 넓이 합)
  gathered(x: number, y: number, radius: number): number {
    let m = 0
    for (const b of this.blobs) {
      if (b.leaving || b.merging) continue
      const p = b.body.position
      const d = Math.hypot(p.x - x, p.y - y)
      if (d < radius + b.r) m += b.r * b.r
    }
    return m
  }

  // 이 우주의 평균 덩어리 넓이: 별 하나에 필요한 양의 기준. 폭발 단계가 난이도를 바꾸지 않게 한다.
  meanArea(): number {
    let a = 0, n = 0
    for (const b of this.blobs) if (!b.leaving && !b.merging) { a += b.r * b.r; n++ }
    return n ? a / n : 100
  }

  // 먼지 좌표에서 반지름 안의 먼지 비율
  dustNear(x: number, y: number, radius: number): number {
    let c = 0
    const r2 = radius * radius
    for (let i = 0; i < this.dustCount; i++) {
      if (this.dlife[i] !== 1) continue
      const dx = this.dx[i] - x, dy = this.dy[i] - y
      if (dx * dx + dy * dy < r2) c++
    }
    return this.dustCount ? c / this.dustCount : 0
  }

  canLightStar() {
    return this.stars.length < MAX_STARS
  }

  // 모인 덩어리들을 하나의 별로 합친다.
  ignite(x: number, y: number, radius: number): Star | null {
    if (!this.canLightStar()) return null
    const near = this.blobs
      .filter((b) => !b.leaving && !b.merging)
      .map((b) => ({ b, d: Math.hypot(b.body.position.x - x, b.body.position.y - y) }))
      .filter((o) => o.d < radius + o.b.r)
      .sort((a, b) => a.d - b.d)
    // 가벼운 우주에서도 별 12개를 켤 물질이 남게, 별 하나가 삼키는 덩어리 수를 제한한다.
    const total = this.liveBlobCount()
    const take = near.slice(0, Math.max(3, Math.round(total * 0.1)))
    let sx = 0, sy = 0, sm = 0
    for (const { b } of take) {
      const a = b.r * b.r
      sx += b.body.position.x * a; sy += b.body.position.y * a; sm += a
    }
    const cx = sm ? sx / sm : x, cy = sm ? sy / sm : y
    const r = 3.2 * this.size + Math.sqrt(sm) * 0.12
    const body = Bodies.circle(cx, cy, r, { isStatic: true, restitution: 0.4 })
    Composite.add(this.engine.world, body)
    const star: Star = { x: cx, y: cy, r, born: this.time, body }
    this.stars.push(star)
    for (const { b } of take) {
      b.merging = { x: b.body.position.x, y: b.body.position.y, t: 0, star }
      Composite.remove(this.engine.world, b.body)
    }
    // 켜지는 순간 둘레를 살짝 밀어낸다 (빛의 압력)
    for (const b of this.blobs) {
      if (b.merging || b.leaving) continue
      const p = b.body.position
      const ox = p.x - cx, oy = p.y - cy
      const d = Math.hypot(ox, oy) || 1
      if (d > 230) continue
      const k = (1 - d / 230) * 6.5
      Body.setVelocity(b.body, { x: b.body.velocity.x + (ox / d) * k, y: b.body.velocity.y + (oy / d) * k })
      b.heat = 0
    }
    return star
  }

  // 한 프레임 진행. cold: 0(뜨거움)~1(식음). 식을수록 서로 끌어당겨 뭉친다.
  update(dt: number, cold: number) {
    if (!this.shape) return
    this.acc = Math.min(this.acc + dt * 1000, STEP * 3)
    while (this.acc >= STEP) {
      this.acc -= STEP
      this.time += STEP / 1000
      this.step(cold)
    }
  }

  private step(cold: number) {
    const blobs = this.blobs
    const n = blobs.length
    const t = this.time
    const G = 0.32 * cold * (this.shape?.gravity ?? 1)
    const pull = this.pull
    const limit = this.spread * 1.35

    for (let i = 0; i < n; i++) {
      const bi = blobs[i]
      if (bi.merging) continue
      const body = bi.body
      if (bi.leaving) continue
      // 폭발 직후의 겹침을 피한 뒤 충돌을 켠다
      if (body.collisionFilter.mask === 0 && t > 0.25 && !bi.leaving) body.collisionFilter.mask = 0xffffffff
      const px = body.position.x, py = body.position.y
      let ax = 0, ay = 0
      if (G > 0) {
        for (let j = 0; j < n; j++) {
          if (j === i) continue
          const bj = blobs[j]
          if (bj.merging || bj.leaving) continue
          const qx = bj.body.position.x - px, qy = bj.body.position.y - py
          const d2 = qx * qx + qy * qy
          if (d2 > 150 * 150) continue
          const f = (G * bj.r * bj.r) / (d2 + 400) / Math.sqrt(d2 + 1)
          ax += qx * f; ay += qy * f
        }
        for (const s of this.stars) {
          const qx = s.x - px, qy = s.y - py
          const d2 = qx * qx + qy * qy
          if (d2 > 320 * 320) continue
          const f = (G * 120) / (d2 + 900) / Math.sqrt(d2 + 1)
          ax += qx * f; ay += qy * f
        }
      }
      // 소용돌이: 온 우주가 천천히 돈다
      if (this.swirl) { ax -= py * 2.9e-5 * this.swirl; ay += px * 2.9e-5 * this.swirl }
      // 너무 멀리 간 덩어리는 살살 되돌린다
      const r0 = Math.hypot(px, py)
      if (r0 > limit) {
        ax -= (px / r0) * 0.02; ay -= (py / r0) * 0.02
      }
      if (pull) {
        const qx = pull.x - px, qy = pull.y - py
        const d = Math.hypot(qx, qy) || 1
        // 어디를 눌러도 채울 수 있게 범위를 넓게. 가까울수록 세다.
        const reach = this.spread * 1.1
        let a = pull.strength * 0.12 * Math.max(0.14, 1 - d / reach) ** 1.5
        if (d < 26) a *= d / 26 // 한가운데서 튀지 않게
        ax += (qx / d) * a + (-qy / d) * a * pull.swirl
        ay += (qy / d) * a + (qx / d) * a * pull.swirl
        if (d < 60) bi.heat = Math.min(1, bi.heat + 0.02 * pull.strength)
        else bi.heat *= 0.985
      } else {
        bi.heat *= 0.985
      }
      body.force.x += (body.mass * ax) / STEP2
      body.force.y += (body.mass * ay) / STEP2
      // 퍼지고 나면 공기 저항을 보통 값으로 되돌린다
      if (t > 3 && body.frictionAir !== 0.022) body.frictionAir = 0.022
    }

    Engine.update(this.engine, STEP)

    // 흘러 나가는 덩어리와 별로 빨려 드는 덩어리
    for (let i = blobs.length - 1; i >= 0; i--) {
      const b = blobs[i]
      if (b.leaving) {
        b.leaving -= STEP / 1000
        if (b.leaving <= 0) {
          Composite.remove(this.engine.world, b.body)
          blobs.splice(i, 1)
        }
      } else if (b.merging) {
        b.merging.t += STEP / 1000 / 0.45
        if (b.merging.t >= 1) blobs.splice(i, 1)
      }
    }

    // 먼지
    const fr = 1 - this.dustFriction
    const sw = this.swirl * 2.9e-5 * (this.dustFriction / 0.022)
    for (let i = 0; i < this.dustCount; i++) {
      if (this.dlife[i] < 0) continue
      let vx = this.dvx[i], vy = this.dvy[i]
      if (pull) {
        const qx = pull.dx - this.dx[i], qy = pull.dy - this.dy[i]
        const d = Math.hypot(qx, qy) || 1
        let a = pull.strength * 0.16 * Math.max(0.15, 1 - d / (this.spread * 2.5))
        if (d < 18) a *= d / 18
        // 먼지는 소용돌이치며 빨려 든다
        vx += (qx / d) * a - (qy / d) * a * (0.9 + pull.swirl)
        vy += (qy / d) * a + (qx / d) * a * (0.9 + pull.swirl)
      }
      if (sw) { vx -= this.dy[i] * sw; vy += this.dx[i] * sw }
      vx *= fr; vy *= fr
      this.dvx[i] = vx; this.dvy[i] = vy
      this.dx[i] += vx; this.dy[i] += vy
      if (this.dlife[i] < 1) {
        this.dlife[i] -= STEP / 1000 / 1.6
        if (this.dlife[i] <= 0) this.dlife[i] = -1
      }
    }
    // 다 사라진 먼지는 끝에서 잘라 낸다
    while (this.dustCount > 0 && this.dlife[this.dustCount - 1] === -1) this.dustCount--
    // 쓰는 중인 칸 뒤의 빈칸을 채우지 않으므로 dlife 1인 것만 센다
  }

  activeDust(): number {
    let c = 0
    for (let i = 0; i < this.dustCount; i++) if (this.dlife[i] === 1) c++
    return c
  }
}
