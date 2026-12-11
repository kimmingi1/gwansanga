// 공통 인터페이스(src/engine/api.js)와 데이터·이벤트 규격(src/contract) 시험.
// 카메라 없이 표준 얼굴(canonical face)을 돌려 만든 가짜 MediaPipe 랜드마크로 측정부터 답까지 한 바퀴 돈다.
//   node --test tests/contract.test.mjs

import test from "node:test";
import assert from "node:assert/strict";
import { createEngine, loadPartsContent, CALIBRATION_VERSION, prepareCamera, runCamera, cameraDelegate } from "../src/engine/api.js";
import * as cameraRunner from "../src/engine/camera-runner.js";
import { canonicalPoints } from "../src/engine/pose.js";
import { computeFrontFeatures, LANDMARK } from "../src/engine/features.js";
import { CALIBRATION } from "../src/engine/calibration.js";
import { TOPICS as SCREEN_TOPICS } from "../public/js/config.js";
import { TOPICS, TOPIC_IDS, plainText, validateMeasurement, validateReading, validateUtterance } from "../src/contract/schema.js";
import { MESSAGES, message, validateMessage } from "../src/contract/events.js";

const W = 1280, H = 720, PX = 18; // 화면 크기와 1cm당 화소: 얼굴이 화면 높이의 절반쯤
const rad = (d) => (d * Math.PI) / 180;
const yawR = (p, a) => ({ x: p.x * Math.cos(a) - p.z * Math.sin(a), y: p.y, z: p.x * Math.sin(a) + p.z * Math.cos(a) });
const pitchR = (p, a) => ({ x: p.x, y: p.y * Math.cos(a) + p.z * Math.sin(a), z: -p.y * Math.sin(a) + p.z * Math.cos(a) });

/** 표준 얼굴을 고개 돌린 채로 화면 가운데 두고, MediaPipe처럼 0..1로 정규화한 랜드마크 468개. */
function landmarksAt(yaw, pitch = 0) {
  const pts = canonicalPoints(PX);
  const list = Array.from({ length: 468 }, () => ({ x: 0.5, y: 0.5, z: 0 }));
  for (const [name, index] of Object.entries(LANDMARK)) {
    const q = pitchR(yawR(pts[name], rad(yaw)), rad(pitch));
    list[index] = { x: (q.x + W / 2) / W, y: (q.y + H / 2) / H, z: q.z / W };
  }
  return list;
}

const content = await loadPartsContent();
const fixed = () => 0.42; // 문장 고르기를 고정해 시험이 매번 같게

/** 정면, 왼쪽, 오른쪽을 번갈아 보며 다 될 때까지 프레임을 넣는다. */
function measureCanonical(engine) {
  const m = engine.startMeasurement({ source: "camera" });
  const sweep = [0, 0, 0, 14, 14, -14, -14];
  let t = 0;
  for (let i = 0; i < 600 && !m.done; i += 1) m.addFrame({ landmarks: landmarksAt(sweep[i % sweep.length]), width: W, height: H, t: (t += 33) });
  return m;
}

test("화면과 엔진의 주제 id가 같다", () => {
  assert.deepEqual(TOPIC_IDS, SCREEN_TOPICS.map((t) => t.id));
  assert.deepEqual(TOPICS.map((t) => t.label), SCREEN_TOPICS.map((t) => t.label));
});

test("강조 표시를 떼면 소리로 읽을 글만 남는다", () => {
  assert.equal(plainText("⟪jaw|꽤 넓은 턱⟫에서 ⟦끈기⟧가 보여요."), "꽤 넓은 턱에서 끈기가 보여요.");
});

