(() => {
  const canvas = document.getElementById("monochordCanvas");
  const ctx = canvas.getContext("2d");

  // UI elements
  const timerBox = document.getElementById("timerBox");
  const timerText = document.getElementById("timerText");
  const activeNodeText = document.getElementById("activeNodeText");
  const seqText = document.getElementById("seqText");
  const ratioText = document.getElementById("ratioText");
  const freqText = document.getElementById("freqText");
  const muteBtn = document.getElementById("muteBtn");

  const objectiveTitle = document.getElementById("objectiveTitle");
  const feedbackBanner = document.getElementById("feedbackBanner");
  const fbIcon = document.getElementById("fbIcon");
  const fbText = document.getElementById("fbText");

  const chipSwitch = document.getElementById("chipSwitch");
  const chipMove = document.getElementById("chipMove");
  const chipN1 = document.getElementById("chipN1");
  const chipN2 = document.getElementById("chipN2");

  const lockBtn = document.getElementById("lockBtn");
  const pluckBtn = document.getElementById("pluckBtn");
  const switchBtn = document.getElementById("switchBtn");
  const restartBtn = document.getElementById("restartBtn");

  const resultModal = document.getElementById("resultModal");
  const modalTitle = document.getElementById("modalTitle");
  const replayBtn = document.getElementById("replayBtn");
  const continueBtn = document.getElementById("continueBtn");

  // Canvas layout
  const W = canvas.width;
  const H = canvas.height;
  const MIN_RATIO = 0.15;
  const MAX_RATIO = 0.85;
  const TOLERANCE = 0.025;
  const PUZZLE_DURATION = 30; // tight 30-second countdown challenge

  // Two connected monochord nodes side-by-side with distinct ratio targets
  const nodes = [
    {
      id: 0,
      name: "Node 1",
      noteOpen: "A3",
      baseFreq: 220,
      targetRatio: 3 / 4,
      targetLabel: "3/4",
      targetName: "Fourth (D4)",
      boxX: 48,
      boxY: 78,
      boxW: 462,
      boxH: 248,
      nutX: 88,
      tailX: 470,
      stringY: 196,
      startRatio: 0.28,
      ratio: 0.28,
      locked: false,
      lastState: null,
      flashTimer: 0,
      vib: { amp: 0, phase: 0, freq: 1 },
      accent: "#f4b95f",
    },
    {
      id: 1,
      name: "Node 2",
      noteOpen: "D3",
      baseFreq: 146.83,
      targetRatio: 4 / 5,
      targetLabel: "4/5",
      targetName: "Major 3rd (F#3)",
      boxX: 590,
      boxY: 78,
      boxW: 462,
      boxH: 248,
      nutX: 630,
      tailX: 1012,
      stringY: 196,
      startRatio: 0.32,
      ratio: 0.32,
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
  let completed = false;
  let timedOut = false;
  let freePlay = false;
  let timeLeft = PUZZLE_DURATION;
  let timerStarted = false;
  let pulsePhase = 0;

  function formatTime(sec) {
    const t = Math.max(0, Math.ceil(sec));
    return `0:${String(t).padStart(2, "0")}`;
  }

  const progress = {
    switched: false,
    moved: false,
  };

  const keys = new Set();
  let audioCtx = null;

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
    const doneCount = nodes.filter((x) => x.locked).length;
    activeNodeText.textContent = n.name;
    activeNodeText.style.color = n.accent;
    seqText.textContent = doneCount === 2 ? "Done ✓" : `Step ${doneCount + 1} / 2`;
    ratioText.textContent = n.ratio.toFixed(2);
    const f = Math.round(getFreq(n));
    freqText.textContent = isOnTarget(n) ? `${f} Hz ✓` : `${f} Hz`;
    freqText.style.color = isOnTarget(n) ? "#5cd68d" : n.accent;

    chipSwitch.classList.toggle("done", progress.switched);
    chipMove.classList.toggle("done", progress.moved);
    chipN1.classList.toggle("done", nodes[0].locked);
    chipN2.classList.toggle("done", nodes[1].locked);

    timerText.textContent = formatTime(timeLeft);
    timerBox.classList.toggle("warning", !completed && !timedOut && !freePlay && timeLeft <= 15 && timeLeft > 8);
    timerBox.classList.toggle("danger", !completed && !timedOut && !freePlay && timeLeft <= 8);

    if (nodes[0].locked && !nodes[1].locked) {
      objectiveTitle.innerHTML =
        `<strong>Step 2 of 2:</strong> Switch to <strong>Node 2</strong> (press <strong>Tab</strong> or click it) and lock at <strong>4/5 (Major 3rd)</strong>!`;
    } else if (nodes.every((x) => x.locked)) {
      objectiveTitle.innerHTML =
        `<strong>Sequence Complete!</strong> Both connected nodes are synchronized.`;
    } else {
      objectiveTitle.innerHTML =
        `<strong>Step 1 of 2:</strong> Lock <strong>Node 1 at 3/4 (Fourth)</strong>, then switch to <strong>Node 2</strong> to lock <strong>4/5 (Major 3rd)</strong> before <strong>0:30</strong> ends!`;
    }
  }

  function switchNode(targetIdx) {
    const next = typeof targetIdx === "number" ? targetIdx : activeIndex === 0 ? 1 : 0;
    if (next !== activeIndex) {
      activeIndex = next;
      progress.switched = true;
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
      progress.moved = true;
      updateUI();
    }
  }

  function pluckNode(idx) {
    const n = nodes[idx];
    const f = getFreq(n);
    n.vib.amp = 16;
    n.vib.phase = 0;
    n.vib.freq = Math.max(0.22, f / 900);
    playTone(f);
  }

  function lockActiveNode() {
    if (completed && !freePlay) return;
    const n = nodes[activeIndex];

    // Enforce sequence: Node 1 must be locked before Node 2
    if (activeIndex === 1 && !nodes[0].locked && !freePlay) {
      playErrorBuzz();
      setFeedback(
        "incorrect",
        "↩️",
        `<strong>Complete the sequence in order!</strong> Finish and lock <strong>Node 1 (1/2)</strong> first before locking <strong>Node 2</strong>.`
      );
      return;
    }

    if (n.locked) {
      if (!nodes[1].locked) switchNode(1);
      return;
    }

    if (isOnTarget(n)) {
      n.locked = true;
      n.lastState = "correct";
      n.flashTimer = 1.0;
      playTone(getFreq(n), 1.6);

      if (activeIndex === 0 && !nodes[1].locked) {
        setFeedback(
          "correct",
          "✅",
          `<strong>Node 1 locked (1/2 Octave)!</strong> Now press <strong>Tab</strong> (or click <strong>Node 2</strong>) to switch nodes and align <strong>2/3</strong>.`
        );
      } else if (nodes.every((x) => x.locked)) {
        setFeedback(
          "correct",
          "🔗",
          `<strong>Both nodes synchronized!</strong> Sequence complete: Node 1 (1/2) ⟷ Node 2 (2/3).`
        );
        if (!completed) {
          completed = true;
          setTimeout(() => resultModal.classList.remove("hidden"), 650);
        }
      }
      updateUI();
    } else {
      n.lastState = "incorrect";
      n.flashTimer = 1.0;
      playErrorBuzz();
      const diff = n.targetRatio - n.ratio;
      const dir = diff > 0 ? "right →" : "← left";
      const pct = Math.abs(Math.round(diff * 100));
      setFeedback(
        "incorrect",
        "❌",
        `<strong>Incorrect position on ${n.name}!</strong> Move the bridge <strong>${pct}% ${dir}</strong> to reach <strong>${n.targetLabel}</strong>.`
      );
    }
  }

  function resetGame() {
    resultModal.classList.add("hidden");
    completed = false;
    timedOut = false;
    freePlay = false;
    timeLeft = PUZZLE_DURATION;
    timerStarted = false;
    activeIndex = 0;
    modalTitle.textContent = "Nodes Synchronized!";
    modalTitle.style.color = "#5cd68d";
    progress.switched = false;
    progress.moved = false;
    nodes.forEach((n) => {
      n.ratio = n.startRatio;
      n.locked = false;
      n.lastState = null;
      n.flashTimer = 0;
    });
    setFeedback(
      "neutral",
      "🔗",
      "Two monochord nodes are linked together. Complete <strong>Node 1 (1/2)</strong> first, then press <strong>Tab</strong> or click <strong>Node 2</strong> to continue the sequence!"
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
      if (Math.abs(x - getBridgeX(n)) <= 26 && Math.abs(y - (n.stringY + 10)) <= 40) {
        return i;
      }
    }
    return -1;
  }

  function hitTestNodeBox(x, y) {
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      if (x >= n.boxX && x <= n.boxX + n.boxW && y >= n.boxY && y <= n.boxY + n.boxH) {
        return i;
      }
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
      if (pos.x >= n.nutX && pos.x <= n.tailX && Math.abs(pos.y - n.stringY) <= 32) {
        pluckNode(nHit);
      }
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
    if (e.code === "Tab" && !e.repeat) {
      switchNode();
      return;
    }
    if (e.code === "Digit1") {
      switchNode(0);
      return;
    }
    if (e.code === "Digit2") {
      switchNode(1);
      return;
    }
    if (e.code === "Space" && !e.repeat) {
      pluckNode(activeIndex);
      return;
    }
    if (e.code === "Enter" && !e.repeat) {
      lockActiveNode();
      return;
    }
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

  function drawConnectionLink() {
    const x1 = nodes[0].boxX + nodes[0].boxW;
    const x2 = nodes[1].boxX;
    const y = nodes[0].stringY;
    const synced = nodes[0].locked && nodes[1].locked;
    const step2 = nodes[0].locked && !nodes[1].locked;

    ctx.save();
    ctx.strokeStyle = synced ? "#5cd68d" : step2 ? "#7bc8f6" : "rgba(244, 185, 95, 0.45)";
    ctx.lineWidth = synced ? 5 : 3;
    ctx.setLineDash(synced ? [] : [6, 6]);
    ctx.lineDashOffset = -pulsePhase * 28;
    ctx.beginPath();
    ctx.moveTo(x1, y);
    ctx.lineTo(x2, y);
    ctx.stroke();
    ctx.restore();

    // Link arrow badge in the middle
    const midX = (x1 + x2) / 2;
    ctx.fillStyle = synced ? "#5cd68d" : step2 ? "#7bc8f6" : "#3a3028";
    ctx.beginPath();
    ctx.arc(midX, y, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = synced || step2 ? "#14100c" : "#e8d9c8";
    ctx.font = "800 14px 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(synced ? "✓" : "→", midX, y + 5);
  }

  function drawNode(n, idx) {
    const isActive = idx === activeIndex;
    const aligned = isOnTarget(n);
    const isErr = n.lastState === "incorrect" && n.flashTimer > 0;
    const bx = getBridgeX(n);
    const tx = n.nutX + n.targetRatio * getLen(n);
    const zoneW = TOLERANCE * 2 * getLen(n);

    // Shadow
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    roundRect(n.boxX + 3, n.boxY + 10, n.boxW, n.boxH, 16);
    ctx.fill();

    // Wooden box
    const wood = ctx.createLinearGradient(0, n.boxY, 0, n.boxY + n.boxH);
    wood.addColorStop(0, "#7c502e");
    wood.addColorStop(0.5, "#57331a");
    wood.addColorStop(1, "#381f0f");
    ctx.fillStyle = wood;
    roundRect(n.boxX, n.boxY, n.boxW, n.boxH, 14);
    ctx.fill();

    // Active / locked border
    ctx.strokeStyle = n.locked
      ? "#5cd68d"
      : isActive
      ? n.accent
      : "rgba(255, 214, 153, 0.18)";
    ctx.lineWidth = isActive || n.locked ? 3 : 1.5;
    roundRect(n.boxX, n.boxY, n.boxW, n.boxH, 14);
    ctx.stroke();

    // Node header badge
    ctx.font = "800 13px 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillStyle = n.locked ? "#5cd68d" : n.accent;
    ctx.fillText(`${n.name.toUpperCase()} (${n.noteOpen})${n.locked ? " ✓" : ""}`, n.boxX + 20, n.boxY + 28);

    ctx.textAlign = "right";
    ctx.font = "600 11px 'Segoe UI', system-ui, sans-serif";
    ctx.fillStyle = isActive ? "#ffffff" : "rgba(245, 237, 227, 0.5)";
    ctx.fillText(isActive ? "ACTIVE" : "CLICK / TAB TO SELECT", n.boxX + n.boxW - 20, n.boxY + 28);

    // Target zone
    ctx.fillStyle = n.locked || aligned ? "rgba(92, 214, 141, 0.24)" : "rgba(244, 185, 95, 0.14)";
    ctx.fillRect(tx - zoneW / 2, n.stringY - 40, zoneW, 80);

    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = n.locked || aligned ? "#5cd68d" : n.accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(tx, n.stringY - 42);
    ctx.lineTo(tx, n.stringY + 42);
    ctx.stroke();
    ctx.restore();

    // Target pill
    ctx.font = "700 11px 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = "center";
    const pillText = n.locked ? `${n.targetLabel} LOCKED` : `TARGET ${n.targetLabel}`;
    ctx.fillStyle = n.locked || aligned ? "#5cd68d" : n.accent;
    roundRect(tx - 44, n.stringY - 62, 88, 20, 10);
    ctx.fill();
    ctx.fillStyle = "#16100a";
    ctx.fillText(pillText, tx, n.stringY - 48);

    // Fixed end bridges
    ctx.fillStyle = "#d9c2a3";
    roundRect(n.nutX - 6, n.stringY - 12, 12, 34, 3);
    ctx.fill();
    roundRect(n.tailX - 6, n.stringY - 12, 12, 34, 3);
    ctx.fill();

    // Active left segment
    drawSegment(n.nutX, bx, n.stringY, n.vib, isErr ? "incorrect" : n.locked || aligned ? "correct" : n.accent);
    // Passive right segment
    drawSegment(bx, n.tailX, n.stringY, { amp: 0, phase: 0 }, "#8b7a68");

    // Ratio text under string
    ctx.font = "600 12px 'Segoe UI', system-ui, sans-serif";
    ctx.fillStyle = isErr ? "#ff9f92" : n.locked || aligned ? "#5cd68d" : "rgba(245, 237, 227, 0.85)";
    ctx.fillText(`${Math.round(n.ratio * 100)}% • ${Math.round(getFreq(n))} Hz`, (n.nutX + n.tailX) / 2, n.boxY + n.boxH - 22);

    // Movable bridge
    const grad = ctx.createLinearGradient(bx - 12, 0, bx + 12, 0);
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
    ctx.moveTo(bx - 13, n.stringY + 26);
    ctx.lineTo(bx + 13, n.stringY + 26);
    ctx.lineTo(bx + 6, n.stringY - 3);
    ctx.lineTo(bx - 6, n.stringY - 3);
    ctx.closePath();
    ctx.fill();

    if (isActive || hoverIndex === idx || draggingIndex === idx) {
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = isActive ? 2 : 1.5;
      ctx.stroke();
    }
  }

  function drawSegment(x1, x2, y0, vib, color) {
    const segLen = x2 - x1;
    const steps = 44;
    ctx.strokeStyle = color === "correct" ? "#a8f0c3" : color === "incorrect" ? "#ffb0a6" : color;
    ctx.lineWidth = vib.amp > 1 ? 3 : 2.3;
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
        modalTitle.textContent = "Time's Up!";
        modalTitle.style.color = "#f07e6e";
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
      if (delta !== 0) {
        setNodeRatio(activeIndex, nodes[activeIndex].ratio + delta);
      }
    }

    nodes.forEach((n) => {
      if (n.flashTimer > 0) n.flashTimer = Math.max(0, n.flashTimer - dt);
      if (n.vib.amp > 0.05) {
        n.vib.phase += n.vib.freq * 60 * dt * 2.2;
        n.vib.amp *= Math.pow(0.28, dt);
      } else {
        n.vib.amp = 0;
      }
    });

    // Clear & draw background
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#1c1510");
    bg.addColorStop(1, "#120d0a");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    drawConnectionLink();
    drawNode(nodes[0], 0);
    drawNode(nodes[1], 1);

    requestAnimationFrame(loop);
  }

  updateUI();
  requestAnimationFrame(loop);
})();
