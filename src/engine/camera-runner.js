// 카메라 실행기: 카메라를 열고 MediaPipe FaceLandmarker를 프레임마다 돌려, 그 결과를 측정(session.addFrame)에 넣는다.
// 화면 쪽(Codex)은 prepareCamera와 runCamera를 api.js에서 가져다 쓴다(이 파일을 직접 import하지 않는다).
// 촬영 안내 대사와 그림은 화면 쪽 몫이고, 여기서는 프레임마다 FrameReport(무엇이 왜 안 됐는지, 다음 방향)와
// 얼굴 위치만 알려 준다. 측정을 쓸 수 있는지(failed)도 여기서 정한다.
//
//   import { createEngine, loadPartsContent, prepareCamera, runCamera } from "../../src/engine/api.js";
//   await prepareCamera();                                   // 첫 손님 전에 모델을 한 번 읽어 둔다
//   const run = runCamera({ engine, video, onFrame: ({ report, face }) => ... });
//   const { outcome, measurement, reason } = await run.finished; // outcome: done | time | cut | failed | stopped
//   run.cut();                                                // 화면 쪽 시간 제한: 모은 데까지로 끝내기
//   run.stop();                                               // 손님이 떠나면(측정 결과 없음)
//
// 측정 방법과 조건은 중간전시 촬영(talk/capture-room.js)과 같다: 같은 MediaPipe 설정, 넓은 화면에서는 가운데
// 정사각형만 보기, 같은 엄격한 조건(STRICT), 안 모이면 조건 늦추기(relax), 40초 시간 제한.
// 그래야 두 전시의 측정 숫자를 같이 쓸 수 있다. 다른 점: 사진을 만들지 않고(얼굴 그림, 옆얼굴), 웃는 얼굴
// 비교(PoseCompare)를 하지 않는다. 카메라 영상과 얼굴 사진은 저장하지도 밖으로 보내지도 않는다(DECISIONS 7).

import { openCameraStream } from "./camera.js";
import { centreSquare, fromSquare } from "./capture.js";
import { LANDMARK } from "./features.js";

const VENDOR = new URL("./vendor/mediapipe/", import.meta.url).href;

/** 촬영 조건. capture-room.js의 STRICT, 중간전시 app-v3.js captureOptions()와 같다. */
export const STRICT = { maxPitch: 8, maxPitchDown: 20, maxRoll: 15, maxCenterOffset: 0.12, minFaceFill: 0.36, maxFaceFill: 0.55, limits: { smile: 0.2, jawOpen: 0.08, blink: 0.4, frown: 0.25 } };
/**
 * 정면 고정 촬영(이슈 #35 시험용). STRICT 위에 겹쳐 쓴다: runCamera({ options: { ...STRICT, ...FRONT_ONLY } }).
 * 고개를 돌리라고 하지 않고 정면 장면만 모은다. 양옆 장면이 없으므로 estimate()가 양쪽 보정 오차를 서로 지우는
 * 일도 없다: 대신 정면에 가까운 장면(|yaw| 12도 이하)만 받고 그것을 한 묶음으로 본다(sideYaw를 maxYaw와 같게).
 * 장면 수 40은 돌리기 방식의 합(15 + 10 + 10)과 비슷하게 맞춘 값. ARTIFICIAL, 모두.
 */
export const FRONT_ONLY = Object.freeze({
  maxYaw: 12,
  // 받는 각도만 좁히고, 장면 가중치는 고개 돌리기와 같은 기준(CAPTURE.maxYaw 26)으로 매긴다(같은 장면이 방식에 따라 다른 무게를 갖지 않게)
  weightYaw: 26,
  sideYaw: 12,
  zones: Object.freeze({ front: Object.freeze({ min: -12, max: 12, frames: 40 }) }),
  zoneOrder: Object.freeze(["front"]),
  // 촬영을 끝내는 조건은 정면 한 구역이지만, 품질 점수의 방향 몫은 고개 돌리기(정면·왼쪽·오른쪽)와 같은 3방향 기준으로 매긴다
  qualityTurnZones: 3,
});
const TIME_LIMIT_MS = 40000; // ARTIFICIAL: 얼굴을 처음 본 뒤 이만큼 지나면 모은 것으로 끝낸다(capture-room.js와 같음)
const MIN_AT_LIMIT = 15; // ARTIFICIAL: ...쓸 만한 프레임이 이만큼은 있을 때. 모자라면 failed(측정을 풀이에 쓰지 않음)
const LIGHT_EVERY_MS = 500; // ARTIFICIAL: 화면 밝기를 재는 간격
const CAMERA = { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" };

let mod = null;
let files = null;
let landmarker = null;
let loading = null;
let onCpu = false;

async function model(delegate) {
  mod ??= await import(`${VENDOR}vision_bundle.mjs`);
  files ??= await mod.FilesetResolver.forVisionTasks(`${VENDOR}wasm`);
  return mod.FaceLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: `${VENDOR}face_landmarker.task`, delegate }, runningMode: "VIDEO", numFaces: 1,
    minFaceDetectionConfidence: 0.5, minFacePresenceConfidence: 0.5, minTrackingConfidence: 0.5, outputFaceBlendshapes: true,
  });
}

