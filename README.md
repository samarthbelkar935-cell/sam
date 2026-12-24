# ✨ sam.animation

Turn any **photo or video** into **living ASCII art**:
- **Photo mode:** a living portrait made of glowing characters that breathes, blinks, follows your cursor with its eyes, and has hair blowing in the wind, strand by strand.
- **Video mode:** real-time frame-by-frame ASCII video with smooth anti-flicker contrast, optional automatic background cutout, playback controls, sound toggle, speed control, and built-in **WebM video export**.

Plain HTML + CSS + JavaScript on a `<canvas>`. No libraries, no build step, no install, no server, and **your photo or video never leaves your computer**.

---

## 1. Try it in 30 seconds

1. Unzip this folder.
2. Double-click **`index.html`** to open it in Chrome, Edge, Firefox, or Safari.
3. Click **Choose a photo or video** (or drop any image or video file anywhere onto the page).
4. **For photos:** press **`C`**, then click **the eye on the left of the screen**, **the eye on the right**, and **the bottom of the chin**. Blinking and eye-tracking switch on.
5. **For videos:** playback starts right away! Use the control bar at the bottom to play/pause, scrub, unmute, loop, adjust speed, switch background mode (**Full** / **Cutout**), or click **● Rec** to export an ASCII `.webm` video.

## 2. Make it permanent (so it opens straight to your photo or short video)

Browsers can't read the pixels of a local file on their own, so a tiny script bakes your photo or video into `my-portrait.js`. It needs [Node.js](https://nodejs.org) (no packages).

1. Copy your photo or short video into this folder, e.g. `my-photo.jpg` or `my-clip.mp4`.
2. In a terminal, in this folder, run:
   ```bash
   node tools/embed-photo.js my-photo.jpg
   # or for a video:
   node tools/embed-photo.js my-clip.mp4
   ```
   This creates **`my-portrait.js`** (your media + settings).
3. For photos (or locked-off talking-head videos), open `index.html`, press **`C`**, and click your eyes and chin. Paste the printed `eyes` / `face` block into `my-portrait.js`.

> 🔒 Note: keep embedded videos small/short, since base64 embedding stores the video inside `my-portrait.js`. For longer videos, just drag & drop or click **Open** in `index.html`.

## 3. Controls

| Do this | What happens |
|---|---|
| Move the mouse | Gentle ripples and a soft spotlight follow the cursor; eyes follow you (photo / calibrated video) |
| Click / tap | A ripple spreads through the ASCII scene |
| Drop a file / **Open** | Load a different photo or video instantly |
| `Space` | Play / pause (video mode) |
| `←` / `→` | Seek backward / forward 5 seconds (video mode) |
| `↑` / `↓` | Turn volume up / down 10% (video mode) |
| `M` | Mute / unmute audio (video mode — audio starts on by default!) |
| `B` | Toggle background mode: **Full** vs **Cutout** (video mode) |
| `E` | Start / stop recording the ASCII video as `sam.animation.webm` (video mode) |
| `K` | Open **Export Code** (`</> Code`) to copy/download ASCII text, colored HTML, or standalone animated HTML code |
| `C` | Set-up: click eyes and chin (photos, or stationary videos) |
| `D` | Show the original photo/video and all settings as green shapes |
| `]` / `[` | Rotate the photo or video **90° clockwise / counter-clockwise** (`0°`, `90°`, `180°`, `270°`, ASCII text stays upright!) |
| `F` | Toggle **Fullscreen** mode |
| `P` | Toggle **Portrait Mode** (`9:16` vertical framing + subject bokeh depth focus + viewfinder brackets; works on photos, videos & exports!) |
| `V` | Cycle **Vibe** colorways: **OG**, **Cyber**, **Matrix**, **Sunset**, **Mono** (works live on photos, videos & exports!) |
| `T` | Switch between dark (colour on black) and paper (colour ink on white) |
| `S` | Save the current frame as `sam.animation.png` |
| `R` | Replay the reveal (and restart video from 0:00) |

### Export Code (`</> Code` or `K`)

Get copyable or downloadable code for your created ASCII image or video:
- **ASCII Text (`.txt`)** — plain monospace characters of the current photo or video frame.
- **Colored HTML (`.html`)** — self-contained colored `<pre>` snippet matching your active dark/paper theme.
- **Live Code (`.html`)** —
  - *Photo mode:* standalone single-file animated HTML `<canvas>` portrait with reveal scramble, breathing, cursor ripples, and click ripples (no external image file required).
  - *Video mode:* click **● Capture clip code** to record up to 12 seconds (10 fps) of pure ASCII frames (color or plain B&W, width `64`/`88`/`112`) into a standalone HTML ASCII video player with play/pause and seek bar (no video file required).

## 4. Video Mode Highlights

- **Smooth real-time processing:** uses a summed-area table (integral image) for fast O(1) local contrast, a 256-bin histogram for tone stretching, and exponential moving average (EMA) smoothing so video brightness doesn't flicker between frames.
- **Smart background detection:** automatically detects plain white or transparent studio backdrops when a video loads and cuts them out; regular videos default to full-frame with softly feathered edges. Press **`B`** anytime to toggle.
- **Built-in WebM export:** click **● Rec** (or press **`E`**) to record the live ASCII canvas directly to a downloadable `sam.animation.webm` file (with audio if supported by your browser and unmuted).
- **Optional portrait rig on videos:** videos play naturally without forced warping by default. If you load a stationary talking-head video and want blinking, eye-tracking, breathing, and wind, press **`C`** to calibrate the eyes and chin.

## 5. Fine-tune (optional)

All settings live at the top of `my-portrait.js` (or `portrait.js`). Positions are fractions of the frame: `x` 0 = left edge → 1 = right edge, `y` 0 = top → 1 = bottom. Press **`D`** to see every setting drawn as green shapes.

In `sam.animation.js` you can also change:

| Constant | Default | Effect |
|---|---|---|
| `CHAR_SIZE` | `9.5` | Character height in px. Lower = more detail, higher = chunkier |
| `VIDEO_MAX_CELLS` | `16500` | Max ASCII character count in video mode (increase for sharper detail on fast PCs, decrease for higher FPS) |
| `RAMP` | `"  .:-~=+*?!7%8@0"` | Characters from lightest to densest |
| `REVEAL_SECONDS` | `3.4` | Length of the opening reveal for photos |
| `VIDEO_REVEAL_SECONDS` | `1.6` | Length of the opening reveal for videos |

## Files

| File | What it is |
|---|---|
| `index.html` | The page + video control bar |
| `style.css` | Layout, welcome screen, video controls (dark & paper themes) |
| `sam.animation.js` | Photo & video → ASCII engine, animation, interaction, WebM recorder |
| `portrait.js` | Default settings, no media |
| `tools/embed-photo.js` | Bakes a photo or short video into `my-portrait.js` |

## License & Credits

[MIT](LICENSE): free to use, change and share.

- Copyright (c) 2026 Samarth Belkar (`sam.animation`)
- Based on the open-source **Animated ASCII Portrait** project (MIT) — copyright notice kept in [LICENSE](LICENSE).
- Save button component by **ilkhoeri** on Uiverse.io (`chilly-sloth-36`, MIT).