test("inspect(시험용)는 받아들인 장면마다 보정 전후 값을 주고, 측정은 바꾸지 않는다", () => {
  const seen = [];
  const m = createEngine({ content }).startMeasurement({ source: "camera", inspect: (x) => seen.push(x) });
  const sweep = [0, 0, 0, 14, 14, -14, -14];
  let t = 0;
  for (let i = 0; i < 600 && !m.done; i += 1) m.addFrame({ landmarks: landmarksAt(sweep[i % sweep.length]), width: W, height: H, t: (t += 33) });
  assert.equal(seen.length, m.frames);
  for (const x of seen) {
    assert.ok(["front", "left", "right", null].includes(x.zone));
    assert.ok(["yaw", "pitch", "roll"].every((k) => Number.isFinite(x.pose[k])));
    assert.ok(Number.isFinite(x.before.eyeSize) && Number.isFinite(x.frontal.eyeSize) && Number.isFinite(x.values.eyeSize));
  }
  assert.deepEqual(m.finish().values, measureCanonical(createEngine({ content })).finish().values);
  // 콜백이 받은 값을 고치거나 지워도 측정은 그대로다
  const meddled = createEngine({ content }).startMeasurement({ source: "camera", inspect: (x) => { for (const k of Object.keys(x.values)) x.values[k] = 999; delete x.frontal.eyeSize; } });
  t = 0;
  for (let i = 0; i < 600 && !meddled.done; i += 1) meddled.addFrame({ landmarks: landmarksAt(sweep[i % sweep.length]), width: W, height: H, t: (t += 33) });
  assert.deepEqual(meddled.finish().values, measureCanonical(createEngine({ content })).finish().values);
  // 콜백이 오류를 내도 장면은 받아들여지고 측정은 그대로다
  const warn = console.warn; console.warn = () => {};
  try {
    const broken = createEngine({ content }).startMeasurement({ source: "camera", inspect: () => { throw new Error("시험"); } });
    t = 0;
    for (let i = 0; i < 600 && !broken.done; i += 1) assert.equal(broken.addFrame({ landmarks: landmarksAt(sweep[i % sweep.length]), width: W, height: H, t: (t += 33) }).ok, true);
    assert.deepEqual(broken.finish().values, measureCanonical(createEngine({ content })).finish().values);
  } finally { console.warn = warn; }
});

test("얼굴이 없거나 잘못된 입력은 받지 않고 이유를 알려 준다", () => {
  const m = createEngine({ content }).startMeasurement();
  assert.equal(m.addFrame({ landmarks: null, width: W, height: H }).reason, "none");
  assert.equal(m.addFrame({ landmarks: [], width: W, height: H }).reason, "bad-input");
  assert.equal(m.addFrame({ landmarks: landmarksAt(0), width: 0, height: H }).reason, "bad-input");
  assert.equal(m.frames, 0);
});

test("얼굴이 없고 화면이 어두우면 dark라고 알린다", () => {
  const m = createEngine({ content }).startMeasurement();
  assert.equal(m.addFrame({ landmarks: null, width: W, height: H, light: 20 }).reason, "dark");
  assert.equal(m.addFrame({ landmarks: null, width: W, height: H, light: 200 }).reason, "none");
});

test("relax를 켜면 잘 안 모일 때 조건을 늦추고 그 단계를 측정 결과에 남긴다", () => {
  const m = createEngine({ content }).startMeasurement({ relax: true });
  assert.equal(m.tier, 0);
  for (let i = 0; i < 200; i += 1) m.addFrame({ landmarks: landmarksAt(40), width: W, height: H, t: i * 250 }); // 50초 동안 고개를 너무 돌림
  assert.equal(m.tier, 2);
  assert.equal(m.finish().context.captureTier, 2);
  assert.equal(createEngine({ content }).startMeasurement().finish().context.captureTier, 0);
});

test("세로 화면(휴대폰)에서도 얼굴 크기를 짧은 변에 견주어 같은 얼굴을 같게 판정한다", () => {
  // 같은 얼굴(1cm당 같은 화소)을 가로 1280x720과 세로 720x1280 화면 가운데에 둔다
  const at = (w, h) => landmarksAt(0).map((p) => ({ x: (p.x * W - W / 2 + w / 2) / w, y: (p.y * H - H / 2 + h / 2) / h, z: (p.z * W) / w }));
  const strict = { minFaceFill: 0.36, maxFaceFill: 0.55 };
  const wide = createEngine({ content }).startMeasurement({ options: strict }).addFrame({ landmarks: at(1280, 720), width: 1280, height: 720, t: 0 });
  const tall = createEngine({ content }).startMeasurement({ options: strict }).addFrame({ landmarks: at(720, 1280), width: 720, height: 1280, t: 0 });
  assert.equal(wide.ok, true);
  assert.equal(tall.ok, true, `세로 화면에서 거절: ${tall.reason}`);
});

test("고개를 너무 돌린 프레임은 이유와 함께 거절한다", () => {
  const r = createEngine({ content }).startMeasurement().addFrame({ landmarks: landmarksAt(40), width: W, height: H });
  assert.equal(r.ok, false);
  assert.equal(r.reason, "yaw");
});

