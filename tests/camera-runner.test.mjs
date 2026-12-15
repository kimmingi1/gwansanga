// 카메라 실행기(src/engine/camera-runner.js) 시험. 카메라와 MediaPipe 대신 가짜 장면(reader)을 넣어 node에서 돈다.
// 진짜 카메라와 모델은 브라우저 시험 페이지(tests/camera-runner.test.html)에서 본다.
//   node --test tests/camera-runner.test.mjs

import test from "node:test";
import assert from "node:assert/strict";
import { createEngine, loadPartsContent } from "../src/engine/api.js";
import { runCamera, STRICT, FRONT_ONLY, videoFrames } from "../src/engine/camera-runner.js";
import { canonicalPoints } from "../src/engine/pose.js";
import { LANDMARK } from "../src/engine/features.js";
import { validateMeasurement, FRAME_REASONS } from "../src/contract/schema.js";
import { runOf, summarize, attemptSummary, checkWho, checkStudy, zonesFilled } from "../tools/repeat-summary.mjs";
import { rowOf, compare, readRows } from "../tools/front-vs-turn.mjs";
import { poseCollector, poseSummary } from "../tools/pose-summary.mjs";

const W = 1280, H = 720, PX = 18;
const rad = (d) => (d * Math.PI) / 180;
const yawR = (p, a) => ({ x: p.x * Math.cos(a) - p.z * Math.sin(a), y: p.y, z: p.x * Math.sin(a) + p.z * Math.cos(a) });
/** 표준 얼굴을 고개 돌린 채로 화면 가운데 둔 MediaPipe식 랜드마크(contract.test.mjs와 같은 방법). */
function landmarksAt(yaw) {
  const pts = canonicalPoints(PX);
  const list = Array.from({ length: 468 }, () => ({ x: 0.5, y: 0.5, z: 0 }));
  for (const [name, index] of Object.entries(LANDMARK)) {
    const q = yawR(pts[name], rad(yaw));
    list[index] = { x: (q.x + W / 2) / W, y: (q.y + H / 2) / H, z: q.z / W };
  }
  return list;
}

const content = await loadPartsContent();

/** 가짜 카메라: 열린 트랙이 멈췄는지 본다. */
function fakeCamera() {
  const tracks = [{ stopped: false, stop() { this.stopped = true; } }];
  return { tracks, open: async () => ({ getTracks: () => tracks }) };
}
const fakeVideo = () => ({ srcObject: null, played: 0, async play() { this.played += 1; } });
/** 장면 목록을 차례로 내주는 reader. 목록이 끝나면 마지막 장면을 되풀이한다. */
function scenes(list) {
  let i = 0;
  return { async read() { const s = list[Math.min(i, list.length - 1)]; i += 1; return s; } };
}
const face = (yaw) => ({ landmarks: landmarksAt(yaw), blend: {}, light: 140, width: W, height: H });
const clock = (step) => { let t = 0; return () => (t += step); };
const quick = { nextFrame: async () => {} };

test("정면과 양옆을 보면 다 모여서 측정 결과를 낸다", async () => {
  const cam = fakeCamera(); const video = fakeVideo(); const reports = [];
  const sweep = [0, 0, 0, 14, 14, -14, -14];
  const list = Array.from({ length: 600 }, (_, i) => face(sweep[i % sweep.length]));
  const run = runCamera({ engine: createEngine({ content }), video, reader: scenes(list), openStream: cam.open, now: clock(33), onFrame: (f) => reports.push(f), ...quick });
  const { outcome, measurement } = await run.finished;
  assert.equal(outcome, "done");
  assert.deepEqual(validateMeasurement(measurement), []);
  assert.equal(measurement.source, "camera");
  assert.equal(measurement.context.captureTier, 0);
  assert.ok(reports.length > 0 && reports.every((r) => r.face && r.face.fill > 0));
  assert.equal(reports.at(-1).report.done, true);
  assert.equal(video.played, 1);
  assert.ok(cam.tracks[0].stopped, "끝나면 카메라를 끈다");
  assert.equal(video.srcObject, null);
});

test("얼굴이 없고 어두우면 dark, 밝으면 none이라고 알린다", async () => {
  const seen = [];
  const list = [
    { landmarks: null, blend: {}, light: 20, width: W, height: H },
    { landmarks: null, blend: {}, light: 200, width: W, height: H },
  ];
  const run = runCamera({ engine: createEngine({ content }), video: fakeVideo(), reader: scenes(list), openStream: fakeCamera().open, now: clock(33), onFrame: (f) => { seen.push(f.report.reason); if (seen.length === 2) run.stop(); }, ...quick });
  const { outcome, measurement } = await run.finished;
  assert.deepEqual(seen, ["dark", "none"]);
  assert.ok(FRAME_REASONS.includes("dark"));
  assert.equal(outcome, "stopped");
  assert.equal(measurement, null);
});

test("영상이 아직 안 나온 장면(null)은 건너뛴다", async () => {
  const seen = [];
  const list = [null, null, face(0)];
  const run = runCamera({ engine: createEngine({ content }), video: fakeVideo(), reader: scenes(list), openStream: fakeCamera().open, now: clock(33), onFrame: (f) => { seen.push(f); run.stop(); }, ...quick });
  await run.finished;
  assert.equal(seen.length, 1);
  assert.ok(seen[0].face);
});

test("쓸 만한 프레임이 드물면 조건을 늦추다가 시간이 되면 모은 것으로 끝낸다", async () => {
  const tiers = [];
  // 여덟 장 중 한 장만 정면이고 나머지는 고개를 너무 돌렸다
  const list = Array.from({ length: 400 }, (_, i) => face(i % 8 === 0 ? 0 : 40));
  const run = runCamera({ engine: createEngine({ content }), video: fakeVideo(), reader: scenes(list), openStream: fakeCamera().open, now: clock(250), onFrame: (f) => tiers.push(f.tier), ...quick });
  const { outcome, measurement } = await run.finished;
  assert.equal(outcome, "time");
  assert.ok(measurement.frames >= 15);
  assert.equal(measurement.context.captureTier, 2);
  assert.ok(tiers.includes(1) || tiers.includes(2));
});

test("cut()하면 모은 데까지로 끝낸다", async () => {
  let n = 0;
  const run = runCamera({ engine: createEngine({ content }), video: fakeVideo(), reader: scenes([face(0)]), openStream: fakeCamera().open, now: clock(33), onFrame: () => { if (++n === 20) run.cut(); }, ...quick });
  const { outcome, measurement } = await run.finished;
  assert.equal(outcome, "cut");
  assert.equal(measurement.frames, 20);
  assert.notEqual(measurement.quality.level, "good"); // 덜 모였다
});

test("쓸 만한 프레임이 15장보다 적을 때 cut()하면 failed이고 측정 결과를 내지 않는다", async () => {
  let n = 0;
  const run = runCamera({ engine: createEngine({ content }), video: fakeVideo(), reader: scenes([face(0)]), openStream: fakeCamera().open, now: clock(33), onFrame: () => { if (++n === 5) run.cut(); }, ...quick });
  assert.deepEqual(await run.finished, { outcome: "failed", measurement: null, reason: null }); // 거절은 없었다: 너무 일찍 끊음
});

test("얼굴을 봤지만 시간 제한까지 쓸 만한 장면이 모자라면 failed와 가장 많이 거절된 이유를 낸다", async () => {
  const cam = fakeCamera();
  const list = Array.from({ length: 400 }, () => face(40)); // 늘 고개를 너무 돌렸다
  const run = runCamera({ engine: createEngine({ content }), video: fakeVideo(), reader: scenes(list), openStream: cam.open, now: clock(250), ...quick });
  const result = await run.finished;
  assert.equal(result.outcome, "failed");
  assert.equal(result.measurement, null);
  assert.equal(result.reason, "yaw");
  assert.ok(FRAME_REASONS.includes(result.reason));
  assert.ok(cam.tracks[0].stopped, "끝나면 카메라를 끈다");
});

test("새로 촬영을 시작하면 앞의 촬영은 멈춘다", async () => {
  const camA = fakeCamera();
  const first = runCamera({ engine: createEngine({ content }), video: fakeVideo(), reader: scenes([{ landmarks: null, blend: {}, light: 200, width: W, height: H }]), openStream: camA.open, now: clock(33), nextFrame: () => new Promise((r) => setTimeout(r, 1)) });
  await new Promise((r) => setTimeout(r, 10));
  const second = runCamera({ engine: createEngine({ content }), video: fakeVideo(), reader: scenes([null]), openStream: fakeCamera().open, now: clock(33), nextFrame: () => new Promise((r) => setTimeout(r, 1)) });
  assert.deepEqual(await first.finished, { outcome: "stopped", measurement: null });
  assert.ok(camA.tracks[0].stopped);
  second.stop();
  assert.equal((await second.finished).outcome, "stopped");
});

test("새 장면이 끝내 안 와도(카메라 멈춤) stop()과 cut()은 바로 끝낸다", async () => {
  const never = () => new Promise(() => {});
  const a = runCamera({ engine: createEngine({ content }), video: fakeVideo(), reader: scenes([face(0)]), openStream: fakeCamera().open, nextFrame: never });
  await new Promise((r) => setTimeout(r, 5));
  a.cut();
  assert.deepEqual(await a.finished, { outcome: "failed", measurement: null, reason: "none" }); // 장면을 하나도 못 읽음
  const b = runCamera({ engine: createEngine({ content }), video: fakeVideo(), reader: scenes([face(0)]), openStream: fakeCamera().open, nextFrame: never });
  await new Promise((r) => setTimeout(r, 5));
  b.stop();
  assert.equal((await b.finished).outcome, "stopped");
});

test("얼굴을 본 뒤 새 장면이 끊겨도(카메라 멈춤) 시간 제한에 끝난다", async () => {
  let calls = 0;
  const once = () => (calls++ === 0 ? Promise.resolve() : new Promise(() => {})); // 첫 장면 뒤로 멈춤
  const run = runCamera({ engine: createEngine({ content }), video: fakeVideo(), reader: scenes([face(0)]), openStream: fakeCamera().open, nextFrame: once, timeLimitMs: 20 });
  assert.deepEqual(await run.finished, { outcome: "failed", measurement: null, reason: null });
});

