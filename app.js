(() => {
  const canvas = document.getElementById("monochordCanvas");
  const ctx = canvas.getContext("2d");

  // UI elements
  const timerBox = document.getElementById("timerBox");
  const timerText = document.getElementById("timerText");
  const activeStringText = document.getElementById("activeStringText");
  const ratioText = document.getElementById("ratioText");
  const freqText = document.getElementById("freqText");
  const muteBtn = document.getElementById("muteBtn");

  const checkBothBtn = document.getElementById("checkBothBtn");
  const pluckActiveBtn = document.getElementById("pluckActiveBtn");
  const switchStringBtn = document.getElementById("switchStringBtn");
  const restartBtn = document.getElementById("restartBtn");

  const feedbackBanner = document.getElementById("feedbackBanner");
  const fbIcon = document.getElementById("fbIcon");
  const fbText = document.getElementById("fbText");

  const chipS1 = document.getElementById("chipS1");
  const chipS2 = document.getElementById("chipS2");
  const chipMouse = document.getElementById("chipMouse");
  const chipKeys = document.getElementById("chipKeys");

  const resultModal = document.getElementById("resultModal");
  const modalIcon = document.getElementById("modalIcon");
  const modalTitle = document.getElementById("modalTitle");
  const modalSub = document.getElementById("modalSub");
  const modalDesc = document.getElementById("modalDesc");
  const continueBtn = document.getElementById("continueBtn");
  const replayBtn = document.getElementById("replayBtn");

  // Canvas geometry
  const W = canvas.width;
  const H = canvas.height;
  const NUT_X = 120;
  const TAIL_X = W - 110;
  const STRING_LEN = TAIL_X - NUT_X;

  // Monochord constants
  const MIN_RATIO = 0.15;
  const MAX_RATIO = 0.85;
  const TOLERANCE = 0.025; // +/- 2.5%
  const PUZZLE_DURATION = 45; // seconds

  // Two vibrating strings with different target ratios
  const strings = [
    {
      id: 0,
      name: "String 1",
      noteOpen: "A3",
      baseFreq: 220,
      targetRatio: 0.5,
      targetLabel: "1/2",
      targetName: "Octave (A4)",
      y: 148,
      ratio: 0.28,
      locked: false,
      lastState: null, // "correct" | "incorrect" | null
      flashTimer: 0,
      vib: { amp: 0, phase: 0, freq: 1 },
      accent: "#f4b95f",
    },
    {
      id: 1,
      name: "String 2",
      noteOpen: "D3",
      baseFreq: 146.83,
      targetRatio: 2 / 3,
      targetLabel: "2/3",
      targetName: "Fifth (A3)",
      y: 274,
      ratio: 0.36,
      locked: false,
      lastState: null,
      flashTimer: 0,
      vib: { amp: 0, phase: 0, freq: 1 },
      accent: "#7bc8f6",
    },
  ];

  // State
  let activeIndex = 0;
  let draggingIndex = -1;
  let hoverIndex = -1;
  let muted = false;

  let timeLeft = PUZZLE_DURATION;
  let timerStarted = false;
  let gameOver = false;
  let freePlay = false;

  const progress = { mouse: false, keys: false };
  const keys = new Set();
  let ripple = { active: false, x: 0, y: 0, r: 0, alpha: 0, color: "244, 185, 95" };

  // Web Audio
  let audioCtx = null;
  function ensureAudio() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
  }

  function playStringTone(freq, duration = 1.6) {
    if (muted) return;
    ensureAudio();
    if (!audioCtx) return;

    const now = audioCtx.currentTime;
    const master = audioCtx.createGain();
    master.gain.setValueAtTime(0.001, now);
    master.gain.linearRampToValueAtTime(0.24, now + 0.012);
    master.gain.exponentialRampToValueAtTime(0.0008, now + duration);

    const filter = audioCtx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(Math.min(freq * 7, 5600), now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(freq * 1.5, 360), now + duration * 0.8);

    const osc1 = audioCtx.createOscillator();
    osc1.type = "triangle";
    osc1.frequency.setValueAtTime(freq, now);

    const osc2 = audioCtx.createOscillator();
    osc2.type = "sawtooth";
    osc2.frequency.setValueAtTime(freq, now);
    const g2 = audioCtx.createGain();
    g2.gain.value = 0.2;

    osc1.connect(filter);
    osc2.connect(g2);
    g2.connect(filter);
    filter.connect(master);
    master.connect(audioCtx.destination);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + duration + 0.05);
    osc2.stop(now + duration + 0.05);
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
    osc.frequency.linearRampToValueAtTime(110, now + 0.18);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  function getBridgeX(s) {
    return NUT_X + s.ratio * STRING_LEN;
  }

  function getFreq(s) {
    return s.baseFreq / s.ratio;
  }

  function isOnTarget(s) {
    return Math.abs(s.ratio - s.targetRatio) <= TOLERANCE;
  }

  function formatTime(sec) {
    const t = Math.max(0, Math.ceil(sec));
    const m = Math.floor(t / 60);
    const s = t % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  }

  function startTimerIfNeeded() {
    if (!timerStarted && !gameOver && !freePlay) {
      timerStarted = true;
    }
  }

  function setFeedback(type, icon, htmlText) {
    feedbackBanner.className = `feedback-banner ${type}`;
    fbIcon.textContent = icon;
    fbText.innerHTML = htmlText;
    if (type === "incorrect") {
      feedbackBanner.style.animation = "none";
      void feedbackBanner.offsetWidth;
      feedbackBanner.style.animation = "";
    }
  }

  function updateUI() {
    const s = strings[activeIndex];
    const f = Math.round(getFreq(s));
    activeStringText.textContent = s.name;
    ratioText.textContent = s.ratio.toFixed(2);
    freqText.textContent = isOnTarget(s) ? `${f} Hz ✓` : `${f} Hz`;
    freqText.style.color = isOnTarget(s) ? "#5cd68d" : s.accent;

    timerText.textContent = formatTime(timeLeft);
    timerBox.classList.toggle("warning", !gameOver && !freePlay && timeLeft <= 15 && timeLeft > 10);
    timerBox.classList.toggle("danger", !gameOver && !freePlay && timeLeft <= 10);

    chipS1.classList.toggle("done", strings[0].locked || isOnTarget(strings[0]));
    chipS2.classList.toggle("done", strings[1].locked || isOnTarget(strings[1]));
    chipMouse.classList.toggle("done", progress.mouse);
    chipKeys.classList.toggle("done", progress.keys);
  }

  function setBridgeRatio(idx, next, source) {
    startTimerIfNeeded();
    const s = strings[idx];
    const clamped = Math.max(MIN_RATIO, Math.min(MAX_RATIO, next));
    if (Math.abs(clamped - s.ratio) > 0.0005) {
      s.ratio = clamped;
      s.lastState = null;
      if (source === "mouse") progress.mouse = true;
      if (source === "keys") progress.keys = true;
      updateUI();
    }
  }

  function triggerRipple(x, y, color) {
    ripple = { active: true, x, y, r: 6, alpha: 0.8, color };
  }

  function pluckString(idx) {
    startTimerIfNeeded();
    const s = strings[idx];
    const freq = getFreq(s);
    s.vib.amp = 18;
    s.vib.phase = 0;
    s.vib.freq = Math.max(0.22, freq / 900);
    playStringTone(freq);
    triggerRipple((NUT_X + getBridgeX(s)) / 2, s.y, isOnTarget(s) ? "92, 214, 141" : "244, 185, 95");
  }

  function showModal(won) {
    gameOver = true;
    if (won) {
      const used = Math.round(PUZZLE_DURATION - timeLeft);
      modalIcon.textContent = "🎉";
      modalTitle.textContent = "Puzzle Complete!";
      modalTitle.style.color = "#5cd68d";
      modalSub.innerHTML = `Both strings tuned accurately with <strong>${formatTime(timeLeft)}</strong> remaining!`;
      modalDesc.textContent = `Completed in ${used} seconds. You positioned String 1 at 1/2 (Octave) and String 2 at 2/3 (Perfect Fifth).`;
    } else {
      modalIcon.textContent = "⏰";
      modalTitle.textContent = "Time's Up!";
      modalTitle.style.color = "#f07e6e";
      modalSub.innerHTML = `The countdown reached <strong>0:00</strong> before both strings were locked.`;
      modalDesc.textContent = `Try again — use Arrow keys or drag both bridges to 1/2 (0.50) and 2/3 (0.67).`;
    }
    resultModal.classList.remove("hidden");
  }

  function checkBothStrings() {
    if (gameOver && !freePlay) return;
    startTimerIfNeeded();

    const ok1 = isOnTarget(strings[0]);
    const ok2 = isOnTarget(strings[1]);

    strings[0].lastState = ok1 ? "correct" : "incorrect";
    strings[1].lastState = ok2 ? "correct" : "incorrect";
    strings[0].flashTimer = 1.2;
    strings[1].flashTimer = 1.2;

    if (ok1 && ok2) {
      strings[0].locked = true;
      strings[1].locked = true;
      playStringTone(getFreq(strings[0]), 1.6);
      setTimeout(() => playStringTone(getFreq(strings[1]), 1.6), 120);
      triggerRipple(getBridgeX(strings[0]), strings[0].y, "92, 214, 141");
      setFeedback("correct", "✅", `<strong>Correct!</strong> Both strings match their target ratios: <strong>String 1 = 1/2</strong> and <strong>String 2 = 2/3</strong>!`);
      updateUI();
      if (!freePlay) {
        setTimeout(() => showModal(true), 600);
      }
      return;
    }

    playErrorBuzz();
    const hints = [];
    strings.forEach((s, idx) => {
      if (isOnTarget(s)) {
        hints.push(`<strong>${s.name} ✓</strong>`);
      } else {
        const diff = s.targetRatio - s.ratio;
        const dir = diff > 0 ? "right →" : "← left";
        const pct = Math.abs(Math.round(diff * 100));
        hints.push(`<strong>${s.name}</strong>: move ${pct}% ${dir}`);
        if (idx === 0 && ok2) activeIndex = 0;
        if (idx === 1 && ok1) activeIndex = 1;
      }
    });
    setFeedback("incorrect", "❌", `<strong>Not quite!</strong> ${hints.join(" &nbsp;|&nbsp; ")}`);
    updateUI();
  }

  function resetGame() {
    resultModal.classList.add("hidden");
    timeLeft = PUZZLE_DURATION;
    timerStarted = false;
    gameOver = false;
    freePlay = false;
    activeIndex = 0;
    strings[0].ratio = 0.28;
    strings[1].ratio = 0.36;
    strings.forEach((s) => {
      s.locked = false;
      s.lastState = null;
      s.flashTimer = 0;
    });
    progress.mouse = false;
    progress.keys = false;
    setFeedback(
      "neutral",
      "⏱️",
      "Timer starts on your first move. Set <strong>String 1 → 1/2</strong> and <strong>String 2 → 2/3</strong>, then click <strong>Check Both Strings</strong> or press <strong>Enter</strong>."
    );
    updateUI();
  }

  // Pointer interaction
  function getCanvasPos(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (W / rect.width),
      y: (e.clientY - rect.top) * (H / rect.height),
    };
  }

  function hitTestBridge(x, y) {
    for (let i = 0; i < strings.length; i++) {
      const s = strings[i];
      const bx = getBridgeX(s);
      if (Math.abs(x - bx) <= 28 && Math.abs(y - (s.y + 10)) <= 42) {
        return i;
      }
    }
    return -1;
  }

  canvas.addEventListener("pointerdown", (e) => {
    ensureAudio();
    if (gameOver && !freePlay) return;
    const pos = getCanvasPos(e);
    const hit = hitTestBridge(pos.x, pos.y);
    if (hit !== -1) {
      activeIndex = hit;
      draggingIndex = hit;
      canvas.setPointerCapture(e.pointerId);
      canvas.style.cursor = "grabbing";
      updateUI();
      return;
    }
    // Check if player clicked on either string to select & pluck it
    for (let i = 0; i < strings.length; i++) {
      const s = strings[i];
      if (pos.x >= NUT_X && pos.x <= TAIL_X && Math.abs(pos.y - s.y) <= 32) {
        activeIndex = i;
        pluckString(i);
        updateUI();
        return;
      }
    }
  });

  canvas.addEventListener("pointermove", (e) => {
    const pos = getCanvasPos(e);
    if (draggingIndex !== -1) {
      setBridgeRatio(draggingIndex, (pos.x - NUT_X) / STRING_LEN, "mouse");
      return;
    }
    hoverIndex = hitTestBridge(pos.x, pos.y);
    if (hoverIndex !== -1) canvas.style.cursor = "grab";
    else {
      const nearString = strings.some((s) => pos.x >= NUT_X && pos.x <= TAIL_X && Math.abs(pos.y - s.y) <= 28);
      canvas.style.cursor = nearString ? "pointer" : "default";
    }
  });

  function stopDrag(e) {
    if (draggingIndex !== -1) {
      draggingIndex = -1;
      try { canvas.releasePointerCapture(e.pointerId); } catch (_) {}
      canvas.style.cursor = hoverIndex !== -1 ? "grab" : "default";
    }
  }
  canvas.addEventListener("pointerup", stopDrag);
  canvas.addEventListener("pointercancel", stopDrag);

  // Keyboard controls
  window.addEventListener("keydown", (e) => {
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Space"].includes(e.code)) {
      e.preventDefault();
    }
    if (e.code === "ArrowUp" || e.code === "ArrowDown" || e.code === "KeyW" || e.code === "KeyS") {
      activeIndex = activeIndex === 0 ? 1 : 0;
      updateUI();
      return;
    }
    if (e.code === "Space" && !e.repeat) {
      pluckString(activeIndex);
      return;
    }
    if (e.code === "Enter" && !e.repeat) {
      checkBothStrings();
      return;
    }
    keys.add(e.code);
  });

  window.addEventListener("keyup", (e) => keys.delete(e.code));

  // Buttons
  checkBothBtn.addEventListener("click", checkBothStrings);
  pluckActiveBtn.addEventListener("click", () => pluckString(activeIndex));
  switchStringBtn.addEventListener("click", () => {
    activeIndex = activeIndex === 0 ? 1 : 0;
    updateUI();
  });
  restartBtn.addEventListener("click", resetGame);
  replayBtn.addEventListener("click", resetGame);
  continueBtn.addEventListener("click", () => {
    resultModal.classList.add("hidden");
    freePlay = true;
    gameOver = false;
  });
  muteBtn.addEventListener("click", () => {
    muted = !muted;
    muteBtn.textContent = muted ? "🔇" : "🔊";
  });

  // Rendering helpers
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

  function drawBackgroundAndBox() {
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#1c1510");
    bg.addColorStop(1, "#120d0a");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Soundbox body behind both strings
    const boxX = 72;
    const boxY = 72;
    const boxW = W - 144;
    const boxH = 286;

    ctx.fillStyle = "rgba(0,0,0,0.48)";
    roundRect(boxX + 4, boxY + 12, boxW, boxH, 16);
    ctx.fill();

    const wood = ctx.createLinearGradient(0, boxY, 0, boxY + boxH);
    wood.addColorStop(0, "#7f522f");
    wood.addColorStop(0.5, "#5a351c");
    wood.addColorStop(1, "#3b2211");
    ctx.fillStyle = wood;
    roundRect(boxX, boxY, boxW, boxH, 14);
    ctx.fill();

    ctx.strokeStyle = "rgba(255, 214, 153, 0.22)";
    ctx.lineWidth = 2;
    roundRect(boxX, boxY, boxW, boxH, 14);
    ctx.stroke();

    // Subtle divider between string lanes
    ctx.strokeStyle = "rgba(255, 220, 175, 0.14)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(NUT_X - 24, 210);
    ctx.lineTo(TAIL_X + 24, 210);
    ctx.stroke();

    // Fixed end bridges (shared wooden nut & tailpiece)
    ctx.fillStyle = "#d9c2a3";
    roundRect(NUT_X - 8, 92, 16, 240, 4);
    ctx.fill();
    roundRect(TAIL_X - 8, 92, 16, 240, 4);
    ctx.fill();
  }

  function drawStringRow(s, idx) {
    const isActive = idx === activeIndex;
    const aligned = isOnTarget(s);
    const isErr = s.lastState === "incorrect" && s.flashTimer > 0;
    const bx = getBridgeX(s);
    const tx = NUT_X + s.targetRatio * STRING_LEN;
    const zoneW = TOLERANCE * 2 * STRING_LEN;

    // Active row highlight
    if (isActive) {
      ctx.fillStyle = "rgba(255, 255, 255, 0.045)";
      roundRect(NUT_X - 20, s.y - 54, STRING_LEN + 40, 108, 10);
      ctx.fill();
    }

    // Left string label
    ctx.font = "700 13px 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = "right";
    ctx.fillStyle = isActive ? s.accent : "rgba(245, 237, 227, 0.65)";
    ctx.fillText(s.name, NUT_X - 18, s.y - 2);
    ctx.font = "600 11px 'Segoe UI', system-ui, sans-serif";
    ctx.fillStyle = "rgba(245, 237, 227, 0.5)";
    ctx.fillText(s.noteOpen, NUT_X - 18, s.y + 14);

    // Target zone behind string
    ctx.fillStyle = aligned
      ? "rgba(92, 214, 141, 0.24)"
      : "rgba(244, 185, 95, 0.14)";
    ctx.fillRect(tx - zoneW / 2, s.y - 38, zoneW, 74);

    // Dashed target line
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = aligned ? "#5cd68d" : s.accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(tx, s.y - 38);
    ctx.lineTo(tx, s.y + 36);
    ctx.stroke();
    ctx.restore();

    // Target pill above
    ctx.font = "700 11px 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = "center";
    const pillText = aligned ? `${s.targetLabel} LOCKED ✓` : `TARGET: ${s.targetLabel}`;
    const pillW = aligned ? 96 : 86;
    ctx.fillStyle = aligned ? "#5cd68d" : s.accent;
    roundRect(tx - pillW / 2, s.y - 58, pillW, 20, 10);
    ctx.fill();
    ctx.fillStyle = "#16100a";
    ctx.fillText(pillText, tx, s.y - 44);

    // Vibrating left segment
    drawSegment(NUT_X, bx, s.y, s.vib, isErr ? "incorrect" : aligned ? "correct" : s.accent);
    // Passive right segment
    drawSegment(bx, TAIL_X, s.y, { amp: 0, phase: 0 }, "#8b7a68");

    // Ratio readout near active segment
    ctx.font = "600 11px 'Segoe UI', system-ui, sans-serif";
    ctx.fillStyle = isErr ? "#ff9f92" : aligned ? "#5cd68d" : "rgba(245, 237, 227, 0.85)";
    ctx.fillText(`${Math.round(s.ratio * 100)}% (${Math.round(getFreq(s))} Hz)`, (NUT_X + bx) / 2, s.y - 18);

    // Movable bridge
    const grad = ctx.createLinearGradient(bx - 14, 0, bx + 14, 0);
    if (isErr) {
      grad.addColorStop(0, "#b84637");
      grad.addColorStop(0.5, "#f07e6e");
      grad.addColorStop(1, "#8f3125");
    } else if (aligned) {
      grad.addColorStop(0, "#3d9c66");
      grad.addColorStop(0.5, "#6ae69c");
      grad.addColorStop(1, "#2f7d51");
    } else {
      grad.addColorStop(0, "#a8742a");
      grad.addColorStop(0.5, s.accent);
      grad.addColorStop(1, "#82551b");
    }
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(bx - 14, s.y + 30);
    ctx.lineTo(bx + 14, s.y + 30);
    ctx.lineTo(bx + 6, s.y - 3);
    ctx.lineTo(bx - 6, s.y - 3);
    ctx.closePath();
    ctx.fill();

    if (isActive || hoverIndex === idx || draggingIndex === idx) {
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = isActive ? 2 : 1.5;
      ctx.stroke();
    }

    ctx.fillStyle = "#1b1410";
    ctx.fillRect(bx - 3, s.y - 3, 6, 4);
  }

  function drawSegment(x1, x2, y0, vib, color) {
    const segLen = x2 - x1;
    const steps = 48;
    ctx.strokeStyle =
      color === "correct" ? "#a8f0c3" : color === "incorrect" ? "#ffb0a6" : color;
    ctx.lineWidth = vib.amp > 1 ? 3 : 2.2;
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const x = x1 + u * segLen;
      const y = y0 + Math.sin(Math.PI * u) * Math.sin(vib.phase) * vib.amp;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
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

  // Main loop
  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;

    // Countdown timer
    if (timerStarted && !gameOver && !freePlay) {
      timeLeft -= dt;
      if (timeLeft <= 0) {
        timeLeft = 0;
        playErrorBuzz();
        showModal(false);
      }
      updateUI();
    }

    // Continuous keyboard movement on active string
    if (!gameOver || freePlay) {
      const fine = keys.has("ShiftLeft") || keys.has("ShiftRight");
      const speed = fine ? 0.08 : 0.34;
      let delta = 0;
      if (keys.has("ArrowLeft") || keys.has("KeyA")) delta -= speed * dt;
      if (keys.has("ArrowRight") || keys.has("KeyD")) delta += speed * dt;
      if (delta !== 0) {
        setBridgeRatio(activeIndex, strings[activeIndex].ratio + delta, "keys");
      }
    }

    // Update string vibrations & flashes
    strings.forEach((s) => {
      if (s.flashTimer > 0) s.flashTimer = Math.max(0, s.flashTimer - dt);
      if (s.vib.amp > 0.05) {
        s.vib.phase += s.vib.freq * 60 * dt * 2.2;
        s.vib.amp *= Math.pow(0.28, dt);
      } else {
        s.vib.amp = 0;
      }
    });

    if (ripple.active) {
      ripple.r += 105 * dt;
      ripple.alpha -= 1.4 * dt;
      if (ripple.alpha <= 0) ripple.active = false;
    }

    drawBackgroundAndBox();
    drawStringRow(strings[0], 0);
    drawStringRow(strings[1], 1);
    drawRipple();

    requestAnimationFrame(loop);
  }

  updateUI();
  requestAnimationFrame(loop);
})();