test("측정: 정면과 좌우를 보면 끝나고, 결과가 규격에 맞고, 값이 표준 얼굴과 맞는다", () => {
  const engine = createEngine({ content, random: fixed });
  const m = measureCanonical(engine);
  assert.ok(m.done, `끝나지 않음: progress ${m.progress}, frames ${m.frames}`);
  const measurement = m.finish();
  assert.deepEqual(validateMeasurement(measurement), []);
  assert.equal(measurement.calibrationVersion, CALIBRATION_VERSION);
  assert.equal(measurement.quality.level, "good", JSON.stringify(measurement.quality));
  const truth = computeFrontFeatures(canonicalPoints(PX));
  for (const key of ["noseWidth", "eyeSize", "jawCheek", "lowerThird"]) {
    assert.ok(Math.abs(measurement.values[key] - truth[key]) < 0.05 * Math.abs(truth[key]), `${key} ${measurement.values[key]} vs ${truth[key]}`);
  }
  // 측정 결과는 창 사이로 보낼 수 있어야 한다(BroadcastChannel은 구조화 복제)
  assert.deepEqual(JSON.parse(JSON.stringify(measurement)).values, measurement.values);
});

test("풀이: 규격에 맞고, 부위마다 값·보통값·방향·신뢰도가 있다", () => {
  const engine = createEngine({ content, random: fixed });
  const reading = engine.read(measureCanonical(engine).finish(), { age: 30 });
  assert.deepEqual(validateReading(reading), []);
  assert.ok(reading.top.length >= 1 && reading.top.length <= 3);
  for (const p of reading.parts) assert.ok(p.confidence <= 1 && p.confidence >= 0);
  // 경계 근처 부위는 신뢰도가 낮다
  for (const p of reading.parts.filter((x) => x.nearBoundary)) {
    const same = reading.parts.find((x) => !x.nearBoundary && x.reliability === p.reliability);
    if (same) assert.ok(p.confidence < same.confidence, `${p.id} ${p.confidence} vs ${same.id} ${same.confidence}`);
  }
});

test("답: 다섯 주제 모두 규격에 맞고, 표시가 없는 말과 근거 부위를 준다", () => {
  const engine = createEngine({ content, random: fixed });
  const reading = engine.read(measureCanonical(engine).finish(), { age: 30 });
  let withEvidence = 0;
  for (const topic of TOPIC_IDS) {
    const u = engine.answer(reading, topic);
    assert.deepEqual(validateUtterance(u, reading), [], topic);
    assert.ok(!u.speech.includes("\u0001") && !u.speech.includes("손님님"), u.speech);
    if (u.evidence.length) withEvidence += 1;
  }
  assert.ok(withEvidence >= 1, "어느 답도 근거 부위를 대지 않음");
});

test("같은 주제를 두 번 물어도 답마다 id가 다르다", () => {
  const engine = createEngine({ content, random: fixed });
  const reading = engine.read(measureCanonical(engine).finish());
  const a = engine.answer(reading, "money");
  const b = engine.answer(reading, "money");
  assert.ok(a.id && b.id && a.id !== b.id, `${a.id} ${b.id}`);
  assert.ok(a.id.includes(reading.measurementId));
});

test("근거 부위는 문장에서 ⟦⟧로 표시된 부위 이름에서만 나온다", () => {
  const engine = createEngine({ content, random: fixed });
  const reading = engine.read(measureCanonical(engine).finish(), { age: 30 });
  const nameOf = new Map(reading.parts.map((p) => [p.id, [p.name, p.name.replace(/^(?:살짝|꽤) /, "")]]));
  for (const topic of TOPIC_IDS) {
    for (const line of engine.answer(reading, topic).lines) {
      const tokens = [...line.marked.matchAll(/⟦([^⟧]+)⟧/g)].map((m) => m[1].replace(/^(?:살짝|꽤) /, ""));
      for (const id of line.evidence) assert.ok(nameOf.get(id).some((n) => tokens.includes(n)), `${topic}: ${id} 표시 없음 | ${line.marked}`);
      const named = reading.parts.filter((p) => nameOf.get(p.id).some((n) => tokens.includes(n))).map((p) => p.id);
      assert.deepEqual([...line.evidence].sort(), [...new Set(named)].sort(), `${topic}: ${line.marked}`);
    }
  }
});