test("얼굴을 본 뒤 판독이 멈추거나 늦어져도 시간 제한에 끝나고, 늦게 온 판독은 세지 않는다", async () => {
  const tick = () => new Promise((r) => setTimeout(r, 1));
  let reads = 0;
  const stuck = { async read() { return reads++ === 0 ? face(0) : new Promise(() => {}); } }; // 둘째 판독부터 멈춤
  const a = runCamera({ engine: createEngine({ content }), video: fakeVideo(), reader: stuck, openStream: fakeCamera().open, nextFrame: tick, timeLimitMs: 20 });
  assert.deepEqual(await a.finished, { outcome: "failed", measurement: null, reason: null });
  let counted = 0; let late = 0;
  const slow = { read() { late += 1; return late === 1 ? Promise.resolve(face(0)) : new Promise((r) => setTimeout(() => r(face(0)), 40)); } }; // 제한(20ms)보다 늦게 옴
  const b = runCamera({ engine: createEngine({ content }), video: fakeVideo(), reader: slow, openStream: fakeCamera().open, nextFrame: tick, timeLimitMs: 20, onFrame: () => { counted += 1; } });
  assert.deepEqual(await b.finished, { outcome: "failed", measurement: null, reason: null });
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(counted, 1); // 제한 뒤에 도착한 판독은 onFrame에도 측정에도 안 들어간다
});

test("판독이 동기로 오래 걸려 타이머가 못 돌아도, 마감 뒤에 끝난 판독은 세지 않는다", async () => {
  let reads = 0; let counted = 0;
  const busy = { async read() { // 실제 detectForVideo처럼 동기로 붙잡는다
    reads += 1;
    if (reads > 1) { const until = performance.now() + 40; while (performance.now() < until); }
    return face(0);
  } };
  const run = runCamera({ engine: createEngine({ content }), video: fakeVideo(), reader: busy, openStream: fakeCamera().open, nextFrame: () => Promise.resolve(), timeLimitMs: 20, onFrame: () => { counted += 1; } });
  assert.deepEqual(await run.finished, { outcome: "failed", measurement: null, reason: null });
  assert.equal(counted, 1);
});

test("videoFrames: 새 장면이 안 와도 촬영이 끝나면(cancelled) 화면 갱신마다 헛돌지 않는다", async () => {
  let ticks = 0;
  const raf = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = (f) => { ticks += 1; return setTimeout(f, 1); };
  try {
    let done = false;
    const video = { currentTime: 5, readyState: 4 }; // requestVideoFrameCallback이 없고 장면이 멈춤
    const next = videoFrames(video, () => done);
    await next(); // 첫 장면
    const waiting = next();
    await new Promise((r) => setTimeout(r, 20));
    done = true;
    await waiting;
    const after = ticks;
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(ticks, after);
  } finally { globalThis.requestAnimationFrame = raf; }
});

test("카메라를 여는 중(권한 대기, 재생 대기)에도 cut(), stop()이 바로 끝내고, 늦게 열린 카메라는 끈다", async () => {
  let give; const tracks = [{ stopped: false, stop() { this.stopped = true; } }];
  const slowOpen = () => new Promise((r) => { give = () => r({ getTracks: () => tracks }); });
  const a = runCamera({ engine: createEngine({ content }), video: fakeVideo(), reader: scenes([face(0)]), openStream: slowOpen });
  await new Promise((r) => setTimeout(r, 5));
  a.cut();
  assert.deepEqual(await a.finished, { outcome: "failed", measurement: null, reason: "none" });
  give(); await new Promise((r) => setTimeout(r, 1));
  assert.ok(tracks[0].stopped);
  const video = { ...fakeVideo(), play: () => new Promise(() => {}) }; // 재생이 끝내 시작되지 않음
  const b = runCamera({ engine: createEngine({ content }), video, reader: scenes([face(0)]), openStream: fakeCamera().open });
  await new Promise((r) => setTimeout(r, 5));
  b.stop();
  assert.equal((await b.finished).outcome, "stopped");
});

test("같은 video로 새 촬영을 시작해도, 앞 촬영의 정리가 새 촬영의 영상을 끊지 않는다", async () => {
  const video = fakeVideo();
  const tick = () => new Promise((r) => setTimeout(r, 1));
  const first = runCamera({ engine: createEngine({ content }), video, reader: scenes([null]), openStream: fakeCamera().open, nextFrame: tick });
  await new Promise((r) => setTimeout(r, 5));
  const other = { getTracks: () => [] }; // 앞 촬영이 정리되기 전에 새 촬영이 같은 video에 붙은 상황
  video.srcObject = other;
  first.stop();
  await first.finished;
  assert.equal(video.srcObject, other); // 앞 촬영은 자기 스트림이 아닌 것을 떼지 않는다
  const second = runCamera({ engine: createEngine({ content }), video, reader: scenes([null]), openStream: fakeCamera().open, nextFrame: tick });
  await new Promise((r) => setTimeout(r, 5));
  second.stop();
  await second.finished;
  assert.equal(video.srcObject, null); // 자기 스트림은 뗀다
});

test("videoFrames: 촬영이 끝나면 걸어 둔 requestVideoFrameCallback을 거둔다", async () => {
  const pending = new Map(); let id = 0;
  const video = { ...fakeVideo(), currentTime: 0, readyState: 4,
    requestVideoFrameCallback(f) { id += 1; pending.set(id, f); return id; }, // 장면이 끊겨 콜백이 안 불림
    cancelVideoFrameCallback(n) { pending.delete(n); } };
  for (const end of ["stop", "cut"]) {
    const run = runCamera({ engine: createEngine({ content }), video, reader: scenes([face(0)]), openStream: fakeCamera().open });
    await new Promise((r) => setTimeout(r, 5));
    assert.equal(pending.size, 1);
    run[end]();
    await run.finished;
    assert.equal(pending.size, 0, `${end} 뒤에 콜백이 남음`);
  }
});

test("마감 뒤에 판독이 오류로 끝나면 오류가 아니라 시간 제한으로 끝난다", async () => {
  let reads = 0;
  const failing = { read() { // 둘째 판독은 동기로 40ms 붙잡은 뒤(타이머가 못 돈다) 오류
    reads += 1;
    if (reads === 1) return Promise.resolve(face(0));
    const until = performance.now() + 40; while (performance.now() < until);
    return Promise.reject(new Error("late"));
  } };
  const run = runCamera({ engine: createEngine({ content }), video: fakeVideo(), reader: failing, openStream: fakeCamera().open, nextFrame: () => Promise.resolve(), timeLimitMs: 20 });
  assert.deepEqual(await run.finished, { outcome: "failed", measurement: null, reason: null });
  assert.equal(reads, 2); // 둘째 판독(마감을 넘겨 오류)을 실제로 거쳐 끝났다
});

test("카메라를 못 열면 finished가 오류로 끝난다", async () => {
  const run = runCamera({ engine: createEngine({ content }), video: fakeVideo(), reader: scenes([null]), openStream: async () => { throw Object.assign(new Error("denied"), { name: "NotAllowedError" }); }, ...quick });
  await assert.rejects(run.finished, { name: "NotAllowedError" });
});

test("촬영 조건은 중간전시와 같은 STRICT이고, 실행 중 늦춰도 원본은 그대로다", async () => {
  const before = structuredClone(STRICT);
  const run = runCamera({ engine: createEngine({ content }), video: fakeVideo(), reader: scenes([face(0)]), openStream: fakeCamera().open, now: clock(250), ...quick });
  await run.finished;
  assert.deepEqual(STRICT, before);
  assert.equal(STRICT.maxPitch, 8);
});

test("정면만(FRONT_ONLY, 이슈 #35): 고개를 돌리지 않아도 정면 장면만으로 끝나고, 옆으로 돌린 장면은 받지 않는다", async () => {
  const list = Array.from({ length: 600 }, (_, i) => face([0, 2, -2, 20][i % 4]));
  const reports = [];
  const engine = createEngine({ content });
  const { outcome, measurement } = await runCamera({ engine, video: fakeVideo(), reader: scenes(list), openStream: fakeCamera().open, now: clock(33), options: { ...STRICT, ...FRONT_ONLY }, onFrame: (f) => reports.push(f), ...quick }).finished;
  assert.equal(outcome, "done");
  assert.deepEqual(validateMeasurement(measurement), []);
  assert.equal(measurement.context.captureTier, 0, "정면만 봐도 조건을 늦추지 않는다");
  assert.ok(reports.some((r) => r.report.reason === "yaw"), "20도 돌린 장면은 거절한다");
  assert.ok(reports.every((r) => r.report.nextZone === "front" || r.report.nextZone === null), "옆 방향을 요구하지 않는다");
  assert.ok(Object.isFrozen(FRONT_ONLY) && FRONT_ONLY.zones.front.frames === 40);
  // 같은 정면 장면은 두 방식에서 같은 가중치(받는 각도만 다르다)
  const { StableCapture, CAPTURE } = await import("../src/engine/capture.js");
  assert.equal(FRONT_ONLY.weightYaw, CAPTURE.maxYaw);
  const pose = { yaw: 8, pitch: 2, roll: 0 };
  const w = (opts) => new StableCapture({ ...STRICT, ...opts }).assess({ pose, blend: {}, faceFill: 0.45, centerOffset: 0 }).weight;
  assert.ok(w({}) > 0);
  assert.equal(w(FRONT_ONLY), w({}));
  assert.ok(w({ maxYaw: 12 }) < w({}), "weightYaw가 없으면 가중치가 달라졌던 것");
  // onStream: 스트림을 video에 붙인 때 한 번(재생과 판독 전)
  let streamed = 0;
  await runCamera({ engine: createEngine({ content }), video: fakeVideo(), reader: scenes(list), openStream: fakeCamera().open, now: clock(33), options: { ...STRICT, ...FRONT_ONLY }, onStream: () => { streamed += 1; }, ...quick }).finished;
  assert.equal(streamed, 1);
  // onStream에서 멈추면 재생이 끝나지 않아도 finished가 끝난다
  const stuck = { ...fakeVideo(), play: () => new Promise(() => {}) };
  let run;
  run = runCamera({ engine: createEngine({ content }), video: stuck, reader: scenes(list), openStream: fakeCamera().open, now: clock(33), onStream: () => run.stop(), ...quick });
  assert.equal((await run.finished).outcome, "stopped");
  // onPlaying: 재생이 시작되면 첫 판독 전에 한 번. play()가 거부되면 불리지 않는다
  let played = 0;
  const failRead = { read: async () => { throw new Error("read"); } };
  await assert.rejects(runCamera({ engine: createEngine({ content }), video: fakeVideo(), reader: failRead, openStream: fakeCamera().open, now: clock(33), onPlaying: () => { played += 1; }, ...quick }).finished);
  assert.equal(played, 1, "첫 판독이 실패해도 재생은 시작된 것");
  const refused = { ...fakeVideo(), play: () => Promise.reject(new Error("play")) };
  await assert.rejects(runCamera({ engine: createEngine({ content }), video: refused, reader: scenes(list), openStream: fakeCamera().open, now: clock(33), onPlaying: () => { played += 1; }, ...quick }).finished);
  assert.equal(played, 1, "play()가 거부되면 불리지 않는다");
  // 두 콜백 안에서 cut()하면 곧바로 끝나지만 모인 장면이 0장이라 최소 장면 규칙대로 failed, reason none(CONTRACT 2절)
  let cutRun;
  cutRun = runCamera({ engine: createEngine({ content }), video: stuck, reader: scenes(list), openStream: fakeCamera().open, now: clock(33), onStream: () => cutRun.cut(), ...quick });
  assert.deepEqual(await cutRun.finished, { outcome: "failed", measurement: null, reason: "none" });
  cutRun = runCamera({ engine: createEngine({ content }), video: fakeVideo(), reader: scenes(list), openStream: fakeCamera().open, now: clock(33), onPlaying: () => cutRun.cut(), ...quick });
  assert.deepEqual(await cutRun.finished, { outcome: "failed", measurement: null, reason: "none" });
  // 같은 정면 얼굴은 고개 돌리기 방식과 같은 풀이가 나온다(표준 얼굴은 보정 오차가 없다)
  const turned = await runCamera({ engine: createEngine({ content }), video: fakeVideo(), reader: scenes(Array.from({ length: 600 }, (_, i) => face([0, 0, 0, 14, 14, -14, -14][i % 7]))), openStream: fakeCamera().open, now: clock(33), ...quick }).finished;
  assert.equal(engine.read(measurement).headline, engine.read(turned.measurement).headline);
  // 품질은 고개 돌리기와 같은 3방향 척도: 정면만 채우면 방향 몫이 1/3이고 no-turn이 남는다(#36 리뷰)
  assert.ok(measurement.quality.reasons.includes("no-turn"));
  assert.ok(!turned.measurement.quality.reasons.includes("no-turn"));
  assert.ok(measurement.quality.score < turned.measurement.quality.score);
});

