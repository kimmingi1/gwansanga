// 전시 측정 기록(CSV)에서 같은 사람을 두 번 찍은 쌍을 찾아, 지금 엔진의 풀이가 얼마나 같게 나오는지 잰다
// (KNOWN_ISSUES 1). tools/stability.mjs의 흉내 계산을 실제 기록으로 확인하는 짝이다.
//   node tools/real-repeats.mjs <측정 기록 CSV>
//
// CSV는 저장소에 넣지 않는다(DECISIONS 7이 정해지기 전). 옛 서버에서 내보낸 것을 저장소 밖에 두고 경로만 준다.
// 기록에는 이름이 없어서 같은 사람은 추정이다(ARTIFICIAL). 두 가지로 묶어 서로 견준다.
//   A 연달아 찍음  3분 안에 같은 기기, 성별, 나이대로 저장된 두 기록 가운데 값이 가까운 것(거리 < 0.65).
//                  값이 먼 쌍은 친구끼리 번갈아 찍은 것으로 보고 뺀다(같은 사람 0.13~0.53, 다른 사람 0.78~).
//   B 닮은 기록    값의 거리로 평균 연결 묶음(기준 0.35). 값으로 묶었으니 실제보다 안정적으로 나온다.
//   C 다른 사람    6시간 넘게 떨어지고 다른 묶음인 쌍. 바닥값.
// 거리: 사람 사이 값("people" 기준값)의 z 차이 절댓값 평균.

import fs from "node:fs";
import { CALIBRATION } from "../src/engine/calibration.js";
import { REPEAT } from "../src/engine/talk/lead.js";
import { readingFor } from "../src/engine/talk/spoken.js";
import { readParts } from "../src/engine/parts.js";
import { summaryOf, rng } from "./stability.mjs";

const content = (await import("../src/engine/parts.json", { with: { type: "json" } })).default;
const ADJACENT_MIN = 3; // ARTIFICIAL
const ADJACENT_NEAR = 0.65; // ARTIFICIAL
const GROUP_AT = 0.35; // ARTIFICIAL: 2026-11-30 기준값 계산은 0.45였다. 0.45부터는 다른 성별이 한 묶음에 섞였다

export function load(file) {
  const lines = fs.readFileSync(file, "utf8").replace(/^﻿/, "").trim().split(/\r?\n/);
  const head = lines[0].split(",");
  return lines.slice(1).map((line) => {
    const cells = line.split(","); const r = {};
    head.forEach((h, i) => { if (!(h in r)) r[h] = cells[i]; }); // 같은 이름 열(frames, confidence)은 앞의 것
    r.t = new Date(`${r.time_kst.replace(" ", "T")}:00+09:00`).getTime();
    r.numbers = Object.fromEntries(Object.entries(r).filter(([k, v]) => v !== "" && Number.isFinite(Number(v)) && !["id", "t", "frames", "confidence"].includes(k)).map(([k, v]) => [k, Number(v)]));
    return r;
  }).filter((r) => r.exhibition_period !== "no").sort((a, b) => a.t - b.t);
}

const KEYS = Object.keys(CALIBRATION).filter((k) => CALIBRATION[k].from === "people");
const z = (k, v) => (v - CALIBRATION[k].center) / CALIBRATION[k].scale;
export function distance(a, b) {
  let sum = 0; let n = 0;
  for (const k of KEYS) if (k in a.numbers && k in b.numbers) { sum += Math.abs(z(k, a.numbers[k]) - z(k, b.numbers[k])); n += 1; }
  return n ? sum / n : Infinity;
}
const sameVisitor = (a, b) => a.device === b.device && a.gender === b.gender && a.age_group === b.age_group;

/** 평균 연결 묶음(Lance-Williams). 기록 번호 묶음들. */
export function groupsOf(rows, at = GROUP_AT) {
  const n = rows.length;
  const d = rows.map((a, i) => rows.map((b, j) => (i === j ? 0 : distance(a, b))));
  const members = rows.map((_, i) => [i]); const alive = rows.map(() => true);
  for (;;) {
    let best = null;
    for (let i = 0; i < n; i += 1) if (alive[i]) for (let j = i + 1; j < n; j += 1) if (alive[j] && (!best || d[i][j] < best.x)) best = { i, j, x: d[i][j] };
    if (!best || best.x > at) break;
    const { i, j } = best; const a = members[i].length; const b = members[j].length;
    for (let k = 0; k < n; k += 1) if (alive[k] && k !== i && k !== j) d[i][k] = d[k][i] = (a * d[i][k] + b * d[j][k]) / (a + b);
    members[i] = members[i].concat(members[j]); alive[j] = false;
  }
  return members.filter((_, i) => alive[i]);
}

