// 개발용 조작판(?dev=1). 카메라와 마이크가 아직 없으니 버튼으로 사건을 일으킨다.
// 실제 부스에서는 주소에 dev=1을 붙이지 않으면 보이지 않는다.

import { allowedEvents } from "./flow.js";
import { TOPICS } from "./config.js";

export function isDev() {
  return new URLSearchParams(location.search).get("dev") === "1";
}

export function mountDev(container, fire) {
  const box = document.createElement("div");
  box.className = "dev";
  box.dataset.testid = "dev";
  container.append(box);
  return function update(state) {
    box.replaceChildren();
    const title = document.createElement("b");
    title.textContent = "개발용 조작판";
    box.append(title);
    for (const event of allowedEvents(state)) {
      if (event === "questionAsked") {
        for (const t of TOPICS) box.append(button(`질문: ${t.label}`, () => fire(event, { topic: t.id }), `q-${t.id}`));
      } else {
        box.append(button(event, () => fire(event), event));
      }
    }
  };
}

function button(label, onClick, id) {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = label;
  b.dataset.testid = id;
  b.addEventListener("click", onClick);
  return b;
}