// 연속 촬영 요약(tools/repeat-summary.mjs)

test("연속 촬영: 부위 값의 흔들림(spread)과 평균 시간을 세고, front-vs-turn이 방식끼리 견준다", () => {
  const run = (z, seconds) => ({ outcome: "done", quality: 0.7, stability: 0.5, seconds, headline: "가", evidence: ["eyeSize"], names: { eyeSize: "큰 눈" }, parts: { eyeSize: { dir: "high", z }, noseWidth: { dir: "middle", z: 0.1 } } });
  const turn = summarize([run(1, 10), run(2, 12), run(3, 14)]);
  assert.equal(turn.spread.byPart.eyeSize, 1);
  assert.equal(turn.spread.byPart.noseWidth, 0);
  assert.equal(turn.spread.mean, 0.5);
  assert.equal(turn.meanSeconds, 12);
  const front = summarize([run(1, 6), run(1.5, 6), run(2, 6)]);
  // 정면만은 한 번 실패하고 다시 찍었다: 실패까지 포함하면 끝난 촬영 한 번당 시간이 늘어난다
  const frontTries = attemptSummary([{ outcome: "done", seconds: 6 }, { outcome: "failed", reason: "none", seconds: 20 }, { outcome: "done", seconds: 6 }, { outcome: "done", seconds: 6 }]);
  assert.deepEqual(frontTries, { tried: 4, done: 3, endings: { done: 3, time: 0, cut: 0 }, filled: null, filledStarted: null, failed: 1, reasons: { none: 1 }, connectFailed: 0, connectFailedReasons: {}, readFailed: 0, stopped: 0, stoppedAfterStart: 0, stoppedUnknown: 0, stoppedSeconds: 0, stoppedAfterStartSeconds: 0, readFailedSeconds: 0, connectWaitSeconds: 0, retryWaitSeconds: 0, totalSeconds: 38, secondsPerDone: 12.7 });
  const rows = [
    rowOf({ study: "T", who: "A", summary: turn }, "a-turn"), rowOf({ study: "T", who: "A", mode: "front", attempts: frontTries, summary: front }, "a-front"),
    rowOf({ study: "T", who: "B", mode: "front", summary: front }, "b-front"), // 짝 없음: 방식 비교에서 뺀다
    rowOf({ study: "T", who: "C", summary: turn }, "c1"), rowOf({ study: "T", who: "C", summary: turn }, "c2"), rowOf({ study: "T", who: "C", mode: "front", summary: front }, "c3"), // 같은 방식이 두 번
    rowOf({ summary: turn }, "nobody"),
  ];
  const { modes, metrics, parts, perPerson, oneSided, unpaired, duplicate, noWho } = compare(rows);
  assert.equal(modes.turn.people, 1);
  assert.deepEqual(metrics.spread, { pairs: 1, turn: 0.5, front: 0.25 });
  assert.equal(modes.front.failed, 0, "돌리기 쪽에 시도 기록이 없으므로 실패 비교에 넣지 않는다");
  assert.deepEqual(oneSided, [{ study: "T", who: "A", mode: "front", tried: 4, failed: 1, reasons: { none: 1 } }], "한쪽에만 있는 실패는 따로 알린다");
  assert.deepEqual(metrics.secondsDone, { connect: { pairs: 0, turn: null, front: null }, firstFrame: { pairs: 1, turn: 12, front: 6 } });
  assert.deepEqual(metrics.secondsWithFailures, { pairs: 0, turn: null, front: null }, "실패 포함 시간은 두 방식 모두 시도 기록이 있어야 견준다");
  assert.deepEqual([modes.turn.withAttempts, modes.front.withAttempts], [0, 0]);
  assert.deepEqual(perPerson, [{ study: "T", who: "A", order: null, commonParts: 2, spreadDiff: -0.25, secondsDiff: null }]);
  assert.deepEqual(unpaired, [{ study: "T", who: "B", has: "front" }]);
  assert.deepEqual(duplicate, [{ study: "T", who: "C", turn: ["c1", "c2"], front: ["c3"] }]);
  assert.deepEqual(noWho, ["nobody"]);
  assert.deepEqual(parts.find((p) => p.id === "eyeSize"), { id: "eyeSize", people: 1, turn: 1, front: 0.5, diff: -0.5 });
});

test("front-vs-turn: 부위는 같은 참가자의 두 방식 모두에 있을 때만 견주고, 없는 값의 차이는 null로 둔다", () => {
  const row = (who, mode, byPart, spread, seconds) => rowOf({ study: "T", who, mode, summary: { runs: 5, spread: { mean: spread, byPart, zs: Object.fromEntries(Object.entries(byPart).filter(([, s]) => Number.isFinite(s)).map(([k, s]) => [k, [0, s * Math.SQRT2]])) }, meanSeconds: seconds } }, `${who}-${mode}`);
  const { parts, perPerson } = compare([
    row("A", "turn", { noseWidth: 0.4 }, 0.4, 10), row("A", "front", { noseWidth: 0.2, eyeSize: 0.1 }, 0.15, 8),
    row("B", "turn", { eyeSize: 0.9 }, 0.9, null), row("B", "front", { noseWidth: 0.3 }, null, 7),
  ]);
  assert.deepEqual(parts, [{ id: "noseWidth", people: 1, turn: 0.4, front: 0.2, diff: -0.2 }], "A의 정면 눈과 B의 돌리기 눈은 견주지 않는다");
  assert.deepEqual(perPerson, [{ study: "T", who: "A", order: null, commonParts: 1, spreadDiff: -0.2, secondsDiff: null }, { study: "T", who: "B", order: null, commonParts: 0, spreadDiff: null, secondsDiff: null }],
    "흔들림은 공통 부위(A는 코)만으로, 공통 부위가 없으면(B) null");
});

test("front-vs-turn: 방식별 평균은 지표마다 두 방식 모두에 값이 있는 참가자만 쓰고, 끝난 촬영이 없는 실패 기록도 센다", () => {
  const row = (who, mode, spread, extra = {}) => rowOf({ study: "T", who, mode, ...extra, summary: { runs: spread === null ? 0 : 5, spread: { mean: spread, byPart: spread === null ? {} : { noseWidth: spread }, zs: spread === null ? {} : { noseWidth: [0, spread * Math.SQRT2] } } } }, `${who}-${mode}`);
  // 시도 목록(tries)이 있으면 집계는 그 목록에서 다시 내므로 목록과 집계를 같은 것에서 만든다
  const failedList = [1, 2].map(() => ({ outcome: "failed", reason: "dark", seconds: 30, connectWait: 0 }));
  const failedOnly = attemptSummary(failedList);
  const turnList = [1, 2, 3, 4, 5].map(() => ({ outcome: "done", seconds: 10, connectWait: 0 }));
  const turnTries = attemptSummary(turnList);
  const { modes, metrics } = compare([
    row("A", "turn", 0.4), row("A", "front", 0.2),
    row("B", "turn", 0.9, { attempts: turnTries, tries: turnList }), row("B", "front", null, { attempts: failedOnly, tries: failedList }), // B는 정면만에서 한 번도 못 끝냄
  ]);
  assert.deepEqual(metrics.spread, { pairs: 1, turn: 0.4, front: 0.2 }, "B의 돌리기 값만 평균에 들어가지 않는다");
  assert.equal(modes.front.failed, 2, "끝난 촬영이 없어도 실패는 센다");
  assert.deepEqual(modes.front.reasons, { dark: 2 });
  assert.deepEqual([modes.front.withAttempts, modes.front.tried, modes.turn.tried, modes.turn.failed], [1, 2, 5, 0], "두 방식 모두 시도 기록이 있는 참가자(B)만 센다");
  assert.deepEqual(metrics.secondsWithFailures, { pairs: 0, turn: null, front: null }, "B의 정면만은 끝난 촬영이 없어 실패 포함 시간이 없다");
  assert.deepEqual(metrics.attemptTime, { pairs: 1, turn: { totalSeconds: 50, done: 5, zeroDone: [] }, front: { totalSeconds: failedOnly.totalSeconds, done: 0, zeroDone: [{ study: "T", who: "B" }] } }, "끝난 것이 0건이어도 쓴 시간은 드러난다");
});

