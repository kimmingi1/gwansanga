// 고개 보정이 값을 더 맞게 만드는지 보는 기록(KNOWN_ISSUES 3). 카메라 시험 페이지의 연속 촬영이 쓰고,
// 사람이 "결과 복사"로 보낸 것을 node에서 다시 읽는다.
//   node tools/pose-summary.mjs <결과 복사한 JSON 파일>
//
// 한 촬영 안에서 정면, 왼쪽, 오른쪽 구역의 평균을 세 단계로 모은다.
//   before   고개 보정 없이 잰 비율
//   frontal  얼굴 점을 정면으로 돌린 뒤(pose.js frontalizePoints)
//   values   남은 치우침까지 고친 값(residual.js), 풀이에 쓰이는 값
// 같은 얼굴이니 보정이 맞다면 옆 구역의 평균이 정면 구역의 평균에 가까워진다. 차이를 기준값의 한 단계(scale)로
// 나눠 값마다, 단계마다 견준다. 사진, 영상, 얼굴 점은 담지 않는다. 숫자(구역 평균)만 담는다.

import { CALIBRATION } from "../src/engine/calibration.js";

export const STAGES = ["before", "frontal", "values"];
const KEYS = Object.keys(CALIBRATION).filter((k) => CALIBRATION[k].from === "people");
const round = (v, d = 4) => (Number.isFinite(v) ? Number(v.toPrecision(d)) : null);
const step = (v) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : null); // 기준값 단계, 소수 둘째 자리

/** 한 촬영 동안 구역마다 세 단계의 합을 모은다. add는 engine의 inspect로 넘긴다. */
export function poseCollector() {
  const zones = {};
  return {
    add({ zone, pose, before, frontal, values }) {
      if (!zone) return;
      const z = (zones[zone] ??= { n: 0, yaw: 0, pitch: 0, roll: 0, sums: Object.fromEntries(STAGES.map((s) => [s, {}])) });
      z.n += 1; z.yaw += pose.yaw; z.pitch += pose.pitch; z.roll += pose.roll;
      const stage = { before, frontal, values };
      for (const k of KEYS) {
        // 세 단계가 모두 있는 장면만 센다: 단계마다 다른 장면이 섞이면 장면 차이가 보정 효과처럼 보인다
        if (!STAGES.every((s) => Number.isFinite(stage[s]?.[k]))) continue;
        for (const s of STAGES) {
          const acc = (z.sums[s][k] ??= [0, 0]);
          acc[0] += stage[s][k]; acc[1] += 1;
        }
      }
    },
    /** 구역마다 { n, yaw, pitch, roll, before: {값: 평균}, frontal, values } (숫자만). */
    result() {
      return Object.fromEntries(Object.entries(zones).map(([name, z]) => [name, {
        n: z.n, yaw: round(z.yaw / z.n, 3), pitch: round(z.pitch / z.n, 3), roll: round(z.roll / z.n, 3),
        ...Object.fromEntries(STAGES.map((s) => [s, Object.fromEntries(Object.entries(z.sums[s]).map(([k, [sum, n]]) => [k, round(sum / n)]))])),
      }]));
    },
  };
}

/**
 * 여러 촬영의 구역 평균(poseCollector().result())을 모아, 값마다 "옆 구역 평균 - 정면 구역 평균"을 기준값의
 * 한 단계로 나눈 크기를 단계마다 평균 낸다. 작을수록 고개를 돌려도 같은 값이 나온다는 뜻.
 * @returns { runs, sides, stages: {before, frontal, values}(모든 값의 평균), worse: [보정 뒤 더 벌어진 값], keys: {값: {before, frontal, values}} }
 */
export function poseSummary(zoneRuns) {
  const gaps = Object.fromEntries(KEYS.map((k) => [k, Object.fromEntries(STAGES.map((s) => [s, []]))]));
  let sides = 0;
  for (const zones of zoneRuns) {
    const front = zones?.front;
    if (!front) continue;
    for (const side of ["left", "right"]) {
      const z = zones[side];
      if (!z) continue;
      sides += 1;
      for (const k of KEYS) {
        // 정면과 옆 모두 세 단계가 다 있는 값만 견준다(단계마다 같은 쌍)
        if (!STAGES.every((s) => Number.isFinite(z[s]?.[k]) && Number.isFinite(front[s]?.[k]))) continue;
        for (const s of STAGES) gaps[k][s].push(Math.abs(z[s][k] - front[s][k]) / CALIBRATION[k].scale);
      }
    }
  }
  const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
  const keys = Object.fromEntries(KEYS.filter((k) => gaps[k].values.length).map((k) => [k, Object.fromEntries(STAGES.map((s) => [s, step(mean(gaps[k][s]))]))]));
  const stages = Object.fromEntries(STAGES.map((s) => [s, step(mean(Object.values(keys).map((g) => g[s]).filter(Number.isFinite)))]));
  const worse = Object.entries(keys).filter(([, g]) => g.values > g.before + 0.05).map(([k]) => k); // ARTIFICIAL: 0.05단계 넘게 벌어지면
  return { runs: zoneRuns.length, sides, stages, worse, keys };
}

if (globalThis.process?.argv?.[1]?.endsWith("pose-summary.mjs")) { // 브라우저(시험 페이지)에서는 건너뛴다
  const fs = await import("node:fs");
  const file = process.argv[2];
  if (!file) { console.error("사용법: node tools/pose-summary.mjs <결과 복사한 JSON 파일>"); process.exit(1); }
  const report = JSON.parse(fs.readFileSync(file, "utf8").replace(/^﻿/, ""));
  const zoneRuns = (report.runs ?? []).map((r) => r.poseZones).filter(Boolean);
  if (!zoneRuns.length) { console.error("이 기록에는 구역 평균(poseZones)이 없다. 2026-12-08 뒤의 시험 페이지로 다시 찍어야 한다."); process.exit(1); }
  const s = poseSummary(zoneRuns);
  if (!Object.keys(s.keys).length) { console.error(`견줄 값이 없다: 정면과 옆 구역이 함께 있는 촬영이 ${s.sides ? "있지만 세 단계가 다 있는 값이 없다" : "없다"}. 고개를 양옆으로 돌려 다시 찍어야 한다.`); process.exit(1); }
  console.log(`촬영 ${s.runs}번, 옆 구역 ${s.sides}개. 옆 구역과 정면 구역의 차이(기준값 단계, 작을수록 좋음)`);
  console.log("모든 값 평균:", s.stages);
  console.log("보정 뒤 더 벌어진 값:", s.worse.join(", ") || "없음");
  for (const [k, g] of Object.entries(s.keys).sort((a, b) => b[1].before - a[1].before)) console.log(k.padEnd(14), g.before, "→", g.frontal, "→", g.values);
  const angles = zoneRuns.flatMap((z) => Object.entries(z).map(([name, v]) => `${name} yaw ${v.yaw} pitch ${v.pitch} roll ${v.roll} (${v.n}장)`));
  console.log("구역별 평균 각도:\n " + angles.join("\n "));
}