test("다른 창에서 받은 풀이(복제본)로도 답을 만든다", () => {
  const engine = createEngine({ content, random: fixed });
  const copy = JSON.parse(JSON.stringify(engine.read(measureCanonical(engine).finish())));
  const u = engine.answer(copy, "character");
  assert.deepEqual(validateUtterance(u, copy), []);
});

/** 여러 부위가 두드러지는 얼굴의 풀이(기준값에서 2.2단계씩 이쪽저쪽으로). */
function distinctReading(engine) {
  const sign = [1, -1, 1, 1, -1, 1, -1, -1];
  const values = Object.fromEntries(Object.entries(CALIBRATION).map(([k, c], i) => [k, c.center + sign[i % 8] * 2.2 * c.scale]));
  return engine.read({ id: "m-distinct", values, quality: { score: 0.8 } });
}

test("부위마다 말로 하는 근거 한 줄(spoken)이 있고 수치가 없다", () => {
  const engine = createEngine({ content, random: fixed });
  for (const reading of [engine.read(measureCanonical(engine).finish()), distinctReading(engine)]) {
    assert.deepEqual(validateReading(reading), []);
    for (const p of reading.parts) {
      assert.equal(typeof p.spoken, "string", p.id);
      assert.ok(!/[0-9]/.test(p.spoken), `${p.id}: ${p.spoken}`);
      assert.ok(!/[()]/.test(p.spoken), `괄호는 소리로 읽기 어렵다: ${p.spoken}`);
      assert.ok(p.spoken.includes(p.name.replace(/\s*\([^)]*\)/g, "").replace(/(넓|좁)음$/, "")), `부위 이름을 말한다: ${p.spoken}`);
    }
  }
  assert.deepEqual(validateReading({ ...distinctReading(engine), parts: [{ ...distinctReading(engine).parts[0], spoken: "83%야" }] }).filter((x) => x.endsWith("spoken")).length, 1, "수치가 든 spoken은 검사에 걸린다");
});

test("이어 묻기: exclude로 이미 말한 근거를 빼고, 남은 게 없으면 exhausted", () => {
  const engine = createEngine({ content, random: fixed });
  const reading = distinctReading(engine);
  for (const topic of TOPIC_IDS) {
    const first = engine.answer(reading, topic);
    assert.equal(first.exhausted, false, "exclude가 없으면 늘 false");
    let said = [...first.evidence];
    let last = first;
    for (let k = 0; k < 30 && !last.exhausted; k += 1) {
      last = engine.answer(reading, topic, { exclude: said });
      assert.deepEqual(validateUtterance(last, reading), [], topic);
      assert.ok(!last.evidence.some((id) => said.includes(id)), `${topic}: 뺀 부위를 다시 말하지 않는다 ${last.evidence}`);
      said = [...said, ...last.evidence];
    }
    assert.equal(last.exhausted, true, `${topic}: 결국 말할 부위가 남지 않는다`);
    assert.deepEqual(last.evidence, []);
    assert.ok(last.lines.length > 0 && last.speech.length > 0, "그래도 말은 한다");
  }
  // 모르는 id는 무시하고, 목록이 아니면 거절한다
  assert.equal(engine.answer(reading, "money", { exclude: ["nothing"] }).exhausted, false);
  assert.throws(() => engine.answer(reading, "money", { exclude: "eyeSize" }), /exclude/);
  // exhausted가 참인데 근거가 있으면 검사에 걸린다
  const u = engine.answer(reading, "money");
  assert.deepEqual(validateUtterance({ ...u, exhausted: true }, reading), ["exhausted"]);
});

test("모르는 주제는 거절한다", () => {
  const engine = createEngine({ content, random: fixed });
  const reading = engine.read(measureCanonical(engine).finish());
  assert.throws(() => engine.answer(reading, "self"), /알 수 없는 주제/);
});

test("3D 스캐너 자리: 계산된 값으로도 측정과 풀이가 된다", () => {
  const engine = createEngine({ content, random: fixed });
  const m = engine.startMeasurement({ source: "scanner" });
  const values = computeFrontFeatures(canonicalPoints(PX));
  for (let i = 0; i < 60; i += 1) m.addValues({ values, pose: { yaw: [0, 14, -14][i % 3], pitch: 0, roll: 0 }, t: i * 33 });
  const measurement = m.finish();
  assert.deepEqual(validateMeasurement(measurement), []);
  assert.equal(measurement.source, "scanner");
  assert.deepEqual(validateReading(engine.read(measurement)), []);
});

