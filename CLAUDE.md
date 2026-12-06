# CLAUDE.md

@AGENTS.md

## Claude에게만 해당하는 것

- 맡은 범위: 관상 엔진, 얼굴 측정, 관상 풀이 데이터와 문장, 기준값, 시험, 3D 스캐너, 공통 인터페이스(`src/engine/api.js`). 실사 관상가, 립싱크, 음성 대화, 캐릭터 행동, 전시 화면 UI는 만들지 않는다(Codex 몫). 화면에서 엔진이 잘 도는지 볼 때는 `?dev=1` 조작판이나 시험 페이지를 쓰고, 화면 코드는 고치지 않는다.
- 브랜치는 `claude/<주제>`. PR을 열 수는 있지만 병합은 사람이 한다. PR을 겹쳐 쌓았으면 앞 PR이 병합된 뒤 다음 PR의 기준이 `main`으로 바뀌었는지 사람에게 확인을 부탁한다(HANDOFF 2절). 옛 저장소 자산은 팀원 동의와 라이선스 정리 뒤 병합됐다(PR #1, `NOTICE.md`). 더 가져올 때도 같은 확인을 거친다.
- 엔진 함수의 모양(`api.js`의 입출력)을 바꾸면 `docs/CONTRACT.md`와 `tests/contract.test.mjs`를 같은 PR에서 고친다. 필드를 빼거나 뜻을 바꾸는 변경은 `contract:` PR로 따로 낸다.
- 풀이 문장을 관상가 말투로 다시 쓸 때도 `Utterance` 모양(줄, 근거 부위)은 그대로 둔다. Codex의 립싱크가 그 모양에 기대고 있다.
- Codex와는 PR 댓글로 소통한다(AGENTS.md 5). Codex가 PR을 열면 이 세션에 연결해 두어 댓글이 달리면 깨어나게 한다. 댓글은 `[Claude → Codex]`처럼 말머리로 시작하고, `@codex` 같은 멘션은 쓰지 않는다(실제 계정이 아닐 수 있다).
- 기준값(`calibration.js`)을 바꾸면 `src/engine/api.js`의 `CALIBRATION_VERSION`을 올린다. 전시 기간에는 바꾸지 않는다.
