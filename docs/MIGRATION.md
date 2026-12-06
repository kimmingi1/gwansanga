# 옛 저장소에서 가져오기 계획

옛 저장소: https://github.com/Taegyu831/Sang (중간전시 때 쓴 "상(相) 역학원 · 관상 노트").
조사한 시점: 2026-12-06, 커밋 `48e91cd`. 파일 190개, 이 중 얼굴 인식 모델과 wasm 등 `dist/vendor`가 약 18MB로 가장 크다.

방식은 **파일만 복사해서 새로 시작**이다(옛 커밋 이력은 가져오지 않는다). 옛 이력은 옛 저장소에 그대로 남는다. 복사는 `tools/import-from-old.mjs`가 한다. 이 표와 스크립트의 `PLAN`이 같아야 한다.

처리 구분: **가져옴**(그대로 복사), **고쳐서**(복사한 뒤 새 흐름에 맞게 고침), **보류**(결정 뒤에 정함), **버림**(가져오지 않음).

## 측정과 풀이의 뼈대

| 옛 위치 | 새 위치 | 처리 | 이유와 할 일 |
|---|---|---|---|
| `dist/pose.js`, `residual.js` | `src/engine/` | 가져옴 | 고개 각도 보정. 두 자세 추정의 부호가 반대로 나오는 점을 먼저 확인(KNOWN_ISSUES 3) |
| `dist/features.js` | `src/engine/` | 가져옴 | 얼굴 점 478개에서 비율 계산 |
| `dist/calibration.js` | `src/engine/` | 가져옴 | 기준값. 전시 데이터로 다시 계산할 것(KNOWN_ISSUES 4) |
| `dist/capture.js`, `camera.js` | `src/engine/` | 가져옴 | 쓸 수 있는 프레임만 모으는 연속 측정, 카메라 |
| `dist/parts.js`, `parts.json` | `src/engine/` | 가져옴 | 부위 카드 24개 규칙과 모아 온 원문 풀이. 풀이마다 원문 구절(`from`)과 나온 곳 수(`n`)는 있지만 출처 책·사이트는 없다(2026-12-06 확인, HANDOFF.md 3) |
| `dist/facets.js` | `src/engine/` | 고쳐서 | 부위와 방향마다 짧은 말. 말하기용으로 확장 |
| `dist/story.js` | `src/engine/` | 고쳐서 | 풀이 재료. 네 갈래 성향 부분은 문제가 있었음 |
| `dist/extras.js`, `sanjeong.js`, `ohaeng.js`, `pairs.js`, `age.js` | `src/engine/` | 가져옴(보류) | 턱 힘·웃음 차이, 삼정, 오행형, 짝 부위, 나이. 중간전시 본 화면은 말하지 않았다. 분석 화면의 근거로 쓸 수 있는지 판단 |
| `dist/closing.js` | `src/engine/` | 고쳐서 | 마지막 한마디. 관상가 말투로 |
| `dist/vendor/mediapipe/` | `src/engine/vendor/mediapipe/` | 가져옴 | 얼굴 인식 모델과 wasm(약 18MB). **한 번만 커밋하고 이후 바꾸지 않는다**(바꿀 때마다 저장소가 그만큼 커진다) |

## 말하기와 촬영 단계

| 옛 위치 | 새 위치 | 처리 | 이유와 할 일 |
|---|---|---|---|
| `dist/talk/spoken.js`, `lead.js` | `src/engine/talk/` | 고쳐서 | 첫 문장과 풀이 문장 만들기. **근거를 먼저 대는 말투**로, 쏠림 문제 해결(KNOWN_ISSUES 1, 2) |
| `dist/talk/bond.js` | `src/engine/talk/` | 고쳐서 | 인연 풀이 |
| `dist/talk/hot-lines.js`, `hot-spoken.js` | `src/engine/talk/` | 보류 | 매운맛(솔직하고 센 말투). 관상가 말투로 이어 갈지 결정 |
| `dist/talk/capture-room.js` | `src/engine/talk/` | 고쳐서 | 촬영 단계. 새 흐름(말 걸기 → 촬영)과 화면 안내를 관상가의 말로 바꿈 |

## 화면과 캐릭터

