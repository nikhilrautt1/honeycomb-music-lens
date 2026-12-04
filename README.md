# Minimalist Honeycomb Fisheye Music Discovery

A full-viewport (100vw × 100vh) interactive music discovery web application on a pure `#000000` background with zero scrollbars, zero borders, and zero placeholder clutter.

---

## Highlights & Features

- **Radial HSL Color-Wheel Spectrum Pattern**:
  - **Dominant HSL Extraction per Album Cover**:
    - When each cover image loads (`img.crossOrigin = "anonymous"`), draws it onto an offscreen 16×16 `<canvas>` to sample pixel data (`getImageData`).
    - Calculates the album artwork's dominant Hue (0°–360°), Saturation (0–1), and Lightness (0–1), with graceful try/catch fallback to a deterministic hash color if cross-origin pixel readback is blocked.
  - **Polar Angle & Radial Lightness Matching**:
    - **Target Angle (`targetHue`)**: Computes `((Math.atan2(baseY - centerY, baseX - centerX) * 180 / Math.PI) + 360) % 360`, rotating seamlessly across all 360° (top-left orange/yellow/red, right magenta/purple, bottom blue/cyan, left green).
    - **Target Lightness (`targetLightness`)**: Evaluates normalized radius `d = Math.min(1, r / maxScreenRadius)` to map lightness from `0.82` at the center (preferring light/bright album covers) down to `0.24` at the outer perimeter (preferring deep, rich shades).
    - **Minimum Color Distance**: Assigns each hexagon cell the track minimizing `(hueDiff * 1.4 + lightnessDiff * 100)`, with a duplicate penalty on tracks already placed within a 3-cell radius so local neighbor hexagons stay visually distinct while forming a continuous global rainbow wheel.
  - **Live Debounced Pattern Re-Sort**:
    - Re-runs the color matching algorithm as batches of album covers stream in (debounced every 300ms) so the rainbow spectrum snaps into place automatically.
    - Includes a **Color Spectrum** toggle in the Settings modal (enabled by default) so users can seamlessly switch between Color Spectrum and Trending Order anytime.

- **Continuous 3D Vertex-Level Rubber-Sheet Warp (Zero Overlap)**:
  - **Monotonic Radial Displacement (`warpPoint`)**: Transforms the honeycomb grid like an elastic continuous 3D rubber sheet rather than separate overlapping stickers. Monotonic condition $R'(r) \ge 0$ everywhere mathematically guarantees neighboring cells never collide, cross, or invert under any cursor position or speed.
  - **Perspective-Curved Hexagons**: For each cell, its 6 unwarped pointy-top vertices are mapped through the Gaussian lens, causing hexagons on the slopes to curve naturally along the 3D surface.
  - **Uniform Inset Gap Preservation**: Warped vertices are inset toward the cell's warped centroid `(wcx, wcy)` by a uniform factor (`inset = 0.90`), preserving a clean, razor-sharp pure-black gap between every neighboring hexagon even at peak magnification.
  - **Subtle 3D Depth Shading on Curved Side Tiles**: Darkens tiles slightly based on radial slope/compression away from the focal peak (brightness 1.0 at center down to 0.78 on steep curved walls) for rich spatial depth.

- **Hexagonal Perimeter Progress Line**:
  - Replaces faint circular rings with a **bold 6-vertex perimeter progress path** following the exact 6 edges of the active song's hexagon tile.
  - Starts from the top vertex (-90°) and traces clockwise along all 6 sides smoothly at 60fps.
  - **Step A (Dark Backing Track)**: 8px solid `rgba(0, 0, 0, 0.88)` border prevents washout against bright covers.
  - **Step B (Bright Progress Line)**: 4.5px `#FFFFFF` stroke with glowing shadow (`rgba(255, 255, 255, 0.9)`).
  - **Step C (Leading Playhead Dot)**: 5.5px radius `#FFFFFF` dot with 2px `#000000` stroke indicating exact playback position.
  - Keeps only a clean, high-contrast circular play/pause button in the hexagon center.

