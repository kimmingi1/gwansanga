# 공통 인터페이스와 규격

관상 엔진(Claude 담당)과 캐릭터 시스템·전시 화면(Codex 담당)이 만나는 자리. 코드로는 세 파일이다.

| 파일 | 내용 | 누가 고치나 |
|---|---|---|
| `src/engine/api.js` | 엔진의 유일한 입구(측정, 풀이, 답) | Claude. 함수 모양을 바꿀 때는 이 문서와 함께 PR로 |
| `src/contract/schema.js` | 데이터 규격, 주제 목록, 검사 함수 | 공유. 둘 다 확인하는 PR로만 |
| `src/contract/events.js` | 두 화면 사이 메시지 규격 | 공유. 둘 다 확인하는 PR로만 |

시험: `node --test tests/contract.test.mjs` (카메라 없이 측정부터 답까지 한 바퀴).

카메라를 열고 MediaPipe를 돌리는 일은 카메라 실행기(`src/engine/camera-runner.js`, 2절 끝)가 한다. 화면 쪽은 이것도 `api.js`에서 가져다 쓴다(`prepareCamera`, `runCamera`, `cameraDelegate`를 다시 내보냄). 엔진 안쪽 파일은 직접 import하지 않는다(AGENTS.md 2절).

## 1. 흐름 한눈에

```
 카메라 ─ MediaPipe ─▶ FaceFrame ─┐
 3D 스캐너(예정) ─▶ 비율 값 ──────┤
                                   ▼
                   engine.startMeasurement() ─ addFrame / addValues ─▶ (진행, 거절 이유)
                                   │ finish()
                                   ▼
                              Measurement ─ engine.read() ─▶ Reading ─ engine.answer(topic) ─▶ Utterance
                                                               │                                   │
                                              분석 화면: 부위 표, 얼굴 그림        캐릭터: TTS, 립싱크, 몸짓
                                                                                  분석 화면: 근거 부위 강조
```

- 엔진(`api.js`)은 DOM, 카메라, 마이크, 스피커를 쓰지 않는다. 엔진은 결과 숫자와 문장만 돌려준다. 카메라를 열고 MediaPipe를 돌리는 것은 브라우저 전용 카메라 실행기(`camera-runner.js`)가 하고, 그 결과를 `addFrame`으로 엔진에 넣는다.
- 캐릭터가 하는 **풀이 문장은 엔진이 만든다**. 캐릭터 쪽은 그 문장을 소리와 입 모양과 몸짓으로 옮긴다(DECISIONS 5의 제안 (나): 근거 있는 미리 쓴 문장). 인사, 촬영 안내, 맞장구 같은 **상황 대사는 캐릭터 쪽**이 쓴다.
- 주제(질문)를 고르는 일(음성 인식 → 다섯 주제 중 하나)은 캐릭터 쪽이 한다. 엔진은 주제 id만 받는다.

## 2. 엔진 입구 (`src/engine/api.js`)

```js
import { createEngine, loadPartsContent } from "../src/engine/api.js";
const engine = createEngine({ content: await loadPartsContent(), address: "손님" });
```

