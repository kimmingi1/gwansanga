// 홀로그램 관상 신령(시안, 주소에 avatar=hologram). 투명한 푸른 빛의 신령을 WebGL로 실시간으로 그린다.
// 바탕은 assets/spirit-portrait.png 한 장이다(2026-12-12 그림 생성 도구로 새로 만든 얼굴. 실제 사람이 아니다).
// 그 한 장을 움직여 눈을 깜빡이고, 말하고, 머리카락이 흐르게 한다. 그림을 바꾸면 아래 '자리' 숫자도 다시 재야 한다.
// 입은 container.dataset.mouth(closed, open, round, wide)를 따라간다: 실사 관상가와 같은 신호다.
// 이 파일의 크기, 색, 속도 숫자는 모두 ARTIFICIAL이다.

const VERTEX = `attribute vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }`;
const FRAGMENT = `
precision highp float;
uniform sampler2D art, cloud;
uniform vec2 size;
uniform float time, form, light, blink, energy, listen; // form: 1이면 또렷하고, 0.6쯤이면 잠든 듯 옅고, 0이면 흩어진다
uniform vec3 turn, trail;                    // 고개: 옆, 위아래, 기울기. trail은 조금 늦게 따라오는 값(늘어진 머리카락)
uniform vec3 mouth;                          // 벌림, 오므림, 옆으로

// 자리(바탕 그림의 점)
const vec2 ART = vec2(864., 1536.);
const vec2 FACE = vec2(433., 540.);
const vec2 NECK = vec2(433., 800.);          // 고개를 기울이는 중심
const vec2 LIP_L = vec2(384.3, 640.4), LIP_R = vec2(483., 640.);

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return texture2D(cloud, (i + f + .5) / 256.).r; // 계산으로 만든 난수는 그래픽 장치에 따라 칸 사이에 이음매가 생긴다
}
float fbm(vec2 p) { return noise(p) * .55 + noise(p * 2.1 + 7.) * .3 + noise(p * 4.3 + 3.) * .15; }

// 눈꺼풀: 속눈썹 줄은 모양을 지킨 채 내려오고, 그 위 살갗이 늘어난다
vec2 lid(vec2 q, vec2 a, vec2 b, float up, float down) {
  float u = (q.x - a.x) / (b.x - a.x) * 2. - 1.;
  if (abs(u) >= 1.) return q;
  float arc = 1. - u * u, axis = mix(a.y, b.y, u * .5 + .5);
  float top = axis - up * arc, low = axis + down * arc;
  float lash = 11. * smoothstep(0., .35, arc), crease = top - lash - 5. * smoothstep(0., .35, arc);
  float line = mix(top, low, blink);
  if (q.y <= crease || q.y >= line || line - top < .2) return q;
  if (q.y > line - lash) return vec2(q.x, q.y - line + top);
  return vec2(q.x, crease + (q.y - crease) * (top - lash - crease) / max(.5, line - lash - crease));
}

// 고개를 한 덩어리로 옮기고 기울인다
vec2 nod(vec2 q, vec3 t) {
  vec2 d = q - NECK; float s = sin(t.z), k = cos(t.z);
  return NECK + vec2(d.x * k + d.y * s, -d.x * s + d.y * k) + t.xy * vec2(9., 6.);
}

// 흩날리는 빛 알갱이
float sparks(vec2 p, float cells, float rate, float amount) {
  vec2 g = p * cells, i = floor(g), f = fract(g) - .5;
  float h = hash(i);
  vec2 o = (vec2(hash(i + 3.1), hash(i + 8.7)) - .5) * .7;
  float tw = .5 + .5 * sin(time * rate * (.5 + h) + h * 40.);
  return step(1. - amount, h) * smoothstep(.13, 0., length(f - o)) * tw * tw;
}

// 몸을 감아 도는 빛 고리. back이면 몸 뒤쪽 반만
vec3 orbit(vec2 p, vec2 c, vec2 r, float tilt, float speed, float back) {
  vec2 q = p - c; float s = sin(tilt), k = cos(tilt); q = vec2(q.x * k + q.y * s, -q.x * s + q.y * k);
  float a = atan(q.y / r.y, q.x / r.x);
  float d = abs(length(q / r) - 1.) * min(r.x, r.y) / max(.2, length(vec2(cos(a) * r.y, sin(a) * r.x)) / max(r.x, r.y));
  float side = back > .5 ? smoothstep(.1, -.25, sin(a)) : smoothstep(-.1, .25, sin(a));
  float run = fract(a / 6.2832 - time * speed);
  float trail = pow(run, 3.) + .12;
  float dash = step(.35, hash(vec2(floor(a * 60.), 2.)));
  float core = smoothstep(.0028, 0., d) * mix(.35, 1., dash), halo = .0016 / (d + .006);
  return (vec3(.45, .85, 1.) * core * 1.2 + vec3(.1, .4, 1.) * halo * .4 + vec3(.7, .35, 1.) * core * .35 * pow(run, 8.)) * trail * side;
}

void main() {
  vec2 frag = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y);
  float view = min(size.x / 800., size.y / 1330.);                 // 화면 점 / 그림 점
  vec2 at = (frag - vec2(size.x * .5, size.y * .39)) / view + FACE; // 얼굴을 위에서 39% 자리에
  at.y += sin(time * .8) * 4.;                                     // 떠 있는 느낌
  vec2 p = (at - FACE) / 560.;                                     // 얼굴 가운데가 0인 좌표

  // ── 배경: 깊은 남색, 멀리 흐르는 빛
  vec3 color = mix(vec3(.004, .010, .035), vec3(.0, .035, .11), exp(-dot(p, p) * 1.4));
  color += vec3(.005, .05, .15) * exp(-length(p - vec2(0., -.05)) * 2.3) * (light + energy * .25);
  for (int n = 0; n < 2; n++) {
    float depth = float(n);
    vec2 cell = vec2(16. + depth * 12., 34. + depth * 20.);
    vec2 q = p * cell + vec2(time * (.12 + depth * .1), depth * 9.);
    vec2 i = floor(q), f = fract(q);
    float h = hash(i);
    float bar = smoothstep(.0, .15, f.x) * smoothstep(1., .6, f.x) * smoothstep(.5, .15, abs(f.y - .5));
    float on = step(.94, h) * (.4 + .6 * sin(time * .6 + h * 90.));
    color += mix(vec3(.05, .35, 1.), vec3(.45, .25, .9), step(.985, h)) * bar * max(0., on) * (.2 - depth * .07) * smoothstep(.15, .8, abs(p.x));
  }
  float pulse = 1. + listen * .4 * sin(time * 2.6) + energy * .25;  // 들을 때 숨 쉬듯, 말할 때 조금 밝게
  color += vec3(.02, .18, .5) * exp(-length(p - vec2(0., -.05)) * 3.) * .35 * pulse * form;

  color += orbit(p, vec2(.0, .52), vec2(.66, .13), -.13, .06, 1.) * light;
  color += orbit(p, vec2(.0, .80), vec2(.72, .16), .10, -.045, 1.) * light;

  // ── 신령: 얼굴, 머리통, 머리카락이 함께 움직인다. 목에서 휘어 어깨는 남고, 늘어진 머리끝은 조금 늦게 온다
  float hang = smoothstep(150., 300., abs(at.x - NECK.x)) * smoothstep(500., 860., at.y);
  float head = 1. - smoothstep(735., 990., at.y);
  vec2 q = mix(at, nod(at, mix(turn, trail, hang)), head);
  vec2 bump = (q - FACE) / vec2(170., 215.);
  q += turn.xy * vec2(2., 1.5) * smoothstep(0., 1., 1. - dot(bump, bump));  // 입체감: 코 쪽만 아주 조금 더
  vec2 skin = q;
  // 늘어진 머리카락과 옷자락은 물속처럼 흐른다(얼굴과 목, 머리통에 붙은 머리카락에는 닿지 않게)
  float loose = smoothstep(1.15, 2.6, length((skin - vec2(433., 560.)) / vec2(150., 215.))) * smoothstep(400., 700., skin.y);
  vec2 flow = vec2(fbm(at * .0075 + vec2(time * .13, -time * .06)), fbm(at * .0075 + vec2(31. - time * .1, time * .12))) - .5;
  q += flow * loose * vec2(46., 34.) * smoothstep(1500., 700., at.y);
  q.y += sin(time * 1.25) * 2.2 * smoothstep(760., 1000., at.y);   // 숨
  float gone = 1. - smoothstep(.0, .55, form);                     // 흩어졌다 모이는 몸
  q += vec2(fbm(at * .012 + time * .12) - .5, fbm(at * .012 + 40. - time * .1) - .5) * gone * 240.;

  // ── 입: 다문 입술 사이를 벌리고 아랫입술과 턱을 내린다. 윗니는 윗입술을 따라간다.
  float mid = (LIP_L.x + LIP_R.x) * .5, half_ = (LIP_R.x - LIP_L.x) * .5;
  vec2 near = (q - vec2(mid, 648.)) / vec2(92., 62.);
  float reach = smoothstep(1., .25, length(near));
  q.x = mid + (q.x - mid) * (1. + reach * (mouth.y * .42 - mouth.z * .1));      // 오므리면 좁게, 옆으로면 넓게
  float u = (q.x - mid) / half_;
  float arc = max(0., 1. - u * u);
  float seam = mix(LIP_L.y, LIP_R.y, u * .5 + .5) + 4.8 * arc;
  float open = mouth.x * 21. + mouth.y * 12. + mouth.z * 8.;
  float lift = open * .10 * sqrt(arc), fall = open * .90 * sqrt(arc);
  float inside = 0., deep = 0.;
  float above = seam - lift, below = seam + fall;
  if (q.y > above && q.y < below) {
    inside = smoothstep(above, above + 1.6, q.y) * smoothstep(below, below - 1.6, q.y);
    deep = (q.y - above) / max(1., below - above);
    q.y = deep < .5 ? seam - .5 : seam + .5;
  } else if (q.y <= above) {
    q.y += lift * smoothstep(seam - 26., above, q.y);
  } else {
    float chin = open * .55 * smoothstep(1.5, .5, abs(u) * .62);                // 턱도 함께 내려간다
    float move = mix(chin, fall, smoothstep(below + 34., below, q.y));
    q.y -= move * smoothstep(800., 715., q.y);
  }

  vec2 eye = lid(q, vec2(EYE_A), vec2(EYE_B), UP_A, DOWN_A);
  eye = lid(eye, vec2(EYE_C), vec2(EYE_D), UP_B, DOWN_B);
  vec3 tex = texture2D(art, clamp(eye / ART, .001, .999)).rgb;
  // 입안: 짙은 남색, 안쪽에 옅은 빛
  vec3 hollow = mix(vec3(.02, .03, .055), vec3(.10, .11, .24), smoothstep(.45, 1., deep) * .6);
  hollow = mix(hollow, vec3(.50, .64, .88), smoothstep(.30, .08, deep) * smoothstep(.72, .45, abs(u)) * .55 * smoothstep(4., 12., open));
  tex = mix(tex, hollow, inside);

  float lum = dot(tex, vec3(.3, .45, .25));
  float grain = fbm(at * .02 + vec2(0., time * .25));
  float edge = smoothstep(gone * 1.15 - .25, gone * 1.15 + .12, grain + .12);   // 모일 때 알갱이처럼 채워진다
  float foot = 1. - smoothstep(850., 1290., at.y + (grain - .5) * 260.);        // 아래는 빛으로 흩어진다
  float sides = smoothstep(8., 130., at.x) * smoothstep(856., 734., at.x) * smoothstep(2., 60., at.y);
  float shown = edge * foot * sides * mix(.5, 1., smoothstep(.6, 1., form));
  // 빛깔: 어두운 곳은 깊은 파랑, 밝은 곳은 청록을 띤 흰빛
  vec3 glow = pow(max(tex - .02, 0.), vec3(1.55, 1.32, 1.05)) * vec3(.98, 1.2, 1.32);
  float facePart = smoothstep(1.05, .7, length((skin - vec2(433., 560.)) / vec2(150., 190.)));
  glow *= mix(.86, 1.06, facePart);                                // 얼굴이 먼저 보이게
  glow *= mix(vec3(.12, .5, 1.), vec3(1.), smoothstep(.45, 1., foot * sides) * mix(1., .55, smoothstep(780., 1000., at.y))); // 옅어지는 곳은 잿빛 대신 푸르게
  // 흐르는 빛: 밝은 실과 알갱이만 반짝인다
  float spark = smoothstep(.5, .9, lum) * (1. - facePart) * smoothstep(860., 760., at.y);
  glow *= 1. + spark * pow(noise(at * .03 + vec2(time * .5, -time * .9)), 2.) * 1.1;
  float cover = smoothstep(.02, .30, lum) * shown;
  float lines = .965 + .035 * sin(frag.y * 3.14159 / max(1.5, size.y / 460.));
  color = color * (1. - cover * .9) + glow * shown * lines * light * pulse;
  // 훑고 지나가는 빛
  float wave = fract(time * .09) * 1700. - 200.;
  color += vec3(.08, .4, .9) * exp(-abs(at.y - wave) * .03) * cover * .16;
  // 몸에서 떠오르는 빛 알갱이
  vec2 rise = p + vec2(sin(time * .3 + p.y * 5.) * .02, time * .035);
  float haze = smoothstep(.95, .2, abs(p.x)) * (smoothstep(.35, 1.15, p.y) + .10 + gone * smoothstep(.75, .1, length(p - vec2(0., .1))) * 1.1) * (1. - facePart);
  color += vec3(.35, .78, 1.) * (sparks(rise, 34., 1.2, .22) + sparks(rise + 5., 62., 1.9, .2) * .8) * haze;

  color += orbit(p, vec2(.0, .52), vec2(.66, .13), -.13, .06, 0.) * light * .7;
  color += orbit(p, vec2(.0, .80), vec2(.72, .16), .10, -.045, 0.) * light * .7;
  color *= 1. - .35 * smoothstep(.55, 1.2, length(p * vec2(1., .75)));
  color = 1. - exp(-color * 1.35);
  gl_FragColor = vec4(color + (hash(frag + fract(time)) - .5) * .012, 1.);
}`;