- **Luminous Hexagonal Border & Outer Aura on Hover**:
  - **Top-Layer Hexagonal Path Redraw**: In the canvas render loop, after drawing all hexagon tiles, redraws the hovered hexagon's 6-vertex path on top (`ctx.save()` / `ctx.restore()`) so its glow is never clipped or overlapped by neighboring cells.
  - **Radiant Halo & Crisp Rim**:
    - `ctx.shadowColor`: `rgba(255, 255, 255, 0.95)` in Dark Mode (`rgba(0, 0, 0, 0.85)` in Bright Mode).
    - `ctx.shadowBlur = 22`.
    - `ctx.strokeStyle`: `#FFFFFF` in Dark Mode (`#000000` in Bright Mode) with `lineWidth = 3` and `lineJoin = "round"`.
    - Double `ctx.stroke()` calls to create both a tight crisp rim and a soft luminous outer halo around all 6 edges.
  - **Subtle Inner Sheen & Seamless Glide**:
    - Delicate inner sheen (`rgba(255, 255, 255, 0.12)` fill overlay clipped inside the hovered hexagon).
    - Time-based glow interpolation (`hoverGlow` ramping 0 to 1 over ~120ms in `requestAnimationFrame`) with smooth crossfading, allowing the glow to glide fluidly from tile to tile as the cursor explores the honeycomb grid.

- **Smooth Search Glide & Decoupled Lens Auto-Focus**:
  - **Decoupled Lens Physics**: Maintains separate coordinates for the physical mouse (`pointerX, pointerY`) and active fisheye focal point (`lensX, lensY`) with a target state (`targetLensX, targetLensY`) and `isAutoFocusing` flag.
  - **Smooth Interpolation (Lerp 0.12)**: When `isAutoFocusing` is active, smoothly glides the lens focal point directly onto the matched hexagon's base center (`tile.baseX, tile.baseY`) at 60fps.
  - **Instant Local Grid Matching**: On Enter or 250ms live input debounce, searches loaded honeycomb cells for case-insensitive matches on song title or artist, prioritizing cells closest to the viewport center so results are immediately visible on screen.
  - **API Search Fallback**: If no cell matches locally, fetches `/api/tracks?q={query}`, places the top matching song at the screen's center hexagon, and glides the lens straight onto it.
  - **Luminous Glow, HUD Sync & Playback**: Instantly illuminates the matched tile with the luminous white aura and inner sheen, synchronizes the bottom-left frosted-glass Song Detail HUD, and triggers audio preview playback.
  - **Hardware Pointer Interrupt**: Moving the mouse (> 4px movement) immediately disengages auto-focus (`isAutoFocusing = false`) and restores natural 1:1 pointer tracking.
  - **Clean Input Dismissal**: Pressing Enter closes and blurs the search input bar so the magnified song hexagon is cleanly showcased on canvas.

- **Native System Mouse Cursor & Direct 1:1 Pointer Tracking**:
  - **Native OS Cursor Visibility**: Unobscured, standard system mouse cursor across the entire app with zero `cursor: none` rules or laggy custom HTML/canvas cursor overlays.
  - **Context-Aware Dynamic Cursor Toggling**:
    - The canvas background defaults to `cursor: default; touch-action: manipulation;`.
    - Dynamically toggles to `cursor: pointer` whenever the pointer hovers over a clickable song hexagon tile, top-right toolbar control button, or modal element.
    - Gracefully reverts to `cursor: default` when moving off tiles or leaving the viewport.
  - **Direct Zero-Lag Tracking**:
    - Eliminates spring-damped delayed interpolation (`SPRING_K`), locking `cursorX = e.clientX` and `cursorY = e.clientY` synchronously on `pointermove` and `mousemove` without pointer lock.
  - **Instant Left-Click / Pointerup Playback**:
    - Single left-click (`pointerup` / `click`) with a clean 150ms debounce instantly triggers play or pause for the targeted song hexagon without double-toggle stuttering.

