// 캐릭터가 하는 말. 지금은 자리 표시용 임시 문장이다.
// 말투(무당 할머니)와 문장은 확정 전이다. docs/DECISIONS.md의 '캐릭터' 항목을 먼저 정한다.

export const LINES = {
  idle: "(커튼 안쪽, 조용히 기다리는 중)",
  greeting: "어서 와. 이리 편히 앉아 봐. 얼굴 좀 찬찬히 살펴볼게.",
  measuring: "먼저 정면을 보면 돼. 그다음엔 양옆도 천천히 살펴볼게.",
  analyzing: "얼굴을 다 살펴봤어. 어떤 부분을 봤는지 오른쪽 화면에 띄워뒀어.",
  qa: "성격이나 재물운, 뭐가 궁금해? 하나 골라도 좋아.",
  answering: "어디 보자. 내가 살펴본 것부터 이야기해 볼게.",
  closing: "오늘은 여기까지야. 와 줘서 고마워.",
};

// 홀로그램 신령 시안(avatar=hologram)의 대사. 적지 않은 것은 위와 같다. 인사말은 2026-12-12 사람이 들어 보고 골랐다.
export const SPIRIT_LINES = {
  ...LINES,
  idle: "궁금한 게 있으면, 이리 와서 앉아 봐.",
  greeting: "왔구나. 기다리고 있었어. 이리 편히 앉아 봐. 얼굴 좀 찬찬히 살펴볼게.",
};

export const STATE_LABEL = {
  idle: "대기",
  greeting: "말 걸기",
  measuring: "촬영",
  analyzing: "분석 보여 주기",
  qa: "질문 받기",
  answering: "풀이하기",
  closing: "마무리",
};
