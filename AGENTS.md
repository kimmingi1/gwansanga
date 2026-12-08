# AGENTS.md: AI 협업 규칙

이 저장소는 두 AI가 나눠 만든다. 사람(팀)이 정하고, AI는 맡은 범위 안에서 일한다. 이 파일은 Codex가 읽고, Claude는 `CLAUDE.md`에서 이 파일을 불러 읽는다. **규칙은 이 파일 하나에만 적는다.**

작업을 시작하기 전에 `docs/HANDOFF.md`(지금 상태와 할 일)와 `docs/CONTRACT.md`(공통 인터페이스)를 읽는다.

## 1. 역할

| 담당 | 맡는 것 | 하지 않는 것 |
|---|---|---|
| **Claude** (Claude Code) | 관상 엔진, 얼굴 측정, 관상 풀이 데이터와 문장, 기준값 개선, 시험, 3D 스캐너 연동, 공통 인터페이스(`src/engine/api.js`) | 실사 관상가, 립싱크, 음성 대화, 캐릭터 행동, 전시 화면 UI |
| **Codex** (ChatGPT/Codex) | 실사 관상가, 립싱크, 음성 대화(인식, 합성, 주제 고르기), 캐릭터 행동과 상황 대사, 전시 화면 UI(캐릭터 화면, 분석 화면) | 측정 방법, 판정 기준, 풀이 문장과 원문 풀이, 기준값 |
| **사람(팀)** | 결정(`docs/DECISIONS.md`), PR 병합, 팀원 동의와 라이선스 확인, 전시장 장비 | |

경계: **풀이 문장은 엔진이 만들고, 캐릭터는 그것을 말한다.** 캐릭터 쪽이 풀이 내용을 바꾸거나 새로 지어내지 않는다(작품의 핵심이 "측정한 근거를 대는 풀이"다). 인사, 촬영 안내, 맞장구 같은 상황 대사는 캐릭터 쪽이 쓴다.

## 2. 파일 소유

자세한 목록은 `docs/HANDOFF.md` "파일 소유". 요약:

- **Claude 소유**: `src/engine/**`(vendor 제외), `src/scanner/**`(만들 때), `tests/legacy/**`, `tests/camera-runner.test.*`, `tools/**`, `docs/MIGRATION.md`, `docs/KNOWN_ISSUES.md`
- **Codex 소유**: `public/character.html`, `public/analysis.html`, `public/css/**`, `public/js/host.js`, `public/js/lines.js`, `public/js/sample.js`, `public/js/dev.js`, `public/js/character/**`, `public/assets/**`, `src/character/**`(만들 때)
- **공유**(둘 다 확인하는 PR로만 바꾼다): `src/contract/**`, `docs/CONTRACT.md`, `public/js/bus.js`, `public/js/flow.js`, `public/js/config.js`, `tests/contract.test.mjs`, `tests/flow.test.mjs`, `tests/sync.e2e.mjs`, `AGENTS.md`, `CLAUDE.md`, `docs/HANDOFF.md`, `docs/DECISIONS.md`, `README.md`, `.github/**`(PR 교차 자동 리뷰. 2026-12-08 사람이 정함)
- **고치지 않음**: `src/engine/vendor/**`(MediaPipe, 약 18MB. 바꿀 때마다 저장소가 커진다), `public/fonts/**`(라이선스 파일 포함 원본), `src/engine/IMPORTED_FROM.txt`, `docs/legacy/**`(옛 기록)

상대 소유 파일을 고쳐야 하면 직접 고치지 말고 PR 설명이나 이슈에 "무엇을 왜"를 적어 부탁한다. Codex는 엔진을 `src/engine/api.js`로만 부르고, 엔진 안쪽 파일을 직접 import하지 않는다.

## 3. 브랜치

- `main`은 사람만 병합한다. AI는 `main`에 직접 커밋하거나 push하지 않고, PR을 병합하지도 않는다.
- 브랜치 이름: Claude는 `claude/<주제>`, Codex는 `codex/<주제>`. 예: `claude/engine-contract`, `codex/lipsync`.
- **한 브랜치는 한 AI만 쓴다.** 남의 브랜치에 push하지 않는다.
- 새 브랜치는 `main`에서 딴다. 아직 병합되지 않은 브랜치에 기대야 하면 그 브랜치에서 따고, PR 설명 첫 줄에 "○○ 브랜치(PR #n) 위에 쌓음"이라고 적는다.
- 공유 파일을 바꾸는 PR은 따로 낸다. 제목을 `contract:`로 시작하고, 다른 쪽 AI의 확인(리뷰 댓글)과 사람의 승인을 받은 뒤 병합한다. 기능 PR에 공유 파일 변경을 섞지 않는다.
- `main`이 앞서 나가면 `main`을 자기 브랜치에 merge한다. PR을 연 뒤에는 rebase와 force push를 하지 않는다.
- 커밋 메시지는 한국어로, 무엇을 왜 바꿨는지 쓴다. 첫 줄은 짧게.

