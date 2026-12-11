// 정면 고정 대 고개 돌리기(이슈 #35): 카메라 시험 페이지 "연속 촬영"의 "결과 복사"를 방식별로 견준다.
//   node tools/front-vs-turn.mjs <결과.json> [<결과.json> ...]
// 파일마다 한 참가자(who: 이름 대신 기호)의 한 방식(mode: "turn" | "front")이다. 짝은 같은 실험(study)의 같은 참가자끼리 짓는다.
// 같은 참가자가 두 방식을 모두 찍은 것만 짝지어 견준다: 참가자 구성이 다르면 그 차이가 방식의 효과처럼 보이므로.
// 짝이 없거나(한 방식만 있음) 같은 참가자·방식이 두 번 들어온 파일은 견주지 않고 따로 알린다.
// 견주는 것: 다시 찍었을 때 첫 문장과 근거가 같은 몫(%), 부위 값(z)의 흔들림(단계 단위, 작을수록 좋다),
// 같은 부위가 high와 low로 갈린 것(판정 반전: 다시 찍을 때 판정이 뒤집힘. 어느 쪽이 맞는지는 모른다), 실패와 다시 찍기, 끝난 촬영의 시간과 실패까지 포함한 시간(초).
// 흔들림과 시간은 참가자마다 두 방식 모두에 있는 값(공통 부위, 양쪽 시도 기록)만으로 견준다.
// 사진이나 영상은 받지 않는다.

import { readFileSync } from "node:fs";
import { sameRate, sdOf, checkStudy, checkWho, attemptSummary } from "./repeat-summary.mjs";

const round = (v, n = 2) => (Number.isFinite(v) ? Math.round(v * 10 ** n) / 10 ** n : null);
/** 두 값이 모두 숫자일 때만 b - a, 아니면 null(없는 값을 0으로 빼지 않게). */
const diffOf = (a, b, n = 2) => (Number.isFinite(a) && Number.isFinite(b) ? round(b - a, n) : null);
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);

const DONE = new Set(["done", "time", "cut"]);
const doneSeconds = (tries) => {
  if (!Array.isArray(tries)) return null;
  const xs = tries.filter((t) => DONE.has(t.outcome) && Number.isFinite(t.seconds)).map((t) => t.seconds);
  return xs.length ? round(mean(xs), 1) : null;
};

/** 결과 복사 하나 → 견줄 숫자. mode가 없으면(이슈 #35 전의 기록) 고개 돌리기로 본다. */
export function rowOf(report, file = "") {
  const s = report.summary ?? {};
  // 시도 목록이 있으면 집계는 늘 그 목록에서 다시 낸다(파일의 attempts는 readRows에서 이것과 맞는지만 본다). 파일의 집계에서
  // 빠진 필드(stoppedAfterStart 등) 때문에 그 참가자가 지표에서 빠지지 않게(#36 리뷰)
  const a = Array.isArray(report.tries) && report.tries.length ? attemptSummary(report.tries) : report.attempts ?? null;
  // 시도마다의 시간을 카메라 연결 뒤부터 쟀나(모든 tries에 connectWait가 있음)
  const fromConnect = Array.isArray(report.tries) && report.tries.length > 0 && report.tries.every((t) => t && Number.isFinite(t.connectWait));
  return {
    file,
    who: report.who ?? null,
    study: report.study ?? null, // 비교 실험 기호. 짝짓기는 실험과 참가자 기호를 함께 본다
    // 연속 촬영("repeat")만 견준다. 한 번 찍기("single")는 시간과 흔들림의 뜻이 달라 뺀다. 옛 결과는 kind가 없어 연속 촬영으로 본다
    kind: report.kind ?? "repeat",
    // 연속 촬영을 시작한 시각(ISO 문자열). 고치기 전 결과에는 페이지 기준 경과 시간(숫자)이 들어간 것이 있어, 날짜가 아니면 버린다
    startedAt: typeof report.startedAt === "string" && Number.isFinite(Date.parse(report.startedAt)) ? report.startedAt : null,
    mode: report.mode ?? "turn",
    // 요약을 만들지 못한 부분 결과(partial)는 summary.runs가 없다: 촬영 목록의 길이로
    runs: s.runs ?? (Array.isArray(report.runs) ? report.runs.length : 0),
    partial: report.partial ?? null,
    headlineSame: s.headline?.sameRate ?? null,
    evidenceSame: s.evidence?.sameRate ?? null,
    // 끝난 촬영마다의 첫 문장과 근거(찍은 차례대로). 두 방식의 일치율을 같은 횟수로 맞춰 다시 낼 때 쓴다
    headlines: Array.isArray(report.runs) ? report.runs.map((r) => r.headline) : null,
    // 관상가가 실제로 처음 말한 문장. 촬영마다 있어야 쓴다(없는 옛 결과는 첫 문장 일치율에서 빠진다)
    firstLines: Array.isArray(report.runs) && report.runs.every((r) => typeof r?.firstLine === "string") ? report.runs.map((r) => r.firstLine) : null,
    firstLineSame: s.firstLine?.sameRate ?? null,
    evidences: Array.isArray(report.runs) ? report.runs.map((r) => (r.evidence ?? []).join(",")) : null,
    spreadByPart: s.spread?.byPart ?? {},
    spreadZs: s.spread?.zs ?? null, // 부위마다 차례대로의 z(옛 결과에는 없다)
    // 모든 부위의 판정 반전(flipsOf). 옛 결과에는 없다
    flips: s.flips ?? null,
    // 시도 기록(실패와 다시 찍기)은 연속 촬영 결과에만 있다. 단일 촬영과 옛 결과는 null이고, 실패를 0으로 세지 않는다
    attempts: Boolean(a),
    tried: a?.tried ?? null,
    failed: a?.failed ?? null,
    reasons: a?.reasons ?? {},
    filled: a?.filled ?? null,
    filledStarted: a?.filledStarted ?? null, // 끝남과 풀이 오류 가운데 구역 목표를 채운 수(풀이 성공과 별개. 모르면 null) // 끝난 것 가운데 구역 목표를 다 채운 수(모르면 null)
    endings: a?.endings ?? null, // 끝난 것의 종류(done, time, cut). 옛 결과에는 없다
    stopped: a?.stopped ?? 0,
    readFailed: a?.readFailed ?? 0, // 측정 뒤 풀이를 만들다 난 오류(엔진 문제, 끝남과 실패에서 뺀다)
    stoppedAfterStart: a?.stoppedAfterStart ?? null, // 재생이 시작된 뒤 멈춤(찍다가 포기). 모르면 null
    // 재생 여부를 모르는 멈춤. 이 필드가 없는 결과(stoppedAfterStart도 없음)는 멈춤 전부가 모름
    stoppedUnknown: a?.stoppedUnknown ?? (a?.stoppedAfterStart == null ? a?.stopped ?? 0 : 0),
    connectFailed: a?.connectFailed ?? 0,
    stoppedSeconds: a?.stoppedSeconds ?? 0,
    stoppedAfterStartSeconds: a?.stoppedAfterStartSeconds ?? null, // 재생 뒤 멈춘 시도의 시간만(모르면 null)
    readFailedSeconds: a?.readFailedSeconds ?? (a?.readFailed ? null : 0), // 풀이 오류가 난 시도의 촬영 시간(모르면 null)
    // 끝난 촬영만의 평균. 시도마다의 기록(tries)이 있으면 카메라 연결 뒤부터 잰 시간을 쓴다(자세를 맞추느라 걸린 시간 포함,
    // 권한 대기 제외: secondsWithFailures와 같은 시작점). 없으면(옛 결과) 첫 쓸 만한 장면부터 잰 meanSeconds
    secondsDone: (fromConnect ? doneSeconds(report.tries) : null) ?? s.meanSeconds ?? null,
    // secondsDone을 어디서부터 쟀나: "connect"(카메라 연결 뒤, tries) 또는 "firstFrame"(첫 쓸 만한 장면 뒤, 옛 결과)
    // tries가 있어도 connectWait가 없는 옛 기록은 권한 대기가 섞여 있어 connect로 보지 않는다(#36 리뷰)
    secondsDoneFrom: fromConnect && doneSeconds(report.tries) !== null ? "connect" : s.meanSeconds != null ? "firstFrame" : null,
    // 시도 시간을 어디서부터 쟀나: "connect"(카메라 연결 뒤, 시도마다 connectWait가 있음) 또는 "attemptStart"(시도 시작부터, 권한 대기 포함, 옛 결과)
    timeFrom: Array.isArray(report.tries) && report.tries.length ? (fromConnect ? "connect" : "attemptStart") : null,
    // 실패까지 포함해 끝난 촬영 한 번당(끝난 것이 없으면 null). 시작점이 다른 결과끼리 섞이지 않게 카메라 연결 뒤부터 잰 것만 쓴다
    secondsWithFailures: fromConnect ? a?.secondsPerDone ?? null : null,
    totalSeconds: a?.totalSeconds ?? null, // 실패까지 포함한 전체 시도 시간
    done: a?.done ?? null,
  };
}

