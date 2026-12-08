// The first sentence about a face ("X와 Y가 돋보이는") and the card's headline (2026-11-29).
// They are made straight from the two parts that stand out most, not from the four kinds of person
// (story.js): the sum behind the kinds sits close to its limit for many faces, so one person got a
// different sentence on every capture (five captures in a row: four sentences; this way: one).
import { GROUPS, FACE_GROUP, josa } from "../parts.js";
import { facetsOf, opposed } from "../facets.js";

// ARTIFICIAL. How much of a value's difference between people survives a second capture of the same
// person (0..1), estimated from the 61 records of 2026-11-29 grouped by likeness (an estimate: the
// records carry no identity). Recompute when exhibition visitors are in. Missing keys count as 0.8.
// eyeTilt 0.25 -> 0.85 (2026-12-06): the 140 mid-exhibition records (back-to-back captures of one person
// 0.89, records grouped by likeness 0.92, all back-to-back pairs 0.71) and the one teammate whose eye
// tilt the repeat test recorded (five captures, z -1.1..-1.9) all kept it steady. Why the 61 records
// gave 0.25 is not known (they were already head-angle corrected). Only this key was changed: the other
// keys moved 0.3..0.95 depending on how the records were paired, too unsure to use (KNOWN_ISSUES 1).
export const REPEAT = {
  faceRatio: 0.95, fwhr: 0.96, mouthLift: 0.92, chinWidth: 0.9, philtrumLower: 0.89, symmetry: 0.89, eyeSize: 0.88, mouthFace: 0.87,
  eyeGap: 0.87, upperThird: 0.87, eyeOpen: 0.84, lowerThird: 0.83, middleThird: 0.82, lipRatio: 0.82, jawCheek: 0.77,
  noseWidth: 0.76, foreheadFace: 0.75, lipFull: 0.75, eyeAsym: 0.69, eyeTilt: 0.85,
};
// ARTIFICIAL: how strongly an unsteady value is pushed back, and how many parts the sentence names.
export const REPEAT_POWER = 3;
const PARTS = 2;

/** How much a part card stands out, an unsteady value pushed back. */
export const weightOf = (c) => c.score * (REPEAT[c.key] ?? 0.8) ** REPEAT_POWER;

// ARTIFICIAL. How much each part usually stands out among visitors: the mean weightOf of the card when
// it leans one way, over the 140 mid-exhibition records (2026-12-08, KNOWN_ISSUES 2). Eye size and
// cheekbones stand out in most faces (their values are steady, so their scale is small): big and small
// eyes, narrow and wide cheekbones were 42% of the names in the first sentences. A part that usually
// stands out more than TYPICAL_CAP is pushed back by that much: it has to stand out more than it does in
// most faces to be named first. The others keep their order. Recompute with exhibition visitors,
// together with REPEAT. Missing ids are not pushed back.
export const TYPICAL = {
  eyeSize: 0.72, faceShape: 0.68, cheek: 0.68, chin: 0.54, mouthFace: 0.49, noseWidth: 0.48, mouthLift: 0.47,
  eyeGap: 0.37, noseLength: 0.35, jaw: 0.33, eyeTilt: 0.32, philtrum: 0.31, lipRatio: 0.29, eyeOpen: 0.28,
  symmetry: 0.24, lipFull: 0.22, thirds: 0.21, forehead: 0.18, eyeAsym: 0.15,
};
// ARTIFICIAL. Tried on the records (those four names among the names said / two visitors sharing a
// named part / same first sentence on back-to-back captures A, records grouped by likeness B):
// none 42/30/46/36%, this 20/25/46/35%; a cap of 0.4 was about the same. Pushing every part back by its
// own TYPICAL (power 0.75) shared fewer parts between visitors (19%) but B fell to 19%. Counting each
// person (the likeness groups) once instead of each record: the four names 44 -> 19%, no single name
// (one direction, e.g. narrow cheekbones) at 7% or more. Per record the
// drooping mouth corner then leads most often (18%), but only because one group of 20 records (a teammate
// testing again and again, mouth corners down every time) weighs 20 times; the mouthLift centre is the
// middle of the people, not off.
export const TYPICAL_CAP = 0.45;

/** How strongly a part is put forward for the first sentence. */
export const leadWeightOf = (c) => weightOf(c) / Math.max(1, (TYPICAL[c.id] ?? 0) / TYPICAL_CAP);

const groupOf = (id) => [FACE_GROUP, ...GROUPS].find((g) => g.ids.includes(id))?.id ?? id;

/**
 * @param cards   every part card of the face (readParts(...).all)
 * @param order   card ids in their fixed order (parts.json), so that the two words never swap places
 * @returns       { phrase, parts: [card], said: [{ name, word }] } or null when no part leans clearly enough to be named
 */
export function leadOf(cards, order) {
  const seen = new Set();
  const parts = cards
    .filter((c) => c.dir !== "middle" && c.id !== "faceShape" && facetsOf(c)?.traits?.length)
    .sort((a, b) => leadWeightOf(b) - leadWeightOf(a))
    .filter((c) => !seen.has(groupOf(c.id)) && seen.add(groupOf(c.id))) // one per region of the face
    .slice(0, PARTS)
    .sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  const words = [];
  const said = []; // which part each word of the sentence came from, in the order of the sentence
  for (const c of parts) {
    // a wording that is itself "A과 B" would read badly next to "과"
    const word = facetsOf(c).traits.find((t) => !words.includes(t) && !/[과와] /.test(t) && !opposed(t, words));
    if (word) { words.push(word); said.push({ name: c.name, word }); }
  }
  if (!words.length) return null;
  const named = words.length > 1 ? `${josa(words[0], "과", "와")} ${words[1]}` : words[0];
  return { phrase: `${josa(named, "이", "가")} 돋보이는`, parts, said };
}
