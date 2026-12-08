// 풀이 경로(tools/reading-path.mjs) 시험: 관객이 듣는 답의 줄과 근거가 그대로 펼쳐지는가(KNOWN_ISSUES 5).
//   node --test tests/reading-path.test.mjs

import test from "node:test";
import assert from "node:assert/strict";
import { createEngine, loadPartsContent } from "../src/engine/api.js";
import { canonicalPoints } from "../src/engine/pose.js";
import { computeFrontFeatures } from "../src/engine/features.js";
import { TOPIC_IDS } from "../src/contract/schema.js";
import { readingPath, partText } from "../tools/reading-path.mjs";

const content = await loadPartsContent();
const fixed = () => 0.42;

/** 보통 얼굴에서 값 몇 개를 밀어 두드러진 부위가 생기게 한다. */
function readingOf(engine, push = 1.25) {
  const m = engine.startMeasurement({ source: "sample" });
  const values = computeFrontFeatures(canonicalPoints(18));
  const keys = Object.keys(values).filter((k) => Number.isFinite(values[k]));
  for (const k of keys.slice(0, 6)) values[k] *= push;
  for (let i = 0; i < 60; i += 1) m.addValues({ values, pose: { yaw: [0, 14, -14][i % 3], pitch: 0, roll: 0 }, t: i * 33 });
  return engine.read(m.finish());
}

test("다섯 주제 모두: 줄과 말이 답 그대로이고, 근거 부위는 모두 Reading에 있다", () => {
  const engine = createEngine({ content, random: fixed });
  const reading = readingOf(engine);
  let named = 0;
  for (const topic of TOPIC_IDS) {
    const answer = engine.answer(reading, topic);
    const path = readingPath(reading, answer);
    assert.equal(path.headline, reading.headline);
    assert.equal(path.topic, topic);
    assert.deepEqual(path.lines.map((l) => l.text), answer.lines.map((l) => l.text));
    assert.deepEqual(path.lines.map((l) => l.evidence.map((p) => p.id)), answer.lines.map((l) => l.evidence));
    for (const line of path.lines) for (const p of line.evidence) {
      assert.ok(!p.missing, `${topic} ${line.n}번째 줄의 근거 ${p.id}가 Reading에 없음`);
      const part = reading.parts.find((x) => x.id === p.id);
      assert.equal(p.value, part.display);
      assert.equal(p.dir, part.dir);
      named += 1;
    }
  }
  assert.ok(named > 0, "근거를 댄 줄이 하나는 있어야 시험이 뜻이 있다");
  assert.equal(readingPath(reading, engine.answer(reading, "character")).top.length, reading.top.length);
});

test("다른 측정의 답을 섞으면 거절한다", () => {
  const engine = createEngine({ content, random: fixed });
  const a = readingOf(engine);
  const b = readingOf(engine, 0.8);
  assert.throws(() => readingPath(a, engine.answer(b, "love")), /다른 측정/);
});

test("partText: 잰 값, 보통 값, 단계, 경계 근처를 한 줄로", () => {
  const text = partText({ id: "jaw", part: "턱", name: "꽤 넓고 각진 턱", label: "턱 너비 / 광대 너비", value: "83.2%", typical: "80.0%", z: 2.1, dir: "high", confidence: 0.75, nearBoundary: true });
  assert.equal(text, "턱(꽤 넓고 각진 턱) 턱 너비 / 광대 너비 83.2% (보통 80.0%, +2.1단계, 신뢰 0.75, 경계 근처)");
  assert.equal(partText({ id: "x", missing: true }), "x(Reading에 없음)");
});
