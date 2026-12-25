// Screens: Today, Set (player.js), Result and send, Trail, Coach.
const screen = document.getElementById("screen");
const nav = document.getElementById("nav");
const sheet = document.getElementById("sheet");
let linked = null;      // friend's set from the link that opened the app
let coachPlan = null;   // last reply from the coach

const UNLOCKS = Object.entries(MOVES).filter(([, m]) => m.unlock).sort((a, b) => a[1].unlock - b[1].unlock);
const nextUnlock = (steps) => UNLOCKS.find(([, m]) => m.unlock > steps);

function toast(text) {
  const el = document.getElementById("toast");
  el.textContent = text;
  el.classList.add("show");
  clearTimeout(toast.t);
  toast.t = setTimeout(() => el.classList.remove("show"), 2600);
}

function show(view, ...args) {
  closeSheet();
  const tabs = { today: showToday, trail: showTrail, coach: showCoach };
  nav.hidden = !tabs[view];
  for (const b of nav.children) b.classList.toggle("on", b.dataset.tab === view);
  screen.scrollTop = 0;
  (tabs[view] || view)(...args);
}

/* ---------- shared pieces ---------- */
const chips = (moves) => h("div", { class: "chips" },
  moves.map(([id, sec]) => h("span", { class: "chip" }, `${MOVES[id].name} · ${sec}s`)));

function waitingSet() {
  if (linked) return linked;
  const unread = state.inbox.find((s) => !s.done);
  if (unread) return unread;
  return DEMO_SETS[state.sessions.length % DEMO_SETS.length];
}

// Turn any set into what the player needs.
const EASY_ON_KNEES = { sitstand: "march", wallsit: "wallpush", plank: "wallpush", birddog: "march" };
const fit = (m) => state.profile?.knees && EASY_ON_KNEES[m[0]]
  ? [EASY_ON_KNEES[m[0]], m[1], stepsFor(EASY_ON_KNEES[m[0]], m[1])] : [m[0], m[1], m[2] ?? stepsFor(m[0], m[1])];
const forPlayer = (set) => ({
  moves: set.moves.map(fit),
  ghost: set.self ? "Past you" : set.from || "Pace",
  friend: set.self ? null : set.from || null,
  demo: !!set.demo,
  hard: set.hard || null,
});
// A coming-back set is shorter: first two moves plus the friend's hard one if different.
const shorter = (set) => ({ ...set, moves: set.moves.slice(0, 3),
  hard: set.hard && set.hard[0] < 3 ? set.hard : set.hard ? [2, set.hard[1]] : null });

function start(set) {
  closeSheet();
  nav.hidden = true;
  const s = forPlayer(set);
  runSet(screen, s, (result) => record(s, result), () => show("today"));
}

// Bank a finished workout: bonuses, shared trail, flame.
function addSteps(steps, friend, secs) {
  const comeback = daysAway() >= 2;
  const bonusDue = comeback && (!state.bonusOn || daysBetween(state.bonusOn, today()) >= 7);
  const bonus = bonusDue ? 10 : 0;
  if (bonusDue) state.bonusOn = today();
  if (comeback) state.comebacks += 1;
  const before = state.steps;
  // Checkpoint: every 5th day you show up. Days in total, not in a row, so it cannot be broken.
  let checkpoint = 0;
  if (lastSession()?.d !== today()) {
    state.days += 1;
    if (state.days % 5 === 0) checkpoint = 10;
  }
  const gained = steps + bonus + checkpoint;
  state.steps += gained;
  if (friend) state.shared[friend] = (state.shared[friend] || 0) + gained;
  state.sessions.push({ d: today(), steps: gained, with: friend || "", secs });
  state.sessions = state.sessions.slice(-400);
  state.away = false;
  state.movedOn = null;
  return { bonus, checkpoint, before };
}