test("front-vs-turn: 판정 반전은 참가자마다 두 방식 모두에서 잰 공통 부위만 세고, 오류로 끝난 시도도 실패로 센다", () => {
  const run = (dirs) => ({ outcome: "done", quality: 0.7, stability: 0.5, seconds: 5, headline: "가", evidence: [], names: {}, parts: Object.fromEntries(Object.entries(dirs).map(([id, dir]) => [id, { dir, z: 0 }])) });
  // A: 눈은 두 방식 모두 뒤집힘(근거로 나왔든 아니든 같게 센다), 턱은 돌리기에서만 잼(공통 아님)
  const aTurn = summarize([run({ eyeSize: "high", jawCheek: "high" }), run({ eyeSize: "low", jawCheek: "low" })]);
  const aFront = summarize([run({ eyeSize: "low" }), run({ eyeSize: "high" })]);
  assert.deepEqual(aTurn.flips, { measured: ["eyeSize", "jawCheek"], opposite: ["eyeSize", "jawCheek"], dirs: { eyeSize: ["high", "low"], jawCheek: ["high", "low"] } });
  // B: 정면만을 한 번도 끝내지 못함(판정 기록 없음)
  const bTurn = summarize([run({ noseWidth: "high" }), run({ noseWidth: "low" })]);
  const bFront = summarize([]);
  const { metrics } = compare([
    rowOf({ study: "T", who: "A", summary: aTurn }), rowOf({ study: "T", who: "A", mode: "front", summary: aFront }),
    rowOf({ study: "T", who: "B", summary: bTurn }), rowOf({ study: "T", who: "B", mode: "front", summary: bFront }),
  ]);
  assert.deepEqual(metrics.opposite, { pairs: 1, commonParts: 1, judgements: 2, turn: 1, front: 1, parts: { turn: ["eyeSize"], front: ["eyeSize"] } });
  // 판정 횟수를 맞춘다: 돌리기는 5번째에서야 low가 나왔고 정면만은 2번만 잼 → 앞 2번끼리 견주면 둘 다 반전 없음
  const cTurn = summarize(["high", "high", "high", "high", "low"].map((d) => run({ eyeSize: d })));
  const cFront = summarize(["high", "high"].map((d) => run({ eyeSize: d })));
  const c = compare([rowOf({ study: "T", who: "C", summary: cTurn }), rowOf({ study: "T", who: "C", mode: "front", summary: cFront })]).metrics.opposite;
  assert.deepEqual([c.judgements, c.turn, c.front], [2, 0, 0]);
  const tries = attemptSummary([{ outcome: "done", seconds: 8 }, { outcome: "error", reason: "error:TypeError", seconds: 3 }, { outcome: "stopped", seconds: 1 }]);
  assert.deepEqual(tries, { tried: 3, done: 1, endings: { done: 1, time: 0, cut: 0 }, filled: null, filledStarted: null, failed: 1, reasons: { "error:TypeError": 1 }, connectFailed: 0, connectFailedReasons: {}, readFailed: 0, stopped: 1, stoppedAfterStart: 0, stoppedUnknown: 1, stoppedSeconds: 1, stoppedAfterStartSeconds: 0, readFailedSeconds: 0, connectWaitSeconds: 0, retryWaitSeconds: 0, totalSeconds: 11, secondsPerDone: 11 }, "멈춘 시도의 시간은 따로 둔다");
  const waited = attemptSummary([{ outcome: "failed", reason: "dark", seconds: 4, retryWait: 3 }, { outcome: "done", seconds: 8 }]);
  assert.deepEqual([waited.retryWaitSeconds, waited.totalSeconds, waited.secondsPerDone], [3, 15, 15], "실패 뒤 기다린 시간도 소요 시간에 든다");
  const first = attemptSummary([{ outcome: "done", seconds: 8, connectWait: 5 }, { outcome: "done", seconds: 8, connectWait: 0.2 }]);
  assert.deepEqual([first.connectWaitSeconds, first.totalSeconds, first.secondsPerDone], [5.2, 16, 8], "카메라 권한 대기는 따로 두고 소요 시간에 넣지 않는다");
  // 끝난 종류를 방식별로 센다: 목표를 다 채운 것과 시간 제한으로 모은 데까지 쓴 것을 가른다
  const ends = (outs) => attemptSummary(outs.map((outcome) => ({ outcome, seconds: 5 })));
  const g = compare([rowOf({ study: "T", who: "G", attempts: ends(["done", "done"]), summary: summarize([]) }), rowOf({ study: "T", who: "G", mode: "front", attempts: ends(["time", "time"]), summary: summarize([]) })]);
  // 목표 달성: done이어도 구역 목표를 못 채웠을 수 있다(방향 대기 한도)
  const zones = { front: { frames: 15 }, left: { frames: 10 }, right: { frames: 10 } };
  assert.equal(zonesFilled({ zones: { front: 40, left: 0, right: 0 } }, zones), false);
  assert.equal(zonesFilled({ zones: { front: 15, left: 10, right: 12 } }, zones), true);
  const h = attemptSummary([{ outcome: "done", filled: true, seconds: 5 }, { outcome: "done", filled: false, seconds: 5 }]);
  assert.deepEqual([h.done, h.filled], [2, 1]);
  // 카메라 연결 실패는 방식의 실패와 따로
  const cam = attemptSummary([{ outcome: "error", reason: "error:NotAllowedError", seconds: 0, connectWait: 4, connected: false }, { outcome: "failed", reason: "none", seconds: 30, connected: true }]);
  assert.deepEqual([cam.failed, cam.reasons, cam.connectFailed, cam.connectFailedReasons], [1, { none: 1 }, 1, { "error:NotAllowedError": 1 }]);
  // 연결은 됐지만 재생 시작 전에 난 오류(play() 거부)도 방식의 실패가 아니다
  const play = attemptSummary([{ outcome: "error", reason: "error:NotAllowedError", seconds: 0.2, connected: true, started: false }, { outcome: "failed", reason: "none", seconds: 30, connected: true, started: true }]);
  assert.deepEqual([play.failed, play.connectFailed, play.connectFailedReasons], [1, 1, { "error:NotAllowedError": 1 }]);
  // 시작 실패 뒤의 대기는 시간에 넣지 않는다
  const wait = attemptSummary([{ outcome: "error", reason: "error:AbortError", seconds: 0, connected: true, started: false, retryWait: 7 }, { outcome: "failed", reason: "none", seconds: 10, connected: true, started: true, retryWait: 3 }, { outcome: "done", seconds: 10, connected: true, started: true }]);
  assert.deepEqual([wait.retryWaitSeconds, wait.totalSeconds, wait.secondsPerDone], [3, 23, 23]);
  // 실패율의 분모는 끝남 + 실패(성공 4, 실패 1, 권한 거부 1 → 20%)
  const rate = attemptSummary([...[1, 2, 3, 4].map(() => ({ outcome: "done", seconds: 5, connected: true })), { outcome: "failed", reason: "none", seconds: 5, connected: true }, { outcome: "error", reason: "error:NotAllowedError", seconds: 0, connected: false }]);
  const rr = compare([rowOf({ study: "T", who: "K", attempts: rate, summary: summarize([]) }), rowOf({ study: "T", who: "K", mode: "front", attempts: rate, summary: summarize([]) })]);
  assert.deepEqual([rr.modes.turn.tried, rr.modes.turn.failRate], [6, 20]);
  // 리뷰의 예: A는 두 방식 모두 0%, B는 모두 50%. 시도 횟수가 달라도 참가자 평균은 두 방식 모두 25%
  const triesOf = (d, f) => attemptSummary([...Array(d)].map(() => ({ outcome: "done", seconds: 5, connected: true, started: true })).concat([...Array(f)].map(() => ({ outcome: "failed", reason: "none", seconds: 5, connected: true, started: true }))));
  const fw = compare([rowOf({ study: "T", who: "A", attempts: triesOf(5, 0), summary: summarize([]) }), rowOf({ study: "T", who: "A", mode: "front", attempts: triesOf(2, 0), summary: summarize([]) }), rowOf({ study: "T", who: "B", attempts: triesOf(1, 1), summary: summarize([]) }), rowOf({ study: "T", who: "B", mode: "front", attempts: triesOf(3, 3), summary: summarize([]) })]);
  assert.deepEqual([fw.modes.turn.failRate, fw.modes.front.failRate, fw.modes.turn.failRatePooled, fw.modes.front.failRatePooled], [25, 25, 14.3, 37.5]);
  // 시도 기준 목표 달성률: 정면이 모두 실패해도 빠지지 않는다(정면 5번 실패, 고개 돌리기 5번 모두 채움)
  const ok5 = attemptSummary([...Array(5)].map(() => ({ outcome: "done", filled: true, seconds: 5, connected: true, started: true })));
  const bad5 = attemptSummary([...Array(5)].map(() => ({ outcome: "failed", reason: "none", seconds: 5, connected: true, started: true })));
  const ft = compare([rowOf({ study: "T", who: "P", attempts: ok5, summary: summarize([]) }), rowOf({ study: "T", who: "P", mode: "front", attempts: bad5, summary: summarize([]) })]);
  assert.deepEqual([ft.modes.turn.filledPerTry, ft.modes.front.filledPerTry, ft.modes.turn.filledPerTryOf], [100, 0, 1]);
  // 한 방식이 모두 실패해도 다른 방식의 끝난 종류와 목표 달성 건수는 든다(모두 실패한 쪽은 0건, 달성률은 null)
  assert.deepEqual([ft.modes.turn.endings.done, ft.modes.turn.endingsOf, ft.modes.turn.filled, ft.modes.turn.filledOf, ft.modes.turn.filledRate], [5, 5, 5, 5, 100]);
  assert.deepEqual([ft.modes.front.endingsOf, ft.modes.front.filled, ft.modes.front.filledOf, ft.modes.front.filledRate], [0, 0, 0, null]);
  // 실험 기호: 같은 참가자 기호라도 다른 실험이면 짝짓지 않는다
  assert.deepEqual([checkStudy(" r1 ").value, checkStudy("").value, checkStudy("리허설").ok], ["R1", null, false]);
  const st = compare([rowOf({ study: "R1", who: "A", summary: summarize([]) }, "r1a-turn"), rowOf({ study: "R2", who: "A", mode: "front", summary: summarize([]) }, "r2a-front"), rowOf({ study: "R2", who: "A", summary: summarize([]) }, "r2a-turn"), rowOf({ who: "Q", summary: summarize([]) }, "old"), rowOf({ who: "Q", mode: "front", summary: summarize([]) }, "old2")]);
  assert.deepEqual(st.unpaired.map((u) => `${u.study}:${u.who}`), ["R1:A"]);
  assert.deepEqual(st.noStudy, ["old", "old2"], "실험 기호가 없으면 짝짓지 않는다");
  assert.deepEqual(st.perPerson.map((p) => [p.study, p.who]), [["R2", "A"]], "참가자별 결과에도 실험 기호를 남긴다");
  const denied = attemptSummary([{ outcome: "error", reason: "error:NotAllowedError", seconds: 0, connected: false }]);
  const dd = compare([rowOf({ study: "T", who: "L", attempts: rate, summary: summarize([]) }), rowOf({ study: "T", who: "L", mode: "front", attempts: denied, summary: summarize([]) })]);
  assert.deepEqual([dd.modes.turn.failRate, dd.modes.turn.failRateOf, dd.modes.front.connectFailed], [null, 0, 1], "한쪽에서 못 찍은 사람은 실패율에서 빼고 연결 실패는 따로 남긴다");
  assert.deepEqual([dd.modes.turn.failed, dd.modes.turn.reasons, dd.modes.turn.failedAll], [0, {}, 1], "비교용 실패 건수와 이유도 실패율과 같은 사람들로, 전체 건수는 failedAll");
  // 찍다가 포기: 정면에서 재생 뒤 멈추기만 한 참가자는 비교에서 빠지지만 excluded로 보인다
  const quit = attemptSummary([{ outcome: "stopped", seconds: 8, connected: true, started: true }, { outcome: "stopped", seconds: 0, connected: false, started: false }]);
  assert.deepEqual([quit.stopped, quit.stoppedAfterStart], [2, 1]);
  const qq = compare([rowOf({ study: "T", who: "Q", attempts: ok5, summary: summarize([]) }), rowOf({ study: "T", who: "Q", mode: "front", attempts: quit, summary: summarize([]) })]);
  assert.deepEqual(qq.excluded, [{ study: "T", who: "Q", turn: { done: 5, failed: 0, stopped: 0, stoppedAfterStart: 0, stoppedUnknown: 0, readFailed: 0, connectFailed: 0 }, front: { done: 0, failed: 0, stopped: 2, stoppedAfterStart: 1, stoppedUnknown: 0, readFailed: 0, connectFailed: 0 } }]);
  assert.equal(qq.modes.front.stoppedAfterStart, 1);
  // 찍다가 포기도 분모에 넣은 완료율: 고개 돌리기 5번 완료 100%, 정면은 재생 뒤 멈춤 1번뿐이라 0%
  assert.deepEqual([qq.modes.turn.donePerStart, qq.modes.front.donePerStart, qq.modes.front.donePerStartOf], [100, 0, 1]);
  // 재생 여부를 모르는 멈춤이 있으면 완료율에서 뺀다
  const unk = compare([rowOf({ study: "T", who: "X", attempts: ok5, summary: summarize([]) }), rowOf({ study: "T", who: "X", mode: "front", attempts: attemptSummary([{ outcome: "done", seconds: 5, started: true }, { outcome: "stopped", seconds: 3 }]), summary: summarize([]) })]);
  assert.deepEqual([unk.modes.front.donePerStart, unk.modes.front.donePerStartOf], [null, 0]);
  // started 기록이 없는 옛 결과의 멈춤은 재생 여부를 모름으로 따로
  const oldStop = attemptSummary([{ outcome: "stopped", seconds: 3 }, { outcome: "done", seconds: 5 }]);
  const os = compare([rowOf({ study: "T", who: "U", attempts: oldStop, summary: summarize([]) }), rowOf({ study: "T", who: "U", mode: "front", attempts: quit, summary: summarize([]) })]);
  assert.deepEqual([os.modes.turn.stoppedAfterStart, os.modes.turn.stoppedUnknown, os.modes.front.stoppedAfterStart, os.modes.front.stoppedUnknown], [0, 1, 1, 0]);
  // 섞여 있어도 확인된 것은 센다: 재생 뒤 멈춤 1, 모름 1
  const mix = attemptSummary([{ outcome: "stopped", seconds: 3, started: true }, { outcome: "stopped", seconds: 3 }]);
  assert.deepEqual([mix.stoppedAfterStart, mix.stoppedUnknown], [1, 1]);
  // 풀이 오류는 끝남에도 실패에도 넣지 않는다
  const re = attemptSummary([{ outcome: "done", seconds: 5 }, { outcome: "read-error", reason: "read:TypeError", seconds: 6, started: true }]);
  assert.deepEqual([re.done, re.failed, re.readFailed, re.totalSeconds], [1, 0, 1, 5]);
  // 풀이 오류도 시작한 촬영에 든다: 끝남 1, 풀이 오류 1 → 완료율 50%
  const rr2 = compare([rowOf({ study: "T", who: "Y", attempts: re, summary: summarize([]) }), rowOf({ study: "T", who: "Y", mode: "front", attempts: re, summary: summarize([]) })]);
  assert.equal(rr2.modes.turn.donePerStart, 50);
  // 풀이 오류만 남은 방식은 비교에서 빠지고 excluded에 그 까닭이 보인다
  const onlyRe = attemptSummary([{ outcome: "read-error", reason: "read:TypeError", seconds: 6, started: true }]);
  const ex = compare([rowOf({ study: "T", who: "Z", attempts: ok5, summary: summarize([]) }), rowOf({ study: "T", who: "Z", mode: "front", attempts: onlyRe, summary: summarize([]) })]);
  assert.equal(ex.excluded[0].front.readFailed, 1);
  // 잘못된 파일은 그것만 빼고 까닭을 남긴다
  const files = { good: JSON.stringify({ study: "T", who: "A", summary: {} }), half: "{ \"study\": \"T\"", nul: "null", arr: "[]", missing: null };
  const rd = readRows(Object.keys(files), (f) => { if (files[f] === null) throw new Error("ENOENT"); return files[f]; });
  assert.deepEqual([rd.rows.map((r) => r.file), rd.unreadable.map((u) => u.file)], [["good"], ["half", "nul", "arr", "missing"]]);
  // 집계 필드 모양이 잘못된 파일도 그것만 뺀다(flips.dirs는 있는데 measured가 없음)
  const bad = readRows(["flip"], () => JSON.stringify({ study: "T", who: "A", summary: { flips: { dirs: {} } } }));
  assert.deepEqual([bad.rows.length, bad.unreadable.map((u) => u.file)], [0, ["flip"]]);
  // 숫자 필드가 글자나 음수면 뺀다
  const num = readRows(["str", "neg", "ok"], (f) => JSON.stringify({ study: "T", who: f.toUpperCase(), attempts: { tried: 1, done: f === "str" ? "5" : 1, failed: f === "neg" ? -1 : 0, stopped: 0, totalSeconds: 5, reasons: {} }, summary: {} }));
  assert.deepEqual([num.rows.map((r) => r.file), num.unreadable.map((u) => u.file)], [["ok"], ["str", "neg"]]);
  // 찍다가 포기까지 넣은 시간: 정면은 재생 뒤 8초 만에 멈춤, 고개 돌리기는 5번 끝남(연결 뒤 기준)
  const cw = (list) => list.map((a) => ({ ...a, connectWait: 0 }));
  const t5 = cw([...Array(5)].map(() => ({ outcome: "done", seconds: 10, connected: true, started: true })));
  const tq = cw([{ outcome: "stopped", seconds: 8, connected: true, started: true }]);
  const ats = compare([rowOf({ study: "T", who: "AT", attempts: attemptSummary(t5), tries: t5, summary: summarize([]) }), rowOf({ study: "T", who: "AT", mode: "front", attempts: attemptSummary(tq), tries: tq, summary: summarize([]) })]);
  assert.deepEqual(ats.metrics.attemptTimeStarted, { pairs: 1, turn: { seconds: 50, done: 5, stoppedAfterStart: 0 }, front: { seconds: 8, done: 0, stoppedAfterStart: 1 } });
  assert.equal(ats.metrics.attemptTime.pairs, 0, "끝남·실패만 보는 시간 비교에서는 빠진다");
  // 재생 대기 중 멈춤의 시간은 넣지 않는다
  const tw = cw([{ outcome: "stopped", seconds: 6, connected: true, started: false }, { outcome: "done", seconds: 10, connected: true, started: true }]);
  const atw = compare([rowOf({ study: "T", who: "AW", attempts: attemptSummary(t5), tries: t5, summary: summarize([]) }), rowOf({ study: "T", who: "AW", mode: "front", attempts: attemptSummary(tw), tries: tw, summary: summarize([]) })]);
  assert.equal(atw.metrics.attemptTimeStarted.front.seconds, 10);
  // 일치율은 실제로 읽는 자리를 0~100으로 검사한다
  const sr = readRows(["r150"], () => JSON.stringify({ study: "T", who: "A", summary: { headline: { sameRate: 150 } } }));
  assert.deepEqual(sr.unreadable.map((u) => u.file), ["r150"]);
  // 짝 상대가 있어야 드러나는 모양도 파일마다 검사한다
  const zs = readRows(["zsnull", "flipbad", "runsbad"], (f) => JSON.stringify({ study: "T", who: "A", summary: f === "zsnull" ? { spread: { zs: { eye: null } } } : f === "flipbad" ? { flips: { measured: ["eye"], dirs: { eye: null } } } : {}, runs: f === "runsbad" ? [null] : [] }));
  assert.deepEqual(zs.unreadable.map((u) => u.file), ["zsnull", "flipbad", "runsbad"]);
  // 촬영마다 첫 문장과 근거 부위가 빠진 파일은 뺀다
  const rh = readRows(["nohead", "noev", "okrun"], (f) => JSON.stringify({ study: "T", who: "A", summary: {}, runs: [f === "nohead" ? { evidence: [] } : f === "noev" ? { headline: "a" } : { headline: "a", evidence: ["eye"] }] }));
  assert.deepEqual([rh.rows.map((r) => r.file), rh.unreadable.map((u) => u.file)], [["okrun"], ["nohead", "noev"]]);
  // 시도 집계의 바탕 값이 빠진 파일은 뺀다
  const miss = readRows(["nototal", "full"], (f) => JSON.stringify({ study: "T", who: "A", attempts: f === "nototal" ? { tried: 1, done: 1, failed: 0, stopped: 0, reasons: {} } : attemptSummary([{ outcome: "done", seconds: 5 }]), summary: {} }));
  assert.deepEqual([miss.rows.map((r) => r.file), miss.unreadable.map((u) => u.file)], [["full"], ["nototal"]]);
  // 풀이 오류가 난 시도의 시간도 포기까지 넣은 시간에 든다
  const tr = cw([{ outcome: "read-error", reason: "read:TypeError", seconds: 20, connected: true, started: true }]);
  const atr = compare([rowOf({ study: "T", who: "AR", attempts: attemptSummary(t5), tries: t5, summary: summarize([]) }), rowOf({ study: "T", who: "AR", mode: "front", attempts: attemptSummary(tr), tries: tr, summary: summarize([]) })]);
  assert.equal(atr.metrics.attemptTimeStarted.front.seconds, 20);
  // 시작한 촬영당 목표 달성률: 정면 4번 재생 뒤 멈춤, 5번째에 채움 → 20%(filledPerTry는 멈춤을 빼서 100%)
  const fs4 = attemptSummary([...Array(4)].map(() => ({ outcome: "stopped", seconds: 5, started: true })).concat([{ outcome: "done", filled: true, seconds: 5, started: true }]));
  const fpS = compare([rowOf({ study: "T", who: "FS", attempts: ok5, summary: summarize([]) }), rowOf({ study: "T", who: "FS", mode: "front", attempts: fs4, summary: summarize([]) })]);
  assert.deepEqual([fpS.modes.front.filledPerStart, fpS.modes.front.filledPerTry, fpS.modes.turn.filledPerStart], [20, 100, 100]);
  // 풀이 오류가 났어도 구역 목표를 채웠으면 시작 기준 달성에 든다
  const fre = attemptSummary([{ outcome: "read-error", reason: "read:TypeError", filled: true, seconds: 5, started: true }, { outcome: "done", filled: true, seconds: 5, started: true }]);
  assert.deepEqual([fre.filled, fre.filledStarted], [1, 2]);
  const fr = compare([rowOf({ study: "T", who: "FR", attempts: ok5, summary: summarize([]) }), rowOf({ study: "T", who: "FR", mode: "front", attempts: fre, summary: summarize([]) })]);
  assert.equal(fr.modes.front.filledPerStart, 100);
  // 부위 이름이 상속 속성과 겹쳐도 짝 상대에 직접 없으면 견주지 않는다
  const ownT = summarize([]); ownT.spread = { mean: 0.1, byPart: { constructor: 0.1 }, zs: { constructor: [0, 1] } };
  const own = compare([rowOf({ study: "T", who: "OW", summary: ownT }), rowOf({ study: "T", who: "OW", mode: "front", summary: { ...summarize([]), spread: { mean: 0.1, byPart: {}, zs: {} } } })]);
  assert.deepEqual(own.parts, []);
  // 두 방식 모두에 constructor라는 부위가 있어도 멈추지 않고 그 부위로 센다
  const ctor = () => ({ ...summarize([]), spread: { mean: 0.1, byPart: { constructor: 0.1 }, zs: { constructor: [0, 1] } } });
  const both = compare([rowOf({ study: "T", who: "OC", summary: ctor() }), rowOf({ study: "T", who: "OC", mode: "front", summary: ctor() })]);
  assert.deepEqual(both.parts.map((x) => [x.id, x.people]), [["constructor", 1]]);
  // 판정이 한 번뿐인 부위는 반전 비교에서 빼고, 판정값은 high, low, middle만
  const fl = (dirs) => ({ ...summarize([]), flips: { measured: Object.keys(dirs), opposite: [], dirs } });
  const one = compare([rowOf({ study: "T", who: "F1", summary: fl({ eye: ["high"] }) }), rowOf({ study: "T", who: "F1", mode: "front", summary: fl({ eye: ["high", "low"] }) })]);
  assert.deepEqual([one.metrics.opposite.pairs, one.metrics.opposite.commonParts], [0, 0]);
  const dv = readRows(["up"], () => JSON.stringify({ study: "T", who: "A", summary: fl({ eye: ["up", "high"] }) }));
  assert.deepEqual(dv.unreadable.map((u) => u.file), ["up"]);
  // 실패 이유 이름이 constructor여도 건수로 더한다
  const cr = attemptSummary([{ outcome: "failed", reason: "constructor", seconds: 1 }, { outcome: "done", seconds: 1 }]);
  const crc = compare([rowOf({ study: "T", who: "CR", attempts: cr, summary: summarize([]) }), rowOf({ study: "T", who: "CR", mode: "front", attempts: cr, summary: summarize([]) })]);
  assert.equal(crc.modes.turn.reasons.constructor, 1);
  // 기호 형식과 건수 관계를 읽을 때 본다
  const ok1 = attemptSummary([{ outcome: "done", filled: true, seconds: 5 }]);
  const sym = readRows(["colon", "lower", "over", "frac", "good"], (f) => JSON.stringify({ study: f === "colon" ? "A:B" : "T", who: f === "lower" ? "a" : "A", attempts: f === "over" ? { ...ok1, filled: 2 } : f === "frac" ? { ...ok1, done: 0.5 } : ok1, summary: {} }));
  assert.deepEqual([sym.rows.map((r) => r.file), sym.unreadable.map((u) => u.file)], [["good"], ["colon", "lower", "over", "frac"]]);
  // 부위 중복과 음수 이유 건수(합은 맞춤)도 뺀다
  const cf = attemptSummary([{ outcome: "failed", reason: "denied", connected: false, seconds: 1 }, { outcome: "done", seconds: 1 }]);
  const dup = readRows(["dup", "negr"], (f) => JSON.stringify({ study: "T", who: "A", attempts: f === "negr" ? { ...cf, connectFailedReasons: { denied: 2, other: -1 } } : cf, summary: f === "dup" ? fl({ eye: ["high", "low"] }) : {} }).replace("\"measured\":[\"eye\"]", "\"measured\":[\"eye\",\"eye\"]"));
  assert.deepEqual(dup.unreadable.map((u) => u.file), ["dup", "negr"]);
  // 촬영 목록 길이와 건수가 다르면 뺀다
  const run2 = [{ headline: "a", evidence: [] }, { headline: "a", evidence: [] }];
  const ok2 = attemptSummary([{ outcome: "done", seconds: 1 }, { outcome: "done", seconds: 1 }]);
  const ln = readRows(["sum5", "done5", "match"], (f) => JSON.stringify({ study: "T", who: "A", runs: run2, summary: { runs: f === "sum5" ? 5 : 2 }, attempts: f === "done5" ? attemptSummary([...Array(5)].map(() => ({ outcome: "done", seconds: 1 }))) : ok2 }));
  assert.deepEqual([ln.rows.map((r) => r.file), ln.unreadable.map((u) => u.file)], [["match"], ["sum5", "done5"]]);
  // attempts가 없어도 tries의 끝난 시도 수와 촬영 목록 길이를 맞춘다
  const lt = readRows(["short", "fit"], (f) => JSON.stringify({ study: "T", who: "A", runs: run2, summary: {}, tries: f === "short" ? [{ outcome: "done", seconds: 1 }] : [{ outcome: "done", seconds: 1 }, { outcome: "done", seconds: 1 }] }));
  assert.deepEqual([lt.rows.map((r) => r.file), lt.unreadable.map((u) => u.file)], [["fit"], ["short"]]);
  // tries가 있으면 비교 행의 집계는 tries에서 다시 낸다: 파일 집계에 stoppedAfterStart가 빠져도 시작 기준 지표에 든다
  const stl = [{ outcome: "stopped", seconds: 3, connectWait: 0, connected: true, started: true }, { outcome: "done", seconds: 5, connectWait: 0, connected: true, started: true }];
  const { stoppedAfterStart: _s, stoppedUnknown: _u, ...oldA } = attemptSummary(stl);
  const sr2 = readRows(["S-turn", "S-front"], (f) => JSON.stringify({ study: "T", who: "S", mode: f === "S-turn" ? "turn" : "front", attempts: oldA, tries: stl, summary: {} }));
  assert.deepEqual([sr2.unreadable.length, sr2.rows[0].stoppedAfterStart], [0, 1]);
  assert.equal(compare(sr2.rows).modes.turn.donePerStartOf, 1);
  // 이유별 건수는 키 순서가 달라도 같다고 본다
  const ord = [{ outcome: "failed", reason: "dark", seconds: 2 }, { outcome: "failed", reason: "blur", seconds: 2 }, { outcome: "done", seconds: 2 }];
  const ordA = attemptSummary(ord);
  const sorted = { ...ordA, reasons: { blur: 1, dark: 1 } };
  assert.deepEqual(Object.keys(ordA.reasons), ["dark", "blur"]);
  const ko = readRows(["sorted"], () => JSON.stringify({ study: "T", who: "A", attempts: sorted, tries: ord, summary: {} }));
  assert.equal(ko.unreadable.length, 0);
  // 첫 문장 일치율은 firstLine으로: 요약(headline)이 같아도 말한 첫 문장이 다르면 다르게 센다. firstLine이 없는 옛 결과는 빠진다
  const fr3 = (lines) => lines.map((l) => ({ headline: "같은 요약", firstLine: l, evidence: [] }));
  const rowR = (who, mode, runs) => rowOf({ study: "T", who, mode, runs, summary: summarize(runs.map((r) => ({ ...r, quality: 0, stability: 0, seconds: 1, names: {}, parts: {} }))) });
  const fl3 = compare([rowR("L", "turn", fr3(["가", "나"])), rowR("L", "front", fr3(["가", "가"])), rowR("M", "turn", [{ headline: "a", evidence: [] }, { headline: "a", evidence: [] }]), rowR("M", "front", [{ headline: "a", evidence: [] }, { headline: "a", evidence: [] }])]);
  assert.deepEqual([fl3.metrics.firstLineSame.pairs, fl3.metrics.firstLineSame.turn, fl3.metrics.firstLineSame.front], [1, 0, 100]);
  assert.equal(fl3.metrics.headlineSame.pairs, 2);
  // 멈춘 시간은 두 방식 모두 연결 뒤 기준인 짝만 더한다
  const stNew = [{ outcome: "stopped", seconds: 4, connectWait: 0, started: true }, { outcome: "done", seconds: 5, connectWait: 0, started: true }];
  const stOld = [{ outcome: "stopped", seconds: 9, started: true }, { outcome: "done", seconds: 5, started: true }];
  const mk = (who, mode, list) => rowOf({ study: "T", who, mode, tries: list, summary: summarize([]) });
  const sc = compare([mk("P", "turn", stNew), mk("P", "front", stNew), mk("Q", "turn", stNew), mk("Q", "front", stOld)]);
  assert.deepEqual([sc.modes.front.stoppedSeconds, sc.modes.front.stoppedSecondsOf, sc.modes.front.stopped], [4, 1, 2]);
  // 연결·재생 기록이 참·거짓이 아니면 뺀다(없으면 괜찮다)
  const bo = readRows(["strS", "strC", "none"], (f) => JSON.stringify({ study: "T", who: "A", tries: [{ outcome: "failed", reason: "x", seconds: 1, ...(f === "strS" ? { started: "false" } : f === "strC" ? { connected: "false" } : {}) }], summary: {} }));
  assert.deepEqual([bo.rows.map((r) => r.file), bo.unreadable.map((u) => u.file)], [["none"], ["strS", "strC"]]);
  // 끝남인데 재생되지 않았다고 적힌 시도는 앞뒤가 안 맞아 뺀다
  const ns = readRows(["doneNotStarted", "readNotConnected", "doneOk"], (f) => JSON.stringify({ study: "T", who: "A", tries: [{ outcome: f === "readNotConnected" ? "read-error" : "done", reason: f === "readNotConnected" ? "read:TypeError" : null, seconds: 1, connected: f !== "readNotConnected", started: f !== "doneNotStarted" }], summary: {} }));
  assert.deepEqual([ns.rows.map((r) => r.file), ns.unreadable.map((u) => u.file)], [["doneOk"], ["doneNotStarted", "readNotConnected"]]);
  // 부위 기록 수가 끝난 촬영 수보다 많으면 뺀다
  const over = readRows(["dirs2", "zs3", "fits"], (f) => JSON.stringify({ study: "T", who: "A", runs: [{ headline: "a", evidence: [] }], summary: { runs: 1, ...(f === "dirs2" ? { flips: { measured: ["eye"], dirs: { eye: ["high", "low"] } } } : f === "zs3" ? { spread: { mean: 1, byPart: {}, zs: { eye: [0, 1, 2] } } } : { spread: { mean: null, byPart: {}, zs: {} } }) } }));
  assert.deepEqual([over.rows.map((r) => r.file), over.unreadable.map((u) => u.file)], [["fits"], ["dirs2", "zs3"]]);
  // 촬영 목록이 없어도 summary.runs와 attempts.done을 견준다
  const ok2b = attemptSummary([{ outcome: "done", seconds: 1 }, { outcome: "done", seconds: 1 }]);
  const nr = readRows(["s5d2", "s2d2"], (f) => JSON.stringify({ study: "T", who: "A", attempts: ok2b, summary: { runs: f === "s5d2" ? 5 : 2 } }));
  assert.deepEqual([nr.rows.map((r) => r.file), nr.unreadable.map((u) => u.file)], [["s2d2"], ["s5d2"]]);
  // 시도 목록과 집계가 어긋나거나 모르는 종류가 있으면 뺀다
  const two = [{ outcome: "done", seconds: 4, connectWait: 0 }, { outcome: "done", seconds: 6, connectWait: 0 }];
  const tr2 = readRows(["drop", "odd", "same"], (f) => JSON.stringify({ study: "T", who: "A", attempts: attemptSummary(two), tries: f === "drop" ? two.slice(0, 1) : f === "odd" ? [two[0], { ...two[1], outcome: "ok" }] : two, summary: {} }));
  assert.deepEqual([tr2.rows.map((r) => r.file), tr2.unreadable.map((u) => u.file)], [["same"], ["drop", "odd"]]);
  // connectWait가 숫자가 아니면 연결 뒤 기준으로 보지 않는다
  assert.equal(rowOf({ tries: [{ outcome: "done", seconds: 5, connectWait: null }], summary: {} }).timeFrom, "attemptStart");
  // 시간 기준: 카메라 연결 뒤부터 잰 결과(connectWait 있음)끼리만 실패 포함 시간을 견준다
  const tA = attemptSummary([{ outcome: "done", seconds: 10 }]);
  const tm = compare([rowOf({ study: "T", who: "K", attempts: tA, tries: [{ outcome: "done", seconds: 10, connectWait: 1 }], summary: summarize([]) }), rowOf({ study: "T", who: "K", mode: "front", attempts: tA, tries: [{ outcome: "done", seconds: 10 }], summary: summarize([]) })]);
  assert.deepEqual([tm.metrics.secondsWithFailures.pairs, tm.metrics.attemptTime.pairs], [0, 0], "시작점이 다른 결과는 시간 비교에서 뺀다");
  // 이 필드들이 없는 더 옛 결과는 멈춤 전부가 모름
  assert.equal(rowOf({ attempts: { tried: 2, done: 0, failed: 0, stopped: 2 }, summary: {} }).stoppedUnknown, 2);
  // 두 촬영의 시작 시각이 같으면 순서를 알 수 없다
  const same = compare([rowOf({ study: "T", who: "V", startedAt: "2026-12-11T09:00:00Z", summary: summarize([]) }), rowOf({ study: "T", who: "V", mode: "front", startedAt: "2026-12-11T09:00:00Z", summary: summarize([]) })]);
  assert.deepEqual(same.orders, { frontFirst: 0, turnFirst: 0, unknown: 1 });
  // 요약을 못 만든 부분 결과는 촬영 목록 길이로 완료 수를 센다
  const part = rowOf({ study: "T", who: "W", partial: "요약을 만들지 못함(TypeError)", runs: [{ headline: "가" }, { headline: "나" }] });
  assert.deepEqual([part.runs, part.partial], [2, "요약을 만들지 못함(TypeError)"]);
  assert.equal(dd.metrics.attemptTime.pairs, 0, "전체 시간 비교에서도 뺀다");
  // 권한 거부로 끝난 촬영이 0인 쪽이 있으면 목표 달성과 끝난 종류에서도 뺀다
  const deniedF = attemptSummary([{ outcome: "error", reason: "error:NotAllowedError", seconds: 0, connected: false, filled: null }]);
  const ee = compare([rowOf({ study: "T", who: "M", attempts: h, summary: summarize([]) }), rowOf({ study: "T", who: "M", mode: "front", attempts: deniedF, summary: summarize([]) })]);
  assert.deepEqual([ee.modes.turn.filledOf, ee.modes.turn.endingsOf, ee.modes.turn.endings.done], [0, 0, 0]);
  // 잘못된 mode(상속 속성 이름 등)는 멈추지 않고 경로와 함께 따로 낸다
  const bm = compare([rowOf({ study: "T", who: "N", mode: "constructor", summary: summarize([]) }, "n.json"), rowOf({ study: "T", who: "N", summary: summarize([]) }, "n2.json")]);
  assert.deepEqual(bm.badMode, [{ file: "n.json", mode: "constructor" }]);
  assert.deepEqual(bm.unpaired, [{ study: "T", who: "N", has: "turn" }]);
  const hh = compare([rowOf({ study: "T", who: "H", attempts: h, summary: summarize([]) }), rowOf({ study: "T", who: "H", mode: "front", attempts: attemptSummary([{ outcome: "done", filled: true, seconds: 5 }]), summary: summarize([]) })]);
  assert.deepEqual([hh.modes.turn.filled, hh.modes.turn.filledOf, hh.modes.front.filled, hh.modes.front.filledOf], [1, 2, 1, 1]);
  assert.deepEqual([hh.modes.turn.filledRate, hh.modes.front.filledRate, hh.modes.turn.endings.done], [50, 100, 2], "끝난 종류 done은 2지만 구역 목표 달성은 50%");
  const ii = compare([rowOf({ study: "T", who: "I", attempts: h, summary: summarize([]) }), rowOf({ study: "T", who: "I", mode: "front", attempts: attemptSummary([{ outcome: "done", seconds: 5 }]), summary: summarize([]) })]);
  assert.deepEqual([ii.modes.turn.filled, ii.modes.turn.filledOf], [0, 0], "한쪽에만 filled가 있으면 목표 달성 비교에서 뺀다");
  const noEnd = { ...attemptSummary([{ outcome: "done", seconds: 5 }]) }; delete noEnd.endings;
  const jj = compare([rowOf({ study: "T", who: "J", attempts: h, summary: summarize([]) }), rowOf({ study: "T", who: "J", mode: "front", attempts: noEnd, summary: summarize([]) })]);
  assert.deepEqual([jj.modes.turn.endings, jj.modes.turn.endingsOf], [{ done: 0, time: 0, cut: 0 }, 0], "한쪽에만 끝난 종류가 있으면 빼고, 든 촬영 수를 낸다");
  assert.equal(g.modes.front.endingsOf, 2);
  assert.deepEqual([g.modes.turn.endings, g.modes.front.endings], [{ done: 2, time: 0, cut: 0 }, { done: 0, time: 2, cut: 0 }]);
});