/** 측정 모델을 한 번 읽는다. GPU가 안 되면 CPU로. 여러 번 불러도 한 번만 읽는다. */
export function prepareCamera() {
  loading ??= model("GPU").catch(() => { onCpu = true; return model("CPU"); })
    .then((m) => { landmarker = m; })
    .catch((error) => { loading = null; throw error; });
  return loading;
}

/** 지금 어느 쪽에서 돌고 있는지("GPU", "CPU", 아직 안 읽었으면 null). 조작판 표시용. */
export const cameraDelegate = () => (landmarker ? (onCpu ? "CPU" : "GPU") : null);

/**
 * video 한 장면을 읽는다: { landmarks(없으면 null), blend, light, width, height }. 영상이 아직 안 나오면 null.
 * crop이면 넓은 화면의 가운데 정사각형에서 얼굴을 찾는다(capture-room.js와 같음).
 */
export function createFrameReader(video, { crop = true } = {}) {
  const square = document.createElement("canvas");
  const squared = square.getContext("2d");
  const small = Object.assign(document.createElement("canvas"), { width: 32, height: 18 });
  const eye = small.getContext("2d", { willReadFrequently: true });
  let light = 255;
  let lookedAt = -Infinity;
  const brightness = (t) => {
    if (t - lookedAt < LIGHT_EVERY_MS) return light;
    lookedAt = t;
    eye.drawImage(video, 0, 0, 32, 18);
    const d = eye.getImageData(0, 0, 32, 18).data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    return (light = sum / (d.length / 4));
  };
  const detect = (t, width, height) => {
    const box = crop ? centreSquare(width, height) : null;
    if (!box) return landmarker.detectForVideo(video, t);
    if (square.width !== box.side) square.width = square.height = box.side;
    squared.drawImage(video, box.x, box.y, box.side, box.side, 0, 0, box.side, box.side);
    const seen = landmarker.detectForVideo(square, t);
    return { ...seen, faceLandmarks: (seen.faceLandmarks ?? []).map((points) => fromSquare(points, box, width, height)) };
  };
  return {
    async read(t) {
      const width = video.videoWidth;
      const height = video.videoHeight;
      if (!width || !height) return null;
      if (!landmarker) await prepareCamera();
      let result;
      try { result = detect(t, width, height); } catch (error) {
        if (onCpu) throw error;
        console.warn("측정이 GPU에서 실패해 CPU로 바꾼다", error);
        landmarker = await model("CPU"); onCpu = true;
        return null;
      }
      const blend = Object.fromEntries((result.faceBlendshapes?.[0]?.categories ?? []).map((c) => [c.categoryName, c.score]));
      return { landmarks: result.faceLandmarks?.[0] ?? null, blend, light: brightness(t), width, height };
    },
  };
}

/** 화면에 얼굴 위치를 그리고 싶을 때: 코끝 위치(0..1, 카메라가 본 그대로이며 거울로 뒤집지 않음)와
 *  얼굴 높이를 화면 짧은 변에 견준 비율(측정의 far, near 판정과 같은 기준). */
function faceOf(landmarks, width, height) {
  if (!landmarks) return null;
  const nose = landmarks[LANDMARK.noseTip];
  const top = landmarks[LANDMARK.meshTop];
  const chin = landmarks[LANDMARK.chin];
  return { x: nose.x, y: nose.y, fill: (Math.abs(chin.y - top.y) * height) / Math.min(width, height) };
}

/**
 * 다음 카메라 장면까지 기다린다. 화면 갱신(requestAnimationFrame, 60~120Hz)마다 재면 카메라(보통 30fps)의 같은
 * 장면을 두세 번 세어, 프레임 수로 정한 한도(capture.js zoneTimeoutFrames, maxFrames)에 너무 일찍 닿는다
 * (2026-12-06 진짜 얼굴 시험: 6.5초에 397장, 오른쪽을 보기 전에 끝남). 새 장면이 나올 때만 깨어나게 한다.
 * cancelled()가 참이 되면 기다리기를 그만둔다(촬영이 끝난 뒤 화면 갱신마다 헛돌지 않게). 돌려주는 함수의
 * cancel()은 걸어 둔 requestVideoFrameCallback을 거둔다(장면이 끊긴 채 촬영을 되풀이해도 콜백이 쌓이지 않게).
 */