test("이벤트: 지금 쓰는 세 메시지는 모양 그대로 통과한다", () => {
  assert.deepEqual(validateMessage({ type: "hello" }), []);
  assert.deepEqual(validateMessage({ type: "state", snapshot: { state: "idle" } }), []);
  assert.deepEqual(validateMessage({ type: "event", event: "reset", data: {} }), []);
});

test("이벤트: 새 메시지는 만든 그대로 통과하고, 틀린 것은 걸린다", () => {
  const engine = createEngine({ content, random: fixed });
  const measurement = measureCanonical(engine).finish();
  const reading = engine.read(measurement);
  const utterance = engine.answer(reading, "money");
  const answerId = utterance.id;
  const good = [
    message("sync", { snapshot: { state: "answering", topic: "money" }, reading, answer: { utterance, index: 1 } }),
    message("rendered", { what: "reading", measurementId: reading.measurementId }),
    message("measure.progress", { progress: 0.4, nextZone: "left", reason: null }),
    message("measure.result", { measurement }),
    message("reading", { reading }),
    message("answer.start", { answerId, utterance }),
    message("speech.line", { answerId, topic: "money", index: 0 }),
    message("answer.end", { answerId, topic: "money", outcome: "done" }),
    message("focus", { partIds: utterance.lines[0].evidence }),
  ];
  for (const msg of good) assert.deepEqual(validateMessage(msg), [], msg.type);
  assert.deepEqual(new Set(good.map((m) => m.type)), new Set(Object.keys(MESSAGES).filter((t) => !["hello", "state", "event"].includes(t))));
  assert.ok(good.every((m, i) => i === 0 || m.seq > good[i - 1].seq), "seq가 늘어나야 함");
  assert.deepEqual(validateMessage({ type: "what" }), ["type"]);
  assert.deepEqual(validateMessage(message("speech.line", { answerId, topic: "self", index: 0 })), ["topic"]);
  assert.deepEqual(validateMessage(message("measure.progress", { progress: 2, nextZone: "up", reason: "x" })), ["progress", "nextZone", "reason"]);
  assert.throws(() => message("nope"));
});

test("이벤트: 답 메시지는 answerId가 있어야 하고, 끝난 사유를 구분한다", () => {
  const engine = createEngine({ content, random: fixed });
  const utterance = engine.answer(engine.read(measureCanonical(engine).finish()), "love");
  assert.deepEqual(validateMessage(message("speech.line", { topic: "love", index: 0 })), ["answerId"]);
  assert.deepEqual(validateMessage(message("answer.start", { answerId: "다른 id", utterance })), ["answerId"]);
  for (const outcome of ["done", "interrupted", "error"]) assert.deepEqual(validateMessage(message("answer.end", { answerId: utterance.id, topic: "love", outcome })), [], outcome);
  assert.deepEqual(validateMessage(message("answer.end", { answerId: utterance.id, topic: "love", outcome: "finished" })), ["outcome"]);
  assert.deepEqual(validateMessage(message("answer.end", { answerId: utterance.id, topic: "love" })), ["outcome"]);
});

test("이벤트: sync는 아무것도 없을 때(null)와 첫 줄 전(-1)도 받는다", () => {
  const engine = createEngine({ content, random: fixed });
  const reading = engine.read(measureCanonical(engine).finish());
  const utterance = engine.answer(reading, "timing");
  assert.deepEqual(validateMessage(message("sync", { snapshot: { state: "idle" }, reading: null, answer: null })), []);
  assert.deepEqual(validateMessage(message("sync", { snapshot: { state: "answering" }, reading, answer: { utterance, index: -1 } })), []);
  assert.deepEqual(validateMessage(message("sync", { snapshot: { state: "answering" }, reading, answer: { utterance, index: utterance.lines.length } })), ["answer.index"]);
  assert.deepEqual(validateMessage(message("rendered", { what: "table", measurementId: "" })), ["what", "measurementId"]);
});

test("카메라 실행기는 api.js에서 가져온다(화면 쪽은 엔진 안쪽 파일을 직접 import하지 않는다)", () => {
  assert.equal(prepareCamera, cameraRunner.prepareCamera);
  assert.equal(runCamera, cameraRunner.runCamera);
  assert.equal(cameraDelegate, cameraRunner.cameraDelegate);
  assert.equal(cameraDelegate(), null); // node에서는 모델을 읽지 않았다
});
