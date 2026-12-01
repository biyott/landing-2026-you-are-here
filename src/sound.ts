// 우주의 배경 소리: 코드로 만드는 조용한 울림. 외부 음원 없음.
// 켜면 울림 위에 느린 화음과 이따금 들리는 별 소리가 흐른다. 누르면 단계만큼 깊게 울린다.

// 깔리는 화음(라 단조의 벌임): A, F, G, E 뿌리
const CHORDS: ReadonlyArray<ReadonlyArray<number>> = [
  [110, 164.8, 246.9, 293.7], // 라 · 미 · 나 · 레
  [87.3, 130.8, 174.6, 220], // 파 · 도 · 파 · 라
  [98, 146.8, 196, 246.9], // sol · re · sol · 나
  [82.4, 123.5, 164.8, 220], // mi · si · mi · 라
]
// 별 소리: 멀리서 오는 밝은 소리
const BELLS: ReadonlyArray<number> = [440, 523.25, 587.33, 659.25, 880, 987.77]

export class SpaceSound {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private echo: DelayNode | null = null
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
    else if (this.ctx) this.fade(false)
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

  // 터질 때: 단계만큼 깊게 붕 뜨는 울림
  boom(stage: number) {
    const ac = this.ctx
    if (!ac || !this.master || !this.want) return
    const t = ac.currentTime
    const vol = [0.14, 0.22, 0.3, 0.38][stage] ?? 0.2
    const o = ac.createOscillator()
    o.type = 'sine'
    o.frequency.setValueAtTime(46, t)
    o.frequency.exponentialRampToValueAtTime(30, t + 1.1)
    const g = ac.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(vol, t + 0.05)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4)
    o.connect(g).connect(this.master)
    o.start(t)
    o.stop(t + 1.5)
  }

  private fade(on: boolean) {
    const ac = this.ctx
    if (!ac || !this.master) return
    const t = ac.currentTime
    this.master.gain.setTargetAtTime(on ? 0.9 : 0.0001, t, on ? 0.6 : 0.35)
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

  destroy() { window.clearInterval(this.timer) }
}
