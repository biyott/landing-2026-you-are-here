// 우주의 배경 소리와 효과음: 코드로 만드는 조용한 울림과 빛 소리. 외부 음원 없음.
// 켜면 울림 위에 느린 화음과 이따금 들리는 별 소리가 흐른다. 누르면 모으고 터지는 소리가 함께 울린다.

// 깔리는 화음(라 단조의 벌임): A, F, G, E 뿌리
const CHORDS: ReadonlyArray<ReadonlyArray<number>> = [
  [110, 164.8, 246.9, 293.7], // 라 · 미 · 시 · 레
  [87.3, 130.8, 174.6, 220], // 파 · 도 · 파 · 라
  [98, 146.8, 196, 246.9], // 솔 · 레 · 솔 · 시
  [82.4, 123.5, 164.8, 220], // 미 · 시 · 미 · 라
]
// 별 소리: 멀리서 오는 밝은 소리
const BELLS: ReadonlyArray<number> = [440, 523.25, 587.33, 659.25, 880, 987.77]
// 첫 별 점화 화음: 별마다 조금씩 다른 밝은 빛깔
const STAR_NOTES: ReadonlyArray<ReadonlyArray<number>> = [
  [659.25, 880, 1318.5, 1760],
  [659.25, 987.77, 1318.5, 1975.53],
  [587.33, 880, 1174.66, 1760],
]

type ChargeNodes = {
  oL: OscillatorNode; oR: OscillatorNode; oHi: OscillatorNode; oAir: OscillatorNode
  gHi: GainNode; gAir: GainNode; ns: AudioBufferSourceNode; bp: BiquadFilterNode; ng: GainNode
  gain: GainNode
}
type GatherNodes = {
  ns: AudioBufferSourceNode; bp: BiquadFilterNode; ng: GainNode
  oL: OscillatorNode; oR: OscillatorNode; oH: OscillatorNode; oAir: OscillatorNode
  gL: GainNode; gR: GainNode; gH: GainNode; gAir: GainNode
}

function makeHallIR(ac: AudioContext, dur = 3.1, decay = 2.35): AudioBuffer {
  const rate = ac.sampleRate
  const len = Math.floor(rate * dur)
  const ir = ac.createBuffer(2, len, rate)
  const pre = Math.floor(rate * 0.022)
  for (let ch = 0; ch < 2; ch++) {
    const out = ir.getChannelData(ch)
    let lp = 0
    for (let i = pre; i < len; i++) {
      const k = (i - pre) / (len - pre)
      const early = i < pre + rate * 0.08 ? 1.25 : 1.0
      const env = Math.pow(1 - k, decay) * Math.min(1, (i - pre) / (rate * 0.015)) * early
      const white = Math.random() * 2 - 1
      const alpha = 0.48 + (1 - k) * 0.42
      lp = lp + alpha * (white - lp)
      out[i] = lp * env * 0.5
    }
  }
  return ir
}

function makeAirNoise(ac: AudioContext, dur = 3.2): AudioBuffer {
  const len = Math.floor(ac.sampleRate * dur)
  const buf = ac.createBuffer(2, len, ac.sampleRate)
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch)
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1
      b0 = 0.99886 * b0 + w * 0.0555179
      b1 = 0.99332 * b1 + w * 0.0750759
      b2 = 0.96900 * b2 + w * 0.1538520
      b3 = 0.86650 * b3 + w * 0.3104856
      b4 = 0.55000 * b4 + w * 0.5329522
      d[i] = (b0 + b1 + b2 + b3 + b4 + w * 0.06) * 0.16
    }
  }
  return buf
}

function makeCrispNoise(ac: AudioContext, dur = 0.25): AudioBuffer {
  const len = Math.floor(ac.sampleRate * dur)
  const buf = ac.createBuffer(2, len, ac.sampleRate)
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch)
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * 0.7
  }
  return buf
}

export class SpaceSound {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private fxMaster: GainNode | null = null
  private fxDry: GainNode | null = null
  private fxWet: GainNode | null = null
  private echo: DelayNode | null = null
  private airBuf: AudioBuffer | null = null
  private crispBuf: AudioBuffer | null = null
  private chargeNodes: ChargeNodes | null = null
  private gatherNodes: GatherNodes | null = null
  private starIndex = 0
  private timer = 0
  private chordAt = 0
  private bellAt = 0
  private chordI = 0
  private want = false

