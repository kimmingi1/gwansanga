// 한 사람을 여러 번 연달아 찍은 결과를 정리한다(KNOWN_ISSUES 1, 진짜 재촬영 기록 모으기).
// tests/camera-runner.test.html의 "연속 촬영"이 쓰고, node 시험(tests/camera-runner.test.mjs)도 쓴다.
// 사진이나 영상은 받지 않는다. 받는 것은 풀이에서 나온 이름과 판정뿐이다.

/**
 * 한 번 찍은 것을 정리할 모양으로. finished는 runCamera의 { outcome, measurement }, reading은 engine.read(),
 * utterance는 engine.answer(reading, "character").
 * 모든 부위의 판정(dir)과 z를 남긴다: 한 번 근거로 나온 부위가 다른 때에는 어떻게 판정됐는지 보려고.
 */
export function runOf({ outcome, measurement }, reading, utterance) {
  return {
    outcome,
    quality: Math.round(measurement.quality.score * 100) / 100,
    stability: Math.round(measurement.quality.stability * 100) / 100,
    seconds: Math.round(measurement.durationMs / 100) / 10,
    headline: reading.headline, // 풀이 요약(Reading.headline). 관상가가 처음 말하는 문장과는 다를 수 있다
    firstLine: utterance.lines?.[0]?.text ?? null, // 관상가가 실제로 처음 말하는 문장(Utterance.lines[0].text). 첫 문장 일치율은 이것으로(#36 리뷰)
    evidence: [...utterance.evidence].sort(),
    names: Object.fromEntries(utterance.evidence.map((id) => [id, reading.parts.find((x) => x.id === id)?.name ?? id])),
    parts: Object.fromEntries(reading.parts.map((x) => [x.id, { dir: x.dir, z: Math.round(x.z * 100) / 100 }])),
  };
}

const pairs = (n) => (n * (n - 1)) / 2;
/** 두 번씩 짝지었을 때 같은 짝의 몫(%). 한 번뿐이면 null. */
export function sameRate(keys) {
  if (keys.length < 2) return null;
  let same = 0;
  for (let i = 0; i < keys.length; i += 1) for (let j = i + 1; j < keys.length; j += 1) if (keys[i] === keys[j]) same += 1;
  return Math.round((1000 * same) / pairs(keys.length)) / 10;
}
const mostOf = (keys) => {
  const count = new Map();
  for (const k of keys) count.set(k, (count.get(k) ?? 0) + 1);
  const [value, times] = [...count].sort((a, b) => b[1] - a[1])[0] ?? [null, 0];
  return { value, times };
};

/**
 * 부위마다 여러 번 잰 z의 흔들림(표준편차, 단계 단위). 근거로 나왔든 아니든 모든 부위를 센다.
 * 같은 사람을 다시 찍었을 때 값이 얼마나 흔들리는지를 촬영 방식끼리 견주는 데 쓴다(이슈 #35: 정면 고정 대 고개 돌리기).
 * 두 번 넘게 잰 부위만. mean은 그 부위들의 평균.
 */
/** 표본 표준편차(값이 2개 넘을 때), 소수 둘째 자리. 아니면 null. */
export function sdOf(zs) {
  if (zs.length < 2) return null;
  const mean = zs.reduce((a, b) => a + b, 0) / zs.length;
  return Math.round(100 * Math.sqrt(zs.reduce((a, z) => a + (z - mean) ** 2, 0) / (zs.length - 1))) / 100;
}

export function spreadOf(runs) {
  const ids = [...new Set(runs.flatMap((r) => Object.keys(r.parts ?? {})))].sort();
  const byPart = {};
  const zsByPart = {}; // 부위마다 찍은 차례대로의 z. 방식끼리 같은 횟수로 맞춰 견줄 때 쓴다(이슈 #35)
  for (const id of ids) {
    const zs = runs.map((r) => r.parts?.[id]?.z).filter(Number.isFinite);
    if (zs.length < 2) continue;
    byPart[id] = sdOf(zs);
    zsByPart[id] = zs;
  }
  const values = Object.values(byPart);
  return { mean: values.length ? Math.round((100 * values.reduce((a, b) => a + b, 0)) / values.length) / 100 : null, byPart, zs: zsByPart };
}

/**
 * 모든 부위의 판정 반전(근거로 나왔든 아니든). measured: 두 번 넘게 판정이 남은 부위, opposite: 그중 high와 low로 갈린 부위.
 * 촬영 방식끼리 견줄 때는 두 방식 모두에서 잰 부위만 써야 하므로(이슈 #35), 근거 부위만 보는 summarize().opposite와 따로 둔다.
 */
