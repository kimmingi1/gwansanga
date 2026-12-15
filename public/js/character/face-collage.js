// 분석 화면 시안(design=1): 왼쪽은 관객 얼굴 콜라주와 측정선, 오른쪽은 제목, 아홉 부위, 풀이.
// 수치는 모두 이번 측정(Reading.parts[].display)이다. 값이 없으면 선만 긋고 숫자는 적지 않는다.

const NS = "http://www.w3.org/2000/svg";
const W = 960;
const H = 760;
const FACE = { x: 455, y: 375, height: 520 }; // ARTIFICIAL: 그림 안에서 얼굴이 놓일 자리와 크기
const REST = "얼굴은 당신을 얼마나 설명할 수 있을까?";

// 화면 부위 → 엔진 부위 id(parts.json). 앞의 id가 그 부위를 대표하는 값이다.
export const REGIONS = [
  { id: "forehead", label: "이마", photo: "forehead", parts: ["forehead"] },
  { id: "brow", label: "눈썹", photo: "brow", parts: ["browLength", "browTilt", "browArch", "browEyeGap", "browInnerGap"] },
  { id: "eye", label: "눈", photo: "eye", parts: ["eyeSize", "eyeOpen", "eyeTilt", "eyeGap", "eyeAsym"] },
  { id: "nose", label: "코", photo: "noseTip", parts: ["noseWidth", "noseLength"] },
  { id: "cheek", label: "광대", photo: "leftCheek", parts: ["cheek"] },
  { id: "philtrum", label: "인중", photo: "philtrum", parts: ["philtrum"] },
  { id: "mouth", label: "입", photo: "mouth", parts: ["mouthFace", "lipFull", "lipRatio", "mouthLift"] },
  { id: "chin", label: "턱", photo: "chin", parts: ["jaw", "chin"] },
  { id: "outline", label: "얼굴 윤곽", photo: "face", parts: ["faceShape", "thirds", "symmetry"] },
];
export const regionOf = (partId) => REGIONS.find(({ parts }) => parts.includes(partId))?.id ?? null;

// 사진이 없을 때 그리는 선 얼굴(한 장면 = 960×760, 얼굴은 FACE 자리). 실제 측정이 아니라 자리 안내다. ARTIFICIAL
const SKETCH = [
  "M455 115C590 115 648 225 648 350C648 500 560 635 455 635C350 635 262 500 262 350C262 225 320 115 455 115Z",
  "M300 292C330 268 375 264 418 282M492 282C535 264 580 268 610 292",
  "M312 340C335 316 385 316 410 344C385 360 337 360 312 340ZM500 344C525 316 575 316 598 340C573 360 525 360 500 344Z",
  "M361 324a15 15 0 1 0 .1 0M549 324a15 15 0 1 0 .1 0",
  "M436 340C432 390 418 420 412 440C410 462 432 462 455 468C478 462 500 462 498 440C492 420 478 390 474 340",
  "M448 480V500M462 480V500",
  "M385 530C410 518 440 514 455 520C470 514 500 518 525 530C500 560 410 560 385 530ZM385 530C430 534 480 534 525 530",
  "M425 590C445 600 465 600 485 590",
].join("");
// 부위 칸에 보일 선 얼굴의 자리: x, y, 너비, 높이
const SKETCH_VIEW = { forehead: [277, 108, 355, 190], brow: [285, 235, 160, 80], eye: [285, 300, 120, 68], nose: [375, 385, 160, 95], cheek: [245, 318, 225, 120], philtrum: [385, 455, 140, 75], mouth: [370, 495, 170, 80], chin: [345, 555, 220, 95], outline: [180, 95, 550, 560] };

// 오려 낸 조각: 꼭짓점, 이름표 자리, 조각 안의 점. 시안 그림의 자리를 그대로 옮겼다.
const CUTOUTS = [
  { region: "eye", photo: "eye", points: [[700, 139], [928, 117], [898, 312], [640, 287]], label: [880, 52], bend: [782, 68], pin: [738, 226], from: "eyeRightOuter", to: [646, 275] },
  { region: "nose", photo: "noseTip", points: [[34, 376], [183, 354], [277, 474], [88, 571]], label: [52, 302], bend: [76, 316], pin: [132, 450], from: "noseLeft", to: [228, 411] },
  { region: "mouth", photo: "mouth", points: [[676, 502], [918, 510], [886, 622], [752, 640], [616, 622]], label: [862, 668], bend: [764, 684], pin: null, from: "lip", to: [764, 684] },
];