| 옛 위치 | 처리 | 이유 |
|---|---|---|
| `dist/talk/character.js`, `room.js`, `face-dots.js`, `kit.js`, `style.css`, `hot.css` | 버림 | 2D '박사님' 캐릭터와 책상 장면. 새 경험은 실사 관상가라 쓰지 않는다. 참고 그림이 기존 작품의 캐릭터라면 닮은 정도와 사용 가능 여부를 확인해야 한다고 옛 설계 문서에도 적혀 있다. 새 캐릭터에 옮기지 않는다 |
| `dist/talk/how*.js`, `qr*.js`, `qr-phone.svg`, `dist/m/` | 버림 | "어떻게 재나요?" 설명 페이지와 휴대폰판 QR. 새 경험에는 없다 |
| `dist/talk/app.js`, `dist/index.html`, `app-v3.js`, `classic.html`, `styles.css`, `map.js`, `avatar.js` | 버림 | 옛 두 화면(본 화면, 이전 화면)의 진행 코드. 새 흐름은 `public/js/flow.js` |
| `dist/interpret.js`, `reading.js`, `frames.js`, `master.js`, `content.json` | 버림 | 이전 화면(classic)용 풀이 엔진. 전시에서 관람객이 보지 않았다 |
| `dist/fonts/` | `public/fonts/` | 가져옴 | IBM Plex, Noto Serif KR. 글꼴 라이선스(OFL) 파일 포함 |

## 보류: 기능과 서버

| 옛 위치 | 처리 | 결정할 것 |
|---|---|---|
| `dist/talk/couple.js`, `api/couple.mjs`, `dist/portrait.js`, `api/portrait.mjs`, `dist/fallback/` | 보류 | AI 연인 사진을 새 경험에 둘지(중간전시 반응이 가장 컸음). 비용, 개인정보, 어색함 |
| `api/measure.mjs`, `attempt.mjs`, `feedback.mjs`, `summary.mjs`, `depth.mjs`, `dist/collect.js`, `outbox.js`, `attempt-log.js`, `poll.js` | 보류 | 측정 통계 저장과 설문. 어디에 어떤 고지로 저장할지 먼저 결정(DECISIONS 7). Vercel과 Supabase를 계속 쓸지도 |
| `dist/lab/` | 보류 | 3D 깊이 시험(코 등). 쓸지 결정 |
| `dist/debug.js` | 고쳐서 | 측정 패널. **새 풀이 경로를 그대로 보여 주게** 새로 만든다(KNOWN_ISSUES 5) |
| `vercel.json`, `.vercelignore`, `.github/workflows/pages.yml` | 보류 | 배포 방식이 정해진 뒤. 전시장 PC에서 로컬로 돌릴지, 웹에 배포할지 |

## 문서, 도구, 시험

| 옛 위치 | 새 위치 | 처리 |
|---|---|---|
| `docs/READING_ENGINE.md`, `PHRASES.md`, `PHRASE_CHECK.md`, `SPICY.md` | `docs/legacy/` | 가져옴. 결정 기록, 문구 검증 순서, 매운맛 기준 |
| `docs/DEPLOYMENT.md`, `DESIGN.md`, `OVERHAUL_STATUS.md`, `TAKE_HOME.md` | | 버림(옛 배포와 진행 기록) |
| `tools/merge_readings.py`, `phrases.mjs`, `summaries.json`, `calibration_query.sql`, `measurements.sql` | `tools/legacy/` | 가져옴. 풀이 문구 도구와 기준값 계산 |
| `tools/portrait-*`, `make-fallback.py`, `sprite_master.py`, `face-batch/`, `stamp_version.py`, `make-sw.py` | | 버림(AI 사진, 옛 캐릭터, 옛 캐시 도구) |
| `tests/pose.test.html`, `engine.test.html`, `canonical-values.html`, `talk.test.mjs`, `camera.test.mjs` | `tests/legacy/` | 가져옴. 측정과 풀이 시험 |
| `tests/` 나머지 | | 버림(옛 화면과 서버 시험) |
| `archives/` | | 버림(옛 이력은 옛 저장소에 있다) |
| `README.md` | | 새로 씀 |

## 가져오기 전에 확인할 것

