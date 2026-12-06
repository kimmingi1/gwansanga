// 캐릭터가 하는 말. 지금은 자리 표시용 임시 문장이다.
// 말투(무당 할머니)와 문장은 확정 전이다. docs/DECISIONS.md의 '캐릭터' 항목을 먼저 정한다.

export const LINES = {
  idle: "(커튼 안쪽, 조용히 기다리는 중)",
  greeting: "어서 오게나. 거기 앉아 보거라. 얼굴 좀 보자꾸나.",
  measuring: "가만히 있어 보거라. 정면을 보고, 천천히 고개를 돌려 보거라.",
  analyzing: "자, 네 얼굴이 이렇게 보이는구나. 오른쪽 화면을 보거라.",
  qa: "궁금한 게 있으면 물어보거라. 성격이든, 재물이든.",
  answering: "그래, 그건 말이다…",
  closing: "오늘은 여기까지다. 몸 건강히 지내거라.",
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