// 눈 자리(바탕 그림의 점): 왼쪽·오른쪽 눈꼬리와 가운데에서 위아래로 벌어진 정도
const EYES = [{ a: [322, 498], b: [395, 511], up: 24, down: 7 }, { a: [471, 510], b: [547, 497], up: 24.5, down: 7 }];
const MOUTHS = { closed: [0, 0, 0], open: [1, 0, 0], round: [0, 1, 0], wide: [0, 0, 1] };
// 상태마다: 모인 정도, 밝기, 눈 감은 정도(기다릴 때는 잠든 모습)
const MOODS = {
  idle: { form: 0.62, light: 0.8, rest: 1 }, greeting: { form: 1, light: 1, rest: 0 }, analyzing: { form: 1, light: 0.95, rest: 0 },
  qa: { form: 1, light: 1, rest: 0 }, answering: { form: 1, light: 1.06, rest: 0 }, closing: { form: 0.9, light: 0.85, rest: 0 },
};

// 씨앗이 같은 난수: 켤 때마다 같은 무늬가 나온다
function seeded(seed) {
  return () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
}

function loadImage(src) {
  const image = new Image();
  image.src = src;
  return image.decode().then(() => image);
}

function build(gl, images) {
  const f = (v) => v.toFixed(3);
  const [l, r] = EYES;
  const source = Object.entries({
    EYE_A: l.a.map(f).join(), EYE_B: l.b.map(f).join(), EYE_C: r.a.map(f).join(), EYE_D: r.b.map(f).join(),
    UP_A: f(l.up), DOWN_A: f(l.down), UP_B: f(r.up), DOWN_B: f(r.down),
  }).reduce((text, [key, value]) => text.replaceAll(new RegExp(`\\b${key}\\b`, "g"), value), FRAGMENT);
  const program = gl.createProgram();
  for (const [type, text] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, source]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, text);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const place = gl.getAttribLocation(program, "p");
  gl.enableVertexAttribArray(place);
  gl.vertexAttribPointer(place, 2, gl.FLOAT, false, 0, 0);
  images.forEach((image, unit) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image);
    for (const key of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, key, gl.CLAMP_TO_EDGE);
    for (const key of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, key, gl.LINEAR);
  });
  // 부드러운 난수 무늬(256×256, 이어 붙는다)
  const random = seeded(20261212);
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, 256, 256, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, Uint8Array.from({ length: 65536 }, () => random() * 256));
  for (const key of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, key, gl.LINEAR);
  const at = {};
  for (const name of ["art", "cloud", "size", "time", "form", "light", "blink", "energy", "listen", "turn", "trail", "mouth"]) at[name] = gl.getUniformLocation(program, name);
  gl.uniform1i(at.art, 0);
  gl.uniform1i(at.cloud, 1);
  return at;
}

