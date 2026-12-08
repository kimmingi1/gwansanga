// 풀이 경로: 관객이 실제로 듣는 답(Utterance)을 줄마다, 그 줄이 근거로 댄 부위의 잰 값과 함께 펼친다(KNOWN_ISSUES 5).
// 확인용 화면이 관객이 듣는 것과 다른 틀을 보여 주지 않게, Reading과 Utterance만으로 만든다(엔진 안쪽을 다시 계산하지 않는다).
//   const reading = engine.read(measurement);
//   const path = readingPath(reading, engine.answer(reading, "character"));

const round = (v, n = 2) => (Number.isFinite(v) ? Math.round(v * 10 ** n) / 10 ** n : null);

/** 부위 하나: 이름, 판정에 쓴 비율, 잰 값과 보통 값, 몇 단계 떨어졌나, 방향, 신뢰도, 경계 근처인가. */
function partOf(byId, id) {
  const p = byId.get(id);
  if (!p) return { id, missing: true }; // 근거 id가 Reading.parts에 없음(있으면 안 된다)
  return {
    id, part: p.part, name: p.name, label: p.label, value: p.display, typical: p.typical,
    z: round(p.z), dir: p.dir, confidence: round(p.confidence), nearBoundary: Boolean(p.nearBoundary),
  };
}

/** Reading과 그 Reading으로 만든 Utterance 하나 → { headline, top, topic, label, lines: [{ n, text, evidence: [부위] }] }. */
export function readingPath(reading, answer) {
  if (answer.measurementId !== reading.measurementId) throw new Error("readingPath: 다른 측정의 답입니다.");
  const byId = new Map(reading.parts.map((p) => [p.id, p]));
  return {
    headline: reading.headline,
    confidence: round(reading.confidence),
    top: reading.top.map((id) => partOf(byId, id)),
    topic: answer.topic,
    label: answer.label,
    lines: answer.lines.map((line, i) => ({ n: i + 1, text: line.text, evidence: line.evidence.map((id) => partOf(byId, id)) })),
  };
}

/** 부위 하나를 한 줄 글로: "턱(꽤 넓고 각진 턱) 턱 너비 / 광대 너비 83.2% (보통 80.0%, +2.1단계, 신뢰 0.75, 경계 근처)". */
export function partText(p) {
  if (p.missing) return `${p.id}(Reading에 없음)`;
  const z = p.z === null ? "" : `, ${p.z >= 0 ? "+" : ""}${p.z}단계`;
  return `${p.part}(${p.name}) ${p.label} ${p.value} (보통 ${p.typical}${z}, 신뢰 ${p.confidence}${p.nearBoundary ? ", 경계 근처" : ""})`;
}
