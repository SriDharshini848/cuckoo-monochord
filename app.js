(() => {
  const canvas = document.getElementById("monochordCanvas");
  const ctx = canvas.getContext("2d");

  // UI elements
  const ratioText = document.getElementById("ratioText");
  const lengthText = document.getElementById("lengthText");
  const freqText = document.getElementById("freqText");
  const muteBtn = document.getElementById("muteBtn");
  const checkRatioBtn = document.getElementById("checkRatioBtn");
  const pluckLeftBtn = document.getElementById("pluckLeftBtn");
  const pluckRightBtn = document.getElementById("pluckRightBtn");
  const pluckOpenBtn = document.getElementById("pluckOpenBtn");

  const objectiveTitle = document.getElementById("objectiveTitle");
  const feedbackBanner = document.getElementById("feedbackBanner");
  const fbIcon = document.getElementById("fbIcon");
  const fbText = document.getElementById("fbText");

  const chipMouse = document.getElementById("chipMouse");
  const chipKeys = document.getElementById("chipKeys");
  const chipPluck = document.getElementById("chipPluck");
  const chipMarkA = document.getElementById("chipMarkA");
  const chipMarkB = document.getElementById("chipMarkB");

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
  const TOLERANCE = 0.025; // +/- 2.5%

  // Two marked positions on the string
  const MARKERS = [
    {
      id: "A",
      label: "1/2",
      name: "Octave (A4)",
      ratio: 0.5,
      freq: 440,
      completed: false,
    },
    {
      id: "B",
      label: "2/3",
      name: "Perfect Fifth (E4)",
      ratio: 2 / 3,
      freq: 330,
      completed: false,
    },
  ];

  // State
  let activeMarkerIndex = 0;
  let bridgeRatio = 0.3;
  let isDragging = false;
  let hoverBridge = false;
  let muted = false;
  let phaseComplete = false;
  let freePlay = false;
  let lastCheckState = null; // "correct" | "incorrect" | null
  let feedbackTimer = 0;

  const progress = {
    mouse: false,
    keys: false,
    pluck: false,
  };

  // Vibration state for left and right string segments
  const vibLeft = { amp: 0, phase: 0, freq: 1 };
  const vibRight = { amp: 0, phase: 0, freq: 1 };
  let ripple = { active: false, x: 0, y: STRING_Y, r: 0, alpha: 0, color: "244, 185, 95" };

  // Keyboard tracking
  const keys = new Set();

  // Audio context (lazy initialized)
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

  function playErrorBuzz() {
    if (muted) return;
    ensureAudio();
    if (!audioCtx) return;

    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.linearRampToValueAtTime(115, now + 0.18);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.12, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  function getActiveMarker() {
    return MARKERS[activeMarkerIndex];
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

  function isOnMarker(marker) {
    return Math.abs(bridgeRatio - marker.ratio) <= TOLERANCE;
  }

  function setFeedback(type, icon, htmlText) {
    feedbackBanner.className = `feedback-banner ${type}`;
    fbIcon.textContent = icon;
    fbText.innerHTML = htmlText;
    // Re-trigger shake animation cleanly on repeated incorrect checks
    if (type === "incorrect") {
      feedbackBanner.style.animation = "none";
      void feedbackBanner.offsetWidth;
      feedbackBanner.style.animation = "";
    }
  }

  function updateObjectiveUI() {
    if (MARKERS.every((m) => m.completed)) {
      objectiveTitle.innerHTML =
        `<strong>All Markers Complete!</strong> Explore freely between <strong>A (1/2)</strong> and <strong>B (2/3)</strong>.`;
      return;
    }
    const m = getActiveMarker();
    objectiveTitle.innerHTML =
      `<strong>Challenge ${activeMarkerIndex + 1} of 2:</strong> Move the bridge to Marked Position <strong>${m.id} (${m.label} — ${m.name})</strong>, then click <strong>Check Ratio</strong> or pluck.`;
  }

  function updateChecklistUI() {
    chipMouse.classList.toggle("done", progress.mouse);
    chipKeys.classList.toggle("done", progress.keys);
    chipPluck.classList.toggle("done", progress.pluck);
    chipMarkA.classList.toggle("done", MARKERS[0].completed);
    chipMarkB.classList.toggle("done", MARKERS[1].completed);
  }

  function updateReadouts() {
    const f = Math.round(getLeftFreq());
    const active = getActiveMarker();
    const matched = isOnMarker(active);
    ratioText.textContent = bridgeRatio.toFixed(2);
    lengthText.textContent = `${Math.round(bridgeRatio * 100)}%`;
    freqText.textContent = matched ? `${f} Hz ✓` : `${f} Hz`;
    freqText.style.color = matched ? "#5cd68d" : "#f4b95f";
  }

  function setBridgeRatio(next, source) {
    const clamped = Math.max(MIN_RATIO, Math.min(MAX_RATIO, next));
    if (Math.abs(clamped - bridgeRatio) > 0.0005) {
      bridgeRatio = clamped;
      if (source === "mouse") progress.mouse = true;
      if (source === "keys") progress.keys = true;
      lastCheckState = null;
      updateReadouts();
      updateChecklistUI();
    }
  }

  function triggerRipple(x, color = "244, 185, 95") {
    ripple = { active: true, x, y: STRING_Y, r: 6, alpha: 0.8, color };
  }

  function checkCurrentRatio() {
    const target = getActiveMarker();
    if (freePlay && MARKERS.every((m) => m.completed)) {
      const hit = MARKERS.find((m) => isOnMarker(m));
      if (hit) {
        setFeedback("correct", "✅", `Aligned with <strong>${hit.id} (${hit.label} — ${hit.name})</strong> at <strong>${Math.round(getLeftFreq())} Hz</strong>.`);
        triggerRipple(getBridgeX(), "92, 214, 141");
      } else {
        setFeedback("neutral", "🎵", `Current ratio: <strong>${bridgeRatio.toFixed(2)}</strong> (${Math.round(getLeftFreq())} Hz). Try aligning with <strong>A (0.50)</strong> or <strong>B (0.67)</strong>.`);
      }
      return;
    }

    if (isOnMarker(target)) {
      lastCheckState = "correct";
      feedbackTimer = 1.4;
      target.completed = true;
      playStringTone(target.freq, 1.9);
      triggerRipple(getBridgeX(), "92, 214, 141");

      if (activeMarkerIndex === 0 && !MARKERS[1].completed) {
        setFeedback(
          "correct",
          "✅",
          `<strong>Correct!</strong> Position <strong>A (${target.label})</strong> gives <strong>${target.freq} Hz (${target.name})</strong>. Now move the bridge to <strong>B (2/3 — Perfect Fifth)</strong>!`
        );
        activeMarkerIndex = 1;
      } else if (MARKERS.every((m) => m.completed)) {
        setFeedback(
          "correct",
          "🎉",
          `<strong>Correct!</strong> You matched both marked positions: <strong>A (1/2)</strong> and <strong>B (2/3)</strong>!`
        );
        if (!phaseComplete) {
          phaseComplete = true;
          setTimeout(() => {
            completeModal.classList.remove("hidden");
          }, 700);
        }
      }
      updateObjectiveUI();
      updateChecklistUI();
      updateReadouts();
    } else {
      lastCheckState = "incorrect";
      feedbackTimer = 1.0;
      const diff = target.ratio - bridgeRatio;
      const direction = diff > 0 ? "right →" : "← left";
      const pctOff = Math.abs(Math.round(diff * 100));
      playErrorBuzz();
      triggerRipple(getBridgeX(), "224, 108, 92");
      setFeedback(
        "incorrect",
        "❌",
        `<strong>Incorrect position!</strong> You are at <strong>${bridgeRatio.toFixed(2)}</strong> (${Math.round(bridgeRatio * 100)}%). Move the bridge <strong>${pctOff}% to the ${direction}</strong> to reach <strong>${target.id} (${target.label} = ${target.ratio.toFixed(2)})</strong>.`
      );
    }
  }

  function pluckLeft() {
    const freq = getLeftFreq();
    vibLeft.amp = 22;
    vibLeft.phase = 0;
    vibLeft.freq = Math.max(0.22, freq / 900);
    progress.pluck = true;
    playStringTone(freq);
    triggerRipple((NUT_X + getBridgeX()) / 2);
    updateChecklistUI();
    if (!freePlay) {
      checkCurrentRatio();
    }
  }

  function pluckRight() {
    const freq = getRightFreq();
    vibRight.amp = 20;
    vibRight.phase = 0;
    vibRight.freq = Math.max(0.22, freq / 900);
    progress.pluck = true;
    triggerRipple((getBridgeX() + TAIL_X) / 2);
    playStringTone(freq);
    updateChecklistUI();
  }

  function pluckOpen() {
    playStringTone(BASE_FREQ, 1.5);
    triggerRipple(NUT_X + STRING_LEN * 0.5);
  }

  // Pointer coordinates helper
  function getCanvasPos(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (W / rect.width),
      y: (e.clientY - rect.top) * (H / rect.height),
    };
  }

  function hitTestBridge(x, y) {
    const bx = getBridgeX();
    return Math.abs(x - bx) <= 26 && y >= STRING_Y - 35 && y <= STRING_Y + 95;
  }

  canvas.addEventListener("pointerdown", (e) => {
    ensureAudio();
    const pos = getCanvasPos(e);
    if (hitTestBridge(pos.x, pos.y)) {
      isDragging = true;
      canvas.setPointerCapture(e.pointerId);
      canvas.style.cursor = "grabbing";
      return;
    }
    if (pos.x >= NUT_X && pos.x <= TAIL_X && Math.abs(pos.y - STRING_Y) <= 45) {
      if (pos.x < getBridgeX()) pluckLeft();
      else pluckRight();
    }
  });

  canvas.addEventListener("pointermove", (e) => {
    const pos = getCanvasPos(e);
    if (isDragging) {
      setBridgeRatio((pos.x - NUT_X) / STRING_LEN, "mouse");
      return;
    }
    hoverBridge = hitTestBridge(pos.x, pos.y);
    if (hoverBridge) canvas.style.cursor = "grab";
    else if (pos.x >= NUT_X && pos.x <= TAIL_X && Math.abs(pos.y - STRING_Y) <= 40) canvas.style.cursor = "pointer";
    else canvas.style.cursor = "default";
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

  window.addEventListener("keydown", (e) => {
    if (["ArrowLeft", "ArrowRight", "Space"].includes(e.code)) e.preventDefault();
    if (e.code === "Space" && !e.repeat) {
      pluckLeft();
      return;
    }
    if (e.code === "Enter" && !e.repeat) {
      checkCurrentRatio();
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
  checkRatioBtn.addEventListener("click", checkCurrentRatio);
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
    activeMarkerIndex = 0;
    bridgeRatio = 0.3;
    lastCheckState = null;
    MARKERS.forEach((m) => (m.completed = false));
    progress.mouse = false;
    progress.keys = false;
    progress.pluck = false;
    setFeedback(
      "neutral",
      "🎯",
      "Two marked positions are shown on the string: <strong>A (1/2)</strong> and <strong>B (2/3)</strong>. Move the bridge to <strong>A (1/2)</strong> first."
    );
    updateObjectiveUI();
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

    ctx.fillStyle = "rgba(0, 0, 0, 0.5)";
    roundRect(boxX + 4, boxY + 12, boxW, boxH, 16);
    ctx.fill();

    const wood = ctx.createLinearGradient(0, boxY, 0, boxY + boxH);
    wood.addColorStop(0, "#8d5d36");
    wood.addColorStop(0.18, "#6f4423");
    wood.addColorStop(0.85, "#4c2c16");
    wood.addColorStop(1, "#351e0f");
    ctx.fillStyle = wood;
    roundRect(boxX, boxY, boxW, boxH, 14);
    ctx.fill();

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

    ctx.strokeStyle = "rgba(255, 214, 153, 0.25)";
    ctx.lineWidth = 2;
    roundRect(boxX, boxY, boxW, boxH, 14);
    ctx.stroke();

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

  function drawRulerAndMarkers() {
    const rulerY = 204;

    // Ruler ticks (every 1/12 for neat halves & thirds)
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      const x = NUT_X + t * STRING_LEN;
      const isMajor = i === 0 || i === 6 || i === 8 || i === 12;
      ctx.strokeStyle = isMajor ? "rgba(245, 237, 227, 0.7)" : "rgba(245, 237, 227, 0.22)";
      ctx.lineWidth = isMajor ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(x, rulerY);
      ctx.lineTo(x, rulerY + (isMajor ? 14 : 7));
      ctx.stroke();
    }

    // Draw both marked positions
    MARKERS.forEach((m, idx) => {
      const mx = NUT_X + m.ratio * STRING_LEN;
      const isTarget = idx === activeMarkerIndex && !m.completed;
      const zoneW = TOLERANCE * 2 * STRING_LEN;
      const aligned = isOnMarker(m);

      // Highlight zone behind string
      if (m.completed) {
        ctx.fillStyle = "rgba(92, 214, 141, 0.20)";
      } else if (isTarget && aligned) {
        ctx.fillStyle = "rgba(92, 214, 141, 0.26)";
      } else if (isTarget) {
        ctx.fillStyle = "rgba(244, 185, 95, 0.16)";
      } else {
        ctx.fillStyle = "rgba(255, 255, 255, 0.05)";
      }
      ctx.fillRect(mx - zoneW / 2, 108, zoneW, 88);

      // Dashed vertical marker line
      ctx.save();
      ctx.setLineDash([5, 5]);
      ctx.strokeStyle = m.completed
        ? "#5cd68d"
        : isTarget
        ? aligned
          ? "#5cd68d"
          : "#f4b95f"
        : "rgba(245, 237, 227, 0.35)";
      ctx.lineWidth = isTarget ? 2.2 : 1.5;
      ctx.beginPath();
      ctx.moveTo(mx, 100);
      ctx.lineTo(mx, 200);
      ctx.stroke();
      ctx.restore();

      // Badge above string
      ctx.font = "700 12px 'Segoe UI', system-ui, sans-serif";
      ctx.textAlign = "center";
      const badgeLabel = m.completed ? `${m.id}: ${m.label} ✓` : `${m.id}: ${m.label}`;
      const pillW = m.completed ? 88 : 74;
      ctx.fillStyle = m.completed
        ? "#5cd68d"
        : isTarget
        ? aligned
          ? "#5cd68d"
          : "#f4b95f"
        : "#3a3028";
      roundRect(mx - pillW / 2, 72, pillW, 24, 12);
      ctx.fill();

      ctx.fillStyle = m.completed || isTarget ? "#16100a" : "#d8c8b6";
      ctx.fillText(badgeLabel, mx, 88);

      // Small dot directly on string plane to mark position
      ctx.fillStyle = m.completed || (isTarget && aligned) ? "#5cd68d" : isTarget ? "#f4b95f" : "#b5a392";
      ctx.beginPath();
      ctx.arc(mx, STRING_Y, 4.5, 0, Math.PI * 2);
      ctx.fill();

      // Label under ruler
      ctx.fillStyle = m.completed ? "#5cd68d" : isTarget ? "#f4b95f" : "rgba(245, 237, 227, 0.5)";
      ctx.font = "600 11px 'Segoe UI', system-ui, sans-serif";
      ctx.fillText(`${m.id} (${m.label})`, mx, rulerY + 28);
    });

    ctx.fillStyle = "rgba(245, 237, 227, 0.55)";
    ctx.font = "600 11px 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("0 (Nut)", NUT_X, rulerY + 28);
    ctx.fillText("1 (Tail)", TAIL_X, rulerY + 28);
  }

  function drawFixedBridges() {
    ctx.fillStyle = "#d9c2a3";
    roundRect(NUT_X - 8, STRING_Y - 6, 16, 42, 4);
    ctx.fill();
    ctx.fillStyle = "#9c8568";
    ctx.fillRect(NUT_X - 8, STRING_Y + 28, 16, 8);

    ctx.fillStyle = "#d9c2a3";
    roundRect(TAIL_X - 8, STRING_Y - 6, 16, 42, 4);
    ctx.fill();
    ctx.fillStyle = "#9c8568";
    ctx.fillRect(TAIL_X - 8, STRING_Y + 28, 16, 8);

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

  function drawSegmentString(x1, x2, vib, state) {
    const segLen = x2 - x1;
    const steps = 60;

    if (vib.amp > 1.2) {
      ctx.save();
      ctx.strokeStyle =
        state === "correct"
          ? "rgba(92, 214, 141, 0.5)"
          : state === "incorrect"
          ? "rgba(224, 108, 92, 0.5)"
          : "rgba(244, 185, 95, 0.42)";
      ctx.lineWidth = 6;
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const x = x1 + u * segLen;
        const y = STRING_Y + Math.sin(Math.PI * u) * Math.sin(vib.phase) * vib.amp;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();
    }

    ctx.strokeStyle =
      state === "correct" ? "#a8f0c3" : state === "incorrect" ? "#ffb0a6" : "#f2e1c6";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const x = x1 + u * segLen;
      const y = STRING_Y + Math.sin(Math.PI * u) * Math.sin(vib.phase) * vib.amp;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  function drawMovableBridge() {
    const bx = getBridgeX();
    const target = getActiveMarker();
    const onTarget = isOnMarker(target);
    const isErr = lastCheckState === "incorrect" && feedbackTimer > 0;

    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.beginPath();
    ctx.moveTo(bx - 18, 198);
    ctx.lineTo(bx + 18, 198);
    ctx.lineTo(bx + 11, STRING_Y + 4);
    ctx.lineTo(bx - 11, STRING_Y + 4);
    ctx.closePath();
    ctx.fill();

    const grad = ctx.createLinearGradient(bx - 16, 0, bx + 16, 0);
    if (isErr) {
      grad.addColorStop(0, "#b84637");
      grad.addColorStop(0.5, "#f07e6e");
      grad.addColorStop(1, "#8f3125");
    } else if (onTarget) {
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

    if (hoverBridge || isDragging) {
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    ctx.fillStyle = "#1b1410";
    ctx.fillRect(bx - 3, STRING_Y - 3, 6, 4);

    ctx.fillStyle = isErr ? "#f07e6e" : onTarget ? "#5cd68d" : "#f4b95f";
    ctx.beginPath();
    ctx.arc(bx, 182, 4, 0, Math.PI * 2);
    ctx.fill();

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
    ctx.strokeStyle = `rgba(${ripple.color}, ${ripple.alpha})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(ripple.x, ripple.y, ripple.r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function drawSegmentLabels() {
    const bx = getBridgeX();
    const leftMid = (NUT_X + bx) / 2;
    const rightMid = (bx + TAIL_X) / 2;
    const onTarget = isOnMarker(getActiveMarker());

    ctx.font = "600 12px 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = lastCheckState === "incorrect" && feedbackTimer > 0 ? "#ff9f92" : onTarget ? "#5cd68d" : "#f4b95f";
    ctx.fillText(`Active: ${Math.round(bridgeRatio * 100)}% (${Math.round(getLeftFreq())} Hz)`, leftMid, 128);

    ctx.fillStyle = "rgba(245, 237, 227, 0.5)";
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

  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;

    if (feedbackTimer > 0) feedbackTimer = Math.max(0, feedbackTimer - dt);

    const fine = keys.has("ShiftLeft") || keys.has("ShiftRight");
    const speed = fine ? 0.08 : 0.34;
    let delta = 0;
    if (keys.has("ArrowLeft") || keys.has("KeyA")) delta -= speed * dt;
    if (keys.has("ArrowRight") || keys.has("KeyD")) delta += speed * dt;
    if (delta !== 0) {
      setBridgeRatio(bridgeRatio + delta, "keys");
    }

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

    const leftState =
      lastCheckState === "incorrect" && feedbackTimer > 0
        ? "incorrect"
        : isOnMarker(getActiveMarker())
        ? "correct"
        : "normal";

    drawBackground();
    drawSoundbox();
    drawRulerAndMarkers();
    drawFixedBridges();
    drawSegmentString(NUT_X, getBridgeX(), vibLeft, leftState);
    drawSegmentString(getBridgeX(), TAIL_X, vibRight, "normal");
    drawMovableBridge();
    drawRipple();
    drawSegmentLabels();

    requestAnimationFrame(loop);
  }

  updateObjectiveUI();
  updateReadouts();
  updateChecklistUI();
  requestAnimationFrame(loop);
})();