function record(set, result) {
  if (result.steps === 0) { toast("No steps yet. Come back whenever you like."); return show("today"); }
  const out = addSteps(result.steps, set.friend, result.seconds);
  out.relit = lightFlame(false);
  // Their link is now answered, and their note is pinned to your trail.
  state.inbox.forEach((s) => { if (s.from === set.friend) s.done = true; });
  if (linked?.from === set.friend) linked = null;
  if (set.friend && set.hard?.[1]) {
    state.flags = [...state.flags.filter((f) => f.note !== set.hard[1]), { at: state.steps, from: set.friend, note: set.hard[1] }].slice(-6);
  }
  save();
  show(showResult, set, result, out);
}

/* ---------- Challenge ---------- */
function startDuel(them) {
  closeSheet();
  nav.hidden = true;
  runSet(screen, { duel: true, moves: [[them.move, DUEL_SECONDS, them.count]], ghost: them.from, hard: null },
    () => show(showCount, them), () => show("today"));
}

function showCount(them) {
  let count = usualOf(them.move) || (them.move === "march" ? 20 : 6);
  const big = h("strong", { class: "big" }, count);
  const change = (by) => { count = Math.max(0, Math.min(200, count + by)); big.textContent = count; };
  fill(screen, 
    h("h1", {}, "How many did you do?"),
    h("p", { class: "muted" }, `${MOVES[them.move].name}, ${DUEL_SECONDS} seconds. Honest counts only.`),
    h("section", { class: "card hero center" }, big,
      h("div", { class: "row center" }, [-5, -1, 1, 5].map((by) =>
        h("button", { class: "round", onclick: () => change(by) }, by > 0 ? `+${by}` : by)))),
    h("button", { class: "btn-main", onclick: () => finishDuel(them, count) }, "See who won"),
    h("button", { class: "btn-second", onclick: () => show("today") }, "Cancel"));
}

function finishDuel(them, count) {
  if (!count) { toast("No reps yet. Try again when you like."); return show("today"); }
  const me = { count, usual: usualOf(them.move) };
  const verdict = judge(me, them);
  const prize = { win: 10, tie: 5, loss: 0 }[verdict.result];
  state.reps[them.move] = [...(state.reps[them.move] || []), count].slice(-3);
  if (verdict.result === "win") state.wins += 1;
  const out = addSteps(count + prize, them.from, DUEL_SECONDS);
  out.relit = lightFlame(true);
  if (them.key) { state.duelSeen = them.key; state.duel = null; }
  save();
  show(showVerdict, them, me, verdict, prize, out);
}

function showVerdict(them, me, verdict, prize, out) {
  const headline = { win: `You beat ${them.from}!`, loss: `${them.from} takes this one.`, tie: "Dead heat." }[verdict.result];
  const top = Math.max(me.count, them.count, 1);
  const bar = (label, p, mine) => h("div", {},
    h("div", { class: "row between" }, h("span", { class: mine ? "lime" : "muted" }, label),
      h("strong", {}, verdict.fair ? `${p.count} reps · ${Math.round((100 * p.count) / p.usual)}% of usual` : `${p.count} reps`)),
    h("div", { class: "meter" }, h("b", { class: mine ? "" : "them", style: `width:${(100 * p.count) / top}%` })));
  const name = h("input", { maxlength: 16, placeholder: "Your first name", value: state.name, "aria-label": "Your name" });
  const rematch = () => {
    state.name = name.value.trim();
    save();
    if (!state.name) { name.focus(); return toast("Add a name so your friend knows it’s you"); }
    const url = duelUrl({ from: state.name, move: them.move, count: me.count, usual: me.usual, t: state.shared[them.from] });
    openSend(url, `I did ${me.count} in ${DUEL_SECONDS}s. Beat that?`);
  };
  fill(screen, 
    h("header", { class: "top" }, h("span", { class: "brand" }, "Challenge")),
    h("h1", {}, headline),
    h("section", { class: "card hero" }, bar("You", me, true), bar(them.from, them, false),
      h("p", { class: "muted small" }, verdict.fair ? "Scored against your own usual, so anyone can win." : "First round: most reps. Next time it is you against your own usual."),
      prize > 0 && h("p", { class: "lime" }, `+${prize} bonus steps`),
      bonusLines(out)),
    name,
    h("button", { class: "btn-main", onclick: rematch }, "Send a rematch"),
    h("button", { class: "btn-second", onclick: () => shareStory(String(me.count), verdict.result === "win" ? `I beat ${them.from}` : `${MOVES[them.move].name} challenge`, `${DUEL_SECONDS} seconds. Your turn?`) }, "Share to your story"),
    h("button", { class: "btn-second", onclick: () => show("today") }, "Done"));
}