/** 참가자·방식으로 짝짓는다: 두 방식이 하나씩 있는 참가자만 pairs, 나머지는 unpaired와 duplicate로. */
export function pairUp(rows) {
  const byWho = new Map();
  const noWho = [];
  const single = [];
  const noStudy = []; // 실험 기호가 없는 파일. 짝짓지 않는다: 리허설마다 참가자 기호를 다시 쓰면 다른 사람과 섞일 수 있다(#36 리뷰)
  const badMode = []; // mode가 "turn"도 "front"도 아닌 파일(경로와 값)
  for (const r of rows) {
    if (r.kind === "single") { single.push(r.file); continue; }
    if (!r.who) { noWho.push(r.file); continue; }
    if (r.mode !== "turn" && r.mode !== "front") { badMode.push({ file: r.file, mode: String(r.mode) }); continue; }
    if (!r.study) { noStudy.push(r.file); continue; }
    const key = `${r.study}:${r.who}`;
    if (!byWho.has(key)) byWho.set(key, { study: r.study, who: r.who, turn: [], front: [] });
    byWho.get(key)[r.mode].push(r);
  }
  const pairs = [];
  const unpaired = [];
  const duplicate = [];
  // who는 참가자 기호 그대로, study는 실험 기호(짝은 둘을 함께 본다)
  for (const { study, who, turn, front } of byWho.values()) {
    if (turn.length > 1 || front.length > 1) { duplicate.push({ study, who, turn: turn.map((r) => r.file), front: front.map((r) => r.file) }); continue; }
    if (turn.length === 1 && front.length === 1) pairs.push({ study, who, turn: turn[0], front: front[0] });
    else unpaired.push({ study, who, has: turn.length ? "turn" : "front" });
  }
  return { pairs, unpaired, duplicate, noWho, single, badMode, noStudy };
}