export function flipsOf(runs) {
  const ids = [...new Set(runs.flatMap((r) => Object.keys(r.parts ?? {})))].sort();
  const measured = [];
  const opposite = [];
  const dirs = {}; // 부위마다 찍은 차례대로의 판정. 방식끼리 같은 횟수로 맞춰 견줄 때 쓴다
  for (const id of ids) {
    const seen = runs.map((r) => r.parts?.[id]?.dir).filter(Boolean);
    if (seen.length < 2) continue;
    measured.push(id);
    dirs[id] = seen;
    if (seen.includes("high") && seen.includes("low")) opposite.push(id);
  }
  return { measured, opposite, dirs };
}

/**
 * 여러 번 찍은 것의 요약.
 *  headline / evidence   가장 흔한 것과 그 횟수, 두 번씩 짝지었을 때 같은 몫(%)
 *  firstLine             관상가의 첫 문장도 같게. 그것이 없는 촬영이 섞이면(옛 기록) null
 *  parts                 한 번이라도 근거로 나온 부위마다: 근거로 나온 횟수(named), 매번의 판정(high, low,
 *                        middle; 근거로 안 나온 때도)과 z. opposite: 같은 부위가 high와 low로 갈렸는가(판정 반전. 어느 쪽이 맞는지는 모른다)
 */
export function summarize(runs) {
  const headlines = runs.map((r) => r.headline);
  const evidences = runs.map((r) => r.evidence.join(","));
  const ids = [...new Set(runs.flatMap((r) => r.evidence))];
  const parts = ids.map((id) => {
    const seen = runs.map((r) => r.parts[id] ?? null);
    const dirs = seen.map((x) => x?.dir ?? "-");
    const name = runs.map((r) => r.names[id]).find(Boolean) ?? id;
    return { id, name, named: runs.filter((r) => r.evidence.includes(id)).length, dirs: dirs.join(" "), z: seen.map((x) => (x ? x.z : "-")).join(" "), opposite: dirs.includes("high") && dirs.includes("low") };
  }).sort((a, b) => b.named - a.named);
  return {
    runs: runs.length,
    headline: { ...mostOf(headlines), sameRate: sameRate(headlines) },
    evidence: { ...mostOf(evidences), sameRate: sameRate(evidences) },
    firstLine: runs.every((r) => typeof r.firstLine === "string") ? { ...mostOf(runs.map((r) => r.firstLine)), sameRate: sameRate(runs.map((r) => r.firstLine)) } : null,
    opposite: parts.filter((p) => p.opposite).map((p) => p.id),
    meanQuality: runs.length ? Math.round((100 * runs.reduce((a, r) => a + r.quality, 0)) / runs.length) / 100 : null,
    meanSeconds: runs.length ? Math.round((10 * runs.reduce((a, r) => a + r.seconds, 0)) / runs.length) / 10 : null,
    spread: spreadOf(runs),
    flips: flipsOf(runs),
    parts,
  };
}

/** 시도 요약: 끝난 것, 실패한 것과 이유별 수, 실패까지 포함한 전체 시간과 끝난 촬영 한 번당 시간.
 *  오류로 끝난 시도(outcome "error", 이유 "error:<이름>")도 실패로 센다. 멈춘 시도는 stopped, stoppedSeconds로 따로 두고
 *  totalSeconds와 secondsPerDone(끝난 것과 실패한 것의 시간)에는 넣지 않는다. 카메라 연결까지 기다린 시간(connectWait,
 *  권한 허용 대기)도 방식의 비용이 아니므로 connectWaitSeconds로 따로 두고 넣지 않는다. */