test("front-vs-turn: 한 번 찍기 결과는 빼고 알리며, 먼저 찍은 방식을 시작 시각으로 센다", () => {
  const s = summarize([]);
  const { orders, perPerson, single, unpaired } = compare([
    rowOf({ kind: "repeat", startedAt: "2026-12-11T10:00:00Z", study: "T", who: "A", summary: s }, "a-turn"),
    rowOf({ kind: "repeat", startedAt: "2026-12-11T09:00:00Z", study: "T", who: "A", mode: "front", summary: s }, "a-front"),
    rowOf({ kind: "repeat", startedAt: "2026-12-11T11:00:00Z", study: "T", who: "B", summary: s }, "b-turn"),
    rowOf({ kind: "single", study: "T", who: "B", mode: "front", summary: s }, "b-front-once"),
  ]);
  assert.deepEqual(single, ["b-front-once"]);
  assert.deepEqual(unpaired, [{ study: "T", who: "B", has: "turn" }], "한 번 찍기로는 짝을 채우지 않는다");
  assert.equal(perPerson[0].order, "front-first");
  assert.deepEqual(orders, { frontFirst: 1, turnFirst: 0, unknown: 0 });
  const old = compare([rowOf({ startedAt: 52345.6, study: "T", who: "C", summary: s }), rowOf({ startedAt: "2026-12-11T09:00:00Z", study: "T", who: "C", mode: "front", summary: s })]);
  assert.equal(rowOf({ summary: { meanSeconds: 4 }, tries: [{ outcome: "done", seconds: 9, connectWait: 1 }, { outcome: "failed", seconds: 3, connectWait: 1 }, { outcome: "done", seconds: 11, connectWait: 1 }] }).secondsDone, 10, "끝난 촬영의 시간은 연결 뒤부터 잰 tries로");
  const oldTries = rowOf({ summary: { meanSeconds: 4 }, tries: [{ outcome: "done", seconds: 9 }] });
  assert.deepEqual([oldTries.secondsDone, oldTries.secondsDoneFrom], [4, "firstFrame"], "connectWait가 없는 옛 tries는 권한 대기가 섞여 있어 쓰지 않는다");
  const mixed = compare([rowOf({ study: "T", who: "D", summary: { runs: 2, meanSeconds: 4 } }), rowOf({ study: "T", who: "D", mode: "front", summary: { runs: 2, meanSeconds: 4 }, tries: [{ outcome: "done", seconds: 9, connectWait: 1 }] })]);
  assert.deepEqual(mixed.metrics.secondsDone, { connect: { pairs: 0, turn: null, front: null }, firstFrame: { pairs: 0, turn: null, front: null } }, "시간을 잰 시작점이 다르면 견주지 않는다");
  // 흔들림도 같은 횟수로: 돌리기는 5번째에서만 튐, 정면만은 2번 → 앞 2번끼리 견주면 둘 다 0
  const zRun = (z) => ({ outcome: "done", quality: 0.7, stability: 0.5, seconds: 5, headline: "가", evidence: [], names: {}, parts: { eyeSize: { dir: "high", z } } });
  const e = compare([rowOf({ study: "T", who: "E", summary: summarize([1, 1, 1, 1, 3].map(zRun)) }), rowOf({ study: "T", who: "E", mode: "front", summary: summarize([1, 1].map(zRun)) })]);
  assert.deepEqual([e.metrics.spread.turn, e.metrics.spread.front, e.parts[0].turn], [0, 0, 0], "흔들림은 적은 쪽 횟수로 맞춘다");
  assert.equal(old.perPerson[0].order, null, "날짜가 아닌 시작 시각(고치기 전 결과)으로 순서를 정하지 않는다");
});

