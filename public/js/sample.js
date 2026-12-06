// 샘플 자료. 실제 측정이나 실제 풀이가 아니다. 화면 배치와 '근거를 대는 말투'를 보여 주기 위한 자리 표시용이다.
// 실제 풀이는 src/engine (중간전시에서 옮겨 온 측정과 풀이 코드)에서 나오게 바꾼다.

export const SAMPLE_FACE = [
  { part: "눈 길이", measured: "얼굴 폭의 21%", typical: "19%", note: "긴 편" },
  { part: "광대 너비", measured: "얼굴 길이의 78%", typical: "81%", note: "좁은 편" },
  { part: "코 너비", measured: "얼굴 폭의 26%", typical: "24%", note: "넓은 편" },
  { part: "하정", measured: "얼굴 길이의 42%", typical: "40%", note: "긴 편" },
];

// 답은 '근거(측정한 부위)'를 먼저 대고 풀이를 잇는다: "당신은 A이고 B이라 ~합니다."
export const SAMPLE_ANSWERS = {
  character: { because: ["눈 길이", "광대 너비"], reading: "(샘플) 성격 풀이가 여기에 들어간다" },
  money: { because: ["코 너비"], reading: "(샘플) 재물 풀이가 여기에 들어간다" },
  love: { because: ["눈 길이"], reading: "(샘플) 사랑 풀이가 여기에 들어간다" },
  timing: { because: ["하정"], reading: "(샘플) 시기 풀이가 여기에 들어간다" },
  bond: { because: ["광대 너비", "하정"], reading: "(샘플) 인연 풀이가 여기에 들어간다" },
};

// 받침이 있으면 "이", 없으면 "가"
const subject = (word) => {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  return `${word}${code >= 0 && code <= 11171 && code % 28 !== 0 ? "이" : "가"}`;
};

export function evidenceFor(topic) {
  const answer = SAMPLE_ANSWERS[topic];
  if (!answer) return null;
  const rows = SAMPLE_FACE.filter((f) => answer.because.includes(f.part));
  const because = rows.map((r) => `${subject(r.part)} ${r.note}`).join("이고, ");
  return { rows, sentence: `당신은 ${because}이라, ${answer.reading}` };
}