| 함수 | 받는 것 | 돌려주는 것 |
|---|---|---|
| `createEngine(opts)` | `content`(parts.json, 필수), `random`, `now`, `address`(부르는 말, 기본 "손님"). 기준값은 바꿔 끼울 수 없다(`calibration.js` 고정, 판은 `CALIBRATION_VERSION`) | 엔진 |
| `engine.startMeasurement({ source, options, relax, inspect })` | `source`: `"camera"`, `"scanner"`, `"sample"`. `options`: 촬영 조건(`capture.js` CAPTURE 위에 덮음). `relax`: 참이면 잘 안 모일 때 조건을 스스로 늦춘다(카메라 실행기가 켠다). `inspect`: 시험용, 없어도 된다. 받아들인 카메라 장면마다 `{ zone, pose, before, frontal, values }`(고개 보정 전, 점을 정면으로 돌린 뒤, 최종 비율 값)를 받는다. 측정에는 영향이 없고 전시 화면은 쓰지 않는다(KNOWN_ISSUES 3, `tools/pose-summary.mjs`) | 측정 세션 |
| `session.addFrame(frame)` | FaceFrame (아래) | FrameReport |
| `session.addValues({ values, pose, weight, t })` | 이미 계산한 비율 값(스캐너, 샘플) | FrameReport |
| `session.done`, `.progress`, `.nextZone`, `.frames`, `.tier` | | 다 모였는지, 0..1, 다음 방향, 받은 프레임 수, 조건을 늦춘 단계(0, 1, 2) |
| `session.finish()` | | Measurement |
| `engine.read(measurement, { age })` | `age`: 20, 30, 40, 50 또는 null | Reading |
| `engine.answer(reading, topic, { exclude })` | 주제 id. `exclude`(없어도 된다): 이미 말한 근거 부위 id 목록(앞선 답들의 `evidence`). 이어 물을 때 같은 부위를 되풀이하지 않게 한다 | Utterance |

`done`이 참이 되면 부르는 쪽이 `finish()`한다. 시간 제한(`public/js/config.js`의 `measureHardLimitMs`)이 지나면 다 안 모였어도 `finish()`할 수 있다. 그때는 `quality`가 낮게 나온다.

### 카메라 실행기 (`src/engine/camera-runner.js`, 브라우저 전용, `api.js`에서 가져옴)

```js
import { createEngine, loadPartsContent, prepareCamera, runCamera } from "../../src/engine/api.js";
await prepareCamera();                          // 첫 손님 전에 모델을 읽어 둔다(GPU, 안 되면 CPU)
const run = runCamera({ engine, video, onFrame: ({ report, face, tier }) => { /* 촬영 안내 */ } });
const { outcome, measurement, reason } = await run.finished;
if (outcome === "failed") { /* measureFailed: reason으로 다시 찍자고 안내 */ }
```

| 것 | 뜻 |
|---|---|
| `prepareCamera()` | MediaPipe 모델을 한 번 읽는다. 여러 번 불러도 한 번만. `cameraDelegate()`는 `"GPU"`, `"CPU"` 또는 `null` |
| `runCamera({ engine, video, onFrame, inspect, camera, timeLimitMs })` | 카메라를 열어 `video`에 보여 주고 프레임마다 측정한다. `inspect`(시험용)는 `startMeasurement`에 그대로 넘긴다. 한 번에 하나만 돈다(새로 부르면 앞의 것은 멈춘다). `video`를 거울처럼 뒤집는 것은 화면 CSS 몫 |
| `onFrame({ report, face, tier, t })` | `report`는 FrameReport. `face`는 `{x, y, fill}`(코끝 위치 0..1, 카메라가 본 그대로이며 거울로 뒤집지 않음, 얼굴 높이를 화면 짧은 변에 견준 비율) 또는 `null`. 촬영 안내 대사와 화살표는 이것으로 고른다 |
| `run.finished` | `{ outcome, measurement, reason? }`. `outcome`: `done`(다 모임), `time`(얼굴을 처음 본 뒤 40초. 새 장면이 끊겨도 실제 시간으로 잰다. 또는 마지막 단계까지 늦춤), `cut`(`run.cut()`), `failed`(`time`이나 `cut`에 닿았는데 쓸 만한 프레임이 15장보다 적음), `stopped`(`run.stop()`). `failed`와 `stopped`는 `measurement`가 `null`이다. `failed`에는 `reason`이 붙는다: 그동안 가장 많이 거절된 이유(FrameReport의 `reason`과 같은 값, 예: `yaw`, `far`, `dark`. 얼굴이 안 보여 거절된 장면은 `none`이나 `dark`로 세어진다). 거절된 장면이 하나도 없으면, 장면을 하나도 못 읽었을 때(카메라가 멈춤 등) `none`, 쓸 만한 장면만 들어왔는데 15장이 되기 전에 끝났을 때(`cut()`이 이르거나, 얼굴을 본 뒤 카메라나 판독이 멈춰 시간 제한에 닿음) `null`이다. 시간 제한은 판독을 기다리는 중에도 적용되고, 제한 뒤에 도착한 판독은 세지 않는다. 화면은 `null`이면 이유 없이 "다시 찍어요"만 안내한다. 측정을 풀이에 쓸지는 이 `outcome`으로 정한다. 화면 쪽이 `quality`나 프레임 수로 따로 판정하지 않는다. 카메라를 못 열면(권한 거부 등) 오류로 끝난다 |
| `run.cut()` | 모은 데까지로 끝낸다. 화면 쪽 시간 제한(`measureHardLimitMs`)에 쓴다. 모자라면 `failed` |
| `run.stop()` | 결과 없이 멈추고 카메라를 끈다. 손님이 떠났을 때 |