// 집계에 쓰는 숫자 필드: 있으면 0 이상의 유한한 숫자여야 한다("5" 같은 글자는 더하기에서 이어 붙는다, #36 리뷰)
const ATTEMPT_NUMBERS = ["tried", "done", "failed", "filled", "filledStarted", "connectFailed", "readFailed", "stopped", "stoppedAfterStart", "stoppedUnknown", "stoppedSeconds", "stoppedAfterStartSeconds", "readFailedSeconds", "connectWaitSeconds", "retryWaitSeconds", "totalSeconds", "secondsPerDone"];
const SUMMARY_NUMBERS = ["runs", "meanSeconds"];
const COUNT_FIELDS = ["tried", "done", "failed", "filled", "filledStarted", "connectFailed", "readFailed", "stopped", "stoppedAfterStart", "stoppedUnknown"];
const OUTCOMES = ["done", "time", "cut", "failed", "error", "stopped", "read-error"]; // 시험 페이지가 남기는 시도 종류
// 집계 값이 같은가: 숫자는 반올림 차이(0.05)까지, 객체는 키 순서와 상관없이 키마다(편집기가 키를 정렬해도 같게, #36 리뷰)
function sameValue(v, w) {
  if (typeof v === "number" && typeof w === "number") return Math.abs(v - w) < 0.051;
  if (v && w && typeof v === "object" && typeof w === "object" && !Array.isArray(v) && !Array.isArray(w)) {
    const kv = Object.keys(v), kw = Object.keys(w);
    return kv.length === kw.length && kv.every((k) => Object.hasOwn(w, k) && sameValue(v[k], w[k]));
  }
  return JSON.stringify(v) === JSON.stringify(w);
}
const DIRS = ["high", "low", "middle"]; // 부위 판정값(엔진 카드의 dir)
const TRY_NUMBERS = ["seconds", "connectWait", "retryWait"];
function checkNumbers(report) {
  const bad = (v) => v != null && !(typeof v === "number" && Number.isFinite(v) && v >= 0);
  const check = (obj, keys, where) => { for (const k of keys) if (obj && bad(obj[k])) throw new Error(`${where}.${k}가 0 이상의 숫자가 아님`); };
  check(report.attempts, ATTEMPT_NUMBERS, "attempts");
  // 기호는 촬영 페이지와 같은 형식만: 짝짓기 키(study:who)에 쓰는 :가 기호 안에 들어가 다른 참가자와 같은 키가 되지 않게(#36 리뷰)
  for (const [k, checker] of [["study", checkStudy], ["who", checkWho]]) {
    const v = report[k];
    if (v != null && (typeof v !== "string" || !checker(v).ok || checker(v).value !== v)) throw new Error(`${k}가 촬영 페이지의 기호 형식이 아님`);
  }
  // 건수는 정수이고 서로 맞아야 한다: filled가 done보다 크면 달성률이 100%를 넘는다(#36 리뷰)
  const at = report.attempts;
  if (at != null && typeof at === "object") {
    for (const k of COUNT_FIELDS) if (at[k] != null && !Number.isInteger(at[k])) throw new Error(`attempts.${k}가 정수가 아님`);
    for (const part of ["endings", "reasons", "connectFailedReasons"]) for (const [k, v] of Object.entries(at[part] ?? {})) if (!Number.isInteger(v) || v < 0) throw new Error(`attempts.${part}.${k}가 0 이상의 정수가 아님`);
    const n = (k) => at[k] ?? 0;
    const total = (o) => Object.values(o ?? {}).reduce((a, v) => a + v, 0);
    const rules = [
      [n("done") + n("failed") + n("connectFailed") + n("stopped") + n("readFailed") <= n("tried"), "done+failed+connectFailed+stopped+readFailed <= tried"],
      [at.filled == null || at.filled <= n("done"), "filled <= done"],
      [at.filledStarted == null || at.filledStarted <= n("done") + n("readFailed"), "filledStarted <= done+readFailed"],
      [n("stoppedAfterStart") + n("stoppedUnknown") <= n("stopped"), "stoppedAfterStart+stoppedUnknown <= stopped"],
      [at.endings == null || total(at.endings) === n("done"), "endings의 합 = done"],
      [total(at.reasons) === n("failed"), "reasons의 합 = failed"],
      [at.connectFailedReasons == null || total(at.connectFailedReasons) === n("connectFailed"), "connectFailedReasons의 합 = connectFailed"],
    ];
    for (const [ok, rule] of rules) if (!ok) throw new Error(`attempts 건수가 맞지 않음: ${rule}`);
  }
  // 시도 집계가 있으면 비교의 바탕이 되는 값은 꼭 있어야 한다: 빠진 값이 0건·0초로 더해지지 않게(#36 리뷰)
  if (report.attempts != null) {
    if (typeof report.attempts !== "object" || Array.isArray(report.attempts)) throw new Error("attempts가 객체가 아님");
    for (const k of ["tried", "done", "failed", "stopped", "totalSeconds"]) if (report.attempts[k] == null) throw new Error(`attempts.${k}가 없음`);
    if (!report.attempts.reasons || typeof report.attempts.reasons !== "object") throw new Error("attempts.reasons가 없음");
  }
  for (const part of ["endings", "reasons"]) for (const [k, v] of Object.entries(report.attempts?.[part] ?? {})) if (bad(v)) throw new Error(`attempts.${part}.${k}가 0 이상의 숫자가 아님`);
  check(report.summary, SUMMARY_NUMBERS, "summary");
  // 일치율은 실제로 읽는 summary.headline.sameRate, summary.evidence.sameRate를 0~100으로
  for (const k of ["headline", "evidence", "firstLine"]) { const v = report.summary?.[k]?.sameRate; if (v != null && !(typeof v === "number" && v >= 0 && v <= 100)) throw new Error(`summary.${k}.sameRate가 0~100이 아님`); }
  if (report.tries != null && !Array.isArray(report.tries)) throw new Error("tries가 목록이 아님");
  // 다른 파일과 짝지어 견줄 때 쓰는 모양: 짝 상대에 따라서만 드러나므로 파일 하나만 돌려 봐서는 못 잡는다(#36 리뷰)
  const isObj = (o) => o && typeof o === "object" && !Array.isArray(o);
  const spread = report.summary?.spread;
  if (spread != null) {
    if (spread.zs != null) {
      if (!isObj(spread.zs)) throw new Error("summary.spread.zs가 객체가 아님");
      for (const [id, zs] of Object.entries(spread.zs)) if (!Array.isArray(zs) || !zs.every(Number.isFinite)) throw new Error(`summary.spread.zs.${id}가 숫자 목록이 아님`);
    }
    if (spread.byPart != null) {
      if (!isObj(spread.byPart)) throw new Error("summary.spread.byPart가 객체가 아님");
      for (const [id, v] of Object.entries(spread.byPart)) if (v != null && !Number.isFinite(v)) throw new Error(`summary.spread.byPart.${id}가 숫자가 아님`);
    }
  }
  const flips = report.summary?.flips;
  if (flips != null) {
    if (!Array.isArray(flips.measured) || !flips.measured.every((id) => typeof id === "string")) throw new Error("summary.flips.measured가 부위 목록이 아님");
    // 같은 부위가 두 번 들면 공통 부위와 반전이 두 번 세어진다(#36 리뷰)
    if (new Set(flips.measured).size !== flips.measured.length) throw new Error("summary.flips.measured에 같은 부위가 두 번 있음");
    if (!isObj(flips.dirs) || !Object.values(flips.dirs).every((d) => Array.isArray(d) && d.every((x) => DIRS.includes(x)))) throw new Error("summary.flips.dirs가 부위별 판정(high, low, middle) 목록이 아님");
  }
  if (report.runs != null && (!Array.isArray(report.runs) || !report.runs.every(isObj))) throw new Error("runs가 촬영 목록이 아님");
  // 부위마다의 기록(spread.zs, flips.dirs)은 끝난 촬영마다 많아야 하나씩이다: 촬영 수보다 많으면 한 번 찍고 뒤집혔다고 셀 수 있다(#36 리뷰)
  const shots = Array.isArray(report.runs) ? report.runs.length : report.summary?.runs;
  if (Number.isInteger(shots)) {
    for (const [where, obj] of [["summary.spread.zs", report.summary?.spread?.zs], ["summary.flips.dirs", report.summary?.flips?.dirs]]) {
      for (const [id, list] of Object.entries(obj ?? {})) if (Array.isArray(list) && list.length > shots) throw new Error(`${where}.${id}의 기록 수(${list.length})가 끝난 촬영 수(${shots})보다 많음`);
    }
  }
  // 촬영 목록이 있으면 건수의 기준이다: 요약의 runs와 끝난 촬영 수(attempts.done)가 목록 길이와 같아야 한다.
  // 시험 페이지는 끝난 시도마다 runs에 하나씩 넣고, 풀이 오류는 read-error로 고쳐 적어 runs에 넣지 않는다(#36 리뷰)
  if (Array.isArray(report.runs)) {
    const n = report.runs.length;
    if (report.summary?.runs != null && report.summary.runs !== n) throw new Error(`summary.runs(${report.summary.runs})가 runs 목록 길이(${n})와 다름`);
    if (report.attempts?.done != null && report.attempts.done !== n) throw new Error(`attempts.done(${report.attempts.done})이 runs 목록 길이(${n})와 다름`);
    // attempts가 없어도 tries가 있으면 그 끝난 시도 수가 목록 길이와 같아야 한다(#36 리뷰)
    if (Array.isArray(report.tries)) {
      const doneTries = report.tries.filter((t) => t && ["done", "time", "cut"].includes(t.outcome)).length;
      if (doneTries !== n) throw new Error(`tries의 끝난 시도 수(${doneTries})가 runs 목록 길이(${n})와 다름`);
    }
  }
  // 촬영마다 첫 문장(글자)과 근거 부위(글자 목록)가 있어야 일치율을 낸다: 빠지면 undefined끼리 같다고 셈해 일치율이 부풀므로(#36 리뷰)
  (report.runs ?? []).forEach((r, i) => {
    if (typeof r.headline !== "string") throw new Error(`runs[${i}].headline이 글자가 아님`);
    if (r.firstLine != null && typeof r.firstLine !== "string") throw new Error(`runs[${i}].firstLine이 글자가 아님`);
    if (!Array.isArray(r.evidence) || !r.evidence.every((e) => typeof e === "string")) throw new Error(`runs[${i}].evidence가 글자 목록이 아님`);
  });
  (report.tries ?? []).forEach((t, i) => check(t, TRY_NUMBERS, `tries[${i}]`));
  // 시도 목록이 있으면 집계는 그 목록에서 나온 것이어야 한다(시험 페이지는 attempts = attemptSummary(tries)). 목록에서 다시 내어
  // 파일의 집계와 견주고, 다르면 뺀다: 한쪽에서 빠진 시도가 끝난 시간과 끝난 수의 바탕을 어긋나게 하지 않게(#36 리뷰)
  if (Array.isArray(report.tries)) {
    report.tries.forEach((t, i) => {
      if (!t || typeof t !== "object" || Array.isArray(t)) throw new Error(`tries[${i}]가 객체가 아님`);
      if (!OUTCOMES.includes(t.outcome)) throw new Error(`tries[${i}].outcome(${t.outcome})이 알려진 종류가 아님`);
      if (typeof t.seconds !== "number") throw new Error(`tries[${i}].seconds가 없음`);
      // 연결·재생 기록은 있으면 참·거짓이어야 한다("false" 같은 글자는 거짓으로 읽히지 않아 실패가 방식의 실패로 세진다, #36 리뷰). filled도 같다
      for (const k of ["connected", "started", "filled"]) if (t[k] != null && typeof t[k] !== "boolean") throw new Error(`tries[${i}].${k}가 참·거짓이 아님`);
      // 측정까지 간 시도(끝남, 풀이 오류)는 카메라가 연결되고 재생된 것이다: 아니라고 적혀 있으면 앞뒤가 안 맞는 기록(#36 리뷰)
      if (["done", "time", "cut", "read-error"].includes(t.outcome) && (t.connected === false || t.started === false)) throw new Error(`tries[${i}]가 ${t.outcome}인데 연결·재생되지 않았다고 적혀 있음`);
    });
    if (report.attempts != null) {
      const again = attemptSummary(report.tries);
      for (const [k, v] of Object.entries(report.attempts)) {
        if (!(k in again)) continue; // 옛 집계에만 있던 필드는 견주지 않는다
        const w = again[k];
        const same = sameValue(v, w);
        if (!same) throw new Error(`attempts.${k}가 tries에서 다시 낸 값과 다름`);
      }
    }
  }
}

