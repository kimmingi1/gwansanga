# NOTICE: 가져온 코드와 외부 자료

이 저장소에 들어 있는 남의 것과 옛 작업을 적는다. 새로 가져오면 이 파일도 고친다.

## 중간전시 저장소(Taegyu831/Sang)에서 가져온 것

- 출처: https://github.com/Taegyu831/Sang 커밋 `48e91cd`. 무엇을 어디로 옮겼는지는 `src/engine/IMPORTED_FROM.txt`, `docs/MIGRATION.md`.
- 팀원(Taegyu831)이 만든 측정·풀이 코드와 풀이 데이터(`src/engine/**` 중 vendor 제외, `tests/legacy/**`, `tools/legacy/**`, `docs/legacy/**`).
- 이 저장소로 옮겨 쓰는 것은 팀원이 동의했다(2026-12-06, 사람이 확인해 알림).
- 옛 저장소에는 코드 라이선스가 없고, 이 저장소의 코드 라이선스도 아직 정하지 않았다(`docs/DECISIONS.md` 10). 정하기 전까지는 별도 허락 없이 다른 곳에서 쓸 수 없다.

## MediaPipe (`src/engine/vendor/mediapipe/`)

Google의 MediaPipe Tasks Vision 라이브러리와 모델을 고치지 않고 넣었다. 라이선스 전문은 `LICENSES/Apache-2.0.txt`.

| 파일 | 무엇 | 라이선스 | 확인한 곳 |
|---|---|---|---|
| `vision_bundle.mjs`, `wasm/` | MediaPipe Tasks Vision 라이브러리 | Apache License 2.0 | npm `@mediapipe/tasks-vision`의 license 항목, https://github.com/google-ai-edge/mediapipe/blob/master/LICENSE |
| `face_landmarker.task` | Face Landmarker 모델 | Apache License 2.0 | 공식 문서가 모델 카드로 연결하는 https://huggingface.co/litert-community/MediaPipe-FaceLandmarker |
| `hair_segmenter.tflite` | Hair Segmentation 모델 | Apache License 2.0 | 공식 문서가 모델 카드로 연결하는 https://huggingface.co/litert-community/MediaPipe-ImageSegmenter-Hair |

Copyright Google LLC. 라이브러리 버전은 파일 안에 적혀 있지 않다(옛 저장소에서 그대로 가져옴). 모델 라이선스는 위 모델 카드 페이지의 표기로 확인했고, Google이 낸 모델 카드 PDF 원문은 열어 보지 못했다.

## 관상가 그림과 목소리 (`public/assets/`)

- `spirit-portrait.png`: 푸른 빛의 신령 초상. 2026-12-12 Figma의 그림 생성 기능으로 만들었다(사람이 허락). 실제 인물이 아니다.
- `voice-spirit/`, `voice/`: ElevenLabs로 만든 목소리. 신령 목소리는 무료 요금제의 보이스 디자인으로 만들어 출처를 적어야 하고 상업적으로 쓸 수 없다. 화면에도 출처를 적는다.
- `fortune-teller-*`, `analysis-title.png`: 할머니 관상가 그림과 영상, 분석 화면 제목 그림. Codex 작업 폴더에서 가져왔고 무엇으로 만들었는지는 적혀 있지 않다(Codex가 채운다).

## 글꼴 (`public/fonts/`)

IBM Plex Sans KR, IBM Plex Mono, Noto Serif KR. SIL Open Font License 1.1. 라이선스 파일이 같은 폴더에 있다(`LICENSE-IBMPlex-OFL.txt`, `LICENSE-NotoSerifKR-OFL.txt`).

## 관상 풀이 원문 (`src/engine/parts.json`)

중간전시 때 팀이 여러 관상 자료를 읽고 모아 정리한 풀이다. 풀이마다 어느 책이나 사이트에서 왔는지는 적혀 있지 않다(`docs/MIGRATION.md`). 출처를 찾으면 여기에 더한다.