- 측정 방법과 조건은 중간전시 촬영(`talk/capture-room.js`)과 같다: 같은 MediaPipe 설정, 넓은 화면에서는 가운데 정사각형에서 얼굴 찾기, 같은 엄격한 조건(`STRICT`), 안 모이면 조건 늦추기, 40초 제한. 두 전시의 숫자를 같이 쓰기 위해서다.
- 얼굴 크기(`far`, `near` 판정)는 화면의 짧은 변에 견준다. 가로 화면에서는 높이(중간전시와 같음), 세로로 든 휴대폰에서는 폭이다. 그래서 휴대폰은 세로 그대로 써도 된다.
- 카메라의 새 장면마다 한 번 잰다(`requestVideoFrameCallback`). 화면 갱신마다 재면 같은 장면을 두세 번 세어 프레임 수 한도(방향 대기 450장, 최대 400장)에 너무 일찍 닿는다. 이 한도는 초당 30장을 가정한 값이다.
- 중간전시와 다른 점: 사진(얼굴 그림, 옆얼굴)을 만들지 않고, 웃는 얼굴 비교를 하지 않는다. 카메라 영상과 사진은 저장하지도 밖으로 보내지도 않는다(DECISIONS 7).
- 시험: `node --test tests/camera-runner.test.mjs`(가짜 장면), 브라우저로 `tests/camera-runner.test.html`(진짜 카메라와 모델).

## 3. 데이터 규격

모든 자료는 평범한 객체라 `BroadcastChannel`로 그대로 보낼 수 있다. 판(`schema`)은 필드를 빼거나 뜻을 바꿀 때만 올린다. 필드를 더하기만 할 때는 그대로 둔다. 받는 쪽은 모르는 필드를 무시한다.

### FaceFrame (`addFrame`에 넣는 것)

| 필드 | 형 | 뜻 |
|---|---|---|
| `landmarks` | `{x,y,z}[]` 또는 `null` | MediaPipe FaceLandmarker `faceLandmarks[0]`. 0..1 정규화, 468개 이상(478이면 홍채 포함). 얼굴이 없으면 `null` |
| `width`, `height` | 수 | 영상 크기(화소) |
| `t` | 수 | 시각(ms). 없으면 지금 |
| `blend` | `{이름: 점수}` | `faceBlendshapes[0].categories`를 바꾼 것. 웃음, 눈 감음 판정에 쓴다. 없어도 된다 |
| `light` | 수 | 화면 평균 밝기(0..255). 얼굴이 없을 때 어두워서인지 알리는 데 쓴다. 없어도 된다 |

### FrameReport (`addFrame`, `addValues`가 돌려주는 것)

| 필드 | 뜻 |
|---|---|
| `ok` | 이 프레임을 썼는가 |
| `reason` | 안 썼다면 왜: `none`(얼굴 없음), `dark`(얼굴 없음, 화면이 어두움: `light` < 60), `far`, `near`, `off-center`, `yaw`, `pitch-up`, `pitch-down`, `roll`, `blink`, `smile`, `mouth-open`, `frown`, `bad-input`. 캐릭터가 이걸 보고 "조금 가까이 오게나" 같은 말을 고른다 |
| `progress` | 0..1 |
| `nextZone` | 다음에 보여 줄 방향 `front`, `left`, `right`, 다 모였으면 `null`. 캐릭터의 촬영 안내 대사에 쓴다 |
| `done` | 다 모였는가 |

