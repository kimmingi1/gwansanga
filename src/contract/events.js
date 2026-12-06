// 두 화면(캐릭터, 분석) 사이에 오가는 메시지 규격. 통로는 public/js/bus.js(BroadcastChannel)다.
// 사람이 읽는 설명과 순서도는 docs/CONTRACT.md "이벤트". 공유 파일이라 바꿀 때는 둘 다 확인한다.
//
// 원칙
// - 상태는 캐릭터 화면(host)만 쥔다. 분석 화면은 받아서 그리기만 하고, 사건은 'event'로 host에 부탁한다.
// - 지금 있는 세 메시지(hello, state, event)는 모양을 바꾸지 않는다(tests/sync.e2e.mjs가 그대로 돈다).
// - 새 메시지는 모두 type, seq, at을 가진다. 받는 쪽은 모르는 type을 무시한다.

import { TOPIC_IDS, ZONES, FRAME_REASONS, validateMeasurement, validateReading, validateUtterance } from "./schema.js";

export const EVENTS_VERSION = 1;

/**
 * type → { from: 보내는 쪽, desc: 뜻, payload: 필드 이름 목록 }
 * from: "character"(host가 있는 창), "analysis", "any"
 */
export const MESSAGES = {
  // ----- 지금 있는 것 (그대로) -----
  hello: { from: "analysis", desc: "분석 화면이 열림. host는 state를 다시 보낸다.", payload: [] },
  state: { from: "character", desc: "체험 상태가 바뀜(public/js/flow.js의 일곱 단계).", payload: ["snapshot"] },
  event: { from: "any", desc: "host에게 사건을 부탁(시험용 버튼, 터치 질문 등). host가 처리한 뒤 state로 돌아온다.", payload: ["event", "data"] },

  // ----- 측정 (measuring 단계) -----
  "measure.progress": { from: "character", desc: "촬영 진행. 분석 화면은 진행 막대와 '살피는 부위'를 그린다.", payload: ["progress", "nextZone", "reason"] },
  "measure.result": { from: "character", desc: "촬영이 끝나고 측정 결과가 나옴. 직후 host가 measureDone을 일으킨다.", payload: ["measurement"] },

  // ----- 풀이 (analyzing, answering 단계) -----
  reading: { from: "character", desc: "관상 풀이 결과. 분석 화면의 부위 표와 얼굴 그림이 이것으로 그려진다.", payload: ["reading"] },
  "answer.start": { from: "character", desc: "한 주제의 답을 말하기 시작. 분석 화면은 질문과 근거 부위를 보여 준다.", payload: ["utterance"] },
  "speech.line": { from: "character", desc: "몇 번째 줄을 말하는 중인지. 분석 화면은 그 줄의 근거 부위를 밝힌다(립싱크와 맞춤).", payload: ["topic", "index"] },
  "answer.end": { from: "character", desc: "답을 다 말함. 직후 host가 answerDone을 일으킨다.", payload: ["topic"] },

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

/** 받은 메시지가 규격에 맞는지. 맞으면 빈 배열. 지금 있는 세 메시지는 v, seq, at이 없어도 된다. */
export function validateMessage(msg) {
  const p = [];
  const spec = MESSAGES[msg?.type];
  if (!spec) return ["type"];
  for (const field of spec.payload) if (!(field in msg)) p.push(field);
  if (p.length) return p;
  switch (msg.type) {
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
      break;
    case "speech.line":
      if (!TOPIC_IDS.includes(msg.topic)) p.push("topic");
      if (!(Number.isInteger(msg.index) && msg.index >= 0)) p.push("index");
      break;
    case "answer.end":
      if (!TOPIC_IDS.includes(msg.topic)) p.push("topic");
      break;
    case "focus":
      if (!Array.isArray(msg.partIds)) p.push("partIds");
      break;
  }
  return p;
}