- **Smaller, Tighter Fisheye Bulge**:
  - Reduced `lensRadius` to **~125px–140px** and lowered peak radial displacement strength to **~1.75**, focusing magnification strictly on the immediate cluster under the cursor while keeping the surrounding honeycomb dense and visible.
  - Reduced center play/pause button to **34px × 34px** (14px play/pause icon) so album covers remain fully visible beneath the focal point.

- **Compact, Semi-Transparent Frosted-Glass Song Detail HUD**:
  - **Compact Footprint**: Positioned at `bottom: 28px; left: 28px; max-width: 380px; padding: 14px 18px; border-radius: 14px;`, occupying ~40% less screen space.
  - **Semi-Transparent Frosted Glass**: `background: rgba(0, 0, 0, 0.48); backdrop-filter: blur(16px); border: 1px solid rgba(255, 255, 255, 0.18); box-shadow: 0 10px 30px rgba(0, 0, 0, 0.65)` letting the honeycomb tiles blur gracefully underneath.
  - **Proportional Typography with Crisp Text Shadows** (`text-shadow: 0 1px 6px rgba(0, 0, 0, 0.9)`):
    - **Line 1 (Album — Artist)**: 12px (`rgba(255, 255, 255, 0.85)`), single-line ellipsis overflow.
    - **Line 2 (Song Title & Year)**: 24px bold `#FFFFFF` inline with `(YYYY)` in 20px (`rgba(255, 255, 255, 0.65)`) on the same line.
    - **Line 3 (Tags & Circular Ring Gauge)**: Compact pill badges (11px, `padding: 3px 10px;`) and a smaller **42px × 42px** circular progress gauge (12px bold white text) aligned neatly with tight 8px–10px spacing.

