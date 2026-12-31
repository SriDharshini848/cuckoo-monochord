(() => {
  const canvas = document.getElementById("monochordCanvas");
  const ctx = canvas.getContext("2d");

  // UI elements
  const timerBox = document.getElementById("timerBox");
  const timerText = document.getElementById("timerText");
  const scoreText = document.getElementById("scoreText");
  const comboText = document.getElementById("comboText");
  const activeNodeText = document.getElementById("activeNodeText");
  const ratioText = document.getElementById("ratioText");
  const muteBtn = document.getElementById("muteBtn");

  const objectiveTitle = document.getElementById("objectiveTitle");
  const feedbackBanner = document.getElementById("feedbackBanner");
  const fbIcon = document.getElementById("fbIcon");
  const fbText = document.getElementById("fbText");

  const chipN1 = document.getElementById("chipN1");
  const chipN2 = document.getElementById("chipN2");
  const chipN3 = document.getElementById("chipN3");
  const chipSwitch = document.getElementById("chipSwitch");

  const lockBtn = document.getElementById("lockBtn");
  const pluckBtn = document.getElementById("pluckBtn");
  const switchBtn = document.getElementById("switchBtn");
  const restartBtn = document.getElementById("restartBtn");

  const resultModal = document.getElementById("resultModal");
  const modalIcon = document.getElementById("modalIcon");
  const modalTitle = document.getElementById("modalTitle");
  const modalSub = document.getElementById("modalSub");
  const modalScore = document.getElementById("modalScore");
  const modalCombo = document.getElementById("modalCombo");
  const replayBtn = document.getElementById("replayBtn");
  const continueBtn = document.getElementById("continueBtn");

  // Canvas dimensions
  const W = canvas.width;
  const H = canvas.height;
  const MIN_RATIO = 0.15;
  const MAX_RATIO = 0.85;
  const TOLERANCE = 0.025;
  const PUZZLE_DURATION = 60;

  // Three connected monochord nodes with visibly different string lengths
  const nodes = [
    {
      id: 0,
      name: "Node 1",
      lengthLabel: "Short",
      noteOpen: "A3",
      baseFreq: 220,
      targetRatio: 5 / 8,
      targetLabel: "5/8",
      boxX: 28,
      boxY: 78,
      boxW: 280,
      boxH: 230,
      nutX: 58,
      tailX: 278,
      stringY: 192,
      startRatio: 0.26,
      ratio: 0.26,
      locked: false,
      lastState: null,
      flashTimer: 0,
      vib: { amp: 0, phase: 0, freq: 1 },
      pendulum: { angle: 0, speed: 1.9, maxAngle: 0.48, pull: 0.045, phase: 0 },
      accent: "#f4b95f",
    },
    {
      id: 1,
      name: "Node 2",
      lengthLabel: "Medium",
      noteOpen: "D3",
      baseFreq: 146.83,
      targetRatio: 5 / 7,
      targetLabel: "5/7",
      boxX: 356,
      boxY: 78,
      boxW: 325,
      boxH: 230,
      nutX: 386,
      tailX: 651,
      stringY: 192,
      startRatio: 0.32,
      ratio: 0.32,
      locked: false,
      lastState: null,
      flashTimer: 0,
      vib: { amp: 0, phase: 0, freq: 1 },
      pendulum: { angle: 0, speed: 2.35, maxAngle: 0.52, pull: 0.055, phase: 1.6 },
      accent: "#7bc8f6",
    },
    {
      id: 2,
      name: "Node 3",
      lengthLabel: "Long",
      noteOpen: "G2",
      baseFreq: 98,
      targetRatio: 8 / 15,
      targetLabel: "8/15",
      boxX: 729,
      boxY: 78,
      boxW: 365,
      boxH: 230,
      nutX: 759,
      tailX: 1064,
      stringY: 192,
      startRatio: 0.38,
      ratio: 0.38,
      locked: false,
      lastState: null,
      flashTimer: 0,
      vib: { amp: 0, phase: 0, freq: 1 },
      pendulum: { angle: 0, speed: 1.55, maxAngle: 0.45, pull: 0.04, phase: 3.1 },
      accent: "#d69df5",
    },
  ];

  // State
  let activeIndex = 0;
  let draggingIndex = -1;
  let hoverIndex = -1;
  let muted = false;
  let completed = false;
  let timedOut = false;
  let freePlay = false;
  let switched = false;
  let timeLeft = PUZZLE_DURATION;
  let timerStarted = false;
  let score = 0;
  let combo = 0;
  let maxCombo = 0;
  let pulsePhase = 0;

  function formatTime(sec) {
    const t = Math.max(0, Math.ceil(sec));
    const m = Math.floor(t / 60);
    const s = t % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  }

  const keys = new Set();
  const floatingTexts = [];
  let audioCtx = null;

  // Two unsynchronized cuckoo weights moving at different rhythms
  const cuckooWeights = [
    {
      label: "W1",
      x: 160,
      dir: 1,
      speed: 230,
      bobPhase: 0,
      bobSpeed: 4.8,
      width: 42,
      height: 54,
      minX: 70,
      maxX: W - 70,
      colorTop: "#e06c5c",
    },
    {
      label: "W2",
      x: W - 180,
      dir: -1,
      speed: 310,
      bobPhase: 1.9,
      bobSpeed: 6.2,
      width: 38,
      height: 50,
      minX: 70,
      maxX: W - 70,
      colorTop: "#f09a4e",
    },
    {
      label: "W3",
      x: W / 2,
      dir: 1,
      speed: 270,
      bobPhase: 3.4,
      bobSpeed: 5.5,
      width: 36,
      height: 48,
      minX: 70,
      maxX: W - 70,
      colorTop: "#c95ca8",
    },
  ];

  function isNodeBlocked(n) {
    const bx = getBridgeX(n);
    return cuckooWeights.some((cw) => Math.abs(cw.x - bx) < cw.width * 0.72);
  }

  function penalizeTime(seconds, n, label) {
    if (freePlay) return;
    timeLeft = Math.max(0, timeLeft - seconds);
    spawnFloat(getBridgeX(n), n.stringY - 34, `${label} -${seconds}s`, "#ff9c8f");
    if (timeLeft <= 0 && !completed && !timedOut) {
      timeLeft = 0;
      timedOut = true;
      modalIcon.textContent = "⏰";
      modalTitle.textContent = "Time's Up!";
      modalTitle.style.color = "#f07e6e";
      modalSub.textContent = "Penalties drained your countdown before all 3 nodes were locked.";
      modalScore.textContent = score;
      modalCombo.textContent = `x${maxCombo}`;
      resultModal.classList.remove("hidden");
    }
  }

  function ensureAudio() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
  }

  function playTone(freq, duration = 1.4) {
    if (muted) return;
    ensureAudio();
    if (!audioCtx) return;
    const now = audioCtx.currentTime;
    const master = audioCtx.createGain();
    master.gain.setValueAtTime(0.001, now);
    master.gain.linearRampToValueAtTime(0.24, now + 0.012);
    master.gain.exponentialRampToValueAtTime(0.0008, now + duration);

    const osc = audioCtx.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq, now);

    const osc2 = audioCtx.createOscillator();
    osc2.type = "sawtooth";
    osc2.frequency.setValueAtTime(freq, now);
    const g2 = audioCtx.createGain();
    g2.gain.value = 0.16;

    const filter = audioCtx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(Math.min(freq * 6, 5200), now);

    osc.connect(filter);
    osc2.connect(g2);
    g2.connect(filter);
    filter.connect(master);
    master.connect(audioCtx.destination);
    osc.start(now);
    osc2.start(now);
    osc.stop(now + duration + 0.05);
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
    osc.frequency.linearRampToValueAtTime(108, now + 0.18);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  function getLen(n) {
    return n.tailX - n.nutX;
  }

  function getBridgeX(n) {
    return n.nutX + n.ratio * getLen(n);
  }

  function getFreq(n) {
    return n.baseFreq / n.ratio;
  }

  function isOnTarget(n) {
    return Math.abs(n.ratio - n.targetRatio) <= TOLERANCE;
  }

  function getNextUnlockedIndex() {
    return nodes.findIndex((n) => !n.locked);
  }

  function spawnFloat(x, y, text, color) {
    floatingTexts.push({ x, y, text, color, alpha: 1, vy: -38 });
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
    const n = nodes[activeIndex];
    scoreText.textContent = score;
    comboText.textContent = `x${combo}`;
    timerText.textContent = formatTime(timeLeft);
    timerBox.classList.toggle("warning", !completed && !timedOut && !freePlay && timeLeft <= 20 && timeLeft > 10);
    timerBox.classList.toggle("danger", !completed && !timedOut && !freePlay && timeLeft <= 10);
    comboText.style.color = combo >= 2 ? "#ffd085" : combo === 1 ? "#5cd68d" : "#b5a392";
    activeNodeText.textContent = n.name;
    activeNodeText.style.color = n.accent;
    ratioText.textContent = n.ratio.toFixed(2);

    chipN1.classList.toggle("done", nodes[0].locked);
    chipN2.classList.toggle("done", nodes[1].locked);
    chipN3.classList.toggle("done", nodes[2].locked);
    chipSwitch.classList.toggle("done", switched);

    const nextIdx = getNextUnlockedIndex();
    if (nextIdx === -1) {
      objectiveTitle.innerHTML = `<strong>Complete!</strong> All 3 connected nodes synchronized.`;
    } else {
      const target = nodes[nextIdx];
      objectiveTitle.innerHTML = `<strong>Order (${nextIdx + 1}/3):</strong> Align and lock <strong>${target.name} (${target.lengthLabel}, ${target.targetLabel})</strong> to extend your combo!`;
    }
  }

  function switchNode(targetIdx) {
    const next = typeof targetIdx === "number" ? targetIdx : (activeIndex + 1) % nodes.length;
    if (next !== activeIndex) {
      activeIndex = next;
      switched = true;
      updateUI();
    }
  }

  function setNodeRatio(idx, next) {
    const n = nodes[idx];
    if (n.locked && !freePlay) return;
    if (!timerStarted && !completed && !timedOut && !freePlay) timerStarted = true;
    const clamped = Math.max(MIN_RATIO, Math.min(MAX_RATIO, next));
    if (Math.abs(clamped - n.ratio) > 0.0005) {
      n.ratio = clamped;
      n.lastState = null;
      updateUI();
    }
  }

  function pluckNode(idx) {
    const n = nodes[idx];
    const f = getFreq(n);
    n.vib.amp = 15;
    n.vib.phase = 0;
    n.vib.freq = Math.max(0.22, f / 900);
    playTone(f);
  }

  function lockActiveNode() {
    if (completed && !freePlay) return;
    const expectedIdx = getNextUnlockedIndex();
    if (expectedIdx === -1) return;

    if (activeIndex !== expectedIdx && !freePlay) {
      playErrorBuzz();
      setFeedback(
        "incorrect",
        "↩️",
        `<strong>Wrong order!</strong> Lock <strong>${nodes[expectedIdx].name} (${nodes[expectedIdx].targetLabel})</strong> before ${nodes[activeIndex].name}.`
      );
      return;
    }

    const n = nodes[activeIndex];
    if (isNodeBlocked(n)) {
      combo = 0;
      n.lastState = "incorrect";
      n.flashTimer = 0.8;
      playErrorBuzz();
      penalizeTime(5, n, "BLOCKED!");
      setFeedback(
        "incorrect",
        "🚧",
        `<strong>Route blocked (-5s)!</strong> A cuckoo weight is over <strong>${n.name}</strong>. Wait for a safe opening!`
      );
      updateUI();
      return;
    }
    if (isOnTarget(n)) {
      n.locked = true;
      n.lastState = "correct";
      n.flashTimer = 1.0;

      combo += 1;
      if (combo > maxCombo) maxCombo = combo;
      const pts = 100 * combo;
      score += pts;

      spawnFloat(
        getBridgeX(n),
        n.stringY - 34,
        combo > 1 ? `+${pts} COMBO x${combo}!` : `+${pts}`,
        combo > 1 ? "#ffd085" : "#5cd68d"
      );
      playTone(getFreq(n), 1.6);

      const nextIdx = getNextUnlockedIndex();
      if (nextIdx === -1) {
        try { localStorage.setItem("cuckoo_level3_unlocked", "true"); } catch (_) {}
        setFeedback("correct", "🔓", `<strong>Level 3 Unlocked!</strong> Final Score: <strong>${score}</strong> • Max Combo: <strong>x${maxCombo}</strong>.`);
        modalIcon.textContent = "🔓";
        modalTitle.textContent = "Level 3 Unlocked!";
        modalTitle.style.color = "#5cd68d";
        modalSub.textContent = `All 3 connected nodes completed with ${formatTime(timeLeft)} remaining!`;
        modalScore.textContent = score;
        modalCombo.textContent = `x${maxCombo}`;
        completed = true;
        updateUI();
        setTimeout(() => resultModal.classList.remove("hidden"), 650);
      } else {
        setFeedback(
          "correct",
          "🔥",
          `<strong>${n.name} locked!</strong> (+${pts} pts, Combo x${combo}). Switch to <strong>${nodes[nextIdx].name} (${nodes[nextIdx].targetLabel})</strong> next!`
        );
        activeIndex = nextIdx;
        switched = true;
        updateUI();
      }
    } else {
      combo = 0;
      n.lastState = "incorrect";
      n.flashTimer = 1.0;
      playErrorBuzz();
      const diff = n.targetRatio - n.ratio;
      const dir = diff > 0 ? "right →" : "← left";
      const pct = Math.abs(Math.round(diff * 100));
      penalizeTime(5, n, "ERROR!");
      setFeedback(
        "incorrect",
        "❌",
        `<strong>Incorrect (-5s)! Combo reset to x0.</strong> Move <strong>${n.name}</strong> bridge <strong>${pct}% ${dir}</strong> to hit <strong>${n.targetLabel}</strong>.`
      );
      updateUI();
    }
  }

  function resetGame() {
    resultModal.classList.add("hidden");
    completed = false;
    timedOut = false;
    freePlay = false;
    switched = false;
    timeLeft = PUZZLE_DURATION;
    timerStarted = false;
    activeIndex = 0;
    score = 0;
    combo = 0;
    maxCombo = 0;
    floatingTexts.length = 0;
    nodes.forEach((n) => {
      n.ratio = n.startRatio;
      n.locked = false;
      n.lastState = null;
      n.flashTimer = 0;
    });
    setFeedback(
      "neutral",
      "🔥",
      "<strong>Puzzle 15:</strong> 3 fast-moving <strong>cuckoo weights</strong> patrol the nodes! Complete all consecutive divisions (<strong>5/8 → 5/7 → 8/15</strong>) before time runs out."
    );
    updateUI();
  }

  // Pointer helpers
  function getCanvasPos(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (W / rect.width),
      y: (e.clientY - rect.top) * (H / rect.height),
    };
  }

  function hitTestBridge(x, y) {
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      if (Math.abs(x - getBridgeX(n)) <= 24 && Math.abs(y - (n.stringY + 10)) <= 38) return i;
    }
    return -1;
  }

  function hitTestNodeBox(x, y) {
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      if (x >= n.boxX && x <= n.boxX + n.boxW && y >= n.boxY && y <= n.boxY + n.boxH) return i;
    }
    return -1;
  }

  canvas.addEventListener("pointerdown", (e) => {
    ensureAudio();
    const pos = getCanvasPos(e);
    const bHit = hitTestBridge(pos.x, pos.y);
    if (bHit !== -1) {
      switchNode(bHit);
      if (!nodes[bHit].locked || freePlay) {
        draggingIndex = bHit;
        canvas.setPointerCapture(e.pointerId);
        canvas.style.cursor = "grabbing";
      }
      return;
    }
    const nHit = hitTestNodeBox(pos.x, pos.y);
    if (nHit !== -1) {
      switchNode(nHit);
      const n = nodes[nHit];
      if (pos.x >= n.nutX && pos.x <= n.tailX && Math.abs(pos.y - n.stringY) <= 30) pluckNode(nHit);
    }
  });

  canvas.addEventListener("pointermove", (e) => {
    const pos = getCanvasPos(e);
    if (draggingIndex !== -1) {
      const n = nodes[draggingIndex];
      setNodeRatio(draggingIndex, (pos.x - n.nutX) / getLen(n));
      return;
    }
    hoverIndex = hitTestBridge(pos.x, pos.y);
    if (hoverIndex !== -1 && (!nodes[hoverIndex].locked || freePlay)) canvas.style.cursor = "grab";
    else if (hitTestNodeBox(pos.x, pos.y) !== -1) canvas.style.cursor = "pointer";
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
    if (["ArrowLeft", "ArrowRight", "Space", "Tab"].includes(e.code)) e.preventDefault();
    if (e.code === "Tab" && !e.repeat) return switchNode();
    if (e.code === "Digit1") return switchNode(0);
    if (e.code === "Digit2") return switchNode(1);
    if (e.code === "Digit3") return switchNode(2);
    if (e.code === "Space" && !e.repeat) return pluckNode(activeIndex);
    if (e.code === "Enter" && !e.repeat) return lockActiveNode();
    keys.add(e.code);
  });
  window.addEventListener("keyup", (e) => keys.delete(e.code));

  lockBtn.addEventListener("click", lockActiveNode);
  pluckBtn.addEventListener("click", () => pluckNode(activeIndex));
  switchBtn.addEventListener("click", () => switchNode());
  restartBtn.addEventListener("click", resetGame);
  replayBtn.addEventListener("click", resetGame);
  continueBtn.addEventListener("click", () => {
    resultModal.classList.add("hidden");
    freePlay = true;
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

  function drawLink(a, b) {
    const x1 = a.boxX + a.boxW;
    const x2 = b.boxX;
    const y = a.stringY;
    const synced = a.locked && b.locked;
    const ready = a.locked && !b.locked;

    ctx.save();
    ctx.strokeStyle = synced ? "#5cd68d" : ready ? b.accent : "rgba(244, 185, 95, 0.35)";
    ctx.lineWidth = synced ? 4 : 2.5;
    ctx.setLineDash(synced ? [] : [5, 5]);
    ctx.lineDashOffset = -pulsePhase * 26;
    ctx.beginPath();
    ctx.moveTo(x1, y);
    ctx.lineTo(x2, y);
    ctx.stroke();
    ctx.restore();

    const midX = (x1 + x2) / 2;
    ctx.fillStyle = synced ? "#5cd68d" : ready ? b.accent : "#3a3028";
    ctx.beginPath();
    ctx.arc(midX, y, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = synced || ready ? "#14100c" : "#e8d9c8";
    ctx.font = "800 12px 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(synced ? "✓" : "→", midX, y + 4);
  }

  function drawNode(n, idx) {
    const isActive = idx === activeIndex;
    const aligned = isOnTarget(n);
    const isErr = n.lastState === "incorrect" && n.flashTimer > 0;
    const bx = getBridgeX(n);
    const tx = n.nutX + n.targetRatio * getLen(n);
    const zoneW = TOLERANCE * 2 * getLen(n);

    ctx.fillStyle = "rgba(0,0,0,0.45)";
    roundRect(n.boxX + 3, n.boxY + 10, n.boxW, n.boxH, 14);
    ctx.fill();

    const wood = ctx.createLinearGradient(0, n.boxY, 0, n.boxY + n.boxH);
    wood.addColorStop(0, "#7c502e");
    wood.addColorStop(0.5, "#57331a");
    wood.addColorStop(1, "#381f0f");
    ctx.fillStyle = wood;
    roundRect(n.boxX, n.boxY, n.boxW, n.boxH, 12);
    ctx.fill();

    ctx.strokeStyle = n.locked ? "#5cd68d" : isActive ? n.accent : "rgba(255, 214, 153, 0.18)";
    ctx.lineWidth = isActive || n.locked ? 3 : 1.5;
    roundRect(n.boxX, n.boxY, n.boxW, n.boxH, 12);
    ctx.stroke();

    ctx.font = "800 12px 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillStyle = n.locked ? "#5cd68d" : n.accent;
    ctx.fillText(`${n.name} • ${n.lengthLabel}${n.locked ? " ✓" : ""}`, n.boxX + 14, n.boxY + 26);

    ctx.textAlign = "right";
    ctx.font = "600 10px 'Segoe UI', system-ui, sans-serif";
    ctx.fillStyle = isActive ? "#ffffff" : "rgba(245, 237, 227, 0.45)";
    ctx.fillText(n.noteOpen, n.boxX + n.boxW - 14, n.boxY + 26);

    // Target zone
    ctx.fillStyle = n.locked || aligned ? "rgba(92, 214, 141, 0.24)" : "rgba(244, 185, 95, 0.14)";
    ctx.fillRect(tx - zoneW / 2, n.stringY - 36, zoneW, 72);

    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = n.locked || aligned ? "#5cd68d" : n.accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(tx, n.stringY - 38);
    ctx.lineTo(tx, n.stringY + 38);
    ctx.stroke();
    ctx.restore();

    ctx.font = "700 10px 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = n.locked || aligned ? "#5cd68d" : n.accent;
    roundRect(tx - 34, n.stringY - 56, 68, 18, 9);
    ctx.fill();
    ctx.fillStyle = "#16100a";
    ctx.fillText(n.locked ? `${n.targetLabel} ✓` : `TARGET ${n.targetLabel}`, tx, n.stringY - 43);

    // Fixed end bridges
    ctx.fillStyle = "#d9c2a3";
    roundRect(n.nutX - 5, n.stringY - 12, 10, 32, 3);
    ctx.fill();
    roundRect(n.tailX - 5, n.stringY - 12, 10, 32, 3);
    ctx.fill();

    // Strings
    drawSegment(n.nutX, bx, n.stringY, n.vib, isErr ? "incorrect" : n.locked || aligned ? "correct" : n.accent);
    drawSegment(bx, n.tailX, n.stringY, { amp: 0, phase: 0 }, "#8b7a68");

    ctx.font = "600 11px 'Segoe UI', system-ui, sans-serif";
    ctx.fillStyle = isErr ? "#ff9f92" : n.locked || aligned ? "#5cd68d" : "rgba(245, 237, 227, 0.85)";
    ctx.fillText(`${Math.round(n.ratio * 100)}% • ${Math.round(getFreq(n))} Hz`, (n.nutX + n.tailX) / 2, n.boxY + n.boxH - 18);

    // Movable bridge
    const grad = ctx.createLinearGradient(bx - 11, 0, bx + 11, 0);
    if (isErr) {
      grad.addColorStop(0, "#b84637");
      grad.addColorStop(0.5, "#f07e6e");
      grad.addColorStop(1, "#8f3125");
    } else if (n.locked || aligned) {
      grad.addColorStop(0, "#3d9c66");
      grad.addColorStop(0.5, "#6ae69c");
      grad.addColorStop(1, "#2f7d51");
    } else {
      grad.addColorStop(0, "#9e7028");
      grad.addColorStop(0.5, n.accent);
      grad.addColorStop(1, "#7a511a");
    }
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(bx - 11, n.stringY + 24);
    ctx.lineTo(bx + 11, n.stringY + 24);
    ctx.lineTo(bx + 5, n.stringY - 3);
    ctx.lineTo(bx - 5, n.stringY - 3);
    ctx.closePath();
    ctx.fill();

    if (isActive || hoverIndex === idx || draggingIndex === idx) {
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = isActive ? 2 : 1.5;
      ctx.stroke();
    }

    // Moving pendulum mechanism mounted above the node
    const pivX = n.boxX + n.boxW / 2;
    const pivY = 18;
    const rodLen = 52;
    const bobX = pivX + Math.sin(n.pendulum.angle) * rodLen;
    const bobY = pivY + Math.cos(n.pendulum.angle) * rodLen;

    // Pivot bracket
    ctx.fillStyle = "#8a7560";
    ctx.beginPath();
    ctx.arc(pivX, pivY, 5, 0, Math.PI * 2);
    ctx.fill();

    // Rod
    ctx.strokeStyle = n.locked ? "#5cd68d" : n.accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(pivX, pivY);
    ctx.lineTo(bobX, bobY);
    ctx.stroke();

    // Pendulum bob
    ctx.fillStyle = n.locked ? "#5cd68d" : n.accent;
    ctx.beginPath();
    ctx.arc(bobX, bobY, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#1a120a";
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  function drawSegment(x1, x2, y0, vib, color) {
    const segLen = x2 - x1;
    const steps = 40;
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

  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;
    pulsePhase += dt;

    if (timerStarted && !completed && !timedOut && !freePlay) {
      timeLeft -= dt;
      if (timeLeft <= 0) {
        timeLeft = 0;
        timedOut = true;
        playErrorBuzz();
        modalIcon.textContent = "⏰";
        modalTitle.textContent = "Time's Up!";
        modalTitle.style.color = "#f07e6e";
        modalSub.textContent = "Complete all 3 nodes before 0:00 to unlock Level 3.";
        modalScore.textContent = score;
        modalCombo.textContent = `x${maxCombo}`;
        resultModal.classList.remove("hidden");
      }
      updateUI();
    }

    if ((!completed && !timedOut) || freePlay) {
      const fine = keys.has("ShiftLeft") || keys.has("ShiftRight");
      const speed = fine ? 0.08 : 0.34;
      let delta = 0;
      if (keys.has("ArrowLeft") || keys.has("KeyA")) delta -= speed * dt;
      if (keys.has("ArrowRight") || keys.has("KeyD")) delta += speed * dt;
      if (delta !== 0) setNodeRatio(activeIndex, nodes[activeIndex].ratio + delta);
    }

    // Update both cuckoo weight obstacles at different rhythms
    cuckooWeights.forEach((cw) => {
      cw.x += cw.dir * cw.speed * dt;
      if (cw.x > cw.maxX) {
        cw.x = cw.maxX;
        cw.dir = -1;
      } else if (cw.x < cw.minX) {
        cw.x = cw.minX;
        cw.dir = 1;
      }
      cw.bobPhase += dt * cw.bobSpeed;
    });

    nodes.forEach((n, idx) => {
      // Update pendulum swing & gentle bridge drift when unlocked
      if (!n.locked) {
        n.pendulum.phase += n.pendulum.speed * dt;
        n.pendulum.angle = Math.sin(n.pendulum.phase) * n.pendulum.maxAngle;
        if (draggingIndex !== idx) {
          const drift = Math.sin(n.pendulum.angle) * n.pendulum.pull * dt;
          n.ratio = Math.max(MIN_RATIO, Math.min(MAX_RATIO, n.ratio + drift));
          if (idx === activeIndex) updateUI();
        }
      } else {
        n.pendulum.angle *= Math.pow(0.05, dt);
      }

      if (n.flashTimer > 0) n.flashTimer = Math.max(0, n.flashTimer - dt);
      if (n.vib.amp > 0.05) {
        n.vib.phase += n.vib.freq * 60 * dt * 2.2;
        n.vib.amp *= Math.pow(0.28, dt);
      } else n.vib.amp = 0;
    });

    for (let i = floatingTexts.length - 1; i >= 0; i--) {
      const ft = floatingTexts[i];
      ft.y += ft.vy * dt;
      ft.alpha -= 0.9 * dt;
      if (ft.alpha <= 0) floatingTexts.splice(i, 1);
    }

    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#1c1510");
    bg.addColorStop(1, "#120d0a");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    drawLink(nodes[0], nodes[1]);
    drawLink(nodes[1], nodes[2]);
    nodes.forEach((n, idx) => drawNode(n, idx));

    // Draw both cuckoo weight obstacles
    cuckooWeights.forEach((cw) => {
      const wy = 192 + Math.sin(cw.bobPhase) * 34;
      const wx = cw.x;
      const wHalf = cw.width / 2;
      const hHalf = cw.height / 2;

      ctx.save();
      ctx.strokeStyle = "#9c8f80";
      ctx.lineWidth = 2.5;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(wx, 0);
      ctx.lineTo(wx, wy - hHalf);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = "rgba(224, 108, 92, 0.14)";
      ctx.beginPath();
      ctx.arc(wx, wy, 36, 0, Math.PI * 2);
      ctx.fill();

      const wg = ctx.createLinearGradient(wx - wHalf, wy, wx + wHalf, wy);
      wg.addColorStop(0, "#4a201b");
      wg.addColorStop(0.5, cw.colorTop);
      wg.addColorStop(1, "#3b1713");
      ctx.fillStyle = wg;
      roundRect(wx - wHalf, wy - hHalf, cw.width, cw.height, 13);
      ctx.fill();
      ctx.strokeStyle = "#ffd0c9";
      ctx.lineWidth = 1.8;
      ctx.stroke();

      ctx.font = "800 9px 'Segoe UI', system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = "#ffffff";
      ctx.fillText(cw.label, wx, wy - 1);
      ctx.fillText("WT", wx, wy + 10);

      if (nodes.some((n) => !n.locked && Math.abs(cw.x - getBridgeX(n)) < cw.width * 0.72)) {
        ctx.fillStyle = "#e06c5c";
        roundRect(wx - 32, wy - hHalf - 20, 64, 16, 8);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.font = "800 9px 'Segoe UI', system-ui, sans-serif";
        ctx.fillText("BLOCKED", wx, wy - hHalf - 9);
      }
    });

    ctx.font = "800 13px 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = "center";
    floatingTexts.forEach((ft) => {
      ctx.save();
      ctx.globalAlpha = ft.alpha;
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    });

    requestAnimationFrame(loop);
  }

  updateUI();
  requestAnimationFrame(loop);
})();
