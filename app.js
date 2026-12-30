(() => {
  const canvas = document.getElementById("monochordCanvas");
  const ctx = canvas.getContext("2d");

  // UI elements
  const timerBox = document.getElementById("timerBox");
  const timerText = document.getElementById("timerText");
  const scoreText = document.getElementById("scoreText");
  const errorBox = document.getElementById("errorBox");
  const errorText = document.getElementById("errorText");
  const activeStringText = document.getElementById("activeStringText");
  const ratioText = document.getElementById("ratioText");
  const muteBtn = document.getElementById("muteBtn");

  const lockActiveBtn = document.getElementById("lockActiveBtn");
  const pluckActiveBtn = document.getElementById("pluckActiveBtn");
  const switchStringBtn = document.getElementById("switchStringBtn");
  const restartBtn = document.getElementById("restartBtn");

  const feedbackBanner = document.getElementById("feedbackBanner");
  const fbIcon = document.getElementById("fbIcon");
  const fbText = document.getElementById("fbText");

  const chipS1 = document.getElementById("chipS1");
  const chipS2 = document.getElementById("chipS2");
  const chipS3 = document.getElementById("chipS3");
  const chipS4 = document.getElementById("chipS4");
  const chipNoErr = document.getElementById("chipNoErr");

  const resultModal = document.getElementById("resultModal");
  const modalIcon = document.getElementById("modalIcon");
  const modalTitle = document.getElementById("modalTitle");
  const modalSub = document.getElementById("modalSub");
  const modalScore = document.getElementById("modalScore");
  const modalErrors = document.getElementById("modalErrors");
  const modalTime = document.getElementById("modalTime");
  const modalDesc = document.getElementById("modalDesc");
  const continueBtn = document.getElementById("continueBtn");
  const replayBtn = document.getElementById("replayBtn");

  // Geometry
  const W = canvas.width;
  const H = canvas.height;
  const NUT_X = 120;
  const TAIL_X = W - 110;
  const STRING_LEN = TAIL_X - NUT_X;

  // Game rules
  const MIN_RATIO = 0.15;
  const MAX_RATIO = 0.85;
  const TOLERANCE = 0.025; // +/- 2.5%
  const PERFECT_TOL = 0.009; // +/- 0.9% for bonus points
  const PUZZLE_DURATION = 75;

  // Four vibrating strings with distinct target ratios
  const strings = [
    {
      id: 0,
      name: "String 1",
      noteOpen: "A3",
      baseFreq: 220,
      targetRatio: 0.5,
      targetLabel: "1/2",
      targetName: "Octave (A4)",
      y: 112,
      startRatio: 0.24,
      ratio: 0.24,
      locked: false,
      lastState: null,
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
      y: 214,
      startRatio: 0.34,
      ratio: 0.34,
      locked: false,
      lastState: null,
      flashTimer: 0,
      vib: { amp: 0, phase: 0, freq: 1 },
      accent: "#7bc8f6",
    },
    {
      id: 2,
      name: "String 3",
      noteOpen: "G3",
      baseFreq: 196,
      targetRatio: 3 / 4,
      targetLabel: "3/4",
      targetName: "Fourth (C4)",
      y: 316,
      startRatio: 0.42,
      ratio: 0.42,
      locked: false,
      lastState: null,
      flashTimer: 0,
      vib: { amp: 0, phase: 0, freq: 1 },
      accent: "#d69df5",
    },
    {
      id: 3,
      name: "String 4",
      noteOpen: "C4",
      baseFreq: 261.63,
      targetRatio: 4 / 5,
      targetLabel: "4/5",
      targetName: "Major 3rd (E4)",
      y: 418,
      startRatio: 0.48,
      ratio: 0.48,
      locked: false,
      lastState: null,
      flashTimer: 0,
      vib: { amp: 0, phase: 0, freq: 1 },
      accent: "#f59d9d",
    },
  ];

  // State
  let activeIndex = 0;
  let draggingIndex = -1;
  let hoverIndex = -1;
  let muted = false;

  let score = 0;
  let errors = 0;
  let timeLeft = PUZZLE_DURATION;
  let timerStarted = false;
  let gameOver = false;
  let freePlay = false;

  const keys = new Set();
  const floatingTexts = [];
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

  function playStringTone(freq, duration = 1.5) {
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
    g2.gain.value = 0.18;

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
    osc.frequency.linearRampToValueAtTime(108, now + 0.2);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.12, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  function getBridgeX(s) {
    return NUT_X + s.ratio * STRING_LEN;
  }

  function getFreq(s) {
    return s.baseFreq / s.ratio;
  }

  function getDiff(s) {
    return Math.abs(s.ratio - s.targetRatio);
  }

  function isOnTarget(s) {
    return getDiff(s) <= TOLERANCE;
  }

  function isPerfect(s) {
    return getDiff(s) <= PERFECT_TOL;
  }

  function formatTime(sec) {
    const t = Math.max(0, Math.ceil(sec));
    const m = Math.floor(t / 60);
    const s = t % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  }

  function spawnFloat(x, y, text, color) {
    floatingTexts.push({ x, y, text, color, alpha: 1, vy: -42 });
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

  function startTimerIfNeeded() {
    if (!timerStarted && !gameOver && !freePlay) {
      timerStarted = true;
    }
  }

  function updateUI() {
    const s = strings[activeIndex];
    activeStringText.textContent = s.name;
    ratioText.textContent = s.ratio.toFixed(2);
    scoreText.textContent = score;
    errorText.textContent = errors;
    errorBox.classList.toggle("has-error", errors > 0);

    timerText.textContent = formatTime(timeLeft);
    timerBox.classList.toggle("warning", !gameOver && !freePlay && timeLeft <= 20 && timeLeft > 10);
    timerBox.classList.toggle("danger", !gameOver && !freePlay && timeLeft <= 10);

    chipS1.classList.toggle("done", strings[0].locked);
    chipS2.classList.toggle("done", strings[1].locked);
    chipS3.classList.toggle("done", strings[2].locked);
    chipS4.classList.toggle("done", strings[3].locked);
    chipNoErr.classList.toggle("done", errors === 0 && strings.every((st) => st.locked));
  }

  function setBridgeRatio(idx, next) {
    const s = strings[idx];
    if (s.locked && !freePlay) return;
    startTimerIfNeeded();
    const clamped = Math.max(MIN_RATIO, Math.min(MAX_RATIO, next));
    if (Math.abs(clamped - s.ratio) > 0.0005) {
      s.ratio = clamped;
      s.lastState = null;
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
    s.vib.amp = 16;
    s.vib.phase = 0;
    s.vib.freq = Math.max(0.22, freq / 900);
    playStringTone(freq);
    triggerRipple((NUT_X + getBridgeX(s)) / 2, s.y, isOnTarget(s) ? "92, 214, 141" : "244, 185, 95");
  }

  function showModal(won) {
    gameOver = true;
    modalScore.textContent = score;
    modalErrors.textContent = errors;
    modalTime.textContent = formatTime(timeLeft);

    if (won) {
      const flawless = errors === 0;
      modalIcon.textContent = flawless ? "🏆" : "🎉";
      modalTitle.textContent = "Level Complete!";
      modalTitle.style.color = "#5cd68d";
      modalSub.textContent = flawless
        ? "All 4 string divisions completed with ZERO errors!"
        : `All 4 string divisions completed with ${errors} error${errors > 1 ? "s" : ""}.`;
      modalDesc.textContent = flawless
        ? "Flawless! You earned the +100 Flawless Bonus plus time and precision bonuses."
        : "Replay and lock all 4 strings with 0 errors to earn the +100 Flawless Bonus.";
    } else {
      modalIcon.textContent = "⏰";
      modalTitle.textContent = "Time's Up!";
      modalTitle.style.color = "#f07e6e";
      modalSub.textContent = "The countdown reached 0:00 before all 3 strings were locked.";
      modalDesc.textContent = "Use Arrow keys + Shift for fine tuning, and lock each string accurately!";
    }
    resultModal.classList.remove("hidden");
  }

  function lockActiveString() {
    if (gameOver && !freePlay) return;
    startTimerIfNeeded();
    const s = strings[activeIndex];
    if (s.locked) {
      const nextIdx = strings.findIndex((st) => !st.locked);
      if (nextIdx !== -1) {
        activeIndex = nextIdx;
        updateUI();
      }
      return;
    }

    if (isOnTarget(s)) {
      s.locked = true;
      s.lastState = "correct";
      s.flashTimer = 1.0;

      let gained = 100;
      const perfect = isPerfect(s);
      if (perfect) gained += 50;
      score += gained;

      const bx = getBridgeX(s);
      spawnFloat(
        bx,
        s.y - 26,
        perfect ? `+${gained} PERFECT!` : `+${gained} ✓`,
        perfect ? "#ffd085" : "#5cd68d"
      );
      playStringTone(getFreq(s), 1.6);
      triggerRipple(bx, s.y, "92, 214, 141");

      if (strings.every((st) => st.locked)) {
        const timeBonus = Math.round(timeLeft) * 5;
        const flawlessBonus = errors === 0 ? 100 : 0;
        score += timeBonus + flawlessBonus;
        setFeedback(
          "correct",
          "🏆",
          `<strong>All 3 divisions locked!</strong> +${timeBonus} time bonus${flawlessBonus ? " +100 Flawless Bonus!" : "."}`
        );
        updateUI();
        if (!freePlay) {
          setTimeout(() => showModal(true), 650);
        }
        return;
      }

      const nextIdx = strings.findIndex((st) => !st.locked);
      setFeedback(
        "correct",
        "✅",
        `<strong>${s.name} locked!</strong> (${perfect ? "Dead-center +50 bonus!" : "+100 pts"}) Now align <strong>${strings[nextIdx].name} (${strings[nextIdx].targetLabel})</strong>.`
      );
      activeIndex = nextIdx;
      updateUI();
    } else {
      errors += 1;
      s.lastState = "incorrect";
      s.flashTimer = 1.0;
      playErrorBuzz();
      const diff = s.targetRatio - s.ratio;
      const dir = diff > 0 ? "right →" : "← left";
      const pct = Math.abs(Math.round(diff * 100));
      spawnFloat(getBridgeX(s), s.y - 24, "ERROR!", "#ff9c8f");
      triggerRipple(getBridgeX(s), s.y, "224, 108, 92");
      setFeedback(
        "incorrect",
        "❌",
        `<strong>Positioning Error!</strong> ${s.name} is ${pct}% too far ${dir === "right →" ? "left" : "right"}. Move <strong>${pct}% ${dir}</strong> to hit <strong>${s.targetLabel}</strong>.`
      );
      updateUI();
    }
  }

  function resetGame() {
    resultModal.classList.add("hidden");
    score = 0;
    errors = 0;
    timeLeft = PUZZLE_DURATION;
    timerStarted = false;
    gameOver = false;
    freePlay = false;
    activeIndex = 0;
    floatingTexts.length = 0;
    strings.forEach((s) => {
      s.ratio = s.startRatio;
      s.locked = false;
      s.lastState = null;
      s.flashTimer = 0;
    });
    setFeedback(
      "neutral",
      "🎯",
      "Position each bridge at its target ratio, then press <strong>Enter</strong> (or <strong>Lock Active</strong>) to score it without errors!"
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
      if (Math.abs(x - getBridgeX(s)) <= 28 && Math.abs(y - (s.y + 10)) <= 36) {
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
      if (!strings[hit].locked || freePlay) {
        draggingIndex = hit;
        canvas.setPointerCapture(e.pointerId);
        canvas.style.cursor = "grabbing";
      }
      updateUI();
      return;
    }
    for (let i = 0; i < strings.length; i++) {
      const s = strings[i];
      if (pos.x >= NUT_X && pos.x <= TAIL_X && Math.abs(pos.y - s.y) <= 28) {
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
      setBridgeRatio(draggingIndex, (pos.x - NUT_X) / STRING_LEN);
      return;
    }
    hoverIndex = hitTestBridge(pos.x, pos.y);
    if (hoverIndex !== -1 && (!strings[hoverIndex].locked || freePlay)) canvas.style.cursor = "grab";
    else canvas.style.cursor = "default";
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

  window.addEventListener("keydown", (e) => {
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Space"].includes(e.code)) {
      e.preventDefault();
    }
    if (e.code === "ArrowUp" || e.code === "KeyW") {
      activeIndex = (activeIndex + strings.length - 1) % strings.length;
      updateUI();
      return;
    }
    if (e.code === "ArrowDown" || e.code === "KeyS") {
      activeIndex = (activeIndex + 1) % strings.length;
      updateUI();
      return;
    }
    if (e.code === "Space" && !e.repeat) {
      pluckString(activeIndex);
      return;
    }
    if (e.code === "Enter" && !e.repeat) {
      lockActiveString();
      return;
    }
    keys.add(e.code);
  });

  window.addEventListener("keyup", (e) => keys.delete(e.code));

  lockActiveBtn.addEventListener("click", lockActiveString);
  pluckActiveBtn.addEventListener("click", () => pluckString(activeIndex));
  switchStringBtn.addEventListener("click", () => {
    activeIndex = (activeIndex + 1) % strings.length;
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

  // Rendering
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

    const boxX = 72;
    const boxY = 42;
    const boxW = W - 144;
    const boxH = 446;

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

    // Shared end bridges
    ctx.fillStyle = "#d9c2a3";
    roundRect(NUT_X - 8, 60, 16, 408, 4);
    ctx.fill();
    roundRect(TAIL_X - 8, 60, 16, 408, 4);
    ctx.fill();
  }

  function drawStringRow(s, idx) {
    const isActive = idx === activeIndex;
    const aligned = isOnTarget(s);
    const isErr = s.lastState === "incorrect" && s.flashTimer > 0;
    const bx = getBridgeX(s);
    const tx = NUT_X + s.targetRatio * STRING_LEN;
    const zoneW = TOLERANCE * 2 * STRING_LEN;

    if (isActive) {
      ctx.fillStyle = "rgba(255, 255, 255, 0.05)";
      roundRect(NUT_X - 18, s.y - 48, STRING_LEN + 36, 96, 10);
      ctx.fill();
    }

    // String label
    ctx.font = "700 13px 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = "right";
    ctx.fillStyle = s.locked ? "#5cd68d" : isActive ? s.accent : "rgba(245, 237, 227, 0.65)";
    ctx.fillText(s.locked ? `${s.name} ✓` : s.name, NUT_X - 18, s.y - 2);
    ctx.font = "600 11px 'Segoe UI', system-ui, sans-serif";
    ctx.fillStyle = "rgba(245, 237, 227, 0.5)";
    ctx.fillText(s.noteOpen, NUT_X - 18, s.y + 14);

    // Target zone
    ctx.fillStyle = s.locked || aligned ? "rgba(92, 214, 141, 0.24)" : "rgba(244, 185, 95, 0.13)";
    ctx.fillRect(tx - zoneW / 2, s.y - 34, zoneW, 66);

    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = s.locked || aligned ? "#5cd68d" : s.accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(tx, s.y - 34);
    ctx.lineTo(tx, s.y + 32);
    ctx.stroke();
    ctx.restore();

    // Target badge
    ctx.font = "700 11px 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = "center";
    const pillText = s.locked ? `${s.targetLabel} LOCKED ✓` : `TARGET: ${s.targetLabel}`;
    const pillW = s.locked ? 96 : 86;
    ctx.fillStyle = s.locked || aligned ? "#5cd68d" : s.accent;
    roundRect(tx - pillW / 2, s.y - 52, pillW, 19, 9);
    ctx.fill();
    ctx.fillStyle = "#16100a";
    ctx.fillText(pillText, tx, s.y - 39);

    // String segments
    drawSegment(NUT_X, bx, s.y, s.vib, isErr ? "incorrect" : s.locked || aligned ? "correct" : s.accent);
    drawSegment(bx, TAIL_X, s.y, { amp: 0, phase: 0 }, "#8b7a68");

    ctx.font = "600 11px 'Segoe UI', system-ui, sans-serif";
    ctx.fillStyle = isErr ? "#ff9f92" : s.locked || aligned ? "#5cd68d" : "rgba(245, 237, 227, 0.85)";
    ctx.fillText(`${Math.round(s.ratio * 100)}% (${Math.round(getFreq(s))} Hz)`, (NUT_X + bx) / 2, s.y - 16);

    // Movable bridge
    const grad = ctx.createLinearGradient(bx - 14, 0, bx + 14, 0);
    if (isErr) {
      grad.addColorStop(0, "#b84637");
      grad.addColorStop(0.5, "#f07e6e");
      grad.addColorStop(1, "#8f3125");
    } else if (s.locked || aligned) {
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
    ctx.moveTo(bx - 14, s.y + 26);
    ctx.lineTo(bx + 14, s.y + 26);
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
    ctx.strokeStyle = color === "correct" ? "#a8f0c3" : color === "incorrect" ? "#ffb0a6" : color;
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

  function drawFloatingTexts() {
    ctx.font = "800 14px 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = "center";
    floatingTexts.forEach((ft) => {
      ctx.save();
      ctx.globalAlpha = ft.alpha;
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    });
  }

  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;

    if (timerStarted && !gameOver && !freePlay) {
      timeLeft -= dt;
      if (timeLeft <= 0) {
        timeLeft = 0;
        playErrorBuzz();
        showModal(false);
      }
      updateUI();
    }

    if (!gameOver || freePlay) {
      const fine = keys.has("ShiftLeft") || keys.has("ShiftRight");
      const speed = fine ? 0.08 : 0.34;
      let delta = 0;
      if (keys.has("ArrowLeft") || keys.has("KeyA")) delta -= speed * dt;
      if (keys.has("ArrowRight") || keys.has("KeyD")) delta += speed * dt;
      if (delta !== 0) {
        setBridgeRatio(activeIndex, strings[activeIndex].ratio + delta);
      }
    }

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

    for (let i = floatingTexts.length - 1; i >= 0; i--) {
      const ft = floatingTexts[i];
      ft.y += ft.vy * dt;
      ft.alpha -= 0.9 * dt;
      if (ft.alpha <= 0) floatingTexts.splice(i, 1);
    }

    drawBackgroundAndBox();
    strings.forEach((s, idx) => drawStringRow(s, idx));
    drawRipple();
    drawFloatingTexts();

    requestAnimationFrame(loop);
  }

  updateUI();
  requestAnimationFrame(loop);
})();
