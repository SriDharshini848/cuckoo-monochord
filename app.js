(() => {
  const canvas = document.getElementById("monochordCanvas");
  const ctx = canvas.getContext("2d");

  // UI elements
  const ratioText = document.getElementById("ratioText");
  const lengthText = document.getElementById("lengthText");
  const freqText = document.getElementById("freqText");
  const muteBtn = document.getElementById("muteBtn");
  const pluckLeftBtn = document.getElementById("pluckLeftBtn");
  const pluckRightBtn = document.getElementById("pluckRightBtn");
  const pluckOpenBtn = document.getElementById("pluckOpenBtn");

  const chipMouse = document.getElementById("chipMouse");
  const chipKeys = document.getElementById("chipKeys");
  const chipPluck = document.getElementById("chipPluck");
  const chipDivide = document.getElementById("chipDivide");

  const completeModal = document.getElementById("completeModal");
  const continueBtn = document.getElementById("continueBtn");
  const replayBtn = document.getElementById("replayBtn");

  // Geometry constants (logical canvas coordinates)
  const W = canvas.width;
  const H = canvas.height;
  const NUT_X = 110;
  const TAIL_X = W - 110;
  const STRING_LEN = TAIL_X - NUT_X;
  const STRING_Y = 162;

  // Monochord physics
  const BASE_FREQ = 220; // A3 open string
  const MIN_RATIO = 0.15;
  const MAX_RATIO = 0.85;
  const TARGET_RATIO = 0.5;
  const TOLERANCE = 0.02; // +/- 2%

  // State
  let bridgeRatio = 0.32;
  let isDragging = false;
  let hoverBridge = false;
  let muted = false;
  let phaseComplete = false;
  let freePlay = false;

  const progress = {
    mouse: false,
    keys: false,
    pluck: false,
    divide: false,
  };

  // Vibration state for left and right string segments
  const vibLeft = { amp: 0, phase: 0, freq: 1 };
  const vibRight = { amp: 0, phase: 0, freq: 1 };
  let ripple = { active: false, x: 0, y: STRING_Y, r: 0, alpha: 0 };

  // Keyboard tracking
  const keys = new Set();

  // Audio context (lazy initialized on first user gesture)
  let audioCtx = null;
  function ensureAudio() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume();
    }
  }

  function playStringTone(freq, duration = 1.8) {
    if (muted) return;
    ensureAudio();
    if (!audioCtx) return;

    const now = audioCtx.currentTime;
    const master = audioCtx.createGain();
    master.gain.setValueAtTime(0.001, now);
    master.gain.linearRampToValueAtTime(0.28, now + 0.012);
    master.gain.exponentialRampToValueAtTime(0.0008, now + duration);

    const filter = audioCtx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(Math.min(freq * 7, 6000), now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(freq * 1.5, 400), now + duration * 0.8);

    // Rich plucked string using fundamental + harmonics
    const osc1 = audioCtx.createOscillator();
    osc1.type = "triangle";
    osc1.frequency.setValueAtTime(freq, now);

    const osc2 = audioCtx.createOscillator();
    osc2.type = "sawtooth";
    osc2.frequency.setValueAtTime(freq, now);
    const osc2Gain = audioCtx.createGain();
    osc2Gain.gain.value = 0.22;

    const osc3 = audioCtx.createOscillator();
    osc3.type = "sine";
    osc3.frequency.setValueAtTime(freq * 2, now);
    const osc3Gain = audioCtx.createGain();
    osc3Gain.gain.value = 0.16;

    osc1.connect(filter);
    osc2.connect(osc2Gain);
    osc2Gain.connect(filter);
    osc3.connect(osc3Gain);
    osc3Gain.connect(filter);

    filter.connect(master);
    master.connect(audioCtx.destination);

    osc1.start(now);
    osc2.start(now);
    osc3.start(now);
    osc1.stop(now + duration + 0.05);
    osc2.stop(now + duration + 0.05);
    osc3.stop(now + duration + 0.05);
  }

  function getBridgeX() {
    return NUT_X + bridgeRatio * STRING_LEN;
  }

  function getLeftFreq() {
    return BASE_FREQ / bridgeRatio;
  }

  function getRightFreq() {
    return BASE_FREQ / (1 - bridgeRatio);
  }

  function isOnTarget() {
    return Math.abs(bridgeRatio - TARGET_RATIO) <= TOLERANCE;
  }

  function updateChecklistUI() {
    chipMouse.classList.toggle("done", progress.mouse);
    chipKeys.classList.toggle("done", progress.keys);
    chipPluck.classList.toggle("done", progress.pluck);
    chipDivide.classList.toggle("done", progress.divide);
  }

  function updateReadouts() {
    const f = Math.round(getLeftFreq());
    ratioText.textContent = bridgeRatio.toFixed(2);
    lengthText.textContent = `${Math.round(bridgeRatio * 100)}%`;
    freqText.textContent = isOnTarget() ? `${f} Hz (A4)` : `${f} Hz`;
    freqText.style.color = isOnTarget() ? "#5cd68d" : "#f4b95f";
  }

  function setBridgeRatio(next, source) {
    const clamped = Math.max(MIN_RATIO, Math.min(MAX_RATIO, next));
    if (Math.abs(clamped - bridgeRatio) > 0.0005) {
      bridgeRatio = clamped;
      if (source === "mouse") progress.mouse = true;
      if (source === "keys") progress.keys = true;
      updateReadouts();
      updateChecklistUI();
    }
  }

  function triggerRipple(x) {
    ripple = { active: true, x, y: STRING_Y, r: 6, alpha: 0.75 };
  }

  function pluckLeft() {
    const freq = getLeftFreq();
    vibLeft.amp = 22;
    vibLeft.phase = 0;
    vibLeft.freq = Math.max(0.22, freq / 900);
    progress.pluck = true;
    triggerRipple((NUT_X + getBridgeX()) / 2);
    playStringTone(freq);

    if (isOnTarget()) {
      progress.divide = true;
      if (!phaseComplete && !freePlay) {
        phaseComplete = true;
        setTimeout(() => {
          completeModal.classList.remove("hidden");
        }, 650);
      }
    }
    updateChecklistUI();
  }

  function pluckRight() {
    const freq = getRightFreq();
    vibRight.amp = 20;
    vibRight.phase = 0;
    vibRight.freq = Math.max(0.22, freq / 900);
    progress.pluck = true;
    triggerRipple((getBridgeX() + TAIL_X) / 2);
    playStringTone(freq);

    if (isOnTarget()) {
      progress.divide = true;
    }
    updateChecklistUI();
  }

  function pluckOpen() {
    playStringTone(BASE_FREQ, 1.5);
    triggerRipple(NUT_X + STRING_LEN * 0.5);
  }

  // Pointer coordinates helper
  function getCanvasPos(e) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = W / rect.width;
    const scaleY = H / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  }

  function hitTestBridge(x, y) {
    const bx = getBridgeX();
    return Math.abs(x - bx) <= 26 && y >= STRING_Y - 35 && y <= STRING_Y + 95;
  }

  // Mouse / Pointer events
  canvas.addEventListener("pointerdown", (e) => {
    ensureAudio();
    const pos = getCanvasPos(e);
    if (hitTestBridge(pos.x, pos.y)) {
      isDragging = true;
      canvas.setPointerCapture(e.pointerId);
      canvas.style.cursor = "grabbing";
      return;
    }
    // Clicking near the string plucks the clicked segment
    if (pos.x >= NUT_X && pos.x <= TAIL_X && Math.abs(pos.y - STRING_Y) <= 45) {
      if (pos.x < getBridgeX()) {
        pluckLeft();
      } else {
        pluckRight();
      }
    }
  });

  canvas.addEventListener("pointermove", (e) => {
    const pos = getCanvasPos(e);
    if (isDragging) {
      const nextRatio = (pos.x - NUT_X) / STRING_LEN;
      setBridgeRatio(nextRatio, "mouse");
      return;
    }
    hoverBridge = hitTestBridge(pos.x, pos.y);
    if (hoverBridge) {
      canvas.style.cursor = "grab";
    } else if (pos.x >= NUT_X && pos.x <= TAIL_X && Math.abs(pos.y - STRING_Y) <= 40) {
      canvas.style.cursor = "pointer";
    } else {
      canvas.style.cursor = "default";
    }
  });

  function stopDrag(e) {
    if (isDragging) {
      isDragging = false;
      try { canvas.releasePointerCapture(e.pointerId); } catch (_) {}
      canvas.style.cursor = hoverBridge ? "grab" : "default";
    }
  }
  canvas.addEventListener("pointerup", stopDrag);
  canvas.addEventListener("pointercancel", stopDrag);

  // Keyboard controls
  window.addEventListener("keydown", (e) => {
    if (["ArrowLeft", "ArrowRight", "Space"].includes(e.code)) {
      e.preventDefault();
    }
    if (e.code === "Space" && !e.repeat) {
      pluckLeft();
      return;
    }
    if (e.code === "KeyR" && !e.repeat) {
      pluckRight();
      return;
    }
    if (e.code === "KeyO" && !e.repeat) {
      pluckOpen();
      return;
    }
    keys.add(e.code);
  });

  window.addEventListener("keyup", (e) => {
    keys.delete(e.code);
  });

  // Buttons
  pluckLeftBtn.addEventListener("click", pluckLeft);
  pluckRightBtn.addEventListener("click", pluckRight);
  pluckOpenBtn.addEventListener("click", pluckOpen);

  muteBtn.addEventListener("click", () => {
    muted = !muted;
    muteBtn.textContent = muted ? "🔇" : "🔊";
  });

  continueBtn.addEventListener("click", () => {
    completeModal.classList.add("hidden");
    freePlay = true;
  });

  replayBtn.addEventListener("click", () => {
    completeModal.classList.add("hidden");
    phaseComplete = false;
    freePlay = false;
    bridgeRatio = 0.32;
    progress.mouse = false;
    progress.keys = false;
    progress.pluck = false;
    progress.divide = false;
    updateReadouts();
    updateChecklistUI();
  });

  // Drawing helpers
  function drawBackground() {
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#1c1510");
    bg.addColorStop(1, "#120d0a");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Subtle studio spotlight
    const spot = ctx.createRadialGradient(W / 2, 120, 40, W / 2, 160, 520);
    spot.addColorStop(0, "rgba(244, 185, 95, 0.09)");
    spot.addColorStop(1, "rgba(244, 185, 95, 0)");
    ctx.fillStyle = spot;
    ctx.fillRect(0, 0, W, H);
  }

  function drawSoundbox() {
    const boxX = 65;
    const boxY = 190;
    const boxW = W - 130;
    const boxH = 128;

    // Shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.5)";
    roundRect(boxX + 4, boxY + 12, boxW, boxH, 16);
    ctx.fill();

    // Wooden body gradient
    const wood = ctx.createLinearGradient(0, boxY, 0, boxY + boxH);
    wood.addColorStop(0, "#8d5d36");
    wood.addColorStop(0.18, "#6f4423");
    wood.addColorStop(0.85, "#4c2c16");
    wood.addColorStop(1, "#351e0f");
    ctx.fillStyle = wood;
    roundRect(boxX, boxY, boxW, boxH, 14);
    ctx.fill();

    // Subtle wood grain lines
    ctx.save();
    roundRect(boxX, boxY, boxW, boxH, 14);
    ctx.clip();
    ctx.strokeStyle = "rgba(255, 220, 175, 0.06)";
    ctx.lineWidth = 2;
    for (let i = 0; i < 12; i++) {
      const y = boxY + 12 + i * 10;
      ctx.beginPath();
      ctx.moveTo(boxX, y);
      ctx.bezierCurveTo(W * 0.3, y + (i % 2 ? 4 : -4), W * 0.7, y + (i % 2 ? -3 : 3), boxX + boxW, y);
      ctx.stroke();
    }
    ctx.restore();

    // Top rim highlight
    ctx.strokeStyle = "rgba(255, 214, 153, 0.25)";
    ctx.lineWidth = 2;
    roundRect(boxX, boxY, boxW, boxH, 14);
    ctx.stroke();

    // Sound hole rosette (subtle decorative hole)
    const holeX = W / 2;
    const holeY = boxY + boxH / 2 + 6;
    ctx.fillStyle = "#190f08";
    ctx.beginPath();
    ctx.arc(holeX, holeY, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(244, 185, 95, 0.35)";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(holeX, holeY, 29, 0, Math.PI * 2);
    ctx.stroke();
  }

  function drawRulerAndTarget() {
    const rulerY = 204;
    const targetX = NUT_X + TARGET_RATIO * STRING_LEN;
    const onTarget = isOnTarget();

    // Ruler ticks (every 1/8)
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      const x = NUT_X + t * STRING_LEN;
      const isMajor = i === 0 || i === 4 || i === 8;
      ctx.strokeStyle = isMajor ? "rgba(245, 237, 227, 0.7)" : "rgba(245, 237, 227, 0.28)";
      ctx.lineWidth = isMajor ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(x, rulerY);
      ctx.lineTo(x, rulerY + (isMajor ? 14 : 8));
      ctx.stroke();
    }

    // Glowing 1/2 target guide zone
    const zoneW = TOLERANCE * 2 * STRING_LEN;
    ctx.fillStyle = onTarget ? "rgba(92, 214, 141, 0.24)" : "rgba(244, 185, 95, 0.14)";
    ctx.fillRect(targetX - zoneW / 2, 108, zoneW, 88);

    // Dashed target line
    ctx.save();
    ctx.setLineDash([5, 5]);
    ctx.strokeStyle = onTarget ? "#5cd68d" : "rgba(244, 185, 95, 0.75)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(targetX, 102);
    ctx.lineTo(targetX, 200);
    ctx.stroke();
    ctx.restore();

    // Target badge above string
    ctx.font = "700 12px 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = "center";
    const label = onTarget ? "1/2 LOCKED ✓" : "TARGET: 1/2";
    const pillW = onTarget ? 104 : 96;
    ctx.fillStyle = onTarget ? "#5cd68d" : "#f4b95f";
    roundRect(targetX - pillW / 2, 74, pillW, 24, 12);
    ctx.fill();
    ctx.fillStyle = "#16100a";
    ctx.fillText(label, targetX, 90);

    // Labels under ends
    ctx.fillStyle = "rgba(245, 237, 227, 0.6)";
    ctx.font = "600 11px 'Segoe UI', system-ui, sans-serif";
    ctx.fillText("0 (Nut)", NUT_X, rulerY + 28);
    ctx.fillText("1/2", targetX, rulerY + 28);
    ctx.fillText("1 (Tail)", TAIL_X, rulerY + 28);
  }

  function drawFixedBridges() {
    // Left nut
    ctx.fillStyle = "#d9c2a3";
    roundRect(NUT_X - 8, STRING_Y - 6, 16, 42, 4);
    ctx.fill();
    ctx.fillStyle = "#9c8568";
    ctx.fillRect(NUT_X - 8, STRING_Y + 28, 16, 8);

    // Right tailpiece + tuning peg
    ctx.fillStyle = "#d9c2a3";
    roundRect(TAIL_X - 8, STRING_Y - 6, 16, 42, 4);
    ctx.fill();
    ctx.fillStyle = "#9c8568";
    ctx.fillRect(TAIL_X - 8, STRING_Y + 28, 16, 8);

    // Tuning peg on right
    ctx.fillStyle = "#3a3530";
    ctx.beginPath();
    ctx.arc(TAIL_X + 26, STRING_Y + 4, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#d9c2a3";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.strokeStyle = "#c8b28e";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(TAIL_X + 8, STRING_Y);
    ctx.lineTo(TAIL_X + 26, STRING_Y + 4);
    ctx.stroke();
  }

  function drawSegmentString(x1, x2, vib, isActiveColor) {
    const segLen = x2 - x1;
    const steps = 60;

    // Glow when vibrating strongly
    if (vib.amp > 1.2) {
      ctx.save();
      ctx.strokeStyle = isActiveColor ? "rgba(92, 214, 141, 0.45)" : "rgba(244, 185, 95, 0.42)";
      ctx.lineWidth = 6;
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const x = x1 + u * segLen;
        const envelope = Math.sin(Math.PI * u);
        const y = STRING_Y + envelope * Math.sin(vib.phase) * vib.amp;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Core steel/bronze string
    ctx.strokeStyle = isActiveColor ? "#a8f0c3" : "#f2e1c6";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const x = x1 + u * segLen;
      const envelope = Math.sin(Math.PI * u);
      const y = STRING_Y + envelope * Math.sin(vib.phase) * vib.amp;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  function drawMovableBridge() {
    const bx = getBridgeX();
    const onTarget = isOnTarget();

    // Base shadow
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.beginPath();
    ctx.moveTo(bx - 18, 198);
    ctx.lineTo(bx + 18, 198);
    ctx.lineTo(bx + 11, STRING_Y + 4);
    ctx.lineTo(bx - 11, STRING_Y + 4);
    ctx.closePath();
    ctx.fill();

    // Bridge body (pyramid/trapezoid)
    const grad = ctx.createLinearGradient(bx - 16, 0, bx + 16, 0);
    if (onTarget) {
      grad.addColorStop(0, "#3d9c66");
      grad.addColorStop(0.5, "#6ae69c");
      grad.addColorStop(1, "#2f7d51");
    } else {
      grad.addColorStop(0, "#c28632");
      grad.addColorStop(0.5, "#ffd085");
      grad.addColorStop(1, "#9b6420");
    }
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(bx - 16, 194);
    ctx.lineTo(bx + 16, 194);
    ctx.lineTo(bx + 7, STRING_Y - 2);
    ctx.lineTo(bx - 7, STRING_Y - 2);
    ctx.closePath();
    ctx.fill();

    // Highlight border when hovered or dragging
    if (hoverBridge || isDragging) {
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Top notch saddle
    ctx.fillStyle = "#1b1410";
    ctx.fillRect(bx - 3, STRING_Y - 3, 6, 4);

    // Handle grip indicator below
    ctx.fillStyle = onTarget ? "#5cd68d" : "#f4b95f";
    ctx.beginPath();
    ctx.arc(bx, 182, 4, 0, Math.PI * 2);
    ctx.fill();

    // Drag prompt label under bridge before player finishes both controls
    if (!progress.mouse || !progress.keys) {
      ctx.font = "600 11px 'Segoe UI', system-ui, sans-serif";
      ctx.fillStyle = "rgba(245, 237, 227, 0.85)";
      ctx.textAlign = "center";
      ctx.fillText("◀ DRAG / ← → ▶", bx, 250);
    }
  }

  function drawRipple() {
    if (!ripple.active) return;
    ctx.save();
    ctx.strokeStyle = `rgba(244, 185, 95, ${ripple.alpha})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ripple.x, ripple.y, ripple.r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function drawSegmentLabels() {
    const bx = getBridgeX();
    const leftMid = (NUT_X + bx) / 2;
    const rightMid = (bx + TAIL_X) / 2;

    ctx.font = "600 12px 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = "center";

    // Left active segment label
    ctx.fillStyle = isOnTarget() ? "#5cd68d" : "#f4b95f";
    ctx.fillText(`Active: ${Math.round(bridgeRatio * 100)}% (${Math.round(getLeftFreq())} Hz)`, leftMid, 128);

    // Right segment label
    ctx.fillStyle = "rgba(245, 237, 227, 0.52)";
    ctx.fillText(`${Math.round((1 - bridgeRatio) * 100)}% (${Math.round(getRightFreq())} Hz)`, rightMid, 128);
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  // Main loop
  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;

    // Continuous keyboard movement
    const fine = keys.has("ShiftLeft") || keys.has("ShiftRight");
    const speed = fine ? 0.08 : 0.34;
    let delta = 0;
    if (keys.has("ArrowLeft") || keys.has("KeyA")) delta -= speed * dt;
    if (keys.has("ArrowRight") || keys.has("KeyD")) delta += speed * dt;
    if (delta !== 0) {
      setBridgeRatio(bridgeRatio + delta, "keys");
    }

    // Update string vibration physics
    if (vibLeft.amp > 0.05) {
      vibLeft.phase += vibLeft.freq * 60 * dt * 2.2;
      vibLeft.amp *= Math.pow(0.28, dt);
    } else {
      vibLeft.amp = 0;
    }

    if (vibRight.amp > 0.05) {
      vibRight.phase += vibRight.freq * 60 * dt * 2.2;
      vibRight.amp *= Math.pow(0.28, dt);
    } else {
      vibRight.amp = 0;
    }

    if (ripple.active) {
      ripple.r += 110 * dt;
      ripple.alpha -= 1.4 * dt;
      if (ripple.alpha <= 0) ripple.active = false;
    }

    // Render
    drawBackground();
    drawSoundbox();
    drawRulerAndTarget();
    drawFixedBridges();
    drawSegmentString(NUT_X, getBridgeX(), vibLeft, isOnTarget());
    drawSegmentString(getBridgeX(), TAIL_X, vibRight, false);
    drawMovableBridge();
    drawRipple();
    drawSegmentLabels();

    requestAnimationFrame(loop);
  }

  updateReadouts();
  updateChecklistUI();
  requestAnimationFrame(loop);
})();
