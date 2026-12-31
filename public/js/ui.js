// Building blocks shared by every screen: elements, icons, motion and the walking scene.

function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "class") el.className = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  el.append(...nodes(kids));
  return el;
}
// Skips the empty results of "condition && element". Strings become text nodes,
// so text from a link can never run as HTML.
const nodes = (kids) => kids.flat(Infinity).filter((k) => k != null && k !== false && k !== true)
  .map((k) => (k.nodeType ? k : String(k)));
const fill = (el, ...kids) => el.replaceChildren(...nodes(kids));

/* ---------- icons: 24px line drawings ---------- */
const ICONS = {
  invite: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20a6 6 0 0 1 12 0M16 10h6M19 7v6",
  send: "M3 10L21 3l-7 18-3-8-8-3zM11 13L21 3",
  phone: "M8 2.5h8a2 2 0 0 1 2 2v15a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2v-15a2 2 0 0 1 2-2zM11 18.5h2",
  moon: "M20.5 14A9 9 0 0 1 10 3.5a9 9 0 1 0 10.5 10.5z",
  box: "M6 4h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z",
  today: "M4 11l8-7 8 7M6 10v10h4v-6h4v6h4V10",
  trail: "M7 20h8a3.5 3.5 0 0 0 0-7H9a3.5 3.5 0 0 1 0-7h8M7 20h.01M17 6h.01",
  play: "M7 4.5v15l12-7.5z",
  shirt: "M8 4l4 2 4-2 5 4-3 4-1.5-1V20h-9v-9L6 12 3 8z",
  coach: "M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z",
  flame: "M12 3c.6 4.2 6 6 6 11.5a6 6 0 0 1-12 0c0-2.6 1.4-4.2 2.6-5.6.2 1.6 1 2.3 1.9 2.7C10 8.4 11 5.6 12 3z",
  bolt: "M13 3L5 14h6l-1 7 9-12h-6z",
  drop: "M12 3.5s6 6.3 6 11a6 6 0 0 1-12 0c0-4.7 6-11 6-11z",
  lock: "M8 11V8a4 4 0 0 1 8 0v3M6 11h12v9H6z",
  go: "M9 5l7 7-7 7",
  x: "M6 6l12 12M18 6L6 18",
  sound: "M4 9h4l5-4v14l-5-4H4zM16.5 9a4.5 4.5 0 0 1 0 6",
  mute: "M4 9h4l5-4v14l-5-4H4zM16 9.5l5 5M21 9.5l-5 5",
  tune: "M4 8h9M17 8h3M4 16h3M11 16h9M15 5.5v5M9 13.5v5",
  check: "M5 12.5l4.5 4.5L19 7.5",
  people: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20c0-3.6 2.6-6 6-6s6 2.4 6 6M16 4.5a3.5 3.5 0 0 1 0 6.5M17.5 14.5c2.1.7 3.5 2.7 3.5 5.5",
};
function icon(name) {
  const svg = svgEl("svg", { viewBox: "0 0 24 24", class: "ic", "aria-hidden": "true" });
  svg.append(svgEl("path", { d: ICONS[name] }));
  return svg;
}

/* ---------- motion and touch ---------- */
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const buzz = (pattern) => { try { navigator.vibrate?.(pattern); } catch { /* not on iPhone */ } };

// Restart a CSS animation on an element.
function replay(el, cls) {
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}

function countUp(el, to, prefix = "") {
  el.textContent = prefix + to;
  if (calm() || to <= 0) return;
  const start = performance.now();
  const frame = (now) => {
    const k = Math.min(1, (now - start) / 700);
    if (el.dataset.fixed) return; // the person corrected the count meanwhile
    el.textContent = prefix + Math.round(to * (1 - (1 - k) ** 3));
    if (k < 1) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

// A short burst, kept for real moments: a win, a goal week, an unlock.
function confetti() {
  [660, 880, 1175].forEach((f, i) => setTimeout(() => tick(f), i * 110));
  if (calm()) return;
  buzz([20, 40, 20]);
  const rand = (a, b) => (a + Math.random() * (b - a)).toFixed(2);
  const layer = h("div", { class: "confetti", "aria-hidden": "true" }, Array.from({ length: 40 }, () =>
    h("i", { style: `--x:${rand(-1, 1)};--y:${rand(0.3, 1)};--r:${rand(-2, 2)}turn;--d:${rand(0, 0.15)}s` })));
  document.getElementById("phone").append(layer);
  setTimeout(() => layer.remove(), 1700);
}

/* ---------- the walking scene: you and a friend's ghost, moving forward together ---------- */
function ghostScene(friend, moveId = "march", look = "") {
  const svg = svgEl("svg", { viewBox: "0 0 240 132", class: "scene", "aria-hidden": "true" });
  const ghost = makeFigure("ghost", look), me = makeFigure("me", state.outfit);
  ghost.el.setAttribute("transform", "translate(20 4)");
  me.el.setAttribute("transform", "translate(120 4)");
  const dashes = svgEl("path", { class: "ticks", d: Array.from({ length: 13 }, (_, k) => `M${k * 24} 124h10`).join(" ") });
  svg.append(
    svgEl("ellipse", { cx: 174, cy: 115, rx: 34, ry: 5, class: "shadow" }),
    svgEl("path", { d: "M0 116H240", class: "ground" }),
    dashes, ghost.el, me.el);

  const tempo = (MOVES[moveId].tempo || 3) * 1000;
  const swing = (ms) => (1 - Math.cos((2 * Math.PI * ms) / tempo)) / 2;
  const draw = (ms) => {
    ghost.draw(moveId, swing(ms + tempo * 0.3)); // a little out of step: two people, not a mirror
    me.draw(moveId, swing(ms));
    dashes.setAttribute("transform", `translate(${-((ms / 55) % 24)} 0)`);
  };
  draw(tempo / 2);
  if (!calm()) {
    const loop = (ms) => {
      if (!svg.isConnected) return; // the screen changed, so stop
      draw(ms);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }
  return h("figure", { class: "road" }, svg,
    h("figcaption", {}, h("span", { class: "muted" }, friend), h("span", { class: "lime" }, "You")));
}
