# SVARNA — The Gopuram

Scroll-film storefront driven by `Temple_Film_4K.mp4` (15 s, 24 fps source), motion-interpolated to 48 fps for the site.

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
- **Adaptive frame rendering:** adjacent interpolated frames blend while scrolling; when scrolling stops, the nearest frame is shown sharply.
- **Balanced render budget:** the film canvas renders at up to 60 fps, skips work outside the viewport, and shares one display-synced animation loop that pauses in hidden tabs. A hardware-aware backing resolution and avoiding unchanged canvas resets reduce GPU work.
- **Rolling frame cache:** the current playhead (including the opening hero) loads first, then nearby 48 fps frames follow scroll direction. At higher scroll velocity, the same bounded cache shifts toward upcoming frames and the fallback may reach at most eight adjacent frames; when scrolling settles, it returns to two. Constrained devices and Data Saver use smaller windows and fewer concurrent decodes. Obsolete fetches are aborted and frames outside the window are evicted.
- **Motion-interpolated frames:** the 24 fps source is converted to 48 fps offline so scrolling has more unique motion frames to display.
- **Three frame sets:** `d` 1920 px (desktop) and `m` 810×1440 portrait crops (phones) use 48 fps; `x` 2560 px source-rate frames sharpen the active card after scrolling stops, so they do not compete with the film while scrubbing.
- **Reduced-motion mode:** keeps a still frame for each chapter, skips dust and parallax, and loads only the frame currently needed.
- **Mobile controls:** product cards can scroll within the bottom sheet on short screens, respect the device safe area, and keep actions comfortably tappable.
- **Camera feel:** a light sway that follows the mouse, a slow idle breath, floating gold dust and a gentle colour grade.

The bag and viewing forms are prototypes only. Email addresses are not stored or sent, and no payment or order is created.

## Changing the video
`npm run frames -- my-video.mp4` (needs ffmpeg with `minterpolate` and ffprobe) rewrites `public/frames/{d,m,x}`, `src/film.ts` and `public/og.jpg` at 48 fps.
Then update `PIECES` in `src/lib/timeline.ts` **and** `FOCAL_X` / `HI_RANGES` at the top of `scripts/make-frames.sh` for the new shot times, and run it again.

Run: `npm install` then `npm run dev`.