### Measurement (얼굴 측정 결과, `gwansanga.measurement/1`)

| 필드 | 형 | 뜻 |
|---|---|---|
| `schema` | 문자 | `"gwansanga.measurement/1"` |
| `id` | 문자 | 이 측정의 id. Reading과 Utterance가 이 id를 단다 |
| `source` | 문자 | `camera`, `scanner`, `sample` |
| `takenAt`, `durationMs` | 수 | 시작 시각, 걸린 시간 |
| `frames` | 정수 | 쓴 프레임 수 |
| `values` | `{비율키: 수 또는 null}` | 비율 값(`src/engine/calibration.js`의 키). 못 잰 값은 `null` |
| `coverage`, `zones` | | 고개 각도 범위, 방향별 프레임 수 |
| `context` | | 촬영 조건(평균 pitch, 얼굴 크기, 보정량, `captureTier` 조건을 늦춘 단계). 기준값 재계산용 |
| `quality` | `{score, level, stability, reasons}` | **측정 신뢰도**. `score` 0..1, `level` `good`/`fair`/`poor`, `reasons` `few-frames`, `unstable`, `no-turn` |
| `calibrationVersion` | 문자 | 어느 기준값으로 판정했는가. 전시 중에는 고정 |

측정 신뢰도 `score` = 0.5 × 안정도(앞뒤 절반 프레임 값이 얼마나 같은가) + 0.25 × 모은 양 + 0.25 × 세 방향을 다 봤는가. 비중과 단계 경계(0.75, 0.45)는 ARTIFICIAL.

### Reading (관상 풀이 결과, `gwansanga.reading/1`)

| 필드 | 뜻 |
|---|---|
| `measurementId`, `calibrationVersion`, `age` | 어느 측정에서 나왔나 |
| `headline` | 한 줄 요약 ("이성적인 판단과 … 돋보이는 사람") |
| `who` | headline의 앞부분(사람을 꾸미는 말) |
| `parts` | **분석 부위** 목록(MeasuredPart), 두드러진 순서 |
| `top` | 가장 두드러진 부위 id 1~3개(분석 화면 첫 줄) |
| `confidence` | 풀이 전체의 신뢰도(지금은 측정 `quality.score`와 같다) |
| `values` | 측정 값 사본(다른 창에서 답을 다시 만들 때 쓴다) |

### MeasuredPart (분석 부위)

| 필드 | 예 | 뜻 |
|---|---|---|
| `id` | `"jaw"` | 부위 카드 id(`parts.json`). 강조, 근거 표시에 쓰는 이름 |
| `part` | `"턱"` | 부위 이름 |
| `key`, `label` | `"jawCheek"`, `"턱 너비 / 광대 너비"` | 판정에 쓴 비율 |
| `value`, `unit`, `display` | `83.2`, `"%"`, `"83.2%"` | 잰 값 |
| `typical` | `"80.0%"` | 보통 값(기준값의 가운데) |
| `z` | `2.1` | 보통에서 몇 단계 떨어졌나 |
| `dir` | `"high"` | `high`, `low`, `middle`(보통) |
| `name` | `"꽤 넓고 각진 턱"` | 부르는 이름(세기 말 포함) |
| `reliability` | `"medium"` | 이 비율을 얼마나 믿을 수 있나(랜드마크 특성, `calibration.js`) |
| `confidence` | `0.75` | **이 부위 판정의 신뢰도** 0..1 = 비율 신뢰도 × 측정 신뢰도 × (경계 근처면 0.6) |
| `nearBoundary` | `false` | 보통과 한쪽의 경계(0.5단계) 근처인가. 참이면 단정하지 말 것(KNOWN_ISSUES 1) |
| `sentence` | `"턱 너비가 광대 너비의 83%입니다. 보통은 80%쯤입니다."` | 근거 문장. **잰 수치가 들어 있어 말로 읽지 않는다**(화면에만, DECISIONS 7) |
| `spoken` | `"턱 폭을 재 보니 꽤 넓고 각진 턱이야."` | **말로 하는 근거 한 줄**(수치 없음, 관상가 말투). "왜 그렇게 봐요?"에 이것을 말하고 수치는 분석 화면에 `display`, `typical`로 보인다. 보통(`middle`) 부위는 "여느 사람들과 크게 다르지 않아."가 붙는다 |
| `gist`, `readings` | | 한 줄 요약, 모아 온 원문 풀이 `{text, domain}` |
| `draw` | `[["jawLeft","jawRight"], …]` | 얼굴 그림에 그을 선(랜드마크 이름 쌍, `features.js` LANDMARK) |

