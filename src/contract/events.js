// 두 화면(캐릭터, 분석) 사이에 오가는 메시지 규격. 통로는 public/js/bus.js(BroadcastChannel)다.
// 사람이 읽는 설명과 순서도는 docs/CONTRACT.md "이벤트". 공유 파일이라 바꿀 때는 둘 다 확인한다.
//
// 원칙
// - 상태는 캐릭터 화면(host)만 쥔다. 분석 화면은 받아서 그리기만 하고, 사건은 'event'로 host에 부탁한다.
// - 지금 있는 세 메시지(hello, state, event)는 모양을 바꾸지 않는다(tests/sync.e2e.mjs가 그대로 돈다).
// - 새 메시지는 모두 type, seq, at을 가진다. 받는 쪽은 모르는 type을 무시한다.

import { TOPIC_IDS, ZONES, FRAME_REASONS, validateMeasurement, validateReading, validateUtterance } from "./schema.js";

export const EVENTS_VERSION = 1;

/** 답이 끝난 사유. done: 끝까지 말함, interrupted: 도중에 멈춤(새 질문, 떠남 등), error: 음성 합성·재생 실패. */
export const ANSWER_OUTCOMES = ["done", "interrupted", "error"];

/**
 * type → { from: 보내는 쪽, desc: 뜻, payload: 필드 이름 목록 }
 * from: "character"(host가 있는 창), "analysis", "any"
 */
export const MESSAGES = {
  // ----- 지금 있는 것 (그대로) -----
  hello: { from: "analysis", desc: "분석 화면이 열림. host는 state를 다시 보내고 이어서 sync를 보낸다.", payload: [] },
  state: { from: "character", desc: "체험 상태가 바뀜(public/js/flow.js의 일곱 단계).", payload: ["snapshot"] },
  event: { from: "any", desc: "host에게 사건을 부탁(시험용 버튼, 터치 질문 등). host가 처리한 뒤 state로 돌아온다.", payload: ["event", "data"] },

  // ----- 복원과 확인 -----
  sync: { from: "character", desc: "hello에 대한 답. 분석 화면이 지금 모습을 한 번에 되살린다(새로 열림, 새로 고침).", payload: ["snapshot", "reading", "answer"] },
  rendered: { from: "analysis", desc: "분석 화면이 풀이를 다 그렸다. host는 이것을 받고 analysisShown을 일으킨다.", payload: ["what", "measurementId"] },

  // ----- 측정 (measuring 단계) -----
  "measure.progress": { from: "character", desc: "촬영 진행. 분석 화면은 진행 막대와 '살피는 부위'를 그린다.", payload: ["progress", "nextZone", "reason"] },
  "measure.result": { from: "character", desc: "촬영이 끝나고 측정 결과가 나옴. 직후 host가 measureDone을 일으킨다.", payload: ["measurement"] },

  // ----- 풀이 (analyzing, answering 단계) -----
  reading: { from: "character", desc: "관상 풀이 결과. 분석 화면의 부위 표와 얼굴 그림이 이것으로 그려진다.", payload: ["reading"] },
  "answer.start": { from: "character", desc: "한 답을 말하기 시작. answerId는 utterance.id와 같다.", payload: ["answerId", "utterance"] },
  "speech.line": { from: "character", desc: "그 답의 몇 번째 줄을 말하기 시작했는지. 분석 화면은 그 줄의 근거 부위를 밝힌다(빈 배열이면 강조를 끈다).", payload: ["answerId", "topic", "index"] },
  "answer.end": { from: "character", desc: "답이 끝남. outcome으로 사유를 구분한다. 직후 host가 answerDone을 일으킨다(사람이 떠났으면 personLeft).", payload: ["answerId", "topic", "outcome"] },

  // ----- 화면 꾸밈 -----
  focus: { from: "any", desc: "부위를 강조(분석 화면이 그림에서 밝힘). 빈 배열이면 강조를 끈다.", payload: ["partIds"] },
};

let seq = 0;
/** 새 메시지를 만든다. type, seq, at을 붙인다. */
export function message(type, payload = {}) {
  if (!MESSAGES[type]) throw new Error(`알 수 없는 메시지: ${type}`);
  seq += 1;
  return { type, v: EVENTS_VERSION, seq, at: Date.now(), ...payload };
}

const isStr = (v) => typeof v === "string" && v.length > 0;

/** 받은 메시지가 규격에 맞는지. 맞으면 빈 배열. 지금 있는 세 메시지는 v, seq, at이 없어도 된다. */
export function validateMessage(msg) {
  const p = [];
  const spec = MESSAGES[msg?.type];
  if (!spec) return ["type"];
  for (const field of spec.payload) if (!(field in msg)) p.push(field);
  if (p.length) return p;
  switch (msg.type) {
    case "sync":
      if (!msg.snapshot || typeof msg.snapshot.state !== "string") p.push("snapshot");
      if (msg.reading !== null) p.push(...validateReading(msg.reading).map((x) => `reading.${x}`));
      if (msg.answer !== null) {
        p.push(...validateUtterance(msg.answer?.utterance).map((x) => `answer.utterance.${x}`));
        const n = msg.answer?.utterance?.lines?.length ?? 0;
        // index: 지금 말하는 줄. 아직 첫 줄 전이면 -1
        if (!(Number.isInteger(msg.answer?.index) && msg.answer.index >= -1 && msg.answer.index < n)) p.push("answer.index");
      }
      break;
    case "rendered":
      if (msg.what !== "reading") p.push("what");
      if (!isStr(msg.measurementId)) p.push("measurementId");
      break;
    case "measure.progress":
      if (!(msg.progress >= 0 && msg.progress <= 1)) p.push("progress");
      if (!(msg.nextZone === null || ZONES.includes(msg.nextZone))) p.push("nextZone");
      if (!(msg.reason === null || FRAME_REASONS.includes(msg.reason))) p.push("reason");
      break;
    case "measure.result":
      p.push(...validateMeasurement(msg.measurement).map((x) => `measurement.${x}`));
      break;
    case "reading":
      p.push(...validateReading(msg.reading).map((x) => `reading.${x}`));
      break;
    case "answer.start":
      p.push(...validateUtterance(msg.utterance).map((x) => `utterance.${x}`));
      if (!isStr(msg.answerId) || msg.answerId !== msg.utterance?.id) p.push("answerId");
      break;
    case "speech.line":
      if (!isStr(msg.answerId)) p.push("answerId");
      if (!TOPIC_IDS.includes(msg.topic)) p.push("topic");
      if (!(Number.isInteger(msg.index) && msg.index >= 0)) p.push("index");
      break;
    case "answer.end":
      if (!isStr(msg.answerId)) p.push("answerId");
      if (!TOPIC_IDS.includes(msg.topic)) p.push("topic");
      if (!ANSWER_OUTCOMES.includes(msg.outcome)) p.push("outcome");
      break;
    case "focus":
      if (!Array.isArray(msg.partIds)) p.push("partIds");
      break;
  }
  return p;
}
