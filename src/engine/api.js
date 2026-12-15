// 관상 엔진의 공통 입구. 캐릭터 시스템과 두 화면은 엔진 안쪽 파일을 직접 부르지 말고 이 파일만 쓴다.
// 주고받는 자료의 모양은 src/contract/schema.js와 docs/CONTRACT.md에 있다.
//
//   const engine = createEngine({ content: await loadPartsContent() });
//   const m = engine.startMeasurement({ source: "camera" });
//   m.addFrame({ landmarks, width, height, t, blend })   // MediaPipe 결과를 프레임마다
//   if (m.done) { const measurement = m.finish(); ... }
//   const reading = engine.read(measurement, { age: 30 });
//   const utterance = engine.answer(reading, "money");     // 캐릭터가 말할 줄들과 근거 부위
//
// 이 파일은 DOM, 카메라, 마이크를 쓰지 않는다. 그래서 node에서도 시험할 수 있다. 카메라 열기와 MediaPipe 실행은
// 카메라 실행기(src/engine/camera-runner.js)가 하고, 프레임마다 여기 addFrame을 부른다. 화면 쪽은 카메라 실행기도
// 이 파일에서 가져다 쓴다(아래 다시 내보냄, 브라우저에서만 돈다):
//   import { prepareCamera, runCamera } from "../../src/engine/api.js";

import { getPoints, computeFrontFeatures, vertical } from "./features.js";
import { estimatePose, frontalizePoints } from "./pose.js";
import { applyPoseResidual, POSE_RESIDUAL } from "./residual.js";
import { CALIBRATION, RELIABILITY_WEIGHT, formatValue } from "./calibration.js";
import { StableCapture, relaxer, tierOptions } from "./capture.js";
import { readParts, PART_RULES } from "./parts.js";
import { readingFor, answer as speak } from "./talk/spoken.js";
import { SCHEMA, SOURCES, topicById, plainText } from "../contract/schema.js";

export { prepareCamera, runCamera, cameraDelegate } from "./camera-runner.js";

/** 기준값의 판. 기준값(calibration.js)을 다시 계산하면 바꾼다. 전시 중에는 고정한다(KNOWN_ISSUES 4). */
export const CALIBRATION_VERSION = "sang-48e91cd/2026-11-30";

/** 부위 카드와 원문 풀이(parts.json). 브라우저와 node 양쪽에서 읽힌다. */
export async function loadPartsContent() {
  const mod = await import("./parts.json", { with: { type: "json" } });
  return mod.default;
}

// ARTIFICIAL: 측정 품질 점수의 비중과 단계 경계. 전시 데이터로 다시 정한다.
const QUALITY_WEIGHTS = { stability: 0.5, weight: 0.25, turn: 0.25 };
const QUALITY_LEVELS = { good: 0.75, fair: 0.45 };
// ARTIFICIAL: 판정 경계(PART_RULES.sideAt)에서 이만큼 가까우면 "경계 근처"로 본다(KNOWN_ISSUES 1).
const BOUNDARY_BAND = 0.15;
// ARTIFICIAL: 경계 근처 부위의 신뢰도를 이만큼 낮춘다.
const BOUNDARY_PENALTY = 0.6;
// ARTIFICIAL: 얼굴을 못 찾았을 때 화면 평균 밝기(0..255)가 이보다 낮으면 "dark"로 알린다(capture-room.js와 같은 값).
const DARK = 60;

const finite = Number.isFinite;
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const BARE = /^(?:살짝|꽤) /;
const ADDRESS_TOKEN = "\u0001";

// 기준값은 바꿔 끼우지 않는다. 풀이 문장(talk/spoken.js의 readingFor)이 늘 calibration.js의 값을 쓰므로,
// 여기서만 다른 값을 쓰면 부위 이름과 문장이 어긋난다. 기준값을 바꿀 때는 calibration.js와 CALIBRATION_VERSION을 고친다.
const calibration = CALIBRATION;

/** 안쪽 풀이에서 keep을 통과한 부위만 남긴 것. 말투 주머니(bags)는 원래 것과 함께 쓴다. */
function withoutParts(engineReading, keep) {
  const bags = (engineReading.bags ??= {});
  return {
    ...engineReading,
    bags,
    read: engineReading.read.filter(keep),
    reasons: engineReading.reasons.filter(keep),
    said: engineReading.said.filter(keep),
    order: Object.fromEntries(Object.entries(engineReading.order).map(([k, list]) => [k, list.filter(keep)])),
  };
}

/**
 * 부위 하나를 말로 하는 근거 한 줄(수치 없음, 관상가 말투). Reading.parts[].sentence에는 잰 수치가 들어 있어 음성 합성에
 * 보내면 안 되므로(DECISIONS 7) 말로는 이것을 쓴다. 이름의 괄호 풀이("(상정)")는 소리로 읽기 어려워 뗀다.
 * ARTIFICIAL: 말틀은 Claude가 정한 것(DECISIONS 1의 반말).
 */
