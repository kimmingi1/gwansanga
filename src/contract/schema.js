// 공통 데이터 규격 (엔진 ↔ 캐릭터 시스템 ↔ 두 화면).
// 사람이 읽는 설명은 docs/CONTRACT.md. 이 파일과 그 문서는 Claude와 Codex가 함께 쓰는 약속이라,
// 바꿀 때는 둘 다 확인하는 PR로만 바꾼다(AGENTS.md "공유 파일").
//
// 이 파일은 순수한 자바스크립트다. DOM, 카메라, 네트워크를 쓰지 않아 브라우저와 node 양쪽에서 돈다.

/** 규격 이름과 판. 필드를 빼거나 뜻을 바꾸면 판을 올린다. 필드를 더하기만 하면 그대로 둔다. */
export const SCHEMA = {
  frame: "gwansanga.frame/1",
  measurement: "gwansanga.measurement/1",
  reading: "gwansanga.reading/1",
  utterance: "gwansanga.utterance/1",
};

/**
 * 관객이 물을 수 있는 주제. id는 화면과 캐릭터 시스템이 쓰는 이름(public/js/config.js와 같다),
 * engine은 엔진 안쪽(src/engine/talk/spoken.js)의 이름이다. 바깥에서는 id만 쓴다.
 */
export const TOPICS = [
  { id: "character", engine: "self", label: "성격" },
  { id: "money", engine: "work", label: "재물" },
  { id: "love", engine: "love", label: "사랑" },
  { id: "timing", engine: "time", label: "시기" },
  { id: "bond", engine: "bond", label: "인연" },
];
export const TOPIC_IDS = TOPICS.map((t) => t.id);
export const topicById = (id) => TOPICS.find((t) => t.id === id) ?? null;

/** 측정 원천. 3D 스캐너는 자리만 잡아 두었다(docs/CONTRACT.md "3D 스캐너"). */
export const SOURCES = ["camera", "scanner", "sample"];

/** 부위 판정 방향과 측정 신뢰도의 단계. */
export const DIRECTIONS = ["high", "low", "middle"];
export const RELIABILITY = ["high", "medium", "low"];
export const QUALITY = ["good", "fair", "poor"];

/** 촬영 중 프레임을 받지 않은 이유. 캐릭터가 말로 안내할 때 쓴다(대사는 캐릭터 쪽 몫). */
export const FRAME_REASONS = ["none", "dark", "far", "near", "off-center", "yaw", "pitch-up", "pitch-down", "roll", "blink", "smile", "mouth-open", "frown", "bad-input"];
/** 촬영 중 다음에 보여 달라는 방향. null이면 다 모였다. */
export const ZONES = ["front", "left", "right"];

/**
 * 대사 속 강조 표시. 엔진 문장은 ⟦강조할 말⟧과 ⟪부위id|부위 이름⟫을 쓴다.
 * 소리로 읽을 때(TTS, 립싱크)는 plainText()로 표시를 뗀다. 화면은 marked 그대로 받아 꾸밀 수 있다.
 */
export const MARKS = { emphasis: ["⟦", "⟧"], part: ["⟪", "⟫"] };
export function plainText(marked) {
  return String(marked)
    .replace(/⟪[^|⟫]*\|([^⟫]*)⟫/g, "$1")
    .replace(/[⟦⟧⟪⟫]/g, "");
}

// ---------- 가벼운 검사 ----------
// 받은 자료가 규격에 맞는지 본다. 맞으면 빈 배열, 아니면 문제 목록을 돌려준다(던지지 않는다).

const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const isStr = (v) => typeof v === "string" && v.length > 0;
const in01 = (v) => isNum(v) && v >= 0 && v <= 1;

function check(problems, ok, what) {
  if (!ok) problems.push(what);
}

export function validateMeasurement(m) {
  const p = [];
  check(p, m?.schema === SCHEMA.measurement, "schema");
  check(p, isStr(m?.id), "id");
  check(p, SOURCES.includes(m?.source), "source");
  check(p, isNum(m?.takenAt), "takenAt");
  check(p, Number.isInteger(m?.frames) && m.frames >= 0, "frames");
  check(p, m?.values && typeof m.values === "object" && Object.values(m.values).every((v) => v === null || isNum(v)), "values");
  check(p, in01(m?.quality?.score) && QUALITY.includes(m?.quality?.level) && Array.isArray(m?.quality?.reasons), "quality");
  check(p, isStr(m?.calibrationVersion), "calibrationVersion");
  return p;
}

export function validatePart(part) {
  const p = [];
  check(p, isStr(part?.id), "id");
  check(p, isStr(part?.part), "part");
  check(p, isStr(part?.key), "key");
  check(p, isNum(part?.value), "value");
  check(p, isStr(part?.display) && isStr(part?.typical), "display/typical");
  check(p, isNum(part?.z), "z");
  check(p, DIRECTIONS.includes(part?.dir), "dir");
  check(p, isStr(part?.name), "name");
  check(p, RELIABILITY.includes(part?.reliability), "reliability");
  check(p, in01(part?.confidence), "confidence");
  check(p, typeof part?.nearBoundary === "boolean", "nearBoundary");
  check(p, typeof part?.sentence === "string", "sentence");
  // 말로 하는 근거 한 줄: 있으면 글자이고 수치(숫자)가 없어야 한다(DECISIONS 7)
  check(p, part?.spoken === undefined || (isStr(part.spoken) && !/[0-9]/.test(part.spoken)), "spoken");
  check(p, Array.isArray(part?.draw), "draw");
  return p;
}

export function validateReading(r) {
  const p = [];
  check(p, r?.schema === SCHEMA.reading, "schema");
  check(p, isStr(r?.measurementId), "measurementId");
  check(p, isStr(r?.headline), "headline");
  check(p, Array.isArray(r?.parts) && r.parts.length > 0, "parts");
  for (const part of r?.parts ?? []) for (const q of validatePart(part)) p.push(`parts.${part?.id}.${q}`);
  const ids = new Set((r?.parts ?? []).map((x) => x.id));
  check(p, Array.isArray(r?.top) && r.top.every((id) => ids.has(id)), "top");
  check(p, in01(r?.confidence), "confidence");
  return p;
}

export function validateUtterance(u, reading = null) {
  const p = [];
  check(p, u?.schema === SCHEMA.utterance, "schema");
  check(p, isStr(u?.id), "id");
  check(p, TOPIC_IDS.includes(u?.topic), "topic");
  check(p, Array.isArray(u?.lines) && u.lines.length > 0, "lines");
  const ids = reading ? new Set(reading.parts.map((x) => x.id)) : null;
  (u?.lines ?? []).forEach((line, i) => {
    check(p, isStr(line?.text) && !/[⟦⟧⟪⟫]/.test(line.text), `lines.${i}.text`);
    check(p, isStr(line?.marked), `lines.${i}.marked`);
    check(p, Array.isArray(line?.evidence) && (!ids || line.evidence.every((id) => ids.has(id))), `lines.${i}.evidence`);
  });
  check(p, isStr(u?.speech) && !/[⟦⟧⟪⟫]/.test(u.speech), "speech");
  check(p, Array.isArray(u?.evidence) && (!ids || u.evidence.every((id) => ids.has(id))), "evidence");
  check(p, u?.exhausted === undefined || (typeof u.exhausted === "boolean" && (!u.exhausted || u.evidence?.length === 0)), "exhausted");
  return p;
}