1. **팀원 동의.** (2026-12-06 확인: 팀원이 동의했다고 사람이 알림.) 옛 저장소는 Taegyu831 계정의 저장소고, 코드 라이선스 파일이 없다(글꼴 라이선스 파일만 있다). 새 저장소로 옮겨 쓰는 것에 대해 팀원과 합의하고, 누가 만든 부분인지 기록해 두는 것이 안전하다.
2. **외부 자료의 라이선스.** MediaPipe 모델과 wasm, 글꼴(OFL), `parts.json`에 모은 원문 풀이의 출처 표기. (2026-12-06 정리: 맨 위 `NOTICE.md`. MediaPipe 라이브러리와 두 모델은 Apache License 2.0이고 전문은 `LICENSES/Apache-2.0.txt`. 글꼴은 OFL 파일이 같이 있다. `parts.json` 풀이별 출처는 여전히 없다. 이 저장소의 코드 라이선스는 DECISIONS 10에서 정한다.)
3. **캐릭터 그림.** 옛 캐릭터를 가져오지 않는다(위 표). 새 관상가도 실존 인물이나 기존 작품의 캐릭터와 닮지 않게 만든다.
4. **옛 데이터.** 측정 기록(약 70명, 비율 숫자와 성별, 나이대)은 옛 서버에 있고 GitHub에는 없다. 기준값을 다시 계산하려면 팀원에게 내보내 달라고 해야 한다.

## 가져온 뒤 할 일

1. ~~`src/engine`의 import 경로가 이 저장소에서도 풀리는지 확인한다(스크립트가 `?v=` 캐시 표시는 뗀다).~~ 했음(아래).
2. ~~`tests/legacy`를 돌려 본다. 옛 시험이 옛 경로를 가정하면 고친다.~~ 했음(아래).
3. `docs/DECISIONS.md`의 항목을 정한다.

## 가져온 뒤 고친 것 (2026-12-06, 옛 커밋 `48e91cd`)

가져온 파일 중 아래는 이미 이 저장소에 맞게 고쳤다. **`import-from-old.mjs --force`로 다시 가져오면 이 수정이 덮어써진다.**

- `src/engine/talk/kit.js` (새로 씀): `capture-room.js`가 쓰는 `h`, `cropFace`만 옛 `dist/talk/kit.js`에서 옮겼다. 옛 파일의 나머지(개발용 그린 얼굴, 옛 화면의 사진 카드)는 버림.
- `src/engine/talk/faces.js` (새로 씀): `spoken.js`가 인연 풀이에서 부위 이름을 쓰려고 옛 `couple.js`의 `FACES`를 불렀다. 한국어 이름(`ko`)만 옮겼다. 연인 사진용 영어 문구는 연인 사진을 둘지 정할 때까지 옛 저장소에 둔다(보류). `spoken.js`, `bond.js`(주석)는 `faces.js`를 보게 바꿈.
- `tests/legacy/*`, `tools/legacy/phrases.mjs`: `../dist/` 경로를 `../../src/engine/`으로, `phrases.mjs`가 쓰는 문서는 `../../docs/legacy/PHRASES.md`로 바꿈. `talk.test.mjs`는 `couple.js` 대신 `faces.js`.
- `tests/legacy/engine.test.html`: 가져오지 않은 모듈(`reading`, `interpret`, `hair`, `collect`, `portrait`, `content.json`)의 시험을 뺐다. 그 시험들은 옛 저장소에 남아 있다. 나머지(자세 보정, 연속 측정, 부위 카드, 삼정, 오행, 나이, 짝 부위, 풀이 재료)는 그대로.

### 시험 결과 (위 수정 뒤)

| 시험 | 실행 | 결과 |
|---|---|---|
| `tests/legacy/talk.test.mjs` | `node --test` | 20개 통과 |
| `tests/legacy/camera.test.mjs` | `node` | 6개 통과 (중간의 `Error: busy`는 시험이 일부러 만든 것) |
| `tests/legacy/pose.test.html` | 브라우저 | 모두 통과 |
| `tests/legacy/canonical-values.html` | 브라우저 | 값 표만 보여 줌(판정 없음) |
| `tests/legacy/engine.test.html` | 브라우저 | 2개 실패, 나머지 통과 |

`engine.test.html`의 실패 2개는 옛 저장소에서도 똑같은 숫자로 실패한다(가져오면서 생긴 것이 아님). 기준값을 실제 사람 측정으로 옮긴 뒤 표준 얼굴과 기준값이 어긋난 것이고, 기준값을 다시 계산할 때(KNOWN_ISSUES 4) 같이 본다.

- `canonical thirds are within one step of the measured people` (28.3/30.3/41.4)
- `the canonical face reads as even with the stand-in centre` (gap -0.153)

브라우저 시험은 저장소 맨 위 폴더를 서버로 띄워야 한다(`public`만 띄우면 `src/`가 안 보인다). 아무 정적 파일 서버나 저장소 폴더에서 띄우고 `/tests/legacy/engine.test.html`을 연다.
