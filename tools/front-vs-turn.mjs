// 정면 고정 대 고개 돌리기(이슈 #35): 카메라 시험 페이지 "연속 촬영"의 "결과 복사"를 방식별로 견준다.
//   node tools/front-vs-turn.mjs <결과.json> [<결과.json> ...]
// 파일마다 한 사람의 한 방식(mode: "turn" | "front")이다. 같은 사람을 두 방식으로 찍은 파일을 함께 넣는다.
// 견주는 것: 다시 찍었을 때 첫 문장과 근거가 같은 몫(%), 부위 값(z)의 흔들림(단계 단위, 작을수록 좋다),
// 같은 부위가 high와 low로 갈린 것(틀리게 말함), 평균 촬영 시간(초). 사진이나 영상은 받지 않는다.

import { readFileSync } from "node:fs";

const round = (v, n = 2) => (Number.isFinite(v) ? Math.round(v * 10 ** n) / 10 ** n : null);
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);

/** 결과 복사 하나 → 견줄 숫자. mode가 없으면(이슈 #35 전의 기록) 고개 돌리기로 본다. */
export function rowOf(report, file = "") {
  const s = report.summary ?? {};
  return {
    file,
    mode: report.mode ?? "turn",
    runs: s.runs ?? 0,
    headlineSame: s.headline?.sameRate ?? null,
    evidenceSame: s.evidence?.sameRate ?? null,
    spread: s.spread?.mean ?? null,
    spreadByPart: s.spread?.byPart ?? {},
    opposite: s.opposite ?? [],
    seconds: s.meanSeconds ?? null,
  };
}

/** 방식마다 모아 평균을 낸다. 부위별 흔들림은 두 방식 모두에 있는 부위만 나란히 둔다. */
export function compare(rows) {
  const modes = {};
  for (const mode of ["turn", "front"]) {
    const mine = rows.filter((r) => r.mode === mode);
    if (!mine.length) continue;
    const avg = (pick) => round(mean(mine.map(pick).filter(Number.isFinite)), 1);
    modes[mode] = {
      files: mine.length,
      runs: mine.reduce((a, r) => a + r.runs, 0),
      headlineSame: avg((r) => r.headlineSame),
      evidenceSame: avg((r) => r.evidenceSame),
      spread: round(mean(mine.map((r) => r.spread).filter(Number.isFinite))),
      opposite: mine.flatMap((r) => r.opposite),
      seconds: avg((r) => r.seconds),
    };
  }
  const partsOf = (mode) => {
    const out = {};
    for (const r of rows.filter((x) => x.mode === mode)) for (const [id, v] of Object.entries(r.spreadByPart)) (out[id] ??= []).push(v);
    return Object.fromEntries(Object.entries(out).map(([id, vs]) => [id, round(mean(vs))]));
  };
  const turn = partsOf("turn");
  const front = partsOf("front");
  const parts = Object.keys(turn).filter((id) => id in front).sort()
    .map((id) => ({ id, turn: turn[id], front: front[id], diff: round(front[id] - turn[id]) }))
    .sort((a, b) => b.diff - a.diff);
  return { modes, parts };
}

if (process.argv[1]?.endsWith("front-vs-turn.mjs")) {
  const files = process.argv.slice(2);
  if (!files.length) {
    console.error("쓰는 법: node tools/front-vs-turn.mjs <결과.json> ...");
    process.exit(1);
  }
  const rows = files.map((f) => rowOf(JSON.parse(readFileSync(f, "utf8")), f));
  console.log(JSON.stringify(compare(rows), null, 2));
}
