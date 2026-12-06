# 관상가 (가칭)

졸업전시 작품. 중간전시가 "관상을 보는 프로그램"이었다면, 최종 전시는 **관상가를 만나는 프로그램**이다.

전시장 바깥은 암막 커튼으로 가려 안쪽에서 무슨 일이 일어나는지 알 수 없다. 비밀스러운 역학원에 들어서는 느낌을 내려는 것이다. 안에는 세로로 긴 모니터에 실사 느낌의 관상가가 있다. 관객이 들어오면 관상가가 알아보고 말을 건다. 카메라로 얼굴을 살피고, 분석 결과는 오른쪽의 더 큰 모니터에 나타난다. 관객이 마이크로 궁금한 것을 물으면(성격, 재물, 사랑 등) 관상가가 **측정한 근거를 대면서** 풀이한다. "당신은 눈이 길고 광대가 좁아서 ~합니다."

이 저장소는 중간전시 저장소([Taegyu831/Sang](https://github.com/Taegyu831/Sang))의 측정과 풀이 자산을 이어받아 이 새 경험으로 다시 짠다.

## 지금 있는 것

- `public/`: 두 화면(세로 캐릭터 화면, 큰 분석 화면)이 서로 상태를 주고받는 **실행 가능한 뼈대**. 카메라, 마이크, 실제 풀이는 아직 없고 버튼으로 흐름을 진행해 볼 수 있다.
- `docs/`: 개념, 흐름, 옛 저장소에서 무엇을 가져올지(이전 계획), 팀이 정해야 할 것, 중간전시에서 넘어온 알려진 문제.
- `tools/import-from-old.mjs`: 옛 저장소에서 필요한 파일만 복사해 오는 스크립트.
- `tests/`: 흐름 시험과 두 화면 동기화 시험.

## 실행해 보기

```bash
python3 -m http.server 8000 --directory public
```

브라우저에서 `http://127.0.0.1:8000`을 연다. 두 창을 같은 브라우저에서 따로 열어야 서로 통한다.

- 캐릭터 화면: `character.html?dev=1`
- 분석 화면: `analysis.html?dev=1`
- `?dev=1`을 붙이면 아래에 개발용 조작판이 나온다. 캐릭터 화면에 `?auto=1`을 더하면 말 걸기, 촬영, 마무리가 시간에 맞춰 저절로 넘어간다.

## 시험

```bash
node tests/flow.test.mjs          # 체험 흐름(상태 전이) 시험
node tests/sync.e2e.mjs           # 두 화면 동기화 시험 (playwright과 chromium 필요)
```

## 옛 저장소에서 가져오기

```bash
git clone https://github.com/Taegyu831/Sang.git ../Sang-old
node tools/import-from-old.mjs ../Sang-old --dry-run   # 무엇을 복사할지 먼저 본다
node tools/import-from-old.mjs ../Sang-old             # 실제로 복사
```

무엇을 왜 가져오고 버리는지는 [docs/MIGRATION.md](docs/MIGRATION.md)에 있다. 가져온 뒤에는 `src/engine/IMPORTED_FROM.txt`에 어느 커밋에서 가져왔는지 남는다.

## 문서

| 문서 | 내용 |
|---|---|
| [docs/CONCEPT.md](docs/CONCEPT.md) | 작품 개념, 공간, 중간전시와 달라지는 점 |
| [docs/FLOW.md](docs/FLOW.md) | 입장부터 퇴장까지 일곱 단계와 두 화면의 역할 |
| [docs/MIGRATION.md](docs/MIGRATION.md) | 옛 저장소 파일을 가져올지, 고칠지, 버릴지 |
| [docs/DECISIONS.md](docs/DECISIONS.md) | 팀이 정해야 하는 것과 제안 |
| [docs/KNOWN_ISSUES.md](docs/KNOWN_ISSUES.md) | 중간전시에서 확인된 문제, 새 설계가 풀어야 할 것 |
| [docs/CONTRACT.md](docs/CONTRACT.md) | 엔진 공통 인터페이스, 측정·풀이·대사 데이터 규격, 두 화면 이벤트 규격 |
| [docs/HANDOFF.md](docs/HANDOFF.md) | 지금 상태, 브랜치, 파일 소유, 남은 일 (작업 인수인계) |
| [AGENTS.md](AGENTS.md) | AI 협업 규칙: Claude(엔진)와 Codex(캐릭터, 화면)의 역할과 브랜치 |

## 표기 습관

근거 없이 우리가 정한 숫자나 규칙에는 코드 주석에 `ARTIFICIAL`을 붙인다(중간전시 저장소와 같은 습관). 시험하며 바뀔 값이라는 표시다.
