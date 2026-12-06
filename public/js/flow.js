// 체험의 흐름: 상태 일곱 개와 그 사이의 이동.
// 화면 코드와 섞이지 않게 순수한 함수로만 두었다. node로도 시험할 수 있다.
//
//  idle ─ personEntered ─▶ greeting ─ greetingDone ─▶ measuring ─ measureDone ─▶ analyzing
//    ▲                         ▲                         │ measureFailed             │ analysisShown
//    │                         └─────────────────────────┘                           ▼
//    │                                             answering ◀─ questionAsked ─ qa ─ silence ─▶ closing
//    │                                                │ answerDone ─▶ qa                          │
//    └──────────────────────────── reset ◀────────────┴───────────────────────────────────────────┘
//  (어느 상태에서든 personLeft: idle로, reset: idle로)

export const STATES = ["idle", "greeting", "measuring", "analyzing", "qa", "answering", "closing"];

export const EVENTS = [
  "personEntered", // 부스 안에 사람이 들어와 얼굴이 보임
  "greetingDone", // 말 걸기가 끝남
  "measureDone", // 촬영이 충분히 끝남
  "measureFailed", // 촬영 실패 (얼굴이 안 보임 등) → 다시 말 걸기
  "analysisShown", // 분석 결과를 오른쪽 화면에 다 보여 줌
  "questionAsked", // 마이크로 질문이 들어옴 (data.topic)
  "answerDone", // 풀이 설명이 끝남
  "silence", // 질문이 한동안 없음
  "personLeft", // 사람이 떠남
  "reset", // 처음으로
];

const TABLE = {
  idle: { personEntered: "greeting" },
  greeting: { greetingDone: "measuring", personLeft: "idle" },
  measuring: { measureDone: "analyzing", measureFailed: "greeting", personLeft: "idle" },
  analyzing: { analysisShown: "qa", personLeft: "idle" },
  qa: { questionAsked: "answering", silence: "closing", personLeft: "idle" },
  answering: { answerDone: "qa", personLeft: "idle" },
  closing: { reset: "idle", personLeft: "idle" },
};

/** 이동할 수 없는 사건은 무시하고 지금 상태를 돌려준다. */
export function transition(state, event) {
  if (event === "reset") return "idle";
  return TABLE[state]?.[event] ?? state;
}

/** 지금 상태에서 일어날 수 있는 사건 목록 (시험용 버튼에 쓴다). */
export function allowedEvents(state) {
  return [...Object.keys(TABLE[state] ?? {}), "reset"].filter((e, i, a) => a.indexOf(e) === i);
}
