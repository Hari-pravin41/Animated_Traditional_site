# SVARNA — The Gopuram

Scroll-film storefront driven by `Temple_Film_4K.mp4` (15 s, 24 fps, 360 frames).

## How the video maps to the scroll
| Film time | Camera | Page |
|---|---|---|
| 0–1.5 s | wide shot, push in | hero |
| 2.3–2.6 s | profile, jhumka | card 01 (left) |
| 4.3–4.6 s | the haram | card 02 (right) |
| 6.4–6.7 s | hand with ring | card 03 (left) |
| 8.2–8.5 s | the bangle | card 04 (right) |
| 10.1–10.4 s | waist belt | card 05 (left) |
| 11–15 s | pull back to wide | closing line |

These times live in `PIECES` in `src/lib/timeline.ts` (film seconds, jewel position and scroll window per piece).
Between holds the film plays faster; inside a hold it plays slowly while the card is open.

## How it stays smooth and sharp
- **Adaptive frame rendering:** loaded frames blend across their actual sample gap while scrolling; when scrolling stops, the nearest original frame is shown sharply.
- **Balanced render budget:** the film canvas renders at up to 60 fps; scroll and UI updates follow the display refresh. A low-latency context and capped backing resolution reduce GPU work.
- **Progressive loading:** product holds load first; travel frames use every second source frame, or every fourth on data-saver connections.
- **Three frame sets:** `d` 1920 px (desktop), `m` 810×1440 portrait crops that follow the jewel (phones), `x` 2560 px frames loaded only for the card currently on screen.
- **Camera feel:** a light sway that follows the mouse, a slow idle breath, floating gold dust and a gentle colour grade.

## Changing the video
`npm run frames -- my-video.mp4` (needs ffmpeg) rewrites `public/frames/{d,m,x}`, `src/film.ts` and `public/og.jpg`.
Then update `PIECES` in `src/lib/timeline.ts` **and** `FOCAL_X` / `HI_RANGES` at the top of `scripts/make-frames.sh` for the new shot times, and run it again.

Run: `npm install` then `npm run dev`.
