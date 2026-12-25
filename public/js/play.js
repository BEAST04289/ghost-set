// Two full-screen extras: the red light, green light game, and "your week" as a tap-through story.

/* ---------- red light, green light ---------- */
// March while the screen is lime, freeze when it goes dark. Colour changes are at least
// two seconds apart, so nothing flashes.
const GAME_SECONDS = 40;
function runGame(root, onDone, onQuit) {
  const between = (a, b) => a + Math.random() * (b - a);
  const word = h("h1", { class: "game-word" }, "Get ready");
  const hint = h("p", {}, "March on lime. Freeze on dark.");
  const left = h("strong", {}, GAME_SECONDS);
  const svg = svgEl("svg", { viewBox: "0 0 120 126", class: "game-fig", "aria-hidden": "true" });
  const me = makeFigure("me", state.outfit);
  me.el.setAttribute("transform", "translate(10 4)");
  me.draw("march", 0);
  svg.append(me.el);

  let go = false, until = 3, time = -3, moved = 0, last = performance.now(), raf = 0, done = false, lock = null;
  navigator.wakeLock?.request("screen").then((l) => { if (done) l.release(); else lock = l; }, () => {});
  const stop = () => {
    done = true;
    cancelAnimationFrame(raf);
    lock?.release?.();
    window.speechSynthesis?.cancel();
  };
  const finish = () => {
    if (done) return;
    stop();
    onDone({ steps: Math.round(moved / 1.5), seconds: Math.max(0, Math.round(time)), total: GAME_SECONDS, hardAt: null });
  };
  const box = h("div", { class: "player game" },
    h("div", { class: "player-top" },
      h("button", { class: "icon-btn", onclick: () => { stop(); onQuit(); } }, icon("x"), "Close"),
      h("span", { class: "icon-btn" }, left, " seconds")),
    h("div", { class: "game-mid" }, svg, word, hint),
    h("button", { class: "btn-second", onclick: finish }, "Stop here"));
  fill(root, box);

  function frame(now) {
    if (done) return;
    if (!box.isConnected) return stop();
    const dt = Math.min((now - last) / 1000, 0.25) * (window.SPEED || 1); // paused while the app is hidden
    last = now;
    time += dt;
    until -= dt;
    if (go) moved += dt;
    if (time >= GAME_SECONDS) return finish();
    if (until <= 0) {
      go = !go;
      until = go ? between(3.5, 6.5) : between(2, 3.5);
      box.classList.toggle("go", go);
      word.textContent = go ? "Move!" : "Freeze!";
      hint.textContent = go ? "March on the spot" : "Hold it. Not a wobble.";
      replay(word, "pop");
      buzz(go ? 20 : [40, 40, 40]);
      tick(go ? 880 : 330);
      say(go ? "Go" : "Freeze");
    }
    if (go) me.draw("march", (1 - Math.cos((2 * Math.PI * moved) / 1.5)) / 2);
    left.textContent = Math.ceil(GAME_SECONDS - Math.max(0, time));
    raf = requestAnimationFrame(frame);
  }
  tick(520); // inside the tap, so iPhones allow the sound
  raf = requestAnimationFrame(frame);
}

function startGame() {
  closeSheet();
  nav.hidden = true;
  current = null;
  const set = { moves: [["march", GAME_SECONDS, 0]], friend: null, hard: null };
  // The game counts like a friend challenge, so it can bring a lost flame back.
  runGame(screen, (result) => record(set, result, true), () => show("today"));
}

/* ---------- your week ---------- */
const lastWeek = () => addDays(weekStart(today()), -7);

function showWeek(week) {
  const list = sessionsIn(week);
  const sum = (sessions) => sessions.reduce((n, s) => n + s.steps, 0);
  const steps = sum(list), before = sum(sessionsIn(addDays(week, -7))), days = daysIn(list);
  const together = {};
  for (const s of list) if (s.with) together[s.with] = (together[s.with] || 0) + s.steps;
  const [friend, shared] = Object.entries(together).sort((a, b) => b[1] - a[1])[0] || [];
  const marks = new Set(list.map((s) => s.d));

  const big = (n) => { const el = h("strong", { class: "huge lime" }); countUp(el, n); return el; };
  const slides = [
    () => [big(days), h("h1", {}, days === 1 ? "day you showed up" : "days you showed up"),
      h("span", { class: "pips" }, [..."MTWTFSS"].map((l, i) => h("i", { class: marks.has(addDays(week, i)) ? "on" : "" }, l)))],
    // Only ever compared when it is good news.
    () => [big(steps), h("h1", {}, "steps forward"),
      h("p", { class: "muted" }, before && steps > before ? `${Math.round((100 * (steps - before)) / before)}% more than the week before.` : "None of them can be taken away.")],
    friend && (() => [ghostScene(friend), h("h1", {}, `${shared} of them beside ${friend}`), h("p", { class: "muted" }, "Send them a set. They showed up for you.")]),
    () => [ghostScene(friend || "Your friend"), h("h1", {}, "Every rep moved you forward."),
      h("button", { class: "btn-main", onclick: (e) => { e.stopPropagation(); shareStory(String(steps), "steps this week", `${days} ${days === 1 ? "day" : "days"} showed up`); } }, "Share my week")],
  ].filter(Boolean);

  state.weekSeen = week;
  save();
  nav.hidden = true;
  let at = 0;
  const bars = slides.map(() => h("i", {}, h("b")));
  const stage = h("div", { class: "slide", "aria-live": "polite" });
  const next = h("button", { class: "btn-second", onclick: () => { if (at + 1 < slides.length) { at += 1; paint(); } else show("today"); } });
  const back = h("button", { class: "icon-btn", onclick: () => { at -= 1; paint(); } }, "Back");
  const paint = () => {
    bars.forEach((b, i) => { b.firstChild.style.width = i <= at ? "100%" : "0"; });
    fill(stage, slides[at]());
    replay(stage, "slide-in");
    back.hidden = at === 0;
    next.textContent = at + 1 < slides.length ? "Next" : "Done";
  };
  fill(screen, h("div", { class: "player" },
    h("div", { class: "segments" }, bars),
    h("div", { class: "player-top" }, h("button", { class: "icon-btn", onclick: () => show("today") }, icon("x"), "Close"), back),
    stage, next));
  paint();
}
