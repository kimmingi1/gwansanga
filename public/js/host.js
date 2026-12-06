// 체험의 상태를 쥐고 있는 쪽. 캐릭터 화면(character.html)이 맡는다.
// 사건(event)을 받아 흐름(flow.js)대로 상태를 바꾸고, 바뀐 상태를 두 화면에 알린다.
// 나중에 카메라(얼굴 인식), 마이크(질문), 촬영 코드가 이 host.apply()를 부르게 된다.

import { transition } from "./flow.js";
import { TIMING } from "./config.js";

export function createHost(bus, { auto = false } = {}) {
  let snapshot = { state: "idle", topic: null, turn: 0, at: Date.now() };
  let timer = null;
  const listeners = new Set();

  const publish = () => {
    bus.send({ type: "state", snapshot });
    listeners.forEach((l) => l(snapshot));
  };

  // 자동 진행(?auto=1): 시험할 때 사람이 버튼을 누르지 않아도 흐름이 한 바퀴 돈다.
  function arm() {
    clearTimeout(timer);
    if (!auto) return;
    const next = {
      greeting: ["greetingDone", TIMING.greetingMs],
      measuring: ["measureDone", TIMING.measureHardLimitMs],
      qa: ["silence", TIMING.qaSilenceMs],
      closing: ["reset", TIMING.closingMs],
    }[snapshot.state];
    if (next) timer = setTimeout(() => apply(next[0]), next[1]);
  }

  function apply(event, data = {}) {
    const state = transition(snapshot.state, event);
    if (state === snapshot.state) return false;
    snapshot = {
      state,
      topic: event === "questionAsked" ? (data.topic ?? null) : state === "qa" || state === "idle" ? null : snapshot.topic,
      turn: snapshot.turn + (event === "questionAsked" ? 1 : 0),
      at: Date.now(),
    };
    publish();
    arm();
    return true;
  }

  return {
    apply,
    broadcast: publish,
    get snapshot() {
      return snapshot;
    },
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