test("front-vs-turn: 일치율은 두 방식의 같은 촬영 횟수로 맞추고, 멈춘 시도는 따로 센다", () => {
  const rep = (who, mode, heads, attempts) => rowOf({ kind: "repeat", study: "T", who, mode, attempts, summary: summarize([]), runs: heads.map((h) => ({ headline: h, evidence: [h] })) });
  const a5 = attemptSummary([...[1, 2, 3, 4, 5].map(() => ({ outcome: "done", seconds: 6 })), ...[1, 2, 3].map(() => ({ outcome: "stopped", seconds: 4 }))]);
  const a2 = attemptSummary([1, 2].map(() => ({ outcome: "done", seconds: 6 })));
  // 돌리기는 앞 2번이 같고 뒤에서 갈림, 정면만은 2번만 찍음: 앞 2번끼리 견주면 둘 다 100
  const { metrics, modes } = compare([rep("A", "turn", ["가", "가", "나", "다", "라"], a5), rep("A", "front", ["가", "가"], a2)]);
  assert.deepEqual(metrics.headlineSame, { pairs: 1, turn: 100, front: 100 });
  assert.deepEqual([modes.turn.tried, modes.turn.failed, modes.turn.stopped, modes.turn.stoppedSecondsOf], [8, 0, 3, 0], "멈춘 세 번이 tried의 차이를 설명한다(시간 기준을 모르는 옛 형식이라 멈춘 시간은 더하지 않는다)");
});

