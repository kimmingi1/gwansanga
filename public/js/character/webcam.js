import { runCamera } from "../../../src/engine/api.js";
import { TIMING } from "../config.js";

const DIRECTION = {
  front: "정면을 보세요.",
  left: "화면 왼쪽으로 고개를 살짝 돌려 주세요.",
  right: "화면 오른쪽으로 고개를 살짝 돌려 주세요.",
};
const ADVICE = {
  dark: "얼굴에 빛이 더 들어오게 해 주세요.",
  none: "얼굴을 화면 가운데에 맞춰 주세요.",
  far: "카메라 쪽으로 조금 가까이 오세요.",
  near: "카메라에서 조금 뒤로 물러나세요.",
  "off-center": "얼굴을 화면 가운데에 맞춰 주세요.",
};
const ERROR = {
  NotAllowedError: "카메라 권한을 허용한 뒤 다시 촬영해 주세요.",
  NotFoundError: "웹캠을 찾지 못했습니다. 연결 상태를 확인해 주세요.",
  NotReadableError: "웹캠을 사용하는 다른 앱을 닫고 다시 촬영해 주세요.",
};

export function createWebcamCapture(video, showLine) {
  return (engine, publishProgress) => {
    let run;
    let deadline;
    let lastUpdate = -Infinity;

    const finished = (async () => {
      let result;
      try {
        showLine("웹캠 접근을 허용하고 정면을 보세요.");
        run = runCamera({
          engine,
          video,
          onFrame({ report, t }) {
            if (t - lastUpdate < 300) return; // ARTIFICIAL: 진행률 갱신 간격
            lastUpdate = t;
            const { progress, nextZone, reason } = report;
            showLine(ADVICE[reason] ?? DIRECTION[nextZone] ?? "얼굴을 살피는 중입니다.");
            publishProgress({ progress, nextZone, reason });
          },
        });
        deadline = setTimeout(() => run.cut(), TIMING.measureHardLimitMs);
        result = await run.finished;
      } catch (error) {
        throw new Error(ERROR[error.name] ?? "촬영을 준비하지 못했습니다. 다시 시도해 주세요.", { cause: error });
      } finally {
        clearTimeout(deadline);
      }
      const { outcome, measurement, reason } = result;
      if (outcome === "failed") {
        const advice = ADVICE[reason];
        throw new Error(advice
          ? `${advice} 다시 촬영해 주세요.`
          : "얼굴을 충분히 측정하지 못했습니다. 다시 촬영해 주세요.");
      }
      return measurement;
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
