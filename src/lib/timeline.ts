import {createRemap, type Beat} from './timeRemap';
import {DURATION} from './frames';
import {clamp, easeOutCubic, range} from './math';

/**
 * The whole page is one camera move through one film: wide shot → profile
 * and earring (card) → the haram (card) → the ring (card) → the bangle (card) →
 * the waist belt (card) → the film's own pull-back to the wide shot for the last line.
 * `u` is scroll progress through the pinned stage.
 */

const END = DURATION;

/**
 * Found by analysing Temple_Film_4K.mp4 (15 s, 24 fps). Each piece is the
 * moment the camera has settled on a jewel; `t0 → t1` is the slice of film
 * that plays, slowly, while that piece's card is open.
 *
 *   0.0–1.5 s  wide shot, push in          → hero
 *   2.3–2.6 s  profile, jhumka + jasmine    → piece 01 (card left)
 *   4.3–4.6 s  tilt down to the haram       → piece 02 (card right)
 *   6.4–6.7 s  hand with the ring           → piece 03 (card left)
 *   8.2–8.5 s  the bangle, centre frame      → piece 04 (card right)
 *   10.1–10.4 s waist belt                  → piece 05 (card left)
 *   11–15 s    pull back to the wide shot   → outro line
 *
 * `focal` is where the jewel sits in the 16:9 frame; `hold` is the scroll
 * window (0–1) the card owns.
 */
export const PIECES: {t0: number; t1: number; focal: [number, number]; hold: [number, number]; side: 'left' | 'right'}[] = [
  {t0: 2.3, t1: 2.6, focal: [0.48, 0.5], hold: [0.12, 0.21], side: 'left'},
  {t0: 4.3, t1: 4.6, focal: [0.5, 0.5], hold: [0.28, 0.37], side: 'right'},
  {t0: 6.4, t1: 6.7, focal: [0.44, 0.53], hold: [0.44, 0.53], side: 'left'},
  {t0: 8.2, t1: 8.5, focal: [0.5, 0.56], hold: [0.6, 0.69], side: 'right'},
  {t0: 10.1, t1: 10.4, focal: [0.5, 0.54], hold: [0.77, 0.86], side: 'left'},
];

export const PIECE_HOLDS = PIECES.map(({hold: [start, end]}) => (start + end) / 2);

/** Film-second ranges that also get 2560 px frames (the sharp swap-in around each card). Keep in step with scripts/make-hires.sh. */
export const HI_RANGES: [number, number][] = PIECES.map((p) => [p.t0 - 0.12, p.t1 + 0.12]);

/** Where the wide shot is reached again, and the scroll that holds it for the outro. */
const WIDE_AT = 0.93;

export const BEATS: Beat[] = [
  [0, 0],
  [0.04, 0], // hero holds while its type blurs away
  ...PIECES.flatMap((p): Beat[] => [
    [p.hold[0], p.t0],
    [p.hold[1], p.t1],
  ]),
  [WIDE_AT, END], // pull back to the wide shot (the film's own ending)
  [1, END],
];

/** Film seconds worth decoding first, so every landing is sharp before the rest streams in. */
export const HOLD_TIMES = [0, ...PIECES.map((p) => (p.t0 + p.t1) / 2), END];

export const REMAP = createRemap(BEATS, DURATION);

export type CardWindow = {inA: number; inB: number; outA: number; outB: number; side: 'left' | 'right'};

export const CARDS: CardWindow[] = PIECES.map((p) => ({
  inA: p.hold[0] + 0.012,
  inB: p.hold[0] + 0.046,
  outA: p.hold[1] - 0.028,
  outB: p.hold[1] - 0.002,
  side: p.side,
}));

/** 0 → 1 as the card slides in (eased out), 1 → 0 as it leaves (eased in). */
export function cardAmount(u: number, w: CardWindow): number {
  if (u <= w.inA || u >= w.outB) return 0;
  if (u < w.inB) return easeOutCubic(range(u, w.inA, w.inB));
  if (u <= w.outA) return 1;
  const t = range(u, w.outA, w.outB);
  return 1 - t * t * t;
}

/** How far through a card's hold we are (for the slow drift-in while it's open). */
export const holdAmount = (u: number, w: CardWindow) => clamp((u - w.inA) / (w.outB - w.inA));

/** Hero copy out, outro copy in. */
export const HERO_OUT: [number, number] = [0.006, 0.07];
export const OUTRO_IN: [number, number] = [0.93, 0.975];

/** Chapter rail: which piece we are on (−1 outside the film's middle), and how far down the rail the line fills. */
export const RAIL: [number, number] = [0.08, 0.9];
export function chapterAt(u: number): number {
  if (u < RAIL[0] || u > RAIL[1]) return -1;
  let c = 0;
  PIECES.forEach((p, i) => {
    if (u >= p.hold[1] && i < PIECES.length - 1) c = i + 1;
  });
  return c;
}

/**
 * Where the jewel sits in the 16:9 frame (0–1) at each film second. Used to
 * keep the piece in view when a card narrows the film, and to steer the crop
 * on portrait phones.
 */
export const FOCAL: [t: number, x: number, y: number][] = [
  [0, 0.5, 0.5],
  ...PIECES.map((p): [number, number, number] => [(p.t0 + p.t1) / 2, p.focal[0], p.focal[1]]),
  [END, 0.5, 0.5],
];

export function focalAt(t: number): [number, number] {
  let i = 0;
  while (i < FOCAL.length - 2 && t > FOCAL[i + 1][0]) i++;
  const [t0, x0, y0] = FOCAL[i];
  const [t1, x1, y1] = FOCAL[i + 1];
  const k = clamp((t - t0) / (t1 - t0));
  return [x0 + (x1 - x0) * k, y0 + (y1 - y0) * k];
}