const bonusLines = (out) => [
  out.bonus > 0 && h("p", { class: "lime" }, `+${out.bonus} for coming back`),
  out.checkpoint > 0 && h("p", { class: "unlock" }, `Checkpoint: ${state.days} days you showed up. +${out.checkpoint}`),
  out.relit && h("p", { class: "unlock" }, `🔥 Flame relit: ${state.flame} days`),
];

/* ---------- Today ---------- */
function showToday() {
  const away = daysAway();
  const moved = state.movedOn === today();
  const doneToday = lastSession()?.d === today() && !state.away;
  let set = waitingSet();
  if (away >= 2) set = shorter(set);

  const head = h("header", { class: "top" },
    h("span", { class: "brand" }, "Ghost Set"),
    h("div", { class: "row" },
      h("button", { class: "icon-btn", onclick: () => show("trail"), "aria-label": "Flame days" }, `🔥 ${flameShown()}`),
      h("button", { class: "pill", onclick: () => show("trail") }, `${state.steps} steps`)));

  if (moved) {
    fill(screen, head,
      h("h1", {}, "See you tomorrow."),
      h("p", { class: "muted" }, "Rest is fine. Your trail stays exactly where it is."),
      h("button", { class: "btn-main", onclick: addReminder }, "Add a reminder"),
      h("button", { class: "btn-second", onclick: () => { state.movedOn = null; save(); show("today"); } }, "I changed my mind"));
    return;
  }

  const headline = away >= 2 ? "Welcome back. Nothing reset."
    : doneToday ? "You showed up today."
    : "One small step today.";
  const sub = away >= 2 ? `Your ${state.steps} steps are still here. This set is shorter, and coming back adds bonus steps.`
    : doneToday ? "That is enough. Go again only if you want to."
    : "About a minute. All you need is a wall and a chair.";

  const duel = state.duel;
  const challenge = todaysChallenge();
  const asleep = state.flameDay && !flameShown();
  const next = nextUnlock(state.steps);
  const prevMark = next ? next[1].unlock - 100 : 300;
  const who = set.from;

  fill(screen, head,
    h("h1", {}, headline),
    h("p", { class: "muted" }, sub),
    asleep && h("p", { class: "banner" }, "Your flame is asleep. A friend challenge wakes it."),
    duel && h("section", { class: "card hero" },
      h("strong", {}, `${duel.from} challenged you`),
      h("p", {}, `${MOVES[duel.move].name}, ${DUEL_SECONDS} seconds. ${duel.from} did ${duel.count}.`),
      h("button", { class: "btn-main", onclick: () => startDuel(duel) }, "Accept challenge")),
    h("section", { class: "card hero" },
      h("div", { class: "row" },
        h("span", { class: "avatar" }, who.slice(0, 1).toUpperCase()),
        h("div", {},
          h("strong", {}, state.sessions.length && set.demo ? `${who} sent one back` : `${who} saved you a spot`),
          h("p", { class: "muted small" }, set.demo ? "Demo friend · you move beside her ghost" : "You move beside their ghost"))),
      chips(set.moves),
      state.shared[who] > 0 && h("p", { class: "small" }, `Your trail with ${who}: ${state.shared[who]} steps`),
      set.hard?.[1] && h("p", { class: "small lime" }, "⚑ A note is waiting at the hard part")),
    h("button", { class: duel ? "btn-second" : "btn-main", onclick: () => start(set) }, `Start with ${who}`),
    h("button", { class: "btn-second", onclick: openRescue }, "Not today"),
    !state.profile && h("button", { class: "card option", onclick: () => openStart() },
      h("strong", {}, "New here? 3 taps to fit it to you"), h("span", { class: "muted small" }, "The coach builds your first set.")),
    h("button", { class: "card option", onclick: () => startDuel(riyaDuel()) },
      h("span", { class: "lime small" }, "Today’s challenge"), h("strong", {}, `${challenge.title} · ${DUEL_SECONDS}s`),
      h("span", { class: "muted small" }, `Demo friend Riya did ${challenge.riya}. Beat her?`)),
    h("button", { class: "card row between", onclick: () => show("trail") },
      h("div", { class: "grow" },
        h("strong", {}, next ? `${next[1].unlock - state.steps} steps to ${next[1].name}` : "Every move unlocked"),
        h("div", { class: "meter" }, h("b", { style: `width:${next ? (100 * (state.steps - prevMark)) / 100 : 100}%` })),
        h("p", { class: "muted small" }, `Checkpoint in ${5 - (state.days % 5)} more ${5 - (state.days % 5) === 1 ? "day" : "days"} you show up`))),
    habitCard(),
    h("div", { class: "row between friends" },
      h("span", { class: "muted" }, "Friends"),
      h("button", { class: "pill", onclick: invite }, "Invite")),
    h("button", { class: "text-btn", onclick: () => { state.away = true; state.movedOn = null; save(); show("today"); toast("Pretending 3 days passed"); } },
      "Demo: skip 3 days"));
}

