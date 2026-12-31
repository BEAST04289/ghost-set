// The workout screen: you (lime) beside your friend's ghost, both moving up the trail.
const REST = 5, READY = 3;

let audio;
function tick(freq = 660) {
  if (state.muted) return;
  try {
    audio ||= new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === "suspended") audio.resume();
    const o = audio.createOscillator(), g = audio.createGain();
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.08, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.09);
    o.connect(g).connect(audio.destination);
    o.start();
    o.stop(audio.currentTime + 0.1);
  } catch { /* no audio is fine */ }
}
function say(text) {
  if (state.muted || !window.speechSynthesis) return;
  speechSynthesis.cancel();
  speechSynthesis.speak(new SpeechSynthesisUtterance(text));
}

/**
 * set: { moves: [[id, sec, ghostSteps]], ghost: name, hard: [moveIndex, note] | null }
 * onDone({ steps, seconds, total, hardAt, doneMoves })
 */
function runSet(root, set, onDone, onQuit) {
  const total = set.moves.reduce((n, m) => n + m[1], 0);
  const hardAt = set.hard
    ? set.moves.slice(0, set.hard[0]).reduce((n, m) => n + m[1], 0) + set.moves[set.hard[0]][1] / 2
    : null;
  const mySteps = set.moves.reduce((n, m) => n + stepsFor(m[0], m[1]), 0);
  const ghostSteps = set.moves.reduce((n, m) => n + m[2], 0);
  const scale = Math.max(mySteps, ghostSteps, 1);

  // One flat timeline: ready, move, rest, move ...
  const phases = [{ type: "ready", len: READY, i: 0 }];
  set.moves.forEach((m, i) => {
    if (i) phases.push({ type: "rest", len: REST, i });
    phases.push({ type: "work", len: m[1], i });
  });

  const title = h("h1", { class: "move-name" });
  const cue = h("p", { class: "muted cue" });
  const clock = h("div", { class: "clock", "aria-live": "off" });
  const beat = h("div", { class: "beat muted" });
  const ring = svgEl("svg", { viewBox: "0 0 120 120", class: "ring", "aria-hidden": "true" });
  const arc = svgEl("circle", { cx: 60, cy: 60, r: 54, pathLength: 1, class: "arc" });
  ring.append(svgEl("circle", { cx: 60, cy: 60, r: 54, class: "base" }), arc);
  const bubble = h("div", { class: "bubble", hidden: true, role: "status" });
  const bars = set.moves.map(() => h("i", {}, h("b")));

  const svg = svgEl("svg", { viewBox: "0 0 240 132", class: "stage", "aria-hidden": "true" });
  const ghost = makeFigure("ghost", set.outfit), me = makeFigure("me", state.outfit);
  ghost.el.setAttribute("transform", "translate(12 4)");
  me.el.setAttribute("transform", "translate(128 4)");
  const ground = svgEl("path", { d: "M0 118H240", class: "ground" });
  const ticks = svgEl("path", { class: "ticks", d: Array.from({ length: 16 }, (_, k) => `M${k * 20} 122l-6 7`).join(" ") });
  svg.append(ground, ticks, ghost.el, me.el);

  const meDot = h("span", { class: "dot me" }), ghostDot = h("span", { class: "dot ghost" });
  const flag = hardAt == null ? null : h("span", { class: "flag", title: "Where it got hard" }, "⚑");
  const meCount = h("b", { class: "lime" }, "0"), ghostCount = h("b", {}, "0");
  const unit = h("span", {}, " steps");
  const trail = h("div", { class: "trail" }, h("div", { class: "track" }, flag, ghostDot, meDot),
    h("div", { class: "trail-label" },
      h("span", {}, "You ", meCount, unit), h("span", { class: "muted" }, set.ghost, " ", ghostCount)));

  const muteLabel = () => [icon(state.muted ? "mute" : "sound"), state.muted ? "Sound off" : "Sound on"];
  const muteBtn = h("button", { class: "icon-btn", onclick: () => {
    state.muted = !state.muted; save();
    fill(muteBtn, muteLabel());
    if (state.muted && window.speechSynthesis) speechSynthesis.cancel();
  } }, muteLabel());

  root.replaceChildren(h("div", { class: "player" },
    h("div", { class: "player-top" },
      h("button", { class: "icon-btn", onclick: () => { stopLoop(); onQuit(); } }, icon("x"), "Close"), muteBtn),
    h("div", { class: "segments" }, bars),
    title, cue, h("div", { class: "stage-wrap" }, svg,
      h("div", { class: "names" }, h("span", { class: "muted" }, set.ghost), h("span", { class: "lime" }, "You"))),
    h("div", { class: "timer" }, h("div", { class: "dial" }, ring, clock), beat),
    bubble,
    trail,
    h("button", { class: "btn-second", onclick: () => finish() }, "Stop here")));

  let lock = null;
  const wake = async () => { try { lock = await navigator.wakeLock?.request("screen"); } catch { /* optional */ } };
  wake();

  // Time only advances while the page is visible, so switching apps pauses the set.
  let phase = 0, inPhase = 0, last = performance.now(), raf = 0, done = false;
  let worked = 0, steps = 0, noteShown = false, lastBeat = -1, lastPhase = -1, lastSecond = 0;
  const onVisible = () => { last = performance.now(); if (!document.hidden) wake(); };
  document.addEventListener("visibilitychange", onVisible);

  function stopLoop() {
    done = true;
    cancelAnimationFrame(raf);
    document.removeEventListener("visibilitychange", onVisible);
    lock?.release?.();
    window.speechSynthesis?.cancel();
  }
  function finish(completed = false) {
    if (done) return;
    stopLoop();
    onDone({ completed, steps, seconds: Math.round(worked), total, hardAt });
  }

  function stepsBefore(i, col) {
    return set.moves.slice(0, i).reduce((n, m) => n + (col === "me" ? stepsFor(m[0], m[1]) : m[2]), 0);
  }

  function frame(now) {
    if (done) return;
    const dt = Math.min((now - last) / 1000, 0.25) * (window.SPEED || 1); // SPEED is used by tests
    last = now;
    inPhase += dt;
    let cur = phases[phase];
    if (cur.type === "work") worked += Math.min(dt, Math.max(0, cur.len - (inPhase - dt)));
    if (inPhase >= cur.len) {
      if (cur.type === "work") {
        steps = set.duel ? 0 : stepsBefore(cur.i + 1, "me");
        bars[cur.i].firstChild.style.width = "100%";
      }
      phase += 1;
      inPhase = 0;
      if (phase >= phases.length) return finish(true);
      cur = phases[phase];
    }
    const [id, sec, friendSteps] = set.moves[cur.i];
    const move = MOVES[id];

    if (phase !== lastPhase) {
      lastPhase = phase;
      lastBeat = -1;
      title.textContent = cur.type === "rest" ? `Next: ${move.name}` : move.name;
      cue.textContent = move.cue;
      if (cur.type !== "work") say(cur.type === "rest" ? `Next, ${move.name}` : `Get ready. ${move.name}`);
      else say("Go");
    }

    let ghostNow = stepsBefore(cur.i, "ghost"), swing = 0;
    if (cur.type === "work") {
      const mine = stepsFor(id, sec);
      const each = sec / Math.max(mine, 1);
      const count = Math.min(mine, Math.floor(inPhase / each + 1e-6));
      steps = stepsBefore(cur.i, "me") + count;
      if (count !== lastBeat) {
        if (count > 0 && !set.duel) { tick(); buzz(12); replay(clock, "pop"); }
        lastBeat = count;
      }
      ghostNow += Math.floor((friendSteps * inPhase) / sec);
      swing = move.tempo ? (1 - Math.cos((2 * Math.PI * inPhase) / each)) / 2 : (1 - Math.cos(inPhase * 2)) / 2;
      const ghostEach = sec / Math.max(friendSteps, 1);
      ghost.draw(id, move.tempo ? (1 - Math.cos((2 * Math.PI * inPhase) / ghostEach)) / 2 : swing);
      clock.textContent = Math.ceil(sec - inPhase);
      beat.textContent = move.tempo ? `Rep ${Math.min(count + 1, mine)} of ${mine}` : "Hold and breathe";
      if (set.duel) { beat.textContent = "Go at your speed. Count your reps."; steps = 0; }
      bars[cur.i].firstChild.style.width = `${(100 * inPhase) / sec}%`;
      ticks.style.transform = `translateX(${-((steps * 7) % 20)}px)`;
    } else {
      ghost.draw(id, 0);
      clock.textContent = Math.ceil(cur.len - inPhase);
      beat.textContent = cur.type === "rest" ? "Rest" : "Get ready. Stop if anything hurts.";
    }
    me.draw(id, swing);
    arc.style.strokeDashoffset = Math.min(1, inPhase / cur.len);
    // The 3, 2, 1 before the first move pops in the middle of the ring.
    if (cur.type === "ready" && Number(clock.textContent) !== lastSecond) {
      lastSecond = Number(clock.textContent);
      replay(clock, "pop");
    }

    meCount.textContent = set.duel ? "?" : steps;
    unit.textContent = set.duel ? " reps" : steps === 1 ? " step" : " steps";
    meDot.hidden = !!set.duel;
    ghostCount.textContent = ghostNow;
    meDot.style.left = `${(100 * steps) / scale}%`;
    ghostDot.style.left = `${(100 * ghostNow) / scale}%`;
    if (flag) {
      const [hi] = set.hard;
      flag.style.left = `${(100 * (stepsBefore(hi, "ghost") + set.moves[hi][2] / 2)) / scale}%`;
    }
    if (!noteShown && hardAt != null && worked >= hardAt && set.hard[1]) {
      noteShown = true;
      fill(bubble, h("span", { class: "avatar" }, set.ghost.slice(0, 1).toUpperCase()),
        h("span", {}, h("small", {}, `${set.ghost} found this hard`), h("strong", {}, `“${set.hard[1]}”`)));
      bubble.hidden = false;
      buzz([30, 50, 30]);
      tick(990);
      say(`${set.ghost} says: ${set.hard[1]}`);
    }
    raf = requestAnimationFrame(frame);
  }
  tick(520); // created inside the Start tap, so iPhones allow the sound
  say("Get ready");
  raf = requestAnimationFrame(frame);
}