### Utterance (대사 출력, `gwansanga.utterance/1`)

| 필드 | 뜻 |
|---|---|
| `id` | **답 id**(`answerId`). 같은 주제를 다시 물어도 답마다 다르다. 답 메시지(`answer.*`, `speech.line`)가 이것을 단다 |
| `topic`, `label` | 주제 id와 이름 |
| `measurementId` | 어느 측정의 답인가 |
| `lines` | 줄 목록. 한 줄 = 한 숨. `{ text, marked, evidence }` |
| `lines[].text` | **소리로 읽을 글**(표시 없음). TTS, 립싱크에 이것을 넣는다 |
| `lines[].marked` | 강조 표시가 있는 글. 지금 엔진은 `⟦강조할 말⟧`만 쓴다(부위 이름과 성향 말 모두). `⟪부위id|부위 이름⟫`은 나중을 위해 자리만 있다(`plainText()`가 둘 다 뗀다). 화면에서 꾸밀 때 쓴다 |
| `lines[].evidence` | 그 줄이 근거로 댄 부위 id. 캐릭터가 그 줄을 말하는 동안 분석 화면이 이 부위를 밝힌다. **빈 배열이면 강조를 끈다**(인사말, 조언처럼 부위를 말하지 않는 줄) |
| `speech` | 모든 줄의 `text`를 이은 것 |
| `evidence` | 답 전체의 근거 부위 id |
| `memo` | 짧은 요약 말(카드, 자막용) |
| `exhausted` | `exclude`로 부위를 뺐더니 이 주제에서 말할 부위가 하나도 남지 않았는가. 참이면 답은 부위 없이 하는 말(두드러진 곳이 없는 얼굴과 같은 말)이고 `evidence`가 비어 있다. 캐릭터는 "그 얘긴 다 했구먼" 같은 상황 대사로 넘어가거나 다른 주제를 권하면 된다. `exclude`를 주지 않으면 늘 `false` |

**이어 묻기(`exclude`).** 같은 측정에 같은 주제나 다른 주제를 이어 물을 때, 앞선 답들의 `evidence`를 모아 `exclude`로 넘기면 그 부위는 말하지 않는다. 뺀 부위는 그 답 안의 모든 곳(첫 문장의 부위, 주제별 부위, 조심할 점, 인연의 짝 부위)에서 빠진다. 말할 부위가 남지 않으면 예전 근거로 돌아가지 않고 `exhausted: true`로 알린다: 같은 근거를 다시 말할지는 캐릭터 쪽이 정한다(그때는 `exclude` 없이 다시 부르면 된다). 사람이 바뀌면(새 측정) 모은 목록을 비운다. 모르는 id는 무시한다.

주제 id: `character`(성격), `money`(재물), `love`(사랑), `timing`(시기), `bond`(인연). `public/js/config.js`의 TOPICS와 같다. 엔진 안쪽 이름(`self`, `work`, `time`)은 밖으로 내보내지 않는다.