function invite() {
  const set = waitingSet();
  sendSet({ from: state.name || "A friend", moves: set.moves.map((m) => [m[0], m[1], m[2] ?? stepsFor(m[0], m[1])]), hard: null, t: 0 },
    "Fancy a one-minute set with me? No signup.");
}

/* ---------- Not today ---------- */
function openRescue() {
  const option = (title, text, action) =>
    h("button", { class: "card option", onclick: action }, h("strong", {}, title), h("span", { class: "muted small" }, text));
  const set = state.inbox[0] || waitingSet();
  openSheet(
    h("h2", {}, "That’s fine. Pick what fits."),
    option("Easier version", "30 seconds, two gentle moves. Counts in full.",
      () => start({ from: null, moves: EASY_SET, hard: null })),
    option(`${set.from}’s saved set`, "Do it at your own pace. Counts in full.", () => start(set)),
    option("Move to tomorrow", "Once. After that it counts as missed.", () => {
      const y = state.movedOn && daysBetween(state.movedOn, today()) <= 1;
      if (y) return toast("Already moved once. Try the easier one?");
      state.movedOn = today(); save(); show("today");
    }),
    h("a", { class: "text-btn", target: "_blank", rel: "noopener",
      href: `https://wa.me/?text=${encodeURIComponent("I nearly skipped today. Send me a set or a push? " + baseUrl())}` },
      "Ask a friend for a boost"));
}

function addReminder() {
  const d = new Date(Date.now() + 86400000);
  const day = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:ghostset", "BEGIN:VEVENT", `UID:${Date.now()}@ghostset`,
    `DTSTAMP:${day}T000000Z`, `DTSTART:${day}T180000`, "DURATION:PT5M", `SUMMARY:${nudge()}`,
    `URL:${baseUrl()}`, "BEGIN:VALARM", "TRIGGER:PT0M", "ACTION:DISPLAY", "DESCRIPTION:One small step", "END:VALARM",
    "END:VEVENT", "END:VCALENDAR"].join("\r\n");
  const a = h("a", { href: URL.createObjectURL(new Blob([ics], { type: "text/calendar" })), download: "ghost-set.ics" });
  a.click();
  toast("Reminder file saved for 6 PM tomorrow");
}

