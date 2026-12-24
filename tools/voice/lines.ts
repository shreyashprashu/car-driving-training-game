/** Every sentence the game can speak, in one list. New lessons and messages are found here by themselves. */
import fs from 'node:fs'; import path from 'node:path';
import type { Text } from '../../src/core/types'; import type { CityMap } from '../../src/core/types'; import { LESSONS } from '../../src/data/lessons'; import { makeLesson } from '../../src/game/lesson'; import { CityWorld, GroundWorld, HighwayWorld } from '../../src/core/world'; import { carById, cityById, HIGHWAY_MIX, trafficById } from '../../src/data/registry'; import { SAY, SIDE, TAG, WHO } from '../../src/data/i18n/coach'; import { FINE_TEXT, UI } from '../../src/data/i18n';
export type Pack = 'ground' | 'road';
export function voiceLines(root: string): { t: Text; pack: Pack; from: string }[] {
  const out = new Map<string, { t: Text; pack: Pack; from: string }>(), add = (t: Text | null | undefined, pack: Pack, from: string) => { if (t && t.en && !out.has(t.en + '|' + t.hi)) out.set(t.en + '|' + t.hi, { t: { en: t.en, hi: t.hi }, pack, from }); };
  // messages first: they can come up anywhere
  for (const g of [SAY.stall, SAY.grind]) for (const t of Object.values(g)) add(t, 'ground', 'message');
  for (const k of ['startfail', 'rollback', 'drain', 'handon'] as const) add(SAY[k], 'ground', 'message');
  for (const t of Object.values(TAG)) for (const s of Object.values(SIDE)) add(SAY.bump(t, s), t === TAG.cone || t === TAG.parked || t === TAG.pole || t === TAG.wall || t === TAG.house ? 'ground' : 'road', 'bump');
  for (const w of Object.values(WHO)) add(SAY.mine(w), 'road', 'crash');
  for (const k of ['offmap', 'roadend', 'roadend2'] as const) add(SAY[k], 'road', 'message'); for (const f of Object.values(FINE_TEXT)) add(f.warn, 'road', 'warning'); add(UI.personT, 'road', 'message');
  // lessons: what to do, why, and what went wrong
  const map = JSON.parse(fs.readFileSync(path.join(root, 'src/data/cities/ranchi.map.json'), 'utf8')) as CityMap;
  for (const def of LESSONS) for (const seed of [1, 2, 3]) { const hw = def.world === 'highway', pack: Pack = def.world === 'ground' ? 'ground' : 'road', w = def.world === 'ground' ? new GroundWorld() : hw ? new HighwayWorld(seed) : new CityWorld(map, seed); const { run } = makeLesson(def, w, { car: carById(), specs: trafficById, mix: hw ? HIGHWAY_MIX : cityById().mix, seed }); for (const s of run.kit.steps) { add(s.say, pack, def.id); if (!def.quiet) add(s.tip, pack, def.id + ' tip'); } }
  for (const f of ['src/data/lessons/ground.ts', 'src/data/lessons/parking.ts', 'src/data/lessons/roads.ts', 'src/game/lesson.ts']) { const src = fs.readFileSync(path.join(root, f), 'utf8'); for (const m of src.matchAll(/(?:limit: [^=]*=>|FAR = |fail\w*\()(.{0,420})/g)) for (const q of m[1].split(/, (?:ok|bot|guide|hold|path|tick|enter|soft|back|meter|say): /)[0].matchAll(/T\('([^']*)', '([^']*)'\)/g)) add({ en: q[1], hi: q[2] }, f.includes('roads') ? 'road' : 'ground', 'restart'); }
  const src = fs.readFileSync(path.join(root, 'src/game/lesson.ts'), 'utf8'); for (const m of src.matchAll(/c\.say\(\{ en: '([^']*)', hi: '([^']*)' \}, 'bad'/g)) add({ en: m[1], hi: m[2] }, 'ground', 'restart');
  return [...out.values()];
}
/** the way a sentence is read aloud, where the written form would trip a voice */
const SAID: Record<string, string> = { 'हैंडब्रेक छोड़ें': 'अब हैंडब्रेक छोड़ दें।', 'फिर हैंडब्रेक, ब्रेक छोड़ें': 'फिर से हैंडब्रेक लगाएँ, और ब्रेक छोड़ दें।', 'क्लच दबाएँ, रिवर्स गियर': 'क्लच दबाएँ, और रिवर्स गियर लगाएँ।', 'अब दाईं ओर से': 'अब दाईं ओर से निकलें।' };
export function spoken(s: string, l: 'en' | 'hi') {
  if (SAID[s]) return SAID[s];
  if (l === 'en') return s.replace(/\b1st\b/g, 'first').replace(/\b2nd\b/g, 'second').replace(/\b3rd\b/g, 'third').replace(/\b4th\b/g, 'fourth').replace(/\b5th\b/g, 'fifth').replace(/\bcm\b/g, 'centimetres').replace(/\bkm\/h\b/g, 'kilometres an hour');
  const N: Record<string, string> = { 2: 'दो', 3: 'तीन', 10: 'दस', 15: 'पंद्रह', 20: 'बीस', 30: 'तीस', 40: 'चालीस', 50: 'पचास', 60: 'साठ', 65: 'पैंसठ', 75: 'पचहत्तर', 80: 'अस्सी' };
  return s.replace(/सेमी/g, 'सेंटीमीटर').replace(/\d+/g, n => N[n] ?? n);
}
