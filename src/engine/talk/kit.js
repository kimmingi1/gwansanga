// Small DOM helpers that capture-room.js needs: making elements and cropping the face photo.
// Taken from the old repo's dist/talk/kit.js (the rest of that file, the sample face drawing and the
// photo card of the old screen, is not carried over: docs/MIGRATION.md).
import { LANDMARK } from "../features.js";

export function h(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children.filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

export function cropFace(canvas, { found, values }) {
  const w = canvas.width; const ht = canvas.height;
  const xs = found.map((m) => m.x * w); const ys = found.map((m) => m.y * ht);
  const fh = Math.max(...ys) - Math.min(...ys); const fw = Math.max(...xs) - Math.min(...xs);
  const ch = Math.min(ht, Math.max(fh * 1.55, (fw * 1.45) / 0.8)); const cw = Math.min(w, ch * 0.8);
  const cx = Math.max(0, Math.min(w - cw, (Math.max(...xs) + Math.min(...xs)) / 2 - cw / 2));
  const cy = Math.max(0, Math.min(ht - ch, (Math.max(...ys) + Math.min(...ys)) / 2 - fh * 0.05 - ch / 2));
  const out = document.createElement("canvas");
  out.width = 800; out.height = 1000;
  const g = out.getContext("2d");
  g.translate(800, 0); g.scale(-1, 1); // a mirror, as the visitor saw it
  g.drawImage(canvas, cx, cy, cw, ch, 0, 0, 800, 1000);
  const at = (m) => ({ x: 100 - ((m.x * w - cx) / cw) * 100, y: ((m.y * ht - cy) / ch) * 100 });
  return { src: out.toDataURL("image/jpeg", 0.9), points: Object.fromEntries(Object.entries(LANDMARK).map(([k, i]) => [k, at(found[i])])), dots: found.map(at), values };
}
