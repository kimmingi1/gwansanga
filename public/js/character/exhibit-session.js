import { message, validateMessage } from "../../../src/contract/events.js";
import { createEngine, loadPartsContent } from "../../../src/engine/api.js";
import { TOPICS } from "../config.js";

const VALUES = { noseWidth: 25, eyeSize: 21, jawCheek: 83, lowerThird: 42 }; // ARTIFICIAL: 시연용 얼굴 비율
const YAW = [0, 14, -14]; // ARTIFICIAL: 시연용 촬영 각도
const RENDER_TIMEOUT_MS = 1500; // ARTIFICIAL: 분석 창 없이도 샘플 진행
const LINE_MS = 2200; // ARTIFICIAL: 기존 샘플 데모 간격
// ARTIFICIAL: 실제 체험에서는 한글 약 5자/초, 최소 5초의 읽기 시간을 보장한다.
export function readingTime(text) {
  return Math.max(5000, Math.ceil(Array.from(text).length / 5 * 1000) + 1000);
}

export async function mountExhibitSession(host, bus, showLine, { capture, speak, wording } = {}) {
  // wording(0~1): 미리 녹음한 풀이만 소리로 낼 때. 표현 고르기를 이 값으로 고정해, 같은 얼굴과 주제면 늘 같은 문장이 나오게 한다.
  // ARTIFICIAL: 샘플 풀이의 문장 선택을 재현할 수 있게 고정한다.
  const engine = createEngine({ content: await loadPartsContent(), random: wording !== undefined ? () => wording : capture ? Math.random : () => 0.42 });
  let reading = null;
  let history = [];
  let preparedDialogue = null;
  let photos = null;
  let camera = null;
  let answer = null;
  let timer;
  let playback;
  const send = (type, payload) => bus.send(message(type, payload));

  function finishAnswer(outcome) {
    const { id: answerId, topic } = answer.utterance;
    answer = null;
    playback?.abort();
    playback = null;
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
    // 자막과 근거 강조는 소리가 실제로 나기 시작할 때 바꾼다. 합성을 기다리는 동안 먼저 바뀌면 말과 어긋난다.
    const begin = () => {
      if (answer?.utterance !== utterance || answer.index === index) return;
      answer.index = index;
      showLine(line.text);
      send("speech.line", { answerId: utterance.id, topic: utterance.topic, index });
    };
    const fallbackMs = capture ? readingTime(line.text) : LINE_MS;
    if (!speak) {
      begin();
      timer = setTimeout(showNextLine, fallbackMs);
      return;
    }
    const current = new AbortController();
    playback = current;
    const onStart = () => { if (playback === current && !current.signal.aborted) begin(); };
    speak(line.text, { signal: current.signal, onStart }).then((played) => {
      if (playback !== current || current.signal.aborted) return;
      begin(); // 소리를 못 냈으면 글로 보여 준다
      timer = setTimeout(showNextLine, played ? 700 : fallbackMs);
    }).catch(() => {
      if (playback !== current || current.signal.aborted) return;
      begin();
      timer = setTimeout(showNextLine, fallbackMs);
    });
  }

  host.onChange(({ state, topic }) => {
    clearTimeout(timer);
    if (answer && state !== "answering") finishAnswer("interrupted");
    if (state === "idle" || state === "greeting") {
      reading = null;
      history = [];
      preparedDialogue = null;
      photos = null;
    }
    if (camera && state !== "measuring") {
      camera.stop();
      camera = null;
    }
    if (state === "measuring" && capture) {
      const run = capture(engine, (progress) => send("measure.progress", progress));
      camera = run;
      run.finished.then(({ measurement, photos: capturedPhotos }) => {
        if (camera !== run) return;
        if (!measurement) throw new Error("얼굴을 충분히 살피지 못했구먼. 다시 찍어 보자.");
        reading = engine.read(measurement);
        photos = capturedPhotos ?? null;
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
      publishPhotos();
      send("reading", { reading });
      timer = setTimeout(() => host.apply("analysisShown"), RENDER_TIMEOUT_MS);
    }
    if (state === "answering") {
      if (!reading || !TOPICS.some(({ id }) => id === topic)) {
        timer = setTimeout(() => host.apply("answerDone"), 0);
        return;
      }
      const utterance = preparedDialogue?.topic === topic ? preparedDialogue
        : engine.answer(wording === undefined ? reading : { ...reading }, topic); // 새 복사본이면 앞서 고른 주제가 표현을 바꾸지 않는다
      preparedDialogue = null;
      answer = { utterance, index: -1 };
      send("answer.start", { answerId: utterance.id, utterance });
      showNextLine();
    }
  });

  // Photos are ephemeral and never leave the same-origin browser channel.
  const publishPhotos = () => {
    if (reading && photos) bus.send({ type: "exhibit.photo", measurementId: reading.measurementId, photos });
  };
  const sync = () => {
    send("sync", { snapshot: host.snapshot, reading, answer });
    publishPhotos();
  };
  bus.on((msg) => {
    if (msg?.type === "hello") sync();
    if (msg?.type === "rendered" && !validateMessage(msg).length &&
        host.snapshot.state === "analyzing" && msg.measurementId === reading?.measurementId) {
      host.apply("analysisShown");
    }
  });
  sync();
  return {
    async ask(question, { signal, topic: hint } = {}) {
      if (!reading || host.snapshot.state !== "qa") return null;
      const sessionReading = reading;
      // Only spoken interpretations, never photos, measurements, or audio.
      const candidates = Object.fromEntries(TOPICS.map(({ id }) => [id, engine.answer(reading, id)]));
      const sources = Object.fromEntries(Object.entries(candidates).map(([id, u]) => [
        id, u.lines.filter((line) => line.evidence.length > 0),
      ]));
      const context = Object.fromEntries(Object.entries(sources).map(([id, lines]) => [id, lines.map(({ text }) => text)]));
      const response = await fetch("/api/dialogue", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, context, history, topic_hint: hint ?? null }), signal,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "dialogue_unavailable");
      if (signal?.aborted || reading !== sessionReading || host.snapshot.state !== "qa") return null;
      if (typeof result.text !== "string" || !result.text.trim()) throw new Error("dialogue_invalid_response");
      const chosen = sources[result.evidence_topic]?.[result.evidence_index];
      history = [...history, { question, answer: [result.text, chosen?.text].filter(Boolean).join(" ").slice(0, 600) }].slice(-6);
      if (chosen) {
        const base = candidates[result.evidence_topic];
        const direct = result.text.replace(/[⟦⟧⟪⟫]/g, "");
        const evidenceIntro = "전통 관상에서는 이런 식으로 풀이한단다.";
        const lines = [
          { text: direct, marked: direct, evidence: [] },
          { text: evidenceIntro, marked: evidenceIntro, evidence: [] },
          chosen,
        ];
        preparedDialogue = { ...base, lines, speech: lines.map((line) => line.text).join(" "), evidence: [...chosen.evidence], memo: [direct] };
        const accepted = host.apply("questionAsked", { topic: base.topic });
        if (!accepted) preparedDialogue = null;
        return accepted ? { started: true } : null;
      }
      return { text: result.text };
    },
  };
}