export function videoFrames(video, cancelled = () => false) {
  if (typeof video?.requestVideoFrameCallback === "function") {
    let id = null;
    const next = () => new Promise((r) => {
      if (cancelled()) { r(); return; }
      id = video.requestVideoFrameCallback(() => { id = null; r(); });
    });
    next.cancel = () => { if (id !== null) video.cancelVideoFrameCallback?.(id); id = null; };
    return next;
  }
  let last = -1;
  const tick = () => new Promise((r) => requestAnimationFrame(r));
  const next = async () => { // requestVideoFrameCallback이 없는 브라우저: 영상 시각이 바뀔 때까지 기다린다
    do await tick(); while (!cancelled() && video.currentTime === last && video.readyState >= 2);
    last = video.currentTime;
  };
  next.cancel = () => {}; // 이 길은 cancelled()로 다음 화면 갱신에 끝난다
  return next;
}

let current = null;

/**
 * 촬영 한 번. 카메라를 열어 video에 보여 주고, 다 모이거나 시간이 다 되거나 stop()할 때까지 측정한다.
 * 한 번에 하나만 돈다: 새로 부르면 앞의 것은 멈춘다.
 *
 * engine     createEngine()으로 만든 엔진. 측정(session)은 여기서 만든다.
 * video      <video> 요소. 거울처럼 보이게 하는 것은 화면 쪽 CSS 몫.
 * onFrame    프레임마다 { report: FrameReport, face: {x, y, fill} | null, tier, t }.
 * onStream   카메라 스트림을 받아 video에 붙인 때 한 번(인자 없음). 권한 대기와 그 뒤를 나눠 잴 때 쓴다.
 * onPlaying  video 재생이 시작된 때 한 번(인자 없음, 첫 판독 전). 연결·재생 오류와 판독 오류를 나눌 때 쓴다.
 * inspect    시험용. 받아들인 장면마다 보정 전후 값(engine.startMeasurement의 inspect, KNOWN_ISSUES 3).
 * 돌려주는 것 { session, cut(), stop(), finished: Promise<{ outcome, measurement, reason? }> }.
 *            outcome: done(다 모임), time(이 실행기의 시간 제한), cut(부르는 쪽이 cut()으로 끊음),
 *            failed(시간 제한이나 cut()에 닿았는데 쓸 만한 프레임이 minFramesAtLimit보다 적음), stopped(stop()).
 *            failed와 stopped면 measurement는 null이다. failed에는 reason이 붙는다: 가장 많이 거절된 이유
 *            (FRAME_REASONS 중 하나). 거절된 장면이 없으면, 장면을 하나도 못 읽었을 때 "none", 쓸 만한 장면만
 *            들어왔는데 모자란 채 끝났을 때(이른 cut(), 얼굴을 본 뒤 카메라나 판독이 멈춤) null. 나머지는 모은 데까지의 Measurement(덜 모였으면
 *            quality가 낮다). 카메라를 못 열거나 측정이 깨지면 finished가 오류로 끝난다.
 *
 * 프레임마다가 아니라 카메라의 새 장면마다 한 번 잰다(videoFrames).
 * 시험용으로 reader(createFrameReader 대신), openStream, nextFrame, now를 바꿔 넣을 수 있다.
 */