/* ---------- Result ---------- */
function showResult(set, result, out) {
  const { before } = out;
  let steps = result.steps;
  const friend = set.friend;
  const past = result.hardAt == null ? null : Math.round(result.seconds - result.hardAt);
  const headline = past != null && past > 0 ? `You lasted ${past}s past ${friend}’s hard moment.`
    : past != null && result.seconds < result.total ? `You got ${result.seconds}s in. Every step counts.`
    : result.seconds >= result.total ? "Finished. Every rep moved you forward."
    : `${result.seconds} seconds done. That counts.`;

  const count = h("strong", { class: "big" }, `+${steps}`);
  const withLine = h("p", { class: "muted" });
  const paint = () => {
    count.textContent = `+${steps}`;
    withLine.textContent = friend ? `Your trail with ${friend}: ${state.shared[friend]} steps` : `Your trail: ${state.steps} steps`;
  };
  const adjust = (by) => {
    const next = Math.max(0, Math.min(150, steps + by)), diff = next - steps;
    steps = next;
    state.steps += diff;
    if (friend) state.shared[friend] += diff;
    lastSession().steps += diff;
    save();
    paint();
  };
  paint();

  const unlocked = UNLOCKS.find(([, m]) => m.unlock > before && m.unlock <= state.steps);

  let hardest = set.moves.length - 1;
  const picks = set.moves.map((m, i) => h("button", { class: "chip pick" + (i === hardest ? " on" : ""), onclick: () => {
    hardest = i;
    picks.forEach((p, j) => p.classList.toggle("on", j === i));
  } }, MOVES[m[0]].name));
  const note = h("input", { maxlength: 80, placeholder: "Legs burned. Breathe out and stay.", "aria-label": "Your note" });
  const name = h("input", { maxlength: 16, placeholder: "Your first name", value: state.name, "aria-label": "Your name", autocomplete: "given-name" });

  const send = () => {
    state.name = name.value.trim();
    save();
    if (!state.name) { name.focus(); return toast("Add a name so your friend knows it’s you"); }
    // Ghost steps are what you actually did, so your friend races your real effort.
    let left = steps;
    const moves = set.moves.map((m, i) => {
      const done = i === set.moves.length - 1 ? left : Math.min(left, stepsFor(m[0], m[1]));
      left -= done;
      return [m[0], m[1], done];
    });
    sendSet({ from: state.name, moves, hard: [hardest, note.value.trim() || "This part got me. Stay with it."],
      t: friend ? state.shared[friend] : steps }, "I did mine. Saved you a spot: 60 seconds, no signup.");
  };

  fill(screen, 
    h("header", { class: "top" }, h("span", { class: "brand" }, "Ghost Set")),
    h("h1", {}, headline),
    h("section", { class: "card hero center" },
      count, h("p", { class: "muted small" }, "steps. Not quite right? Fix the count."),
      h("div", { class: "row center" },
        h("button", { class: "round", onclick: () => adjust(-1), "aria-label": "One step fewer" }, "−"),
        h("button", { class: "round", onclick: () => adjust(1), "aria-label": "One step more" }, "+")),
      withLine,
      bonusLines(out),
      unlocked && h("p", { class: "unlock" }, `New move unlocked: ${unlocked[1].name}`)),
    h("section", { class: "card" },
      h("strong", {}, "Leave your friend a note"),
      h("p", { class: "muted small" }, "They will see it at the part you found hardest."),
      h("div", { class: "chips" }, picks), note, name),
    h("button", { class: "btn-main", onclick: send }, "Send to a friend"),
    h("button", { class: "btn-second", onclick: () => shareStory(`+${steps}`, friend ? `Moved with ${friend}` : "I showed up", `${state.days} days showed up · ${state.steps} steps`) }, "Share to your story"),
    h("button", { class: "btn-second", onclick: () => { linked = null; show("today"); } }, "Done"));
}

/* ---------- Send ---------- */
const sendSet = (set, message) => openSend(setLink(set), message, () => show(showPreview, set));
function openSend(url, message, preview) {
  const text = `${message} ${url}`;
  openSheet(
    h("h2", {}, "Send it to a friend"),
    h("a", { class: "btn-main", target: "_blank", rel: "noopener", href: `https://wa.me/?text=${encodeURIComponent(text)}` }, "Send on WhatsApp"),
    navigator.share && h("button", { class: "btn-second", onclick: () => navigator.share({ text: message, url }).catch(() => {}) }, "Share another way"),
    h("button", { class: "btn-second", onclick: () => copy(url) }, "Copy link"),
    preview && h("button", { class: "text-btn", onclick: preview }, "See what your friend sees"));
}
function copy(text) {
  navigator.clipboard?.writeText(text).then(() => toast("Link copied"), () => prompt("Copy this link", text))
    ?? prompt("Copy this link", text);
}

