const TOPIC_WORDS = {
  character: /성격|성향|성품|어떤사람|사람됨|기질|성질/,
  money: /재물|재무|금전|돈|부자|재산|경제|수입|재력|장사|사업|창업|개업|가게|장사운/,
  love: /사랑|연애|결혼|애인|남자친구|여자친구|이성운|애정/,
  bond: /인연|궁합|인간관계|친구관계|귀인|짝꿍|배우자/,
};

export function chooseTopic(text) {
  const normalized = String(text || "").normalize("NFKC").replace(/\s+/g, "");
  const matches = Object.keys(TOPIC_WORDS).filter((topic) => TOPIC_WORDS[topic].test(normalized));
  // A topic word is stronger than generic timing words in a natural question.
  if (matches.length === 1) return matches[0];
  if (matches.length > 1) return null;
  return /시기|언제|올해|내년|앞날|미래|운세|좋은때|운이풀/.test(normalized) ? "timing" : null;
}

// Question intent is separate from the engine's five reading topics.
export function questionIntent(text, topic = chooseTopic(text)) {
  const normalized = String(text || "").normalize("NFKC").replace(/\s+/g, "");
  if (/어디서|어디에|어디가|어디로|어디쯤|어디부터|어느지역|어느동네|어느도시|어느곳|어느지방|어떤지역|어딜/.test(normalized)) {
    return { topic, intent: "where" };
  }
  if (/언제|몇월|몇살|몇년|시기|시점|얼마나걸|올해안|내년안/.test(normalized)) {
    return { topic, intent: "when" };
  }
  return { topic, intent: "general" };
}

export function clarificationFor(question) {
  if (question.intent === "where") {
    return "어느 곳이 좋을지 궁금한 게로구나. 지금은 자유 대화에 연결하지 못해서 구체적인 지역을 이야기할 수 없구먼. 잠시 뒤 다시 물어 보렴.";
  }
  if (question.intent !== "when") return null;
  const subjects = { love: "연애나 사랑", money: "재물", bond: "인연", character: "성격 변화" };
  const subject = subjects[question.topic];
  return subject
    ? subject + "의 시기가 궁금한 게로구나. 얼굴만 보고 정확히 언제 그런 일이 생길지는 알 수 없어. 관련 관상 풀이가 궁금하면 오른쪽 화면에서 주제를 골라 보렴."
    : "언제 일이 풀릴지 궁금한 게로구나. 얼굴만 보고 정확한 날짜나 시기를 알 수는 없어. 어떤 일이 궁금한지 더 말해 보렴.";
}

