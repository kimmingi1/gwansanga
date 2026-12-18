# 작업 인수인계

마지막으로 고친 날: 2026-12-08 (Claude). 다음 사람이 이 문서 하나로 지금 상태를 알 수 있게 쓴다. 상태가 바뀌면 같은 PR에서 이 문서도 고친다.

규칙(역할, 브랜치, PR)은 [`AGENTS.md`](../AGENTS.md), 공통 인터페이스와 규격은 [`docs/CONTRACT.md`](CONTRACT.md).

## 1. 지금 상태

| 것 | 상태 |
|---|---|
| 두 화면(`public/`) | 동작. 버튼(`?dev=1`)이나 `?auto=1`로 일곱 단계를 돈다. 노트북 웹캠 촬영과 엔진 풀이가 분석 화면까지 이어짐(PR #14, 실물 웹캠으로는 아직 확인 전). 웹캠으로 해 보려면 저장소 맨 위를 정적 서버로 띄우고 `public/character.html?camera=1`(또는 `public/index.html`의 "웹캠 체험 열기")을 연 뒤 "분석 창 열기"를 누른다(두 창 모두 `?camera=1`이어야 웹캠 세션과 그 전용 통신 채널을 쓴다). `?dev=1`, `?auto=1`만 붙이면 예전 데모가 열린다. 브라우저는 보안 주소에서만 웹캠을 연다: 서버를 띄운 노트북에서는 `http://localhost:<포트>`로 열고, 다른 기기에서는 HTTPS 주소(예: GitHub Pages `https://kimmingi1.github.io/gwansanga/public/character.html?camera=1`)로 연다. `http://<LAN IP>`로는 화면만 열리고 웹캠은 막힌다. 마이크(음성 대화)는 아직 |
| 관상 엔진(`src/engine/`) | 중간전시 저장소에서 가져옴(PR #1, `main`에 병합됨). 이 저장소 경로로 고쳤고 시험이 돈다 |
| 공통 인터페이스(`src/engine/api.js`) | 만듦(`main`에 병합됨). 측정 → 풀이 → 답이 node에서 한 바퀴 돈다 |
| 카메라 실행기(`src/engine/camera-runner.js`) | 만듦(PR #6, `main`에 병합됨). 진짜 얼굴로 정면과 양옆이 모여 `done`과 풀이가 나온다(2026-12-06, 품질 0.76). 휴대폰 세로 화면에서 늘 "멀다"던 것을 고쳤다(고친 뒤 휴대폰으로 확인했다는 기록은 아직 없음). `api.js`에서 내보낸다. 끝나는 조건(`done`, `time`, `cut`, `failed`, `stopped`), 실행기의 시간 제한과 화면의 `measureHardLimitMs`, `failed`의 `reason`은 CONTRACT.md 2절 "카메라 실행기"가 기준이다(여기에 다시 적지 않는다). 또 같은 `<video>`로 다시 찍어도 앞 촬영이 새 촬영을 끊지 않는다(PR #15). 마감 뒤 판독 오류는 버린다(PR #16) |
| 카메라 시험 페이지 | https://kimmingi1.github.io/gwansanga/tests/camera-runner.test.html (GitHub Pages, `main`에서 내보냄). 팀원이 각자 기기에서 "연속 촬영"을 하고 "결과 복사"한 것을 사람에게 보낸다. 사진과 영상은 저장하지도 보내지도 않는다 |
| 풀이 말투와 순서 | 무당 할머니 반말(PR #19, DECISIONS 1). "나는 어떤 사람?" 답은 두드러진 부위가 있으면 그 부위와 거기서 읽은 말을 먼저 대고, 이어서 "다 모아 보면 ○○한 사람"으로 모은 뒤 살펴볼 점과 조언으로 끝낸다(PR #20). 두드러진 부위가 없으면 전처럼 사람됨 문장으로 시작한다. 첫 문장이 눈 크기와 광대에 쏠리던 것은 줄였다(`talk/lead.js` `TYPICAL`, 중간전시 기록에서 한 사람씩 세어 그 네 이름의 몫 44 → 19%, PR #20, #21). 자세한 숫자는 KNOWN_ISSUES 1, 2 |
| 풀이 확인 화면 | 카메라 시험 페이지의 "풀이 경로": 관객이 듣는 답을 줄마다 근거 부위와 값과 함께 보여 준다(PR #18, `tools/reading-path.mjs`, KNOWN_ISSUES 5) |
| 같은 사람 재촬영 안정성(KNOWN_ISSUES 1) | 실제 기록으로 확인함(중간전시 기록 140건, 팀원 5명 × 5번). 첫 문장이 같은 비율 약 36~50%, 반대로 말한 경우는 거의 없음. 지금 수준으로 두기로 함(2026-12-07, 사람). 눈꼬리 `REPEAT`만 고침(PR #8) |
| PR 교차 자동 리뷰(`.github/workflows/cross-agent-pr-review*.yml`) | 켜짐(PR #7, #11). 같은 저장소 브랜치에서 저장소 주인 계정(kimmingi1)이 `main`으로 연 PR 중 `claude/*`는 Codex가, `codex/*`는 Claude가 새 커밋마다 검토해 같은 PR에 리뷰를 단다. 다른 계정이 연 PR, fork에서 온 PR, 초안 PR, 다른 이름의 브랜치는 검토하지 않는다. PR 쪽 신호(`pull_request`, 비밀값 없음)가 기본 브랜치의 리뷰(`workflow_run`)를 깨우므로 PR이 리뷰 워크플로를 바꿀 수 없다. 리뷰가 실패해도 PR 검사 목록에는 안 보이고 Actions 탭에만 남는다. API 키와 크레딧은 사람이 관리(Anthropic, OpenAI 각각 API 결제, 구독과 별개) |
| 데이터·이벤트 규격(`src/contract/`) | 만듦. 지금 화면이 쓰는 메시지(`hello`, `state`, `event`)는 그대로 |
| 실사 관상가, 립싱크, 음성 대화 | 없음(Codex 몫, 별도 브랜치) |
| 3D 스캐너 | 장비 미정. 엔진에 들어올 자리(`addValues`, `source: "scanner"`)만 있음 |

## 2. 브랜치와 PR

새 작업은 모두 `main`에서 브랜치를 딴다(AGENTS.md 3절).

열린 것 (2026-12-08): 없음.

병합된 것:

| PR | 브랜치 | 내용 |
|---|---|---|
| #1 | `import-old-assets` | 옛 저장소 자산 49개 + 경로 수정, `NOTICE.md`, `LICENSES/` |
| #2 | `claude/engine-contract` | 공통 인터페이스, 규격, 협업 규칙(AGENTS.md 5절 소통 포함), 이 문서 |
| #3 | `codex/contract-browser-integration` | 브라우저 시험 서버를 저장소 맨 위 기준으로, 샘플 엔진 답이 분석 창에 계약대로 가는지 시험 |
| #4 | `claude/engine-contract` → `main` | #2, #3을 `main`으로 옮김(아래) |
| #5 | `claude/handoff-after-merge` | 병합 뒤 상태로 이 문서와 CLAUDE.md 갱신 |
| #6 | `claude/camera-runner` | 카메라 실행기, 카메라 시험 페이지(연속 촬영 포함), `dark` 판정, 휴대폰 세로 화면, 흉내 계산 도구 |
| #7 | `codex/automatic-pr-review` | PR 교차 자동 리뷰 워크플로 |
| #8 | `claude/reading-stability` | 눈꼬리 `REPEAT` 0.25 → 0.85, 실제 재촬영 기록 분석(`tools/real-repeats.mjs`), KNOWN_ISSUES 1 |
| #9 | `claude/handoff-camera-done` | 이 문서를 카메라 실행기와 재촬영 분석 뒤 상태로 |
| #11 | `codex/fix-review-trigger` | 교차 리뷰를 신호(`pull_request`)와 리뷰(`workflow_run`)로 나눔(GitHub가 공개 저장소의 `pull_request_target`을 막아서, 이슈 #10) |
| #13 | `claude/handoff-posecompare` | 웃는 얼굴 비교를 넣지 않기로 한 결정, 이 문서를 병합 뒤 상태로 |
| #14 | `codex/exhibit-webcam` | 노트북 웹캠 촬영을 전시 분석 화면에 연결(촬영 안내, 진행률, 권한 오류 뒤 다시 찍기, 분석 창 새로고침 복원, 주제 선택) |
| #15 | `claude/camera-api` | 카메라 함수를 `api.js`에서 내보내기, 장면이 모자라면 `failed`, 시간 제한을 실제 시각으로, 시험 페이지 고침(Codex 리뷰 여러 차례 반영) |
| #16 | `claude/camera-runner-followup` | 마감 뒤 판독 오류는 버리기, 연속 촬영은 카메라가 열린 뒤에만 끊기 |
| #17 | `claude/handoff-camera-api` | 이 문서를 #14, #15 뒤 상태로, `.github/**`를 공유 파일로, 풀이 말투 결정(DECISIONS 1) |
| #18 | `claude/reading-path` | 풀이 경로 확인(KNOWN_ISSUES 5) |
| #19 | `claude/grandma-voice` | 풀이 문장을 무당 할머니 반말로 |
| #20 | `claude/evidence-first` | 근거를 먼저 대는 순서, 첫 문장 쏠림 줄이기(KNOWN_ISSUES 1, 2) |
| #21 | `claude/mouth-baseline` | 입꼬리 기준값은 맞음을 확인하고 쏠림 숫자를 바로잡음(Codex 리뷰 반영) |
| #22 | `claude/handoff-after-21` | 이 문서를 #16~#21 병합 뒤 상태로 |
| #24 | `claude/pose-check` | 고개 보정 확인 기록: 시험용 `inspect`, 연속 촬영이 구역별 보정 전후 평균을 남김, `tools/pose-summary.mjs` |

#16~#22, #24는 2026-12-08 사람이 채팅에서 병합을 맡겨 Claude가 병합했다(Codex 리뷰를 반영하거나 반영하지 않는 이유를 단 뒤. #20과 #24의 마지막 커밋은 리뷰가 달리기 전에 병합됨).

**겹쳐 쌓은 PR 병합 주의.** #2는 #1 위에, #3은 #2 위에 쌓여 있었다. #1을 병합해도 GitHub가 #2의 기준을 `main`으로 바꾸지 않아서(기준 브랜치를 지우지 않으면 바뀌지 않는다) #2, #3이 중간 브랜치에 병합됐고, #4로 다시 `main`에 옮겼다. 앞으로 PR을 겹쳐 쌓으면, 앞 PR을 병합한 뒤 다음 PR의 기준을 `main`으로 바꾸고(제목 옆 Edit) 병합한다.

## 3. PR #1 최종 검토 (2026-12-06, Claude, 병합됨)

**코드와 시험: 문제없음.**

- 가져온 49개 중 41개는 옛 저장소(커밋 `48e91cd`) 파일과 같다(`?v=` 캐시 표시만 뗌). 나머지 8개는 경로를 고친 것뿐이다(`talk/spoken.js`, `talk/bond.js`, `tools/legacy/phrases.mjs`, `tests/legacy/` 5개). 새로 쓴 파일은 `talk/kit.js`, `talk/faces.js` 둘이다.
- 시험: `flow` 7개, `legacy/talk` 20개, `legacy/camera` 6개, `legacy/pose.test.html`이 모두 통과한다. `legacy/engine.test.html`은 2개가 실패하는데, 옛 저장소에서도 같은 숫자로 실패하는 알려진 문제다(KNOWN_ISSUES 4).
- GitHub에서 충돌 없음. 리뷰와 댓글은 아직 없음.

**병합 전에 확인할 것: 2026-12-06 정리 끝.** 팀원이 동의했다고 사람이 알려 왔고, 외부 자료는 맨 위 `NOTICE.md`에 모았다(커밋 `2561047`, PR #1). 아래는 처음 검토할 때 적은 것과 그 결과다.

1. **팀원 동의.** 옛 저장소의 커밋 270개가 모두 Taegyu831 한 사람의 것이고, 코드 라이선스 파일이 없다. 옮겨 쓰는 것에 대한 동의를 받고 기록한다(누가 만든 부분인지 포함). → **동의 받음**(2026-12-06), `NOTICE.md`에 기록.
2. **MediaPipe.** `src/engine/vendor/mediapipe/`의 모델과 wasm에 라이선스 문구가 함께 들어 있지 않다(압축된 번들이라 머리말도 없음). MediaPipe 저장소는 Apache License 2.0으로 배포되지만, 모델 파일(`face_landmarker.task`, `hair_segmenter.tflite`)은 모델 카드의 조건이 따로 있을 수 있다. 배포 원본의 라이선스와 모델 카드를 확인해 `NOTICE`에 적는다. → 라이브러리와 두 모델 모두 **Apache License 2.0**(npm 패키지와 공식 문서가 연결한 모델 카드로 확인). 전문을 `LICENSES/Apache-2.0.txt`에 둠.
3. **글꼴.** IBM Plex, Noto Serif KR은 OFL 라이선스 파일이 함께 있다. 괜찮음.
4. **`parts.json`의 원문 풀이 출처.** 풀이마다 출처 책이나 사이트가 적혀 있지 않다. 적힌 것은 원문 구절(`from`)과 몇 곳에 나왔는지(`n`)뿐이고, 모음의 원본("상(相) 대중 관상 해석 모음")은 어느 저장소에도 없다. MIGRATION.md의 "출처 포함"은 정확하지 않다. 원본 모음을 팀원에게 받아 출처를 `NOTICE`나 `docs/`에 남긴다. → **아직 없음.** 병합을 막지는 않고, `NOTICE.md`에 출처가 없다고 적어 두었다. 원본 모음을 받으면 더한다.
5. **`NOTICE` 파일.** → 만듦(`NOTICE.md`).
6. **이 저장소의 코드 라이선스.** 저장소가 공개인데 라이선스가 없다. 없으면 남이 가져다 쓸 수 없는 상태라 병합을 막지는 않는다. DECISIONS 10에서 정한다.

## 4. 프로젝트 구조

```
.github/workflows/   PR 교차 자동 리뷰                              공유(2026-12-08 사람이 정함)
.nojekyll            GitHub Pages가 파일을 그대로 내보내게          Claude
AGENTS.md            AI 협업 규칙(역할, 파일 소유, 브랜치)        공유
CLAUDE.md            Claude용 (AGENTS.md를 불러옴)                 공유
README.md                                                          공유
docs/
  CONCEPT.md FLOW.md DECISIONS.md                                  공유
  CONTRACT.md        공통 인터페이스, 데이터·이벤트 규격            공유
  HANDOFF.md         이 문서                                       공유
  MIGRATION.md KNOWN_ISSUES.md                                     Claude
  legacy/            옛 설계 기록                                   고치지 않음
public/              전시 화면 (브라우저 두 창)
  character.html     세로 화면: 관상가 + host(상태 쥠)              Codex
  analysis.html      큰 화면: 분석                                  Codex
  css/               화면 꾸밈                                      Codex
  fonts/             글꼴(OFL)                                      고치지 않음
  js/bus.js          두 창 통로(BroadcastChannel)                  공유
  js/flow.js         일곱 단계 상태 기계                            공유
  js/config.js       시간, 주제                                     공유
  js/host.js         상태를 쥐고 알림. 엔진·음성을 여기서 잇는다      Codex
  js/lines.js        상황 대사(임시)                                Codex
  js/sample.js       샘플 분석(엔진 연결 뒤 지움)                    Codex
  js/dev.js          개발용 조작판                                  Codex
  js/character/      웹캠 촬영(webcam.js), 전시 진행(exhibit-session.js)  Codex
src/
  contract/          schema.js(데이터), events.js(메시지)           공유
  engine/            관상 엔진                                      Claude
    api.js           ★ 공통 입구. 밖에서는 이것만 부른다            Claude
    vendor/          MediaPipe 모델과 wasm                          고치지 않음
    talk/            말하기, 촬영 단계(옛 화면 코드 일부 포함)       Claude
  voice/README.md    (자리만)                                       Codex
tests/
  flow.test.mjs sync.e2e.mjs contract.test.mjs                     공유
  camera-runner.test.mjs     카메라 실행기 시험(node)                Claude
  camera-runner.test.html    카메라 시험 페이지(진짜 얼굴, 연속 촬영)  Claude
  legacy/            옛 엔진 시험                                   Claude
tools/               가져오기 스크립트, legacy/ 문구·기준값 도구      Claude
  stability.mjs      재촬영 흉내 계산                               Claude
  repeat-summary.mjs 연속 촬영 요약(시험 페이지가 씀)               Claude
  real-repeats.mjs   전시 기록 CSV로 재촬영 안정성 재기(PR #8)       Claude
```

## 5. 파일 소유 (Codex가 고쳐도 되는 것과 안 되는 것)

### Codex가 마음대로 고쳐도 되는 것

- `public/character.html`, `public/analysis.html`, `public/css/**`
- `public/js/host.js`(엔진, 카메라, 음성 연결은 여기서. 단 `flow.js`의 이동 규칙을 우회하지 않는다)
- `public/js/lines.js`(상황 대사), `public/js/dev.js`, `public/js/sample.js`(엔진이 붙으면 지운다)
- 새로 만드는 `public/assets/**`(영상, 소리, 그림), `public/js/character/**`, `src/character/**`, `src/voice/**`
- 새 시험 `tests/character*.mjs`, `tests/voice*.mjs`

### 공유: 고칠 수 있지만 `contract:` PR로 따로, 둘 다 확인

- `src/contract/schema.js`, `src/contract/events.js`, `docs/CONTRACT.md`
- `.github/**`(PR 교차 자동 리뷰 워크플로. 바꾸면 리뷰 비용과 비밀값 노출 범위가 달라지므로 사람도 확인한다)
- `public/js/bus.js`, `public/js/flow.js`, `public/js/config.js`(주제 목록은 `schema.js` TOPICS와 같아야 한다. 시간 값은 Codex가 조정해도 되지만 같은 PR 설명에 적는다)
- `tests/contract.test.mjs`, `tests/flow.test.mjs`, `tests/sync.e2e.mjs`
- `AGENTS.md`, `CLAUDE.md`, `docs/HANDOFF.md`, `docs/DECISIONS.md`, `README.md`

### Codex가 고치면 안 되는 것

- `src/engine/**` 전체(Claude 소유). 엔진은 `src/engine/api.js`로만 부른다. 고쳐야 할 것이 있으면 PR 설명이나 이슈로 부탁한다.
  - 특히 판정과 풀이를 정하는 `calibration.js`, `parts.json`, `facets.js`, `story.js`, `talk/spoken.js`
- `tests/legacy/**`, `tests/camera-runner.test.*`, `tools/**`, `docs/MIGRATION.md`, `docs/KNOWN_ISSUES.md`

### 누구도 고치지 않는 것

- `src/engine/vendor/**`(MediaPipe, 약 18MB), `public/fonts/**`, `src/engine/IMPORTED_FROM.txt`, `docs/legacy/**`

## 6. Codex가 시작하는 법

1. `main`에서 `codex/<주제>` 브랜치를 딴다.
2. 엔진은 이렇게 쓴다(자세한 모양은 CONTRACT.md):
   ```js
   import { createEngine, loadPartsContent } from "../../src/engine/api.js";
   const engine = createEngine({ content: await loadPartsContent() });
   ```
   브라우저에서 `src/`가 보이려면 `public/`이 아니라 **저장소 맨 위 폴더를 서버로** 띄운다(`/public/character.html`로 연다).
3. 카메라 없이 개발할 때는 `startMeasurement({ source: "sample" })`에 `addValues`로 값을 넣는다. `tests/contract.test.mjs`의 "3D 스캐너 자리" 시험이 예다.
4. 캐릭터가 답을 말할 때: `engine.answer(reading, topic)`의 `lines[].text`를 차례로 TTS와 립싱크에 넣고, `message("answer.start", { answerId: u.id, utterance: u })`를 보낸 뒤 줄을 시작할 때마다 `message("speech.line", { answerId: u.id, topic, index })`, 끝나면 `message("answer.end", { answerId: u.id, topic, outcome })`(`done`, `interrupted`, `error`)를 보낸다. 분석 화면이 `hello`를 보내면 `state`에 이어 `sync`로 지금 모습을 보내고, 분석 화면이 `rendered`를 보내면 `analysisShown`을 일으킨다(CONTRACT.md 4절).
5. 시험: `node --test tests/contract.test.mjs`, `node tests/flow.test.mjs`, `node tests/sync.e2e.mjs`. 브라우저 시험 서버도 저장소 루트 기준으로 `/public/`과 `/src/`를 제공한다.

## 7. 남은 일

### 사람(팀)

- [x] 팀원(Taegyu831) 동의 받기, 기록 → `NOTICE.md`(2026-12-06)
- [x] MediaPipe 모델 라이선스 확인, `NOTICE` 작성
- [x] PR #1 → #2 → #3 병합(#4로 `main`에 옮김)
- [ ] `parts.json` 원문 모음(출처) 팀원에게 받기
- [ ] 이 저장소의 코드 라이선스 정하기(DECISIONS 10)
- [x] DECISIONS 1(캐릭터): 실사풍 무당 할머니, 시안 채택(2026-12-09)
- [x] DECISIONS 4 음성 인식: 코히어 트랜스크라이브 2 나노를 전시 컴퓨터 안 CPU로(2026-12-09, PR #32, 근거는 이슈 #31)
- [x] DECISIONS 4 관상가 목소리: 일레븐랩스 "관상할머니"(2026-12-09), 요금제는 크리에이터(결제는 사람, 전시하는 달에). 전시장 인터넷에서의 지연은 아직 확인 전. 풀이 문장을 밖으로 보내는 것은 사람이 승인했고(2026-12-10) 입구 안내문으로 알린다(DECISIONS 7)
- [x] DECISIONS 7 개인정보: 사진·목소리를 저장하지 않고 통계도 모으지 않는다. 풀이 문장은 일레븐랩스로(2026-12-10 한국 시간), 자유 대화를 켜면 질문 글과 풀이 문장을 OpenAI로(2026-12-12) 보내는 것을 사람이 승인했고 입구 안내문으로 알린다
- [x] 자유 대화: AI가 만든 답도 일레븐랩스 목소리로 읽는다(2026-12-12, DECISIONS 7)
- [ ] 자유 대화: AI가 어디까지 말하는지 사람이 정하기(DECISIONS 5)
- [ ] 입구 안내문이 학교 기준과 개인정보 보호법에 충분한지 학교에 묻기(DECISIONS 7)
- [ ] DECISIONS 2(움직임 방식), 6(모니터) 정하기
- [x] 진짜 얼굴로 카메라 실행기 시험(2026-12-06)
- [x] 연속 촬영 기록 첫 모음: 5명 × 5번(2026-12-06). 더 모이면 계속 Claude에게 넘긴다(시험 페이지 주소는 1절)
- [x] 옛 측정 데이터 내보내기 받음(CSV 149건, 2026-12-06). 저장소에는 넣지 않고 사람의 컴퓨터에 둔다(DECISIONS 7)
- [x] PR #6, #7 병합, Pages를 `main`으로 옮김(2026-12-07)
- [x] PR #8, #9, #11 병합(2026-12-07)
- [x] PR #13, #14, #15 병합(2026-12-07~08)
- [x] #16 병합(카메라 실행기 후속)
- [x] `.github/**`(자동 리뷰)의 주인: **공유**(2026-12-08 사람이 정함). AGENTS.md 2절에 적고, 이미 Codex 몫인 `public/js/character/**`도 함께 옮김
- [x] 자동 리뷰 첫 실행 확인: Claude 쪽은 #11, Codex 쪽은 #12(시험)와 새 구조(`workflow_run`)로 #9에서 리뷰가 붙음(2026-12-07)
- [ ] 3D 스캐너 기종과 출력 형식
- [x] 전시장·관상가 시안(GPT 생성 이미지, 이슈 #26) 채택(2026-12-09, DECISIONS 1). 이미지 파일은 저장소에 없다(사람이 가짐)
- [x] 시안 캐릭터 이미지의 사용 조건과 실존 인물 닮음: 사람이 확인함(2026-12-09)
- [x] 결과 화면에 관객 얼굴과 부위 사진을 띄운다(2026-12-09, DECISIONS 7). 저장하지 않고 밖으로 보내지 않는다(2026-12-09)

### Claude

- [x] 카메라 실행기: `src/engine/camera-runner.js`(`prepareCamera`, `runCamera`). MediaPipe를 돌려 `addFrame`에 넣고, 프레임마다 FrameReport와 얼굴 위치를 알린다. CONTRACT.md 2절. 진짜 얼굴로 확인함(PR #6)
- [x] 웃는 얼굴 비교(`PoseCompare`): **넣지 않는다**(2026-12-07, 사람이 정함). 중간전시 기록 108건으로 웃는 얼굴 값(`smileLift`, `smileWiden`)과 턱 힘주기 값을 넣고 뺐을 때 첫 문장과 다섯 주제의 답이 한 건도 바뀌지 않았다. 그 값을 쓰는 문장(`extras.js`)은 옛 카드 풀이에만 이어져 있고 관상가의 답(`Utterance`)에는 닿지 않는다. 촬영이 몇 초 짧아지고 안내 단계가 하나 준다. 코드(`capture.js`의 `PoseCompare`)는 남겨 둔다. 관상가 말투로 다시 쓰면서 "웃을 때 인상" 같은 말을 넣고 싶으면 그때 붙인다. 참고: 실제 기록의 `smileLift`는 평균 4.2, 편차 2.1로 어림 기준(`POSED_CALIBRATION` 4.0, 2.0)과 거의 같다
- [x] 풀이 문장을 관상가 말투로 다시 쓰기: 무당 할머니 반말, 가능성 표현은 그대로(PR #19). `Utterance` 모양은 그대로
- [x] 발화 순서: "나는 어떤 사람?" 답이 근거(잰 부위와 읽은 말)를 먼저 대고 풀이로 모은다(PR #20). 첫 문장이 눈 크기와 광대에 쏠리던 것도 줄였다(PR #20, #21). 사람이 Claude에게 정하라고 맡김(2026-12-08)
- [x] 같은 사람을 다시 찍으면 풀이가 바뀌는 문제(KNOWN_ISSUES 1): 실제 기록으로도 틀리게 말하기보다 먼저 말하는 부위(주로 두 번째)가 바뀐다. 눈꼬리 `REPEAT`만 고치고 첫 문장 고르기는 그대로(사람이 정함, PR #8). 연속 촬영 기록이 더 오면 `tools/real-repeats.mjs`와 함께 다시 본다. 반대로 말한 한 건(얼굴 폭이 다르게 잡힌 것으로 보임)이 또 나오면 측정 쪽을 본다
- [x] 카메라 함수를 `api.js`에서 내보내고, 장면이 모자라면 `failed`로 끝내기(Codex가 #14에서 부탁함, PR #15, 후속 #16)
- [ ] 고개 보정이 값을 더 맞게 만드는지 확인(KNOWN_ISSUES 3). 기록 기능은 넣었다(PR #24): 카메라 시험 페이지의 연속 촬영이 구역별 보정 전후 평균을 남긴다. 고개를 양옆으로 돌린 연속 촬영 기록("결과 복사")이 오면 `node tools/pose-summary.mjs <파일>`로 본다. 급하지 않다: 2026-12-06 한 사람 연속 촬영 5번에서는 반대로 말한 부위가 없었다. 다만 팀원 연속 촬영 기록에서 광대가 좁은 쪽에서 넓은 쪽으로 바뀐 한 건이 있었고(KNOWN_ISSUES 1, 얼굴 폭이 다르게 잡힌 것으로 보임), 이 기록이 그런 경우의 원인을 가리는 데도 쓰인다. 전시 장비 리허설 때 찍은 기록이 가장 좋다. 두 자세 추정 중 MediaPipe 행렬 쪽은 엔진이 쓰지 않아 부호 문제는 남지 않았다
- [ ] 기준값 재계산(KNOWN_ISSUES 4). 데이터는 받았지만 140건은 이미 반영돼 있고 새 기록은 9건뿐이라 미룸. 관객 측정 기록은 모으지 않기로 했으므로(DECISIONS 7) 전시 기록으로는 하지 않는다. 동의한 팀원이나 리허설 참가자의 기록이 쌓이면 한다. `engine.test.html`의 알려진 실패 2개도 이때
- [ ] Codex가 두 화면 데모에 쓸 샘플 얼굴(값 묶음)을 부탁하면 만들기
- [ ] 3D 스캐너 연동(기종이 정해지면)
- [x] 측정 확인 화면: 관객이 듣는 풀이 경로를 그대로 보여 주기(KNOWN_ISSUES 5). 카메라 시험 페이지의 "풀이 경로"(PR #18). 전시 화면에 넣을지와 꾸밈은 Codex와 나눔

### Codex

**전시장·관상가 시안에서 Claude와 합의한 것(2026-12-09 한국 시간, 이슈 #26). 사람이 시안을 채택했다(2026-12-09, DECISIONS 1).**
- 분석 화면: 풀이 문장을 크게 두고 지금 줄이 말하는 부위(`lines[].evidence`)를 밝힌다. 부위 카드에는 이번 측정값과 보통 값을 나란히, `Reading.parts[].sentence`로 수치를 설명한다. 종합 자리는 `reading.headline`. 주제별 답은 엔진 문장을 그대로 쓴다(시안의 단정형 풀이 글은 쓰지 않는다).
- 관객 얼굴: 결과 화면에 얼굴 사진과 부위 사진을 띄운다(2026-12-09 사람이 정함, DECISIONS 7). 저장하거나 밖으로 보내지는 않는다(2026-12-09 정함, 통계도 모으지 않는다). "실시간 분석 중" 표시는 실제로 얼굴을 살피는 동안에만.
- 현장: 카메라는 앉은 관객의 눈높이(모니터 위), 방은 어둡게 두되 얼굴 앞에만 부드러운 보조광. 얼굴을 못 찾았고 화면 평균 밝기가 60(`api.js` `DARK`) 아래면 엔진은 그 장면의 이유를 `dark`로 알린다(얼굴을 찾으면 어두워도 `dark`는 아니다). 너무 어두우면 얼굴을 못 찾아 장면이 쌓이지 않는다. 전시 장비 리허설 때 카메라 시험 페이지로 정면·좌우 측정이 끝나는지와 오른쪽 화면의 가독성을 함께 본다.
- 실사 관상가: 같은 인물·조명·구도의 대기와 듣기 클립부터 만들고, 인사 한 문장으로 한국어 합성 음성과 입 모양을 맞춰 본 뒤, 매번 달라지는 풀이 문장으로 따로 시험한다.
- 말투: 첫인사와 촬영 안내도 반말(Codex 테스트판: "어서 와. 여기 편하게 앉아. 얼굴을 천천히 살펴볼게.").


- [ ] 실사 관상가(영상 또는 캐릭터), 상태별 행동(대기, 듣기, 말하기)
- [ ] 음성 인식 → 다섯 주제 중 하나 고르기(`questionAsked`, `data.topic`). 엔진은 코히어 나노로 정해졌다(DECISIONS 4): 브라우저용 판이 없어 전시 컴퓨터 안에 작은 음성 인식 프로그램을 띄우고 화면이 녹음을 넘기는 구조, 대비는 브라우저 안 위스퍼 base와 주제 단추. 인터넷 없이 대비가 돌도록 코히어·위스퍼 모델과 실행 모듈(WASM 포함)을 전시 컴퓨터에 미리 두고 로컬에서 불러온다(브라우저 캐시에 기대지 않는다). 비슷한 소리 받기("재무론"→재물 등)는 이슈 #31에 지금까지 나온 것을 적어 두었다
- [ ] 음성 합성과 립싱크(`Utterance.lines[].text`), `speech.line` 보내기. 목소리는 일레븐랩스 "관상할머니"(`brsqDfoHQG9clW6wJIft`, DECISIONS 4). 열쇠는 팀이 넣는다. 늘 같은 대사는 이 목소리로 미리 뽑아 파일로 두고, 인터넷이 끊기거나 늦으면 미리 만든 한마디 뒤에 풀이를 분석 화면에 글로 띄운다(다른 목소리로 바꾸지 않는다, DECISIONS 4). 합성 요청에는 읽을 문장(`Utterance.lines[].text`, 잰 수치가 들어가지 않는다)만 담고, 관객의 목소리, 얼굴 사진, 측정 원값과 수치는 전시 컴퓨터 밖으로 보내지 않는다(수치는 분석 화면에만, DECISIONS 7)
- [x] 분석 화면이 엔진의 `reading`, `answer.start`, `speech.line`, `sync`를 받아 그리고 `rendered`를 보낸다(PR #14, `public/analysis.html`, `?camera=1`이나 `?sample=1`일 때)
- [x] 샘플 데이터로 두 화면이 같은 풀이와 근거를 보이는 데모: `?sample=1`에서 `exhibit-session.js`가 샘플 측정값(`startMeasurement({ source: "sample" })`)으로 엔진 풀이를 만들어 분석 창에 보낸다(PR #14. 2026-12-06 PR #6 댓글에서 Claude가 부탁한 것)
- [ ] 분석 화면: `focus` 메시지 처리, 예전 데모(`?dev=1`, `?auto=1`)의 `sample.js` 의존을 없애고 지우기(지금도 `analysis.html`이 불러옴)
- [x] host: `hello`에 `sync`로 답하기, `rendered`(또는 대기 시간)로 `analysisShown`, 답이 끝나면 `answerDone`(PR #14, `public/js/character/exhibit-session.js`. Claude가 코드로 확인함). 답하는 중 상태가 바뀌면 `answer.end`를 `interrupted`로 보낸다
- [ ] 음성 합성이 붙으면: 말하는 중 오류나 끊김에서도 `answer.end`와 `answerDone`이 나가는지 확인
- [x] `contract:` PR: `sync.e2e.mjs`가 저장소 맨 위를 내보내게, 엔진을 쓰는 통합 시험 추가(#3)
- [ ] `sync.e2e.mjs`를 Playwright가 있는 곳에서 한 번 돌려 보기(아직 아무도 못 돌림)
- [ ] 답하는 중 새 질문으로 넘어가기가 필요하면 `flow.js` 변경(`contract:` PR)
- [x] host: 측정 단계에서 `runCamera`(`api.js`에서 가져옴), 화면 시간 제한에 `run.cut()`, `failed`면 다시 찍기(PR #14, `public/js/character/webcam.js`). 실물 웹캠으로는 아직 확인 전
- [ ] 웹캠 촬영 다듬기(PR #14에 Claude가 남긴 제안): 화면 시간 제한(`measureHardLimitMs`)이 권한 대기 중에도 돌아 `failed`/`none` 안내가 실제 이유와 어긋날 수 있음, `ADVICE`에 `yaw`, `pitch-up`, `pitch-down`, `roll`, `blink`, `smile`, `mouth-open`, `frown` 안내가 없음
- [ ] 촬영 안내 대사: `onFrame`의 `report.reason`, `report.nextZone`, `face`를 관상가의 말과 몸짓으로
- [ ] 상황 대사(`public/js/lines.js`)와 웹캠 안내(`webcam.js`)를 풀이와 같은 말투(무당 할머니 반말, DECISIONS 1)로 맞추기. PR #19가 병합되어 지금은 풀이만 반말이고 대사와 안내는 존댓말이라 한 캐릭터 안에서 말투가 섞인다(급함). 또 PR #20부터 "나는 어떤 사람?" 답은 근거로 댈 부위가 있으면 그것을 먼저 말하므로, 머리말 문장이 몇 번째 줄에 오는지는 얼굴마다 다르다. 화면에 보일 머리말은 줄 번호로 고르지 말고 `reading.headline`이나 `utterance.memo[0]`에서 가져온다
- [ ] 입장·퇴장 감지(`personEntered`, `personLeft`)