test("참가자 기호: 영문·숫자 1~4글자만 받고 자르지 않는다(TEAM1과 TEAM2가 같은 기호가 되지 않게)", () => {
  assert.deepEqual(checkWho("a"), { ok: true, value: "A" });
  assert.deepEqual(checkWho(" b2 "), { ok: true, value: "B2" });
  assert.deepEqual(checkWho(""), { ok: true, value: null });
  for (const bad of ["TEAM1", "홍길동", "A B", "A-1"]) assert.equal(checkWho(bad).ok, false, bad);
  assert.deepEqual(summarize([]).spread, { mean: null, byPart: {}, zs: {} }, "빈 요약도 만들 수 있다(실패만 있는 복사 결과)");
});

test("연속 촬영: 같은 얼굴을 여러 번 찍으면 첫 문장과 근거가 모두 같다고 센다", async () => {
  const sweep = [0, 0, 0, 14, 14, -14, -14];
  const list = Array.from({ length: 600 }, (_, i) => face(sweep[i % sweep.length]));
  const runs = [];
  for (let i = 0; i < 3; i += 1) {
    const engine = createEngine({ content, random: () => 0.42 });
    const finished = await runCamera({ engine, video: fakeVideo(), reader: scenes(list), openStream: fakeCamera().open, now: clock(33), ...quick }).finished;
    const reading = engine.read(finished.measurement);
    runs.push(runOf(finished, reading, engine.answer(reading, "character")));
  }
  const s = summarize(runs);
  assert.equal(s.runs, 3);
  assert.equal(s.headline.times, 3);
  assert.equal(s.headline.sameRate, 100);
  assert.equal(s.evidence.sameRate, 100);
  // 관상가가 실제로 처음 말한 문장(Utterance.lines[0].text)도 남기고 같게 센다
  assert.equal(typeof runs[0].firstLine, "string");
  assert.equal(s.firstLine.sameRate, 100);
  assert.deepEqual(s.opposite, []);
  assert.equal(runs[0].outcome, "done");
  assert.ok(!JSON.stringify(runs).includes("data:image"), "사진은 담지 않는다");
});