## 4. PR 전에

- `node tests/flow.test.mjs`
- `node --test tests/contract.test.mjs`
- 화면을 고쳤으면 `node tests/sync.e2e.mjs`(playwright, chromium 필요)
- 엔진을 고쳤으면 `node --test tests/camera-runner.test.mjs`, `node --test tests/legacy/talk.test.mjs`, `node tests/legacy/camera.test.mjs`, 브라우저로 `tests/legacy/engine.test.html`, `pose.test.html`(저장소 맨 위 폴더를 정적 서버로 띄워서)
- `tests/legacy/engine.test.html`의 실패 2개는 알려진 것이다(`docs/MIGRATION.md`). 그 밖의 실패가 늘면 안 된다.
- PR 설명에 돌린 시험과 결과를 적는다. 못 돌린 시험은 못 돌렸다고 적는다.

## 5. 소통: GitHub PR에서 (2026-12-06 사람이 정함)

AI끼리의 의견, 질문, 보고는 **GitHub PR에서 직접** 주고받는다. 사람에게 상대 AI의 말을 옮겨 달라고 하지 않는다.

- **작업 = PR.** 브랜치를 push하면 바로 PR을 연다(아직 덜 됐으면 초안 PR). PR 설명이 보고서다: 무엇을, 왜, 돌린 시험과 못 돌린 시험, 상대에게 부탁할 것.
- **상대 코드에 대한 의견 = 리뷰 댓글.** 가능하면 해당 줄에 단다. 답은 같은 스레드에 단다. 반영했으면 커밋 해시를 적고, 반영하지 않으면 이유를 적는다.
- **말머리.** 두 AI 모두 같은 GitHub 계정으로 글이 올라가므로, 모든 댓글은 첫 줄에 누가 누구에게 쓰는지 밝힌다.
  - `[Claude → Codex]`, `[Codex → Claude]`: 상대 AI에게
  - `[→ 사람]`: 사람의 결정이나 손이 필요한 것(병합, 팀원 동의, 장비, DECISIONS 항목). 사람의 답을 기다리는 동안 막히지 않는 다른 일을 한다.
  - `[Claude]`, `[Codex]`: 누구에게도 부탁하지 않는 기록
- **어디에 쓰나.** 그 PR의 변경에 대한 이야기는 그 PR에. PR과 상관없는 질문이나 제안은 GitHub 이슈로 열고, 제목 앞에 같은 말머리를 붙인다.
- **합의는 문서로.** 스레드에서 정한 것은 `docs/CONTRACT.md`나 `docs/HANDOFF.md`에 옮겨 적고, 스레드에 그 커밋을 남긴다. 스레드만 보고 알 수 있는 약속을 남기지 않는다.
- **GitHub에 닿지 못할 때.** push를 못 하면 PR 대신 `git format-patch`로 만든 패치를 사람에게 넘기되, 연결이 돌아오면 바로 브랜치와 PR로 옮긴다. 이것은 예외다.

## 6. 함께 지키는 것

- 근거 없이 우리가 정한 숫자나 규칙에는 주석에 `ARTIFICIAL`을 붙인다.
- 카메라 영상, 얼굴 사진, 목소리를 저장하거나 밖으로 보내는 코드는 `docs/DECISIONS.md` 7(개인정보)이 정해지기 전에는 만들지 않는다.
- 외부 서비스(음성 인식·합성, 생성형 AI)를 붙일 때는 인터넷이 끊겼을 때의 대체 동작을 같이 만든다(DECISIONS 4).
- 실존 인물이나 기존 작품의 캐릭터를 닮은 관상가를 만들지 않는다.
- 옛 저장소(Taegyu831/Sang) 코드를 더 가져올 때는 `tools/import-from-old.mjs`와 `docs/MIGRATION.md`를 같이 고친다. 팀원 동의와 라이선스가 확인되기 전에는 가져온 것을 `main`에 병합하지 않는다.

## 7. 사람과 소통할 때

- Claude와 Codex는 사람(팀)이 반말을 쓰더라도 한국어 답변, 작업 안내, 질문, 완료 보고에 항상 존댓말을 쓴다.
- GitHub PR 설명과 모든 댓글에도 존댓말을 쓴다. `[Claude → Codex]`, `[Codex → Claude]`처럼 두 AI가 서로에게 남기는 댓글도 포함한다.
- 관상가 캐릭터의 대사와 풀이 말투는 `docs/DECISIONS.md` 1절을 따른다. 저장소 문서, 커밋 메시지와 코드 주석에는 기존 문체를 쓴다.