export function pairsOf(rows) {
  const adjacent = [];
  for (let i = 1; i < rows.length; i += 1) {
    const a = rows[i - 1]; const b = rows[i];
    if ((b.t - a.t) / 60000 <= ADJACENT_MIN && sameVisitor(a, b) && distance(a, b) < ADJACENT_NEAR) adjacent.push([a, b]);
  }
  const groups = groupsOf(rows);
  const groupOf = new Map(); groups.forEach((m, g) => m.forEach((i) => groupOf.set(rows[i], g)));
  const grouped = [];
  for (const m of groups) for (let i = 0; i < m.length; i += 1) for (let j = i + 1; j < m.length; j += 1) grouped.push([rows[m[i]], rows[m[j]]]);
  const apart = [];
  for (let i = 0; i < rows.length; i += 2) for (let j = i + 1; j < rows.length; j += 7) {
    if (Math.abs(rows[i].t - rows[j].t) > 6 * 3600e3 && groupOf.get(rows[i]) !== groupOf.get(rows[j])) apart.push([rows[i], rows[j]]);
  }
  return { adjacent, grouped, apart };
}

/** 쌍마다 첫 문장이 같은가, 첫 문장이 짚은 부위가 다른 기록에서 같은 쪽 / 보통 / 반대쪽인가(%). */
export function compare(pairs) {
  let headline = 0; let named = 0; let middle = 0; let opposite = 0;
  for (const [a, b] of pairs) {
    if (summaryOf(a.numbers).headline === summaryOf(b.numbers).headline) headline += 1;
    const cardsA = readParts(a.numbers, content).all; const cardsB = readParts(b.numbers, content).all;
    for (const s of readingFor(a.numbers, null, content, rng(7)).said) {
      const x = cardsA.find((c) => c.name === s.name); const y = cardsB.find((c) => c.id === x?.id);
      if (!x || !y) continue;
      named += 1;
      if (y.dir === "middle") middle += 1; else if (y.dir !== x.dir) opposite += 1;
    }
  }
  const pct = (v, n) => (n ? Math.round((1000 * v) / n) / 10 : null);
  return { pairs: pairs.length, headline: pct(headline, pairs.length), sameSide: pct(named - middle - opposite, named), toMiddle: pct(middle, named), opposite: pct(opposite, named) };
}

/** A 쌍으로 어림한 REPEAT(1 - 같은 사람 안의 분산 / 기록 전체의 분산). 쌍이 적으면 크게 흔들린다. */
export function repeatOf(rows, pairs) {
  return Object.fromEntries(KEYS.map((k) => {
    const diffs = pairs.map(([a, b]) => z(k, a.numbers[k]) - z(k, b.numbers[k])).filter(Number.isFinite);
    const all = rows.map((r) => r.numbers[k]).filter(Number.isFinite).map((v) => z(k, v));
    if (diffs.length < 5 || all.length < 10) return [k, null];
    const mean = all.reduce((x, y) => x + y, 0) / all.length;
    const total = all.reduce((x, v) => x + (v - mean) ** 2, 0) / (all.length - 1);
    const within = diffs.reduce((x, v) => x + v * v, 0) / diffs.length / 2;
    return [k, Math.round(100 * (1 - within / total)) / 100];
  }));
}

if (process.argv[1]?.endsWith("real-repeats.mjs")) {
  const file = process.argv[2];
  if (!file) { console.error("사용법: node tools/real-repeats.mjs <측정 기록 CSV>"); process.exit(1); }
  const rows = load(file);
  const { adjacent, grouped, apart } = pairsOf(rows);
  console.log(`기록 ${rows.length}건`);
  console.log("A 연달아 찍은 같은 사람:", compare(adjacent));
  console.log("B 닮은 기록끼리:      ", compare(grouped));
  console.log("C 다른 사람(바닥값):   ", compare(apart));
  const est = repeatOf(rows, adjacent);
  console.log("REPEAT 지금 -> A로 어림:", KEYS.filter((k) => est[k] !== null).map((k) => `${k} ${REPEAT[k] ?? "(0.8)"}->${est[k]}`).join(", "));
}
