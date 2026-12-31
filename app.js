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

  const chips = [
    document.getElementById("chipN1"),
    document.getElementById("chipN2"),
    document.getElementById("chipN3"),
    document.getElementById("chipN4"),
  ];

  const lockBtn = document.getElementById("lockBtn");
  const lockAllBtn = document.getElementById("lockAllBtn");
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

  // Constants
  const W = canvas.width;
  const H = canvas.height;
  const MIN_RATIO = 0.15;
  const MAX_RATIO = 0.85;
  const TOLERANCE = 0.028;
  const PUZZLE_DURATION = 60;

  // 2x2 Interconnected Monochord Network (4 nodes, 4 movable bridges, complex ratios)
  const nodes = [
    {
      id: 0,
      name: "Node 1",
      noteOpen: "A3",
      baseFreq: 220,
      targetRatio: 5 / 8,
      targetLabel: "5/8",
      boxX: 54,
      boxY: 46,
      boxW: 458,
      boxH: 186,
      nutX: 90,
      tailX: 476,
      stringY: 146,
      startRatio: 0.26,
      ratio: 0.26,
      locked: false,
      lastState: null,
      flashTimer: 0,
      vib: { amp: 0, phase: 0, freq: 1 },
      pendulum: { angle: 0, speed: 1.9, maxAngle: 0.42, pull: 0.036, phase: 0, dir: 1 },
      accent: "#f4b95f",
    },
    {
      id: 1,
      name: "Node 2",
      noteOpen: "D3",
      baseFreq: 146.83,
      targetRatio: 5 / 7,
      targetLabel: "5/7",
      boxX: 608,
      boxY: 46,
      boxW: 458,
      boxH: 186,
      nutX: 644,
      tailX: 1030,
      stringY: 146,
      startRatio: 0.32,
      ratio: 0.32,
      locked: false,
      lastState: null,
      flashTimer: 0,
      vib: { amp: 0, phase: 0, freq: 1 },
      pendulum: { angle: 0, speed: 2.3, maxAngle: 0.45, pull: 0.042, phase: 1.4, dir: -1 },
      accent: "#7bc8f6",
    },
    {
      id: 2,
      name: "Node 3",
      noteOpen: "G2",
      baseFreq: 98,
      targetRatio: 8 / 15,
      targetLabel: "8/15",
      boxX: 54,
      boxY: 282,
      boxW: 458,
      boxH: 186,
      nutX: 90,
      tailX: 476,
      stringY: 382,
      startRatio: 0.36,
      ratio: 0.36,
      locked: false,
      lastState: null,
      flashTimer: 0,
      vib: { amp: 0, phase: 0, freq: 1 },
      pendulum: { angle: 0, speed: 1.65, maxAngle: 0.4, pull: 0.032, phase: 2.6, dir: -1 },
      accent: "#d69df5",
    },
    {
      id: 3,
      name: "Node 4",
      noteOpen: "C3",
      baseFreq: 130.81,
      targetRatio: 9 / 16,
      targetLabel: "9/16",
      boxX: 608,
      boxY: 282,
      boxW: 458,
      boxH: 186,
      nutX: 644,
      tailX: 1030,
      stringY: 382,
      startRatio: 0.3,
      ratio: 0.3,
      locked: false,
      lastState: null,
      flashTimer: 0,
      vib: { amp: 0, phase: 0, freq: 1 },
      pendulum: { angle: 0, speed: 2.1, maxAngle: 0.44, pull: 0.038, phase: 3.9, dir: 1 },
      accent: "#f59d9d",
    },
  ];

  // Network edges connecting the 4 nodes
  const edges = [
    [0, 1],
    [1, 3],
    [0, 2],
    [2, 3],
    [0, 3],
    [1, 2],
  ];

  // Three fast unsynchronized cuckoo weights
  const cuckooWeights = [
    { label: "W1", x: 160, yBase: 146, dir: 1, speed: 230, bobPhase: 0, bobSpeed: 4.8, width: 38, height: 48, minX: 70, maxX: W - 70, colorTop: "#e06c5c" },
    { label: "W2", x: W - 180, yBase: 382, dir: -1, speed: 300, bobPhase: 1.8, bobSpeed: 6.0, width: 36, height: 46, minX: 70, maxX: W - 70, colorTop: "#f09a4e" },
    { label: "W3", x: W / 2, yBase: 264, dir: 1, speed: 260, bobPhase: 3.2, bobSpeed: 5.2, width: 34, height: 44, minX: 70, maxX: W - 70, colorTop: "#c95ca8" },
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
  let score = 0;
  let combo = 0;
  let maxCombo = 0;
  let stage = 1;
  let pulsePhase = 0;

  const STAGE_2_TARGETS = [
    { ratio: 3 / 5, label: "3/5" },
    { ratio: 4 / 7, label: "4/7" },
    { ratio: 7 / 12, label: "7/12" },
    { ratio: 11 / 16, label: "11/16" },
  ];

  function advanceToStage2() {
    stage = 2;
    if (!freePlay) timeLeft += 15;
    nodes.forEach((n, i) => {
      n.targetRatio = STAGE_2_TARGETS[i].ratio;
      n.targetLabel = STAGE_2_TARGETS[i].label;
      n.locked = false;
      n.lastState = null;
      n.ratio = n.startRatio;
      chips[i].innerHTML = `<span class="dot"></span> ${i + 1}. Node ${i + 1} (${n.targetLabel})`;
    });
    cuckooWeights.forEach((cw) => (cw.speed += 35));
    activeIndex = 0;
    setFeedback("correct", "🚀", "<strong>Stage 2/2 Unlocked (+15s)!</strong> New ratio targets: <strong>3/5 → 4/7 → 7/12 → 11/16</strong> with faster blocked pathways!");
    updateUI();
  }

  const keys = new Set();
  const floatingTexts = [];
  const victoryParticles = [];
  let audioCtx = null;

  function launchVictoryAnimation() {
    const colors = ["#f4b95f", "#5cd68d", "#7bc8f6", "#d69df5", "#f59d9d", "#ffffff"];
    for (let i = 0; i < 120; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 90 + Math.random() * 260;
      victoryParticles.push({
        x: W / 2,
        y: H / 2,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 80,
        size: 3 + Math.random() * 5,
        color: colors[i % colors.length],
        alpha: 1,
      });
    }
  }

  function ensureAudio() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
  }

  function playTone(freq, duration = 1.35) {
    if (muted) return;
    ensureAudio();
    if (!audioCtx) return;
    const now = audioCtx.currentTime;
    const master = audioCtx.createGain();
    master.gain.setValueAtTime(0.001, now);
    master.gain.linearRampToValueAtTime(0.22, now + 0.012);
    master.gain.exponentialRampToValueAtTime(0.0008, now + duration);

    const osc = audioCtx.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq, now);

    const osc2 = audioCtx.createOscillator();
    osc2.type = "sawtooth";
    osc2.frequency.setValueAtTime(freq, now);
    const g2 = audioCtx.createGain();
    g2.gain.value = 0.14;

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

  function getLen(n) { return n.tailX - n.nutX; }
  function getBridgeX(n) { return n.nutX + n.ratio * getLen(n); }
  function getFreq(n) { return n.baseFreq / n.ratio; }
  function isOnTarget(n) { return Math.abs(n.ratio - n.targetRatio) <= TOLERANCE; }
  function getNextUnlockedIndex() { return nodes.findIndex((n) => !n.locked); }

  function isNodeBlocked(n) {
    const bx = getBridgeX(n);
    return cuckooWeights.some((cw) => {
      const wy = cw.yBase + Math.sin(cw.bobPhase) * 26;
      return Math.abs(cw.x - bx) < cw.width * 0.72 && Math.abs(wy - n.stringY) < 48;
    });
  }

  function formatTime(sec) {
    const t = Math.max(0, Math.ceil(sec));
    return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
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

  function penalizeTime(seconds, n, label) {
    if (freePlay) return;
    timeLeft = Math.max(0, timeLeft - seconds);
    spawnFloat(getBridgeX(n), n.stringY - 30, `${label} -${seconds}s`, "#ff9c8f");
    if (timeLeft <= 0 && !completed && !timedOut) {
      timeLeft = 0;
      timedOut = true;
      modalIcon.textContent = "⏰";
      modalTitle.textContent = "Time's Up!";
      modalTitle.style.color = "#f07e6e";
      modalSub.textContent = "Complete all 4 network nodes before 0:00.";
      modalScore.textContent = score;
      modalCombo.textContent = `x${maxCombo}`;
      resultModal.classList.remove("hidden");
    }
  }

  function updateUI() {
    const n = nodes[activeIndex];
    scoreText.textContent = score;
    comboText.textContent = `x${combo}`;
    comboText.style.color = combo >= 2 ? "#ffd085" : combo === 1 ? "#5cd68d" : "#b5a392";
    activeNodeText.textContent = n.name;
    activeNodeText.style.color = n.accent;
    ratioText.textContent = n.ratio.toFixed(2);
    timerText.textContent = formatTime(timeLeft);
    timerBox.classList.toggle("warning", !completed && !timedOut && !freePlay && timeLeft <= 20 && timeLeft > 10);
    timerBox.classList.toggle("danger", !completed && !timedOut && !freePlay && timeLeft <= 10);

    nodes.forEach((nd, i) => chips[i].classList.toggle("done", nd.locked));

    const nextIdx = getNextUnlockedIndex();
    if (nextIdx === -1) {
      objectiveTitle.innerHTML = `<strong>Complete!</strong> All 4 interconnected nodes synchronized.`;
    } else {
      const t = nodes[nextIdx];
      objectiveTitle.innerHTML = `<strong>Order (${nextIdx + 1}/4):</strong> Lock <strong>${t.name} (${t.targetLabel})</strong> to extend your combo!`;
    }
  }

  function switchNode(targetIdx) {
    activeIndex = typeof targetIdx === "number" ? targetIdx : (activeIndex + 1) % nodes.length;
    updateUI();
  }

  function setNodeRatio(idx, next) {
    const n = nodes[idx];
    if (n.locked && !freePlay) return;
    if (!timerStarted && !completed && !timedOut && !freePlay) timerStarted = true;
    n.ratio = Math.max(MIN_RATIO, Math.min(MAX_RATIO, next));
    n.lastState = null;
    updateUI();
  }

  function pluckNode(idx) {
    const n = nodes[idx];
    const f = getFreq(n);
    n.vib.amp = 14;
    n.vib.phase = 0;
    n.vib.freq = Math.max(0.22, f / 900);
    playTone(f);
  }

  function lockActiveNode() {
    if ((completed || timedOut) && !freePlay) return;
    const expectedIdx = getNextUnlockedIndex();
    if (expectedIdx === -1) return;

    if (activeIndex !== expectedIdx && !freePlay) {
      playErrorBuzz();
      setFeedback("incorrect", "↩️", `<strong>Wrong order!</strong> Lock <strong>${nodes[expectedIdx].name} (${nodes[expectedIdx].targetLabel})</strong> next.`);
      return;
    }

    const n = nodes[activeIndex];
    if (isNodeBlocked(n)) {
      combo = 0;
      n.lastState = "incorrect";
      n.flashTimer = 0.8;
      playErrorBuzz();
      penalizeTime(5, n, "BLOCKED!");
      setFeedback("incorrect", "🚧", `<strong>Route blocked (-5s)!</strong> Wait for the cuckoo weight to clear <strong>${n.name}</strong>.`);
      updateUI();
      return;
    }

    if (isOnTarget(n)) {
      n.locked = true;
      n.lastState = "correct";
      n.flashTimer = 1.0;
      combo += 1;
      if (combo > maxCombo) maxCombo = combo;
      const pts = 150 * combo;
      score += pts;
      if (!freePlay) timeLeft += 5;
      spawnFloat(getBridgeX(n), n.stringY - 30, combo > 1 ? `+${pts} x${combo} +5s!` : `+${pts} +5s`, combo > 1 ? "#ffd085" : "#5cd68d");
      playTone(getFreq(n), 1.5);

      const nextIdx = getNextUnlockedIndex();
      if (nextIdx === -1) {
        if (stage === 1 && !freePlay) {
          advanceToStage2();
          return;
        }
        completed = true;
        launchVictoryAnimation();
        modalIcon.textContent = "👑";
        modalTitle.textContent = "Master Clockmaker!";
        modalTitle.style.color = "#5cd68d";
        modalSub.textContent = `All 4 nodes completed with ${formatTime(timeLeft)} remaining!`;
        modalScore.textContent = score;
        modalCombo.textContent = `x${maxCombo}`;
        setFeedback("correct", "🏆", `<strong>Network Synchronized!</strong> Final Score: <strong>${score}</strong> • Max Combo: <strong>x${maxCombo}</strong>.`);
        updateUI();
        setTimeout(() => resultModal.classList.remove("hidden"), 650);
      } else {
        setFeedback("correct", "🔥", `<strong>${n.name} locked!</strong> (+${pts} pts, Combo x${combo}). Switch to <strong>${nodes[nextIdx].name} (${nodes[nextIdx].targetLabel})</strong>!`);
        activeIndex = nextIdx;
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
      setFeedback("incorrect", "❌", `<strong>Incorrect (-5s)!</strong> Move <strong>${n.name}</strong> bridge <strong>${pct}% ${dir}</strong> to hit <strong>${n.targetLabel}</strong>.`);
      updateUI();
    }
  }

  function resetGame() {
    resultModal.classList.add("hidden");
    completed = false;
    timedOut = false;
    freePlay = false;
    timerStarted = false;
    timeLeft = PUZZLE_DURATION;
    activeIndex = 0;
    score = 0;
    combo = 0;
    maxCombo = 0;
    stage = 1;
    floatingTexts.length = 0;
    const s1 = [
      { ratio: 5 / 8, label: "5/8" },
      { ratio: 5 / 7, label: "5/7" },
      { ratio: 8 / 15, label: "8/15" },
      { ratio: 9 / 16, label: "9/16" },
    ];
    nodes.forEach((n, i) => {
      n.targetRatio = s1[i].ratio;
      n.targetLabel = s1[i].label;
      n.ratio = n.startRatio;
      n.locked = false;
      n.lastState = null;
      n.flashTimer = 0;
      chips[i].innerHTML = `<span class="dot"></span> ${i + 1}. Node ${i + 1} (${n.targetLabel})`;
    });
    setFeedback("neutral", "🏆", "<strong>FINAL CHALLENGE:</strong> Clear <strong>Stage 1 & Stage 2</strong> in <strong>1:00</strong>! Every lock grants <strong>+5s</strong>; errors cost <strong>-5s</strong>.");
    updateUI();
  }

  // Pointer helpers
  function getCanvasPos(e) {
    const rect = canvas.getBoundingClientRect();
    return { x: (e.clientX - rect.left) * (W / rect.width), y: (e.clientY - rect.top) * (H / rect.height) };
  }

  function hitTestBridge(x, y) {
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      if (Math.abs(x - getBridgeX(n)) <= 24 && Math.abs(y - (n.stringY + 8)) <= 34) return i;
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
      if (pos.x >= n.nutX && pos.x <= n.tailX && Math.abs(pos.y - n.stringY) <= 28) pluckNode(nHit);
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
    canvas.style.cursor = hoverIndex !== -1 ? "grab" : hitTestNodeBox(pos.x, pos.y) !== -1 ? "pointer" : "default";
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
    if (e.code === "Digit4") return switchNode(3);
    if (e.code === "Space" && !e.repeat) return pluckNode(activeIndex);
    if (e.code === "Enter" && !e.repeat) {
      if (e.shiftKey) return lockAllAligned();
      return lockActiveNode();
    }
    keys.add(e.code);
  });
  window.addEventListener("keyup", (e) => keys.delete(e.code));

  function lockAllAligned() {
    if ((completed || timedOut) && !freePlay) return;
    const ready = nodes.filter((n) => !n.locked && isOnTarget(n) && !isNodeBlocked(n));
    if (ready.length === 0) {
      playErrorBuzz();
      setFeedback("incorrect", "⚠️", "<strong>No safe aligned nodes!</strong> Align one or more unblocked nodes first, then press <strong>Lock All Aligned</strong>.");
      return;
    }
    let totalPts = 0;
    ready.forEach((n) => {
      n.locked = true;
      n.lastState = "correct";
      n.flashTimer = 1.0;
      combo += 1;
      if (combo > maxCombo) maxCombo = combo;
      const pts = 150 * combo;
      totalPts += pts;
      score += pts;
      spawnFloat(getBridgeX(n), n.stringY - 30, `+${pts} CHAIN x${combo}!`, "#ffd085");
      playTone(getFreq(n), 1.5);
    });
    if (ready.length >= 2) {
      const bonus = ready.length * 120;
      score += bonus;
      totalPts += bonus;
      if (!freePlay) timeLeft += 5 * ready.length;
    } else if (!freePlay) {
      timeLeft += 5;
    }
    if (nodes.every((n) => n.locked)) {
      if (stage === 1 && !freePlay) {
        advanceToStage2();
        return;
      }
      completed = true;
      launchVictoryAnimation();
      modalIcon.textContent = "👑";
      modalTitle.textContent = "Master Clockmaker!";
      modalTitle.style.color = "#5cd68d";
      modalSub.textContent = `All 4 nodes completed with ${formatTime(timeLeft)} remaining!`;
      modalScore.textContent = score;
      modalCombo.textContent = `x${maxCombo}`;
      setFeedback("correct", "🏆", `<strong>Combo Chain Finish!</strong> +${totalPts} pts • Final Score: <strong>${score}</strong>.`);
      updateUI();
      setTimeout(() => resultModal.classList.remove("hidden"), 650);
    } else {
      setFeedback("correct", "⚡", `<strong>Simultaneous Lock (${ready.length} nodes)!</strong> +${totalPts} pts • Combo <strong>x${combo}</strong>!`);
      updateUI();
    }
  }

  lockBtn.addEventListener("click", lockActiveNode);
  lockAllBtn.addEventListener("click", lockAllAligned);
  pluckBtn.addEventListener("click", () => pluckNode(activeIndex));
  switchBtn.addEventListener("click", () => switchNode());
  restartBtn.addEventListener("click", resetGame);
  replayBtn.addEventListener("click", resetGame);
  continueBtn.addEventListener("click", () => { resultModal.classList.add("hidden"); freePlay = true; });
  muteBtn.addEventListener("click", () => { muted = !muted; muteBtn.textContent = muted ? "🔇" : "🔊"; });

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

  function drawNetworkEdges() {
    edges.forEach(([i, j]) => {
      const a = nodes[i];
      const b = nodes[j];
      const ax = a.boxX + a.boxW / 2;
      const ay = a.boxY + a.boxH / 2;
      const bx = b.boxX + b.boxW / 2;
      const by = b.boxY + b.boxH / 2;
      const midX = (ax + bx) / 2;
      const midY = (ay + by) / 2;
      const synced = a.locked && b.locked;
      const blocked = !synced && cuckooWeights.some((cw) => {
        const wy = cw.yBase + Math.sin(cw.bobPhase) * 26;
        return Math.hypot(cw.x - midX, wy - midY) < 95;
      });

      ctx.save();
      ctx.strokeStyle = synced
        ? "rgba(92, 214, 141, 0.78)"
        : blocked
        ? "rgba(224, 108, 92, 0.85)"
        : "rgba(244, 185, 95, 0.28)";
      ctx.lineWidth = synced ? 4 : blocked ? 3.5 : 2;
      ctx.setLineDash(synced ? [] : blocked ? [4, 5] : [6, 6]);
      ctx.lineDashOffset = -pulsePhase * (blocked ? 36 : 22);
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
      ctx.restore();
    });
  }

  function drawNode(n, idx) {
    const isActive = idx === activeIndex;
    const aligned = isOnTarget(n);
    const isErr = n.lastState === "incorrect" && n.flashTimer > 0;
    const bx = getBridgeX(n);
    const tx = n.nutX + n.targetRatio * getLen(n);
    const zoneW = TOLERANCE * 2 * getLen(n);

    ctx.fillStyle = "rgba(0,0,0,0.45)";
    roundRect(n.boxX + 3, n.boxY + 8, n.boxW, n.boxH, 14);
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
    ctx.fillText(`${n.name} (${n.noteOpen})${n.locked ? " ✓" : ""}`, n.boxX + 16, n.boxY + 24);

    ctx.textAlign = "right";
    ctx.font = "600 10px 'Segoe UI', system-ui, sans-serif";
    ctx.fillStyle = isActive ? "#ffffff" : "rgba(245, 237, 227, 0.48)";
    ctx.fillText(isActive ? "ACTIVE" : `PRESS ${idx + 1}`, n.boxX + n.boxW - 16, n.boxY + 24);

    // Target zone
    ctx.fillStyle = n.locked || aligned ? "rgba(92, 214, 141, 0.24)" : "rgba(244, 185, 95, 0.14)";
    ctx.fillRect(tx - zoneW / 2, n.stringY - 32, zoneW, 64);

    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = n.locked || aligned ? "#5cd68d" : n.accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(tx, n.stringY - 34);
    ctx.lineTo(tx, n.stringY + 34);
    ctx.stroke();
    ctx.restore();

    ctx.font = "700 10px 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = n.locked || aligned ? "#5cd68d" : n.accent;
    roundRect(tx - 36, n.stringY - 52, 72, 18, 9);
    ctx.fill();
    ctx.fillStyle = "#16100a";
    ctx.fillText(n.locked ? `${n.targetLabel} ✓` : `TARGET ${n.targetLabel}`, tx, n.stringY - 39);

    ctx.fillStyle = "#d9c2a3";
    roundRect(n.nutX - 5, n.stringY - 12, 10, 30, 3);
    ctx.fill();
    roundRect(n.tailX - 5, n.stringY - 12, 10, 30, 3);
    ctx.fill();

    drawSegment(n.nutX, bx, n.stringY, n.vib, isErr ? "incorrect" : n.locked || aligned ? "correct" : n.accent);
    drawSegment(bx, n.tailX, n.stringY, { amp: 0, phase: 0 }, "#8b7a68");

    ctx.font = "600 11px 'Segoe UI', system-ui, sans-serif";
    ctx.fillStyle = isErr ? "#ff9f92" : n.locked || aligned ? "#5cd68d" : "rgba(245, 237, 227, 0.85)";
    ctx.fillText(`${Math.round(n.ratio * 100)}% • ${Math.round(getFreq(n))} Hz`, (n.nutX + n.tailX) / 2, n.boxY + n.boxH - 14);

    // Movable bridge
    const grad = ctx.createLinearGradient(bx - 11, 0, bx + 11, 0);
    if (isErr) {
      grad.addColorStop(0, "#b84637"); grad.addColorStop(0.5, "#f07e6e"); grad.addColorStop(1, "#8f3125");
    } else if (n.locked || aligned) {
      grad.addColorStop(0, "#3d9c66"); grad.addColorStop(0.5, "#6ae69c"); grad.addColorStop(1, "#2f7d51");
    } else {
      grad.addColorStop(0, "#9e7028"); grad.addColorStop(0.5, n.accent); grad.addColorStop(1, "#7a511a");
    }
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(bx - 11, n.stringY + 22);
    ctx.lineTo(bx + 11, n.stringY + 22);
    ctx.lineTo(bx + 5, n.stringY - 3);
    ctx.lineTo(bx - 5, n.stringY - 3);
    ctx.closePath();
    ctx.fill();
    if (isActive || hoverIndex === idx || draggingIndex === idx) {
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = isActive ? 2 : 1.5;
      ctx.stroke();
    }

    // Small alternating pendulum indicator inside each node header
    const pivX = n.boxX + n.boxW / 2;
    const pivY = n.boxY + 12;
    const bobX = pivX + Math.sin(n.pendulum.angle) * 24;
    const bobY = pivY + Math.cos(n.pendulum.angle) * 24;
    ctx.strokeStyle = n.locked ? "#5cd68d" : n.accent;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(pivX, pivY);
    ctx.lineTo(bobX, bobY);
    ctx.stroke();
    ctx.fillStyle = n.locked ? "#5cd68d" : n.accent;
    ctx.beginPath();
    ctx.arc(bobX, bobY, 5, 0, Math.PI * 2);
    ctx.fill();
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
        modalSub.textContent = "Complete all 4 network nodes before 0:00.";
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

    cuckooWeights.forEach((cw) => {
      cw.x += cw.dir * cw.speed * dt;
      if (cw.x > cw.maxX) { cw.x = cw.maxX; cw.dir = -1; }
      else if (cw.x < cw.minX) { cw.x = cw.minX; cw.dir = 1; }
      cw.bobPhase += dt * cw.bobSpeed;
    });

    nodes.forEach((n, idx) => {
      if (!n.locked) {
        const dynamicSpeed = n.pendulum.speed + Math.sin(pulsePhase * 2.2 + idx * 1.3) * 1.15;
        n.pendulum.phase += dynamicSpeed * dt;
        n.pendulum.angle = Math.sin(n.pendulum.phase) * n.pendulum.maxAngle * n.pendulum.dir;
        if (draggingIndex !== idx) {
          n.ratio = Math.max(MIN_RATIO, Math.min(MAX_RATIO, n.ratio + Math.sin(n.pendulum.angle) * n.pendulum.pull * dt));
          if (idx === activeIndex) updateUI();
        }
      } else {
        n.pendulum.angle *= Math.pow(0.05, dt);
      }
      if (n.flashTimer > 0) n.flashTimer = Math.max(0, n.flashTimer - dt);
      if (n.vib.amp > 0.05) { n.vib.phase += n.vib.freq * 60 * dt * 2.2; n.vib.amp *= Math.pow(0.28, dt); }
      else n.vib.amp = 0;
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

    drawNetworkEdges();
    nodes.forEach((n, idx) => drawNode(n, idx));

    cuckooWeights.forEach((cw) => {
      const wy = cw.yBase + Math.sin(cw.bobPhase) * 26;
      const wx = cw.x;
      const wHalf = cw.width / 2;
      const hHalf = cw.height / 2;

      ctx.save();
      ctx.strokeStyle = "#9c8f80";
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(wx, 0);
      ctx.lineTo(wx, wy - hHalf);
      ctx.stroke();
      ctx.restore();

      const wg = ctx.createLinearGradient(wx - wHalf, wy, wx + wHalf, wy);
      wg.addColorStop(0, "#4a201b"); wg.addColorStop(0.5, cw.colorTop); wg.addColorStop(1, "#3b1713");
      ctx.fillStyle = wg;
      roundRect(wx - wHalf, wy - hHalf, cw.width, cw.height, 12);
      ctx.fill();
      ctx.strokeStyle = "#ffd0c9";
      ctx.lineWidth = 1.6;
      ctx.stroke();

      ctx.font = "800 9px 'Segoe UI', system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = "#ffffff";
      ctx.fillText(cw.label, wx, wy + 3);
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

    for (let i = victoryParticles.length - 1; i >= 0; i--) {
      const p = victoryParticles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 220 * dt;
      p.alpha -= 0.45 * dt;
      if (p.alpha <= 0) {
        victoryParticles.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.globalAlpha = p.alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    requestAnimationFrame(loop);
  }

  updateUI();
  requestAnimationFrame(loop);
})();
