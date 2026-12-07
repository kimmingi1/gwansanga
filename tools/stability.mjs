// 같은 사람을 두 번 찍었을 때 풀이가 얼마나 같게 나오는지 흉내 내어 센다(KNOWN_ISSUES 1).
//   node tools/stability.mjs [사람 수=2000] [씨앗=1]
//
// 모형(ARTIFICIAL): 비율 값마다 사람의 참값 z ~ N(0, r), 한 번 찍을 때의 흔들림 ~ N(0, 1 - r).
// r은 talk/lead.js의 REPEAT(두 번째 촬영에도 남는 사람 사이 차이의 몫, 없으면 0.8). 값끼리의 상관은 무시한다.
// 그래서 절대 숫자보다 고치기 전과 뒤를 견주는 데 쓴다. 실제 재촬영 기록이 들어오면 그것으로 다시 잰다.

import { CALIBRATION } from "../src/engine/calibration.js";
import { REPEAT } from "../src/engine/talk/lead.js";
import { readingFor, answer } from "../src/engine/talk/spoken.js";
import { readParts } from "../src/engine/parts.js";

const content = (await import("../src/engine/parts.json", { with: { type: "json" } })).default;

export function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const gauss = (rand) => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
const KEYS = Object.keys(CALIBRATION).filter((k) => CALIBRATION[k].from === "people");
const r = (k) => REPEAT[k] ?? 0.8;

/** 한 사람의 참값(z)과, 그 사람을 한 번 찍은 비율 값. */
export const personOf = (rand) => Object.fromEntries(KEYS.map((k) => [k, gauss(rand) * Math.sqrt(r(k))]));
export const captureOf = (person, rand) => Object.fromEntries(KEYS.map((k) => {
  const c = CALIBRATION[k];
  return [k, c.center + (person[k] + gauss(rand) * Math.sqrt(1 - r(k))) * c.scale];
}));

/** 한 번 찍은 값에서 비교할 것: 첫 문장, 그 근거 부위, "성격" 답의 근거 부위들, 먼저 보여 주는 카드 3장(topCards). */
export function summaryOf(values, seed = 7) {
  const reading = readingFor(values, null, content, rng(seed));
  const { lines } = answer(reading, "self", "\u0001", rng(seed));
  const evidence = lines.join(" ").match(/⟦[^⟧]+⟧/g) ?? [];
  return {
    headline: reading.headline,
    lead: reading.said.map((s) => s.name.replace(/^(?:살짝|꽤) /, "")).join("+"),
    selfParts: evidence.join(""),
    topCards: readParts(values, content).top.map((c) => c.id).join(","),
  };
}

export function measure(people = 2000, seed = 1) {
  const rand = rng(seed);
  const same = { headline: 0, lead: 0, selfParts: 0, topCards: 0 };
  for (let i = 0; i < people; i += 1) {
    const person = personOf(rand);
    const a = summaryOf(captureOf(person, rand));
    const b = summaryOf(captureOf(person, rand));
    for (const k of Object.keys(same)) if (a[k] === b[k]) same[k] += 1;
  }
  return Object.fromEntries(Object.entries(same).map(([k, v]) => [k, Math.round((1000 * v) / people) / 10]));
}

/**
 * 첫 문장이 짚은 부위가 다음 촬영에서 어떻게 판정되는가: 같은 쪽(sameSide), 보통(toMiddle), 반대쪽(opposite), %.
 * "다른 부위를 먼저 말함"과 "틀리게 말함"을 가른다.
 */
export function contradiction(people = 2000, seed = 1) {
  const rand = rng(seed);
  let named = 0; let middle = 0; let opposite = 0;
  for (let i = 0; i < people; i += 1) {
    const person = personOf(rand);
    const a = captureOf(person, rand); const b = captureOf(person, rand);
    const cardsA = readParts(a, content).all; const cardsB = readParts(b, content).all;
    for (const s of readingFor(a, null, content, rng(seed)).said) {
      const ca = cardsA.find((c) => c.name === s.name); const cb = cardsB.find((c) => c.id === ca?.id);
      if (!ca || !cb) continue;
      named += 1;
      if (cb.dir === "middle") middle += 1; else if (cb.dir !== ca.dir) opposite += 1;
    }
  }
  const pct = (v) => Math.round((1000 * v) / named) / 10;
  return { sameSide: pct(named - middle - opposite), toMiddle: pct(middle), opposite: pct(opposite) };
}

/** 첫 문장에 어떤 부위가 얼마나 자주 나오는가(KNOWN_ISSUES 2): 서로 다른 부위 수, 가장 흔한 셋의 몫(%). */
export function variety(people = 2000, seed = 1) {
  const rand = rng(seed); const count = new Map();
  for (let i = 0; i < people; i += 1) {
    for (const s of readingFor(captureOf(personOf(rand), rand), null, content, rng(seed)).said) {
      const k = s.name.replace(/^(?:살짝|꽤) /, ""); count.set(k, (count.get(k) ?? 0) + 1);
    }
  }
  const total = [...count.values()].reduce((x, y) => x + y, 0);
  const sorted = [...count].sort((x, y) => y[1] - x[1]);
  return { distinct: count.size, top3: Math.round((100 * sorted.slice(0, 3).reduce((x, [, c]) => x + c, 0)) / total), most: sorted.slice(0, 3).map(([k, c]) => `${k} ${Math.round((100 * c) / total)}%`).join(", ") };
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, "/")}` || process.argv[1]?.endsWith("stability.mjs")) {
  const [people = 2000, seed = 1] = process.argv.slice(2).map(Number);
  console.log(`사람 ${people}명, 두 번씩 찍었을 때 같은 비율(%)`);
  console.log("같은 것:", measure(people, seed));
  console.log("첫 문장 부위의 다음 판정(%):", contradiction(people, seed));
  console.log("첫 문장 부위의 다양성:", variety(people, seed));
}
