// 부스 전체에서 쓰는 값. ARTIFICIAL 표시는 근거 없이 우리가 정한 값이라, 시험하며 바꾼다.
// (중간전시 저장소의 표기 습관을 그대로 이어 간다.)

export const CHANNEL = "gwansanga";

export const TIMING = {
  // ARTIFICIAL: 말을 걸고 나서 촬영으로 넘어가기까지 (ms)
  greetingMs: 6000,
  // ARTIFICIAL: 촬영이 이 시간을 넘기면 지금까지 모은 것으로 끝낸다 (ms). 중간전시 값(40000)을 그대로 가져옴.
  measureHardLimitMs: 40000,
  // ARTIFICIAL: 질문이 이 시간 동안 없으면 마무리로 넘어간다 (ms)
  qaSilenceMs: 25000,
  // ARTIFICIAL: 마무리 인사를 보여 주는 시간 (ms)
  closingMs: 8000,
  // ARTIFICIAL: 카메라 앞에서 얼굴이 이 시간 동안 사라지면 떠난 것으로 본다 (ms)
  absentMs: 5000,
};

// 관객이 물어볼 수 있는 질문 주제. 중간전시의 다섯 질문과 같다.
export const TOPICS = [
  { id: "character", label: "성격" },
  { id: "money", label: "재물" },
  { id: "love", label: "사랑" },
  { id: "timing", label: "시기" },
  { id: "bond", label: "인연" },
];