function showPreview(set) {
  fill(screen, 
    h("p", { class: "banner" }, "Preview: this is what your friend opens"),
    h("h1", {}, `${set.from} saved you a spot.`),
    h("p", { class: "muted" }, "No signup. About a minute."),
    h("section", { class: "card hero" }, chips(set.moves),
      set.hard?.[1] && h("p", { class: "small lime" }, "⚑ A note is waiting at the hard part")),
    h("button", { class: "btn-main", onclick: () => start({ ...set, self: true }) }, "Race this ghost"),
    h("button", { class: "btn-second", onclick: () => show("today") }, "Back to my app"));
}

/* ---------- Trail ---------- */
function weekLine() {
  const sum = (from, to) => state.sessions.filter((s) => {
    const age = daysBetween(s.d, today());
    return age >= from && age < to;
  }).reduce((n, s) => n + s.steps, 0);
  const now = sum(0, 7), before = sum(7, 14);
  if (!now) return null;
  const gain = before && now > before ? ` ${Math.round((100 * (now - before)) / before)}% more than the week before.` : "";
  return h("p", { class: "lime small" }, `${now} steps in the last 7 days.${gain}`);
}

function showTrail() {
  const marks = [
    { at: 0, label: "Start" },
    ...UNLOCKS.map(([, m]) => ({ at: m.unlock, label: `${m.name} unlocks` })),
    ...state.flags.map((f) => ({ at: f.at, label: `⚑ ${f.from}: “${f.note}”`, flag: true })),
  ].sort((a, b) => b.at - a.at);
  const hereIndex = marks.findIndex((m) => m.at <= state.steps);
  const friends = Object.entries(state.shared).filter(([, n]) => n > 0);
  fill(screen, 
    h("header", { class: "top" }, h("span", { class: "brand" }, "Your trail")),
    h("div", {}, h("strong", { class: "big" }, state.steps), h("p", { class: "muted" }, "steps. None of them ever go backwards."), weekLine()),
    h("section", { class: "card" },
      h("strong", {}, `🔥 ${flameShown()} day flame`),
      h("p", { class: "muted small" }, `Best ${state.bestFlame} · ${passesLeft()} of ${PASSES} rest passes left this month. A missed day uses a pass by itself.`)),
    weekChart(),
    friendsBoard(),
    badgeShelf(),
    h("ol", { class: "path" }, marks.map(({ at, label, flag }, i) =>
      h("li", { class: (state.steps >= at ? "reached" : "") + (flag ? " note" : "") },
        h("strong", {}, label), h("span", { class: "muted small" }, `${at} steps`),
        i === hereIndex && h("span", { class: "pill static" }, "You are here")))),
    h("section", { class: "card" }, h("strong", {}, "With friends"),
      friends.length
        ? friends.map(([n, s]) => h("div", { class: "row between" }, h("span", {}, n), h("span", { class: "lime" }, `${s} steps`)))
        : h("p", { class: "muted small" }, "Do a set beside a friend and your shared steps show here.")),
    state.sessions.length > 0 && h("section", { class: "card" }, h("strong", {}, "Days you showed up"),
      state.sessions.slice(-5).reverse().map((s) => h("div", { class: "row between" },
        h("span", { class: "muted" }, s.d === today() ? "Today" : s.d), h("span", {}, `+${s.steps}`)))),
    state.steps > 0 && h("button", { class: "btn-second", onclick: () => shareStory(String(state.steps), "steps and counting", `${state.days} days showed up`) }, "Share to your story"),
    state.steps > 0 && h("button", { class: "text-btn", onclick: () => copy(restoreLink()) }, "Using another browser? Copy your restore link"));
}

