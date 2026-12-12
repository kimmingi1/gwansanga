// MediaPipe Face Mesh indices, used only for display crops.
const crops = {
  face: [10, 152, 234, 454, 172, 397],
  eyes: [33, 133, 159, 145, 362, 263, 386, 374],
  leftCheek: [234, 93, 50, 205],
  rightCheek: [454, 323, 280, 425],
  nose: [168, 1, 2, 98, 327],
};
// 시안(콜라주) 화면에만 쓰는 부위. 점들의 한가운데를 중심으로 자른다.
// [점 목록, 점들의 가로 길이에 대한 너비, 가로÷세로, 세로로 옮길 정도(높이에 대한 비율)]. 숫자는 모두 ARTIFICIAL.
const studyCrops = {
  forehead: [[54, 284, 10, 107, 336], 0.85, 1.9, 0],
  brow: [[70, 107, 105], 1.25, 1.7, 0.05],
  eye: [[362, 263, 386, 374], 1.75, 1.45, -0.12],
  noseTip: [[98, 327, 1, 2], 1.9, 1.3, -0.12],
  mouth: [[61, 291, 0, 17], 1.3, 1.75, 0],
  philtrum: [[98, 327, 2, 0], 1.45, 1.8, 0],
  chin: [[172, 397, 17, 152], 0.75, 1.9, 0.1],
};
// 측정선과 얼굴 오려 내기에 쓰는 점. 이름은 엔진 features.js와 같은 자리다.
const guide = {
  top: 10, glabella: 9, noseTip: 1, noseBase: 2, chin: 152, lip: 13,
  eyeLeftInner: 133, eyeRightInner: 362, eyeRightOuter: 263, noseLeft: 98, noseRight: 327,
  mouthLeft: 61, mouthRight: 291, faceLeft: 234, faceRight: 454,
};
const oval = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];

function draw(video, left, top, w, h, limit) {
  if (w < 1 || h < 1) return null;
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, limit / Math.max(w, h));
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.drawImage(video, left, top, w, h, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
}

// 얼굴 가운데의 평균 밝기(0..1). 어두운 부스에서 화면 사진만 밝게 보이게 하는 데 쓴다.
function brightness(video, left, top, w, h) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 24;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  context.drawImage(video, left, top, w, h, 0, 0, 24, 24);
  const { data } = context.getImageData(0, 0, 24, 24);
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) sum += data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
  return sum / (data.length / 4) / 255;
}

/** 부위 사진들과, 얼굴 전체 장면(portrait) 및 그 장면에 맞춘 점(guide: 0..1)을 같은 순간의 것으로 만든다. */
export async function captureFacePhotos(video, landmarks) {
  const width = video.videoWidth;
  const height = video.videoHeight;
  if (!width || !height) return null;
  const at = (index) => landmarks[index];
  const usable = (indices) => indices.every((index) => Number.isFinite(at(index)?.x) && Number.isFinite(at(index)?.y));

  const bounds = (indices, pad) => {
    const xs = indices.map((index) => at(index).x * width);
    const ys = indices.map((index) => at(index).y * height);
    const padding = (Math.max(...xs) - Math.min(...xs)) * pad;
    const left = Math.max(0, Math.min(...xs) - padding);
    const top = Math.max(0, Math.min(...ys) - padding);
    return [left, top, Math.min(width, Math.max(...xs) + padding) - left, Math.min(height, Math.max(...ys) + padding) - top];
  };
  // ARTIFICIAL: allow context around each feature and cap image size.
  const wanted = [
    ...Object.entries(crops).map(([part, indices]) => [part, indices, 0.14]),
  ].filter(([, indices]) => usable(indices));
  const around = ([indices, wide, aspect, shift]) => {
    const [x, y, w, h] = bounds(indices, 0);
    const cropWidth = Math.min(w * wide, width);
    const cropHeight = Math.min(cropWidth / aspect, height);
    const left = Math.min(Math.max(0, x + w / 2 - cropWidth / 2), width - cropWidth);
    const top = Math.min(Math.max(0, y + h / 2 - cropHeight / 2 + shift * cropHeight), height - cropHeight);
    return [left, top, cropWidth, cropHeight];
  };

  // 그리기(draw)는 여기서 바로 일어나므로 모든 사진과 점이 같은 장면에서 나온다.
  const jobs = wanted.map(([part, indices, pad]) => [part, draw(video, ...bounds(indices, pad), 720)]);
  for (const [part, crop] of Object.entries(studyCrops)) if (usable(crop[0])) jobs.push([part, draw(video, ...around(crop), 720)]);
  let layout = null;
  if (usable([...Object.values(guide), ...oval])) {
    const [faceLeft, faceTop, faceWidth, faceHeight] = bounds(oval, 0);
    // ARTIFICIAL: 얼굴 둘레로 머리와 어깨가 보일 만큼 넓게
    const left = Math.max(0, faceLeft - faceWidth * 0.8);
    const top = Math.max(0, faceTop - faceHeight * 0.45);
    const w = Math.min(width, faceLeft + faceWidth * 1.8) - left;
    const h = Math.min(height, faceTop + faceHeight * 1.5) - top;
    jobs.push(["portrait", draw(video, left, top, w, h, 1200)]);
    const place = (index) => [(at(index).x * width - left) / w, (at(index).y * height - top) / h];
    const light = brightness(video, faceLeft + faceWidth * 0.2, faceTop + faceHeight * 0.25, faceWidth * 0.6, faceHeight * 0.55);
    // 얼굴 위에 찍을 점 전체(화면 표시용). 사진과 함께 화면 사이로만 오간다.
    const mesh = landmarks.slice(0, 468).filter((p) => Number.isFinite(p?.x) && Number.isFinite(p?.y)).map((p) => [(p.x * width - left) / w, (p.y * height - top) / h]);
    layout = { light, mesh, aspect: w / h, oval: oval.map(place), points: Object.fromEntries(Object.entries(guide).map(([name, index]) => [name, place(index)])) };
  }
  const images = await Promise.all(jobs.map(async ([part, image]) => [part, await image]));
  return { ...Object.fromEntries(images.filter(([, image]) => image)), ...(layout ? { layout } : {}) };
}