function wav(samples) {
  const output = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(output);
  const label = (offset, value) => [...value].forEach((char, index) => view.setUint8(offset + index, char.charCodeAt(0)));
  label(0, "RIFF");
  view.setUint32(4, output.byteLength - 8, true);
  label(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 16000, true);
  view.setUint32(28, 32000, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  label(36, "data");
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((value, index) => view.setInt16(44 + index * 2, Math.max(-1, Math.min(0.9999, value)) * 32768, true));
  return output;
}

export const localVoice = ["localhost", "127.0.0.1"].includes(location.hostname) && location.protocol === "http:";

export function bindVoiceQuestion(host, button, status, { beforeRecord, diagnostic, onClarify, onDialogue } = {}) {
  if (!localVoice || !navigator.mediaDevices?.getUserMedia) return;
  let recording = null;
  let request = null;
  let opening = false;
  let turn = 0;

  function refresh() {
    button.hidden = host.snapshot.state !== "qa";
    button.disabled = opening || Boolean(request);
    button.textContent = recording ? "질문 끝내기" : "말로 질문하기";
  }

  async function finish(send) {
    if (!recording) return;
    const { context, stream, samples, used, timer } = recording;
    recording = null;
    clearTimeout(timer);
    stream.getTracks().forEach((track) => track.stop());
    void context.close().catch(() => {});
    if (!send) { refresh(); return; }
    // ARTIFICIAL: reject near-silent recordings, not merely quiet speech.
    const peak = samples.subarray(0, used).reduce((max, value) => Math.max(max, Math.abs(value)), 0);
    if (!used || peak < 0.002) {
      status.textContent = "마이크 소리가 거의 안 들어왔구먼. 입력 장치를 확인해 보렴.";
      refresh();
      return;
    }
    const current = new AbortController();
    request = current;
    status.textContent = "무슨 말인지 알아보는 중이야. 잠시 기다려 보렴.";
    refresh();
    try {
      const response = await fetch("/api/transcribe", {
        method: "POST", headers: { "Content-Type": "audio/wav" },
        body: wav(samples.subarray(0, used)), signal: current.signal,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Transcription unavailable");
      const transcript = String(result.text || "").trim();
      const topic = chooseTopic(transcript);
      const question = questionIntent(transcript, topic);
      if (diagnostic && !current.signal.aborted) diagnostic.textContent = "인식: " + (transcript || "(없음)") + " / 주제: " + (topic || "(미분류)") + " / 의도: " + question.intent;
      if (current.signal.aborted || host.snapshot.state !== "qa") return;
      if (transcript && onDialogue) {
        status.textContent = "네 이야기를 생각해 보고 있어.";
        try {
          if (await onDialogue(transcript, { signal: current.signal, topic })) return;
        } catch (error) {
          if (current.signal.aborted) return;
          if (diagnostic) diagnostic.textContent += " / 대화 오류: " + (error.message === "upstream_401" ? "OpenAI API 인증 실패 (401)" : error.message);
        }
      }
      if (current.signal.aborted || host.snapshot.state !== "qa") return;
      const clarification = clarificationFor(question);
      if (clarification && onClarify) {
        status.textContent = "";
        await onClarify(clarification, { signal: current.signal });
      } else if (topic) {
        status.textContent = "";
        host.apply("questionAsked", { topic });
      } else {
        status.textContent = transcript ? "“" + transcript + "”라고 들었는데 어느 주제인지 모르겠구먼. 오른쪽 화면에서 골라도 좋아." : "말소리를 글로 알아듣지 못했구먼. 다시 말해 보렴.";
      }
    } catch (error) {
      const messages = {
        recognition_model_missing: "음성 인식 모델이 아직 준비되지 않았구먼.",
        recognition_model_failed: "음성 인식 모델을 실행하지 못했구먼.",
        recognition_dependencies_missing: "음성 인식 프로그램 설치를 확인해야겠구먼.",
      };
      if (!current.signal.aborted) status.textContent = messages[error.message] || "음성 인식 서버에 연결하지 못했구먼. 오른쪽 화면에서 골라도 좋아.";
    } finally {
      if (request === current) request = null;
      refresh();
    }
  }

  button.onclick = async () => {
    if (recording) return finish(true);
    beforeRecord?.();
    const generation = turn;
    const context = new AudioContext({ sampleRate: 16000 });
    let stream;
    opening = true;
    refresh();
    try {
      await context.resume();
      if (context.sampleRate !== 16000) throw new Error("Unsupported sample rate");
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      if (generation !== turn || host.snapshot.state !== "qa") return;
      // ARTIFICIAL: cap visitor questions at ten seconds.
      const session = { context, stream, samples: new Float32Array(160000), used: 0 };
      const input = context.createMediaStreamSource(stream);
      const processor = context.createScriptProcessor(2048, 1, 1);
      processor.onaudioprocess = (event) => {
        if (recording !== session) return;
        const chunk = event.inputBuffer.getChannelData(0).subarray(0, session.samples.length - session.used);
        session.samples.set(chunk, session.used);
        session.used += chunk.length;
        if (diagnostic) {
          const level = chunk.reduce((max, value) => Math.max(max, Math.abs(value)), 0);
          diagnostic.textContent = "마이크 입력: " + Math.round(level * 100) + "% / " + (session.used / 16000).toFixed(1) + "초";
        }
        if (session.used === session.samples.length) void finish(true);
      };
      // Keep the processing graph active without feeding microphone audio to speakers.
      const muted = context.createGain();
      muted.gain.value = 0;
      input.connect(processor).connect(muted).connect(context.destination);
      session.timer = setTimeout(() => void finish(true), 10000);
      recording = session;
      status.textContent = "듣고 있어. 다 말했으면 버튼을 눌러 줘.";
    } catch {
      if (generation === turn) status.textContent = "마이크가 안 잡히는구먼. 오른쪽 화면에서 질문을 골라도 좋아.";
    } finally {
      if (recording?.context !== context) {
        stream?.getTracks().forEach((track) => track.stop());
        if (context.state !== "closed") void context.close().catch(() => {});
      }
      opening = false;
      refresh();
    }
  };
  host.onChange(({ state }) => {
    if (diagnostic && (state === "idle" || state === "closing")) diagnostic.textContent = "";
    if (state !== "qa") {
      turn += 1;
      void finish(false);
      request?.abort();
      status.textContent = "";
    }
    refresh();
  });
  refresh();
}

export function mouthAt(alignment, time) {
  const { characters, character_start_times_seconds: starts, character_end_times_seconds: ends } = alignment ?? {};
  const index = starts?.findIndex((start, i) => start <= time && time < ends?.[i]) ?? -1;
  const current = characters?.[index] ?? "";
  const code = current.charCodeAt(0) - 0xac00;
  if (!(code >= 0 && code <= 11171)) {
    // ElevenLabs sometimes supplies romanized Korean.
    const letter = current.toLowerCase();
    if (!/^[a-z]$/.test(letter) || /[bmp]/.test(letter)) return "closed";
    const vowel = /[aeiouy]/.test(letter) ? letter : (characters ?? []).slice(index + 1, index + 4).join("").toLowerCase().match(/^[a-z]*?([aeiouy])/)?.[1];
    if (/[ou]/.test(vowel ?? "")) return "round";
    if (/[eiy]/.test(vowel ?? "")) return "wide";
    return vowel === "a" ? "open" : "closed";
  }
  const vowel = Math.floor(code / 28) % 21;
  const onset = Math.floor(code / 588);
  if ([6, 7, 8, 17].includes(onset) && time - starts[index] < Math.min(0.045, (ends[index] - starts[index]) / 3)) return "closed";
  if ([8, 9, 10, 11, 12, 13, 14, 15, 16, 17].includes(vowel)) return "round";
  return [1, 3, 5, 7, 19, 20].includes(vowel) ? "wide" : "open";
}

const STEP = 0.01; // 소리 크기를 재는 간격(초)
// ARTIFICIAL: 아래 숫자는 신령 인사말 녹음을 재 보고 정했다.
const SILENT = 0.025; // 가장 큰 소리의 이만큼보다 작으면 말이 없는 때로 본다
const LEAD = 0.04; // 그려지는 입이 목표를 따라잡는 시간만큼 미리 움직인다

/** 문장마다 시간표의 처음과 끝을 실제 소리에 맞춘다(시간표가 말보다 앞서는 목소리가 있다). */
export function fitAlignment(alignment, loudness) {
  const { characters, character_start_times_seconds: starts, character_end_times_seconds: ends } = alignment;
  const floor = Math.max(...loudness) * SILENT;
  const heard = (time) => loudness[Math.floor(time / STEP)] > floor;
  const from = [...starts], to = [...ends];
  let first = -1, last = -1;
  const fit = () => {
    if (first < 0) return;
    const a = starts[first], b = ends[last];
    let onset = a, offset = b;
    while (onset < b && !heard(onset)) onset += STEP;
    while (offset > a && !heard(offset)) offset -= STEP;
    if (offset > onset && b > a && onset - a < 0.4 && b - offset < 0.4) {
      const move = (time) => onset + (time - a) * (offset - onset) / (b - a);
      for (let i = first; i <= last; i++) { from[i] = move(starts[i]); to[i] = move(ends[i]); }
    }
    first = last = -1;
  };
  characters.forEach((character, i) => {
    if (/[\p{L}\p{N}]/u.test(character)) { if (first < 0) first = i; last = i; }
    else if (/[.,?!]/.test(character)) fit();
  });
  fit();
  return { characters, character_start_times_seconds: from, character_end_times_seconds: to };
}

/** 소리 크기(0~1). 작게 말하는 대목도 입이 움직이게 둘레에서 가장 큰 소리와 견준다. */
export function openness(loudness) {
  const peak = Math.max(...loudness), near = Math.round(0.35 / STEP);
  const raw = loudness.map((value, i) => {
    if (!(value > peak * SILENT)) return 0;
    const around = Math.max(peak * 0.2, ...loudness.slice(Math.max(0, i - near), i + near));
    return Math.min(1, (value / around) ** 0.6);
  });
  return raw.map((_, i) => { const part = raw.slice(Math.max(0, i - 2), i + 3); return part.reduce((sum, v) => sum + v, 0) / part.length; });
}

/** 때(초)를 넣으면 입 모양과 벌린 정도를 주는 함수. 소리를 읽지 못하면 시간표만 쓴다. */
async function mouthTrack(data) {
  const plain = (time) => ({ shape: mouthAt(data.alignment, time) });
  try {
    if (!data.alignment) return plain;
    const bytes = Uint8Array.from(atob(data.audio_base64), (c) => c.charCodeAt(0));
    const samples = (await new OfflineAudioContext(1, 1, 16000).decodeAudioData(bytes.buffer)).getChannelData(0);
    const size = 16000 * STEP, loudness = [];
    for (let at = 0; at + size <= samples.length; at += size) {
      let sum = 0;
      for (let i = at; i < at + size; i++) sum += samples[i] ** 2;
      loudness.push(Math.sqrt(sum / size));
    }
    if (!(Math.max(...loudness) > 0)) return plain;
    const alignment = fitAlignment(data.alignment, loudness), open = openness(loudness);
    return (time) => {
      const amount = open[Math.floor((time + LEAD) / STEP)] ?? 0;
      return { shape: amount > 0.02 ? mouthAt(alignment, time + LEAD) : "closed", amount };
    };
  } catch { return plain; }
}

/** 벌린 정도(mouthOpen)는 홀로그램만 읽는다. 실사 관상가는 모양만 쓴다. */
export function showMouth(portrait, { shape, amount } = { shape: "closed" }) {
  portrait.dataset.mouth = shape;
  if (amount === undefined) delete portrait.dataset.mouthOpen;
  else portrait.dataset.mouthOpen = amount.toFixed(2);
}

const savedLines = new Map(); // 녹음 파일이 아직 없는 고정 대사: 이 창에서 한 번만 만든다

const jsonResponse = (body) => new Response(body, { headers: { "Content-Type": "application/json" } });

async function requestVoice(text, { asset, voice, signal }) {
  if (asset) {
    const key = voice + ":" + text;
    if (savedLines.has(key)) return jsonResponse(savedLines.get(key));
    const saved = await fetch(asset, { signal });
    if (!voice || !localVoice || saved.status !== 404) return saved;
  }
  const response = await fetch("/api/speech", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(voice ? { text, voice } : { text }), signal,
  });
  if (!asset || !response.ok) return response;
  // 응답을 그대로 두면 그 손님의 체험이 끝날 때 함께 취소되므로 글자로 받아 둔다.
  const body = await response.text();
  savedLines.set(voice + ":" + text, body);
  return jsonResponse(body);
}

/**
 * 미리 녹음한 풀이(assets/voice-spirit/lines.json)에서 문장을 이루는 조각을 찾는다. 녹음할 양을 줄이려고 문장마다 나누고,
 * 두 성향을 묶는 말("~과 ~가 돋보이는 사람")은 쉬는 자리에서 한 번 더 나눴다. 하나라도 없으면 null: 그 줄은 글로 나온다.
 */
export function recordedPieces(text, lines) {
  const pieces = text.split(/(?<=\.) /).flatMap((sentence) => {
    const pair = sentence.match(/^(.*손님은 .+?[가-힣](?:과|와)) (.+돋보이는 .+)$/);
    return pair ? [pair[1] + ",", pair[2]] : [sentence];
  });
  return pieces.every((piece) => lines[piece]) ? pieces.map((piece) => ({ text: piece, file: lines[piece] })) : null;
}

/** voice: 서버가 아는 목소리 이름(없으면 할머니) */
export async function playVoice(text, { asset, voice, signal, portrait, onError, onStart, playRemote }) {
  if (!asset && !localVoice) return false;
  let audio, frame;
  const stop = () => { audio?.pause(); };
  signal.addEventListener("abort", stop, { once: true });
  try {
    const response = await requestVoice(text, { asset, voice, signal });
    if (!response.ok) {
      const failure = await response.json().catch(() => ({}));
      throw new Error(failure.error || "HTTP " + response.status);
    }
    if (!response.headers.get("content-type")?.includes("json")) throw new Error("Invalid audio response");
    const data = await response.json();
    if (signal.aborted) return false;
    if (!data.audio_base64) throw new Error("Missing audio");
    const mouth = voice ? await mouthTrack(data) : (time) => ({ shape: mouthAt(data.alignment, time) });
    if (signal.aborted) return false;
    if (playRemote) {
      // null: 분석 화면이 소리를 시작하지 못했다(음성 켜기를 안 누름 등). 이 화면에서 대신 낸다.
      const played = await playRemote(data, { signal, portrait, onStart, mouth });
      if (played !== null) return played;
      if (signal.aborted) return false;
    }
    audio = new Audio("data:audio/mpeg;base64," + data.audio_base64);
    const ended = new Promise((resolve) => {
      audio.addEventListener("ended", () => resolve(true), { once: true });
      audio.addEventListener("error", () => resolve(false), { once: true });
      signal.addEventListener("abort", () => resolve(false), { once: true });
    });
    await audio.play();
    if (signal.aborted) return false;
    onStart?.();
    const animate = () => {
      showMouth(portrait, mouth(audio.currentTime));
      frame = requestAnimationFrame(animate);
    };
    animate();
    return await ended;
  } catch (error) {
    if (!signal.aborted) onError?.(error.message);
    return false;
  } finally {
    stop();
    signal.removeEventListener("abort", stop);
    cancelAnimationFrame(frame);
    showMouth(portrait);
  }
}