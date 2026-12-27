# Loading footage

The opening plate uses original gameplay captured from STRGL's own live Watch
simulation and renderer. Grok Build's source-only design calls for a real,
silent six-second clip on a restrained ink gradient: no staged actors, fake
loading progress, generated art, or extra game instance during startup.

The checked-in recording was captured from game commit
`6883ed1e5329fff2a8a4b05460cb2ae6747aee42` at seed 7. The first shot shows
the developed town at about 690 simulation seconds; the second cuts to the
naturally reached hero duel (about 752 simulation seconds). No simulated state
except normal ticks was changed. Capture excludes the game HUD, music, and
audio. The logo is the existing favicon.

To refresh the clip on a development machine with Playwright and FFmpeg,
from the repository:

```sh
STRGL_SHOTS=/tmp/strgl-loading-footage-frames node tools/capture-loading-footage.mjs
ffmpeg -framerate 12 -i /tmp/strgl-loading-footage-frames/frame-%03d.png \
  -an -t 6 -c:v libvpx -b:v 250k -maxrate 300k -bufsize 300k \
  -deadline good -cpu-used 2 -auto-alt-ref 0 -lag-in-frames 0 \
  -pix_fmt yuv420p media/load-watch.webm
ffmpeg -framerate 12 -i /tmp/strgl-loading-footage-frames/frame-%03d.png \
  -an -t 6 -c:v libx264 -profile:v baseline -level 3.1 -pix_fmt yuv420p \
  -movflags +faststart -b:v 280k -maxrate 320k -bufsize 320k media/load-watch.mp4
ffmpeg -i /tmp/strgl-loading-footage-frames/frame-006.png -frames:v 1 \
  -vf scale=640:360:flags=neighbor -q:v 12 media/load-watch-poster.jpg
```

Inspect the decoded first and second shots, and use `ffprobe` to confirm each
video is 6 seconds, 960×540, 12 fps, and has no audio stream. Keep WebM below
350 KB, MP4 below 400 KB, and the poster below 40 KB. The browser chooses only
one compatible video format; reduced-motion and data-saving users see the
poster instead. The video is optional, never awaited by the game.

Release 0.2.26 adds exactly the three reviewed media files to its runtime
manifest. Older release manifests remain unchanged.