  constructor(want: boolean) { this.want = want }

  get enabled() { return this.want }
  get started() { return !!this.ctx }
  get flowing() { return !!this.ctx && this.ctx.state === 'running' }

  info() {
    return { want: this.want, state: this.ctx?.state ?? 'none', master: this.master ? Number(this.master.gain.value.toFixed(3)) : 0 }
  }

  toggle(): boolean {
    this.want = !this.want
    if (this.want) { this.ensure(); this.fade(true); this.chime() }
    else if (this.ctx) { this.stopCharge(false); this.stopGather(false); this.fade(false) }
    return this.want
  }

  // 첫 손짓에서 소리를 깨운다. 브라우저는 소리를 사람의 손짓 뒤에만 시작하게 한다.
  kick() {
    if (!this.want || this.ctx) return
    this.ensure()
    this.fade(true)
  }

  // 페이지를 여는 순간부터 곧바로 흐르게 해 본다: 허락하는 브라우저에서는 처음부터 울린다.
  tryStart() {
    if (!this.want || this.ctx) return
    this.ensure()
    this.fade(true)
  }

  // 사람의 손짓이 오면 잠든 소리를 곧바로 잇는다
  wake() {
    if (!this.want) return
    if (!this.ctx) this.ensure()
    this.fade(true)
  }

  // 켜자마자 한 소리로 알린다
  private chime() {
    if (this.ctx) this.bell(this.ctx.currentTime + 0.06)
  }

  private routeFx(node: AudioNode, panVal = 0, wet = 0.45) {
    const ac = this.ctx!
    const dry = this.fxDry!, wetNode = this.fxWet!
    let out: AudioNode = node
    if (typeof ac.createStereoPanner === 'function') {
      const pan = ac.createStereoPanner()
      pan.pan.value = panVal
      node.connect(pan)
      out = pan
    }
    out.connect(dry)
    if (wet > 0) {
      const wg = ac.createGain()
      wg.gain.value = wet
      out.connect(wg).connect(wetNode)
    }
  }