function el(name, attributes = {}, ...children) {
  const node = document.createElementNS(NS, name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  node.append(...children);
  return node;
}
const html = (name, className, ...children) => {
  const node = document.createElement(name);
  if (className) node.className = className;
  node.append(...children);
  return node;
};
const path = (points, closed = false) => "M" + points.map((p) => p.map((v) => v.toFixed(1)).join(" ")).join("L") + (closed ? "Z" : "");

const GAIN = ["R", "G", "B"].map((c) => `<feFunc${c} class="fc-gain" type="gamma" exponent="1"/>`).join("").replace(/^(.*)$/, "<feComponentTransfer>$1</feComponentTransfer>");
// 모습: cyber(네온, 기본)와 paper(종이 시안). 주소에 look=paper를 붙이면 종이로 돌아간다.
const tables = (r, g, b) => `<feFuncR type="table" tableValues="${r}"/><feFuncG type="table" tableValues="${g}"/><feFuncB type="table" tableValues="${b}"/>`;
const LOOKS = {
  paper: {
    skin: 0.72,
    sky: ["#e0786a", "#e58a70", "#a0688a", "#3a479a"],
    duo: tables(".17 .62 .90 .93 .97", ".17 .36 .49 .56 .74", ".44 .52 .44 .48 .62"),
    indigo: tables(".14 .32 .93", ".17 .35 .60", ".46 .66 .60"),
    gray: tables("0 .52 1", "0 .51 .99", "0 .48 .93"),
  },
  cyber: {
    skin: 0.16, // 피부색을 덜어 내야 네온 빛이 깨끗하게 얹힌다
    sky: ["#12062e", "#3b0a5e", "#7a0f7c", "#06182f"],
    duo: tables(".02 .16 .46 .86 1", ".01 .04 .07 .16 .62", ".08 .34 .58 .66 .86"),
    indigo: tables(".01 .02 .40", ".05 .50 1", ".12 .62 1"),
    gray: tables(".01 .22 .86", ".04 .48 1", ".10 .58 1"),
  },
};
const FACE_LIGHT = 0.56; // ARTIFICIAL: 화면 사진에서 얼굴이 가질 밝기
const defsOf = (look) => `
  <linearGradient id="fc-sky" x1="0.2" y1="0" x2="0.1" y2="1">${look.sky.map((c, i) => `<stop offset="${[0, 0.5, 0.68, 1][i]}" stop-color="${c}"/>`).join("")}</linearGradient>
  <filter id="fc-duo" color-interpolation-filters="sRGB">${GAIN}<feColorMatrix type="saturate" values="0"/><feComponentTransfer>${look.duo}</feComponentTransfer></filter>
  <filter id="fc-indigo" color-interpolation-filters="sRGB">${GAIN}<feColorMatrix type="saturate" values="0"/><feComponentTransfer>${look.indigo}</feComponentTransfer></filter>
  <filter id="fc-skin" color-interpolation-filters="sRGB">${GAIN}<feColorMatrix type="saturate" values="${look.skin}"/><feComponentTransfer><feFuncR type="linear" slope="1.1" intercept="-.02"/><feFuncG type="linear" slope="1.04" intercept="-.03"/><feFuncB type="linear" slope=".98" intercept="-.02"/></feComponentTransfer></filter>
  <filter id="fc-gray" color-interpolation-filters="sRGB">${GAIN}<feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncR type="linear" slope="1.25" intercept="-.1"/><feFuncG type="linear" slope="1.25" intercept="-.1"/><feFuncB type="linear" slope="1.25" intercept="-.1"/></feComponentTransfer><feComponentTransfer>${look.gray}</feComponentTransfer></filter>
  <filter id="fc-split" x="-5%" y="-5%" width="110%" height="110%" color-interpolation-filters="sRGB"><feColorMatrix in="SourceGraphic" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="r"/><feOffset in="r" dx="-3.5" result="r2"/><feColorMatrix in="SourceGraphic" values="0 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 1 0" result="gb"/><feOffset in="gb" dx="2.5" result="gb2"/><feBlend in="r2" in2="gb2" mode="screen"/></filter>
  <linearGradient id="fc-neon" x1="0" y1=".2" x2="1" y2=".5"><stop offset="0" stop-color="#00e5ff"/><stop offset=".4" stop-color="#6f7fb0"/><stop offset=".6" stop-color="#9a74b4"/><stop offset="1" stop-color="#ff1f8f"/></linearGradient>
  <filter id="fc-soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="13"/></filter>
  <filter id="fc-edge" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="30"/></filter>
  <filter id="fc-grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" seed="7"/><feColorMatrix values="0 0 0 0 .12  0 0 0 0 .08  0 0 0 0 .14  1.5 0 0 0 -.62"/></filter>`;

// 바닥의 원근 격자
function floor() {
  const horizon = 560;
  const lines = [];
  for (let x = -14; x <= 14; x += 1) lines.push([[W / 2 + x * 34, horizon], [W / 2 + x * 190, H + 60]]);
  for (let i = 0; i < 9; i += 1) { const y = horizon + 220 * (i / 8) ** 2; lines.push([[-W, y], [W * 2, y]]); }
  return el("path", { class: "fc-floor", d: lines.map((line) => path(line)).join("") });
}

/** root 안에 화면을 한 번 만들고 update(view)로 바꾼다. onPick(regionId): 부위 칸을 눌렀을 때. */
export function mountFaceCollage(root, { onPick = () => {}, look = "cyber" } = {}) {
  const cyber = look !== "paper";
  const palette = LOOKS[cyber ? "cyber" : "paper"];
  root.classList.toggle("fc-cyber", cyber);
  const defs = el("defs");
  defs.innerHTML = defsOf(palette);
  const scene = el("g");
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: "xMidYMid meet", role: "img", "aria-label": "얼굴 사진과 측정선" }, defs,
    el("rect", { x: -W, y: 0, width: W * 3, height: H, fill: "url(#fc-sky)" }),
    el("rect", { x: -W, y: -H, width: W * 3, height: H + 1, fill: palette.sky[0] }),
    el("rect", { x: -W, y: H - 1, width: W * 3, height: H, fill: palette.sky[3] }),
    ...(cyber ? [floor()] : []),
    scene,
    el("rect", { class: "fc-grain", x: -W / 4, y: -H / 4, width: W * 1.5, height: H * 1.5, filter: "url(#fc-grain)" }));
  const art = html("div", "fc-art", svg);
  if (cyber) {
    const seal = html("div", "fc-seal", "觀相");
    seal.setAttribute("aria-hidden", "true");
    art.append(html("div", "fc-sweep"), html("div", "fc-scanlines"), html("div", "fc-hud"), seal);
  }

  const title = document.createElement("h1");
  const titleImage = document.createElement("img");
  titleImage.src = "assets/analysis-title.png";
  titleImage.alt = "얼굴을 읽는 방식";
  title.append(titleImage);
  const grid = html("div", "fc-parts");
  const tiles = new Map(REGIONS.map((region) => {
    const image = document.createElement("img");
    image.alt = "";
    image.hidden = true;
    const button = html("button", "", html("span", "fc-tile", el("svg", { class: "fc-sketch", viewBox: SKETCH_VIEW[region.id].join(" "), "aria-hidden": "true" }, el("path", { d: SKETCH })), image), html("span", "", region.label));
    button.type = "button";
    button.onclick = () => onPick(region.id);
    grid.append(button);
    return [region.id, { button, image }];
  }));
  const evidence = html("div", "fc-evidence");
  const topicSlot = html("div", "fc-topics");
  const question = html("p", "fc-question");
  const reading = html("p", "fc-reading");
  reading.setAttribute("aria-live", "polite");
  const paper = html("div", "fc-paper", title, grid, evidence, topicSlot, html("div", "fc-foot", question, reading));
  root.append(art, paper);

  // 풀이가 길어도 화면 밖으로 넘치지 않게: 먼저 사진 칸을 낮추고, 그래도 넘치면 글씨를 줄인다.
  function fit() {
    reading.style.fontSize = "";
    root.classList.remove("fc-tight");
    const over = () => paper.scrollHeight > paper.clientHeight + 1;
    if (over()) root.classList.add("fc-tight");
    let size = parseFloat(getComputedStyle(reading).fontSize);
    while (over() && size > 14) reading.style.fontSize = (size -= 1) + "px";
  }
  addEventListener("resize", fit);

  let urls = {};
  let shown; // 아직 아무것도 그리지 않음
  let marks = new Map();

  function clear() {
    for (const url of Object.values(urls)) URL.revokeObjectURL(url);
    urls = {};
  }

  // 사진이 없을 때(대기, 촬영 중): 선으로만 그린 빈 얼굴. 촬영이 진행된 만큼 위에서부터 밝아진다.
  const readArea = el("rect", { x: 200, y: 100, width: 520, height: 0 });
  function drawEmpty() {
    marks = new Map();
    scene.replaceChildren(
      el("path", { class: "fc-line fc-ghost", d: SKETCH }),
      el("clipPath", { id: "fc-read" }, readArea),
      el("path", { class: "fc-line fc-found", d: SKETCH, "clip-path": "url(#fc-read)" }),
      el("circle", { class: "fc-line fc-thin", cx: FACE.x, cy: FACE.y, r: 300 }),
      el("path", { class: "fc-line fc-thin", d: path([[FACE.x, 20], [FACE.x, 740]]) }),
      ...[0.36, 0.67].map((k) => el("path", { class: "fc-line fc-thin fc-dash", d: path([[150, FACE.y + FACE.height * (k - 0.5)], [770, FACE.y + FACE.height * (k - 0.5)]]) })));
  }

  function drawFace(layout, value) {
    // 어두운 사진만 밝힌다(화면 표시뿐, 측정과 상관없다). 지나치게 밝히면 잡티가 도드라져 2.4배에서 멈춘다.
    const light = Math.min(0.95, Math.max(0.05, layout.light ?? FACE_LIGHT));
    const exponent = light < FACE_LIGHT ? 0.85 : 1;
    const amplitude = Math.min(2.4, Math.max(1, FACE_LIGHT / light ** exponent));
    for (const node of defs.querySelectorAll(".fc-gain")) {
      node.setAttribute("exponent", exponent);
      node.setAttribute("amplitude", amplitude.toFixed(3));
    }
    root.style.setProperty("--fc-light", Math.max(1, amplitude * light ** (exponent - 1)).toFixed(3));
    const faceTop = layout.points.top[1];
    const height = FACE.height / (layout.points.chin[1] - faceTop);
    const width = height * layout.aspect;
    const centre = (layout.points.faceLeft[0] + layout.points.faceRight[0]) / 2;
    const left = FACE.x - centre * width;
    const top = FACE.y - FACE.height / 2 - faceTop * height;
    const P = Object.fromEntries(Object.entries(layout.points).map(([k, [x, y]]) => [k, [left + x * width, top + y * height]]));
    const oval = layout.oval.map(([x, y]) => [left + x * width, top + y * height]);
    const photo = (extra) => el("image", { href: urls.portrait, x: left, y: top, width, height, preserveAspectRatio: "none", ...extra });
    const inset = 44;
    const text = (x, y, content, attributes = {}) => el("text", { x, y, ...attributes }, content);

    scene.replaceChildren(
      // 장면 둘레는 바탕색으로 풀어 준다. 얼굴은 제 색, 나머지는 두 가지 색으로.
      el("mask", { id: "fc-frame", maskUnits: "userSpaceOnUse", x: -W, y: -H, width: W * 3, height: H * 3 },
        el("rect", { x: left + inset, y: top + inset, width: width - inset * 2, height: height - inset * 2, fill: "#fff", filter: "url(#fc-edge)" })),
      el("mask", { id: "fc-oval", maskUnits: "userSpaceOnUse", x: 0, y: -H, width: W, height: H * 3 }, el("path", { d: path(oval, true), fill: "#fff", filter: "url(#fc-soft)" })),
      el("g", { mask: "url(#fc-frame)" }, photo({ filter: "url(#fc-duo)" })),
      el("g", { mask: "url(#fc-oval)", ...(cyber ? { filter: "url(#fc-split)" } : {}) }, photo({ filter: "url(#fc-skin)" })));
    if (cyber) {
      // 얼굴 왼쪽은 청록, 오른쪽은 자홍 빛. 그 위에 잰 점들을 찍는다.
      scene.append(el("g", { class: "fc-tint", mask: "url(#fc-oval)" }, el("rect", { x: P.faceLeft[0] - 30, y: FACE.y - FACE.height / 2 - 30, width: P.faceRight[0] - P.faceLeft[0] + 60, height: FACE.height + 60, fill: "url(#fc-neon)" })));
      if (layout.mesh) scene.append(el("path", { class: "fc-mesh", d: layout.mesh.map(([x, y]) => `M${(left + x * width).toFixed(1)} ${(top + y * height).toFixed(1)}h.01`).join("") }));
    }

    // 왼쪽 아래: 같은 얼굴의 푸른 조각
    if (urls.eye) scene.append(el("image", { href: urls.eye, x: 0, y: 604, width: 148, height: 156, preserveAspectRatio: "xMidYMid slice", filter: "url(#fc-indigo)" }));
    for (const [x, y, w, h] of [[112, 722, 70, 38], [868, 708, 92, 52], [812, 738, 60, 22]]) scene.append(el("rect", { class: "fc-block", x, y, width: w, height: h }));

    // 측정선
    const radius = FACE.height * 0.56;
    const across = (y, reach) => el("path", { class: "fc-line fc-thin fc-dash", d: path([[FACE.x - reach, y], [FACE.x + reach, y]]) });
    const ruler = Math.min(P.eyeLeftInner[1], P.eyeRightInner[1]) - 104;
    scene.append(
      el("circle", { class: "fc-line fc-thin", cx: FACE.x, cy: FACE.y, r: radius }),
      el("path", { class: "fc-line", d: path([[P.top[0], 14], [P.chin[0], 746]]) }),
      across(P.glabella[1], 250), across(P.noseBase[1], 250), across(P.chin[1], 330),
      el("path", { class: "fc-line fc-thin", d: path([P.chin, [P.faceRight[0] + 40, P.glabella[1] - 120]]) }),
      el("path", { class: "fc-line fc-thin", d: path([P.chin, [P.faceLeft[0] - 40, P.glabella[1] - 120]]) }));
    if (value("eyeGap")) {
      const [a, b] = [P.eyeLeftInner, P.eyeRightInner];
      scene.append(
        el("path", { class: "fc-line fc-dash", d: path([a, [a[0], ruler]]) + path([b, [b[0], ruler]]) }),
        el("path", { class: "fc-line", d: path([[a[0], ruler], [b[0], ruler]]) + `M${a[0] + 7} ${ruler - 4}l-7 4l7 4M${b[0] - 7} ${ruler - 4}l7 4l-7 4` }),
        text((a[0] + b[0]) / 2, ruler - 9, value("eyeGap"), { class: "fc-number", "text-anchor": "middle" }));
    }

    // 부위 표시(말하는 부위를 밝힐 때)
    marks = new Map();
    const box = (names, [px, py], region) => {
      const xs = names.map((n) => P[n][0]);
      const ys = names.map((n) => P[n][1]);
      const x = Math.min(...xs) - px;
      const y = Math.min(...ys) - py;
      const mark = el("rect", { class: "fc-mark", x, y, width: Math.max(...xs) + px - x, height: Math.max(...ys) + py - y });
      marks.set(region, [mark]);
      scene.append(mark);
    };
    box(["top", "glabella"], [110, -8], "forehead");
    box(["eyeLeftInner", "eyeRightInner"], [112, 52], "brow");
    box(["eyeLeftInner", "eyeRightInner"], [104, 26], "eye");
    box(["noseLeft", "noseRight", "glabella", "noseBase"], [14, 6], "nose");
    box(["noseBase", "lip"], [34, -4], "philtrum");
    box(["mouthLeft", "mouthRight", "lip"], [12, 30], "mouth");
    box(["mouthLeft", "mouthRight", "chin"], [40, -34], "chin");
    const outline = el("path", { class: "fc-mark", d: path(oval, true) });
    marks.set("outline", [outline]);
    const cheeks = [P.faceLeft, P.faceRight].map(([x], i) => el("ellipse", { class: "fc-mark", cx: x + (i ? -56 : 56), cy: (P.noseBase[1] + P.eyeLeftInner[1]) / 2 + 14, rx: 50, ry: 42 }));
    marks.set("cheek", cheeks);
    scene.append(outline, ...cheeks);
    // 눈썹은 눈 위쪽만
    marks.get("brow")[0].setAttribute("height", 46);

    // 오려 낸 조각
    for (const cut of CUTOUTS) {
      if (!urls[cut.photo]) continue;
      const xs = cut.points.map(([x]) => x);
      const ys = cut.points.map(([, y]) => y);
      const region = REGIONS.find(({ id }) => id === cut.region);
      const clip = `fc-clip-${cut.region}`;
      const group = el("g", { class: "fc-cut" },
        el("clipPath", { id: clip }, el("path", { d: path(cut.points, true) })),
        el("image", { href: urls[cut.photo], x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys), preserveAspectRatio: "xMidYMid slice", "clip-path": `url(#${clip})`, filter: "url(#fc-gray)" }),
        el("path", { class: "fc-cut-edge", d: path(cut.points, true) }));
      if (cyber) group.querySelector("image").setAttribute("filter", "url(#fc-gray) url(#fc-split)");
      const [lx, ly] = cut.label;
      const anchor = P[cut.from];
      const under = cut.region === "mouth";
      const callout = el("g", { class: "fc-callout" },
        el("path", { class: "fc-line", d: path([anchor, cut.to]) + (cut.pin ? path([cut.pin, cut.bend]) : "") + path([cut.bend, [under ? lx - 24 : lx + (cut.region === "nose" ? 26 : -34), cut.bend[1]]]) }),
        el("circle", { class: "fc-dot", cx: anchor[0], cy: anchor[1], r: 5 }),
        ...(cut.pin ? [el("circle", { class: "fc-dot", cx: cut.pin[0], cy: cut.pin[1], r: 4 })] : []),
        text(lx, ly, region.label, { class: "fc-name", "text-anchor": "middle" }),
        el("path", { class: "fc-line fc-thin", d: path([[lx - 32, ly + 10], [lx + 32, ly + 10]]) }),
        text(lx, ly + 32, value(region.parts[0]) ?? "", { class: "fc-number", "text-anchor": "middle" }));
      scene.append(group, callout);
      marks.get(cut.region).push(group);
    }

    // 왼쪽 위: 이번 측정
    const rows = [["얼굴 가로세로", value("faceShape")], ["눈 사이", value("eyeGap")], ["턱 폭", value("jaw")]].filter(([, v]) => v);
    scene.append(text(36, 48, "이번 측정", { class: "fc-name" }), el("path", { class: "fc-line", d: path([[34, 60], [256, 60]]) }));
    rows.forEach(([name, v], i) => scene.append(
      text(36, 92 + i * 30, name, { class: "fc-small" }),
      text(254, 92 + i * 30, v, { class: "fc-number", "text-anchor": "end" }),
      el("path", { class: "fc-line fc-thin fc-dash", d: path([[34, 100 + i * 30], [256, 100 + i * 30]]) })));
  }

  return {
    topicSlot,
    /**
     * photos: 이번 측정의 사진 묶음(없으면 null). parts: Reading.parts. active: 지금 말하는 엔진 부위 id 목록.
     * text: 붉은 칸에 쓸 글(없으면 작품의 물음). question: 그 위 작은 제목.
     */
    update({ photos, parts = [], active = [], text, question: heading = "", progress = 0 }) {
      readArea.setAttribute("height", (550 * Math.min(1, Math.max(0, progress))).toFixed(1));
      const byId = new Map(parts.map((part) => [part.id, part]));
      const key = photos && parts.length ? photos : null;
      if (shown !== key) {
        shown = key;
        clear();
        if (key) urls = Object.fromEntries(Object.entries(key).filter(([, v]) => v instanceof Blob).map(([k, v]) => [k, URL.createObjectURL(v)]));
        for (const { id, photo } of REGIONS) {
          const { image } = tiles.get(id);
          image.hidden = !urls[photo];
          if (urls[photo]) image.src = urls[photo]; else image.removeAttribute("src");
        }
        if (key?.layout && urls.portrait) drawFace(key.layout, (id) => byId.get(id)?.display ?? null);
        else drawEmpty();
      }
      const regions = new Set(active.map(regionOf));
      for (const [id, nodes] of marks) for (const node of nodes) node.classList.toggle("fc-on", regions.has(id));
      for (const [id, { button }] of tiles) {
        button.setAttribute("aria-pressed", String(regions.has(id)));
        button.disabled = !parts.length;
      }
      evidence.replaceChildren(...active.map((id) => byId.get(id)).filter(Boolean).slice(0, 3).map((part) =>
        html("p", "", html("strong", "", part.part), html("span", "fc-value", part.display), html("span", "fc-typical", `보통 ${part.typical}`), html("small", "", part.sentence || part.name))));
      question.textContent = heading;
      question.hidden = !heading;
      const next = text || REST;
      if (reading.textContent !== next) {
        reading.textContent = next;
        // 문장이 바뀌는 순간만 잠깐 흔들린다. 촬영 진행률처럼 자주 바뀌는 글은 빼고.
        if (cyber && parts.length) { reading.classList.remove("fc-glitch"); void reading.offsetWidth; reading.classList.add("fc-glitch"); }
      }
      fit();
    },
    clear() { shown = undefined; clear(); },
  };
}