**근거 부위를 정하는 법.** 엔진은 부위를 말할 때 늘 그 이름을 `⟦⟧`로 감싼다(`talk/spoken.js`의 `seen`, `bareName`). `evidence`는 한 줄의 `⟦⟧` 토큰 가운데 `Reading.parts`의 이름(세기 말 "살짝", "꽤"를 뗀 것 포함)과 **꼭 같은 것**만 센다. 글 전체에서 부분 문자열을 찾지 않으므로, 성향 말 속에 부위 이름이 섞여도 근거로 잡히지 않는다. 2026-12-06에 샘플 얼굴 15개의 답 255줄로 비교했을 때, 앞의 부분 문자열 방식과 결과가 모두 같았다(140줄에 근거 있음). 더 확실하게 하려면 엔진이 `⟪부위id|이름⟫`을 직접 내보내면 되는데, 그러면 `memo`에 들어가는 말이 바뀌어 옛 시험도 고쳐야 한다. 관상가 말투로 다시 쓸 때 함께 바꾼다(Claude).

**지금 말투에 대해.** 문장은 중간전시의 "~해요" 말투 그대로다(`talk/spoken.js`). 관상가 말투로 다시 쓰는 것은 Claude의 다음 작업이고, 규격(필드)은 그대로 둔다. 그래서 캐릭터 쪽은 지금 문장으로 립싱크를 개발해도 된다.

## 4. 이벤트 (두 화면 동기화, `src/contract/events.js`)

통로는 `public/js/bus.js`(BroadcastChannel, 같은 컴퓨터 같은 브라우저). 규칙:

- **상태는 하나가 쥔다.** 캐릭터 화면(host)만 상태를 바꾼다. 분석 화면은 받아서 그린다. 분석 화면의 버튼은 `event`로 host에 부탁한다.
- **엔진은 host 쪽 창에서 돈다.** 카메라가 그쪽에 붙어 있고, 측정과 풀이 결과는 메시지로 분석 화면에 보낸다.
- 지금 있는 세 메시지(`hello`, `state`, `event`)는 모양을 바꾸지 않는다. 새 메시지는 `message(type, payload)`로 만들어 `type`, `v`, `seq`, `at`이 붙는다.
- 받는 쪽은 모르는 `type`을 무시하고, `validateMessage()`로 검사할 수 있다.

| type | 보내는 쪽 | 필드 | 언제 |
|---|---|---|---|
| `hello` | 분석 | | 분석 화면이 열릴 때(새로 고침 포함). host는 `state`를 다시 보내고 이어서 `sync`를 보낸다 |
| `state` | 캐릭터 | `snapshot` | 체험 상태가 바뀔 때(`flow.js`의 일곱 단계) |
| `event` | 아무나 | `event`, `data` | host에게 사건을 부탁(시험 버튼, 터치 질문) |
| `sync` | 캐릭터 | `snapshot`, `reading`, `answer` | `hello`에 대한 답. 지금 모습 전체. `reading`은 지금 풀이 또는 `null`, `answer`는 `{ utterance, index }` 또는 `null`(`index`는 지금 말하는 줄, 첫 줄 전이면 -1) |
| `rendered` | 분석 | `what`(`"reading"`), `measurementId` | 분석 화면이 풀이를 다 그렸을 때. host는 이것을 받고 `analysisShown`을 일으킨다 |
| `measure.progress` | 캐릭터 | `progress`, `nextZone`, `reason` | 촬영 중(초당 몇 번이면 충분) |
| `measure.result` | 캐릭터 | `measurement` | 촬영이 끝나면, `measureDone` 바로 앞 |
| `reading` | 캐릭터 | `reading` | 풀이가 나오면(분석 표를 그린다) |
| `answer.start` | 캐릭터 | `answerId`, `utterance` | 답을 말하기 시작할 때. `answerId` = `utterance.id` |
| `speech.line` | 캐릭터 | `answerId`, `topic`, `index` | 그 답의 몇 번째 줄을 말하기 시작했는지(립싱크 쪽이 보냄) |
| `answer.end` | 캐릭터 | `answerId`, `topic`, `outcome` | 답이 끝났을 때. `outcome`: `done`(끝까지), `interrupted`(도중에 멈춤), `error`(합성·재생 실패) |
| `focus` | 아무나 | `partIds` | 부위 강조(빈 배열이면 끔) |