  private crystal(freq: number, startAt: number, dur: number, amp: number, pan: number, wet = 0.78, attack = 0.012) {
    const ac = this.ctx
    if (!ac || !this.fxDry || !this.fxWet) return
    const layers: ReadonlyArray<readonly [number, number, number]> = [
      [1, 1.0, 1.0],
      [2.002, 0.24, 0.55],
      [3.004, 0.075, 0.3],
    ]
    for (const [mul, vol, lenMul] of layers) {
      const o = ac.createOscillator()
      o.type = 'sine'
      o.frequency.value = freq * mul
      const g = ac.createGain()
      const d = dur * lenMul
      g.gain.setValueAtTime(0.0001, startAt)
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, amp * vol), startAt + attack)
      g.gain.exponentialRampToValueAtTime(0.0001, startAt + d)
      o.connect(g)
      this.routeFx(g, pan, wet)
      o.start(startAt)
      o.stop(startAt + d + 0.06)
    }
  }

  // 한 점 모으기: 조용한 울림 위로 단계와 폭발이 분명하게 떠오르도록 가볍게 깐다
  setCharge(level: number, active: boolean, snap = false) {
    const ac = this.ctx
    if (!active || !this.want || !ac || !this.fxDry || !this.fxWet || !this.airBuf || ac.state !== 'running') {
      if (this.chargeNodes) this.stopCharge(snap)
      return
    }
    const k = Math.max(0, Math.min(1, level))
    const t = ac.currentTime
    if (!this.chargeNodes) {
      const gain = ac.createGain()
      gain.gain.setValueAtTime(0.0001, t)
      gain.gain.linearRampToValueAtTime(0.075, t + 0.18)
      const oL = ac.createOscillator(); oL.type = 'sine'; oL.frequency.setValueAtTime(110, t)
      const oR = ac.createOscillator(); oR.type = 'sine'; oR.frequency.setValueAtTime(164.81, t)
      const oHi = ac.createOscillator(); oHi.type = 'sine'; oHi.frequency.setValueAtTime(329.63, t)
      const oAir = ac.createOscillator(); oAir.type = 'sine'; oAir.frequency.setValueAtTime(659.25, t)
      const gHi = ac.createGain(); gHi.gain.setValueAtTime(0.01, t)
      const gAir = ac.createGain(); gAir.gain.setValueAtTime(0.001, t)
      if (typeof ac.createStereoPanner === 'function') {
        const pL = ac.createStereoPanner(); pL.pan.value = -0.4
        const pR = ac.createStereoPanner(); pR.pan.value = 0.4
        oL.connect(pL).connect(gain)
        oR.connect(pR).connect(gain)
      } else {
        oL.connect(gain); oR.connect(gain)
      }
      oHi.connect(gHi).connect(gain)
      oAir.connect(gAir).connect(gain)
      const ns = ac.createBufferSource(); ns.buffer = this.airBuf; ns.loop = true
      const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.setValueAtTime(750, t); bp.Q.value = 1.1
      const ng = ac.createGain(); ng.gain.setValueAtTime(0.018, t)
      ns.connect(bp).connect(ng).connect(gain)
      gain.connect(this.fxDry)
      const wg = ac.createGain(); wg.gain.value = 0.58
      gain.connect(wg).connect(this.fxWet)
      oL.start(t); oR.start(t); oHi.start(t); oAir.start(t); ns.start(t)
      this.chargeNodes = { oL, oR, oHi, oAir, gHi, gAir, ns, bp, ng, gain }
    }
    const n = this.chargeNodes
    n.oL.frequency.setTargetAtTime(110 * Math.pow(1.5, k), t, 0.07)
    n.oR.frequency.setTargetAtTime(164.81 * Math.pow(1.5, k), t, 0.07)
    n.oHi.frequency.setTargetAtTime(329.63 * Math.pow(2.0, k), t, 0.07)
    n.oAir.frequency.setTargetAtTime(659.25 * Math.pow(2.0, k), t, 0.07)
    n.gHi.gain.setTargetAtTime(0.03 + k * k * 0.24, t, 0.07)
    n.gAir.gain.setTargetAtTime(0.005 + k * k * k * 0.14, t, 0.07)
    n.bp.frequency.setTargetAtTime(750 + k * 2800, t, 0.07)
    n.ng.gain.setTargetAtTime(0.018 + k * 0.06, t, 0.07)
    n.gain.gain.setTargetAtTime(0.065 + k * 0.078, t, 0.07)
  }

  private stopCharge(snap: boolean) {
    const n = this.chargeNodes
    const ac = this.ctx
    if (!n || !ac) return
    this.chargeNodes = null
    const t = ac.currentTime
    n.gain.gain.cancelScheduledValues(t)
    n.gain.gain.setTargetAtTime(0.0001, t, snap ? 0.012 : 0.045)
    window.setTimeout(() => {
      try { n.oL.stop(); n.oR.stop(); n.oHi.stop(); n.oAir.stop(); n.ns.stop() } catch { /* 이미 끝남 */ }
    }, 240)
  }

  // 단계 경계(불씨 → 불꽃 → 섬광): 모으기 위로 또렷하게 떠오르는 밝은 울림
  stagePing(stage: number) {
    const ac = this.ctx
    if (!ac || !this.fxDry || !this.want || ac.state !== 'running') return
    const t = ac.currentTime
    const sets: Record<number, ReadonlyArray<readonly [number, number, number]>> = {
      1: [[329.63, 0.21, -0.22], [659.25, 0.12, 0.22]],
      2: [[440, 0.24, -0.28], [659.25, 0.16, 0], [880, 0.14, 0.28]],
      3: [[659.25, 0.25, -0.35], [987.77, 0.2, 0], [1318.5, 0.18, 0.35]],
    }
    const list = sets[stage]
    if (!list) return
    list.forEach(([f, amp, p], i) => {
      this.crystal(f, t + i * 0.018, 1.55, amp, p, 0.72, 0.006)
    })
  }

  // 터질 때: 선명한 우주 타격 + 깊은 울림 + 넓게 퍼지는 화음과 별빛
  boom(stage: number) {
    const ac = this.ctx
    if (!ac || !this.fxDry || !this.fxWet || !this.airBuf || !this.want) return
    this.stopCharge(true)
    const t = ac.currentTime + 0.02
    const s = Math.max(1, Math.min(3, stage))

    // 깊은 바닥 울림
    const sub = ac.createOscillator()
    sub.type = 'sine'
    sub.frequency.setValueAtTime(64 + s * 6, t)
    sub.frequency.exponentialRampToValueAtTime(30, t + 0.9 + s * 0.2)
    const subG = ac.createGain()
    subG.gain.setValueAtTime(0.0001, t)
    subG.gain.exponentialRampToValueAtTime(0.38 + s * 0.11, t + 0.016)
    subG.gain.exponentialRampToValueAtTime(0.0001, t + 1.05 + s * 0.28)
    sub.connect(subG).connect(this.fxDry)
    sub.start(t)
    sub.stop(t + 1.5)

    // 선명한 우주 빛 타격
    const strikeMap: Record<number, ReadonlyArray<number>> = {
      1: [220, 329.63, 659.25],
      2: [164.81, 220, 440, 659.25, 987.77],
      3: [110, 220, 329.63, 440, 659.25, 987.77, 1318.5],
    }
    const strikes = strikeMap[s]
    strikes.forEach((f, i) => {
      const pan = strikes.length > 1 ? ((i / (strikes.length - 1)) * 2 - 1) * 0.6 : 0
      const peak = (0.28 / Math.sqrt(strikes.length)) * (0.95 + s * 0.26)
      this.crystal(f, t, 0.85 + s * 0.25, peak, pan, 0.62, 0.004)
    })

    // 사방으로 퍼지는 공기 파문
    const wave = ac.createBufferSource()
    wave.buffer = this.airBuf
    const wHP = ac.createBiquadFilter(); wHP.type = 'highpass'; wHP.frequency.value = 380
    const wLP = ac.createBiquadFilter(); wLP.type = 'lowpass'
    wLP.frequency.setValueAtTime(6800 + s * 1800, t)
    wLP.frequency.exponentialRampToValueAtTime(620, t + 1.05 + s * 0.3)
    const wG = ac.createGain()
    wG.gain.setValueAtTime(0.0001, t)
    wG.gain.exponentialRampToValueAtTime(0.32 + s * 0.1, t + 0.014)
    wG.gain.exponentialRampToValueAtTime(0.0001, t + 1.15 + s * 0.32)
    wave.connect(wHP).connect(wLP).connect(wG)
    this.routeFx(wG, 0, 0.56)
    wave.start(t)
    wave.stop(t + 1.7)

    // 곧바로 피어나는 우주 화음
    const chordMap: Record<number, ReadonlyArray<number>> = {
      1: [220, 329.63, 493.88, 659.25],
      2: [164.81, 220, 329.63, 493.88, 659.25, 987.77],
      3: [110, 164.81, 220, 293.66, 329.63, 493.88, 659.25, 880, 1318.5],
    }
    const chords = chordMap[s]
    chords.forEach((f, i) => {
      const pan = chords.length > 1 ? ((i / (chords.length - 1)) * 2 - 1) * 0.72 : 0
      const at = t + 0.08 + i * 0.024
      const peak = (0.13 / Math.sqrt(chords.length)) * (0.9 + s * 0.26)
      this.crystal(f * (1 + (i % 2 ? 0.0015 : -0.0015)), at, 2.4 + s * 0.55, peak, pan, 0.84, 0.16)
    })

    // 흩어지는 반짝임
    const sparks = [880, 987.77, 1318.5, 1760, 1975.5, 2637]
    const count = 3 + s * 2
    for (let i = 0; i < count; i++) {
      const at = t + 0.16 + i * 0.11 + Math.random() * 0.05
      const f = sparks[(i + Math.floor(Math.random() * 2)) % sparks.length]
      this.crystal(f, at, 1.2, 0.055 + s * 0.014, (Math.random() * 2 - 1) * 0.8, 0.86, 0.006)
    }
  }

  // 첫 별 모으기: 부드러운 가스 숨결과 밝게 올라가는 화음
  setGather(fill: number, active: boolean, snap = false) {
    const ac = this.ctx
    if (!active || !this.want || !ac || !this.fxDry || !this.fxWet || !this.airBuf || ac.state !== 'running') {
      if (this.gatherNodes) this.stopGather(snap)
      return
    }
    const k = Math.max(0, Math.min(1, fill))
    const ease = k * k * (3 - 2 * k)
    const t = ac.currentTime
    if (!this.gatherNodes) {
      const ns = ac.createBufferSource(); ns.buffer = this.airBuf; ns.loop = true
      const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.setValueAtTime(260, t); bp.Q.setValueAtTime(1.5, t)
      const ng = ac.createGain(); ng.gain.setValueAtTime(0.0001, t)
      ns.connect(bp).connect(ng)
      this.routeFx(ng, 0, 0.52)

      const oL = ac.createOscillator(); oL.type = 'sine'; oL.frequency.setValueAtTime(220, t)
      const oR = ac.createOscillator(); oR.type = 'sine'; oR.frequency.setValueAtTime(329.63, t)
      const oH = ac.createOscillator(); oH.type = 'sine'; oH.frequency.setValueAtTime(440.8, t)
      const oAir = ac.createOscillator(); oAir.type = 'sine'; oAir.frequency.setValueAtTime(880, t)
      const gL = ac.createGain(); gL.gain.setValueAtTime(0.0001, t)
      const gR = ac.createGain(); gR.gain.setValueAtTime(0.0001, t)
      const gH = ac.createGain(); gH.gain.setValueAtTime(0.0001, t)
      const gAir = ac.createGain(); gAir.gain.setValueAtTime(0.0001, t)
      oL.connect(gL); oR.connect(gR); oH.connect(gH); oAir.connect(gAir)
      this.routeFx(gL, -0.45, 0.72)
      this.routeFx(gR, 0.45, 0.72)
      this.routeFx(gH, -0.18, 0.8)
      this.routeFx(gAir, 0.22, 0.88)
      ns.start(t); oL.start(t); oR.start(t); oH.start(t); oAir.start(t)
      this.gatherNodes = { ns, bp, ng, oL, oR, oH, oAir, gL, gR, gH, gAir }
    }
    const n = this.gatherNodes
    n.bp.frequency.setTargetAtTime(260 + ease * 1100, t, 0.06)
    n.ng.gain.setTargetAtTime(0.04 + ease * 0.09, t, 0.06)
    const ratio = Math.pow(2, k * 0.94)
    n.oL.frequency.setTargetAtTime(220 * ratio, t, 0.05)
    n.oR.frequency.setTargetAtTime(329.63 * ratio, t, 0.05)
    n.oH.frequency.setTargetAtTime(440.8 * ratio, t, 0.05)
    n.oAir.frequency.setTargetAtTime(880 * Math.pow(1.5, k), t, 0.05)
    n.gL.gain.setTargetAtTime(0.02 + ease * 0.062, t, 0.05)
    n.gR.gain.setTargetAtTime(0.016 + ease * 0.052, t, 0.05)
    n.gH.gain.setTargetAtTime(0.004 + ease * 0.022, t, 0.05)
    n.gAir.gain.setTargetAtTime(k > 0.4 ? (k - 0.4) * 0.042 : 0.0001, t, 0.06)
  }

  private stopGather(snap: boolean) {
    const n = this.gatherNodes
    const ac = this.ctx
    if (!n || !ac) return
    this.gatherNodes = null
    const t = ac.currentTime
    for (const g of [n.ng, n.gL, n.gR, n.gH, n.gAir]) {
      g.gain.cancelScheduledValues(t)
      g.gain.setTargetAtTime(0.0001, t, snap ? 0.012 : 0.035)
    }
    window.setTimeout(() => {
      try { n.ns.stop(); n.oL.stop(); n.oR.stop(); n.oH.stop(); n.oAir.stop() } catch { /* 이미 끝남 */ }
    }, 200)
  }

  // 첫 별이 켜지는 순간: 짧은 정적 뒤 밝고 선명한 별빛 화음
  starIgnite() {
    const ac = this.ctx
    if (!ac || !this.fxDry || !this.fxWet || !this.crispBuf || !this.want) return
    this.stopGather(true)
    const t = ac.currentTime + 0.035

    const th = ac.createOscillator()
    th.type = 'sine'
    th.frequency.setValueAtTime(220, t)
    th.frequency.exponentialRampToValueAtTime(110, t + 0.36)
    const thG = ac.createGain()
    thG.gain.setValueAtTime(0.0001, t)
    thG.gain.exponentialRampToValueAtTime(0.13, t + 0.012)
    thG.gain.exponentialRampToValueAtTime(0.0001, t + 0.44)
    th.connect(thG).connect(this.fxDry)
    th.start(t)
    th.stop(t + 0.5)

    const flash = ac.createBufferSource()
    flash.buffer = this.crispBuf
    const fHP = ac.createBiquadFilter(); fHP.type = 'highpass'; fHP.frequency.value = 3600
    const fG = ac.createGain()
    fG.gain.setValueAtTime(0.0001, t)
    fG.gain.exponentialRampToValueAtTime(0.055, t + 0.004)
    fG.gain.exponentialRampToValueAtTime(0.0001, t + 0.06)
    flash.connect(fHP).connect(fG)
    this.routeFx(fG, 0, 0.65)
    flash.start(t)
    flash.stop(t + 0.12)

    const notes = STAR_NOTES[this.starIndex++ % STAR_NOTES.length]
    notes.forEach((f, idx) => {
      const at = t + idx * 0.042
      const pan = ((idx / (notes.length - 1)) * 2 - 1) * 0.62
      this.crystal(f, at, 2.5 + idx * 0.25, idx === 0 ? 0.13 : 0.092, pan, 0.88, 0.009)
    })
  }

  private fade(on: boolean) {
    const ac = this.ctx
    if (!ac || !this.master) return
    const t = ac.currentTime
    this.master.gain.setTargetAtTime(on ? 0.9 : 0.0001, t, on ? 0.6 : 0.35)
    if (this.fxMaster) this.fxMaster.gain.setTargetAtTime(on ? 0.95 : 0.0001, t, on ? 0.15 : 0.2)
    if (!on) window.setTimeout(() => { if (!this.want) ac.suspend().catch(() => {}) }, 1200)
    else ac.resume().catch(() => {})
  }

  private ensure() {
    if (this.ctx) { this.ctx.resume().catch(() => {}); return }
    const ac = new AudioContext()
    this.ctx = ac
    const master = ac.createGain()
    master.gain.value = 0.0001
    // 여러 소리가 겹쳐도 무리하게 커지지 않게 한다
    const comp = ac.createDynamicsCompressor()
    comp.threshold.value = -18
    comp.ratio.value = 5
    master.connect(comp).connect(ac.destination)
    this.master = master

    // 효과음 전용 줄기: 260Hz 줄이기 + 밝은 고음 + 넓은 울림
    const fxMaster = ac.createGain()
    fxMaster.gain.value = 0.0001
    const deMud = ac.createBiquadFilter()
    deMud.type = 'peaking'; deMud.frequency.value = 260; deMud.Q.value = 1.0; deMud.gain.value = -3.5
    const presence = ac.createBiquadFilter()
    presence.type = 'peaking'; presence.frequency.value = 2800; presence.Q.value = 0.9; presence.gain.value = 1.8
    const air = ac.createBiquadFilter()
    air.type = 'highshelf'; air.frequency.value = 5500; air.gain.value = 3.8
    const limiter = ac.createDynamicsCompressor()
    limiter.threshold.value = -4; limiter.knee.value = 8; limiter.ratio.value = 4
    limiter.attack.value = 0.004; limiter.release.value = 0.16
    fxMaster.connect(deMud).connect(presence).connect(air).connect(limiter).connect(ac.destination)
    this.fxMaster = fxMaster

    const fxDry = ac.createGain(); fxDry.gain.value = 1.0
    fxDry.connect(fxMaster)
    this.fxDry = fxDry

    const fxWet = ac.createGain(); fxWet.gain.value = 1.0
    const revHP = ac.createBiquadFilter(); revHP.type = 'highpass'; revHP.frequency.value = 220
    const revLP = ac.createBiquadFilter(); revLP.type = 'lowpass'; revLP.frequency.value = 9500
    const conv = ac.createConvolver(); conv.buffer = makeHallIR(ac)
    const revG = ac.createGain(); revG.gain.value = 0.54
    fxWet.connect(revHP).connect(conv).connect(revLP).connect(revG).connect(fxMaster)
    this.fxWet = fxWet

    this.airBuf = makeAirNoise(ac)
    this.crispBuf = makeCrispNoise(ac)

    // 물러나는 메아리: 별 소리가 멀리서 오래 울린다
    const echo = ac.createDelay(1)
    echo.delayTime.value = 0.42
    const back = ac.createGain()
    back.gain.value = 0.34
    const damp = ac.createBiquadFilter()
    damp.type = 'lowpass'
    damp.frequency.value = 2000
    echo.connect(damp).connect(back).connect(echo)
    echo.connect(master)
    this.echo = echo
    this.drone()
    this.wind()
    this.chordAt = ac.currentTime + 1
    this.bellAt = ac.currentTime + 2.5
    this.timer = window.setInterval(() => this.tick(), 250)
  }

  // 깔리는 울림: 깊은 소리 둘이 느리게 오르내린다
  private drone() {
    const ac = this.ctx!
    const lp = ac.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 260
    const g = ac.createGain()
    g.gain.value = 0.5
    lp.connect(g).connect(this.master!)
    for (const [f, v] of [[55, 0.9], [82.4, 0.5], [110.3, 0.28]] as const) {
      const o = ac.createOscillator()
      o.type = 'sine'
      o.frequency.value = f
      const og = ac.createGain()
      og.gain.value = v
      // 물결처럼 오르내린다
      const lfo = ac.createOscillator()
      lfo.frequency.value = 0.05 + Math.random() * 0.05
      const lg = ac.createGain()
      lg.gain.value = v * 0.4
      lfo.connect(lg).connect(og.gain)
      o.connect(og).connect(lp)
      o.start()
      lfo.start()
    }
  }

  // 우주의 숨: 멀리서 흐르는 아주 여린 소리
  private wind() {
    const ac = this.ctx!
    const len = ac.sampleRate * 2
    const buf = ac.createBuffer(1, len, ac.sampleRate)
    const d = buf.getChannelData(0)
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1
    const src = ac.createBufferSource()
    src.buffer = buf
    src.loop = true
    const lp = ac.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 320
    const g = ac.createGain()
    g.gain.value = 0.05
    src.connect(lp).connect(g).connect(this.master!)
    src.start()
  }

  private tick() {
    const ac = this.ctx
    if (!ac || ac.state !== 'running') return
    const ahead = ac.currentTime + 1.2
    if (this.chordAt < ahead) { this.chord(this.chordAt); this.chordAt += 9 + Math.random() * 5 }
    if (this.bellAt < ahead) { this.bell(this.bellAt); this.bellAt += 5 + Math.random() * 6 }
  }

  // 느린 화음: 소리 둘~셋이 4초에 걸쳐 떠올랐다 지운다
  private chord(at: number) {
    const ac = this.ctx!
    const chord = CHORDS[this.chordI++ % CHORDS.length]
    const n = 2 + ((Math.random() * 2) | 0)
    for (let i = 0; i < n; i++) {
      const f = chord[(Math.random() * chord.length) | 0]
      const t = at + Math.random() * 0.8
      const o = ac.createOscillator()
      o.type = 'sine'
      o.frequency.value = f * (1 + (Math.random() - 0.5) * 0.003)
      const g = ac.createGain()
      g.gain.setValueAtTime(0.0001, t)
      g.gain.linearRampToValueAtTime(0.12, t + 2.2)
      g.gain.linearRampToValueAtTime(0.0001, t + 7)
      o.connect(g).connect(this.master!)
      o.start(t)
      o.stop(t + 7.2)
    }
  }

  // 별 소리: 짧게 울려 메아리로 사라진다
  private bell(at: number) {
    const ac = this.ctx!
    const f = BELLS[(Math.random() * BELLS.length) | 0]
    const t = at
    const o = ac.createOscillator()
    o.type = 'sine'
    o.frequency.value = f
    const o2 = ac.createOscillator()
    o2.type = 'sine'
    o2.frequency.value = f * 2.01 // 살짝 비켜 난 소리가 반짝임을 만든다
    const g = ac.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.14, t + 0.03)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 3.2)
    const g2 = ac.createGain()
    g2.gain.value = 0.25
    o2.connect(g2).connect(g)
    o.connect(g)
    g.connect(this.master!)
    if (this.echo) g.connect(this.echo)
    o.start(t); o2.start(t)
    o.stop(t + 3.4); o2.stop(t + 3.4)
  }

  destroy() {
    this.stopCharge(true)
    this.stopGather(true)
    window.clearInterval(this.timer)
  }
}