export function runCamera({
  engine, video, onFrame = () => {}, onStream = () => {}, onPlaying = () => {}, inspect = null, camera = CAMERA, options = STRICT,
  timeLimitMs = TIME_LIMIT_MS, minFramesAtLimit = MIN_AT_LIMIT,
  reader = null, openStream = openCameraStream, nextFrame = null, now = () => performance.now(),
} = {}) {
  if (!engine?.startMeasurement) throw new Error("runCamera: engine이 필요합니다(createEngine).");
  current?.stop();
  const session = engine.startMeasurement({ source: "camera", options: structuredClone(options), relax: true, inspect });
  let stopped = false;
  let cutting = false;
  let stream = null;
  let wake = null; // 새 장면을 기다리는 중에 stop(), cut()이 오면 바로 깨운다(카메라가 멈춰도 끝날 수 있게)
  const release = () => { // 이 실행이 연결한 스트림만 푼다(같은 video로 새 촬영이 이미 시작됐으면 그것은 건드리지 않는다)
    const mine = stream;
    stream = null;
    mine?.getTracks().forEach((track) => track.stop());
    if (mine && video && video.srcObject === mine) video.srcObject = null;
  };
  let frameWait = null; // 장면 기다리기(videoFrames). 정리할 때 걸어 둔 콜백을 거둔다
  let limit = null; // 얼굴을 처음 본 뒤 시간 제한 타이머. 새 장면이 끊겨도(카메라 멈춤) 끝나게 한다
  let expired = false;
  // 같은 마감의 실제 시각. 판독(detectForVideo)은 동기라 그동안 타이머가 못 돌므로, 판독 직후에 이것으로 다시 본다
  let deadline = null;
  const run = {
    session,
    stop() { stopped = true; clearTimeout(limit); frameWait?.cancel?.(); release(); if (current === run) current = null; wake?.(); },
    /** 다음 프레임에서 모은 데까지로 끝낸다(카메라를 여는 중이면 바로, 장면 없이 failed로). */
    cut() { cutting = true; wake?.(); },
    finished: null,
  };
  current = run;

  const refused = new Map(); // 거절 이유마다 몇 장(failed의 reason)
  let firstFace = null; // 얼굴을 처음 본 시각
  const end = (outcome) => {
    if ((outcome === "time" || outcome === "cut") && session.frames < minFramesAtLimit) {
      run.stop();
      const reason = [...refused].sort((a, b) => b[1] - a[1])[0]?.[0] ?? (firstFace === null ? "none" : null);
      return { outcome: "failed", measurement: null, reason };
    }
    const measurement = outcome === "stopped" ? null : session.finish();
    run.stop();
    return { outcome, measurement };
  };

  run.finished = (async () => {
    try {
      // 권한 응답이나 재생 시작을 기다리는 동안에도 stop(), cut()이 깨운다. 그 뒤 늦게 열린 카메라는 바로 끈다.
      const woken = () => new Promise((r) => { wake = r; });
      const opening = Promise.resolve(openStream(camera));
      const opened = await Promise.race([opening, woken()]);
      wake = null;
      if (stopped || cutting) {
        opening.then((late) => late.getTracks().forEach((track) => track.stop()), () => {});
        return end(stopped ? "stopped" : "cut");
      }
      stream = opened;
      video.srcObject = stream;
      onStream();
      // onStream 안에서 stop()이나 cut()을 불렀으면 재생을 기다리지 않고 끝낸다(아직 wake가 없어 깨울 수 없으므로)
      if (stopped) return end("stopped");
      if (cutting) return end("cut");
      const playing = Promise.resolve(video.play?.());
      await Promise.race([playing, woken()]);
      wake = null;
      if (stopped) { playing.catch(() => {}); return end("stopped"); }
      if (cutting) { playing.catch(() => {}); return end("cut"); }
      onPlaying();
      if (stopped) return end("stopped");
      if (cutting) return end("cut");
      const frames = reader ?? createFrameReader(video);
      const next = nextFrame ?? videoFrames(video, () => stopped);
      frameWait = next;
      while (!stopped) {
        if (cutting) return end("cut");
        await new Promise((r) => { wake = r; next().then(r, r); });
        wake = null;
        if (stopped) break;
        if (cutting) return end("cut");
        if (expired) return end("time");
        const t = now();
        // 판독을 기다리는 동안에도 stop(), cut(), 시간 제한이 깨운다. 그 뒤에 도착한 판독 결과는 버린다.
        let readError = null;
        const seen = await new Promise((r) => { wake = () => r(null); frames.read(t).then(r, (error) => { readError = error; r(null); }); });
        wake = null;
        // 멈춤, 끊음, 마감을 먼저 본다: 그 뒤에 끝난 판독은 성공이든 오류든 버린다
        if (stopped) break;
        if (cutting) return end("cut");
        if (expired || (deadline !== null && performance.now() >= deadline)) return end("time");
        if (readError) throw readError;
        if (!seen) continue;
        if (seen.landmarks) firstFace ??= t;
        if (firstFace !== null && limit === null) {
          deadline = performance.now() + timeLimitMs;
          limit = setTimeout(() => { expired = true; wake?.(); }, timeLimitMs);
        }
        const report = session.addFrame({ landmarks: seen.landmarks, width: seen.width, height: seen.height, t, blend: seen.blend, light: seen.light });
        if (!report.ok && report.reason) refused.set(report.reason, (refused.get(report.reason) ?? 0) + 1);
        onFrame({ report, face: faceOf(seen.landmarks, seen.width, seen.height), tier: session.tier, t });
        if (session.done) return end("done");
        // 얼굴을 처음 본 뒤 시간 제한이 지나면 끝낸다(모자라면 failed). 조건을 끝까지 늦췄으면 모인 대로 일찍 끝낸다.
        const overTime = firstFace !== null && t - firstFace > timeLimitMs;
        if (overTime || (session.tier > 1 && session.frames >= minFramesAtLimit)) return end("time");
      }
      return end("stopped");
    } catch (error) {
      run.stop();
      throw error;
    }
  })();
  return run;
}
