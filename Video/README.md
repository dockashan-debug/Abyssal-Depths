# Abyssal Depths • The Last Door

[**Download the full gameplay showcase**](final/Abyssal-Depths-Gameplay-Showcase.mp4) · [Quality report](final/abyssal-depths-final.qc.json) · [Scene previews](final/abyssal-depths-final.jpg)

[![Abyssal Depths gameplay showcase](final/Abyssal-Depths-cover.jpg)](final/Abyssal-Depths-Gameplay-Showcase.mp4)

[Watch the 19-second sample](review/abyssal-depths-sample.mp4) · [Contact sheet](review/abyssal-depths-sample.jpg) · [Quality checks](review/abyssal-depths-sample.qc.json) · [Publishing copy](publishing.md)

The recordings show game revision `8639b8a`. The 32-shot edit runs for 2 minutes 45.1 seconds. The final MP4 was rendered from the five recordings in `sources/` after approval of the 19-second sample. It includes 4,953 frames at 1920 × 1080 and 30 fps, with stereo AAC audio. No script publishes or uploads media.

## Review workflow

1. Watch `review/abyssal-depths-sample.mp4`. Its JPEG is a contact sheet. The QC JSON contains the sample digest, frame count, runtimes, audio levels and game digest.
2. Keep the approved sample and captured takes together. Run `python3 render.py final --check-only` to verify the cut list and raw streams without creating a movie.
3. After explicit approval in chat, the operator runs `python3 render.py final --approved-sample-sha256 APPROVED_DIGEST` from this directory using the reviewed file’s SHA-256. This checks file identity. Permission comes from the user.
4. The operator reviews the resulting QC log, contact sheet and any flagged static intervals. The scripts keep all exports local. Publishing drafts are in publishing.md.

## Capture

Run commands from `Video/`. The repository includes compact 1080p H.264 copies of the five recordings with lossless FLAC audio and original timing markers in `sources/`. The renderer prefers local recordings and their matching JSON in `takes/` when available. The review MP4 is the original export. Re-encoding from compact copies may yield small visual differences. To capture fresh performances, start in a new directory with the same checkout and tools. Use `bash record.sh vanguard arcanist rogue merchant ranger`. Existing recording names are protected. Procedural layout is seeded. Combat timing, loot and survival can vary between takes. Missing markers or short clips require another take or revised cuts.

- Tested on Debian 13 x86-64, Chromium 156 at /usr/bin/chromium, Node 24, Playwright 1.62.1 available to Node, Python 3.11+, FFmpeg and FFprobe 7.1 with X11, PulseAudio, libass, libx264 and AAC. Fonts are C059 from fonts-urw-base35 and DejaVu Sans.
- Capture also uses Bash, xvfb, xauth, x11-utils, x11-xkb-utils, openssl, pulseaudio and pulseaudio-utils. On this Debian worker `bash packages.sh` downloads the missing Xvfb and PulseAudio packages into /tmp/av using the signed package index and extracts them locally. System packages can also be used.
- Use a private disposable Linux worker with the trusted local game. A private display, null sink and temporary browser profile isolate recordings. Screen geometry is specific to the Chromium build. Verify the capture rectangle and border pixels after any browser update.
- capture.cjs serves the unchanged HTML on loopback. A read-only DevTools inspection of the input listener closure supplies coordinates, collision tiles, objective locations and combat state, including information outside visible fog. All gameplay actions are normal inputs. The controller never edits state, grants items, spawns actors or injects saves.

## Composition

`python3 render.py sample` writes a new export under `takes/`. It takes precedence over the checked-in review copy for the approval check. Each JSON shot specifies a take, event marker, offset, duration, optional crop, caption and fade. The compositor builds FFmpeg filters and ASS typography. Title and closing imagery are cropped from the game's title screen. The output is Full HD with the game's original internal rendering resolution.

The mix combines synchronized PulseAudio monitor captures with the game's embedded boss and title themes. The score crossfades to the title theme from 1:37 to 1:41 and gives way to the captured boss music during the fight. The mix uses high-pass filtering, limiting and music ducking. Menu audio is muted where gameplay has paused or the title music would overlap. Attribution matches the game. Confirm public credit preferences and music rights before posting.

The validator decodes both streams, checks frame count, stream durations, sample rate, codec, black frames, silence and peak level and reports freezes and integrated loudness. Static interface shots may generate freeze notices. Inspect those in context.
