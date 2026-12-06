// 두 화면이 서로 통하는지 실제 브라우저로 확인한다.
// 사용: node tests/sync.e2e.mjs   (playwright과 chromium이 있는 곳에서)
// 서버는 이 파일이 직접 띄운다.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright"); // 전역 설치(NODE_PATH)나 이 폴더의 설치 모두 찾는다

const root = join(fileURLToPath(new URL("..", import.meta.url)), "public");
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css" };
const server = createServer(async (req, res) => {
  const path = normalize(new URL(req.url, "http://x").pathname).replace(/^(\.\.[/\\])+/, "");
  try {
    const body = await readFile(join(root, path === "/" ? "index.html" : path));
    res.writeHead(200, { "content-type": types[extname(path)] ?? "text/plain" });
    res.end(body);
  } catch { res.writeHead(404); res.end("not found"); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const character = await context.newPage();
const analysis = await context.newPage();
const errors = [];
for (const p of [character, analysis]) p.on("pageerror", (e) => errors.push(String(e)));

const text = (page, id) => page.locator(`[data-testid=${id}]`).first().innerText();
const waitText = (page, id, expected) => page.waitForFunction(([i, e]) => document.querySelector(`[data-testid=${i}]`)?.innerText === e, [id, expected], { timeout: 4000 });
let n = 0;
const ok = (name) => console.log("ok -", name, `(${++n})`);

await character.goto(`${base}/character.html?dev=1`);
await analysis.goto(`${base}/analysis.html?dev=1`);
await waitText(analysis, "link", "캐릭터 화면과 연결됨");
await waitText(character, "link", "분석 화면 연결됨");
ok("두 화면이 서로를 찾는다");

assert.equal(await text(character, "state"), "대기");
await character.locator("[data-testid=personEntered]").click();
await waitText(character, "state", "말 걸기");
await waitText(analysis, "wait", "관상가가 말을 걸고 있다");
ok("캐릭터 화면에서 사람이 들어오면 분석 화면도 '말 걸기'로 바뀐다");

await analysis.locator("[data-testid=greetingDone]").click();
await waitText(character, "state", "촬영");
ok("분석 화면의 버튼으로 일으킨 사건이 캐릭터 화면에 반영된다 (반대 방향)");

await analysis.locator("[data-testid=measureDone]").click();
await waitText(character, "state", "분석 보여 주기");
await analysis.locator("[data-testid=face-table] tbody tr").first().waitFor();
assert.equal(await analysis.locator("[data-testid=face-table] tbody tr").count(), 4);
ok("촬영이 끝나면 분석 화면에 얼굴 분석 표(샘플)가 나온다");

await character.locator("[data-testid=analysisShown]").click();
await waitText(character, "state", "질문 받기");
await character.locator("[data-testid=q-money]").click();
await waitText(character, "state", "풀이하기");
await waitText(analysis, "question", "질문: 재물");
const sentence = await text(analysis, "sentence");
assert.match(sentence, /^당신은 코 너비가 넓은 편이라, /);
assert.equal(await analysis.locator("[data-testid=evidence-table] tbody tr").count(), 1);
// 두 근거는 "…이고, …"로 잇는다
const { evidenceFor } = await import("../public/js/sample.js");
assert.match(evidenceFor("character").sentence, /^당신은 눈 길이가 긴 편이고, 광대 너비가 좁은 편이라, /);
ok("질문(재물)을 하면 분석 화면에 근거 표와 근거를 먼저 대는 문장이 나온다");

await character.locator("[data-testid=answerDone]").click();
await character.locator("[data-testid=silence]").click();
await waitText(character, "state", "마무리");
await character.locator("[data-testid=reset]").click();
await waitText(character, "state", "대기");
await waitText(analysis, "link", "캐릭터 화면과 연결됨");
assert.equal(await analysis.locator("#view-idle").isVisible(), true);
ok("마무리 뒤 처음으로 돌아온다");

// 나중에 연 분석 화면도 지금 상태를 받아 간다
await character.locator("[data-testid=personEntered]").click();
await waitText(character, "state", "말 걸기");
const late = await context.newPage();
await late.goto(`${base}/analysis.html`);
await waitText(late, "wait", "관상가가 말을 걸고 있다");
ok("중간에 새로 연 분석 화면도 현재 상태를 바로 받는다");

// 캐릭터 화면이 없으면 안내가 나온다
const lone = await (await browser.newContext()).newPage();
await lone.goto(`${base}/analysis.html`);
await lone.waitForFunction(() => document.querySelector("[data-testid=link]").innerText.includes("먼저 여세요"), null, { timeout: 4000 });
ok("캐릭터 화면이 없으면 안내 문구가 나온다");

// 시험용 개발 조작판은 dev=1이 없으면 보이지 않는다
assert.equal(await late.locator("[data-testid=dev]").count(), 0);
ok("dev=1이 없으면 조작판이 없다");

// 스크린샷 (눈으로 확인용)
await character.screenshot({ path: "tests/shot-character.png" });
await analysis.locator("[data-testid=reset]").click();
await analysis.locator("[data-testid=personEntered]").click();
for (const e of ["greetingDone", "measureDone", "analysisShown"]) await analysis.locator(`[data-testid=${e}]`).click();
await analysis.locator("[data-testid=q-character]").click();
await waitText(analysis, "question", "질문: 성격");
await analysis.screenshot({ path: "tests/shot-analysis.png" });

assert.deepEqual(errors, []);
ok("페이지 오류 없음");
await browser.close();
server.close();
console.log(`\n${n}개 통과`);
