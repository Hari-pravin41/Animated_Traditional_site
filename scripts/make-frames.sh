#!/usr/bin/env bash
# Turns one 16:9 video into the three frame sets the page uses.
#   npm run frames -- path/to/video.mp4            # everything
#   STEP=d npm run frames -- video.mp4              # only one set (d, m or x)
# Needs ffmpeg. Output: public/frames/{d,m,x}, src/film.ts, public/og.jpg
#
#   d  1920 px landscape, every frame        (desktop)
#   m  810x1440 portrait crops that follow the jewel's x position   (phones)
#   x  2560 px landscape, only the frames around each card          (desktop, swapped in when a card lands)
#
# FOCAL_X and HI_RANGES mirror PIECES in src/lib/timeline.ts. If you change the
# shot times there, change them here too and re-run.
set -euo pipefail

VIDEO="${1:-}"
if [ -z "$VIDEO" ] || [ ! -f "$VIDEO" ]; then
  echo "Usage: npm run frames -- path/to/video.mp4" >&2
  exit 1
fi
command -v ffmpeg >/dev/null || { echo "ffmpeg is not installed" >&2; exit 1; }

FPS="${FPS:-24}"
STEP="${STEP:-all}"
# film-second : jewel x (0-1). Same numbers as FOCAL in timeline.ts.
FOCAL_X="0:0.5 2.45:0.48 4.45:0.5 6.55:0.44 8.35:0.5 10.25:0.5"
# first-last frame (0-based) around each card: (t0-0.12)..(t1+0.12) at 24 fps
HI_RANGES="52-66 100-114 150-164 193-207 245-259"

cd "$(dirname "$0")/.."
LAND="crop='min(iw,ih*16/9)':'min(ih,iw*9/16)'"

# Duration of the film in seconds, for the last focal point.
DUR=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$VIDEO")

if [ "$STEP" = all ] || [ "$STEP" = d ]; then
  rm -rf public/frames/d; mkdir -p public/frames/d
  ffmpeg -loglevel error -y -i "$VIDEO" -vf "fps=$FPS,$LAND,scale=1920:-2:flags=lanczos" -c:v libwebp -quality 72 public/frames/d/c%03d.webp
fi

if [ "$STEP" = all ] || [ "$STEP" = m ]; then
  rm -rf public/frames/m; mkdir -p public/frames/m
  # Piecewise-linear jewel x over time, as an ffmpeg expression.
  pts=($FOCAL_X "$DUR:0.5")
  expr="0.5"
  for ((i=${#pts[@]}-2; i>=0; i--)); do
    IFS=: read -r t0 x0 <<<"${pts[$i]}"; IFS=: read -r t1 x1 <<<"${pts[$((i+1))]}"
    expr="if(lt(t,$t1),$x0+($x1-$x0)*(t-$t0)/($t1-$t0),$expr)"
  done
  ffmpeg -loglevel error -y -i "$VIDEO" \
    -vf "fps=$FPS,crop=w=ih*9/16:h=ih:x='clip(($expr)*iw-ih*9/32,0,iw-ih*9/16)':y=0,scale=810:1440:flags=lanczos" \
    -c:v libwebp -quality 72 public/frames/m/c%03d.webp
fi

if [ "$STEP" = all ] || [ "$STEP" = x ]; then
  rm -rf public/frames/x; mkdir -p public/frames/x
  for r in $HI_RANGES; do
    a=${r%-*}; b=${r#*-}
    ffmpeg -loglevel error -y -i "$VIDEO" -vf "fps=$FPS,select='between(n,$a,$b)',$LAND,scale=2560:-2:flags=lanczos" \
      -fps_mode vfr -start_number $((a+1)) -c:v libwebp -quality 80 public/frames/x/c%03d.webp
  done
fi

if [ "$STEP" = all ] || [ "$STEP" = d ]; then
  COUNT=$(ls public/frames/d | wc -l | tr -d ' ')
  cat > src/film.ts <<TS
/**
 * Describes the frame sequence in public/frames. This file is rewritten by
 * \`npm run frames -- your-video.mp4\`, so you never edit it by hand.
 */
export const FRAME_COUNT = $COUNT;
export const FPS = $FPS;
TS
  ffmpeg -loglevel error -y -i public/frames/d/c001.webp -vf "scale=1200:630:force_original_aspect_ratio=increase,crop=1200:630" -q:v 3 public/og.jpg
  echo "Done: $COUNT frames at $FPS fps."
fi
