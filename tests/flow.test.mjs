// node tests/flow.test.mjs
import assert from "node:assert/strict";
import { STATES, EVENTS, transition, allowedEvents } from "../public/js/flow.js";

let n = 0;
const ok = (name, fn) => { fn(); n += 1; console.log("ok -", name); };

ok("한 바퀴: 들어옴 → 말 걸기 → 촬영 → 분석 → 질문 → 풀이 → 질문 → 마무리 → 처음", () => {
  let s = "idle";
  for (const [event, expect] of [
    ["personEntered", "greeting"], ["greetingDone", "measuring"], ["measureDone", "analyzing"],
    ["analysisShown", "qa"], ["questionAsked", "answering"], ["answerDone", "qa"],
    ["silence", "closing"], ["reset", "idle"],
  ]) { s = transition(s, event); assert.equal(s, expect, event); }
});

ok("촬영 실패는 다시 말 걸기로 돌아간다", () => assert.equal(transition("measuring", "measureFailed"), "greeting"));

ok("어느 상태에서든 떠나면 처음으로 (대기와 마무리 포함)", () => {
  for (const s of STATES) assert.equal(transition(s, "personLeft"), "idle", s);
});

ok("reset은 어느 상태에서든 처음으로", () => {
  for (const s of STATES) assert.equal(transition(s, "reset"), "idle", s);
});

ok("할 수 없는 사건은 무시한다 (질문이 촬영 중에 들어와도 상태가 안 바뀜)", () => {
  assert.equal(transition("measuring", "questionAsked"), "measuring");
  assert.equal(transition("idle", "answerDone"), "idle");
  assert.equal(transition("closing", "personEntered"), "closing");
  assert.equal(transition("qa", "nonsense"), "qa");
});

ok("모든 상태는 처음으로 돌아갈 길이 있다 (갇힌 상태 없음)", () => {
  for (const s of STATES) {
    const seen = new Set([s]); const q = [s];
    while (q.length) { const cur = q.shift(); for (const e of EVENTS) { const nx = transition(cur, e); if (!seen.has(nx)) { seen.add(nx); q.push(nx); } } }
    assert.ok(seen.has("idle"), s);
  }
});

ok("allowedEvents는 reset을 항상 포함하고 중복이 없다", () => {
  for (const s of STATES) { const a = allowedEvents(s); assert.ok(a.includes("reset")); assert.equal(new Set(a).size, a.length); }
});

console.log(`\n${n}개 통과`);
