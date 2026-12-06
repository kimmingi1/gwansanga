// 한 컴퓨터의 두 창(세로 캐릭터 화면, 큰 분석 화면)이 서로 말을 주고받는 통로.
// 같은 브라우저, 같은 주소(origin)의 창끼리만 통한다. 인터넷이 없어도 된다.
// 자기 자신이 보낸 말은 자기에게 오지 않는다 (BroadcastChannel의 성질).

import { CHANNEL } from "./config.js";

export function createBus(name = CHANNEL) {
  const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(name);
  const handlers = new Set();
  if (channel) channel.onmessage = (e) => handlers.forEach((h) => h(e.data));
  return {
    supported: !!channel,
    send(message) {
      channel?.postMessage(message);
    },
    on(handler) {
      handlers.add(handler);
      return () => handlers.delete(handler);
    },
    close() {
      channel?.close();
    },
  };
}