test("연속 촬영: 근거 부위가 high와 low로 갈리면 opposite로, 근거로 안 나온 때의 판정도 함께 보인다", () => {
  const run = (headline, evidence, eyeDir) => ({ outcome: "done", quality: 0.7, stability: 0.5, seconds: 5, headline, evidence, names: Object.fromEntries(evidence.map((id) => [id, id])), parts: { eyeSize: { dir: eyeDir, z: eyeDir === "high" ? 0.8 : -0.7 }, noseLength: { dir: "high", z: 1.2 } } });
  const s = summarize([run("가", ["eyeSize", "noseLength"], "high"), run("가", ["noseLength"], "low"), run("나", ["noseLength"], "high")]);
  assert.equal(s.headline.value, "가");
  assert.equal(s.headline.times, 2);
  assert.equal(s.headline.sameRate, 33.3);
  assert.deepEqual(s.opposite, ["eyeSize"]);
  const eye = s.parts.find((p) => p.id === "eyeSize");
  assert.equal(eye.named, 1);
  assert.equal(eye.dirs, "high low high");
  assert.equal(s.parts[0].id, "noseLength");
});

// 고개 보정 확인 기록(tools/pose-summary.mjs, KNOWN_ISSUES 3)

test("고개 보정 기록: 구역마다 보정 전후 평균을 숫자로만 모으고, 측정은 그대로다", async () => {
  const sweep = [0, 0, 0, 14, 14, -14, -14];
  const list = Array.from({ length: 600 }, (_, i) => face(sweep[i % sweep.length]));
  const plain = await runCamera({ engine: createEngine({ content }), video: fakeVideo(), reader: scenes(list), openStream: fakeCamera().open, now: clock(33), ...quick }).finished;
  const zones = poseCollector();
  const seen = [];
  const watched = await runCamera({ engine: createEngine({ content }), video: fakeVideo(), reader: scenes(list), openStream: fakeCamera().open, now: clock(33), inspect: (x) => { seen.push(x); zones.add(x); }, ...quick }).finished;
  assert.deepEqual(watched.measurement.values, plain.measurement.values, "inspect는 측정을 바꾸지 않는다");
  assert.ok(seen.length > 0 && seen.every((x) => x.before && x.frontal && x.values && Number.isFinite(x.pose.yaw)));
  const r = zones.result();
  assert.deepEqual(Object.keys(r).sort(), ["front", "left", "right"]);
  assert.ok(Object.values(r).every((z) => z.n > 0 && Object.keys(z.values).length > 10));
  assert.ok(!/landmark|data:image/.test(JSON.stringify(r)), "얼굴 점과 사진은 담지 않는다");
  // 고개를 14도 돌린 표준 얼굴: 정면으로 돌리면 옆 구역이 정면 구역에 가까워진다
  const s = poseSummary([r, r]);
  assert.equal(s.sides, 4);
  assert.ok(s.stages.frontal < s.stages.before, JSON.stringify(s.stages));
  // 한 단계에만 있는 값은 세지 않는다(같은 장면끼리만 견준다)
  const odd = poseCollector();
  const v = { eyeSize: 19 };
  odd.add({ zone: "front", pose: { yaw: 0, pitch: 0, roll: 0 }, before: { eyeSize: NaN }, frontal: v, values: v });
  odd.add({ zone: "front", pose: { yaw: 0, pitch: 0, roll: 0 }, before: v, frontal: v, values: v });
  odd.add({ zone: "left", pose: { yaw: 14, pitch: 0, roll: 0 }, before: { eyeSize: 21 }, frontal: { eyeSize: 21 }, values: { eyeSize: 21 } });
  const one = odd.result();
  assert.deepEqual([one.front.before.eyeSize, one.front.values.eyeSize], [19, 19]);
  const g = poseSummary([one]).keys.eyeSize;
  assert.ok(g.before === g.frontal && g.frontal === g.values, JSON.stringify(g));
});
