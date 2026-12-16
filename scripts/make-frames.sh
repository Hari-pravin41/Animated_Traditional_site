#!/usr/bin/env bash
# Turns one 16:9 video into the three frame sets the page uses.
#   npm run frames -- path/to/video.mp4            # everything
#   STEP=d npm run frames -- video.mp4              # only one set (d, m or x)
# Needs ffmpeg with minterpolate and ffprobe. Output: public/frames/{d,m,x}, src/film.ts, public/og.jpg
#
#   d  1920 px landscape, every interpolated frame                  (desktop)
#   m  810x1440 portrait crops that follow the jewel's x position   (phones)
#   x  2560 px landscape, source-rate frames around each card       (desktop, swapped in when scrolling stops)
#
# FOCAL_X and HI_RANGES mirror PIECES in src/lib/timeline.ts. If you change the
# shot times there, change them here too and re-run.
set -euo pipefail

VIDEO="${1:-}"
if [ -z "$VIDEO" ] || [ ! -f "$VIDEO" ]; then
  echo "Usage: npm run frames -- path/to/video.mp4" >&2
  exit 1
fi
FFMPEG="${FFMPEG:-ffmpeg}"
FFPROBE="${FFPROBE:-ffprobe}"
OUT_ROOT="${OUT_ROOT:-public/frames}"
FILM_META="${FILM_META:-src/film.ts}"
command -v "$FFMPEG" >/dev/null || { echo "ffmpeg is not installed" >&2; exit 1; }

SOURCE_FPS="${SOURCE_FPS:-24}"
FPS="${FPS:-48}"
HI_FPS="${HI_FPS:-$SOURCE_FPS}"
STEP="${STEP:-all}"
TAIL_PAD=$(awk -v source="$SOURCE_FPS" -v output="$FPS" 'BEGIN { printf "%.9f", 1/source+1/output }')
# Motion interpolation needs look-ahead; clone the final frame to preserve the film's end time.
FLOW="minterpolate=fps=$FPS:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:search_param=16:vsbmc=0,tpad=stop_mode=clone:stop_duration=$TAIL_PAD"
# film-second : jewel x (0-1). Same numbers as FOCAL in timeline.ts.
FOCAL_X="0:0.5 2.45:0.48 4.45:0.5 6.55:0.44 8.35:0.5 10.25:0.5"
# first-last source-rate frame (0-based) around each card.
HI_RANGES="52-66 100-114 150-164 193-207 239-253"

cd "$(dirname "$0")/.."
LAND="crop='min(iw,ih*16/9)':'min(ih,iw*9/16)'"

# Duration of the film in seconds, for the last focal point.
if [ -n "${DURATION:-}" ]; then
  DUR="$DURATION"
else
  command -v "$FFPROBE" >/dev/null || { echo "ffprobe is not installed" >&2; exit 1; }
  DUR=$("$FFPROBE" -v error -show_entries format=duration -of csv=p=0 "$VIDEO")
fi

if [ "$STEP" = all ] || [ "$STEP" = d ]; then
  rm -rf "$OUT_ROOT/d"; mkdir -p "$OUT_ROOT/d"
  "$FFMPEG" -loglevel error -y -filter_threads 1 -i "$VIDEO" -vf "$LAND,scale=1920:-2:flags=lanczos,$FLOW" -c:v libwebp -quality 72 "$OUT_ROOT/d/c%03d.webp"
fi

if [ "$STEP" = all ] || [ "$STEP" = m ]; then
  rm -rf "$OUT_ROOT/m"; mkdir -p "$OUT_ROOT/m"
  # Piecewise-linear jewel x over time, as an ffmpeg expression.
  pts=($FOCAL_X "$DUR:0.5")
  expr="0.5"
  for ((i=${#pts[@]}-2; i>=0; i--)); do
    IFS=: read -r t0 x0 <<<"${pts[$i]}"; IFS=: read -r t1 x1 <<<"${pts[$((i+1))]}"
    expr="if(lt(t,$t1),$x0+($x1-$x0)*(t-$t0)/($t1-$t0),$expr)"
  done
  "$FFMPEG" -loglevel error -y -filter_threads 1 -i "$VIDEO" \
    -vf "crop=w=ih*9/16:h=ih:x='clip(($expr)*iw-ih*9/32,0,iw-ih*9/16)':y=0,scale=810:1440:flags=lanczos,$FLOW" \
    -c:v libwebp -quality 72 "$OUT_ROOT/m/c%03d.webp"
fi

if [ "$STEP" = all ] || [ "$STEP" = x ]; then
  rm -rf "$OUT_ROOT/x"; mkdir -p "$OUT_ROOT/x"
  for r in $HI_RANGES; do
    a=${r%-*}; b=${r#*-}
    start=$(awk -v frame="$a" -v fps="$HI_FPS" 'BEGIN { printf "%.9f", frame/fps }')
    duration=$(awk -v first="$a" -v last="$b" -v fps="$HI_FPS" 'BEGIN { printf "%.9f", (last-first+1)/fps }')
    "$FFMPEG" -loglevel error -y -filter_threads 1 -ss "$start" -i "$VIDEO" -t "$duration" \
      -vf "fps=$HI_FPS,$LAND,scale=2560:-2:flags=lanczos" \
      -fps_mode vfr -start_number $((a+1)) -c:v libwebp -quality 80 "$OUT_ROOT/x/c%03d.webp"
  done
fi

if [ "$STEP" = all ] || [ "$STEP" = d ]; then
  COUNT=$(ls "$OUT_ROOT/d" | wc -l | tr -d ' ')
  EXPECTED_COUNT=$(awk -v duration="$DUR" -v fps="$FPS" 'BEGIN { printf "%d", duration*fps+0.5 }')
  if [ "$COUNT" -ne "$EXPECTED_COUNT" ]; then
    echo "Expected $EXPECTED_COUNT desktop frames at $FPS fps, found $COUNT." >&2
    exit 1
  fi
  cat > "$FILM_META" <<TS
/**
 * Describes the frame sequence in public/frames. This file is rewritten by
 * \`npm run frames -- your-video.mp4\`, so you never edit it by hand.
 */
export const FRAME_COUNT = $COUNT;
export const FPS = $FPS;
export const SOURCE_FPS = $SOURCE_FPS;
TS
  "$FFMPEG" -loglevel error -y -i "$OUT_ROOT/d/c001.webp" -vf "scale=1200:630:force_original_aspect_ratio=increase,crop=1200:630" -q:v 3 public/og.jpg
  echo "Done: $COUNT frames at $FPS fps."
fi