export function attemptSummary(list) {
  // 촬영을 시작하지 못한 채 실패나 오류로 끝난 시도는 촬영 방식의 실패와 따로 센다(connectFailed):
  // 카메라가 연결되지 못함(connected: false, 권한 거부나 카메라 없음)이나, 연결됐지만 재생이 시작되기 전에 끝남(started: false, play() 거부 등)
  const ended = list.filter((a) => a.outcome === "failed" || a.outcome === "error");
  const notStarted = (a) => a.connected === false || a.started === false;
  const connectFailed = ended.filter(notStarted);
  const failed = ended.filter((a) => !notStarted(a));
  const done = list.filter((a) => a.outcome === "done" || a.outcome === "time" || a.outcome === "cut");
  // stoppedAfterStart: 재생이 시작된 뒤 멈춘 것(찍다가 포기). stoppedUnknown: started 기록이 없어 재생 여부를 모르는 멈춤(시도마다 따로 센다)
  // 멈춤(stopped)은 언제 눌렀느냐에 달려 촬영 방식의 속도가 아니므로 시간에서 빼고 따로 센다(#36 리뷰)
  const stopped = list.filter((a) => a.outcome === "stopped");
  // 측정은 됐지만 풀이를 만들다 오류(read-error): 엔진 문제라 끝남에도 방식의 실패에도 넣지 않고 따로 센다
  const readErrors = list.filter((a) => a.outcome === "read-error");
  const readFailed = readErrors.length;
  const sum = (xs) => xs.reduce((a, x) => a + x.seconds, 0);
  // 실패 뒤 다시 찍기까지 기다린 시간(retryWait)은 실패의 비용이므로 실제 소요 시간에 더하고 따로도 낸다
  // 방식의 실패(failed) 뒤의 대기만 더한다. 연결·시작 실패 뒤의 대기는 카메라 문제라 그 방식의 비용이 아니다
  const retryWait = failed.reduce((a, x) => a + (x.retryWait ?? 0), 0);
  const total = sum(done) + sum(failed) + retryWait;
  // 이유 이름이 constructor 같아도 상속 속성을 읽지 않게 프로토타입 없는 객체에 센다
  const countBy = (list) => { const acc = Object.create(null); for (const a of list) acc[a.reason ?? "?"] = (acc[a.reason ?? "?"] ?? 0) + 1; return Object.fromEntries(Object.entries(acc)); };
  const reasons = countBy(failed);
  const r1 = (x) => Math.round(x * 10) / 10;
  // 끝난 것의 종류(종료 유형): done(실행기가 다 모았다고 끝냄), time(시간 제한), cut(끊음). 풀이는 셋 다 만든다.
  // done은 방향 대기 한도로도 되므로 구역 목표 달성은 아래 filled로 따로 센다
  const endings = { done: 0, time: 0, cut: 0 };
  for (const a of done) endings[a.outcome] += 1;
  // 목표 달성: 끝난 것 가운데 구역마다 목표 장면 수를 다 채운 것(filled). 기록이 없는 시도가 있으면 null
  const filled = done.every((a) => typeof a.filled === "boolean") ? done.filter((a) => a.filled).length : null;
  // 시작한 촬영 기준: 측정까지 간 시도(끝남과 풀이 오류) 가운데 구역 목표를 채운 수. 풀이 성공과는 별개(#36 리뷰)
  const measured = list.filter((a) => a.outcome === "done" || a.outcome === "time" || a.outcome === "cut" || a.outcome === "read-error");
  const filledStarted = measured.every((a) => typeof a.filled === "boolean") ? measured.filter((a) => a.filled).length : null;
  return { tried: list.length, done: done.length, endings, filled, filledStarted, failed: failed.length, reasons, connectFailed: connectFailed.length, connectFailedReasons: countBy(connectFailed), readFailed, stopped: stopped.length, stoppedAfterStart: stopped.filter((x) => x.started === true).length, stoppedUnknown: stopped.filter((x) => typeof x.started !== "boolean").length, stoppedSeconds: r1(sum(stopped)), stoppedAfterStartSeconds: r1(sum(stopped.filter((x) => x.started === true))), readFailedSeconds: r1(sum(readErrors)), connectWaitSeconds: r1(list.reduce((a, x) => a + (x.connectWait ?? 0), 0)), retryWaitSeconds: r1(retryWait), totalSeconds: r1(total), secondsPerDone: done.length ? r1(total / done.length) : null };
}

/** 참가자 기호(이슈 #35): 영문자나 숫자 1~4글자. 비우면 null(짝짓지 않음). 형식이 틀리면 자르지 않고 ok: false. */
export function checkWho(raw) {
  const value = String(raw ?? "").trim();
  if (!value) return { ok: true, value: null };
  if (/^[A-Za-z0-9]{1,4}$/.test(value)) return { ok: true, value: value.toUpperCase() };
  return { ok: false, value: null, message: "참가자 칸은 이름 대신 영문자나 숫자 1~4글자로 적어 주세요(예: A, B2)" };
}

/** 비교 실험 기호(예: R1, 1211). 영문·숫자·- 1~8글자, 대문자로. 비우면 null. 같은 참가자 기호를 다른 리허설에서 다시 써도 섞이지 않게 짝짓기에 함께 쓴다. */
export function checkStudy(raw) {
  const value = String(raw ?? "").trim();
  if (!value) return { ok: true, value: null };
  if (/^[A-Za-z0-9-]{1,8}$/.test(value)) return { ok: true, value: value.toUpperCase() };
  return { ok: false, value: null, message: "실험 칸은 영문자, 숫자, - 1~8글자로 적어 주세요(예: R1)" };
}

/** 측정이 구역마다 목표 장면 수를 다 채웠나. zones: 그 촬영 방식의 구역 설정({ 이름: { frames } }). */
export function zonesFilled(measurement, zones) {
  return Object.entries(zones).every(([name, z]) => (measurement.zones?.[name] ?? 0) >= z.frames);
}
