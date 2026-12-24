/** Spoken instructions and vibration. Plays the recorded instructor; the device's own voice only steps in when a recording cannot be loaded. */
import { clipKey } from './key'; import raw from '../data/voice.json';
const IDX = raw as unknown as { files: Record<string, string>; at: Record<string, [pack: number, from: number, size: number]> };
interface Bridge { speak(text: string, lang: string): void; hush(): void; buzz(ms: number): void; keepAwake?(on: boolean): void } const app = () => (globalThis as { HalfClutchApp?: Bridge }).HalfClutchApp;
const nap = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
export class Voice {
  on = true; buzzOn = true; lang: 'en' | 'hi' = 'en'; onTalk: (on: boolean) => void = () => {}; /** the game's sound, once a tap has opened it */ audio: () => AudioContext | null = () => null;
  private tag = ''; private turn = 0; private src: { s: AudioBufferSourceNode; g: GainNode } | null = null; private packs = new Map<string, Promise<ArrayBuffer | null>>(); private clips = new Map<string, AudioBuffer>();
  /** fetch the recordings of a language ahead of time, so the first sentence starts at once: messages and practice ground first, roads only when needed */
  warm(road = false) { if (this.on) void this.pack(0).then(() => { if (road) void this.pack(1); }); }
  private pack(p: number) { const id = this.lang + p, was = this.packs.get(id); if (was) return was; const f = IDX.files[id], q = f ? fetch('./vo/' + f).then(r => (r.ok ? r.arrayBuffer() : null)).catch(() => null) : Promise.resolve(null); this.packs.set(id, q); void q.then(b => { if (!b) this.packs.delete(id); /* try again next time */ }); return q; }
  private async clip(text: string, c: AudioContext): Promise<AudioBuffer | 'none' | 'fail'> { const k = clipKey(text), at = IDX.at[k], have = this.clips.get(k); if (have) return have; if (!at) return 'none'; const all = await Promise.race([this.pack(at[0]), nap(3500).then(() => null)]); if (!all) return 'fail'; try { const b = await c.decodeAudioData(all.slice(at[1], at[1] + at[2])); this.clips.set(k, b); if (this.clips.size > 24) this.clips.delete(this.clips.keys().next().value!); return b; } catch { return 'fail'; } }
  /** speak one or more sentences, one after the other. A newer call always replaces an older one */
  say(text: string, key = text, ...then: string[]) { if (!this.on || !text || key === this.tag) return; this.stop(); this.tag = key; void this.run([text, ...then.filter(Boolean)], ++this.turn); }
  private async run(list: string[], me: number) {
    const c = this.audio(); if (!c) { this.device(list.join(' ')); return; }
    for (let i = 0; i < list.length; i++) { const b = await this.clip(list[i], c); if (me !== this.turn) return; if (b === 'none') continue; if (b === 'fail') { this.device(list.slice(i).join(' ')); return; } if (i) { await nap(320); if (me !== this.turn) return; } this.onTalk(true); await this.play(b, c); if (me !== this.turn) return; this.onTalk(false); }
  }
  /** well above the engine, with a limiter so that no syllable distorts */
  private lim: DynamicsCompressorNode | null = null; private bus(c: AudioContext) { if (this.lim?.context === c) return this.lim; const l = c.createDynamicsCompressor(); l.threshold.value = -9; l.knee.value = 6; l.ratio.value = 14; l.attack.value = .002; l.release.value = .12; l.connect(c.destination); return (this.lim = l); }
  private play(b: AudioBuffer, c: AudioContext) { return new Promise<void>(done => { const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; g.gain.value = 2; s.connect(g).connect(this.bus(c)); s.onended = () => { if (this.src?.s === s) this.src = null; done(); }; this.src = { s, g }; s.start(); }); }
  /** fade out instead of cutting a word in half */
  private stop() { this.turn++; const q = this.src, c = this.audio(); this.src = null; if (q && c) { try { q.g.gain.setTargetAtTime(0, c.currentTime, .025); q.s.stop(c.currentTime + .12); } catch { /* already over */ } } const a = app(); try { if (a) a.hush(); else if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel(); } catch { /* ignore */ } this.onTalk(false); }
  private pick() { const vs = speechSynthesis.getVoices(), want = this.lang === 'hi' ? ['hi-IN', 'hi'] : ['en-IN', 'en-GB', 'en']; for (const w of want) { const v = vs.find(x => x.lang.replace('_', '-').startsWith(w)); if (v) return v; } return null; }
  /** the phone's or browser's own voice. A Hindi line is skipped when the device has no Hindi voice, instead of being misread */
  private device(text: string) { const a = app(); if (a) { try { a.speak(text, this.lang === 'hi' ? 'hi-IN' : 'en-IN'); } catch { /* no voice */ } return; } if (typeof speechSynthesis === 'undefined') return; try { const v = this.pick(); if (!v && this.lang === 'hi' && speechSynthesis.getVoices().length) return; const u = new SpeechSynthesisUtterance(text); if (v) u.voice = v; u.lang = v?.lang ?? (this.lang === 'hi' ? 'hi-IN' : 'en-IN'); u.onstart = () => this.onTalk(true); u.onend = u.onerror = () => this.onTalk(false); speechSynthesis.speak(u); } catch { /* no voice */ } }
  hush() { this.tag = ''; this.stop(); }
  buzz(ms: number) { if (!this.buzzOn) return; const a = app(); try { if (a) a.buzz(ms); else navigator.vibrate?.(ms); } catch { /* ignore */ } }
  awake(on: boolean) { const a = app(); if (a?.keepAwake) { try { a.keepAwake(on); } catch { /* ignore */ } return; } const n = navigator as { wakeLock?: { request(t: 'screen'): Promise<{ release(): Promise<void> }> } }; if (on && !this.lock && n.wakeLock) { n.wakeLock.request('screen').then(l => { this.lock = l; (l as unknown as EventTarget).addEventListener?.('release', () => { if (this.lock === l) this.lock = null; }); }).catch(() => {}); } else if (!on && this.lock) { void this.lock.release().catch(() => {}); this.lock = null; } } private lock: { release(): Promise<void> } | null = null;
}