/** 결과 파일들을 읽어 행으로. read(경로)는 글을 돌려준다. 읽기, 파싱, 변환이 실패하거나 결과가 객체가 아니면 그 파일만 뺀다. */
export function readRows(files, read) {
  const rows = [];
  const unreadable = [];
  for (const file of files) {
    try {
      const report = JSON.parse(String(read(file)).replace(/^\uFEFF/, ""));
      if (!report || typeof report !== "object" || Array.isArray(report)) throw new Error("결과 객체가 아님");
      checkNumbers(report);
      const row = rowOf(report, file);
      // 집계에 쓰는 필드의 모양을 미리 본다: 이 행을 두 방식 짝으로 세워 한 번 돌려 보고, 실패하면 이 파일만 뺀다
      const twin = { ...row, mode: row.mode === "front" ? "turn" : "front" };
      compare([{ ...row, study: "_", who: "_" }, { ...twin, study: "_", who: "_" }]);
      rows.push(row);
    } catch (error) {
      unreadable.push({ file, reason: `${error?.name ?? "Error"}: ${error?.message ?? error}` });
    }
  }
  return { rows, unreadable };
}

/** 짝지은 참가자만으로 방식마다 평균을 낸다. 부위별 흔들림은 두 방식 모두에 있는 부위만 나란히 둔다. */
export function compare(rows) {
  const { pairs, unpaired, duplicate, noWho, single, badMode, noStudy } = pairUp(rows);
  // 세는 것: 사람과 끝난 촬영은 짝지은 참가자 모두에서. 시도와 실패는 두 방식 모두 시도 기록이 있는 참가자(withAttempts명)에서만
  // 견준다(같은 사람 집합). 한쪽에만 시도 기록이 있는 결과는 oneSided로 따로 알린다.
  const logged = pairs.filter((p) => p.turn.attempts && p.front.attempts);
  const sameClock = (p) => p.turn.timeFrom === "connect" && p.front.timeFrom === "connect";
  const shotPairs = logged.filter((p) => p.turn.done + p.turn.failed > 0 && p.front.done + p.front.failed > 0);
  // 시도 기록은 있지만 한 방식에서 끝남도 실패도 없어 비교(실패율, 목표 달성, 시간)에서 빠진 참가자와 그 까닭(#36 리뷰).
  // 찍다가 포기(stoppedAfterStart)가 잦은 방식이 완료한 사람 위주로만 남지 않게 따로 보인다
  const side = (r) => ({ done: r.done, failed: r.failed, stopped: r.stopped, stoppedAfterStart: r.stoppedAfterStart, stoppedUnknown: r.stoppedUnknown, readFailed: r.readFailed, connectFailed: r.connectFailed });
  const excluded = logged.filter((p) => !shotPairs.includes(p)).map((p) => ({ study: p.study, who: p.who, turn: side(p.turn), front: side(p.front) }));
  // 시작한 촬영(끝남, 실패, 재생 뒤 멈춤)이 두 방식 모두 있고 재생 뒤 멈춤 기록이 있는 참가자: 찍다가 포기도 분모에 넣은 완료율용(#36 리뷰)
  // 시작한 촬영: 끝남, 실패, 재생 뒤 멈춤, 풀이 오류(측정까지는 갔다)
  const begun = (r) => r.done + r.failed + (r.stoppedAfterStart ?? 0) + r.readFailed;
  // 재생 여부를 모르는 멈춤(stoppedUnknown)이 한쪽이라도 있으면 뺀다: 그 멈춤이 재생 뒤였다면 완료율이 부풀므로
  const timedPairs = shotPairs.filter((p) => p.turn.timeFrom === "connect" && p.front.timeFrom === "connect");
  const startedPairs = logged.filter((p) => p.turn.stoppedAfterStart !== null && p.front.stoppedAfterStart !== null && p.turn.stoppedUnknown === 0 && p.front.stoppedUnknown === 0 && begun(p.turn) > 0 && begun(p.front) > 0);
  const filledStarted = startedPairs.filter((p) => p.turn.filledStarted !== null && p.front.filledStarted !== null);
  const startedTimed = startedPairs.filter((p) => p.turn.timeFrom === "connect" && p.front.timeFrom === "connect" && p.turn.stoppedAfterStartSeconds !== null && p.front.stoppedAfterStartSeconds !== null && p.turn.readFailedSeconds !== null && p.front.readFailedSeconds !== null);
  const filledTried = shotPairs.filter((p) => p.turn.filled !== null && p.front.filled !== null);
  // 두 방식 모두 끝난 촬영이 있는 참가자만(한쪽에서 못 찍은 사람의 빈 기록이 다른 쪽만 세게 하지 않게)
  // 두 방식 모두 기록이 있고 실제로 찍은(끝남이나 실패, shotPairs) 참가자. 끝난 촬영이 없는 쪽은 0건으로 든다(#36 리뷰)
  const endedPairs = shotPairs.filter((p) => p.turn.endings && p.front.endings);
  const filledPairs = shotPairs.filter((p) => p.turn.filled !== null && p.front.filled !== null);
  // 이름별 건수를 더한다. 프로토타입 없는 객체에 모아 constructor 같은 이름이 상속 함수를 읽지 않게(#36 리뷰)
  const tally = (list, start = {}) => {
    const acc = Object.assign(Object.create(null), start);
    for (const o of list) for (const [k, v] of Object.entries(o ?? {})) acc[k] = (acc[k] ?? 0) + v;
    return Object.fromEntries(Object.entries(acc));
  };
  const modes = {};
  for (const mode of ["turn", "front"]) {
    const mine = pairs.map((p) => p[mode]);
    if (!mine.length) continue;
    const both = logged.map((p) => p[mode]);
    const shot = shotPairs.map((p) => p[mode]);
    modes[mode] = {
      people: mine.length,
      runs: mine.reduce((a, r) => a + r.runs, 0),
      withAttempts: both.length,
      tried: both.reduce((a, r) => a + r.tried, 0),
      // 비교용 실패 건수와 이유는 실패율과 같은 사람들(shotPairs, 두 방식 모두 실제로 찍음)로. 시도 기록이 있는 모든 짝의 건수는 failedAll
      failed: shot.reduce((a, r) => a + r.failed, 0),
      reasons: tally(shot.map((r) => r.reasons)),
      failedAll: both.reduce((a, r) => a + r.failed, 0),
      // 끝난 종류: 실행기가 다 모았다고 끝냄(done), 시간 제한(time), 끊김(cut). done은 종료 유형일 뿐 구역 목표 달성이 아니다
      // (방향 대기 한도로도 done이 된다. 달성은 아래 filledRate). 두 방식 모두 종류 기록이 있는 참가자만
      endings: tally(endedPairs.map((p) => p[mode].endings), { done: 0, time: 0, cut: 0 }),
      endingsOf: endedPairs.reduce((a, p) => a + p[mode].done, 0), // 위에 든 끝난 촬영 수
      // 구역 목표를 다 채운 수와, 그것을 셀 수 있었던 끝난 촬영 수(filledOf). done이어도 방향 대기 한도로 끝났으면 못 채운 것이다.
      // 두 방식 모두 filled 기록이 있는 참가자만(같은 사람 집합)
      filled: filledPairs.reduce((a, p) => a + p[mode].filled, 0),
      filledOf: filledPairs.reduce((a, p) => a + p[mode].done, 0),
      // 시도 기준 구역 목표 달성률(%): 참가자마다 filled / (done + failed)를 내 같은 무게로 평균. 한 방식이 모두 실패한 사람도 든다.
      // 대상은 두 방식 모두 실제로 찍었고(shotPairs) filled 기록이 있는 참가자
      filledPerTry: filledTried.length ? round(filledTried.reduce((x, p) => x + (100 * p[mode].filled) / (p[mode].done + p[mode].failed), 0) / filledTried.length, 1) : null,
      filledPerTryOf: filledTried.length, // 위에 든 사람 수(이 지표는 멈춘 시도를 분모에 넣지 않는다)
      // 시작한 촬영당 목표 달성률(%): 분모에 재생 뒤 멈춤과 풀이 오류도 넣는다(donePerStart와 같은 시작 기준, #36 리뷰)
      filledPerStart: filledStarted.length ? round(filledStarted.reduce((x, p) => x + (100 * p[mode].filledStarted) / begun(p[mode]), 0) / filledStarted.length, 1) : null,
      filledPerStartOf: filledStarted.length,
      // 구역 목표 달성률(%) = filled / filledOf
      filledRate: (() => { const d = filledPairs.reduce((a, p) => a + p[mode].done, 0); return d ? round((100 * filledPairs.reduce((a, p) => a + p[mode].filled, 0)) / d, 1) : null; })(),
      // 실패율: 실제로 끝났거나(done) 실패한(failed) 촬영만을 분모로(연결 실패와 멈춤은 뺀다). 두 방식 모두 그런 촬영이 있는
      // 참가자만(한쪽에서 권한을 거부해 못 찍은 사람이 다른 쪽 실패율에만 들지 않게). tried는 전체 시도 수로 그대로
      // 참가자마다 방식별 실패율을 낸 뒤 같은 무게로 평균(시도 횟수가 많은 사람이 결과를 끌지 않게, #36 리뷰)
      failRate: shotPairs.length ? round(shotPairs.reduce((x, p) => x + (100 * p[mode].failed) / (p[mode].done + p[mode].failed), 0) / shotPairs.length, 1) : null,
      // 전체 시도를 합쳐 낸 실패율(참고용)
      failRatePooled: (() => { const d = shotPairs.reduce((x, p) => x + p[mode].done + p[mode].failed, 0); return d ? round((100 * shotPairs.reduce((x, p) => x + p[mode].failed, 0)) / d, 1) : null; })(),
      failRateOf: shotPairs.length, // 실패율에 든 사람 수
      // 시작한 촬영당 완료율(%): 참가자마다 done / (done + failed + 재생 뒤 멈춤)을 내 같은 무게로 평균. 포기가 잦은 방식도 비교된다
      donePerStart: startedPairs.length ? round(startedPairs.reduce((x, p) => x + (100 * p[mode].done) / begun(p[mode]), 0) / startedPairs.length, 1) : null,
      donePerStartOf: startedPairs.length,
      // 카메라 연결 실패(권한 거부 등)는 방식의 실패율에 넣지 않고 따로
      connectFailed: both.reduce((a, r) => a + r.connectFailed, 0),
      // 멈춘 시도(사람이 멈춤을 누름): tried에는 들지만 실패도 끝남도 아니다
      stopped: both.reduce((a, r) => a + r.stopped, 0),
      readFailed: both.reduce((a, r) => a + r.readFailed, 0),
      // 재생 뒤 멈춤(찍다가 포기)은 확인된 것만 더하고, started 기록이 없어 재생 여부를 모르는 결과의 멈춤은 stoppedUnknown으로 따로
      stoppedAfterStart: both.reduce((a, r) => a + (r.stoppedAfterStart ?? 0), 0),
      stoppedUnknown: both.reduce((a, r) => a + r.stoppedUnknown, 0),
      // 멈춘 시간은 두 방식 모두 카메라 연결 뒤부터 잰 참가자(timeFrom "connect")만 더한다. 권한 대기가 한 방식에만 섞이지 않게(#36 리뷰)
      stoppedSeconds: round(logged.filter(sameClock).reduce((a, p) => a + p[mode].stoppedSeconds, 0), 1),
      stoppedSecondsOf: logged.filter(sameClock).length, // 위에 든 사람 수
    };
  }
  const oneSided = pairs.filter((p) => p.turn.attempts !== p.front.attempts)
    .map((p) => { const r = p.turn.attempts ? p.turn : p.front; return { study: p.study, who: p.who, mode: r.mode, tried: r.tried, failed: r.failed, reasons: r.reasons }; });
  // 흔들림은 참가자마다 두 방식 모두에서 잰 부위만으로 평균 낸다(한쪽에만 있는 부위가 그 방식을 안정적으로 보이게 하지 않게).
  // 공통 부위가 없으면 그 참가자의 흔들림은 null
  // 부위마다 두 방식의 측정 횟수 중 적은 쪽(앞에서부터)으로 맞춰 표준편차를 다시 낸다(뒤 촬영에서만 튄 값이 그 방식에만 들지 않게).
  // 차례대로의 z(spread.zs)가 없는 옛 결과는 부위별 측정 횟수를 알 수 없으므로 흔들림 비교에서 뺀다
  const partSpreads = (p) => {
    const out = Object.create(null); // 파일에서 읽은 부위 이름을 그냥 키로(constructor, __proto__ 같은 이름이 상속 속성과 섞이지 않게, #36 리뷰)
    const tz = p.turn.spreadZs, fz = p.front.spreadZs;
    if (tz && fz) {
      for (const id of Object.keys(tz)) {
        // 파일에 직접 적힌 부위만(constructor 같은 상속 속성 이름이 있는 것처럼 읽히지 않게, #36 리뷰)
        if (!Object.hasOwn(fz, id)) continue;
        const n = Math.min(tz[id].length, fz[id].length);
        const t = sdOf(tz[id].slice(0, n)), f = sdOf(fz[id].slice(0, n));
        if (Number.isFinite(t) && Number.isFinite(f)) out[id] = { turn: t, front: f };
      }
    }
    return out;
  };
  const spreads = new Map(pairs.map((p) => [p, partSpreads(p)]));
  const common = (p) => {
    const ids = Object.keys(spreads.get(p));
    if (!ids.length) return { turn: null, front: null, parts: 0 };
    return { turn: mean(ids.map((id) => spreads.get(p)[id].turn)), front: mean(ids.map((id) => spreads.get(p)[id].front)), parts: ids.length };
  };
  const shared = new Map(pairs.map((p) => [p, common(p)]));
  // 평균 내는 지표는 지표마다 두 방식 모두에 값이 있는 참가자만 쓴다(한쪽만 빠진 사람이 평균을 기울이지 않게). pairs: 그 사람 수
  const metric = (pick, n) => {
    const ok = pairs.filter((p) => Number.isFinite(pick(p, "turn")) && Number.isFinite(pick(p, "front")));
    return { pairs: ok.length, turn: ok.length ? round(mean(ok.map((p) => pick(p, "turn"))), n) : null, front: ok.length ? round(mean(ok.map((p) => pick(p, "front"))), n) : null };
  };
  const field = (key) => (p, mode) => p[mode][key];
  // 일치율은 두 방식의 끝난 촬영 수 중 적은 쪽(앞에서부터)으로 맞춰 다시 낸다(짝 1개와 10개의 일치율을 나란히 두지 않게).
  // 촬영마다의 기록이 없는 옛 결과는 두 방식의 횟수가 같을 때만 요약값을 쓴다
  const same = (list, summaryKey) => (p, mode) => {
    const t = p.turn[list], f = p.front[list];
    if (t && f) return sameRate(p[mode][list].slice(0, Math.min(t.length, f.length)));
    return p.turn.runs === p.front.runs ? p[mode][summaryKey] : null;
  };
  // 판정 반전(같은 부위가 high와 low로 갈림. 정답과 견준 것이 아니라 다시 찍을 때 뒤집혔는지만 본다): 참가자마다 두 방식 모두에서 두 번 넘게 판정한 공통 부위만 센다.
  // 근거로 나온 부위만 보면 한 방식에서만 근거로 나온 부위의 반전이 그 방식에만 잡히므로. 판정 기록(flips.dirs)이 없는 옛 결과는 뺀다.
  // 판정을 많이 한 쪽이 반전을 볼 기회가 더 많으므로, 부위마다 두 방식의 판정 횟수 중 적은 쪽(앞에서부터)으로 맞춘다
  const repeated = pairs.filter((p) => p.turn.flips?.dirs && p.front.flips?.dirs);
  const flipped = (dirs) => dirs.includes("high") && dirs.includes("low");
  const opposite = { pairs: 0, commonParts: 0, judgements: 0, turn: 0, front: 0, parts: { turn: [], front: [] } };
  for (const p of repeated) {
    // 두 방식 모두 잰 부위 가운데 판정 기록(dirs)이 파일에 직접 적힌 것만
    const common = p.turn.flips.measured.filter((id) => p.front.flips.measured.includes(id) && Object.hasOwn(p.turn.flips.dirs, id) && Object.hasOwn(p.front.flips.dirs, id))
      // 두 방식 모두 판정이 두 번 이상 있어야 반전을 볼 수 있다(#36 리뷰)
      .filter((id) => Math.min(p.turn.flips.dirs[id].length, p.front.flips.dirs[id].length) >= 2);
    if (!common.length) continue; // 공통으로 잰 부위가 없으면 견줄 것이 없다
    opposite.pairs += 1;
    opposite.commonParts += common.length;
    for (const id of common) {
      const n = Math.min(p.turn.flips.dirs[id].length, p.front.flips.dirs[id].length);
      opposite.judgements += n;
      for (const mode of ["turn", "front"]) {
        if (!flipped(p[mode].flips.dirs[id].slice(0, n))) continue;
        opposite[mode] += 1;
        opposite.parts[mode].push(id);
      }
    }
  }
  const metrics = {
    // 첫 문장 일치율: 관상가가 실제로 처음 말한 문장(firstLine)으로. 그 기록이 없는 옛 결과는 빠진다(#36 리뷰)
    firstLineSame: metric(same("firstLines", "firstLineSame"), 1),
    // 풀이 요약(Reading.headline) 일치율. 말하는 첫 문장과는 다를 수 있다
    headlineSame: metric(same("headlines", "headlineSame"), 1),
    evidenceSame: metric(same("evidences", "evidenceSame"), 1),
    spread: metric((p, mode) => shared.get(p)[mode], 2),
    // 끝난 촬영 시간은 두 방식의 시작점(secondsDoneFrom)이 같은 참가자끼리만 견준다
    // 시작점(secondsDoneFrom)마다 따로 낸다: 두 방식 모두 카메라 연결 뒤부터 잰 참가자(connect)와 첫 쓸 만한 장면 뒤부터 잰
    // 참가자(firstFrame)를 한 평균에 섞지 않게. 두 방식의 시작점이 다른 참가자는 어디에도 넣지 않는다
    secondsDone: Object.fromEntries(["connect", "firstFrame"].map((from) => [from, metric((p, mode) => (p.turn.secondsDoneFrom === from && p.front.secondsDoneFrom === from ? p[mode].secondsDone : null), 1)])),
    // 실패까지 포함한 시간은 두 방식 모두 시도 기록이 있는 참가자만
    secondsWithFailures: metric(field("secondsWithFailures"), 1),
    // 위 값은 끝난 촬영이 0건인 참가자를 뺀다. 그 시간이 묻히지 않게 두 방식 모두 시도 기록이 있는 참가자의
    // 전체 시도 시간과 끝난 수를 더하고, 끝난 것이 0건인 참가자를 따로 적는다
    // 두 방식 모두 카메라가 연결돼 실제로 찍은(끝남이나 실패) 참가자만: 한쪽에서 권한을 거부한 사람의 0초가 그 방식을 짧아 보이게 하지 않게
    // 전체 시간도 카메라 연결 뒤부터 잰 결과끼리만(권한 대기가 방식 비교에 섞이지 않게, #36 리뷰)
    attemptTime: {
      pairs: timedPairs.length,
      turn: { totalSeconds: round(timedPairs.reduce((a, p) => a + p.turn.totalSeconds, 0), 1), done: timedPairs.reduce((a, p) => a + p.turn.done, 0), zeroDone: timedPairs.filter((p) => p.turn.done === 0).map((p) => ({ study: p.study, who: p.who })) },
      front: { totalSeconds: round(timedPairs.reduce((a, p) => a + p.front.totalSeconds, 0), 1), done: timedPairs.reduce((a, p) => a + p.front.done, 0), zeroDone: timedPairs.filter((p) => p.front.done === 0).map((p) => ({ study: p.study, who: p.who })) },
    },
    // 찍다가 포기까지 넣은 시간: 두 방식 모두 시작한 촬영이 있는 참가자(startedPairs) 가운데 연결 뒤 기준인 사람. 끝남·실패 시간(totalSeconds)에
    // 재생 뒤 멈춘 시도의 시간(stoppedAfterStartSeconds, 재생 대기 중 멈춤은 빼고)과 풀이 오류가 난 시도의 시간(readFailedSeconds)을 더한다. 오래 걸려 포기한 사례도 비교에 남게(#36 리뷰)
    attemptTimeStarted: {
      pairs: startedTimed.length,
      ...Object.fromEntries(["turn", "front"].map((m) => [m, { seconds: round(startedTimed.reduce((a, p) => a + p[m].totalSeconds + p[m].stoppedAfterStartSeconds + p[m].readFailedSeconds, 0), 1), done: startedTimed.reduce((a, p) => a + p[m].done, 0), stoppedAfterStart: startedTimed.reduce((a, p) => a + p[m].stoppedAfterStart, 0) }])),
    },
    opposite,
  };
  // 부위별: 참가자마다 두 방식 모두에 값이 있는 부위만 모은다(한 사람의 정면 값과 다른 사람의 돌리기 값을 견주지 않게)
  const byPart = Object.create(null); // 위와 같은 까닭
  for (const p of pairs) {
    for (const [id, { turn: t, front: f }] of Object.entries(spreads.get(p))) {
      (byPart[id] ??= { turn: [], front: [] }).turn.push(t);
      byPart[id].front.push(f);
    }
  }
  const parts = Object.entries(byPart)
    .map(([id, v]) => ({ id, people: v.turn.length, turn: round(mean(v.turn)), front: round(mean(v.front)), diff: round(mean(v.front) - mean(v.turn)) }))
    .sort((a, b) => b.diff - a.diff || a.id.localeCompare(b.id));
  // 참가자마다 정면만이 더 흔들렸나(+) 덜 흔들렸나(-)
  const perPerson = pairs.map((p) => {
    const s = shared.get(p);
    // 어느 방식을 먼저 찍었나(시작 시각으로). 시각이 없거나 같으면 알 수 없음(null)
    const tf = p.turn.startedAt && p.front.startedAt ? Date.parse(p.front.startedAt) - Date.parse(p.turn.startedAt) : 0;
    const order = tf < 0 ? "front-first" : tf > 0 ? "turn-first" : null;
    return { study: p.study, who: p.who, order, commonParts: s.parts, spreadDiff: diffOf(s.turn, s.front), secondsDiff: diffOf(p.turn.secondsWithFailures, p.front.secondsWithFailures, 1) };
  });
  // 먼저 찍은 방식별 사람 수: 한쪽으로 쏠리면 익숙함이 방식의 효과처럼 섞인다
  const orders = { frontFirst: perPerson.filter((x) => x.order === "front-first").length, turnFirst: perPerson.filter((x) => x.order === "turn-first").length, unknown: perPerson.filter((x) => !x.order).length };
  return { modes, metrics, orders, perPerson, parts, oneSided, excluded, unpaired, duplicate, noWho, single, badMode, noStudy };
}

if (process.argv[1]?.endsWith("front-vs-turn.mjs")) {
  const files = process.argv.slice(2);
  if (!files.length) {
    console.error("쓰는 법: node tools/front-vs-turn.mjs <결과.json> ...");
    process.exit(1);
  }
  // 윈도 편집기로 저장하면 앞에 BOM이 붙을 수 있어 떼고 읽는다
  // 파일마다 따로 읽는다: 하나가 잘못돼도(일부만 붙여 넣음, null 등) 나머지는 집계하고 뺀 파일과 까닭을 unreadable로 남긴다
  const { rows, unreadable } = readRows(files, (f) => readFileSync(f, "utf8"));
  console.log(JSON.stringify({ ...compare(rows), unreadable }, null, 2));
}