- **Full-Length Song Playback via YouTube IFrame API**:
  - Clicking any magnified honeycomb hexagon plays the **full-length song** powered by the YouTube IFrame Player API (replacing Deezer's 30-second preview limitations).
  - Fast `/api/youtube?q={title}+{artist}` backend endpoint finds the top matching YouTube `videoId` via concurrent parsing and caches results in-memory for zero-latency repeat playback.
  - Hidden 1px × 1px embedded player container (`opacity: 0; pointer-events: none`).
  - Seamless fallback to 30-second preview if a track has embedding restrictions.
  - Continuous 60fps circular progress ring synchronized in real time with `player.getCurrentTime()` and `player.getDuration()`.
  - Mute/Unmute button in the top-right toolbar and `M` key seamlessly mute/unmute YouTube playback.

- **Progressive Non-Blocking Image Loading**:
  - The honeycomb canvas begins rendering **immediately as soon as the first 50 covers finish loading** (typically < 500ms).
  - Robust **3-second per-image timeout** ensures slow or broken image URLs never stall the preloader.
  - The remaining ~870 album covers continue streaming concurrently in parallel background batches (32 per batch), updating each hexagon tile live on the canvas as its bitmap completes.
  - **High-Contrast Loader Styling**: Centered loader with crisp `#FFFFFF` spinner, bold `#FFFFFF` status text, and a slim 2px progress bar that fades out smoothly (`opacity: 0`) once the grid appears.

- **Onboarding Experience & Settings Modal (Gear Icon)**:
  - **Initial Onboarding Screen**: The settings modal appears automatically on initial page load over the dimmed honeycomb backdrop, allowing users to configure presets, song density, and display toggles before exploring.
  - **Background Preloading**: Album covers stream into offscreen image bitmaps in the background while the user configures settings, ensuring the honeycomb grid is primed the moment they enter.
  - **Prominent Dynamic Action Button**: High-contrast `Continue →` button (`background: #FFFFFF; color: #000000; font-weight: 700; padding: 11px 28px; border-radius: 8px;`, cleanly inverted in Bright Mode) on initial page entry, which dynamically adapts to `Apply & Close` for any subsequent times the user opens Settings from the top-right toolbar.
  - **Audio Unlock & Radial Intro Wave**: Clicking `Continue →` fades the modal (250ms), triggers the radial intro wave across the honeycomb grid, unlocks browser Web Audio/media autoplay state, and activates the center lens over the top Hindi song.
  - **Row 1 — Presets**:
    - **Minimal** (Tall, default active): Flat honeycomb tiles on a pure `#000000` background with standard fisheye magnification.
    - **Depth** (Tall): 3D Z-depth drop shadows, subtle radial elevation scaling, and outer vignette darkening around the fisheye bulge.
    - **Chaos** (Stacked half-card with `WIP` pill): Organic rotational jitter and drifting outside the lens.
    - **Contours** (Stacked half-card with `WIP` pill, dimmed 0.45 opacity): Glowing hexagonal wireframe outlines.
  - **Row 2 — Songs Density Range Slider**:
    - Smooth continuous range slider with accurate alignment (`min="0"`, `max="100000"`, `step="100"`, default `10000`).
    - Dynamic linear gradient fill track synchronized via `(val / 100000) * 100%`, ensuring thumb and track progress align at all values (including 1,000).
    - Draggable thumb (18px circle with crisp border and focus glow).
    - Monospace / tabular numbers live readout pill (`font-variant-numeric: tabular-nums`) preventing layout jitter.
    - **Viewport frustum culling** renders only visible tiles, locking 60fps performance across the entire density range.
  - **Row 3 — Balanced Toggle Switches**:
    - Structured using responsive flexbox (`display: flex; flex-wrap: wrap; gap: 10px;` with `flex: 1 1 calc(33.33% - 10px);`) so the 6 controls fill the modal symmetrically in 2 rows of 3:
    - **Color Spectrum**: Arranges album covers in a 360° radial HSL color-wheel matching a hexagonal spectrum (enabled by default).
    - **Auto-DJ**: Hands-free track progression to neighboring hexagons.
    - **Bright mode**: Switches canvas and modal theme between pure `#000000` and `#f5f5f5`.
    - **Dev tools**: Displays a top-left HUD overlay with live FPS, visible vs. total cells, and pointer coordinates.
    - **Cell seeds**: Overlays seed/index numbers inside unmagnified cells.
    - **Fullscreen**: Native fullscreen toggle.
  - **Bottom Action Bar**:
    - **Close** button.
    - **Replay Intro**: Radial wave swell animation rippling outward from the screen center.

- **Audio-Reactive Honeycomb Beat Pulse & Neighbor Ripple**:
  - **Web Audio API Bass & Beat Analyzer**:
    - Connected lazily on the first user interaction/play click via `AudioContext` and `AnalyserNode` (`fftSize = 128`, `smoothingTimeConstant = 0.82`).
    - Reads low-frequency bass bins (bins 0..6) at 60fps to compute a normalized beat energy `bassLevel` (0.0 to 1.0), with an automatic rhythmic fallback pulse for external YouTube streams.
  - **Dynamic Playing Tile Glow Modulation**:
    - Actively modulates the playing hexagon's luminous outer glow in real time: `shadowBlur` expands dynamically from 16 to 38, while `lineWidth` pulses between 3.5 and 5.5.
  - **6-Neighbor Honeycomb Ripple**:
    - Applies a secondary pulse to the 6 immediate neighboring hexagons surrounding the playing tile:
    - Scale breathe expands dynamically by `1 + 0.03 * bassLevel`.
    - Border highlight stroking `rgba(255, 255, 255, 0.08 * bassLevel)` (cleanly inverted in Bright Mode), causing the pure `#000000` grid to ripple rhythmically with the beat.

- **Hands-Free Auto-DJ Mode**:
  - **Clean UI Controls & HUD Indicator**:
    - Auto-DJ toggle switch inside the Settings modal (defaulting to ON).
    - Status indicator badge (`AUTO-DJ` with glowing `#00ff88` active indicator dot) neatly tucked into the bottom-left frosted-glass Song Detail HUD.
  - **Seamless Proximity-Based Track Progression**:
    - Listens to audio playback completion (`ended` event on HTML5 audio and `YT.PlayerState.ENDED` on the YouTube player).
    - When active, searches unplayed neighboring hexagons within ~2–3 cells (`hexDx * 0.75 <= dist <= hexDx * 3.4`), prioritizing cells closest to the center viewport.
    - Engages the decoupled smooth lens glide (`isAutoFocusing = true`) directly onto the selected neighbor, updates the bottom-left song details HUD, illuminates the tile, and automatically starts playback.

- **High-Contrast UI & Controls**:
  - **Top-Right Toolbar Buttons**: Solid 42px × 42px circular pure-black backdrops (`rgba(0, 0, 0, 0.88)`), 1px solid `rgba(255, 255, 255, 0.28)` borders, outer drop shadows (`0 4px 14px rgba(0, 0, 0, 0.85)`), and crisp `#FFFFFF` icons (1.75px stroke).
  - **Inversion on Hover**: Smoothly inverts to `#FFFFFF` background with `#000000` icon strokes (and inverts cleanly in Bright mode).
  - **Center Play/Pause Button**: Solid `rgba(0, 0, 0, 0.85)` circular background with a crisp `#FFFFFF` play/pause glyph and outer ring.
  - **Circular Progress Ring**: 3px bright `#FFFFFF` progress arc with a dark track ring (`rgba(255, 255, 255, 0.25)`) so progress is visible against any album artwork.
  - **Legible Floating Caption Pill**: Floating beneath the magnified center hexagon inside a high-contrast pill (`rgba(0, 0, 0, 0.9)`, border `1px solid rgba(255, 255, 255, 0.25)`, border-radius `999px`) featuring **#FFFFFF bold text** for the song title and **#B3B3B3** for the artist name.
  - **Hexagon Separation**: Clean **2.5px pure #000000 stroke** around each hexagon tile preventing adjacent colorful album covers from bleeding together.
  - **Author Footer**: Subtle `rgba(0, 0, 0, 0.75)` pill in the bottom-right reading `© Nikhil Raut` with `#D4D4D4` text.

- **Strict Title + Artist Deduplication & 4-Cell Radius Grid Tiling**:
  - **Normalization & Clean Deduplication (`main.py`)**:
    - Normalizes song titles by lowercasing and stripping parenthetical or bracketed suffixes such as `(From "...")`, `[Remix]`, `- Single`, `- EP`, `Original Soundtrack`, and `feat.` / `with` contributor credits.
    - Extracts primary artist name and synthesizes `dedup_key = f"{clean_title}|{primary_artist}"`.
    - Skips any incoming track whose `dedup_key` or `cover_medium` URL already exists in `INDIAN_TRACKS_POOL`, ensuring identical songs and duplicate album covers never appear twice in the catalog.
  - **Zero Duplicate Songs or Covers within 4-Cell Radius (`static/app.js`)**:
    - Uses axial pointy-top hexagonal distance `getHexDistance(c1, r1, c2, r2)`.
    - When generating radial center-outward mappings (`buildRadialTrackMapping()`) and reshuffling the grid (`shuffleGrid()`), computes the forbidden set of tracks and covers assigned to all neighboring hexagons within a 4-cell radius (`dHex <= 4`, covering up to 61 neighbor cells).
    - Checks `track.id`, `track.cover`, `track.cover_medium`, and `track.dedup_key` to guarantee that across large grid densities (1,000 to 100,000 cells), no two neighboring hexagons within a 4-cell radius ever display the same song or identical cover art.

- **Active Center Lens & Song HUD on Startup**:
  - Initializes `lensX` and `lensY` directly at the center of the viewport/canvas (`viewW / 2`, `viewH / 2`).
  - As soon as the user clicks `Continue →` in the onboarding Settings modal (or dismisses it via backdrop click / Escape), `activateCenterLens()` activates the fisheye lens directly over the center hexagon (the #1 trending Hindi hit).
  - Instantly illuminates the center hexagon with the luminous `#FFFFFF` border aura, soft halo, and inner sheen, while presenting full track information (Album — Artist, Title, Release Year, Genre Tags, Circular Gauge) inside the frosted-glass bottom-left Song Detail HUD.

- **Minimal Top-Left Language Filter Pills**:
  - **Compact Frosted-Glass Pill Bar**: Positioned at `top: 24px; left: 28px; z-index: 40;`, featuring four quick-filter buttons: `All`, `Hindi`, `Marathi`, and `Punjabi`.
  - **High-Contrast Design**: Frosted glass background (`background: rgba(0, 0, 0, 0.85); backdrop-filter: blur(16px); border: 1px solid rgba(255, 255, 255, 0.25); border-radius: 999px;`).
  - **Active State**: Solid `#FFFFFF` fill with `#000000` bold text (cleanly inverted in Bright Mode to solid `#000000` with `#FFFFFF` text).
  - **Smooth 60fps Canvas Opacity Crossfade**: Clicking a language pill interpolates per-language opacities at 60fps (`lerp 0.14`), smoothly dimming non-matching hexagons on the canvas to `globalAlpha = 0.18` while keeping matching tracks at full brightness (`1.0`).

- **Language-Tiered Ranking & Hindi-First Grid Placement**:
  - **Hindi-First Search Priority (`HINDI_SEARCH_TERMS`)**:
    - Fetches top Hindi queries in exact priority: `"Top Hindi hits"`, `"Bollywood trending songs"`, `"Hindi viral reels"`, `"Arijit Singh"`, `"Anuv Jain"`, `"Vishal Mishra"`, `"Pritam"`, `"King Hindi"`.
    - Followed by Marathi (`"Marathi trending songs"`, `"Ajay-Atul hits"`, `"Latest Marathi hits"`) and a small cap of Punjabi (`"Trending Punjabi hits"`, `"Diljit Dosanjh"`).
  - **Explicit Language Tagging**: Tags every track cleanly with `"language": "Hindi" | "Marathi" | "Punjabi"` based on its query category.
  - **Strict Language-Tiered Hierarchy**:
    - **Tier 1 (Hindi)**: Appears first at indices `0..K` (sorted by newest release year 2026 -> 2025 -> 2024 and popularity descending). Placing them at index 0 guarantees the honeycomb grid center and inner focal rings are filled with trending Hindi songs on startup.
    - **Tier 2 (Marathi)**: Follows immediately after Hindi tracks, similarly sorted by latest release year and popularity.
    - **Tier 3 (Punjabi)**: Placed on outer concentric rings and strictly capped to ~15% of the total catalog pool.

- **Center-Outward Spiral Honeycomb Layout**:
  - Maps top-sorted tracks (index 0 to 150) outward from the screen center in a radial hexagonal spiral.
  - The #1 newest trending 2026 song sits directly at the center tile under the initial lens, with rings 1–7 unwinding around it.
  - Progressive non-blocking preloader streams the first 50 covers in parallel, loading the center viewport songs first.

---

## Setup & Run Locally

1. **Clone the repository**:
   ```bash
   git clone https://github.com/nikhilrautt1/honeycomb-music-lens.git
   cd honeycomb-music-lens
   ```

2. **Create and activate a virtual environment (optional, recommended)**:
   ```bash
   python -m venv .venv
   # Windows:
   .venv\Scripts\activate
   # macOS / Linux:
   source .venv/bin/activate
   ```

3. **Install dependencies**:
   ```bash
   pip install -r requirements.txt
   ```

4. **Start the application**:
   ```bash
   python run.py
   ```
   This starts the server on `http://127.0.0.1:8000` and opens the web app automatically in your default browser.

---

## Localhost Links
- **Web App**: [http://localhost:8000](http://localhost:8000) (or [http://127.0.0.1:8000](http://127.0.0.1:8000))
- **Tracks API**: [http://localhost:8000/api/tracks](http://localhost:8000/api/tracks)
- **API Docs**: [http://localhost:8000/docs](http://localhost:8000/docs)