**답 id.** `speech.line`, `answer.end`는 `answerId`가 꼭 있어야 한다. 같은 주제를 연달아 물으면 `topic`과 `index`만으로는 어느 답의 줄인지 알 수 없기 때문이다. 분석 화면은 지금 보이는 답의 `answerId`와 다른 `speech.line`을 무시한다(늦게 도착한 앞 답의 메시지).

**답이 끝났을 때 host.** `outcome`이 무엇이든 host는 `answerDone`을 일으켜 `qa`로 돌아간다. 사람이 떠나서 멈춘 것이면 `personLeft`가 먼저 처리되어 `idle`로 가고, 그 뒤의 `answerDone`은 무시된다(`flow.js`: 할 수 없는 사건은 무시). 그래서 지금 `flow.js`를 바꾸지 않아도 된다. 답하는 중에 새 질문을 받아 바로 넘어가는 동작(`answering`에서 `questionAsked`)이 필요하면 `flow.js` 변경과 함께 `contract:` PR로 낸다(Codex 제안).

**분석을 다 보여 줬다는 기준.** host는 `reading`을 보낸 뒤 분석 화면의 `rendered`(같은 `measurementId`)를 받으면 `analysisShown`을 일으킨다. 분석 화면이 닫혀 있거나 응답이 없을 때를 위해 host는 대기 시간을 두고, 시간이 지나면 그대로 넘어간다. 그 시간 값(`public/js/config.js`, ARTIFICIAL)은 Codex가 정한다.

한 바퀴 순서:

```
캐릭터(host)                                          분석
 state(greeting) ───────────────────────────────────▶ "말을 걸고 있다"
 state(measuring) ──────────────────────────────────▶ "얼굴을 살피는 중"
 measure.progress {0.3, "left", null} ×n ───────────▶ 진행 막대
 measure.result {measurement} ──────────────────────▶
 state(analyzing)  (host.apply("measureDone"))
 reading {reading} ─────────────────────────────────▶ 부위 표, 얼굴 그림
   ◀──────────────────────────────────────────────── rendered {"reading", measurementId}
 state(qa)        (host.apply("analysisShown"), 응답이 없으면 대기 시간 뒤)
   ◀── (음성 인식이 주제를 고름, 또는 분석 화면 버튼이 event{questionAsked, {topic}})
 state(answering, topic) ───────────────────────────▶ 질문 표시
 answer.start {answerId, utterance} ────────────────▶ 근거 부위 표
 speech.line {answerId, topic, 0} … {…, n} ─────────▶ 그 줄의 evidence 밝힘(빈 배열이면 끔)
 answer.end {answerId, topic, "done"} ──────────────▶
 state(qa)        (host.apply("answerDone"))

분석 화면을 새로 열면(어느 단계에서든)
   ◀──────────────────────────────────────────────── hello
 state(지금) ───────────────────────────────────────▶
 sync {snapshot, reading, answer: {utterance, index}} ▶ 표, 근거, 지금 줄을 한 번에 되살림
```

## 5. 3D 스캐너 (자리만 잡음)

- 장비와 출력 형식이 아직 정해지지 않았다. 정해지면 Claude가 붙인다.
- 들어오는 길은 두 가지로 열어 두었다.
  1. 스캐너가 얼굴 점(랜드마크 이름별 3D 좌표)을 준다 → `features.js`의 `computeFrontFeatures`로 비율을 계산해 `addValues({ values, pose })`로 넣는다.
  2. 스캐너가 깊이 값(코 높이, 턱 깊이 등)을 준다 → 비율 키를 새로 더한다(`calibration.js`에 기준값 필요). 규격은 필드를 더하기만 하므로 판은 그대로다.
- 어느 쪽이든 `Measurement.source`는 `"scanner"`이고, Reading과 Utterance의 모양은 같다. 캐릭터 쪽은 고칠 것이 없다.
- 옛 저장소의 `dist/lab/`(3D 깊이 시험)은 아직 가져오지 않았다(MIGRATION.md 보류).
