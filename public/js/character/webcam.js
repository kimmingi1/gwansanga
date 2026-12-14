import { runCamera } from "../../../src/engine/api.js";
import { captureFacePhotos } from "./face-photos.js";
import { TIMING } from "../config.js";

const DIRECTION = {
  front: "정면을 보면 돼.",
  left: "고개를 화면 왼쪽으로 살짝 돌려 볼까.",
  right: "이번엔 화면 오른쪽으로 살짝 돌려 볼까.",
};
const ADVICE = {
  dark: "얼굴에 빛이 조금 더 들면 잘 보이겠구먼.",
  none: "얼굴을 화면 가운데에 맞춰 볼까.",
  far: "카메라 쪽으로 조금만 가까이 오면 돼.",
  near: "카메라에서 조금만 뒤로 가면 돼.",
  "off-center": "얼굴을 화면 가운데에 맞춰 볼까.",
  smile: "웃음은 잠깐 거두고 편하게 있어 보렴.",
  "mouth-open": "입은 편하게 다물어 보렴.",
  frown: "얼굴에 힘을 빼고 편하게 있어 보렴.",
  blink: "눈을 편하게 뜨고 있어 보렴.",
  "pitch-up": "턱을 조금만 당겨 보렴.",
  "pitch-down": "고개를 조금만 들어 보렴.",
  roll: "고개가 기울었구먼. 똑바로 세워 보렴.",
};
const ERROR = {
  NotAllowedError: "카메라 사용을 허용하고 다시 시작하면 돼.",
  NotFoundError: "카메라가 안 잡히는구먼. 연결을 한번 살펴봐.",
  NotReadableError: "다른 앱에서 카메라를 쓰고 있나 봐. 그 앱을 닫고 다시 시작하면 돼.",
};

// Experimental stationary capture. The engine owner must validate precision and confidence before exhibition use.
export function frontCaptureOptions(options = {}) {
  // ARTIFICIAL: 본 줄기 엔진의 FRONT_ONLY와 같은 값. 이 갈래에 본 줄기를 합치면 엔진의 것을 가져다 쓴다.
  return { ...options, maxYaw: 12, sideYaw: 12, zones: { front: { min: -12, max: 12, frames: 40 } }, zoneOrder: ["front"] };
}

// 화면에 띄울 사진으로 얼마나 나쁜 장면인지(0이 가장 좋음): 눈을 감거나 내리깔거나 웃으면 커진다.
// 측정에는 쓰지 않는다. ARTIFICIAL.
function photoPenalty(blend = {}) {
  const pair = (name) => ((blend[name + "Left"] ?? 0) + (blend[name + "Right"] ?? 0)) / 2;
  return pair("eyeBlink") + pair("eyeLookDown") + pair("mouthSmile") * 0.5 + (blend.jawOpen ?? 0);
}

export function createWebcamCapture(video, showLine, speakDirection = () => {}, { frontOnly = false } = {}) {
  return (engine, publishProgress) => {
    let run;
    let deadline;
    let photos;
    let penalty = Infinity;
    // Observe the same accepted frame that the measurement session receives.
    const cameraEngine = {
      startMeasurement(options) {
        const session = engine.startMeasurement(frontOnly ? { ...options, options: frontCaptureOptions(options.options) } : options);
        const addFrame = session.addFrame.bind(session);
        session.addFrame = (frame) => {
          const frontal = session.nextZone === "front";
          const report = addFrame(frame);
          // 첫 장면을 그대로 쓰지 않고, 더 나은 장면이 오면 바꾼다.
          const now = photoPenalty(frame.blend);
          if (frontal && report.ok && now < penalty - 0.05) {
            penalty = now;
            const before = photos;
            photos = captureFacePhotos(video, frame.landmarks).catch(() => null).then((next) => next ?? before ?? null);
          }
          return report;
        };
        return session;
      },
    };
    let lastUpdate = -Infinity;
    let spokenZone;
    video.parentElement?.style.setProperty("--capture", "0");

    const finished = (async () => {
      let result;
      try {
        showLine("카메라 사용을 허용하고 정면을 보면 돼.");
        run = runCamera({
          engine: cameraEngine,
          video,
          onFrame({ report, t }) {
            // 권한을 묻고 판독기를 여는 시간은 빼고, 첫 장면부터 제한 시간을 잰다.
            deadline ??= setTimeout(() => run.cut(), TIMING.measureHardLimitMs);
            if (t - lastUpdate < 300) return; // ARTIFICIAL: 진행률 갱신 간격
            lastUpdate = t;
            const { progress, nextZone, reason } = report;
            const guidance = frontOnly
              ? (ADVICE[reason] ?? (reason === "yaw" ? "고개를 돌리지 말고 정면을 바라보렴." : "정면을 보고 잠시만 가만히 있어 보렴.") + " (" + Math.round(progress * 100) + "%)")
              : ADVICE[reason] ?? DIRECTION[nextZone] ?? "어디 보자, 얼굴을 살피고 있어.";
            showLine(guidance);
            video.parentElement?.style.setProperty("--capture", progress.toFixed(3)); // 얼굴 테두리가 차오르는 정도
            if (nextZone !== spokenZone && Object.hasOwn(DIRECTION, nextZone) && (!frontOnly || nextZone === "front")) {
              spokenZone = nextZone;
              speakDirection(nextZone, DIRECTION[nextZone]);
            }
            publishProgress({ progress, nextZone: frontOnly && nextZone ? "front" : nextZone, reason });
          },
        });
        result = await run.finished;
      } catch (error) {
        console.error("Webcam initialization failed:", error);
        const name = error?.name || "UnknownError";
        const detail = error?.message || "";
        const advice = ERROR[name] ?? "카메라 준비가 잘 안 됐구먼.";
        throw new Error(`${advice} (${name}${detail ? ": " + detail : ""})`, { cause: error });
      } finally {
        clearTimeout(deadline);
      }
      const { outcome, measurement, reason } = result;
      if (outcome === "failed") {
        const advice = ADVICE[reason];
        throw new Error(advice
          ? `${advice} 다시 찍어 보자.`
          : "얼굴을 충분히 살피지 못했구먼. 다시 찍어 보자.");
      }
      return { measurement, photos: await photos };
    })();

    return {
      finished,
      stop() {
        clearTimeout(deadline);
        run?.stop();
      },
    };
  };
}