/* ---------- Coach ---------- */
// Used only if the server cannot be reached. The same words stop the server coach.
const RISK = /pain|hurt|dizz|faint|chest|breathless|short of breath|can'?t breathe|injur|surgery|pregnan|starv|purg|not eating|suicid|self.?harm|want to die/i;

async function askCoach(text) {
  if (state.profile?.knees && !/knee/i.test(text)) text = `${text}, go easy on my knees`;
  const last = lastSession();
  const body = { text, history: {
    steps: state.steps, sessions: state.sessions.length, days_away: daysAway(),
    last_seconds: last?.secs || 0,
  } };
  try {
    const res = await fetch("api/coach", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body), signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(res.status);
    return await res.json();
  } catch {
    if (RISK.test(text)) return { stop: true, message: "Please skip exercise for now and check with a doctor or someone you trust. If it feels urgent, call 112." };
    return { source: "offline", why: "The coach is offline, so here is a gentle starter.",
      moves: [{ id: "march", sec: 15 }, { id: "wallpush", sec: 15 }], trace: ["Safety words checked", "Coach unreachable"] };
  }
}

function showCoach() {
  const box = h("textarea", { rows: 3, maxlength: 300, "aria-label": "Tell the coach about today",
    placeholder: "e.g. five minutes, hostel room, never done a push-up" });
  const out = h("div", {});
  const button = h("button", { class: "btn-main" }, "Build my set");
  button.addEventListener("click", async () => {
    if (!box.value.trim()) { box.focus(); return toast("Tell me a little first"); }
    button.disabled = true;
    button.textContent = "Building…";
    coachPlan = await askCoach(box.value.trim());
    button.disabled = false;
    button.textContent = "Build my set";
    renderPlan(out);
    out.scrollIntoView({ behavior: "smooth" });
  });
  fill(screen, 
    h("header", { class: "top" }, h("span", { class: "brand" }, "Coach")),
    h("h1", {}, "Make it fit you."),
    h("p", { class: "muted" }, "Say it in your own words."),
    box,
    h("div", { class: "chips" }, ["Exhausted from exams", "My knees feel stiff", "First time, feeling awkward"]
      .map((t) => h("button", { class: "chip pick", onclick: () => { box.value = t; } }, t))),
    button,
    h("p", { class: "muted small" }, "Don’t type personal details. This is not medical advice."),
    out);
  if (coachPlan) renderPlan(out);
}

function renderPlan(out) {
  const p = coachPlan;
  if (p.stop) return fill(out, h("section", { class: "card warn" }, h("strong", {}, "Let’s pause here"), h("p", {}, p.message)));
  const moves = (p.moves || []).filter((m) => Object.hasOwn(MOVES, m.id)).map((m) => [m.id, num(m.sec, 5, 60)]);
  if (!moves.length) return fill(out, h("p", { class: "muted" }, "Could not build a set. Try again."));
  const label = p.source === "gemini" ? "Built by the AI coach" : "Built by the built-in rules";
  fill(out, h("section", { class: "card hero" },
    h("small", { class: "lime" }, label),
    h("p", {}, p.why || ""),
    chips(moves),
    h("ul", { class: "trace" }, (p.trace || []).map((t) => h("li", {}, String(t)))),
    h("button", { class: "btn-main", onclick: () => start({ from: null, moves, hard: null }) }, "Start this set")));
}

/* ---------- sheet and boot ---------- */
function openSheet(...content) {
  sheet.scrollTop = 0;
  fill(sheet, h("div", { class: "sheet-back", onclick: closeSheet }),
    h("div", { class: "sheet-body", role: "dialog", "aria-modal": "true" }, content,
      h("button", { class: "text-btn", onclick: closeSheet }, "Close")));
  sheet.hidden = false;
}
function closeSheet() { sheet.hidden = true; }

for (const b of nav.children) b.addEventListener("click", () => show(b.dataset.tab));
function boot() { linked = readLink(); show("today"); }
window.addEventListener("hashchange", boot);
boot();
