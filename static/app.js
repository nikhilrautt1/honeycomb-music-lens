/**
 * Minimalist Honeycomb Fisheye Music Discovery Web App
 * Interlocking Pointy-Top Honeycomb Grid on Canvas with Pure #000000 background.
 * Settings / Preset Modal:
 * - Row 1: Presets (Minimal, Depth, Chaos, Contours with WIP pills)
 * - Row 2: Songs Density (10,000, 25,000, 50,000, 100,000) with Viewport Frustum Culling
 * - Row 3: Toggles (Bright mode, Dev tools HUD, Cell seeds, Fullscreen)
 * - Footer: Close & Replay Intro (radial wave swell animation)
 * 60fps locked canvas rendering with ImageBitmap preloading of 900+ Indian catalog tracks.
 */

(function () {
  'use strict';

  // --- Constants & Physics Config ---
  const SPRING_K = 0.095;
  const DAMPING = 0.74;
  const CAPTION_FADE_SPEED = 0.16;
  const MAX_SCALE = 3.8;

  // --- DOM Elements ---
  const canvas = document.getElementById('gridCanvas');
  const ctx = canvas.getContext('2d', { alpha: false });
  const miniRadar = document.getElementById('miniRadar');
  const miniRadarCtx = miniRadar ? miniRadar.getContext('2d') : null;
  const preloader = document.getElementById('preloader');
  const preloaderStatus = document.getElementById('preloaderStatus');
  const preloaderBarFill = document.getElementById('preloaderBarFill');
  const toastMsg = document.getElementById('toastMsg');
  const hintText = document.getElementById('hintText');
  const devToolsHud = document.getElementById('devToolsHud');

  // Search & Controls
  const searchContainer = document.getElementById('searchContainer');
  const searchInput = document.getElementById('searchInput');
  const searchAutocomplete = document.getElementById('searchAutocomplete');
  const searchToggleBtn = document.getElementById('searchToggleBtn');
  const searchClearBtn = document.getElementById('searchClearBtn');
  const resetIndianMixBtn = document.getElementById('resetIndianMixBtn');
  const shuffleBtn = document.getElementById('shuffleBtn');
  const settingsBtn = document.getElementById('settingsBtn');
  const muteBtn = document.getElementById('muteBtn');
  const volumeIcon = document.getElementById('volumeIcon');

  // Settings Modal DOM
  const settingsModal = document.getElementById('settingsModal');
  const modalActionBtn = document.getElementById('modalActionBtn') || document.getElementById('modalCloseBtn');
  const modalReplayIntroBtn = document.getElementById('modalReplayIntroBtn');
  const presetCards = document.querySelectorAll('.preset-card');
  const songCountSlider = document.getElementById('songCountSlider');
  const songCountValue = document.getElementById('songCountValue');
  const toggleColorSpectrum = document.getElementById('toggleColorSpectrum');
  const toggleAutoDj = document.getElementById('toggleAutoDj');
  const toggleBrightMode = document.getElementById('toggleBrightMode');
  const toggleDevTools = document.getElementById('toggleDevTools');
  const toggleCellSeeds = document.getElementById('toggleCellSeeds');
  const toggleFullscreen = document.getElementById('toggleFullscreen');

  // Color Spectrum, Auto-DJ & Liked Constellation State
  let isColorSpectrum = true; // Enabled by default: radial HSL color-wheel pattern
  let isAutoDj = true;
  const playedTrackIds = new Set();
  const playQueue = []; // Shift + Click Up-Next Queue for Auto-DJ
  const TRACKS_CACHE_KEY = 'honeycomb_tracks_cache_v1';

  let likedTrackIds = new Set();
  try {
    const savedLikes = JSON.parse(localStorage.getItem('likedTrackIds') || '[]');
    if (Array.isArray(savedLikes)) {
      likedTrackIds = new Set(savedLikes);
    }
  } catch (e) { }

  // Language Filter State
  let activeLanguageFilter = 'all'; // 'all' | 'Hindi' | 'Marathi' | 'Punjabi'
  const langOpacities = {
    hindi: 1.0,
    marathi: 1.0,
    punjabi: 1.0,
    unknown: 1.0
  };

  // Onboarding & Initial Deep-Link State
  const initialDeepLinkSong = new URLSearchParams(window.location.search).get('song');
  let hasAppliedDeepLink = false;
  let isOnboarding = !(initialDeepLinkSong && initialDeepLinkSong.trim());
  if (!isOnboarding && settingsModal) {
    settingsModal.classList.remove('open');
  }
  if (modalActionBtn) {
    if (isOnboarding) {
      modalActionBtn.textContent = 'Continue →';
      modalActionBtn.className = 'modal-continue-btn';
    } else {
      modalActionBtn.textContent = 'Apply & Close';
      modalActionBtn.className = 'modal-apply-btn';
    }
  }

  // Floating Song Detail HUD DOM References
  const songDetailHud = document.getElementById('songDetailHud');
  const hudLyricsTicker = document.getElementById('hudLyricsTicker');
  const hudSubtitle = document.getElementById('hudSubtitle');
  const hudLikedHeart = document.getElementById('hudLikedHeart');
  const hudQueueBadge = document.getElementById('hudQueueBadge');
  const hudAutoDjBadge = document.getElementById('hudAutoDjBadge');
  const hudShareBtn = document.getElementById('hudShareBtn');
  const hudCopiedBadge = document.getElementById('hudCopiedBadge');
  const hudTitle = document.getElementById('hudTitle');
  const hudYear = document.getElementById('hudYear');
  const hudTags = document.getElementById('hudTags');
  const hudRingBar = document.getElementById('hudRingBar');
  const hudRingNum = document.getElementById('hudRingNum');

  let lastHudTrackId = null;
  const RING_CIRCUMFERENCE = 109.96; // 2 * Math.PI * 17.5

  // Live Synced Lyrics State
  let activeSyncedLyrics = [];
  const lyricsCache = new Map();
  let lastLyricText = '';

  // Camera Pan & Zoom State
  let panX = 0;
  let panY = 0;
  let panVelX = 0;
  let panVelY = 0;
  let zoomScale = 1.0;
  let targetZoomScale = 1.0;
  let isPointerDown = false;
  let isDragging = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let lastDragX = 0;
  let lastDragY = 0;
  let suppressNextClick = false;

  // Artist Shockwave Constellation State
  let artistConstellationFilter = null; // { artistKey, album, label }
  let shockwaves = []; // [{ x, y, startTime, maxRadius }]

  // Timers
  let sliderDebounceTimer = null;

  // --- State Variables ---
  let tracks = [];
  let trackIndices = [];
  let gridTrackMap = null;
  let cellBaseX = null;
  let cellBaseY = null;
  const imageCache = new Map();
  const hexSpriteCache = new Map();
  let dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  let viewW = window.innerWidth;
  let viewH = window.innerHeight;

  // Reusable module-level scratch variables (zero per-frame allocations in render loop)
  let _dx = 0;
  let _dy = 0;
  let _dist = 0;
  let _sbx = 0;
  let _sby = 0;

  // Settings & Preset State
  let currentPreset = 'minimal';       // 'minimal' | 'depth' | 'chaos' | 'contours'
  let totalSongsTarget = 2500;        // Default 2500 for <20ms startup layout & color sort
  let hexRadius = 20;
  let hexGap = 3.2;
  let isBrightMode = false;
  let showDevTools = false;
  let showCellSeeds = false;
  let introWaveStartTime = 0;

  // Honeycomb metrics
  let cols = 0;
  let rows = 0;
  let hexDx = 0;
  let hexDy = 0;
  let gridOffsetX = 0;
  let gridOffsetY = 0;
  let fisheyeRadius = 135;

  // FPS & Dev Tools Profiling
  let frameCount = 0;
  let lastFpsCalcTime = performance.now();
  let currentFps = 60;
  let visibleHexCount = 0;

  // Mouse & Decoupled Lens Focus Physics
  let pointerX = viewW / 2;
  let pointerY = viewH / 2;
  let lastPhysicalPointerX = pointerX;
  let lastPhysicalPointerY = pointerY;
  let lensX = canvas.width > 0 ? (canvas.width / 2) : (viewW / 2);
  let lensY = canvas.height > 0 ? (canvas.height / 2) : (viewH / 2);
  let targetLensX = lensX;
  let targetLensY = lensY;
  let isAutoFocusing = true;

  let targetX = viewW / 2;
  let targetY = viewH / 2;
  let cursorX = targetX;
  let cursorY = targetY;
  let velX = 0;
  let velY = 0;
  let isMouseInside = true;
  let activeBulgeFactor = 1.0;
  let sortedCenterCells = [];

  // Magnified & Highlighted Track
  let currentCenterTrack = null;
  let lastCaptionTrack = null;
  let captionOpacity = 0;
  let centerTileInfo = null;
  let currentRenderList = [];

  // Hover Glow & Highlight State
  let hoverGlow = 0;
  let lastHoveredGridIndex = -1;
  let lastHoveredTile = null;
  let prevGlowTile = null;
  let prevHoverGlow = 0;
  let lastGlowFrameTime = performance.now();

  // Audio Engine & Reactive Analyzer State
  let audioCtx = null;
  let gainNode = null;
  let analyserNode = null;
  let audioDataArray = null;
  let bassLevel = 0.0;
  let audioElement = new Audio();
  audioElement.crossOrigin = 'anonymous';
  let isPlaying = false;
  let isMuted = false;
  let currentPlayingTrack = null;
  let currentPlayingBaseX = null;
  let currentPlayingBaseY = null;
  let audioProgress = 0;
  let fadeTimeout = null;

  // YouTube IFrame Player State
  let ytPlayer = null;
  let ytPlayerReady = false;
  let isYtActive = false;
  let ytPendingVideoId = null;
  let ytPendingTrack = null;

  // Timers
  let searchTimer = null;
  let toastTimer = null;

  // --- Canvas Rounded Rectangle Fallback ---
  function drawRoundedRect(context, x, y, width, height, radius) {
    if (context.roundRect) {
      context.beginPath();
      context.roundRect(x, y, width, height, radius);
      return;
    }
    context.beginPath();
    context.moveTo(x + radius, y);
    context.lineTo(x + width - radius, y);
    context.quadraticCurveTo(x + width, y, x + width, y + radius);
    context.lineTo(x + width, y + height - radius);
    context.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
    context.lineTo(x + radius, y + height);
    context.quadraticCurveTo(x, y + height, x, y + height - radius);
    context.lineTo(x, y + radius);
    context.quadraticCurveTo(x, y, x + radius, y);
    context.closePath();
  }

  // --- Continuous Monotonic Vertex-Level Fisheye Mapping (Zero Overlap) ---
  function warpPoint(px, py, curX, curY) {
    const dx = px - curX;
    const dy = py - curY;
    const r = Math.hypot(dx, dy);
    if (r < 0.0001) {
      return { x: px, y: py, r: 0, slope: 0 };
    }
    const sigma = fisheyeRadius;
    // Lowered peak radial displacement strength to 1.75 so only the immediate cluster under
    // the cursor enlarges smoothly while the surrounding honeycomb stays dense and visible.
    const effStrength = 1.75 * activeBulgeFactor;
    const g = Math.exp(-(r * r) / (2 * sigma * sigma));
    const factor = 1 + effStrength * g;

    // Normalized Gaussian slope: u * exp(-u^2 / 2) / 0.60653 (peaks at u = 1.0, value 1.0)
    const u = r / sigma;
    const slope = (u * Math.exp(-0.5 * u * u)) / 0.60653;

    return {
      x: curX + dx * factor,
      y: curY + dy * factor,
      r: r,
      slope: slope
    };
  }

  // --- Pointy-Top Hexagon Path Tracing with Optional Rotation ---
  // Default angles = 30°, 90°, 150°, 210°, 270°, 330°
  function traceHexagonPath(context, cx, cy, r, rotAngle = 0) {
    context.beginPath();
    for (let i = 0; i < 6; i++) {
      const angleRad = (30 + 60 * i) * (Math.PI / 180) + rotAngle;
      const vx = cx + r * Math.cos(angleRad);
      const vy = cy + r * Math.sin(angleRad);
      if (i === 0) {
        context.moveTo(vx, vy);
      } else {
        context.lineTo(vx, vy);
      }
    }
    context.closePath();
  }

  // --- Luminous Hexagonal Border & Outer Aura on Hover & Beat Pulse ---
  function drawHoverGlow(context, tile, glowAlpha, isAudioActive = false) {
    if (!tile || !tile.iv || glowAlpha <= 0.005) return;
    const iv = tile.iv;

    context.save();
    context.globalAlpha = glowAlpha;

    // Subtle Inner Highlight: delicate inner sheen inside the hovered hexagon clip
    context.save();
    context.beginPath();
    context.moveTo(iv[0].x, iv[0].y);
    for (let j = 1; j < 6; j++) {
      context.lineTo(iv[j].x, iv[j].y);
    }
    context.closePath();
    context.clip();

    const baseSheen = isBrightMode ? 0.08 : 0.12;
    const reactiveSheen = isAudioActive ? (baseSheen + 0.08 * bassLevel) : baseSheen;
    context.fillStyle = isBrightMode
      ? `rgba(0, 0, 0, ${reactiveSheen.toFixed(3)})`
      : `rgba(255, 255, 255, ${reactiveSheen.toFixed(3)})`;
    context.fill();
    context.restore();

    // Luminous Hexagonal Border & Outer Aura:
    // Redraw 6-vertex path calling stroke() twice to create both a tight crisp rim and a soft outer halo
    context.beginPath();
    context.moveTo(iv[0].x, iv[0].y);
    for (let j = 1; j < 6; j++) {
      context.lineTo(iv[j].x, iv[j].y);
    }
    context.closePath();

    context.lineJoin = 'round';
    context.strokeStyle = isBrightMode ? '#000000' : '#FFFFFF';

    if (isAudioActive) {
      // Modulate active hexagon's luminous outer glow in real time with bassLevel:
      // shadowBlur scaling dynamically between 16 and 38, plus lineWidth pulsing smoothly between 3.5 and 5.5
      context.lineWidth = 3.5 + 2.0 * bassLevel;
      context.shadowColor = isBrightMode
        ? `rgba(0, 0, 0, ${(0.85 + 0.15 * bassLevel).toFixed(2)})`
        : `rgba(255, 255, 255, ${(0.92 + 0.08 * bassLevel).toFixed(2)})`;
      context.shadowBlur = 16 + 22 * bassLevel;
    } else {
      context.lineWidth = 3;
      context.shadowColor = isBrightMode ? 'rgba(0, 0, 0, 0.85)' : 'rgba(255, 255, 255, 0.95)';
      context.shadowBlur = 22;
    }

    context.stroke();
    context.stroke();

    context.restore();
  }

  // --- 6-Vertex Hexagonal Perimeter Progress Path along the 6 edges of the playing tile ---
  function drawHexagonalPerimeterProgress(context, arg1, arg2, arg3, arg4, arg5) {
    let vertices;
    let progress;
    if (Array.isArray(arg1)) {
      vertices = arg1;
      progress = arg2;
    } else {
      const cx = arg1;
      const cy = arg2;
      const r = arg3;
      const rotAngle = arg4;
      progress = arg5;
      const anglesDeg = [-90, -30, 30, 90, 150, 210];
      vertices = anglesDeg.map((deg) => {
        const rad = (deg * Math.PI) / 180 + (rotAngle || 0);
        return {
          x: cx + r * Math.cos(rad),
          y: cy + r * Math.sin(rad)
        };
      });
    }

    if (!vertices || vertices.length < 6) return;

    const p = Math.min(1.0, Math.max(0.0, progress || 0));

    // Step A (Dark Backing Track): stroke full 6-sided hexagon border in solid rgba(0, 0, 0, 0.88), lineWidth = 8, lineJoin = "round"
    context.save();
    context.beginPath();
    context.moveTo(vertices[0].x, vertices[0].y);
    for (let i = 1; i < 6; i++) {
      context.lineTo(vertices[i].x, vertices[i].y);
    }
    context.closePath();
    context.strokeStyle = isBrightMode ? 'rgba(230, 230, 230, 0.95)' : 'rgba(0, 0, 0, 0.88)';
    context.lineWidth = 8;
    context.lineJoin = 'round';
    context.stroke();
    context.restore();

    // Step B & C (Bright Progress Line & Leading Playhead Dot)
    if (p > 0.001) {
      // Calculate exact perimeter and edge lengths across perspective-curved vertices
      const edgeLengths = [];
      let totalPerimeter = 0;
      for (let i = 0; i < 6; i++) {
        const v1 = vertices[i];
        const v2 = vertices[(i + 1) % 6];
        const d = Math.hypot(v2.x - v1.x, v2.y - v1.y);
        edgeLengths.push(d);
        totalPerimeter += d;
      }

      const targetDist = totalPerimeter * p;
      let accumulated = 0;
      let tipX = vertices[0].x;
      let tipY = vertices[0].y;

      context.save();
      context.beginPath();
      context.moveTo(vertices[0].x, vertices[0].y);

      for (let i = 0; i < 6; i++) {
        const nextAcc = accumulated + edgeLengths[i];
        if (targetDist >= nextAcc && i < 5) {
          context.lineTo(vertices[(i + 1) % 6].x, vertices[(i + 1) % 6].y);
          accumulated = nextAcc;
          tipX = vertices[(i + 1) % 6].x;
          tipY = vertices[(i + 1) % 6].y;
        } else {
          const remaining = targetDist - accumulated;
          const frac = edgeLengths[i] > 0.001 ? Math.min(1.0, Math.max(0.0, remaining / edgeLengths[i])) : 0;
          tipX = vertices[i].x + (vertices[(i + 1) % 6].x - vertices[i].x) * frac;
          tipY = vertices[i].y + (vertices[(i + 1) % 6].y - vertices[i].y) * frac;
          context.lineTo(tipX, tipY);
          break;
        }
      }

      context.strokeStyle = isBrightMode ? '#000000' : '#FFFFFF';
      context.lineWidth = 4.5;
      context.lineCap = 'round';
      context.lineJoin = 'round';
      context.shadowColor = isBrightMode ? 'rgba(0, 0, 0, 0.55)' : 'rgba(255, 255, 255, 0.9)';
      context.shadowBlur = 10;
      context.stroke();
      context.restore();

      // Step C (Leading Playhead Dot)
      context.save();
      context.beginPath();
      context.arc(tipX, tipY, 5.5, 0, Math.PI * 2);
      context.fillStyle = isBrightMode ? '#000000' : '#FFFFFF';
      context.fill();
      context.lineWidth = 2.0;
      context.strokeStyle = isBrightMode ? '#FFFFFF' : '#000000';
      context.stroke();
      context.restore();
    }
  }

  // --- YouTube IFrame API & Audio Engine ---
  let ytCandidateIds = [];
  let ytCandidateIndex = 0;

  window.onYouTubeIframeAPIReady = function () {
    try {
      const containerId = document.getElementById('yt-player') ? 'yt-player' : 'ytPlayer';
      ytPlayer = new YT.Player(containerId, {
        height: '200',
        width: '200',
        playerVars: {
          autoplay: 1,
          controls: 0,
          disablekb: 1,
          fs: 0,
          modestbranding: 1,
          rel: 0,
          playsinline: 1
        },
        events: {
          onReady: () => {
            ytPlayerReady = true;
            if (isMuted && ytPlayer.mute) {
              try { ytPlayer.mute(); } catch (e) { }
            }
            if (ytPendingVideoId) {
              const videoId = ytPendingVideoId;
              const trk = ytPendingTrack || currentPlayingTrack;
              ytPendingVideoId = null;
              ytPendingTrack = null;
              playYouTubeVideo(videoId, trk);
            }
          },
          onStateChange: (event) => {
            // YT.PlayerState: ENDED (0), PLAYING (1), PAUSED (2), BUFFERING (3), CUED (5)
            if (event.data === YT.PlayerState.PLAYING) {
              isPlaying = true;
              isYtActive = true;
              if (audioElement && !audioElement.paused) {
                audioElement.pause();
              }
            } else if (event.data === YT.PlayerState.PAUSED) {
              if (isYtActive) {
                isPlaying = false;
              }
            } else if (event.data === YT.PlayerState.ENDED) {
              handleTrackEnded();
            }
          },
          onError: (err) => {
            console.warn('YouTube Player error code:', err.data);
            if (currentPlayingTrack && ytCandidateIndex + 1 < ytCandidateIds.length) {
              ytCandidateIndex++;
              const nextId = ytCandidateIds[ytCandidateIndex];
              playYouTubeVideo(nextId, currentPlayingTrack);
              return;
            }
            isYtActive = false;
            if (currentPlayingTrack && currentPlayingTrack.preview) {
              if (audioElement && !audioElement.paused) {
                isPlaying = true;
              } else {
                showToast('Playing preview audio...');
                startHtml5Track(currentPlayingTrack);
              }
            } else if (isAutoDj) {
              playNextAutoDjTrack();
            } else {
              stopPlayback(false);
              showToast('Could not play track');
            }
          }
        }
      });
    } catch (e) {
      console.warn('Failed to initialize YouTube Player:', e);
    }
  };

  if (window.YT && window.YT.Player) {
    window.onYouTubeIframeAPIReady();
  }

  function initAudio() {
    if (audioCtx) return;
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      audioCtx = new AudioContextClass();
      if (audioElement && audioElement.crossOrigin === 'anonymous') {
        const source = audioCtx.createMediaElementSource(audioElement);

        analyserNode = audioCtx.createAnalyser();
        analyserNode.fftSize = 128;
        analyserNode.smoothingTimeConstant = 0.82;
        audioDataArray = new Uint8Array(analyserNode.frequencyBinCount);

        gainNode = audioCtx.createGain();
        gainNode.gain.setValueAtTime(isMuted ? 0 : 0.85, audioCtx.currentTime);

        source.connect(analyserNode);
        analyserNode.connect(gainNode);
        gainNode.connect(audioCtx.destination);
      }
    } catch (e) {
      console.warn('Web Audio fallback to standard unrouted <audio>:', e);
      analyserNode = null;
      gainNode = null;
    }
  }

  function unlockAudio() {
    initAudio();
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume();
    }
    try {
      const buffer = audioCtx.createBuffer(1, 1, 22050);
      const source = audioCtx.createBufferSource();
      source.buffer = buffer;
      source.connect(audioCtx.destination);
      source.start(0);
    } catch (e) { }
    try {
      audioElement.play().then(() => {
        audioElement.pause();
        audioElement.currentTime = 0;
      }).catch(() => { });
    } catch (e) { }
  }

  audioElement.addEventListener('timeupdate', () => {
    if (!isYtActive) {
      if (audioElement.duration && audioElement.duration > 0) {
        audioProgress = audioElement.currentTime / audioElement.duration;
      } else {
        audioProgress = 0;
      }
    }
  });

  function handleTrackEnded() {
    if (isAutoDj) {
      playNextAutoDjTrack();
    } else {
      stopPlayback(true);
    }
  }

  function playNextAutoDjTrack() {
    if (!tracks || tracks.length === 0 || !sortedCenterCells || sortedCenterCells.length === 0) {
      stopPlayback(true);
      return;
    }

    // Pop next queued cell from playQueue first if available
    if (playQueue.length > 0) {
      const nextQueued = playQueue.shift();
      if (nextQueued && nextQueued.track && nextQueued.cell) {
        const pos = worldToScreen(nextQueued.cell.baseX, nextQueued.cell.baseY);
        targetLensX = pos.x;
        targetLensY = pos.y;
        isAutoFocusing = true;
        isMouseInside = true;
        lastHoveredGridIndex = nextQueued.cell.gridIndex;
        hoverGlow = 1.0;

        currentCenterTrack = nextQueued.track;
        syncSongDetailHud();
        playTrack(nextQueued.track);
        showToast(`Up Next: ${nextQueued.track.title}`);
        return;
      }
    }

    // Determine current cell reference coordinates
    let curBaseX = currentPlayingBaseX;
    let curBaseY = currentPlayingBaseY;

    if (curBaseX === null || curBaseY === null) {
      if (currentPlayingTrack) {
        for (let i = 0; i < sortedCenterCells.length; i++) {
          const c = sortedCenterCells[i];
          const tIdx = (gridTrackMap && gridTrackMap.length > c.gridIndex)
            ? gridTrackMap[c.gridIndex]
            : (c.gridIndex % tracks.length);
          if (tracks[tIdx] && tracks[tIdx].id === currentPlayingTrack.id) {
            curBaseX = c.baseX;
            curBaseY = c.baseY;
            break;
          }
        }
      }
      if (curBaseX === null || curBaseY === null) {
        curBaseX = sortedCenterCells[0].baseX;
        curBaseY = sortedCenterCells[0].baseY;
      }
    }

    // Pick an unplayed neighboring hexagon within ~2–3 cells of current tile (preferring tracks near center viewport)
    // Distance of 2-3 cells: hexDx * 0.75 <= dist <= hexDx * 3.4
    const minCandidateDist = (hexDx || 40) * 0.75;
    const maxCandidateDist = (hexDx || 40) * 3.4;

    const screenCenterX = viewW / 2;
    const screenCenterY = viewH / 2;

    const candidateNeighbors = [];
    const fallbackNeighbors = [];

    for (let i = 0; i < sortedCenterCells.length; i++) {
      const cell = sortedCenterCells[i];

      // Prefer cells within visible on-screen viewport boundaries
      if (cell.baseX < -hexRadius * 2 || cell.baseX > viewW + hexRadius * 2 ||
          cell.baseY < -hexRadius * 2 || cell.baseY > viewH + hexRadius * 2) {
        continue;
      }

      const distFromCurrent = Math.hypot(cell.baseX - curBaseX, cell.baseY - curBaseY);
      if (distFromCurrent >= minCandidateDist && distFromCurrent <= maxCandidateDist) {
        const trackIdx = (gridTrackMap && gridTrackMap.length > cell.gridIndex)
          ? gridTrackMap[cell.gridIndex]
          : (cell.gridIndex % tracks.length);
        const trk = tracks[trackIdx];
        if (!trk) continue;

        const distToCenter = Math.hypot(cell.baseX - screenCenterX, cell.baseY - screenCenterY);
        const item = { cell, track: trk, distToCenter, distFromCurrent };

        if (!playedTrackIds.has(trk.id)) {
          candidateNeighbors.push(item);
        } else {
          fallbackNeighbors.push(item);
        }
      }
    }

    // If all neighboring candidates have already been played, reset history and use fallbacks
    let chosenList = candidateNeighbors.length > 0 ? candidateNeighbors : fallbackNeighbors;
    if (chosenList.length === 0) {
      playedTrackIds.clear();
      for (let i = 0; i < sortedCenterCells.length; i++) {
        const cell = sortedCenterCells[i];
        if (cell.baseX >= 0 && cell.baseX <= viewW && cell.baseY >= 0 && cell.baseY <= viewH) {
          const trackIdx = (gridTrackMap && gridTrackMap.length > cell.gridIndex)
            ? gridTrackMap[cell.gridIndex]
            : (cell.gridIndex % tracks.length);
          const trk = tracks[trackIdx];
          if (trk && (!currentPlayingTrack || trk.id !== currentPlayingTrack.id)) {
            chosenList.push({
              cell,
              track: trk,
              distToCenter: Math.hypot(cell.baseX - screenCenterX, cell.baseY - screenCenterY),
              distFromCurrent: Math.hypot(cell.baseX - curBaseX, cell.baseY - curBaseY)
            });
          }
        }
      }
    }

    if (chosenList.length === 0) {
      stopPlayback(true);
      return;
    }

    // Sort candidates preferring tracks near center of viewport
    chosenList.sort((a, b) => a.distToCenter - b.distToCenter);
    const pickPoolSize = Math.min(2, chosenList.length);
    const chosen = chosenList[Math.floor(Math.random() * pickPoolSize)];

    // Trigger existing isAutoFocusing smooth lens glide onto that neighbor
    targetLensX = chosen.cell.baseX;
    targetLensY = chosen.cell.baseY;
    isAutoFocusing = true;
    lastHoveredGridIndex = chosen.cell.gridIndex;
    hoverGlow = 1.0;

    // Update bottom-left song details HUD
    currentCenterTrack = chosen.track;
    syncSongDetailHud();

    // Automatically start playing next track
    playTrack(chosen.track);
    showToast(`Auto-DJ: Playing ${chosen.track.title}`);
  }

  audioElement.addEventListener('ended', () => {
    if (!isYtActive) {
      handleTrackEnded();
    }
  });

  audioElement.addEventListener('error', (e) => {
    if (isYtActive) return;
    console.warn('Playback error, falling back to proxy:', e);
    if (currentPlayingTrack && !audioElement.src.includes('/api/proxy-audio')) {
      const proxyUrl = `/api/proxy-audio?url=${encodeURIComponent(currentPlayingTrack.preview)}`;
      audioElement.src = proxyUrl;
      audioElement.play().catch(err => console.error('Proxy playback failed:', err));
    } else {
      stopPlayback(false);
      showToast('Audio preview unavailable');
    }
  });

  async function playTrack(track) {
    if (!track) return;

    playedTrackIds.add(track.id);
    if (sortedCenterCells && sortedCenterCells.length > 0) {
      for (let i = 0; i < sortedCenterCells.length; i++) {
        const c = sortedCenterCells[i];
        const tIdx = (gridTrackMap && gridTrackMap.length > c.gridIndex)
          ? gridTrackMap[c.gridIndex]
          : (c.gridIndex % tracks.length);
        if (tracks[tIdx] && tracks[tIdx].id === track.id) {
          currentPlayingBaseX = c.baseX;
          currentPlayingBaseY = c.baseY;
          break;
        }
      }
    }

    initAudio();
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume();
    }

    // Clicking currently playing track toggles play / pause
    if (currentPlayingTrack && currentPlayingTrack.id === track.id) {
      if (isYtActive && ytPlayer && ytPlayerReady) {
        try {
          const state = ytPlayer.getPlayerState();
          if (state === YT.PlayerState.PLAYING) {
            ytPlayer.pauseVideo();
            isPlaying = false;
            showToast(`Paused: ${track.title}`);
          } else {
            ytPlayer.playVideo();
            isPlaying = true;
            showToast(`Playing: ${track.title}`);
          }
        } catch (e) {
          stopPlayback(false);
        }
        return;
      } else if (!isYtActive) {
        if (isPlaying) {
          stopPlayback(true);
        } else {
          startHtml5Track(track);
        }
        return;
      }
    }

    // Smooth 650ms outgoing DJ crossfade before starting incoming track
    if (isPlaying) {
      if (isYtActive && ytPlayer && ytPlayerReady) {
        fadeYtVolume(0, 650, () => {
          try { ytPlayer.pauseVideo(); } catch (e) { }
        });
      }
    }

    currentPlayingTrack = track;
    audioProgress = 0;

    // Immediately unlock HTML5 <audio> and start track.preview within the user gesture while /api/youtube resolves
    audioElement.muted = isMuted;
    audioElement.volume = isMuted ? 0 : 1.0;
    if (track.preview) {
      startHtml5Track(track);
    } else {
      isPlaying = false;
      showToast(`Finding full song: ${track.title}...`);
    }

    // Fetch full-length YouTube candidate videoIds in parallel
    const query = `${track.title} ${track.artist}`;
    try {
      const res = await fetch(`/api/youtube?q=${encodeURIComponent(query)}`);
      if (res.ok) {
        const data = await res.json();
        if (currentPlayingTrack && currentPlayingTrack.id === track.id) {
          const candidates = Array.isArray(data && data.videoIds) && data.videoIds.length > 0
            ? data.videoIds
            : (data && data.videoId ? [data.videoId] : []);
          if (candidates.length > 0) {
            ytCandidateIds = candidates;
            ytCandidateIndex = 0;
            playYouTubeVideo(ytCandidateIds[0], track);
            return;
          }
        } else {
          return;
        }
      }
    } catch (err) {
      console.warn('YouTube search fetch failed:', err);
    }

    // Ensure HTML5 preview is active if YouTube returned no candidates
    if (currentPlayingTrack && currentPlayingTrack.id === track.id && !isPlaying) {
      if (track.preview) {
        startHtml5Track(track);
      } else {
        showToast('Track audio unavailable');
      }
    }
  }

  function getPrimaryArtistKey(artistStr) {
    if (!artistStr) return '';
    return artistStr
      .toLowerCase()
      .split(/[,&/]|\bfeat\.?\b|\bft\.?\b|\bfeaturing\b|\band\b/)[0]
      .replace(/[^\w\s]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function worldToScreen(wx, wy) {
    const cx = viewW / 2;
    const cy = viewH / 2;
    return {
      x: (wx - cx) * zoomScale + cx + panX,
      y: (wy - cy) * zoomScale + cy + panY
    };
  }

  function screenToWorld(sx, sy) {
    const cx = viewW / 2;
    const cy = viewH / 2;
    return {
      x: (sx - cx - panX) / zoomScale + cx,
      y: (sy - cy - panY) / zoomScale + cy
    };
  }

  function parseLrc(lrcStr) {
    if (!lrcStr || typeof lrcStr !== 'string') return [];
    const lines = lrcStr.split(/\r?\n/);
    const parsed = [];
    const timeRe = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const text = line.replace(timeRe, '').trim();
      if (!text) continue;
      timeRe.lastIndex = 0;
      let match;
      while ((match = timeRe.exec(line)) !== null) {
        const mins = parseInt(match[1], 10);
        const secs = parseInt(match[2], 10);
        const msStr = match[3] || '0';
        const ms = msStr.length === 3 ? parseInt(msStr, 10) / 1000 : parseInt(msStr, 10) / 100;
        parsed.push({ time: mins * 60 + secs + ms, text });
      }
    }
    parsed.sort((a, b) => a.time - b.time);
    return parsed;
  }

  async function fetchSyncedLyrics(track) {
    activeSyncedLyrics = [];
    lastLyricText = '';
    if (hudLyricsTicker) {
      hudLyricsTicker.textContent = '';
      hudLyricsTicker.classList.remove('active');
    }
    if (!track || !track.title) return;

    if (lyricsCache.has(track.id)) {
      activeSyncedLyrics = lyricsCache.get(track.id) || [];
      return;
    }

    const cleanArtist = (track.artist || '').split(/[,&/]/)[0].trim();
    try {
      const url = `https://lrclib.net/api/get?track_name=${encodeURIComponent(track.title)}&artist_name=${encodeURIComponent(cleanArtist)}`;
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        const parsed = data && data.syncedLyrics ? parseLrc(data.syncedLyrics) : [];
        lyricsCache.set(track.id, parsed);
        if (currentPlayingTrack && currentPlayingTrack.id === track.id) {
          activeSyncedLyrics = parsed;
        }
        return;
      }
    } catch (e) { }
    lyricsCache.set(track.id, []);
  }

  let ytFadeAnimId = null;

  function fadeYtVolume(targetVol, durationMs, onComplete) {
    if (ytFadeAnimId) {
      cancelAnimationFrame(ytFadeAnimId);
      ytFadeAnimId = null;
    }
    if (!ytPlayer || !ytPlayerReady || !ytPlayer.setVolume) {
      if (onComplete) onComplete();
      return;
    }
    let startVol = 85;
    try {
      startVol = typeof ytPlayer.getVolume === 'function' ? ytPlayer.getVolume() : 85;
    } catch (e) { }
    const startTime = performance.now();
    function step(now) {
      const elapsed = now - startTime;
      const t = durationMs > 0 ? Math.min(1, elapsed / durationMs) : 1;
      const v = Math.round(startVol + (targetVol - startVol) * t);
      try { ytPlayer.setVolume(v); } catch (e) { }
      if (t < 1) {
        ytFadeAnimId = requestAnimationFrame(step);
      } else {
        ytFadeAnimId = null;
        if (onComplete) onComplete();
      }
    }
    ytFadeAnimId = requestAnimationFrame(step);
  }

  function playYouTubeVideo(videoId, track) {
    if (!ytPlayer || !ytPlayerReady) {
      ytPendingVideoId = videoId;
      ytPendingTrack = track;
      return;
    }
    try {
      isYtActive = true;
      if (isMuted) {
        ytPlayer.mute();
      } else {
        ytPlayer.unMute();
        if (ytPlayer.setVolume) ytPlayer.setVolume(0);
      }
      ytPlayer.loadVideoById(videoId);
      ytPlayer.playVideo();
      isPlaying = true;
      if (!isMuted) {
        fadeYtVolume(85, 2500);
      }
      fetchSyncedLyrics(track);
      showToast(`Playing Full: ${track.title}`);
    } catch (err) {
      console.warn('YouTube loadVideoById failed:', err);
      if (track.preview) {
        startHtml5Track(track);
      }
    }
  }

  function startHtml5Track(track) {
    isYtActive = false;
    currentPlayingTrack = track;
    audioProgress = 0;
    try {
      audioElement.removeAttribute('crossOrigin');
    } catch (e) { }
    audioElement.src = track.preview;
    audioElement.currentTime = 0;

    const playPromise = audioElement.play();
    if (playPromise !== undefined) {
      playPromise.then(() => {
        isPlaying = true;
        if (gainNode && audioCtx) {
          gainNode.gain.setValueAtTime(0, audioCtx.currentTime);
        } else {
          audioElement.volume = 0;
        }
        fadeInAudio(2500);
        fetchSyncedLyrics(track);
        showToast(`Playing Preview: ${track.title}`);
      }).catch(err => {
        console.warn('Direct HTML5 play failed, falling back to proxy:', err);
        try {
          audioElement.removeAttribute('crossOrigin');
        } catch (e) { }
        audioElement.src = `/api/proxy-audio?url=${encodeURIComponent(track.preview)}`;
        audioElement.play().then(() => {
          isPlaying = true;
          fadeInAudio(2500);
        }).catch(e => {
          console.error('Audio playback failed:', e);
          if (isAutoDj) {
            playNextAutoDjTrack();
          } else {
            showToast('Could not play preview');
            isPlaying = false;
          }
        });
      });
    }
  }

  let html5FadeAnimId = null;

  function fadeHtml5Volume(targetVol, durationMs, onComplete) {
    if (html5FadeAnimId) {
      cancelAnimationFrame(html5FadeAnimId);
      html5FadeAnimId = null;
    }
    const startVol = audioElement.volume || 0;
    const startTime = performance.now();
    function step(now) {
      const elapsed = now - startTime;
      const t = durationMs > 0 ? Math.min(1, elapsed / durationMs) : 1;
      audioElement.volume = Math.min(1, Math.max(0, startVol + (targetVol - startVol) * t));
      if (t < 1) {
        html5FadeAnimId = requestAnimationFrame(step);
      } else {
        html5FadeAnimId = null;
        if (onComplete) onComplete();
      }
    }
    html5FadeAnimId = requestAnimationFrame(step);
  }

  function fadeInAudio(durationMs) {
    if (fadeTimeout) clearTimeout(fadeTimeout);
    const targetVol = isMuted ? 0 : 0.85;
    if (!gainNode || !audioCtx) {
      fadeHtml5Volume(targetVol, durationMs);
      return;
    }
    const now = audioCtx.currentTime;
    gainNode.gain.cancelScheduledValues(now);
    gainNode.gain.setValueAtTime(gainNode.gain.value, now);
    gainNode.gain.linearRampToValueAtTime(targetVol, now + durationMs / 1000);
  }

  function fadeOutAudio(durationMs, onComplete) {
    if (fadeTimeout) clearTimeout(fadeTimeout);
    if (!gainNode || !audioCtx) {
      fadeHtml5Volume(0, durationMs, () => {
        audioElement.pause();
        if (onComplete) onComplete();
      });
      return;
    }
    const now = audioCtx.currentTime;
    gainNode.gain.cancelScheduledValues(now);
    gainNode.gain.setValueAtTime(gainNode.gain.value, now);
    gainNode.gain.linearRampToValueAtTime(0, now + durationMs / 1000);

    fadeTimeout = setTimeout(() => {
      audioElement.pause();
      if (onComplete) onComplete();
    }, durationMs);
  }

  function stopPlayback(withFade = true) {
    if (isYtActive && ytPlayer && ytPlayerReady) {
      try { ytPlayer.pauseVideo(); } catch (e) { }
      isPlaying = false;
      currentPlayingTrack = null;
      audioProgress = 0;
      isYtActive = false;
      return;
    }

    if (!isPlaying) return;
    if (withFade) {
      fadeOutAudio(350, () => {
        isPlaying = false;
        currentPlayingTrack = null;
        audioProgress = 0;
        isYtActive = false;
      });
    } else {
      audioElement.pause();
      isPlaying = false;
      currentPlayingTrack = null;
      audioProgress = 0;
      isYtActive = false;
    }
  }

  function toggleMute() {
    isMuted = !isMuted;

    // Sync YouTube Player volume state
    if (ytPlayer && ytPlayerReady) {
      try {
        if (isMuted) {
          ytPlayer.mute();
        } else {
          ytPlayer.unMute();
        }
      } catch (e) { }
    }

    // Sync HTML5 Web Audio gain state
    if (gainNode && audioCtx) {
      const now = audioCtx.currentTime;
      gainNode.gain.cancelScheduledValues(now);
      gainNode.gain.linearRampToValueAtTime(isMuted ? 0 : 0.85, now + 0.2);
    } else {
      audioElement.volume = isMuted ? 0 : 0.85;
    }

    if (isMuted) {
      volumeIcon.innerHTML = `
        <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
        <line x1="23" y1="9" x2="17" y2="15"></line>
        <line x1="17" y1="9" x2="23" y2="15"></line>
      `;
      showToast('Muted');
    } else {
      volumeIcon.innerHTML = `
        <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
        <path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path>
        <path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path>
      `;
      showToast('Unmuted');
    }
  }

  // --- Dynamic Slider Fill Helper ---
  function updateSliderFill(val) {
    if (!songCountSlider) return;
    const numVal = parseFloat(val) || 0;
    const pct = ((numVal / 100000) * 100);
    if (isBrightMode) {
      songCountSlider.style.background = `linear-gradient(to right, #000000 ${pct}%, #d4d4d4 ${pct}%)`;
    } else {
      songCountSlider.style.background = `linear-gradient(to right, #ffffff ${pct}%, #262626 ${pct}%)`;
    }
  }

  // --- Grid Geometry Calculation with Dynamic Density ---
  function computeGridLayout() {
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    viewW = window.innerWidth;
    viewH = window.innerHeight;

    canvas.width = viewW * dpr;
    canvas.height = viewH * dpr;
    canvas.style.width = `${viewW}px`;
    canvas.style.height = `${viewH}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Continuous smooth radius scaling based on total target songs:
    // 1,000 -> ~36px; 2,500 -> ~36px; 10,000 -> 20px; 25,000 -> 12.6px; 50,000 -> 8.9px; 100,000 -> 6.3px
    hexRadius = Math.max(5.5, Math.min(36, 2000 / Math.sqrt(Math.max(1000, totalSongsTarget))));
    hexDx = Math.sqrt(3) * hexRadius;
    hexDy = hexRadius * 1.5;

    // Total virtual grid sizing for target song count
    const aspect = viewW / viewH;
    rows = Math.max(20, Math.ceil(Math.sqrt(totalSongsTarget / (aspect * 1.15))));
    cols = Math.ceil(totalSongsTarget / rows);

    gridOffsetX = (viewW - cols * hexDx) / 2;
    gridOffsetY = (viewH - rows * hexDy) / 2;

    // Precompute flat Float32Array grid cell positions for zero-allocation 60fps rendering
    const totalCells = cols * rows;
    cellBaseX = new Float32Array(totalCells);
    cellBaseY = new Float32Array(totalCells);
    let pIdx = 0;
    for (let r = 0; r < rows; r++) {
      const rowOffsetX = (r % 2 === 1) ? (hexDx / 2) : 0;
      const by = gridOffsetY + r * hexDy;
      for (let c = 0; c < cols; c++) {
        cellBaseX[pIdx] = gridOffsetX + c * hexDx + rowOffsetX;
        cellBaseY[pIdx] = by;
        pIdx++;
      }
    }

    // Reduced lensRadius to ~125px-140px so only immediate cluster enlarges smoothly
    fisheyeRadius = Math.max(125, Math.min(140, Math.min(viewW, viewH) * 0.18));

    if (isColorSpectrum) {
      buildColorSpectrumMapping();
    } else {
      buildRadialTrackMapping();
    }
    if (tracks && tracks.length > 0 && !currentPlayingTrack) {
      activateCenterLens();
    }
  }

  // --- Hexagonal Distance in Pointy-Top Odd-R Grid ---
  function getHexDistance(c1, r1, c2, r2) {
    const q1 = c1 - ((r1 - (r1 & 1)) >> 1);
    const s1 = -q1 - r1;
    const q2 = c2 - ((r2 - (r2 & 1)) >> 1);
    const s2 = -q2 - r2;
    return (Math.abs(q1 - q2) + Math.abs(r1 - r2) + Math.abs(s1 - s2)) >> 1;
  }

  // --- Offscreen 16x16 Canvas for Dominant HSL Color Extraction ---
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = 16;
  colorCanvas.height = 16;
  const colorCtx = colorCanvas.getContext('2d', { willReadFrequently: true });

  function rgbToHsl(r, g, b) {
    r /= 255;
    g /= 255;
    b /= 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    let h = 0;
    let s = 0;
    const l = (max + min) / 2;

    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      switch (max) {
        case r:
          h = (g - b) / d + (g < b ? 6 : 0);
          break;
        case g:
          h = (b - r) / d + 2;
          break;
        case b:
          h = (r - g) / d + 4;
          break;
      }
      h *= 60;
    }
    return { h, s, l };
  }

  function extractDominantHSL(img, track) {
    if (track && track.hsl) return track.hsl;
    try {
      if (img && colorCtx) {
        colorCtx.clearRect(0, 0, 16, 16);
        colorCtx.drawImage(img, 0, 0, 16, 16);
        const imgData = colorCtx.getImageData(0, 0, 16, 16).data;
        let totalR = 0, totalG = 0, totalB = 0, count = 0;
        for (let i = 0; i < imgData.length; i += 4) {
          const a = imgData[i + 3];
          if (a > 32) {
            totalR += imgData[i];
            totalG += imgData[i + 1];
            totalB += imgData[i + 2];
            count++;
          }
        }
        if (count > 0) {
          const hsl = rgbToHsl(totalR / count, totalG / count, totalB / count);
          if (track) track.hsl = hsl;
          return hsl;
        }
      }
    } catch (e) {
      // Canvas tainted or CORS fallback
    }

    // Deterministic fallback hash color
    const str = (track && (track.title || track.artist || track.id)) ? `${track.title}_${track.id}` : 'song';
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      hash = (hash << 5) - hash + str.charCodeAt(i);
      hash |= 0;
    }
    const fallbackH = Math.abs(hash) % 360;
    const fallbackS = 0.65;
    const fallbackL = 0.50;
    const hsl = { h: fallbackH, s: fallbackS, l: fallbackL };
    if (track) track.hsl = hsl;
    return hsl;
  }

  // --- Compute Radial Order of Grid Cells from Screen Center ---
  function computeCenterCells() {
    const totalCells = cols * rows;
    const centerX = viewW / 2;
    const centerY = viewH / 2;
    const cells = new Array(totalCells);
    let idx = 0;
    for (let r = 0; r < rows; r++) {
      const rowOffsetX = (r % 2 === 1) ? (hexDx / 2) : 0;
      const by = gridOffsetY + r * hexDy;
      for (let c = 0; c < cols; c++) {
        const bx = gridOffsetX + c * hexDx + rowOffsetX;
        const dx = bx - centerX;
        const dy = by - centerY;
        const dist = Math.hypot(dx, dy);
        const angle = Math.atan2(dy, dx);
        cells[idx] = { gridIndex: idx, dist, angle, baseX: bx, baseY: by, c, r };
        idx++;
      }
    }
    cells.sort((a, b) => {
      const dDiff = Math.round(a.dist * 10) - Math.round(b.dist * 10);
      if (dDiff !== 0) return dDiff;
      return a.angle - b.angle;
    });
    sortedCenterCells = cells;
    return cells;
  }

  let colorSpectrumDebounceTimer = null;
  function scheduleColorSpectrumUpdate() {
    if (!isColorSpectrum || !tracks || tracks.length === 0) return;
    if (colorSpectrumDebounceTimer) clearTimeout(colorSpectrumDebounceTimer);
    colorSpectrumDebounceTimer = setTimeout(() => {
      buildColorSpectrumMapping();
    }, 300);
  }

  // --- Radial HSL Color-Wheel Spectrum Mapping ---
  // Arranges album cover photos in a radial HSL color-wheel matching a hexagonal spectrum:
  // light/bright covers in the center, hues rotating 360°, and deeper/darker shades at outer edges.
  function buildColorSpectrumMapping(isShuffle = false) {
    if (!tracks || tracks.length === 0 || cols <= 0 || rows <= 0) return;

    const totalCells = cols * rows;
    if (!gridTrackMap || gridTrackMap.length !== totalCells) {
      gridTrackMap = new Int32Array(totalCells).fill(-1);
    } else {
      gridTrackMap.fill(-1);
    }

    if (!sortedCenterCells || sortedCenterCells.length !== totalCells) {
      computeCenterCells();
    }

    const centerX = viewW / 2;
    const centerY = viewH / 2;
    const maxScreenRadius = Math.max(1, Math.hypot(centerX, centerY));

    const numTracks = tracks.length;
    for (let i = 0; i < numTracks; i++) {
      if (!tracks[i].hsl) extractDominantHSL(null, tracks[i]);
    }

    const trackOffset = isShuffle ? Math.floor(Math.random() * numTracks) : 0;

    for (let rank = 0; rank < totalCells; rank++) {
      const cell = sortedCenterCells[rank];
      const dx = cell.baseX - centerX;
      const dy = cell.baseY - centerY;
      const r = cell.dist;

      // Target Angle (targetHue): ((Math.atan2(baseY - centerY, baseX - centerX) * 180 / Math.PI) + 360) % 360
      const targetHue = ((Math.atan2(dy, dx) * 180 / Math.PI) + 360) % 360;

      // Target Lightness (targetLightness): Normalized distance d = Math.min(1, r / maxScreenRadius)
      // d = 0 (center) prefers high lightness (~0.75-0.90) and d = 1 (outer edges) prefers deeper shades (~0.18-0.35)
      const d = Math.min(1.0, r / maxScreenRadius);
      const targetLightness = 0.82 - d * 0.58;

      // Penalize recently used tracks & identical covers within a 4-cell radius so neighboring hexagons stay visually distinct
      const forbiddenTrackIndices = new Set();
      const forbiddenCovers = new Set();
      const forbiddenDedupKeys = new Set();
      const forbiddenIds = new Set();
      for (let dr = -4; dr <= 4; dr++) {
        const nr = cell.r + dr;
        if (nr < 0 || nr >= rows) continue;
        for (let dc = -4; dc <= 4; dc++) {
          const nc = cell.c + dc;
          if (nc < 0 || nc >= cols) continue;
          if (getHexDistance(cell.c, cell.r, nc, nr) <= 4) {
            const nIdx = nr * cols + nc;
            const assigned = gridTrackMap[nIdx];
            if (assigned >= 0) {
              forbiddenTrackIndices.add(assigned);
              const nTrk = tracks[assigned];
              if (nTrk) {
                if (nTrk.id) forbiddenIds.add(nTrk.id);
                if (nTrk.cover) forbiddenCovers.add(nTrk.cover);
                if (nTrk.cover_medium) forbiddenCovers.add(nTrk.cover_medium);
                if (nTrk.dedup_key) forbiddenDedupKeys.add(nTrk.dedup_key);
              }
            }
          }
        }
      }

      // Assign each hexagon cell the track whose cover minimizes combined color distance:
      // (hueDiff * 1.4 + lightnessDiff * 100) + neighbor penalty
      let bestTrackIdx = 0;
      let minScore = Infinity;

      for (let i = 0; i < numTracks; i++) {
        const t = (i + trackOffset) % numTracks;
        const trk = tracks[t];
        const hsl = trk.hsl;

        let rawHueDiff = Math.abs(hsl.h - targetHue);
        let hueDiff = rawHueDiff > 180 ? (360 - rawHueDiff) : rawHueDiff;
        let lightnessDiff = Math.abs(hsl.l - targetLightness);

        let score = hueDiff * 1.4 + lightnessDiff * 100;
        const isNearbyDuplicate = forbiddenTrackIndices.has(t) ||
          (trk && (
            (trk.id && forbiddenIds.has(trk.id)) ||
            (trk.cover && forbiddenCovers.has(trk.cover)) ||
            (trk.cover_medium && forbiddenCovers.has(trk.cover_medium)) ||
            (trk.dedup_key && forbiddenDedupKeys.has(trk.dedup_key))
          ));
        if (isNearbyDuplicate) {
          score += 5000;
        }

        if (score < minScore) {
          minScore = score;
          bestTrackIdx = t;
          if (score < 4.5) break;
        }
      }

      gridTrackMap[cell.gridIndex] = bestTrackIdx;
    }
  }

  // --- Radial / Spiral Center-Outward Honeycomb Mapping ---
  // Maps the top-sorted tracks (newest 2025–2026 & Instagram-trending songs) outward from
  // the viewport center in concentric hexagonal spiral rings so they sit directly under the lens on entry.
  // When tiling tracks across large grid sizes, ensures no two neighboring hexagons within a 4-cell radius share the same song or identical cover URL.
  function buildRadialTrackMapping() {
    if (!tracks || tracks.length === 0 || cols <= 0 || rows <= 0) return;

    const totalCells = cols * rows;
    gridTrackMap = new Int32Array(totalCells).fill(-1);

    if (!sortedCenterCells || sortedCenterCells.length !== totalCells) {
      computeCenterCells();
    }
    const cells = sortedCenterCells;

    // Map top-sorted tracks outward from center in spiral order, ensuring no two neighboring
    // hexagons within a 4-cell radius share the same song or identical cover URL.
    const numTracks = tracks.length;
    for (let rank = 0; rank < totalCells; rank++) {
      const cell = cells[rank];
      const forbiddenTrackIndices = new Set();
      const forbiddenCovers = new Set();
      const forbiddenDedupKeys = new Set();
      const forbiddenIds = new Set();

      // Scan all potential neighbors within a 4-cell radius
      for (let dr = -4; dr <= 4; dr++) {
        const nr = cell.r + dr;
        if (nr < 0 || nr >= rows) continue;
        for (let dc = -4; dc <= 4; dc++) {
          const nc = cell.c + dc;
          if (nc < 0 || nc >= cols) continue;
          if (getHexDistance(cell.c, cell.r, nc, nr) <= 4) {
            const nIdx = nr * cols + nc;
            const assigned = gridTrackMap[nIdx];
            if (assigned >= 0) {
              forbiddenTrackIndices.add(assigned);
              const trk = tracks[assigned];
              if (trk) {
                if (trk.id) forbiddenIds.add(trk.id);
                if (trk.cover) forbiddenCovers.add(trk.cover);
                if (trk.cover_medium) forbiddenCovers.add(trk.cover_medium);
                if (trk.dedup_key) forbiddenDedupKeys.add(trk.dedup_key);
              }
            }
          }
        }
      }

      let candidate = rank % numTracks;
      let attempts = 0;
      while (attempts < numTracks) {
        const trk = tracks[candidate];
        const isDuplicate = forbiddenTrackIndices.has(candidate) ||
          (trk && (
            (trk.id && forbiddenIds.has(trk.id)) ||
            (trk.cover && forbiddenCovers.has(trk.cover)) ||
            (trk.cover_medium && forbiddenCovers.has(trk.cover_medium)) ||
            (trk.dedup_key && forbiddenDedupKeys.has(trk.dedup_key))
          ));
        if (!isDuplicate) {
          break;
        }
        candidate = (candidate + 1) % numTracks;
        attempts++;
      }
      gridTrackMap[cell.gridIndex] = candidate;
    }
  }

  // --- Active Center Lens & Song HUD on Startup / Reset ---
  function activateCenterLens() {
    if (!sortedCenterCells || sortedCenterCells.length === 0) return;
    const centerCell = sortedCenterCells[0];
    const cx = centerCell.baseX;
    const cy = centerCell.baseY;

    lensX = cx;
    lensY = cy;
    targetLensX = cx;
    targetLensY = cy;
    cursorX = cx;
    cursorY = cy;
    pointerX = cx;
    pointerY = cy;
    targetX = cx;
    targetY = cy;
    lastPhysicalPointerX = cx;
    lastPhysicalPointerY = cy;

    isAutoFocusing = true;
    isMouseInside = true;
    activeBulgeFactor = 1.0;
    lastHoveredGridIndex = centerCell.gridIndex;
    hoverGlow = 1.0;

    let centerTrack = null;
    if (gridTrackMap && gridTrackMap.length > centerCell.gridIndex) {
      const tIdx = gridTrackMap[centerCell.gridIndex];
      if (tIdx >= 0 && tracks[tIdx]) {
        centerTrack = tracks[tIdx];
      }
    }
    if (!centerTrack && tracks && tracks.length > 0) {
      centerTrack = tracks[0];
    }
    if (centerTrack) {
      currentCenterTrack = centerTrack;
    }

    syncSongDetailHud();
    if (songDetailHud) {
      songDetailHud.classList.add('active');
    }
  }

  // --- Pre-Clipped 112x112 Offscreen Hexagon Sprite Builder ---
  function createHexSprite(img) {
    const size = 112;
    const half = 56;
    const spriteRadius = half * 0.90; // Matches 0.90 inset gap factor
    const spriteCanvas = document.createElement('canvas');
    spriteCanvas.width = size;
    spriteCanvas.height = size;
    const sCtx = spriteCanvas.getContext('2d');
    if (!sCtx) return null;

    sCtx.beginPath();
    for (let k = 0; k < 6; k++) {
      const rad = ((-90 + 60 * k) * Math.PI) / 180;
      const vx = half + spriteRadius * Math.cos(rad);
      const vy = half + spriteRadius * Math.sin(rad);
      if (k === 0) sCtx.moveTo(vx, vy);
      else sCtx.lineTo(vx, vy);
    }
    sCtx.closePath();
    sCtx.clip();
    sCtx.drawImage(img, 0, 0, size, size);
    return spriteCanvas;
  }

  // --- Offscreen Image Bitmap Preloading with 3-second Timeout ---
  function preloadTrackBitmap(track) {
    if (!track || !track.cover || (imageCache.has(track.id) && hexSpriteCache.has(track.id))) {
      return Promise.resolve();
    }

    return new Promise((resolve) => {
      let resolved = false;
      const timeoutId = setTimeout(() => {
        if (!resolved) {
          resolved = true;
          resolve(); // 3-second timeout ensures broken/slow URLs never hang loader
        }
      }, 3000);

      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.src = track.cover;

      img.onload = () => {
        if (!resolved) {
          resolved = true;
          clearTimeout(timeoutId);

          // Extract dominant HSL color per album cover
          extractDominantHSL(img, track);

          // Pre-clip once onto a cached 112x112 offscreen hexagon sprite
          const hexSprite = createHexSprite(img);
          if (hexSprite) {
            track.hexSprite = hexSprite;
            hexSpriteCache.set(track.id, hexSprite);
          }

          // Debounced live pattern re-sort as batches of covers finish loading
          scheduleColorSpectrumUpdate();

          if (window.createImageBitmap) {
            createImageBitmap(img, {
              resizeWidth: 320,
              resizeHeight: 320,
              resizeQuality: 'high'
            }).then((bitmap) => {
              imageCache.set(track.id, bitmap);
              resolve();
            }).catch(() => {
              imageCache.set(track.id, img);
              resolve();
            });
          } else {
            imageCache.set(track.id, img);
            resolve();
          }
        }
      };

      img.onerror = () => {
        if (!resolved) {
          resolved = true;
          clearTimeout(timeoutId);
          extractDominantHSL(null, track);
          resolve();
        }
      };
    });
  }

  // Progressive Non-Blocking Preloader: Render grid immediately after first 50 covers
  async function preloadBitmapsProgressive(trackList) {
    const total = trackList.length;
    const initialTarget = Math.min(50, total);
    let initialLoaded = 0;

    // Reset progress bar
    if (preloaderBarFill) {
      preloaderBarFill.style.width = '0%';
    }

    // 1. Load initial 50 covers in parallel with live progress bar
    const initialSlice = trackList.slice(0, initialTarget);
    const initialPromises = initialSlice.map((track) => {
      return preloadTrackBitmap(track).then(() => {
        initialLoaded++;
        if (preloaderBarFill) {
          preloaderBarFill.style.width = `${Math.min(100, Math.round((initialLoaded / initialTarget) * 100))}%`;
        }
        if (preloaderStatus) {
          preloaderStatus.textContent = `Loading Covers (${initialLoaded}/${initialTarget})...`;
        }
      });
    });

    await Promise.all(initialPromises);

    // Fade out preloader smoothly (opacity: 0) as soon as first 50 covers finish
    if (preloader) {
      preloader.classList.add('hidden');
    }

    // 2. Continue loading remaining covers in background parallel batches
    const remainingTracks = trackList.slice(initialTarget);
    if (remainingTracks.length > 0) {
      preloadRemainingInBackground(remainingTracks);
    }
  }

  async function preloadRemainingInBackground(remainingList) {
    const batchSize = 32;
    for (let i = 0; i < remainingList.length; i += batchSize) {
      const slice = remainingList.slice(i, i + batchSize);
      await Promise.all(slice.map(preloadTrackBitmap));
      scheduleColorSpectrumUpdate();
      // Each hexagon tile updates live on the canvas as its image completes
    }
  }

  // --- Track Fetching with Instant sessionStorage Startup Cache ---
  function applyCatalogTracks(data) {
    tracks = data;
    trackIndices = Array.from({ length: tracks.length }, (_, i) => i);
    if (isColorSpectrum) {
      buildColorSpectrumMapping();
    } else {
      buildRadialTrackMapping();
    }
    if (initialDeepLinkSong && initialDeepLinkSong.trim() && !hasAppliedDeepLink) {
      hasAppliedDeepLink = true;
      performSearchFocus(initialDeepLinkSong.trim(), true);
    } else {
      activateCenterLens();
    }
  }

  async function refreshTracksSilently() {
    try {
      const res = await fetch('/api/tracks');
      if (!res.ok) return;
      const freshData = await res.json();
      if (!Array.isArray(freshData) || freshData.length === 0) return;

      try {
        sessionStorage.setItem(TRACKS_CACHE_KEY, JSON.stringify(freshData));
      } catch (e) { }

      const hasChanged = freshData.length !== tracks.length ||
        (freshData[0] && tracks[0] && freshData[0].id !== tracks[0].id);
      if (hasChanged && !currentPlayingTrack && !(searchInput && searchInput.value.trim())) {
        applyCatalogTracks(freshData);
        preloadBitmapsProgressive(freshData);
      }
    } catch (e) { }
  }

  async function loadTracks(query = '') {
    try {
      if (!query) {
        try {
          const cachedRaw = sessionStorage.getItem(TRACKS_CACHE_KEY);
          if (cachedRaw) {
            const cachedData = JSON.parse(cachedRaw);
            if (Array.isArray(cachedData) && cachedData.length > 0) {
              applyCatalogTracks(cachedData);
              preloadBitmapsProgressive(tracks);
              refreshTracksSilently();
              setTimeout(() => {
                hintText.style.opacity = '0';
              }, 5000);
              return;
            }
          }
        } catch (e) { }
      }

      if (!isOnboarding && query) {
        preloader.classList.remove('hidden');
      }
      if (preloaderStatus) {
        preloaderStatus.textContent = query ? `Searching "${query}"...` : 'Loading Indian Music...';
      }
      if (preloaderBarFill) {
        preloaderBarFill.style.width = '0%';
      }

      const url = query ? `/api/tracks?q=${encodeURIComponent(query)}` : '/api/tracks';
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      const data = await res.json();
      if (!Array.isArray(data) || data.length === 0) {
        showToast('No tracks found');
        preloader.classList.add('hidden');
        return;
      }

      if (!query) {
        try {
          sessionStorage.setItem(TRACKS_CACHE_KEY, JSON.stringify(data));
        } catch (e) { }
      }

      applyCatalogTracks(data);

      // Start rendering honeycomb immediately after first 50 covers
      await preloadBitmapsProgressive(tracks);

      showToast(query ? `Found ${tracks.length} tracks` : `Loaded ${tracks.length} Indian tracks`);

      setTimeout(() => {
        hintText.style.opacity = '0';
      }, 5000);

    } catch (err) {
      console.error('Failed to load tracks:', err);
      preloaderStatus.textContent = 'Error loading tracks. Click to retry.';
      preloader.onclick = () => {
        preloader.onclick = null;
        loadTracks(query);
      };
    }
  }

  function shuffleGrid() {
    if (!tracks || tracks.length === 0 || cols <= 0 || rows <= 0) return;
    if (isColorSpectrum) {
      buildColorSpectrumMapping(true);
      showToast('Color Spectrum Shuffled');
    } else {
      if (gridTrackMap && gridTrackMap.length > 0 && sortedCenterCells && sortedCenterCells.length > 0) {
        const totalCells = cols * rows;
        gridTrackMap.fill(-1);
        const numTracks = tracks.length;
        const trackOffset = Math.floor(Math.random() * numTracks);
        const shuffledIndices = new Int32Array(numTracks);
        for (let i = 0; i < numTracks; i++) shuffledIndices[i] = i;
        for (let i = numTracks - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          const temp = shuffledIndices[i];
          shuffledIndices[i] = shuffledIndices[j];
          shuffledIndices[j] = temp;
        }

        for (let rank = 0; rank < totalCells; rank++) {
          const cell = sortedCenterCells[rank];
          const forbiddenTrackIndices = new Set();
          const forbiddenCovers = new Set();
          const forbiddenDedupKeys = new Set();
          const forbiddenIds = new Set();

          for (let dr = -4; dr <= 4; dr++) {
            const nr = cell.r + dr;
            if (nr < 0 || nr >= rows) continue;
            for (let dc = -4; dc <= 4; dc++) {
              const nc = cell.c + dc;
              if (nc < 0 || nc >= cols) continue;
              if (getHexDistance(cell.c, cell.r, nc, nr) <= 4) {
                const nIdx = nr * cols + nc;
                const assigned = gridTrackMap[nIdx];
                if (assigned >= 0) {
                  forbiddenTrackIndices.add(assigned);
                  const trk = tracks[assigned];
                  if (trk) {
                    if (trk.id) forbiddenIds.add(trk.id);
                    if (trk.cover) forbiddenCovers.add(trk.cover);
                    if (trk.cover_medium) forbiddenCovers.add(trk.cover_medium);
                    if (trk.dedup_key) forbiddenDedupKeys.add(trk.dedup_key);
                  }
                }
              }
            }
          }

          let pickIdx = (rank + trackOffset) % numTracks;
          let attempts = 0;
          let candidate = shuffledIndices[pickIdx];
          while (attempts < numTracks) {
            const trk = tracks[candidate];
            const isDuplicate = forbiddenTrackIndices.has(candidate) ||
              (trk && (
                (trk.id && forbiddenIds.has(trk.id)) ||
                (trk.cover && forbiddenCovers.has(trk.cover)) ||
                (trk.cover_medium && forbiddenCovers.has(trk.cover_medium)) ||
                (trk.dedup_key && forbiddenDedupKeys.has(trk.dedup_key))
              ));
            if (!isDuplicate) {
              break;
            }
            pickIdx = (pickIdx + 1) % numTracks;
            candidate = shuffledIndices[pickIdx];
            attempts++;
          }
          gridTrackMap[cell.gridIndex] = candidate;
        }
      }
      showToast('Grid Shuffled');
    }
    if (!isPlaying) {
      activateCenterLens();
    }
  }

  function showToast(msg) {
    if (!toastMsg) return;
    toastMsg.textContent = msg;
    toastMsg.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastMsg.classList.remove('show');
    }, 2400);
  }

  // --- Honeycomb Fisheye Math, Frustum Culling & 60fps Render Loop ---
  function renderFrame(now) {
    frameCount++;
    if (now - lastFpsCalcTime >= 500) {
      currentFps = Math.round((frameCount * 1000) / (now - lastFpsCalcTime));
      frameCount = 0;
      lastFpsCalcTime = now;
      if (showDevTools) {
        devToolsHud.textContent = `FPS: ${currentFps} | Visible: ${visibleHexCount} / ${totalSongsTarget.toLocaleString()} | (${Math.round(cursorX)}, ${Math.round(cursorY)})`;
      }
    }

    // Sync YouTube audio playback progress for circular progress ring & Live Synced Lyrics Ticker
    let currentPlaybackSeconds = 0;
    if (isYtActive && ytPlayer && ytPlayerReady && isPlaying) {
      try {
        const cur = ytPlayer.getCurrentTime();
        const dur = ytPlayer.getDuration();
        currentPlaybackSeconds = cur || 0;
        if (dur && dur > 0) {
          audioProgress = Math.min(1, Math.max(0, cur / dur));
        }
      } catch (e) { }
    } else if (!isYtActive && isPlaying && audioElement) {
      currentPlaybackSeconds = audioElement.currentTime || 0;
    }

    if (hudLyricsTicker) {
      if (isPlaying && activeSyncedLyrics.length > 0) {
        let activeLine = '';
        for (let i = 0; i < activeSyncedLyrics.length; i++) {
          if (activeSyncedLyrics[i].time <= currentPlaybackSeconds + 0.15) {
            activeLine = activeSyncedLyrics[i].text;
          } else {
            break;
          }
        }
        if (activeLine) {
          if (activeLine !== lastLyricText) {
            lastLyricText = activeLine;
            hudLyricsTicker.textContent = activeLine;
          }
          if (!hudLyricsTicker.classList.contains('active')) {
            hudLyricsTicker.classList.add('active');
          }
        } else {
          hudLyricsTicker.classList.remove('active');
        }
      } else if (hudLyricsTicker.classList.contains('active')) {
        hudLyricsTicker.classList.remove('active');
      }
    }

    // Smooth Camera Zoom & Drag Momentum Inertia
    zoomScale += (targetZoomScale - zoomScale) * 0.16;
    if (Math.abs(targetZoomScale - zoomScale) < 0.0005) {
      zoomScale = targetZoomScale;
    }
    if (!isDragging) {
      if (Math.abs(panVelX) > 0.05 || Math.abs(panVelY) > 0.05) {
        panX += panVelX;
        panY += panVelY;
        panVelX *= 0.90;
        panVelY *= 0.90;
      } else {
        panVelX = 0;
        panVelY = 0;
      }
    }

    // Audio-Reactive Bass & Beat Analyzer: read low-frequency bass bins (bins 0..6)
    if (analyserNode && !isYtActive && isPlaying) {
      try {
        analyserNode.getByteFrequencyData(audioDataArray);
        let bassSum = 0;
        const binCount = Math.min(7, audioDataArray.length); // low-frequency bass bins 0..6
        for (let i = 0; i < binCount; i++) {
          bassSum += audioDataArray[i];
        }
        const rawBass = bassSum / (binCount * 255);
        bassLevel = Math.min(1.0, Math.max(0.0, rawBass * 1.35));
      } catch (e) {
        bassLevel = 0.0;
      }
    } else if (isYtActive && isPlaying) {
      // YouTube iframe rhythmic beat simulation fallback
      const t = now * 0.0075;
      const pulse = Math.pow(Math.max(0, Math.sin(t)), 4);
      bassLevel = pulse * 0.75;
    } else {
      bassLevel = Math.max(0.0, bassLevel * 0.90);
    }

    // Smooth Language Filter Opacity Transition (dims non-matching hexagons to 0.16 while matching stay at 1.0)
    const filterLanguages = ['hindi', 'marathi', 'punjabi'];
    for (let k = 0; k < filterLanguages.length; k++) {
      const l = filterLanguages[k];
      let targetAlpha = 1.0;
      if (activeLanguageFilter !== 'all') {
        targetAlpha = (l === activeLanguageFilter.toLowerCase()) ? 1.0 : 0.16;
      }
      langOpacities[l] += (targetAlpha - langOpacities[l]) * 0.14;
    }

    // Decoupled Lens Focus: Smoothly interpolate lensX, lensY or track physical pointer
    if (isAutoFocusing) {
      lensX += (targetLensX - lensX) * 0.12;
      lensY += (targetLensY - lensY) * 0.12;
      if (Math.hypot(targetLensX - lensX, targetLensY - lensY) < 0.2) {
        lensX = targetLensX;
        lensY = targetLensY;
      }
      cursorX = lensX;
      cursorY = lensY;
      targetX = lensX;
      targetY = lensY;
    } else {
      lensX = pointerX;
      lensY = pointerY;
      cursorX = pointerX;
      cursorY = pointerY;
      targetX = pointerX;
      targetY = pointerY;
    }

    const targetFactor = (isMouseInside || isAutoFocusing) ? 1.0 : 0.0;
    activeBulgeFactor += (targetFactor - activeBulgeFactor) * 0.15;

    // Clear canvas based on Bright Mode
    ctx.fillStyle = isBrightMode ? '#f5f5f5' : '#000000';
    ctx.fillRect(0, 0, viewW, viewH);

    if (tracks.length === 0) {
      requestAnimationFrame(renderFrame);
      return;
    }

    // Replay Intro Radial Wave Progress
    let introElapsed = 0;
    let waveRadius = 0;
    if (introWaveStartTime > 0) {
      introElapsed = (now - introWaveStartTime) / 1000;
      if (introElapsed < 2.2) {
        waveRadius = introElapsed * Math.hypot(viewW, viewH) * 0.65;
      } else {
        introWaveStartTime = 0;
      }
    }

    // Viewport Frustum Culling & Zero-Allocation Fast Path:
    // Unwarped tiles outside lensRadius * 1.35 draw with a single ctx.drawImage(hexSprite, ...).
    // Only tiles inside lensRadius * 1.35 (or active intro wave / chaos / contours) run 6-vertex mesh warping.
    const effHexRadius = hexRadius * zoomScale;
    const warpThreshold = fisheyeRadius * 1.35;
    const pushMargin = effHexRadius * 2;
    const camCx = viewW / 2;
    const camCy = viewH / 2;
    const minWorldX = (-pushMargin - camCx - panX) / zoomScale + camCx;
    const maxWorldX = (viewW + pushMargin - camCx - panX) / zoomScale + camCx;
    const minWorldY = (-pushMargin - camCy - panY) / zoomScale + camCy;
    const maxWorldY = (viewH + pushMargin - camCy - panY) / zoomScale + camCy;

    const startCol = Math.max(0, Math.floor((minWorldX - gridOffsetX) / hexDx) - 1);
    const endCol = Math.min(cols, Math.ceil((maxWorldX - gridOffsetX) / hexDx) + 2);
    const startRow = Math.max(0, Math.floor((minWorldY - gridOffsetY) / hexDy) - 1);
    const endRow = Math.min(rows, Math.ceil((maxWorldY - gridOffsetY) / hexDy) + 2);

    const isIntroActive = introWaveStartTime > 0 && introElapsed < 2.2;
    const spriteSize = effHexRadius * (112 / 50.4);
    const spriteHalf = spriteSize * 0.5;
    const cullMinX = -effHexRadius * 2;
    const cullMaxX = viewW + effHexRadius * 2;
    const cullMinY = -effHexRadius * 2;
    const cullMaxY = viewH + effHexRadius * 2;
    const placeholderRadius = effHexRadius * 0.88;
    const placeholderSize = placeholderRadius * 1.8;
    const placeholderHalf = placeholderSize * 0.5;

    let playingBaseX = currentPlayingBaseX;
    let playingBaseY = currentPlayingBaseY;
    if ((playingBaseX === null || playingBaseY === null) && currentPlayingTrack && sortedCenterCells.length > 0) {
      for (let i = 0; i < sortedCenterCells.length; i++) {
        const c = sortedCenterCells[i];
        const tIdx = (gridTrackMap && gridTrackMap.length > c.gridIndex)
          ? gridTrackMap[c.gridIndex]
          : (c.gridIndex % tracks.length);
        if (tracks[tIdx] && tracks[tIdx].id === currentPlayingTrack.id) {
          playingBaseX = c.baseX;
          playingBaseY = c.baseY;
          currentPlayingBaseX = c.baseX;
          currentPlayingBaseY = c.baseY;
          break;
        }
      }
    }

    const renderList = [];
    let closestDistSq = Infinity;
    let closestTile = null;
    let visibleCount = 0;
    let lastAlpha = 1.0;

    for (let r = startRow; r < endRow; r++) {
      const rowOffset = r * cols;
      for (let c = startCol; c < endCol; c++) {
        const gridIndex = rowOffset + c;
        const bx = cellBaseX[gridIndex];
        const by = cellBaseY[gridIndex];

        _sbx = (bx - camCx) * zoomScale + camCx + panX;
        _sby = (by - camCy) * zoomScale + camCy + panY;

        // Strict Viewport Culling: immediately skip tiles outside [-hexRadius*2, view + hexRadius*2]
        if (_sbx < cullMinX || _sbx > cullMaxX || _sby < cullMinY || _sby > cullMaxY) {
          continue;
        }

        const trackIdx = (gridTrackMap && gridTrackMap.length > gridIndex)
          ? gridTrackMap[gridIndex]
          : (gridIndex % tracks.length);
        const track = tracks[trackIdx] || tracks[0];

        _dx = _sbx - cursorX;
        _dy = _sby - cursorY;
        _dist = Math.hypot(_dx, _dy);

        const isThisPlayingTile = (isPlaying && currentPlayingTrack && track && track.id === currentPlayingTrack.id);
        let isNeighborOfPlaying = false;
        if (isPlaying && playingBaseX !== null && playingBaseY !== null && !isThisPlayingTile) {
          if (Math.abs(bx - playingBaseX) <= hexDx * 1.25 && Math.abs(by - playingBaseY) <= hexDx * 1.25) {
            const dBase = Math.hypot(bx - playingBaseX, by - playingBaseY);
            if (dBase > 1 && dBase <= hexDx * 1.25) {
              isNeighborOfPlaying = true;
            }
          }
        }

        const needsWarp = (_dist <= warpThreshold && activeBulgeFactor > 0.02) ||
                          isIntroActive ||
                          isThisPlayingTile ||
                          isNeighborOfPlaying ||
                          currentPreset === 'chaos' ||
                          currentPreset === 'contours';

        if (!needsWarp) {
          // Fast zero-allocation sprite draw path (single drawImage, zero save/clip/restore/shadowBlur)
          visibleCount++;
          const lang = (track && track.language) ? track.language.toLowerCase() : 'hindi';
          let tileAlpha = langOpacities[lang] !== undefined ? langOpacities[lang] : 1.0;
          if (artistConstellationFilter && track) {
            const tArtist = getPrimaryArtistKey(track.artist);
            const tAlbum = (track.album || '').toLowerCase();
            const isMatch = (tArtist && tArtist === artistConstellationFilter.artistKey) ||
                            (tAlbum && artistConstellationFilter.album && tAlbum === artistConstellationFilter.album);
            tileAlpha = isMatch ? 1.0 : 0.16;
          }

          if (Math.abs(tileAlpha - lastAlpha) > 0.005) {
            ctx.globalAlpha = tileAlpha;
            lastAlpha = tileAlpha;
          }

          const hexSprite = track.hexSprite || hexSpriteCache.get(track.id);
          if (hexSprite) {
            ctx.drawImage(hexSprite, _sbx - spriteHalf, _sby - spriteHalf, spriteSize, spriteSize);
          } else {
            ctx.fillStyle = isBrightMode ? '#e6e6e6' : '#080808';
            ctx.fillRect(_sbx - placeholderHalf, _sby - placeholderHalf, placeholderSize, placeholderSize);
          }

          if (likedTrackIds.has(track.id)) {
            ctx.fillStyle = isBrightMode ? '#000000' : '#FFFFFF';
            ctx.fillRect(_sbx - 1.5, _sby - effHexRadius * 0.72, 3, 3);
          }
          continue;
        }

        // Preset: Chaos (organic jitter & rotation to tiles outside lens)
        let rotAngle = 0;
        let jitterX = 0;
        let jitterY = 0;
        if (currentPreset === 'chaos') {
          const chaosU = Math.min(1, Math.max(0, (_dist - fisheyeRadius * 0.3) / fisheyeRadius));
          if (chaosU > 0.05) {
            rotAngle = Math.sin(gridIndex * 12.9898 + now * 0.002) * (0.35 * chaosU);
            jitterX = Math.cos(gridIndex * 78.233 + now * 0.001) * (effHexRadius * 0.22 * chaosU);
            jitterY = Math.sin(gridIndex * 37.719 + now * 0.001) * (effHexRadius * 0.22 * chaosU);
          }
        }

        // Compute 6 unwarped pointy-top vertices starting from top vertex (-90°) moving clockwise
        const wv = new Array(6);
        let sumX = 0;
        let sumY = 0;

        for (let k = 0; k < 6; k++) {
          const rad = ((-90 + 60 * k) * Math.PI) / 180 + rotAngle;
          const rawX = _sbx + jitterX + effHexRadius * Math.cos(rad);
          const rawY = _sby + jitterY + effHexRadius * Math.sin(rad);

          // Continuous Monotonic Fisheye Vertex-Level Mapping
          const warped = warpPoint(rawX, rawY, cursorX, cursorY);
          let wx = warped.x;
          let wy = warped.y;

          // Replay Intro Radial Wave Swell
          if (isIntroActive) {
            const dCenter = Math.hypot(rawX - camCx, rawY - camCy);
            const waveDiff = Math.abs(dCenter - waveRadius);
            if (waveDiff < 140) {
              const waveVal = Math.cos((waveDiff / 140) * Math.PI * 0.5) * (1 - introElapsed / 2.2);
              const angleCenter = Math.atan2(rawY - camCy, rawX - camCx);
              wx += Math.cos(angleCenter) * (26 * waveVal);
              wy += Math.sin(angleCenter) * (26 * waveVal);
            }
          }

          wv[k] = { x: wx, y: wy };
          sumX += wx;
          sumY += wy;
        }

        // Warped centroid
        const wcx = sumX / 6;
        const wcy = sumY / 6;
        let neighborBreathe = 1.0;
        if (isNeighborOfPlaying && bassLevel > 0.005) {
          neighborBreathe = 1 + 0.03 * bassLevel;
        }

        const iv = new Array(6);
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        for (let k = 0; k < 6; k++) {
          const ix = wcx + (wv[k].x - wcx) * 0.90 * neighborBreathe;
          const iy = wcy + (wv[k].y - wcy) * 0.90 * neighborBreathe;
          iv[k] = { x: ix, y: iy };
          if (ix < minX) minX = ix;
          if (ix > maxX) maxX = ix;
          if (iy < minY) minY = iy;
          if (iy > maxY) maxY = iy;
        }

        visibleCount++;

        const approxRadius = Math.hypot(iv[0].x - wcx, iv[0].y - wcy);
        const scale = effHexRadius > 0 ? (approxRadius / (effHexRadius * 0.90)) : 1.0;
        const distToCursor = Math.hypot(wcx - cursorX, wcy - cursorY);

        const tileObj = {
          track,
          gridIndex,
          baseX: bx,
          baseY: by,
          curvedX: wcx,
          curvedY: wcy,
          scale,
          scaledRadius: approxRadius,
          iv,
          minX, maxX, minY, maxY,
          dist: distToCursor,
          rotAngle,
          isNeighborOfPlaying
        };

        renderList.push(tileObj);

        if (distToCursor < closestDistSq) {
          closestDistSq = distToCursor;
          closestTile = tileObj;
        }
      }
    }

    if (lastAlpha !== 1.0) {
      ctx.globalAlpha = 1.0;
    }

    visibleHexCount = visibleCount;
    currentRenderList = renderList;

    // Dynamically toggle native cursor: pointer when hovering over a clickable song hexagon
    if (isDragging) {
      if (canvas.style.cursor !== 'grabbing') {
        canvas.style.cursor = 'grabbing';
      }
    } else if (isMouseInside && closestTile && closestTile.track && closestDistSq <= (closestTile.scaledRadius + 6)) {
      if (canvas.style.cursor !== 'pointer') {
        canvas.style.cursor = 'pointer';
      }
    } else {
      if (canvas.style.cursor !== 'default') {
        canvas.style.cursor = 'default';
      }
    }

    // Depth Sorting
    renderList.sort((a, b) => a.scale - b.scale);

    // Render Honeycomb Tiles
    for (let i = 0; i < renderList.length; i++) {
      const tile = renderList[i];
      const iv = tile.iv;
      const cx = tile.curvedX;
      const cy = tile.curvedY;
      const r = tile.scaledRadius;

      // Language / Artist Constellation Filter Opacity
      const lang = (tile.track && tile.track.language) ? tile.track.language.toLowerCase() : 'hindi';
      let baseLangAlpha = langOpacities[lang] !== undefined ? langOpacities[lang] : 1.0;
      if (artistConstellationFilter && tile.track) {
        const tArtist = getPrimaryArtistKey(tile.track.artist);
        const tAlbum = (tile.track.album || '').toLowerCase();
        const isMatch = (tArtist && tArtist === artistConstellationFilter.artistKey) ||
                        (tAlbum && artistConstellationFilter.album && tAlbum === artistConstellationFilter.album);
        baseLangAlpha = isMatch ? 1.0 : 0.16;
      }

      // Preset: Depth (subtle elevated edge fill without expensive per-tile shadowBlur)
      if (currentPreset === 'depth' && tile.scale > 1.25) {
        ctx.save();
        ctx.globalAlpha = baseLangAlpha * 0.35;
        ctx.beginPath();
        ctx.moveTo(iv[0].x + 2, iv[0].y + 4);
        for (let j = 1; j < 6; j++) ctx.lineTo(iv[j].x + 2, iv[j].y + 4);
        ctx.closePath();
        ctx.fillStyle = isBrightMode ? 'rgba(0, 0, 0, 0.2)' : 'rgba(0, 0, 0, 0.7)';
        ctx.fill();
        ctx.restore();
      }

      ctx.save();
      // Apply language filter dimming (smoothly interpolating to 0.18 for non-matching languages)
      ctx.globalAlpha = (currentPreset === 'contours') ? (baseLangAlpha * 0.45) : baseLangAlpha;

      // Trace Inset Hexagon Path
      ctx.beginPath();
      ctx.moveTo(iv[0].x, iv[0].y);
      for (let j = 1; j < 6; j++) {
        ctx.lineTo(iv[j].x, iv[j].y);
      }
      ctx.closePath();

      ctx.clip();

      const bitmap = imageCache.get(tile.track.id);
      const imgW = tile.maxX - tile.minX;
      const imgH = tile.maxY - tile.minY;
      const imgSize = Math.max(imgW, imgH);
      const imgX = cx - imgSize / 2;
      const imgY = cy - imgSize / 2;

      if (bitmap) {
        ctx.drawImage(bitmap, imgX, imgY, imgSize, imgSize);
      } else {
        ctx.fillStyle = isBrightMode ? '#e6e6e6' : '#080808';
        ctx.fillRect(imgX, imgY, imgSize, imgSize);
      }

      // Subtle 3D Depth Shading on Curved Side Tiles:
      // Darken tiles slightly based on radial slope/compression away from the focal peak
      // (brightness 1.0 at center down to 0.78 on the steep curved walls) for rich 3D depth.
      const u = tile.dist / fisheyeRadius;
      const slope = (u * Math.exp(-0.5 * u * u)) / 0.60653;
      const darkenAlpha = 0.22 * Math.min(1.0, slope) * activeBulgeFactor;
      if (darkenAlpha > 0.005) {
        ctx.fillStyle = isBrightMode
          ? `rgba(0, 0, 0, ${(darkenAlpha * 0.6).toFixed(3)})`
          : `rgba(0, 0, 0, ${darkenAlpha.toFixed(3)})`;
        ctx.fillRect(imgX, imgY, imgSize, imgSize);
      }

      ctx.restore();

      // Preset: Contours (draw hexagonal wireframe outlines without per-tile shadowBlur)
      if (currentPreset === 'contours') {
        ctx.save();
        ctx.globalAlpha = baseLangAlpha;
        ctx.beginPath();
        ctx.moveTo(iv[0].x, iv[0].y);
        for (let j = 1; j < 6; j++) ctx.lineTo(iv[j].x, iv[j].y);
        ctx.closePath();
        ctx.strokeStyle = isBrightMode ? 'rgba(0, 0, 0, 0.7)' : 'rgba(255, 255, 255, 0.85)';
        ctx.lineWidth = 1.3;
        ctx.stroke();
        ctx.restore();
      } else if (tile.scale > 1.25) {
        // Subtle elevated edge definition
        ctx.save();
        ctx.globalAlpha = baseLangAlpha;
        ctx.beginPath();
        ctx.moveTo(iv[0].x, iv[0].y);
        for (let j = 1; j < 6; j++) ctx.lineTo(iv[j].x, iv[j].y);
        ctx.closePath();
        ctx.strokeStyle = isBrightMode ? 'rgba(0, 0, 0, 0.15)' : 'rgba(255, 255, 255, 0.2)';
        ctx.lineWidth = 1.0;
        ctx.stroke();
        ctx.restore();
      }

      // Toggle: Cell Seeds (display seed index number inside unmagnified cells)
      if (showCellSeeds && tile.scale < 1.4 && r >= 8) {
        ctx.save();
        ctx.globalAlpha = baseLangAlpha;
        ctx.font = '600 8.5px ui-monospace, SFMono-Regular, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = isBrightMode ? 'rgba(0, 0, 0, 0.65)' : 'rgba(255, 255, 255, 0.65)';
        ctx.fillText(`#${tile.gridIndex}`, cx, cy);
        ctx.restore();
      }

      // Liked Constellation: crisp 4px #FFFFFF dot near the top vertex of liked hexagons
      if (tile.track && likedTrackIds.has(tile.track.id) && iv && iv[0]) {
        const vx = iv[0].x;
        const vy = iv[0].y;
        const dx = cx - vx;
        const dy = cy - vy;
        const dLen = Math.hypot(dx, dy) || 1;
        const insetDist = Math.min(7, dLen * 0.25);
        const dotX = vx + (dx / dLen) * insetDist;
        const dotY = vy + (dy / dLen) * insetDist;

        ctx.save();
        ctx.globalAlpha = baseLangAlpha;
        ctx.beginPath();
        ctx.arc(dotX, dotY, 2.0, 0, Math.PI * 2);
        ctx.fillStyle = isBrightMode ? '#000000' : '#FFFFFF';
        ctx.fill();
        ctx.lineWidth = 1.0;
        ctx.strokeStyle = isBrightMode ? 'rgba(255, 255, 255, 0.8)' : 'rgba(0, 0, 0, 0.75)';
        ctx.stroke();
        ctx.restore();
      }

      // Audio-Reactive Neighbor Ripple: secondary pulse border highlight to 6 immediate neighbors
      if (tile.isNeighborOfPlaying && isPlaying && bassLevel > 0.005) {
        ctx.save();
        ctx.globalAlpha = baseLangAlpha;
        ctx.beginPath();
        ctx.moveTo(iv[0].x, iv[0].y);
        for (let j = 1; j < 6; j++) ctx.lineTo(iv[j].x, iv[j].y);
        ctx.closePath();
        const rippleAlpha = (0.08 * bassLevel).toFixed(4);
        ctx.strokeStyle = isBrightMode
          ? `rgba(0, 0, 0, ${rippleAlpha})`
          : `rgba(255, 255, 255, ${rippleAlpha})`;
        ctx.lineWidth = 1.8;
        ctx.stroke();
        ctx.restore();
      }
    }

    // Expanding Translucent White Ring Shockwaves (Right-Click Artist Constellation)
    if (shockwaves.length > 0) {
      const remainingWaves = [];
      for (let i = 0; i < shockwaves.length; i++) {
        const sw = shockwaves[i];
        const elapsed = (now - sw.startTime) / 750;
        if (elapsed >= 1.0) continue;
        const easeOut = 1 - Math.pow(1 - elapsed, 3);
        const swRadius = 12 + sw.maxRadius * easeOut;
        const swAlpha = (1 - elapsed) * 0.65;

        ctx.save();
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, swRadius, 0, Math.PI * 2);
        ctx.strokeStyle = isBrightMode
          ? `rgba(0, 0, 0, ${swAlpha.toFixed(3)})`
          : `rgba(255, 255, 255, ${swAlpha.toFixed(3)})`;
        ctx.lineWidth = 2.5 * (1 - elapsed) + 1;
        ctx.stroke();
        ctx.restore();
        remainingWaves.push(sw);
      }
      shockwaves = remainingWaves;
    }

    // Preset: Depth (outer vignette darkening around the fisheye bulge)
    if (currentPreset === 'depth' && activeBulgeFactor > 0.3) {
      const vignette = ctx.createRadialGradient(
        cursorX, cursorY, fisheyeRadius * 0.65,
        cursorX, cursorY, fisheyeRadius * 1.35
      );
      if (isBrightMode) {
        vignette.addColorStop(0, 'rgba(255, 255, 255, 0)');
        vignette.addColorStop(0.5, 'rgba(0, 0, 0, 0.12)');
        vignette.addColorStop(1, 'rgba(255, 255, 255, 0)');
      } else {
        vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
        vignette.addColorStop(0.5, 'rgba(0, 0, 0, 0.55)');
        vignette.addColorStop(1, 'rgba(0, 0, 0, 0)');
      }
      ctx.fillStyle = vignette;
      ctx.fillRect(0, 0, viewW, viewH);
    }

    // --- Luminous Hexagonal Border & Outer Aura for Hovered Song Hexagon ---
    const dtGlow = Math.min(50, Math.max(1, now - lastGlowFrameTime));
    lastGlowFrameTime = now;
    const glowStep = dtGlow / 120; // Interpolate over ~120ms

    const isHoverActive = (isMouseInside || isAutoFocusing) && closestTile && closestTile.track && (closestDistSq <= (closestTile.scaledRadius + 6) || isAutoFocusing);
    const activeHoverTile = isHoverActive ? closestTile : null;

    if (activeHoverTile) {
      if (activeHoverTile.gridIndex !== lastHoveredGridIndex) {
        if (hoverGlow > 0.05 && lastHoveredTile) {
          prevGlowTile = lastHoveredTile;
          prevHoverGlow = hoverGlow;
        }
        lastHoveredGridIndex = activeHoverTile.gridIndex;
        lastHoveredTile = activeHoverTile;
        hoverGlow = 0;
      } else {
        lastHoveredTile = activeHoverTile;
      }
      // Interpolate hoverGlow from 0 to 1 over ~120ms
      hoverGlow = Math.min(1.0, hoverGlow + glowStep);
    } else {
      if (lastHoveredGridIndex !== -1) {
        if (hoverGlow > 0.05 && lastHoveredTile) {
          prevGlowTile = lastHoveredTile;
          prevHoverGlow = hoverGlow;
        }
        lastHoveredGridIndex = -1;
        lastHoveredTile = null;
      }
      hoverGlow = Math.max(0.0, hoverGlow - glowStep);
    }

    if (prevHoverGlow > 0) {
      prevHoverGlow = Math.max(0.0, prevHoverGlow - glowStep);
      if (prevHoverGlow <= 0.005) {
        prevGlowTile = null;
      }
    }

    // Redraw currently hovered hexagon 6-vertex path on top so glow is never clipped or overlapped
    if (prevHoverGlow > 0.005 && prevGlowTile) {
      let livePrev = null;
      for (let i = 0; i < renderList.length; i++) {
        if (renderList[i].gridIndex === prevGlowTile.gridIndex) {
          livePrev = renderList[i];
          break;
        }
      }
      drawHoverGlow(ctx, livePrev || prevGlowTile, prevHoverGlow);
    }

    if (hoverGlow > 0.005 && lastHoveredTile) {
      const isAlreadyPlayingGlow = (isPlaying && currentPlayingTrack && lastHoveredTile.track && lastHoveredTile.track.id === currentPlayingTrack.id);
      if (!isAlreadyPlayingGlow) {
        drawHoverGlow(ctx, lastHoveredTile, hoverGlow, false);
      }
    }

    // Render bold, high-contrast hexagonal perimeter progress line and audio-reactive glow on active playing tile
    if (currentPlayingTrack && isPlaying) {
      let playingTile = null;
      if (closestTile && closestTile.track && closestTile.track.id === currentPlayingTrack.id && (isMouseInside || isAutoFocusing) && activeBulgeFactor > 0.3) {
        playingTile = closestTile;
      } else {
        let minD = Infinity;
        for (let i = 0; i < currentRenderList.length; i++) {
          const t = currentRenderList[i];
          if (t.track.id === currentPlayingTrack.id) {
            const d = Math.hypot(t.curvedX - cursorX, t.curvedY - cursorY);
            if (d < minD) {
              minD = d;
              playingTile = t;
            }
          }
        }
      }

      if (playingTile && playingTile.iv) {
        // Audio-Reactive Glow: modulate active hexagon's luminous outer glow (shadowBlur 16..38, lineWidth 3.5..5.5) in real time with bassLevel
        drawHoverGlow(ctx, playingTile, 1.0, true);
        drawHexagonalPerimeterProgress(
          ctx,
          playingTile.iv,
          audioProgress
        );
      }
    }

    // Center Magnified Hexagon Overlay & Caption
    centerTileInfo = closestTile;
    if (closestTile && (isMouseInside || isAutoFocusing) && activeBulgeFactor > 0.3) {
      currentCenterTrack = closestTile.track;
      const centerTrack = closestTile.track;
      const isCurrentPlaying = (currentPlayingTrack && currentPlayingTrack.id === centerTrack.id && isPlaying);

      const cx = closestTile.curvedX;
      const cy = closestTile.curvedY;
      const r = closestTile.scaledRadius;

      // Play/Pause button over magnified hexagon: 34px × 34px circle (14px icon) leaving artwork visible
      ctx.save();
      const badgeX = cx;
      const badgeY = cy;
      const badgeRadius = 17;
      ctx.fillStyle = isBrightMode ? 'rgba(255, 255, 255, 0.9)' : 'rgba(0, 0, 0, 0.85)';
      ctx.beginPath();
      ctx.arc(badgeX, badgeY, badgeRadius, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = isBrightMode ? 'rgba(0, 0, 0, 0.35)' : 'rgba(255, 255, 255, 0.35)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Crisp #FFFFFF 14px play/pause icon fill
      ctx.fillStyle = isBrightMode ? '#000000' : '#ffffff';
      if (isCurrentPlaying) {
        ctx.fillRect(badgeX - 4.5, badgeY - 7, 2.8, 14);
        ctx.fillRect(badgeX + 1.7, badgeY - 7, 2.8, 14);
      } else {
        ctx.beginPath();
        ctx.moveTo(badgeX - 4, badgeY - 7);
        ctx.lineTo(badgeX + 7, badgeY);
        ctx.lineTo(badgeX - 4, badgeY + 7);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // Smooth Caption Crossfade
      if (lastCaptionTrack !== centerTrack) {
        captionOpacity += (1 - captionOpacity) * CAPTION_FADE_SPEED;
        if (captionOpacity > 0.98) {
          lastCaptionTrack = centerTrack;
        }
      } else {
        captionOpacity = Math.min(1, captionOpacity + 0.1);
      }

      // Legible Floating Song Caption Pill
      // Container: background: rgba(0, 0, 0, 0.9), border: 1px solid rgba(255, 255, 255, 0.25), padding: 6px 14px, border-radius: 999px
      // #FFFFFF bold text for song title, #B3B3B3 for artist name
      const captionY = cy + r + 30;
      let titleText = centerTrack.title || 'Unknown Title';
      let artistText = centerTrack.artist || 'Unknown Artist';
      if (titleText.length > 36) titleText = titleText.slice(0, 34) + '...';
      if (artistText.length > 28) artistText = artistText.slice(0, 26) + '...';

      ctx.save();
      ctx.globalAlpha = captionOpacity * activeBulgeFactor;

      ctx.font = '700 13px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      const titleW = ctx.measureText(titleText).width;
      ctx.font = '400 12.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      const sepW = ctx.measureText('  —  ').width;
      const artistW = ctx.measureText(artistText).width;
      const indicatorPadding = isCurrentPlaying ? 16 : 0;
      const contentW = titleW + sepW + artistW + indicatorPadding;

      const pillPadX = 14;
      const pillHeight = 32;
      const pillWidth = Math.min(viewW - 32, contentW + pillPadX * 2);

      // High-contrast pill container
      ctx.fillStyle = isBrightMode ? 'rgba(255, 255, 255, 0.94)' : 'rgba(0, 0, 0, 0.9)';
      drawRoundedRect(ctx, cx - pillWidth / 2, captionY - pillHeight / 2, pillWidth, pillHeight, 999);
      ctx.fill();

      ctx.strokeStyle = isBrightMode ? 'rgba(0, 0, 0, 0.25)' : 'rgba(255, 255, 255, 0.25)';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Render text elements inside pill
      let startX = cx - contentW / 2;
      if (isCurrentPlaying) {
        const miniX = startX + 5;
        const miniY = captionY;
        ctx.beginPath();
        ctx.arc(miniX, miniY, 4.5, -Math.PI / 2, -Math.PI / 2 + audioProgress * Math.PI * 2);
        ctx.strokeStyle = isBrightMode ? '#000000' : '#ffffff';
        ctx.lineWidth = 1.6;
        ctx.stroke();
        startX += indicatorPadding;
      }

      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';

      // 1. #FFFFFF bold song title
      ctx.font = '700 13px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.fillStyle = isBrightMode ? '#000000' : '#FFFFFF';
      ctx.fillText(titleText, startX, captionY);
      startX += titleW;

      // 2. Separator
      ctx.font = '400 12.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.fillStyle = isBrightMode ? '#666666' : '#777777';
      ctx.fillText('  —  ', startX, captionY);
      startX += sepW;

      // 3. #B3B3B3 artist name
      ctx.font = '400 12.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.fillStyle = isBrightMode ? '#444444' : '#B3B3B3';
      ctx.fillText(artistText, startX, captionY);

      ctx.restore();
    } else {
      captionOpacity = Math.max(0, captionOpacity - 0.15);
    }

    // Sync floating Song Detail HUD
    syncSongDetailHud();

    // Render Mini-Map Constellation Radar
    drawMiniRadar(now);

    requestAnimationFrame(renderFrame);
  }

  // --- Frosted-Glass Constellation Mini-Map Radar ---
  function drawMiniRadar(now) {
    if (!miniRadar || !miniRadarCtx || cols <= 0 || rows <= 0) return;
    const rw = miniRadar.width;
    const rh = miniRadar.height;
    miniRadarCtx.clearRect(0, 0, rw, rh);

    const worldW = Math.max(1, cols * hexDx);
    const worldH = Math.max(1, rows * hexDy);
    const toRadarX = (wx) => ((wx - gridOffsetX) / worldW) * rw;
    const toRadarY = (wy) => ((wy - gridOffsetY) / worldH) * rh;

    // 1. Subtle outline of current viewport bounds
    const tl = screenToWorld(0, 0);
    const br = screenToWorld(viewW, viewH);
    const vx = toRadarX(tl.x);
    const vy = toRadarY(tl.y);
    const vw = Math.max(4, toRadarX(br.x) - vx);
    const vh = Math.max(4, toRadarY(br.y) - vy);

    miniRadarCtx.save();
    miniRadarCtx.strokeStyle = isBrightMode ? 'rgba(0, 0, 0, 0.45)' : 'rgba(255, 255, 255, 0.45)';
    miniRadarCtx.lineWidth = 1;
    miniRadarCtx.strokeRect(vx, vy, vw, vh);

    // 2. Tiny #FFFFFF dots for liked songs
    if (likedTrackIds.size > 0 && sortedCenterCells.length > 0) {
      miniRadarCtx.fillStyle = isBrightMode ? '#000000' : '#FFFFFF';
      for (let i = 0; i < sortedCenterCells.length; i++) {
        const c = sortedCenterCells[i];
        const tIdx = (gridTrackMap && gridTrackMap.length > c.gridIndex)
          ? gridTrackMap[c.gridIndex]
          : (c.gridIndex % tracks.length);
        const trk = tracks[tIdx];
        if (trk && likedTrackIds.has(trk.id)) {
          miniRadarCtx.beginPath();
          miniRadarCtx.arc(toRadarX(c.baseX), toRadarY(c.baseY), 1.4, 0, Math.PI * 2);
          miniRadarCtx.fill();
        }
      }
    }

    // 3. Pulsing center dot for the active track
    let activeBaseX = currentPlayingBaseX;
    let activeBaseY = currentPlayingBaseY;
    if ((activeBaseX === null || activeBaseY === null) && sortedCenterCells.length > 0) {
      activeBaseX = sortedCenterCells[0].baseX;
      activeBaseY = sortedCenterCells[0].baseY;
    }
    if (activeBaseX !== null && activeBaseY !== null) {
      const pulse = 0.5 + 0.5 * Math.sin(now * 0.008);
      const ax = toRadarX(activeBaseX);
      const ay = toRadarY(activeBaseY);
      miniRadarCtx.beginPath();
      miniRadarCtx.arc(ax, ay, 2.0 + pulse * 1.5, 0, Math.PI * 2);
      miniRadarCtx.fillStyle = isBrightMode ? '#000000' : '#FFFFFF';
      miniRadarCtx.fill();
    }
    miniRadarCtx.restore();
  }

  // --- Smooth Song Detail HUD Sync ---
  function syncSongDetailHud() {
    if (!songDetailHud) return;

    // Focused hexagon on hover, or keep currently playing song pinned when cursor leaves canvas
    let activeTrack = null;
    if ((isMouseInside || isAutoFocusing) && currentCenterTrack && activeBulgeFactor > 0.25) {
      activeTrack = currentCenterTrack;
    } else if (currentPlayingTrack) {
      activeTrack = currentPlayingTrack;
    }

    if (!activeTrack) {
      songDetailHud.classList.remove('active');
      lastHudTrackId = null;
      return;
    }

    // When the track identity changes, smoothly update text & tag pills
    if (activeTrack.id !== lastHudTrackId) {
      lastHudTrackId = activeTrack.id;

      // Line 1: Subtitle / Album & Artist (Album Name — Artist)
      const albumName = activeTrack.album || `${activeTrack.title} - Single`;
      const artistName = activeTrack.artist || 'Unknown Artist';
      if (hudSubtitle) {
        hudSubtitle.textContent = `${albumName} — ${artistName}`;
      }

      // Line 2: Hero Title + Year
      if (hudTitle) {
        hudTitle.textContent = activeTrack.title || 'Unknown Title';
      }
      if (hudYear) {
        hudYear.textContent = `(${activeTrack.year || '2025'})`;
      }

      // Line 3: Pill Badges (2-3 concise pill tags: genre, language/format, duration)
      if (hudTags) {
        const tags = Array.isArray(activeTrack.tags) && activeTrack.tags.length > 0
          ? activeTrack.tags
          : ['Bollywood', 'Hindi', '3:30'];
        hudTags.innerHTML = tags.map(tag => `<span class="hud-tag">${tag}</span>`).join('');
      }

      songDetailHud.classList.add('active');
    } else {
      if (!songDetailHud.classList.contains('active')) {
        songDetailHud.classList.add('active');
      }
    }

    if (hudLikedHeart) {
      hudLikedHeart.classList.toggle('active', likedTrackIds.has(activeTrack.id));
    }

    if (hudQueueBadge) {
      if (playQueue.length > 0) {
        const queuedIdx = playQueue.findIndex(q => q.track && q.track.id === activeTrack.id);
        hudQueueBadge.textContent = queuedIdx >= 0
          ? `Queued (#${queuedIdx + 1})`
          : `Queued (#${playQueue.length})`;
        hudQueueBadge.classList.add('active');
      } else {
        hudQueueBadge.classList.remove('active');
      }
    }

    // Line 4: Circular Ring Gauge
    // Display {popularity}% centered inside. When actively playing, smoothly animate ring to reflect live track playback progress (0%–100%)
    if (hudRingBar && hudRingNum) {
      const isThisTrackPlaying = (currentPlayingTrack && currentPlayingTrack.id === activeTrack.id && isPlaying);
      if (isThisTrackPlaying) {
        const liveProgress = Math.min(1, Math.max(0, audioProgress));
        const livePct = Math.round(liveProgress * 100);
        const strokeOffset = RING_CIRCUMFERENCE * (1 - liveProgress);
        hudRingBar.style.strokeDashoffset = strokeOffset;
        hudRingNum.textContent = livePct;
      } else {
        const popScore = typeof activeTrack.popularity === 'number' ? activeTrack.popularity : 74;
        const strokeOffset = RING_CIRCUMFERENCE * (1 - popScore / 100);
        hudRingBar.style.strokeDashoffset = strokeOffset;
        hudRingNum.textContent = popScore;
      }
    }
  }

  // --- Interaction Event Handlers ---
  function onPointerMove(e) {
    if (isPointerDown) {
      const dragDist = Math.hypot(e.clientX - dragStartX, e.clientY - dragStartY);
      if (dragDist >= 6) {
        isDragging = true;
        suppressNextClick = true;
        isAutoFocusing = false;
      }
      if (isDragging) {
        const dx = e.clientX - lastDragX;
        const dy = e.clientY - lastDragY;
        panX += dx;
        panY += dy;
        panVelX = dx * 0.85;
        panVelY = dy * 0.85;
        lastDragX = e.clientX;
        lastDragY = e.clientY;
        if (canvas.style.cursor !== 'grabbing') {
          canvas.style.cursor = 'grabbing';
        }
      }
    }

    const moveDist = Math.hypot(e.clientX - lastPhysicalPointerX, e.clientY - lastPhysicalPointerY);

    if (isAutoFocusing) {
      if (moveDist > 4) {
        isAutoFocusing = false;
        lastPhysicalPointerX = e.clientX;
        lastPhysicalPointerY = e.clientY;
        pointerX = e.clientX;
        pointerY = e.clientY;
        targetX = e.clientX;
        targetY = e.clientY;
        lensX = e.clientX;
        lensY = e.clientY;
        cursorX = e.clientX;
        cursorY = e.clientY;
        isMouseInside = true;
      }
    } else {
      lastPhysicalPointerX = e.clientX;
      lastPhysicalPointerY = e.clientY;
      pointerX = e.clientX;
      pointerY = e.clientY;
      targetX = e.clientX;
      targetY = e.clientY;
      lensX = e.clientX;
      lensY = e.clientY;
      cursorX = e.clientX;
      cursorY = e.clientY;
      isMouseInside = true;
    }
  }

  function onPointerLeave() {
    isMouseInside = false;
    if (!isAutoFocusing && canvas.style.cursor !== 'default') {
      canvas.style.cursor = 'default';
    }
  }

  let lastTrackActionTime = 0;

  function onCanvasInteraction(e) {
    if (e.button !== undefined && e.button !== 0) return;

    const now = performance.now();
    if (now - lastTrackActionTime < 150) return;
    lastTrackActionTime = now;

    isAutoFocusing = false;
    lastPhysicalPointerX = e.clientX;
    lastPhysicalPointerY = e.clientY;
    pointerX = e.clientX;
    pointerY = e.clientY;

    if (searchContainer.classList.contains('active')) {
      searchContainer.classList.remove('active');
      closeAutocomplete();
    }

    const clickX = e.clientX;
    const clickY = e.clientY;

    // Shift + Click Up-Next Queue for Auto-DJ
    if (e.shiftKey) {
      let targetTile = null;
      let minQDist = Infinity;
      for (let i = currentRenderList.length - 1; i >= 0; i--) {
        const tile = currentRenderList[i];
        const d = Math.hypot(clickX - tile.curvedX, clickY - tile.curvedY);
        if (d <= (tile.scaledRadius + 8) && d < minQDist) {
          minQDist = d;
          targetTile = tile;
        }
      }
      if (!targetTile && centerTileInfo && centerTileInfo.track) {
        targetTile = centerTileInfo;
      }
      if (targetTile && targetTile.track) {
        playQueue.push({
          cell: {
            gridIndex: targetTile.gridIndex,
            baseX: targetTile.baseX,
            baseY: targetTile.baseY
          },
          track: targetTile.track
        });
        syncSongDetailHud();
        showToast(`Queued (#${playQueue.length}): ${targetTile.track.title}`);
      }
      return;
    }

    targetX = clickX;
    targetY = clickY;
    cursorX = clickX;
    cursorY = clickY;
    lensX = clickX;
    lensY = clickY;

    // Interactive 6-Edge Hexagonal Scrubbing:
    // Clicking near the outer border (0.72 * radius to 1.15 * radius) of the currently playing hexagon seeks to that angle
    if (currentPlayingTrack) {
      let playingTile = null;
      if (centerTileInfo && centerTileInfo.track && centerTileInfo.track.id === currentPlayingTrack.id) {
        playingTile = centerTileInfo;
      } else {
        for (let i = currentRenderList.length - 1; i >= 0; i--) {
          if (currentRenderList[i].track && currentRenderList[i].track.id === currentPlayingTrack.id) {
            playingTile = currentRenderList[i];
            break;
          }
        }
      }

      if (playingTile) {
        const distFromPlayCenter = Math.hypot(clickX - playingTile.curvedX, clickY - playingTile.curvedY);
        const r = playingTile.scaledRadius;
        if (distFromPlayCenter >= 0.72 * r && distFromPlayCenter <= 1.15 * r) {
          const rawAngle = Math.atan2(clickY - playingTile.curvedY, clickX - playingTile.curvedX);
          let cwAngle = rawAngle + Math.PI / 2;
          if (cwAngle < 0) cwAngle += Math.PI * 2;
          const scrubProgress = Math.min(1.0, Math.max(0.0, cwAngle / (Math.PI * 2)));

          if (isYtActive && ytPlayer && ytPlayerReady) {
            try {
              const dur = ytPlayer.getDuration ? ytPlayer.getDuration() : 0;
              if (dur > 0) {
                ytPlayer.seekTo(scrubProgress * dur, true);
                audioProgress = scrubProgress;
                showToast(`Seek: ${Math.round(scrubProgress * 100)}%`);
              }
            } catch (err) { }
          } else if (audioElement) {
            const dur = audioElement.duration;
            if (dur && isFinite(dur) && dur > 0) {
              audioElement.currentTime = scrubProgress * dur;
              audioProgress = scrubProgress;
              showToast(`Seek: ${Math.round(scrubProgress * 100)}%`);
            }
          }
          return;
        }
      }
    }

    if (centerTileInfo && centerTileInfo.track) {
      const cx = centerTileInfo.curvedX;
      const cy = centerTileInfo.curvedY;
      const hitRadius = centerTileInfo.scaledRadius + 14;
      const distToCenter = Math.hypot(clickX - cx, clickY - cy);
      if (distToCenter <= hitRadius) {
        playTrack(centerTileInfo.track);
        return;
      }
    }

    let clickedTile = null;
    let minD = Infinity;
    for (let i = currentRenderList.length - 1; i >= 0; i--) {
      const tile = currentRenderList[i];
      const d = Math.hypot(clickX - tile.curvedX, clickY - tile.curvedY);
      if (d <= (tile.scaledRadius + 6) && d < minD) {
        minD = d;
        clickedTile = tile;
      }
    }

    if (clickedTile && clickedTile.track) {
      playTrack(clickedTile.track);
    } else if (centerTileInfo && centerTileInfo.track) {
      playTrack(centerTileInfo.track);
    }
  }

  // --- Instant Local Honeycomb Grid Match ---
  function findMatchingGridCell(query) {
    if (!query || !tracks || tracks.length === 0 || sortedCenterCells.length === 0) return null;
    const q = query.trim().toLowerCase();
    if (!q) return null;

    // Search cells prioritized by proximity to screen center (so matched cell is as visible as possible)
    for (let i = 0; i < sortedCenterCells.length; i++) {
      const cell = sortedCenterCells[i];
      // Prioritize cells visible in viewport bounds
      if (cell.baseX < -hexRadius * 2 || cell.baseX > viewW + hexRadius * 2 ||
          cell.baseY < -hexRadius * 2 || cell.baseY > viewH + hexRadius * 2) {
        continue;
      }

      const trackIdx = (gridTrackMap && gridTrackMap.length > cell.gridIndex)
        ? gridTrackMap[cell.gridIndex]
        : (cell.gridIndex % tracks.length);
      const track = tracks[trackIdx];
      if (!track) continue;

      const title = (track.title || '').toLowerCase();
      const artist = (track.artist || '').toLowerCase();
      const album = (track.album || '').toLowerCase();

      if (title.includes(q) || artist.includes(q) || album.includes(q)) {
        return {
          cell,
          track,
          baseX: cell.baseX,
          baseY: cell.baseY,
          gridIndex: cell.gridIndex
        };
      }
    }

    // Secondary pass: if not found inside current on-screen viewport, check any cell in the grid
    for (let i = 0; i < sortedCenterCells.length; i++) {
      const cell = sortedCenterCells[i];
      const trackIdx = (gridTrackMap && gridTrackMap.length > cell.gridIndex)
        ? gridTrackMap[cell.gridIndex]
        : (cell.gridIndex % tracks.length);
      const track = tracks[trackIdx];
      if (!track) continue;

      const title = (track.title || '').toLowerCase();
      const artist = (track.artist || '').toLowerCase();
      const album = (track.album || '').toLowerCase();

      if (title.includes(q) || artist.includes(q) || album.includes(q)) {
        return {
          cell,
          track,
          baseX: cell.baseX,
          baseY: cell.baseY,
          gridIndex: cell.gridIndex
        };
      }
    }

    return null;
  }

  // --- Smooth Lens Auto-Focus with Grid Match & API Fallback ---
  async function performSearchFocus(query, shouldCloseOnMatch = false) {
    if (!query || !query.trim()) {
      isAutoFocusing = false;
      return;
    }

    const q = query.trim();
    const match = findMatchingGridCell(q);

    if (match) {
      targetLensX = match.baseX;
      targetLensY = match.baseY;
      isAutoFocusing = true;

      // Highlight that hexagon with the luminous white glow
      lastHoveredGridIndex = match.gridIndex;
      hoverGlow = 1.0;

      // Update bottom-left song details HUD
      currentCenterTrack = match.track;
      syncSongDetailHud();

      // Optionally auto-play its preview
      playTrack(match.track);

      showToast(`Found: ${match.track.title}`);

      if (shouldCloseOnMatch) {
        searchContainer.classList.remove('active');
        searchInput.blur();
      }
      return;
    }

    // If no cell matches in the current grid, fetch /api/tracks?q={query}
    try {
      showToast(`Searching online: "${q}"...`);
      const res = await fetch(`/api/tracks?q=${encodeURIComponent(q)}`);
      if (res.ok) {
        const results = await res.json();
        if (Array.isArray(results) && results.length > 0) {
          const topResult = results[0];

          if (sortedCenterCells.length > 0) {
            const centerCell = sortedCenterCells[0];

            // Place top result right at the center hexagon of the viewport
            tracks = [topResult, ...tracks.filter(t => t.id !== topResult.id)];
            if (gridTrackMap && gridTrackMap.length > centerCell.gridIndex) {
              gridTrackMap[centerCell.gridIndex] = 0;
            }

            // Preload its album cover
            preloadTrackBitmap(topResult);

            // Glide lensX, lensY straight onto it
            targetLensX = centerCell.baseX;
            targetLensY = centerCell.baseY;
            isAutoFocusing = true;

            // Highlight with luminous glow
            lastHoveredGridIndex = centerCell.gridIndex;
            hoverGlow = 1.0;

            // Update bottom-left song details HUD
            currentCenterTrack = topResult;
            syncSongDetailHud();

            // Auto-play preview
            playTrack(topResult);

            showToast(`Found: ${topResult.title}`);

            if (shouldCloseOnMatch) {
              searchContainer.classList.remove('active');
              searchInput.blur();
            }
            return;
          }
        }
      }
      showToast(`No matches found for "${q}"`);
    } catch (err) {
      console.warn('API search fallback failed:', err);
      showToast(`Search failed for "${q}"`);
    }
  }

  // --- Search UI, Frosted-Glass Autocomplete & Actions ---
  let autocompleteItems = [];
  let autocompleteSelectedIndex = -1;

  function closeAutocomplete() {
    if (searchAutocomplete) {
      searchAutocomplete.classList.remove('open');
      searchAutocomplete.innerHTML = '';
    }
    autocompleteItems = [];
    autocompleteSelectedIndex = -1;
  }

  function updateAutocompleteSelection() {
    if (!searchAutocomplete) return;
    const rows = searchAutocomplete.querySelectorAll('.autocomplete-item');
    rows.forEach((row, idx) => {
      row.classList.toggle('selected', idx === autocompleteSelectedIndex);
    });
    if (autocompleteSelectedIndex >= 0 && rows[autocompleteSelectedIndex]) {
      rows[autocompleteSelectedIndex].scrollIntoView({ block: 'nearest' });
    }
  }

  function selectAutocompleteTrack(track) {
    if (!track) return;
    closeAutocomplete();
    searchContainer.classList.remove('active');
    searchInput.blur();

    // Locate track cell in current grid or place on center cell
    let targetCell = null;
    for (let i = 0; i < sortedCenterCells.length; i++) {
      const cell = sortedCenterCells[i];
      const trackIdx = (gridTrackMap && gridTrackMap.length > cell.gridIndex)
        ? gridTrackMap[cell.gridIndex]
        : (cell.gridIndex % tracks.length);
      if (tracks[trackIdx] && tracks[trackIdx].id === track.id) {
        targetCell = cell;
        break;
      }
    }

    if (!targetCell && sortedCenterCells.length > 0) {
      targetCell = sortedCenterCells[0];
      const existingIdx = tracks.findIndex(t => t.id === track.id);
      if (existingIdx >= 0 && gridTrackMap && gridTrackMap.length > targetCell.gridIndex) {
        gridTrackMap[targetCell.gridIndex] = existingIdx;
      }
    }

    if (targetCell) {
      const pos = worldToScreen(targetCell.baseX, targetCell.baseY);
      targetLensX = pos.x;
      targetLensY = pos.y;
      isAutoFocusing = true;
      isMouseInside = true;
      lastHoveredGridIndex = targetCell.gridIndex;
      hoverGlow = 1.0;
    }

    currentCenterTrack = track;
    syncSongDetailHud();
    if (audioElement) {
      audioElement.muted = isMuted;
      audioElement.volume = isMuted ? 0 : 1.0;
    }
    playTrack(track);
    showToast(`Found: ${track.title}`);
  }

  function renderAutocomplete(query) {
    if (!searchAutocomplete) return;
    const q = (query || '').trim().toLowerCase();
    if (!q || !tracks || tracks.length === 0) {
      closeAutocomplete();
      return;
    }

    const matches = [];
    for (let i = 0; i < tracks.length && matches.length < 6; i++) {
      const t = tracks[i];
      if (!t) continue;
      const title = (t.title || '').toLowerCase();
      const artist = (t.artist || '').toLowerCase();
      const album = (t.album || '').toLowerCase();
      if (title.includes(q) || artist.includes(q) || album.includes(q)) {
        matches.push(t);
      }
    }

    if (matches.length === 0) {
      closeAutocomplete();
      return;
    }

    autocompleteItems = matches;
    autocompleteSelectedIndex = -1;
    searchAutocomplete.innerHTML = '';

    matches.forEach((trk) => {
      const itemEl = document.createElement('div');
      itemEl.className = 'autocomplete-item';

      const thumb = document.createElement('img');
      thumb.className = 'autocomplete-thumb';
      thumb.src = trk.cover_medium || trk.cover || '';
      thumb.alt = '';

      const info = document.createElement('div');
      info.className = 'autocomplete-info';

      const titleEl = document.createElement('div');
      titleEl.className = 'autocomplete-title';
      titleEl.textContent = trk.title || 'Unknown';

      const artistEl = document.createElement('div');
      artistEl.className = 'autocomplete-artist';
      artistEl.textContent = trk.artist || 'Unknown Artist';

      info.appendChild(titleEl);
      info.appendChild(artistEl);

      const langEl = document.createElement('span');
      langEl.className = 'autocomplete-lang';
      langEl.textContent = trk.language || 'Hindi';

      itemEl.appendChild(thumb);
      itemEl.appendChild(info);
      itemEl.appendChild(langEl);

      itemEl.onmousedown = (e) => {
        e.preventDefault();
        e.stopPropagation();
        selectAutocompleteTrack(trk);
      };

      searchAutocomplete.appendChild(itemEl);
    });

    searchAutocomplete.classList.add('open');
  }

  searchToggleBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const isActive = searchContainer.classList.toggle('active');
    if (isActive) {
      searchInput.focus();
      if (searchInput.value.trim()) {
        renderAutocomplete(searchInput.value);
      }
    } else {
      closeAutocomplete();
      searchInput.blur();
    }
  });

  searchInput.addEventListener('input', () => {
    const query = searchInput.value.trim();
    searchClearBtn.style.display = query ? 'block' : 'none';
    renderAutocomplete(query);

    if (searchTimer) clearTimeout(searchTimer);
    if (!query) {
      isAutoFocusing = false;
      return;
    }

    searchTimer = setTimeout(() => {
      performSearchFocus(query, false);
    }, 250);
  });

  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      if (autocompleteItems.length > 0) {
        e.preventDefault();
        autocompleteSelectedIndex = (autocompleteSelectedIndex + 1) % autocompleteItems.length;
        updateAutocompleteSelection();
      }
    } else if (e.key === 'ArrowUp') {
      if (autocompleteItems.length > 0) {
        e.preventDefault();
        autocompleteSelectedIndex = autocompleteSelectedIndex <= 0
          ? autocompleteItems.length - 1
          : autocompleteSelectedIndex - 1;
        updateAutocompleteSelection();
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (searchTimer) clearTimeout(searchTimer);
      if (autocompleteSelectedIndex >= 0 && autocompleteItems[autocompleteSelectedIndex]) {
        selectAutocompleteTrack(autocompleteItems[autocompleteSelectedIndex]);
        return;
      }
      const query = searchInput.value.trim();
      closeAutocomplete();
      if (query) {
        performSearchFocus(query, true);
      }
    } else if (e.key === 'Escape') {
      closeAutocomplete();
      searchContainer.classList.remove('active');
      searchInput.blur();
    }
  });

  searchClearBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    searchInput.value = '';
    searchClearBtn.style.display = 'none';
    closeAutocomplete();
    searchInput.focus();
    isAutoFocusing = false;
    showToast('Search cleared');
  });

  if (resetIndianMixBtn) {
    resetIndianMixBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      searchInput.value = '';
      searchClearBtn.style.display = 'none';
      isAutoFocusing = false;
      artistConstellationFilter = null;
      loadTracks('');
      showToast('Restored 400+ Indian Mix');
    });
  }

  // --- Shuffle Button ---
  shuffleBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    shuffleGrid();
  });

  // --- Shareable Deep-Link Copy Button ---
  let copiedBadgeTimer = null;
  if (hudShareBtn) {
    hudShareBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const targetTrack = currentCenterTrack || currentPlayingTrack;
      if (!targetTrack || !targetTrack.title) return;
      const shareUrl = `${window.location.origin}/?song=${encodeURIComponent(targetTrack.title)}`;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(shareUrl).catch(() => { });
      }
      if (hudCopiedBadge) {
        hudCopiedBadge.classList.add('show');
        if (copiedBadgeTimer) clearTimeout(copiedBadgeTimer);
        copiedBadgeTimer = setTimeout(() => {
          hudCopiedBadge.classList.remove('show');
        }, 1500);
      }
      showToast('Shareable song link copied!');
    });
  }

  // --- Mini-Map Radar Panning ---
  let isRadarDragging = false;
  function panToRadarPoint(clientX, clientY) {
    if (!miniRadar || cols <= 0 || rows <= 0) return;
    const rect = miniRadar.getBoundingClientRect();
    const rx = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const ry = Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));
    const wx = gridOffsetX + rx * (cols * hexDx);
    const wy = gridOffsetY + ry * (rows * hexDy);
    panX = -(wx - viewW / 2) * zoomScale;
    panY = -(wy - viewH / 2) * zoomScale;
    panVelX = 0;
    panVelY = 0;
    isAutoFocusing = false;
  }

  if (miniRadar) {
    miniRadar.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      isRadarDragging = true;
      panToRadarPoint(e.clientX, e.clientY);
    });
    window.addEventListener('pointermove', (e) => {
      if (isRadarDragging) {
        panToRadarPoint(e.clientX, e.clientY);
      }
    }, { passive: true });
    window.addEventListener('pointerup', () => {
      isRadarDragging = false;
    });
  }

  // --- Mute Button ---
  muteBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleMute();
  });

  // --- Minimal Top-Left Language Filter Pills ---
  const langPills = document.querySelectorAll('.lang-pill');
  langPills.forEach((pill) => {
    pill.addEventListener('click', (e) => {
      e.stopPropagation();
      langPills.forEach(p => p.classList.remove('active'));
      pill.classList.add('active');
      activeLanguageFilter = pill.dataset.lang || 'all';
      artistConstellationFilter = null;
      const label = pill.textContent.trim();
      showToast(activeLanguageFilter === 'all' ? 'All Languages' : `${label} Hits`);
    });
  });

  // ==========================================================================
  // Settings / Preset Modal Interactions
  // ==========================================================================

  // Open & Close Modal
  settingsBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (modalActionBtn) {
      modalActionBtn.textContent = 'Apply & Close';
      modalActionBtn.className = 'modal-apply-btn';
    }
    settingsModal.classList.add('open');
  });

  if (modalActionBtn) {
    modalActionBtn.addEventListener('click', () => {
      if (isOnboarding) {
        isOnboarding = false;
        unlockAudio();
        settingsModal.classList.remove('open');
        introWaveStartTime = performance.now();
        modalActionBtn.textContent = 'Apply & Close';
        modalActionBtn.className = 'modal-apply-btn';
        showToast('Welcome to Music Discovery');
        activateCenterLens();
      } else {
        settingsModal.classList.remove('open');
        showToast('Settings Applied');
      }
    });
  }

  settingsModal.addEventListener('click', (e) => {
    if (e.target === settingsModal) {
      if (isOnboarding) {
        isOnboarding = false;
        unlockAudio();
        introWaveStartTime = performance.now();
        if (modalActionBtn) {
          modalActionBtn.textContent = 'Apply & Close';
          modalActionBtn.className = 'modal-apply-btn';
        }
        activateCenterLens();
      }
      settingsModal.classList.remove('open');
    }
  });

  // Replay Intro Radial Wave
  modalReplayIntroBtn.addEventListener('click', () => {
    if (isOnboarding) {
      isOnboarding = false;
      unlockAudio();
      if (modalActionBtn) {
        modalActionBtn.textContent = 'Apply & Close';
        modalActionBtn.className = 'modal-apply-btn';
      }
      activateCenterLens();
    }
    settingsModal.classList.remove('open');
    introWaveStartTime = performance.now();
    showToast('Replaying Intro Wave');
  });

  // Preset Selection
  presetCards.forEach((card) => {
    card.addEventListener('click', () => {
      presetCards.forEach(c => c.classList.remove('active'));
      card.classList.add('active');
      currentPreset = card.dataset.preset;
      showToast(`Preset: ${card.querySelector('.card-title').textContent}`);
    });
  });

  // Songs Density Range Slider Sync
  if (songCountSlider) {
    updateSliderFill(songCountSlider.value);

    songCountSlider.addEventListener('input', (e) => {
      const val = parseInt(e.target.value, 10);
      totalSongsTarget = Math.max(1000, val);

      // 1. Immediate crisp live readout pill update with tabular-nums
      if (songCountValue) {
        songCountValue.textContent = val.toLocaleString();
      }

      // 2. Immediate dynamic track fill gradient update
      updateSliderFill(val);

      // 3. Debounced (50ms) honeycomb grid density / base radius recalculation
      if (sliderDebounceTimer) clearTimeout(sliderDebounceTimer);
      sliderDebounceTimer = setTimeout(() => {
        computeGridLayout();
      }, 50);
    });
  }

  // Toggle: Color Spectrum
  if (toggleColorSpectrum) {
    toggleColorSpectrum.addEventListener('change', (e) => {
      isColorSpectrum = e.target.checked;
      if (isColorSpectrum) {
        buildColorSpectrumMapping();
        showToast('Color Spectrum Enabled');
      } else {
        buildRadialTrackMapping();
        showToast('Trending Order Enabled');
      }
      if (!isPlaying) {
        activateCenterLens();
      }
    });
  }

  // Toggle: Auto-DJ
  if (toggleAutoDj) {
    toggleAutoDj.addEventListener('change', (e) => {
      isAutoDj = e.target.checked;
      if (hudAutoDjBadge) {
        hudAutoDjBadge.classList.toggle('active', isAutoDj);
      }
      showToast(isAutoDj ? 'Auto-DJ Enabled' : 'Auto-DJ Disabled');
    });
  }

  // Toggle: Bright Mode
  toggleBrightMode.addEventListener('change', (e) => {
    isBrightMode = e.target.checked;
    document.body.classList.toggle('bright-mode', isBrightMode);
    if (songCountSlider) {
      updateSliderFill(songCountSlider.value);
    }
    showToast(isBrightMode ? 'Bright Mode Enabled' : 'Dark Mode Enabled');
  });

  // Toggle: Dev Tools HUD
  toggleDevTools.addEventListener('change', (e) => {
    showDevTools = e.target.checked;
    devToolsHud.classList.toggle('show', showDevTools);
  });

  // Toggle: Cell Seeds
  toggleCellSeeds.addEventListener('change', (e) => {
    showCellSeeds = e.target.checked;
    showToast(showCellSeeds ? 'Cell Seeds Visible' : 'Cell Seeds Hidden');
  });

  // Toggle: Fullscreen
  toggleFullscreen.addEventListener('change', () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(err => {
        console.warn('Fullscreen request failed:', err);
        toggleFullscreen.checked = false;
      });
    } else {
      document.exitFullscreen().catch(err => console.warn(err));
    }
  });

  document.addEventListener('fullscreenchange', () => {
    toggleFullscreen.checked = !!document.fullscreenElement;
  });

  // Touch Support
  canvas.addEventListener('touchmove', (e) => {
    if (e.touches && e.touches[0]) {
      isAutoFocusing = false;
      pointerX = e.touches[0].clientX;
      pointerY = e.touches[0].clientY;
      targetX = pointerX;
      targetY = pointerY;
      lensX = pointerX;
      lensY = pointerY;
      cursorX = pointerX;
      cursorY = pointerY;
      isMouseInside = true;
    }
  }, { passive: true });

  canvas.addEventListener('touchstart', (e) => {
    if (e.touches && e.touches[0]) {
      isAutoFocusing = false;
      pointerX = e.touches[0].clientX;
      pointerY = e.touches[0].clientY;
      targetX = pointerX;
      targetY = pointerY;
      lensX = pointerX;
      lensY = pointerY;
      cursorX = pointerX;
      cursorY = pointerY;
      isMouseInside = true;
    }
  }, { passive: true });

  // Window Resize & Event Listeners
  window.addEventListener('resize', () => {
    computeGridLayout();
  });

  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('mousemove', onPointerMove, { passive: true });
  document.addEventListener('mouseleave', onPointerLeave);

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    isPointerDown = true;
    isDragging = false;
    suppressNextClick = false;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    lastDragX = e.clientX;
    lastDragY = e.clientY;
    panVelX = 0;
    panVelY = 0;
  });

  window.addEventListener('pointerup', (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    const wasDragging = isDragging;
    isPointerDown = false;
    isDragging = false;
    if (!wasDragging && e.target === canvas) {
      onCanvasInteraction(e);
    }
  });

  canvas.addEventListener('click', (e) => {
    if (suppressNextClick) {
      suppressNextClick = false;
      return;
    }
    onCanvasInteraction(e);
  });

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const zoomFactor = e.deltaY < 0 ? 1.08 : 0.925;
    const nextZoom = Math.min(1.8, Math.max(0.75, targetZoomScale * zoomFactor));
    if (nextZoom !== targetZoomScale) {
      const cx = viewW / 2;
      const cy = viewH / 2;
      const ratio = nextZoom / targetZoomScale;
      panX = (e.clientX - cx) - (e.clientX - cx - panX) * ratio;
      panY = (e.clientY - cy) - (e.clientY - cy - panY) * ratio;
      targetZoomScale = nextZoom;
    }
  }, { passive: false });

  canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    let clickedTile = null;
    let minD = Infinity;
    for (let i = currentRenderList.length - 1; i >= 0; i--) {
      const tile = currentRenderList[i];
      const d = Math.hypot(e.clientX - tile.curvedX, e.clientY - tile.curvedY);
      if (d <= (tile.scaledRadius + 8) && d < minD) {
        minD = d;
        clickedTile = tile;
      }
    }
    if (clickedTile && clickedTile.track) {
      shockwaves.push({
        x: clickedTile.curvedX,
        y: clickedTile.curvedY,
        startTime: performance.now(),
        maxRadius: Math.max(viewW, viewH) * 0.75
      });
      artistConstellationFilter = {
        artistKey: getPrimaryArtistKey(clickedTile.track.artist),
        album: (clickedTile.track.album || '').toLowerCase(),
        label: clickedTile.track.artist
      };
      showToast(`Constellation: ${clickedTile.track.artist}`);
    }
  });

  function toggleLikeTrack(track) {
    if (!track || !track.id) return;
    if (likedTrackIds.has(track.id)) {
      likedTrackIds.delete(track.id);
      showToast(`Removed "${track.title}" from Liked`);
    } else {
      likedTrackIds.add(track.id);
      showToast(`Liked "${track.title}" ♥`);
    }
    try {
      localStorage.setItem('likedTrackIds', JSON.stringify(Array.from(likedTrackIds)));
    } catch (e) { }
    syncSongDetailHud();
  }

  function glideToAdjacentHex(dirX, dirY) {
    if (!sortedCenterCells || sortedCenterCells.length === 0) return;

    let currentCell = null;
    let minCurDist = Infinity;
    const refX = isAutoFocusing ? targetLensX : lensX;
    const refY = isAutoFocusing ? targetLensY : lensY;

    for (let i = 0; i < sortedCenterCells.length; i++) {
      const c = sortedCenterCells[i];
      if (lastHoveredGridIndex !== -1 && c.gridIndex === lastHoveredGridIndex) {
        currentCell = c;
        break;
      }
      const d = Math.hypot(c.baseX - refX, c.baseY - refY);
      if (d < minCurDist) {
        minCurDist = d;
        currentCell = c;
      }
    }
    if (!currentCell) return;

    let bestCell = null;
    let bestScore = Infinity;
    const maxSearchDist = hexDx * 2.2;

    for (let i = 0; i < sortedCenterCells.length; i++) {
      const c = sortedCenterCells[i];
      if (c.gridIndex === currentCell.gridIndex) continue;
      const dx = c.baseX - currentCell.baseX;
      const dy = c.baseY - currentCell.baseY;
      const d = Math.hypot(dx, dy);
      if (d < 1 || d > maxSearchDist) continue;

      const dot = (dx * dirX + dy * dirY) / d;
      if (dot > 0.45) {
        const score = d / dot;
        if (score < bestScore) {
          bestScore = score;
          bestCell = c;
        }
      }
    }

    if (bestCell) {
      targetLensX = bestCell.baseX;
      targetLensY = bestCell.baseY;
      isAutoFocusing = true;
      isMouseInside = true;
      lastHoveredGridIndex = bestCell.gridIndex;
      hoverGlow = 1.0;

      const tIdx = (gridTrackMap && gridTrackMap.length > bestCell.gridIndex)
        ? gridTrackMap[bestCell.gridIndex]
        : (bestCell.gridIndex % tracks.length);
      if (tracks[tIdx]) {
        currentCenterTrack = tracks[tIdx];
        syncSongDetailHud();
      }
    }
  }

  // Keyboard Shortcuts
  window.addEventListener('keydown', (e) => {
    if (document.activeElement === searchInput) return;

    if (e.key === 'Escape') {
      if (settingsModal.classList.contains('open')) {
        if (isOnboarding) {
          isOnboarding = false;
          unlockAudio();
          introWaveStartTime = performance.now();
          if (modalActionBtn) {
            modalActionBtn.textContent = 'Apply & Close';
            modalActionBtn.className = 'modal-apply-btn';
          }
          activateCenterLens();
        }
        settingsModal.classList.remove('open');
      } else if (searchContainer.classList.contains('active')) {
        searchContainer.classList.remove('active');
      } else if (artistConstellationFilter) {
        artistConstellationFilter = null;
        showToast('Constellation Cleared');
      }
    } else if (e.code === 'Space') {
      e.preventDefault();
      if (currentPlayingTrack) {
        playTrack(currentPlayingTrack);
      } else if (currentCenterTrack) {
        playTrack(currentCenterTrack);
      }
    } else if (e.key === '/') {
      e.preventDefault();
      searchContainer.classList.add('active');
      searchInput.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      glideToAdjacentHex(0, -1);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      glideToAdjacentHex(0, 1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      glideToAdjacentHex(-1, 0);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      glideToAdjacentHex(1, 0);
    } else if (e.key === 'l' || e.key === 'L') {
      const targetTrack = currentCenterTrack || currentPlayingTrack;
      if (targetTrack) {
        toggleLikeTrack(targetTrack);
      }
    } else if (e.key === 'm' || e.key === 'M') {
      toggleMute();
    } else if (e.key === 's' || e.key === 'S') {
      shuffleGrid();
    }
  });

  // --- Initialization ---
  if (songCountSlider) {
    updateSliderFill(songCountSlider.value);
  }
  computeGridLayout();
  loadTracks('');
  requestAnimationFrame(renderFrame);

})();