export async function mountHologram(container) {
  const images = [await loadImage("assets/spirit-portrait.png")];
  const canvas = document.createElement("canvas");
  canvas.id = "actor-hologram";
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "푸른 빛의 관상 신령");
  const gl = canvas.getContext("webgl", { alpha: false, antialias: false });
  if (!gl) throw new Error("WebGL unavailable");
  let at = build(gl, images);
  container.append(canvas);
  canvas.addEventListener("webglcontextlost", (event) => event.preventDefault());
  canvas.addEventListener("webglcontextrestored", () => { at = build(gl, images); });

  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const mood = { form: 0, light: 0.5, rest: 1 };
  let mouth = [0, 0, 0];
  let trail = [0, 0, 0];
  let energy = 0;
  let listen = 0;
  let state = "idle";
  let time = 0;
  let last = 0;
  let blinkAt = 2.5;
  let running = false;
  let quality = 1;
  let pace = 1 / 60;
  let settled = 2;
  let handle;

  function frame(now) {
    if (!running) return;
    handle = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000 || 0);
    last = now;
    time += dt;
    const goal = MOODS[state] ?? MOODS.greeting;
    for (const key of Object.keys(goal)) mood[key] += (goal[key] - mood[key]) * (1 - Math.exp(-dt * 1.7));
    const target = MOUTHS[container.dataset.mouth] ?? MOUTHS.closed;
    // 벌린 정도(0~1, 소리 크기)가 있으면 그만큼만 벌린다. 없으면 모양 그대로.
    const opened = 0.15 + 0.85 * Number(container.dataset.mouthOpen ?? 1);
    mouth = mouth.map((v, i) => v + (target[i] * opened - v) * (1 - Math.exp(-dt / 0.035)));
    energy += (Math.min(1, mouth[0] + mouth[1] + mouth[2]) - energy) * (1 - Math.exp(-dt * 6));
    listen += ((state === "qa" ? 1 : 0) - listen) * (1 - Math.exp(-dt * 2));
    const shut = (time - blinkAt) / 0.22;
    if (shut > 1) blinkAt = time + 2.4 + Math.random() * 3.6;
    // 느린 컴퓨터에서는 그리는 크기를 줄여 움직임을 부드럽게 지킨다
    if (dt > 0) pace += (dt - pace) * 0.04;
    if (time > settled && pace > 1 / 36 && quality > 0.5) { quality -= 0.15; settled = time + 2; pace = 1 / 60; }
    const ratio = Math.min(devicePixelRatio || 1, 1.5) * quality;
    const w = Math.round(container.clientWidth * ratio), h = Math.round(container.clientHeight * ratio);
    if (!w || !h || gl.isContextLost()) return;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h);
    gl.uniform2f(at.size, w, h);
    gl.uniform1f(at.time, time);
    gl.uniform1f(at.form, mood.form);
    gl.uniform1f(at.light, mood.light);
    gl.uniform1f(at.blink, Math.max(mood.rest, shut > 0 && shut < 1 ? Math.sin(shut * Math.PI) : 0));
    gl.uniform1f(at.energy, energy);
    gl.uniform1f(at.listen, listen);
    const sway = still ? 0 : 1;
    // 기울기는 옆으로 가는 쪽과 같은 방향이라야 정수리가 얼굴과 함께 간다
    const side = Math.sin(time * 0.5) * 0.8 + Math.sin(time * 1.13) * 0.2;
    const turn = [sway * side, sway * Math.sin(time * 0.71) * 0.6 + energy * 0.25, sway * (Math.sin(time * 0.37 + 1) * 0.004 - side * 0.01)];
    trail = trail.map((v, i) => v + (turn[i] - v) * (1 - Math.exp(-dt / 0.45)));
    gl.uniform3f(at.turn, ...turn);
    gl.uniform3f(at.trail, ...trail);
    gl.uniform3f(at.mouth, ...mouth);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  return {
    canvas,
    /** 체험 상태에 맞춰 모습을 바꾼다. 촬영 중에는 카메라 화면을 보여야 하므로 숨는다. */
    show(next) {
      state = next;
      const visible = next !== "measuring";
      canvas.hidden = !visible;
      if (visible && !running) { running = true; last = performance.now(); handle = requestAnimationFrame(frame); }
      if (!visible) { running = false; cancelAnimationFrame(handle); }
    },
  };
}
