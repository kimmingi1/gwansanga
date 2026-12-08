import { message, validateMessage } from "../../../src/contract/events.js";
import { createEngine, loadPartsContent } from "../../../src/engine/api.js";
import { TOPICS } from "../config.js";

const VALUES = { noseWidth: 25, eyeSize: 21, jawCheek: 83, lowerThird: 42 }; // ARTIFICIAL: 시연용 얼굴 비율
const YAW = [0, 14, -14]; // ARTIFICIAL: 시연용 촬영 각도
const RENDER_TIMEOUT_MS = 1500; // ARTIFICIAL: 분석 창 없이도 샘플 진행
const LINE_MS = 2200; // ARTIFICIAL: 음성 없는 자막 데모

export async function mountExhibitSession(host, bus, showLine, { capture } = {}) {
  // ARTIFICIAL: 샘플 풀이의 문장 선택을 재현할 수 있게 고정한다.
  const engine = createEngine({ content: await loadPartsContent(), random: capture ? Math.random : () => 0.42 });
  let reading = null;
  let camera = null;
  let answer = null;
  let timer;
  const send = (type, payload) => bus.send(message(type, payload));

  function finishAnswer(outcome) {
    const { id: answerId, topic } = answer.utterance;
    answer = null;
    send("answer.end", { answerId, topic, outcome });
  }

  function showNextLine() {
    const { utterance } = answer;
    const index = answer.index + 1;
    const line = utterance.lines[index];
    if (!line) {
      finishAnswer("done");
      timer = setTimeout(() => host.apply("answerDone"), 0);
      return;
    }
    answer.index = index;
    showLine(line.text);
    send("speech.line", { answerId: utterance.id, topic: utterance.topic, index });
    timer = setTimeout(showNextLine, LINE_MS);
  }

  host.onChange(({ state, topic }) => {
    clearTimeout(timer);
    if (answer && state !== "answering") finishAnswer("interrupted");
    if (state === "idle" || state === "greeting") reading = null;
    if (camera && state !== "measuring") {
      camera.stop();
      camera = null;
    }
    if (state === "measuring" && capture) {
      const run = capture(engine, (progress) => send("measure.progress", progress));
      camera = run;
      run.finished.then((measurement) => {
        if (camera !== run) return;
        if (!measurement) throw new Error("얼굴을 충분히 측정하지 못했습니다. 다시 촬영해 주세요.");
        reading = engine.read(measurement);
        send("measure.result", { measurement });
        host.apply("measureDone");
      }).catch((error) => {
        if (camera !== run) return;
        host.apply("measureFailed");
        showLine(error.message);
      });
    }
    if (state === "analyzing") {
      if (!capture) {
        const session = engine.startMeasurement({ source: "sample" });
        // ARTIFICIAL: 시연용 프레임 수와 간격.
        for (let i = 0; i < 60; i += 1) {
          session.addValues({ values: VALUES, pose: { yaw: YAW[i % 3], pitch: 0, roll: 0 }, t: i * 33 });
        }
        reading = engine.read(session.finish());
      }
      if (!reading) return;
      send("reading", { reading });
      timer = setTimeout(() => host.apply("analysisShown"), RENDER_TIMEOUT_MS);
    }
    if (state === "answering") {
      if (!reading || !TOPICS.some(({ id }) => id === topic)) {
        timer = setTimeout(() => host.apply("answerDone"), 0);
        return;
      }
      const utterance = engine.answer(reading, topic);
      answer = { utterance, index: -1 };
      send("answer.start", { answerId: utterance.id, utterance });
      showNextLine();
    }
  });

  const sync = () => send("sync", { snapshot: host.snapshot, reading, answer });
  bus.on((msg) => {
    if (msg?.type === "hello") sync();
    if (msg?.type === "rendered" && !validateMessage(msg).length &&
        host.snapshot.state === "analyzing" && msg.measurementId === reading?.measurementId) {
      host.apply("analysisShown");
    }
  });
  sync();
}
