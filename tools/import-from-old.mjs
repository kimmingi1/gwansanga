#!/usr/bin/env node
// 중간전시 저장소(Taegyu831/Sang)에서 쓸 파일만 이 저장소로 복사한다.
// 무엇을 가져오는지는 docs/MIGRATION.md의 표와 같다. 표를 바꾸면 아래 PLAN도 같이 바꾼다.
//
// 사용:
//   1) 옛 저장소를 내려받는다:   git clone https://github.com/Taegyu831/Sang.git ../Sang-old
//   2) 먼저 시험 삼아 본다:      node tools/import-from-old.mjs ../Sang-old --dry-run
//   3) 실제로 복사한다:          node tools/import-from-old.mjs ../Sang-old
//
// 옵션:
//   --dry-run     아무것도 쓰지 않고 무엇을 복사할지만 보여 준다
//   --force       이미 있는 파일도 덮어쓴다 (기본은 건너뛴다: 이쪽에서 고친 것을 지키려고)
//   --no-vendor   MediaPipe 모델과 wasm(약 18MB)은 건너뛴다
//
// 옛 저장소는 읽기만 한다. 고치거나 지우지 않는다.

import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const newRoot = resolve(here, "..");

const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith("--")));
const oldArg = args.find((a) => !a.startsWith("--"));
if (!oldArg || flags.has("--help")) {
  console.log("사용: node tools/import-from-old.mjs <옛 저장소 폴더> [--dry-run] [--force] [--no-vendor]");
  process.exit(oldArg ? 0 : 1);
}
const oldRoot = resolve(oldArg);
if (!existsSync(join(oldRoot, "dist", "pose.js"))) {
  console.error(`옛 저장소로 보이지 않습니다: ${oldRoot}\n(dist/pose.js가 없습니다.)`);
  process.exit(1);
}

const dry = flags.has("--dry-run");
const force = flags.has("--force");

// [옛 위치(옛 저장소 기준), 새 위치(이 저장소 기준), 파일 이름 목록 또는 null(폴더 통째)]
const PLAN = [
  // 측정과 풀이의 뼈대: 그대로 가져온다 (고칠 곳은 docs/MIGRATION.md)
  ["dist", "src/engine", ["pose.js", "residual.js", "features.js", "calibration.js", "capture.js", "camera.js", "parts.js", "parts.json", "facets.js", "story.js", "extras.js", "sanjeong.js", "ohaeng.js", "pairs.js", "age.js", "closing.js"]],
  // 말하는 글 만들기와 촬영 단계: 새 흐름에 맞게 고쳐 쓴다
  ["dist/talk", "src/engine/talk", ["spoken.js", "lead.js", "bond.js", "hot-lines.js", "hot-spoken.js", "capture-room.js"]],
  // 얼굴 인식 모델 (큰 파일. 한 번만 커밋하고 이후 바꾸지 않는다)
  ["dist/vendor/mediapipe", "src/engine/vendor/mediapipe", null, "vendor"],
  // 글꼴 (SIL Open Font License 파일 포함)
  ["dist/fonts", "public/fonts", null],
  // 설계 기록과 문구 검증 기록: 참고용
  ["docs", "docs/legacy", ["READING_ENGINE.md", "PHRASES.md", "PHRASE_CHECK.md", "SPICY.md"]],
  // 기준값 계산과 문구 도구
  ["tools", "tools/legacy", ["merge_readings.py", "phrases.mjs", "summaries.json", "calibration_query.sql", "measurements.sql"]],
  // 측정과 풀이 시험
  ["tests", "tests/legacy", ["pose.test.html", "engine.test.html", "canonical-values.html", "talk.test.mjs", "camera.test.mjs"]],
];

const TEXT = /\.(js|mjs|html)$/;
// 옛 저장소는 import 주소 끝에 ?v=커밋번호를 붙여 캐시를 피했다. 여기서는 쓰지 않으니 뗀다.
const stripVersion = (text) => text.replace(/\?v=[0-9a-f]{5,}/g, "");

function listFiles(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...listFiles(p).map((f) => join(name, f)));
    else out.push(name);
  }
  return out;
}

const copied = [];
const skipped = [];
const missing = [];

for (const [from, to, names, tag] of PLAN) {
  if (tag === "vendor" && flags.has("--no-vendor")) {
    console.log(`건너뜀 (--no-vendor): ${from}`);
    continue;
  }
  const srcDir = join(oldRoot, from);
  if (!existsSync(srcDir)) {
    missing.push(`${from}/ (폴더)`);
    continue;
  }
  for (const rel of names ?? listFiles(srcDir)) {
    const src = join(srcDir, rel);
    const dest = join(newRoot, to, rel);
    const label = `${from}/${rel.replaceAll("\\", "/")} -> ${to}/${rel.replaceAll("\\", "/")}`;
    if (!existsSync(src)) { missing.push(`${from}/${rel}`); continue; }
    if (existsSync(dest) && !force) { skipped.push(label); continue; }
    if (!dry) {
      mkdirSync(dirname(dest), { recursive: true });
      if (TEXT.test(rel)) writeFileSync(dest, stripVersion(readFileSync(src, "utf8")));
      else cpSync(src, dest);
    }
    copied.push(label);
  }
}

// 어느 시점의 옛 저장소에서 가져왔는지 남긴다
let commit = "알 수 없음";
try { commit = execFileSync("git", ["-C", oldRoot, "rev-parse", "HEAD"], { encoding: "utf8" }).trim(); } catch {}
if (!dry && copied.length) {
  const note = [
    "중간전시 저장소(https://github.com/Taegyu831/Sang)에서 가져온 파일입니다.",
    `가져온 커밋: ${commit}`,
    `가져온 날: ${new Date().toISOString().slice(0, 10)}`,
    "import 주소 끝의 ?v=... 는 뗐습니다.",
    "",
    ...copied,
    "",
  ].join("\n");
  mkdirSync(join(newRoot, "src/engine"), { recursive: true });
  writeFileSync(join(newRoot, "src/engine/IMPORTED_FROM.txt"), note);
}

console.log(`${dry ? "[시험] " : ""}복사 ${copied.length}개, 이미 있어 건너뜀 ${skipped.length}개, 옛 저장소에 없음 ${missing.length}개`);
for (const m of missing) console.log(`  없음: ${m}`);
if (skipped.length) console.log("  (이미 있는 파일은 --force를 주어야 덮어씁니다)");
if (dry) for (const c of copied) console.log(`  ${c}`);
process.exit(missing.length ? 2 : 0);
