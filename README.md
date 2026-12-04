# Honeycomb Music Lens (`honeycomb-music-lens`)

A full-viewport (`100vw × 100vh`) interactive Indian music discovery web application by **Nikhil Raut**, built on a pure `#000000` background with zero scrollbars, zero borders, and 60 FPS canvas rendering.

---

## Project Overview

Honeycomb Music Lens arranges hundreds of deduplicated Indian tracks (Hindi, Marathi, and Punjabi) into an interactive pointy-top hexagonal honeycomb grid:

- **Radial HSL Color-Wheel Spectrum**: Samples each album cover's dominant HSL color on a `16×16` offscreen canvas and arranges tiles in a 360° color-wheel pattern (brighter covers near the center, deeper shades toward the outer edges) with a 4-cell radius uniqueness penalty.
- **Continuous 3D Fisheye Magnification**: Monotonic vertex-level Gaussian rubber-sheet warp with pre-clipped `112×112` offscreen hexagon sprites, strict viewport culling, and zero-allocation 60 FPS rendering.
- **Full-Length Playback & 2.5s DJ Crossfade**: Plays full tracks via the YouTube IFrame API (with automatic 3-candidate fallback to HTML5 `<audio>` previews) and smooth 2.5-second volume crossfades.
- **Web Audio Beat Pulsing & Neighbor Ripple**: Modulates the active hexagon's luminous border glow and ripples the 6 neighboring hexagons in sync with low-frequency bass energy.
- **Live Synced Lyrics Ticker**: Fetches and parses LRC timestamps from LRCLIB (`lrclib.net`) to display the active lyric line in the bottom-left frosted-glass HUD.
- **Hands-Free Auto-DJ & Shift+Click Queue**: Automatically glides to unplayed neighboring hexagons when a track ends, or pops from your custom `Shift + Click` Up-Next queue first.
- **Navigation & Exploration Tools**:
  - Top-left language filter pills (`All`, `Hindi`, `Marathi`, `Punjabi`).
  - Frosted-glass live search autocomplete (`/` shortcut, `ArrowUp`/`ArrowDown`/`Enter`).
  - Click-and-drag panning with inertia, scroll-wheel zoom (`0.75×`–`1.8×`), and a `96×64` constellation mini-map radar.
  - Right-click artist constellation shockwave, interactive 6-edge hexagonal perimeter scrubbing, `L` to like/favorite tracks, and `?song=...` shareable deep-links.

---

## Tech Stack

- **Backend**: Python, FastAPI, Uvicorn, HTTPX
- **Frontend**: HTML5 `<canvas>`, Vanilla JavaScript (ES6+), CSS3
- **Audio & APIs**: Web Audio API, YouTube IFrame Player API, Deezer API, iTunes Search API, LRCLIB API

---

## Local Setup & Run

1. **Install dependencies**:
   ```bash
   pip install -r requirements.txt
   ```

2. **Run the application**:
   ```bash
   python run.py
   ```

3. **Open in your browser**:
   - Web App: [http://127.0.0.1:8000](http://127.0.0.1:8000)
   - Tracks API: [http://127.0.0.1:8000/api/tracks](http://127.0.0.1:8000/api/tracks)
   - API Docs: [http://127.0.0.1:8000/docs](http://127.0.0.1:8000/docs)
