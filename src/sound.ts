/** All sound is synthesised here; there are no recordings. One slow piece in D
 *  minor plays under the Lid: a dub pulse, a worn upright piano, dripping
 *  percussion and the hull creaking (GDD §10.3). It listens to the tower.
 *  Queues loosen its timing, a brownout silences everything electric, and
 *  breaking the Lid turns it to D major. */

export interface Mood { queue: number; dark: boolean; through: boolean; rain: number } // queue 0-1
const BEAT = 60 / 72, D = 73.42, step = (n: number): number => D * 2 ** (n / 12);
const MINOR = [0, 2, 3, 5, 7, 9, 10], MAJOR = [0, 2, 4, 5, 7, 9, 11];
/** Roots of the four-bar turn, and the tune over it, both in scale steps. */
const ROOTS = [0, 0, 3, 4], TUNE = [[7, 9, 8, -1, 4], [7, -1, 9, 11, -1], [10, 9, 7, -1, 5], [8, -1, 6, 4, -1]];
/** Two-note arrival chimes, one pair for each line, all inside the key. */
const CHIMES = [[14, 18], [16, 14], [18, 21], [21, 18], [11, 14], [14, 11]];

export class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode; private music!: GainNode; private echo!: DelayNode; private rainGain!: GainNode; private noise!: AudioBuffer;
  private levels = { volume: 0.7, music: 0.6 };
  private mood: Mood = { queue: 0, dark: false, through: false, rain: 0 };
  private next = 0; private at = 0; private lastChime = 0; private asleep = false;

  /** Browsers only allow sound after the player has done something. */
  wake(): void {
    if (this.ctx) { if (!this.asleep) void this.ctx.resume(); return; }
    if (typeof AudioContext === 'undefined') return;
    const c = this.ctx = new AudioContext(), limit = c.createDynamicsCompressor();
    this.master = c.createGain(); this.music = c.createGain(); this.master.connect(limit).connect(c.destination); this.music.connect(this.master);
    this.echo = c.createDelay(2); this.echo.delayTime.value = BEAT * 0.75; const back = c.createGain(), soft = c.createBiquadFilter(); back.gain.value = 0.42; soft.type = 'lowpass'; soft.frequency.value = 1400;
    this.echo.connect(soft).connect(back).connect(this.echo); soft.connect(this.music);
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const rain = c.createBufferSource(), tone = c.createBiquadFilter(); rain.buffer = this.noise; rain.loop = true; tone.type = 'bandpass'; tone.frequency.value = 1900; tone.Q.value = 0.4; this.rainGain = c.createGain(); this.rainGain.gain.value = 0; rain.connect(tone).connect(this.rainGain).connect(this.master); rain.start();
    this.setLevels(this.levels.volume, this.levels.music); this.next = c.currentTime + 0.2; setInterval(() => this.compose(), 200);
  }
  setLevels(volume: number, music: number): void { this.levels = { volume, music }; if (this.ctx) { this.master.gain.value = volume * volume; this.music.gain.value = music * music * 0.9; } }
  listen(mood: Mood): void { this.mood = mood; if (this.ctx) this.rainGain.gain.setTargetAtTime(mood.rain * 0.05, this.ctx.currentTime, 1.5); }
  sleep(on: boolean): void { this.asleep = on; if (this.ctx) void (on ? this.ctx.suspend() : this.ctx.resume()); }

  // ---- Instruments
  private env(t: number, peak: number, length: number, attack = 0.005): GainNode { const g = this.ctx!.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + length); return g; }
  private osc(type: OscillatorType, f: number, t: number, length: number, to: AudioNode, detune = 0): OscillatorNode { const o = this.ctx!.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.detune.value = detune; o.connect(to); o.start(t); o.stop(t + length + 0.05); return o; }
  private piano(f: number, t: number, loud: number, out: AudioNode = this.music): void {
    const g = this.env(t, loud, 2.6); g.connect(out); g.connect(this.echo);
    for (const [type, k, cents] of [['triangle', 1, -7], ['triangle', 1, 9], ['sine', 2, 4]] as const) this.osc(type, f * k, t, 2.6, g, cents); // two strings that no longer agree
  }
  private pulse(f: number, t: number): void { const g = this.env(t, 0.34, 0.55, 0.012); g.connect(this.music); this.osc('sine', f, t, 0.55, g).frequency.exponentialRampToValueAtTime(f * 0.94, t + 0.5); }
  private stab(notes: number[], t: number): void { const g = this.env(t, 0.05, 0.22, 0.004), low = this.ctx!.createBiquadFilter(); low.type = 'lowpass'; low.frequency.setValueAtTime(1500, t); low.frequency.exponentialRampToValueAtTime(300, t + 0.2); low.connect(g); g.connect(this.music); g.connect(this.echo); for (const f of notes) this.osc('sawtooth', f, t, 0.22, low, 5); }
  private drip(t: number, f: number, loud = 0.05): void { const g = this.env(t, loud, 0.09, 0.002); g.connect(this.music); g.connect(this.echo); this.osc('sine', f, t, 0.09, g).frequency.exponentialRampToValueAtTime(f * 2.1, t + 0.07); }
  private hiss(t: number, f: number, length: number, loud: number, out: AudioNode, sweep = 1): void { const n = this.ctx!.createBufferSource(), b = this.ctx!.createBiquadFilter(), g = this.env(t, loud, length, length * 0.2); n.buffer = this.noise; b.type = 'bandpass'; b.Q.value = 9; b.frequency.setValueAtTime(f, t); b.frequency.linearRampToValueAtTime(f * sweep, t + length); n.connect(b).connect(g).connect(out); n.start(t, Math.random()); n.stop(t + length); }

  /** Lay down the next half second, one half-beat at a time. */
  private compose(): void {
    const c = this.ctx!; if (c.state !== 'running') return;
    if (this.next < c.currentTime) this.next = c.currentTime + 0.05; // after a sleep, carry on from now
    while (this.next < c.currentTime + 0.6) {
      const { queue, dark, through } = this.mood, scale = through ? MAJOR : MINOR, note = (n: number, oct = 0) => step(scale[((n % 7) + 7) % 7] + 12 * (Math.floor(n / 7) + oct));
      const half = this.at % 8, bar = Math.floor(this.at / 8) % 4, verse = Math.floor(this.at / 32) % 4, root = ROOTS[bar], loose = () => (Math.random() - 0.5) * 0.09 * queue, t = this.next;
      if (!dark) { if (half === 0 || half === 3 || (half === 6 && verse > 1)) this.pulse(note(root, -1), Math.max(c.currentTime, t + loose())); if (half === 2 || half === 6) this.stab([root, root + 2, root + 4].map((n) => note(n, 1)), Math.max(c.currentTime, t + loose())); }
      if (verse !== 3 || dark) { const n = half % 2 === 0 ? TUNE[(bar + verse) % 4][half / 2] : half === 7 ? TUNE[(bar + verse) % 4][4] : -1; if (n >= 0 && Math.random() > 0.18) this.piano(note(n, 0), Math.max(c.currentTime, t + 0.02 + loose() * 1.4), 0.07); }
      if (through && half % 2 === 1) this.piano(note(root + [0, 2, 4, 7][half >> 1], 2), t, 0.025); // plucked, bright, for the first time
      if ([1, 4, 7].includes(half) && Math.random() > 0.35) this.drip(t + loose(), 700 + ((this.at * 137) % 900));
      if (half === 5 && Math.random() > 0.86) this.hiss(t, 130 + Math.random() * 90, 1.4, 0.16, this.music, 0.7);
      this.next += BEAT / 2; this.at++;
    }
  }

  // ---- Things that happen. Each has something to see as well.
  private play(fn: (t: number) => void): void { if (this.ctx?.state === 'running') fn(this.ctx.currentTime + 0.01); }
  private bell(n: number, t: number, loud: number): void { const g = this.env(t, loud, 0.9), strike = this.env(t, loud * 0.2, 0.2), f = step(MINOR[n % 7] + 12 * (Math.floor(n / 7) + 1)); g.connect(this.master); strike.connect(this.master); this.osc('sine', f, t, 0.9, g); this.osc('sine', f * 2.76, t, 0.2, strike); }
  chime(line: number): void { this.play((t) => { if (t - this.lastChime < 0.7) return; this.lastChime = t; const [a, b] = CHIMES[line % CHIMES.length]; this.bell(a, t, 0.035); this.bell(b, t + 0.13, 0.035); }); }
  build(): void { this.play((t) => { const g = this.env(t, 0.4, 0.18); g.connect(this.master); this.osc('sine', 120, t, 0.18, g).frequency.exponentialRampToValueAtTime(50, t + 0.15); this.hiss(t, 2400, 0.1, 0.35, this.master, 0.6); }); }
  refuse(): void { this.play((t) => { for (const k of [0, 0.09]) { const g = this.env(t + k, 0.07, 0.08); g.connect(this.master); this.osc('square', 130, t + k, 0.08, g); } }); }
  good(): void { this.play((t) => [7, 11, 14].forEach((n, i) => this.bell(n + 7, t + i * 0.09, 0.07))); }
  bad(): void { this.play((t) => [12, 9].forEach((n, i) => this.bell(n, t + i * 0.16, 0.1))); }
  dawn(): void { this.play((t) => [7, 9, 11, 14].forEach((n, i) => this.piano(step(MINOR[n % 7] + 12 * Math.floor(n / 7)), t + i * 0.12, 0.09, this.master))); }
  /** The Lid gives way: a deep blow, falling metal, then daylight in D major. */
  through(): void { this.play((t) => {
    const g = this.env(t, 0.9, 2.2); g.connect(this.master); this.osc('sine', 90, t, 2.2, g).frequency.exponentialRampToValueAtTime(24, t + 1.8);
    for (let i = 0; i < 7; i++) this.hiss(t + i * 0.13, 900 + i * 420, 0.9, 0.3, this.master, 0.5);
    [0, 7, 12, 16, 19, 24, 28].forEach((n, i) => { const e = this.env(t + 1.4 + i * 0.22, 0.09, 7, 1.2); e.connect(this.master); e.connect(this.echo); this.osc('triangle', step(n + 12), t + 1.4 + i * 0.22, 7, e, i % 2 ? 6 : -6); });
  }); }
}