export function spokenOf(card) {
  const say = (s) => s.replace(/\s*\([^)]*\)/g, "").trim();
  const part = say(card.part);
  const name = say(card.name);
  // "눈썹과 눈 사이가 넓음"처럼 "~음"으로 끝나는 이름은 문장으로 바꾼다
  const clause = /넓음$/.test(name) ? name.replace(/넓음$/, "넓어") : /좁음$/.test(name) ? name.replace(/좁음$/, "좁아") : `${name}${hasFinal(name) ? "이야" : "야"}`;
  const looked = `${part}${hasFinal(part) ? "을" : "를"} 재 보니 ${clause}.`;
  return card.dir === "middle" ? `${looked} 여느 사람들과 크게 다르지 않아.` : looked;
}
const hasFinal = (word) => { const code = word.charCodeAt(word.length - 1) - 0xac00; return code >= 0 && code <= 11171 && code % 28 !== 0; };

export function createEngine({ content, random = Math.random, now = Date.now, address = "손님" } = {}) {
  if (!content?.cards) throw new Error("createEngine: parts.json 내용(content)이 필요합니다. loadPartsContent()로 읽으세요.");
  const inside = new WeakMap(); // 공개 Reading → 엔진 안쪽 풀이(답을 만들 때 다시 씀)
  let count = 0;
  let answers = 0;

  /**
   * relax: 촬영이 잘 안 모이면 조건을 스스로 늦춘다(capture.js RELAX, 중간전시 촬영과 같다). 카메라 실행기가 켠다.
   * 늦춘 단계는 session.tier(0, 1, 2)와 Measurement.context.captureTier에 남는다.
   * inspect: 시험용(KNOWN_ISSUES 3). 받아들인 카메라 장면마다 { zone, pose, before, frontal, values }를 받는다.
   * before는 고개 보정 없이 잰 비율, frontal은 점을 정면으로 돌린 뒤, values는 남은 치우침까지 고친 값(쓰이는 값).
   * 측정에는 아무 영향이 없다. 전시 화면은 쓰지 않는다.
   */
  function startMeasurement({ source = "camera", options = {}, relax = false, inspect = null } = {}) {
    if (!SOURCES.includes(source)) throw new Error(`알 수 없는 측정 원천: ${source}`);
    const capture = new StableCapture(options);
    const relaxTick = relax ? relaxer() : null;
    let tier = 0;
    const startedAt = now();
    let lastT = null;
    let lastReason = null;

    const report = (ok, reason) => {
      lastReason = reason;
      return { ok, reason, progress: capture.progress, nextZone: capture.zoneTimedOut ? null : capture.nextZone, done: capture.isDone(calibration) };
    };

    return {
      /**
       * 카메라 한 프레임. landmarks는 MediaPipe FaceLandmarker의 faceLandmarks[0](0..1 정규화, 468개 이상),
       * 얼굴이 없으면 null. blend는 faceBlendshapes를 {이름: 점수}로 바꾼 것(없어도 된다).
       */
      addFrame({ landmarks, width, height, t = now(), blend = {}, light } = {}) {
        if (landmarks === null || landmarks === undefined) return report(false, finite(light) && light < DARK ? "dark" : "none");
        if (!Array.isArray(landmarks) || landmarks.length < 468 || !(width > 0) || !(height > 0)) return report(false, "bad-input");
        const raw = getPoints(landmarks, width, height);
        const pose = estimatePose(raw);
        const frontal = computeFrontFeatures(frontalizePoints(raw, pose));
        const values = applyPoseResidual(frontal, pose);
        // 얼굴 크기는 화면의 짧은 변에 견준다. 가로 화면(카메라, 노트북)에서는 높이라 중간전시와 같고, 세로로 든
        // 휴대폰에서는 폭이다. 높이에 견주면 세로 화면에서 얼굴이 작게 나와 늘 "far"가 된다(2026-12-06 휴대폰 시험).
        const faceFill = vertical(raw.meshTop, raw.chin) / Math.min(width, height);
        const centerOffset = Math.abs(raw.noseTip.x / width - 0.5);
        if (relaxTick) {
          const next = relaxTick(t, capture.added);
          if (next > tier) { tier = next; Object.assign(capture.options, tierOptions(tier)); }
        }
        const verdict = capture.assess({ pose, blend, faceFill, centerOffset });
        if (!verdict.ok) return report(false, verdict.reason ?? "none");
        const fix = Object.fromEntries(Object.keys(POSE_RESIDUAL).filter((k) => finite(frontal[k]) && finite(values[k])).map((k) => [k, frontal[k] - values[k]]));
        capture.add(values, verdict.weight, pose, t, faceFill, fix);
        // 복사본을 넘긴다: capture가 values를 그대로 들고 있어서, 콜백이 고쳐도 측정이 바뀌지 않게.
        // 시험용 콜백이 오류를 내도 촬영은 이어 간다(콘솔에만 남긴다)
        if (inspect) {
          try { inspect({ zone: capture.zoneOf(pose.yaw), pose: { ...pose }, before: computeFrontFeatures(raw), frontal: { ...frontal }, values: { ...values } }); }
          catch (error) { console.warn("inspect 오류(촬영은 계속):", error); }
        }
        lastT = t;
        return report(true, null);
      },
      /**
       * 이미 계산된 비율 값 한 묶음(3D 스캐너, 샘플, 시험용). pose는 그때의 고개 각도(도).
       * 스캐너가 붙으면 이 길로 들어오게 한다(docs/CONTRACT.md "3D 스캐너").
       */
      addValues({ values, pose = { yaw: 0, pitch: 0, roll: 0 }, weight = 1, t = now() } = {}) {
        if (!values || typeof values !== "object") return report(false, "bad-input");
        capture.add(values, weight, pose, t);
        lastT = t;
        return report(true, null);
      },
      get progress() { return capture.progress; },
      get nextZone() { return capture.zoneTimedOut ? null : capture.nextZone; },
      get done() { return capture.isDone(calibration); },
      get lastReason() { return lastReason; },
      get frames() { return capture.frames.length; },
      /** 조건을 늦춘 단계: 0(처음), 1(잘 안 모임), 2(마지막). relax를 켰을 때만 오른다. */
      get tier() { return tier; },
      /** 지금까지 모은 것으로 측정 결과를 만든다. 다 모이기 전에 불러도 된다(품질이 낮게 나온다). */
      finish() {
        const snap = capture.snapshot(calibration);
        const values = Object.fromEntries(Object.entries(snap.values).map(([k, v]) => [k, finite(v) ? v : null]));
        const zonesHave = Object.entries(capture.options.zones).filter(([n, z]) => (snap.zones[n] ?? 0) >= z.frames).length;
        // 품질의 방향 점수는 qualityTurnZones(기본: 설정된 구역 수) 중 몇 방향을 채웠나. 정면 고정(FRONT_ONLY)은 3으로 두어
        // 고개 돌리기와 같은 척도로 본다: 정면만 채우면 1/3이고 no-turn이 남는다(이슈 #35, #36 리뷰)
        const turn = Math.min(1, zonesHave / (capture.options.qualityTurnZones ?? Object.keys(capture.options.zones).length));
        const weight = clamp01(capture.totalWeight / capture.options.targetWeight);
        const score = clamp01(QUALITY_WEIGHTS.stability * snap.stability + QUALITY_WEIGHTS.weight * weight + QUALITY_WEIGHTS.turn * turn);
        const reasons = [];
        if (snap.frames < capture.options.minFrames) reasons.push("few-frames");
        if (snap.stability < 0.5) reasons.push("unstable");
        if (turn < 1) reasons.push("no-turn");
        count += 1;
        return {
          schema: SCHEMA.measurement,
          id: `m-${startedAt.toString(36)}-${count}`,
          source,
          takenAt: startedAt,
          durationMs: lastT === null ? 0 : Math.max(0, lastT - (capture.startedAt ?? lastT)),
          frames: snap.frames,
          values,
          coverage: snap.coverage,
          zones: snap.zones,
          context: { ...snap.context, captureTier: tier },
          quality: { score, level: score >= QUALITY_LEVELS.good ? "good" : score >= QUALITY_LEVELS.fair ? "fair" : "poor", stability: snap.stability, reasons },
          calibrationVersion: CALIBRATION_VERSION,
        };
      },
    };
  }

  /** 측정 결과로 풀이를 만든다. age는 나이대(20, 30, 40, 50) 또는 null. */
  function read(measurement, { age = null } = {}) {
    const values = Object.fromEntries(Object.entries(measurement.values).filter(([, v]) => finite(v)));
    const quality = measurement.quality?.score ?? 0;
    const cards = readParts(values, content, calibration);
    const parts = cards.all.map((card) => partOf(card, values, quality));
    const engineReading = readingFor(values, age, content, random);
    const reading = {
      schema: SCHEMA.reading,
      measurementId: measurement.id,
      calibrationVersion: CALIBRATION_VERSION,
      age,
      headline: engineReading.headline,
      who: engineReading.who,
      parts,
      top: cards.top.map((c) => c.id),
      confidence: quality,
      values: measurement.values,
    };
    inside.set(reading, engineReading);
    return reading;
  }

  function partOf(card, values, quality) {
    const c = calibration[card.key];
    const nearBoundary = Math.abs(Math.abs(card.z) - PART_RULES.sideAt) < BOUNDARY_BAND;
    const confidence = clamp01(RELIABILITY_WEIGHT[card.reliability] * quality * (nearBoundary ? BOUNDARY_PENALTY : 1));
    return {
      id: card.id,
      part: card.part,
      key: card.key,
      label: c?.label ?? card.key,
      value: values[card.key],
      unit: c?.unit ?? "",
      display: formatValue(card.key, values[card.key], calibration),
      typical: formatValue(card.key, c?.center, calibration),
      z: card.z,
      dir: card.dir,
      name: card.name,
      reliability: card.reliability,
      confidence,
      nearBoundary,
      sentence: card.mine,
      spoken: spokenOf(card),
      gist: card.gist,
      readings: card.readings,
      draw: card.draw,
    };
  }

  /**
   * 한 주제의 답. topic은 schema.js TOPICS의 id(character, money, love, timing, bond).
   * exclude: 이미 말한 근거 부위 id 목록(앞선 답의 evidence). 그 부위는 이 답에서 말하지 않는다. 말할 부위가 하나도 남지
   * 않으면 부위 없이 하는 말(얼굴에 두드러진 곳이 없을 때와 같은 말)로 답하고 exhausted를 true로 둔다. 모르는 id는 무시한다.
   */
  function answer(reading, topic, { exclude = [] } = {}) {
    if (!Array.isArray(exclude) || !exclude.every((id) => typeof id === "string")) throw new Error("answer: exclude는 부위 id 목록이어야 합니다");
    const t = topicById(topic);
    if (!t) throw new Error(`알 수 없는 주제: ${topic}`);
    let engineReading = inside.get(reading);
    if (!engineReading) {
      // 다른 창에서 받은 Reading처럼 안쪽 풀이가 없으면 같은 값으로 다시 만든다(문장 표현은 달라질 수 있다).
      const values = Object.fromEntries(Object.entries(reading.values ?? {}).filter(([, v]) => finite(v)));
      engineReading = readingFor(values, reading.age ?? null, content, random);
      inside.set(reading, engineReading);
    }
    // 뺄 부위: id를 이름으로 바꿔(강도 말 "살짝", "꽤"는 떼고) 안쪽 풀이의 부위 목록에서 걸러 낸다. 말투를 고르는 주머니(bags)는
    // 원래 풀이와 함께 써서, 이어 묻더라도 같은 말틀이 되풀이되지 않게 한다
    const skip = new Set(reading.parts.filter((p) => exclude.includes(p.id)).map((p) => p.name.replace(BARE, "")));
    const keep = (p) => !skip.has(p.name.replace(BARE, ""));
    const source = skip.size ? withoutParts(engineReading, keep) : engineReading;
    const { lines, memo } = speak(source, t.engine, ADDRESS_TOKEN, random);
    // 근거 부위: 문장 안의 강조 표시(⟦…⟧) 가운데 부위 이름과 꼭 같은 것만 센다. 엔진은 부위를 말할 때
    // 늘 그 이름을 ⟦⟧로 감싼다(spoken.js의 seen, bareName). 글 전체에서 부분 문자열을 찾으면 성향 말 속에
    // 부위 이름이 섞여도 근거로 잡히므로 쓰지 않는다. 부위를 말하지 않는 줄은 근거가 빈 배열이다.
    const byName = new Map();
    for (const p of reading.parts) for (const n of [p.name, p.name.replace(BARE, "")]) if (!byName.has(n)) byName.set(n, p.id);
    const evidenceOf = (marked) => [...new Set([...marked.matchAll(/⟦([^⟧]+)⟧/g)].map((m) => byName.get(m[1].replace(BARE, "")) ?? byName.get(m[1])).filter(Boolean))];
    const out = lines.map((line) => {
      // 말투(spoken.js FRAMES)는 "OO님은"으로 부른다. "OO님"을 통째로 address(기본 "손님")로 바꿔 "손님은"이 되게 한다.
      const marked = line.replaceAll(`${ADDRESS_TOKEN}님`, address).replaceAll(ADDRESS_TOKEN, address);
      return { text: plainText(marked), marked, evidence: evidenceOf(marked) };
    });
    answers += 1;
    return {
      schema: SCHEMA.utterance,
      id: `a-${reading.measurementId}-${answers}`,
      topic: t.id,
      label: t.label,
      measurementId: reading.measurementId,
      lines: out,
      speech: out.map((l) => l.text).join(" "),
      evidence: [...new Set(out.flatMap((l) => l.evidence))],
      memo: memo.map((m) => plainText(m)),
      exhausted: skip.size > 0 && !out.some((l) => l.evidence.length),
    };
  }

  return { startMeasurement, read, answer, calibrationVersion: CALIBRATION_VERSION };
}
