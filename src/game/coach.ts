import type { Skill, Text } from '../core/types'; import type { Drive, DriveEvent } from './drive'; import type { LessonDef, Metrics, Result } from './lesson'; import type { Save, SkillState } from '../app/store'; import { clamp } from '../core/math'; import { SAY, SIDE, TAG, WHO } from '../data/i18n/coach';
export interface Msg { text: Text; tone: 'good' | 'bad' | 'info'; pri: number; key: string } const DAY = 864e5;
export const ALL: Skill[] = ['clutch', 'gears', 'braking', 'steering', 'left', 'right', 'reverse', 'parking', 'hazard', 'gap', 'signals', 'hill'];
/**
 * Remembers what the learner can do and decides what helps next.
 * - every skill has a confidence that rises with good repetitions and fades with time, so reviews come back spaced out
 * - on-screen help fades as a skill gets stronger and returns after mistakes
 * - live tips are rare, one at a time, and the same tip is given less often each time
 */
export class Coach {
  private last = new Map<string, number>(); private times = new Map<string, number>(); private quiet = 0;
  constructor(public s: Save, private now: () => number = Date.now) {}
  state(k: Skill): SkillState { return (this.s.skills[k] ??= { m: 0, n: 0, run: 0, t: 0 }); }
  /** confidence today, after forgetting */
  level(k: Skill) { const q = this.s.skills[k]; if (!q || !q.n) return 0; const days = Math.max(0, this.now() - q.t) / DAY; return q.m * (.45 + .55 * Math.pow(2, -days / this.span(q))); }
  private span(q: SkillState) { return 1.5 * Math.pow(2.1, q.run); }
  due(k: Skill) { const q = this.s.skills[k]; return !!q && q.n > 0 && this.now() - q.t > this.span(q) * DAY; }
  note(k: Skill, good: number, w = .12) { const q = this.state(k); q.m = clamp(q.m + (good - q.m) * w); q.n++; q.t = this.now(); }
  lesson(def: LessonDef, r: Result, m: Metrics) { const best = this.s.stars[def.id] ?? 0; this.s.stars[def.id] = Math.max(best, r.stars); const g = r.stars === 3 ? 1 : r.stars === 2 ? .7 : .35; for (const k of def.skills) { this.note(k, g, .5); const q = this.state(k); q.run = r.stars === 3 ? Math.min(8, q.run + 1) : r.stars === 1 ? 0 : q.run; } void m; }
  /** how strongly to draw helpers such as the bite band: strong at first, nearly gone when mastered */
  help(k: Skill) { return clamp(1.15 - this.level(k) * 1.05, .12, 1); }
  weakest(): Skill | null { let b: Skill | null = null, bv = .74; for (const k of ALL) { const q = this.s.skills[k]; if (!q || q.n < 1) continue; const v = this.level(k) - (this.due(k) ? .15 : 0); if (v < bv) { bv = v; b = k; } } return b; }
  next(all: LessonDef[]) { return all.find(l => !this.s.stars[l.id]) ?? null; }
  /** turn what happened into at most one short sentence */
  hear(ev: DriveEvent[], d: Drive, lesson: boolean): Msg | null {
    let b: Msg | null = null; const add = (key: string, text: Text, pri: number, tone: Msg['tone'] = 'bad') => { const n = this.times.get(key) ?? 0, l = this.last.get(key) ?? -999; if (d.t - l < 7 + Math.min(5, n) * 9 && pri < 8) return; if (!b || pri > b.pri) b = { key, text, tone, pri }; };
    for (const e of ev) switch (e.t) {
      case 'stall': this.note('clutch', 0, .1); add('stall' + e.why, SAY.stall[e.why], 9); break; case 'grind': this.note('gears', 0, .06); add('grind' + e.why, SAY.grind[e.why], 8); break; case 'startfail': add('sf', SAY.startfail, 8); break; case 'rollback': if (e.m > .35) { this.note('hill', 0, .1); add('rb', SAY.rollback, 7); } break; case 'moveoff': this.note('clutch', e.jerk < 2.6 ? 1 : .3, .05); break;
      case 'bump': this.note(e.side === 'left' ? 'left' : e.side === 'right' ? 'right' : 'gap', 0, .1); add('bump', SAY.bump(TAG[e.tag] ?? TAG.wall, SIDE[e.side]), 7); break; case 'crash': if (e.mine) { this.note('gap', 0, .1); add('mine', SAY.mine(WHO[e.a.t.id] ?? WHO.hatch), 7); } else if (e.still) add('them', SAY.still(WHO[e.a.t.id] ?? WHO.bike), 5, 'info'); else add('them', SAY.them(WHO[e.a.t.id] ?? WHO.bike, SIDE[e.side]), 5, 'info'); break;
      case 'close': if (!lesson || e.gap < .18) add('close' + e.side, e.side > 0 ? SAY.closeL : SAY.closeR, 2, 'info'); break; case 'pothole': if (e.v > 6.5) add('hole', SAY.pothole, 3, 'info'); break; case 'breaker': add('brk', SAY.breaker, 4, 'info'); break; case 'kerb': if (e.v > 1.5) { this.note('left', .3, .04); add('kerb', SAY.kerb, 3, 'info'); } break; case 'drain': this.note('left', 0, .1); add('drain', SAY.drain, 7); break;
      case 'riding': add('ride', SAY.riding, 3, 'info'); break; case 'lugging': add('lug', SAY.lugging, 4, 'info'); break; case 'tailgate': this.note('gap', .3, .05); add('tail', SAY.tailgate, 4, 'info'); break; case 'noindicator': this.note('signals', .2, .05); add('noind', SAY.noindicator, 3, 'info'); break; case 'fine': this.note('signals', 0, .12); break; case 'stop': this.note('braking', e.decel < 4.5 ? 1 : .3, .04); break;
    }
    const m = b as Msg | null; if (!m || (d.t < this.quiet && m.pri < 7)) return null; this.last.set(m.key, d.t); this.times.set(m.key, (this.times.get(m.key) ?? 0) + 1); this.quiet = d.t + 4.5; return m;
  }
  newDrive() { this.last.clear(); this.quiet = 0; }
}
