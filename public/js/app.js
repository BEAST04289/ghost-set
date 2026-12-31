// Screens: Today, Set (player.js), Result and send, Challenge, Trail, Coach.
const screen = document.getElementById("screen");
const nav = document.getElementById("nav");
const sheet = document.getElementById("sheet");
let linked = null;      // friend's set from the link that opened the app
let coachPlan = null;   // last reply from the coach
let current = null;     // the screen being shown
let trailTab = "Path";
let countedSteps = -1;
let coachTab = "Ask the coach";

const UNLOCKS = Object.entries(MOVES).filter(([, m]) => m.unlock).sort((a, b) => a[1].unlock - b[1].unlock);

function toast(text) {
  const el = document.getElementById("toast");
  el.textContent = text;
  el.classList.add("show");
  clearTimeout(toast.t);
  toast.t = setTimeout(() => el.classList.remove("show"), 2600);
}

const TABS = ["today", "trail", "coach"];
function show(view, ...args) {
  closeSheet();
  const views = { today: showToday, trail: showTrail, coach: showCoach };
  const tab = TABS.indexOf(view);
  nav.hidden = tab < 0;
  if (tab >= 0) nav.style.setProperty("--i", tab);
  for (const b of nav.querySelectorAll("button")) b.classList.toggle("on", b.dataset.tab === view);
  const changed = current !== view;
  current = view;
  if (changed) screen.scrollTop = 0;
  (views[view] || view)(...args);
  if (changed) replay(screen, "enter");
}

/* ---------- shared pieces ---------- */
const chips = (moves) => h("div", { class: "chips" },
  moves.map(([id, sec]) => h("span", { class: "chip" }, `${MOVES[id].name}, ${sec}s`)));

function waitingSet() {
  if (linked) return linked;
  const unread = state.inbox.find((s) => !s.done);
  if (unread) return unread;
  const preset = DEMO_SETS[state.sessions.length % DEMO_SETS.length];
  if (state.sample) return preset;
  return { solo: true, moves: preset.moves };
}

// Turn any set into what the player needs: swap knee moves if asked, and apply your
// "too hard / easy" answers. The ghost's steps scale with the time, so the race stays fair.
const EASY_ON_KNEES = { sitstand: "march", wallsit: "wallpush", plank: "wallpush", birddog: "march" };
function fit([id, sec, ghost], adjust) {
  const swap = state.profile?.knees && EASY_ON_KNEES[id];
  const move = swap || id;
  const time = Math.max(10, Math.min(30, sec + adjust));
  const steps = swap || ghost == null ? stepsFor(move, time) : Math.round((ghost * time) / sec);
  return [move, time, steps];
}
const forPlayer = (set) => ({
  moves: set.moves.map((m) => fit(m, set.fixed ? 0 : state.effort)),
  ghost: set.self ? "Past you" : set.paced ? "Pace" : set.from || "Pace",
  friend: set.self ? null : set.from || null,
  demo: !!set.demo,
  hard: set.hard || null,
  outfit: set.outfit || "",
  // What the relay had gathered when it reached you.
  relay: set.invite || set.demo || set.self || !set.from ? null
    : set.relay || { legs: 1, steps: set.moves.reduce((n, m) => n + (m[2] || 0), 0), names: [set.from] },
});
function relayStrip(relay, mine = 0) {
  if (!relay || (!mine && relay.legs < 2)) return null;
  return h("div", { class: "relay" },
    h("div", { class: "relay-names", "aria-hidden": "true" }, relay.names.map((n) => h("i", {}, n.slice(0, 1).toUpperCase())), h("i", { class: "on" }, "You")),
    h("p", { class: "small" }, mine ? `Relay passed on: ${relay.legs + 1} legs, ${relay.steps + mine} steps.`
      : `Relay: ${relay.names.join(", ")}. Leg ${relay.legs + 1} is yours, ${relay.steps} steps so far.`));
}
// A coming-back set is shorter: the first three moves, keeping the friend's note.
const shorter = (set) => ({ ...set, moves: set.moves.slice(0, 3),
  hard: set.hard && set.hard[0] < 3 ? set.hard : set.hard ? [2, set.hard[1]] : null });
const lengthOf = (moves) => {
  const seconds = moves.reduce((n, m) => n + m[1], 0) + REST * (moves.length - 1);
  return seconds <= 80 ? "About a minute" : `About ${Math.round(seconds / 30) / 2} minutes`;
};

function start(set) {
  closeSheet();
  nav.hidden = true;
  current = null;
  const s = forPlayer(set);
  const firstAttempt = !state.sessions.length;
  runSet(screen, s, (result) => {
    if (result.completed && result.steps > 0) usage.mark("finished", ...(firstAttempt ? ["firstFinish"] : []));
    record(s, result);
  }, () => show("today"));
  usage.mark("started");
}

// Split a step total back over the moves, so a friend races what you really did.
function asDone(moves, steps) {
  let left = steps;
  return moves.map((m, i) => {
    const done = i === moves.length - 1 ? left : Math.min(left, stepsFor(m[0], m[1]));
    left -= done;
    return [m[0], m[1], done];
  });
}

// Bank a finished workout: bonuses, week goal and shared trail.
function addSteps(steps, friend, secs, duel = false) {
  const comeback = daysAway() >= 2;
  const bonusDue = comeback && (!state.bonusOn || daysBetween(state.bonusOn, today()) >= 7);
  const bonus = bonusDue ? 10 : 0;
  if (bonusDue) state.bonusOn = today();
  if (comeback) state.comebacks += 1;
  const before = state.steps;
  const daysBefore = weekDays();
  const flameBefore = flame().weeks;
  // Checkpoint: every 5th day you show up. Days in total, not in a row, so it cannot be broken.
  let checkpoint = 0;
  if (lastSession()?.d !== today()) {
    state.days += 1;
    if (state.days % 5 === 0) checkpoint = 10;
  }
  const gained = steps + bonus + checkpoint;
  state.steps += gained;
  if (friend) state.shared[friend] = (state.shared[friend] || 0) + gained;
  state.sessions.push({ d: today(), steps: gained, with: friend || "", secs, g: goal(), ...(duel && { duel: true }) });
  state.sessions = state.sessions.slice(-400);
  state.away = false;
  state.movedOn = null;
  const goalHit = daysBefore < goal() && weekDays() >= goal();
  const revived = duel && flame().weeks > flameBefore + (goalHit ? 1 : 0);
  return { bonus, checkpoint, before, goalHit, revived, look: earnLooks() };
}

function record(set, result, revives = false) {
  if (result.steps === 0) { toast("No steps yet. Come back whenever you like."); return show("today"); }
  const out = addSteps(result.steps, set.friend, result.seconds, revives);
  state.mine = asDone(set.moves, result.steps);
  // Their link is now answered, and their note is pinned to your trail.
  state.inbox.forEach((s) => { if (s.from === set.friend) s.done = true; });
  if (linked?.from === set.friend) linked = null;
  if (set.friend && set.hard?.[1]) {
    state.flags = [...state.flags.filter((f) => f.note !== set.hard[1]), { at: state.steps, from: set.friend, note: set.hard[1] }].slice(-6);
  }
  save();
  show(showResult, set, result, out);
}

const bonusLines = (out) => [
  out.goalHit && h("p", { class: "unlock" }, `Week goal reached. ${weeksText(flame().weeks)}.`),
  out.revived && h("p", { class: "unlock" }, "Your flame is back."),
  out.look && h("button", { class: "unlock look-won", onclick: (e) => {
    state.outfit = out.look;
    save();
    e.currentTarget.disabled = true;
    toast(`${LOOKS[out.look].name} on. Friends will see it.`);
  } }, lookPicture(out.look), h("span", { class: "grow" }, `You earned the ${LOOKS[out.look].name.toLowerCase()}`), "Wear it"),
  out.checkpoint > 0 && h("p", { class: "unlock" }, `${state.days} days you showed up. +${out.checkpoint}`),
  out.bonus > 0 && h("p", { class: "lime" }, `+${out.bonus} for coming back`),
];

/* ---------- Challenge ---------- */
function startDuel(them) {
  closeSheet();
  nav.hidden = true;
  current = null;
  runSet(screen, { duel: true, moves: [[them.move, DUEL_SECONDS, them.count]], ghost: them.from, outfit: them.outfit, hard: null },
    () => show(showCount, them), () => show("today"));
}

function showCount(them) {
  let count = usualOf(them.move) || (them.move === "march" ? 20 : 6);
  const big = h("strong", { class: "huge" }, count);
  const change = (by) => {
    count = Math.max(0, Math.min(200, count + by));
    big.textContent = count;
    replay(big, "pop");
    buzz(8);
  };
  fill(screen,
    h("h1", {}, "How many did you do?"),
    h("p", { class: "muted" }, `${MOVES[them.move].name}, ${DUEL_SECONDS} seconds. Honest counts only.`),
    h("div", { class: "center counter" }, big,
      h("div", { class: "row center" }, [-5, -1, 1, 5].map((by) =>
        h("button", { class: "round", onclick: () => change(by) }, by > 0 ? `+${by}` : by)))),
    h("button", { class: "btn-main", onclick: () => finishDuel(them, count) }, "See who won"),
    h("button", { class: "text-btn", onclick: () => show("today") }, "Cancel"));
}

function finishDuel(them, count) {
  if (!count) { toast("No reps yet. Try again when you like."); return show("today"); }
  const me = { count, usual: usualOf(them.move) };
  const verdict = judge(me, them);
  const prize = { win: 10, tie: 5, loss: 0 }[verdict.result];
  state.reps[them.move] = [...(state.reps[them.move] || []), count].slice(-3);
  if (!them.demo) {
    const [won, lost] = rivalry(them.from);
    state.rivalry[them.from] = [won + (verdict.result === "win"), lost + (verdict.result === "loss")];
  }
  if (verdict.result === "win") state.wins += 1;
  const out = addSteps(count + prize, them.demo ? null : them.from, DUEL_SECONDS, true);
  if (them.key) { state.duelSeen = them.key; state.duel = null; }
  save();
  show(showVerdict, them, me, verdict, prize, out);
}

function showVerdict(them, me, verdict, prize, out) {
  const headline = { win: `You beat ${them.from}!`, loss: `${them.from} takes this one.`, tie: "Dead heat." }[verdict.result];
  const top = Math.max(me.count, them.count, 1);
  const bar = (label, p, mine) => h("div", { class: "versus" + (mine ? " me" : "") },
    h("div", { class: "row between" }, h("strong", {}, label),
      h("span", {}, verdict.fair ? `${p.count} reps, ${Math.round((100 * p.count) / p.usual)}% of usual` : `${p.count} reps`)),
    h("div", { class: "meter" }, h("b", { style: `width:${(100 * p.count) / top}%` })));
  const [won, lost] = rivalry(them.from);
  const name = h("input", { maxlength: 16, placeholder: "Your first name", value: state.name, "aria-label": "Your name" });
  const rematch = () => {
    state.name = name.value.trim();
    save();
    if (!state.name) { name.focus(); return toast("Add a name so your friend knows it’s you"); }
    const url = duelUrl({ from: state.name, move: them.move, count: me.count, usual: me.usual,
      t: them.demo ? me.count : state.shared[them.from], pair: them.demo ? undefined : them.from });
    openSend(url, `I did ${me.count} in ${DUEL_SECONDS}s. Beat that?`);
  };
  fill(screen,
    h("h1", {}, headline),
    h("p", { class: "muted" }, verdict.fair ? "Scored against your own usual, so anyone can win." : "First round: most reps. Next time it is you against your own usual."),
    h("section", { class: "card" }, bar("You", me, true), bar(them.from, them, false),
      !them.demo && h("p", { class: "row between small" }, h("span", { class: "muted" }, "All time"), h("strong", {}, `You ${won}, ${them.from} ${lost}`))),
    prize > 0 && h("p", { class: "lime center" }, `+${prize} bonus steps`),
    bonusLines(out),
    name,
    h("button", { class: "btn-main", onclick: rematch }, "Send a rematch"),
    h("div", { class: "pair" },
      h("button", { class: "btn-second", onclick: () => shareStory(String(me.count), verdict.result === "win" ? `I beat ${them.from}` : `${MOVES[them.move].name} challenge`, `${DUEL_SECONDS} seconds. Your turn?`) }, "Share story"),
      h("button", { class: "btn-second", onclick: () => show("today") }, "Done")));
  if (verdict.result === "win" || out.goalHit) confetti();
}

/* ---------- Today ---------- */
const row = (iconName, title, detail, onclick) => h("button", { class: "item", onclick },
  icon(iconName),
  h("span", { class: "grow" }, h("strong", {}, title), h("span", { class: "muted small" }, detail)),
  icon("go"));

const homeGroup = (id, title, ...items) => h("section", { class: "home-group", "aria-labelledby": id },
  h("h2", { id }, title),
  h("div", { class: "list" }, items));

function showToday() {
  const away = daysAway();
  const first = !state.sessions.length;
  let set = waitingSet();
  const doneToday = (set.solo || set.demo) && lastSession()?.d === today() && !state.away;
  if (away >= 2) set = shorter(set);
  const duel = linked ? null : state.duel;
  const who = duel ? duel.from : set.from;
  const newHere = !!set.solo && first && !duel;
  const nothingYet = first && !state.steps; // no empty counters on anyone's first screen
  const noFriends = !Object.keys(state.board).length;
  // Who a share back would go to: the friend whose challenge or link is on screen.
  const replyTo = duel ? duel.from : !set.solo && !set.demo && !set.reply ? set.from : "";
  const moves = forPlayer(set).moves;

  const head = h("header", { class: "top" },
    h("span", { class: "brand" }, "Ghosted"),
    h("div", { class: "row" },
      !nothingYet && h("button", { class: "tag", onclick: () => show("trail"), "aria-label": weeksText(flame().weeks) }, icon("flame"), flame().weeks),
      !nothingYet && h("button", { class: "pill", onclick: () => show("trail") }, `${state.steps} steps`),
      h("button", { class: "gear", "aria-label": "Settings", onclick: () => show(showSettings) }, icon("tune"))));

  if (state.movedOn === today() && !linked && !duel) {
    return fill(screen, head,
      h("h1", {}, "See you tomorrow."),
      h("p", { class: "muted" }, "Rest is fine. Your trail stays exactly where it is."),
      h("button", { class: "btn-main", onclick: addReminder }, "Add a reminder"),
      h("button", { class: "text-btn", onclick: () => { state.movedOn = null; save(); show("today"); } }, "I changed my mind"));
  }

  const [headline, sub] = duel
    ? [`${who} challenged you.`, `${MOVES[duel.move].name} for ${DUEL_SECONDS} seconds. ${who} did ${duel.count}.`]
    : newHere ? ["Move together, whenever you’re free.", "A one-minute workout you swap with a friend by link. No signup."]
    : set.reply ? [`${who} shared back.`, `${who} is on your Friends board. Their set is waiting.`]
    : set.invite ? [`${who} invited you.`, "One minute of easy moves, at your own pace. No signup."]
    : set.nudge ? [`${who} nudged you.`, `“${set.nudge}”`]
    : away >= 2 ? ["Welcome back.", `You ghosted us, but your ${state.steps} steps stayed. Today is shorter, and coming back adds 10.`]
    : doneToday ? ["You showed up today.", "That is enough. Anything more is a bonus."]
    : set.solo ? ["One small step today.", noFriends ? "Start solo, or bring a friend along." : "A minute now counts for the whole day."]
    : first || !set.demo ? [`${who} saved you a spot.`, first ? "Move beside their ghost. No signup." : "Your turn on the trail."]
    : ["One small step today.", `${who} is waiting on the trail.`];

  // One main button, chosen by what makes sense right now.
  const actions = duel
    ? [h("button", { class: "btn-main", onclick: () => startDuel(duel) }, "Accept challenge"),
       h("button", { class: "text-btn", onclick: () => start(set) }, "Do a set instead")]
    : newHere
    ? [h("button", { class: "btn-main", onclick: () => invite() }, "Add a friend"),
       h("button", { class: "btn-second", onclick: () => start(set) }, "Start solo")]
    : doneToday
    ? [h("button", { class: "btn-main", onclick: () => invite() }, "Share with a friend"),
       h("button", { class: "text-btn", onclick: () => start(set) }, set.solo ? "Go again" : `Go again with ${who}`)]
    : [h("button", { class: "btn-main", onclick: () => start(set) }, set.solo ? "Start solo" : set.invite ? "Start the set" : `Start with ${who}`),
       h("button", { class: "text-btn", onclick: openRescue }, "Not today")];
  if (set.solo && !first && noFriends && !duel && !doneToday) actions.splice(1, 0, h("button", { class: "btn-second", onclick: () => invite() }, "Add a friend"));

  const challenge = todaysChallenge();
  const plan = todaysPlan();

  fill(screen, head,
    state.sample && h("button", { class: "banner", onclick: leaveSample }, "Sample data. Tap to go back to yours"),
    h("div", {}, h("h1", {}, headline), h("p", { class: "muted" }, sub)),
    ghostScene(!duel && set.paced ? "Pace" : who || (newHere ? "Your friend" : "Pace"), duel ? duel.move : "march", duel ? duel.outfit : set.outfit),
    !duel && !doneToday && relayStrip(forPlayer(set).relay),
    actions[0],
    replyTo && h("button", { class: "btn-second", onclick: () => invite(replyTo) }, `Share back with ${replyTo}`),
    replyTo && h("p", { class: "muted small center hint" }, `Sharing back lets ${replyTo} add you to their Friends board.`),
    actions.slice(1),
    newHere && h("ol", { class: "how", "aria-label": "How it works" },
      ["Send your friend a link", "They move and share back", "You’re on each other’s board"].map((t) => h("li", {}, t))),
    usage.card(),
    newHere && h("button", { class: "text-btn", onclick: openRescue }, "Not today"),
    !duel && !doneToday && h("div", { class: "set-line" },
      h("p", {}, `${lengthOf(moves)}: ${moves.map(([id]) => MOVES[id].name.toLowerCase()).join(", ")}.`),
      set.hard?.[1] && h("p", { class: "lime" }, `${who} left a note at the hard part.`),
      who && state.shared[who] > 0 && h("p", { class: "muted" }, `Your trail together: ${state.shared[who]} steps.`),
      state.effort < 0 && h("p", { class: "muted" }, "Shorter today, because you said it was too hard."),
      state.effort > 0 && h("p", { class: "muted" }, "A little longer, because it felt easy.")),
    !nothingYet && weekStrip(),
    homeGroup("today-title", "Today",
      !state.profile && row("tune", "Fit it to you", "Build a custom set in 4 taps", () => openStart()),
      plan && row("check", `Today’s plan: ${plan.name}`, planLine(plan), () => startPlan(plan)),
      sessionsIn(lastWeek()).length > 0 && state.weekSeen !== lastWeek() && row("play", "Your week is ready", "Tap through it, then share it", () => show(showWeek, lastWeek())),
      !duel && row("bolt", `${challenge.title} challenge`, `Beat ${challenge.target} reps in ${DUEL_SECONDS} seconds`, () => startDuel(targetDuel())),
      row("play", "Red light, green light", `A ${GAME_SECONDS}-second movement game`, startGame),
      habitRow()),
    !newHere && homeGroup("friends-title", "With friends",
      !(set.solo && noFriends && !duel) && row("invite", "Add a friend", "Share a link to move together", () => invite()),
      row("send", "Nudge a friend", "Send a message with a matching set", openNudge)),
    !first && !state.sample && !installed() && h("button", { class: "home-install", onclick: addToHome },
      icon("phone"), "Add Ghosted to your home screen", icon("go")));
}

// Your last set as you really did it, or the waiting one if you have not moved yet.
const setToShare = () => state.mine || waitingSet().moves.map(([id, sec]) => [id, sec, stepsFor(id, sec)]);
function invite(to = "") {
  if (state.sample) {
    return openSheet(
      h("h2", {}, "Sample data is on"),
      h("p", { class: "muted" }, "An invitation from here would carry made-up progress. Switch back to yours first."),
      h("button", { class: "btn-main", onclick: () => { leaveSample(); invite(to); } }, "Back to my data"));
  }
  const name = h("input", { id: "invite-name", maxlength: 16, autocomplete: "given-name", enterkeyhint: "send",
    placeholder: "Your first name", value: state.name });
  const message = () => to ? `Hey ${to}, it’s ${state.name}! Open my link to add me back on Ghosted.`
    : `It’s ${state.name}! Join me for a minute on Ghosted. Open my link, then tap Share back.`;
  // The link for the name typed so far, or nothing (with a reminder) if there is no name yet.
  const link = () => {
    const from = str(name.value, 16);
    if (!from) { name.focus(); toast("Enter your name first"); return ""; }
    state.name = from;
    save();
    const mine = state.mine;
    // Without a workout of your own the invitation carries a routine, never a made-up result.
    return setLink({ from, moves: setToShare(), invite: true, paced: !mine, reply: !!to, pair: to || undefined,
      t: 0 });
  };
  const shared = () => usage.mark(to ? "replyAction" : "inviteAction");
  const spare = h("input", { readonly: true, hidden: true, "aria-label": "Your invitation link" });
  const showSpare = (url) => { spare.value = url; spare.hidden = false; spare.select?.(); toast("Press and hold the link to copy it"); };
  let busy = false;
  const share = async () => {
    const url = busy ? "" : link();
    if (!url) return;
    busy = true;
    try {
      await navigator.share({ text: message(), url });
      shared();
      closeSheet();
      toast(to ? `When ${to} opens your link, you’ll appear in Friends.` : "When they share back, open their link");
    } catch (err) {
      if (err.name !== "AbortError") toast("Sharing didn’t open. Use WhatsApp or Copy link.");
    }
    busy = false;
  };
  const native = !!navigator.share;
  const whatsapp = h("a", { class: native ? "btn-second" : "btn-main", target: "_blank", rel: "noopener", href: "https://wa.me/",
    onclick: (e) => {
      const url = link();
      if (!url) return e.preventDefault();
      shared();
      e.currentTarget.href = `https://wa.me/?text=${encodeURIComponent(`${message()} ${url}`)}`;
    } }, native ? "WhatsApp" : "Send on WhatsApp");
  const copyLink = h("button", { class: "btn-second", onclick: () => {
    const url = link();
    if (!url) return;
    navigator.clipboard?.writeText(url).then(() => { shared(); toast("Link copied"); }, () => showSpare(url)) ?? showSpare(url);
  } }, "Copy link");
  name.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.isComposing) return;
    e.preventDefault();
    (native ? share : () => whatsapp.click())();
  });
  openSheet(
    h("h2", {}, to ? `Add ${to} back` : "Add a friend"),
    h("p", { class: "muted" }, to
      ? `Send your link to ${to}. When they open it, you’re on their Friends board.`
      : "Send your link to a friend. When they share back, open their link and you’re on each other’s Friends board."),
    h("label", { class: "field", for: "invite-name" }, "Name your friend will see"), name,
    native && h("button", { class: "btn-main", onclick: share }, "Share"),
    native ? h("div", { class: "pair" }, whatsapp, copyLink) : [whatsapp, copyLink],
    spare);
}

/* ---------- Not today ---------- */
function openRescue() {
  const option = (title, text, action) =>
    h("button", { class: "option", onclick: action }, h("strong", {}, title), h("span", { class: "muted small" }, text));
  const set = state.inbox[0] || waitingSet();
  openSheet(
    h("h2", {}, "That’s fine. Pick what fits."),
    option("Easier version", "30 seconds, two gentle moves. Counts in full.",
      () => start({ from: null, moves: EASY_SET, hard: null, fixed: true })),
    option(set.solo ? "Today’s set" : set.paced ? `${set.from}’s invitation` : `${set.from}’s saved set`, "Do it at your own pace. Counts in full.", () => start(set)),
    option("Move to tomorrow", "Once. After that it counts as missed.", () => {
      const already = state.movedOn && daysBetween(state.movedOn, today()) <= 1;
      if (already) return toast("Already moved once. Try the easier one?");
      state.movedOn = today(); save(); current = null; show("today");
    }),
    h("a", { class: "text-btn", target: "_blank", rel: "noopener",
      href: `https://wa.me/?text=${encodeURIComponent("I nearly skipped today. Send me a set or a push? " + baseUrl())}` },
      "Ask a friend for a boost"));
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

  const count = h("strong", { class: "huge" });
  const withLine = h("p", { class: "muted" });
  const paintLine = () => { withLine.textContent = friend ? `Your trail with ${friend}: ${state.shared[friend]} steps` : `Your trail: ${state.steps} steps`; };
  const adjust = (by) => {
    const next = Math.max(0, Math.min(150, steps + by)), diff = next - steps;
    steps = next;
    state.steps += diff;
    if (friend) state.shared[friend] += diff;
    lastSession().steps += diff;
    state.mine = asDone(set.moves, steps);
    save();
    count.dataset.fixed = "1";
    count.textContent = `+${steps}`;
    paintLine();
  };
  paintLine();

  const unlocked = UNLOCKS.find(([, m]) => m.unlock > before && m.unlock <= state.steps);

  // "How was that?" changes the length of your next set, up or down.
  const base = state.effort;
  const answer = (button, word, change) => {
    state.lastEffort = word;
    state.effort = Math.max(-5, Math.min(10, base + change));
    save();
    for (const b of button.parentNode.children) b.classList.toggle("on", b === button);
    toast(change < 0 ? "Next one will be shorter" : change > 0 ? "Next one will be a bit longer" : "Keeping it the same");
  };
  const effort = [["Easy", "easy", 5], ["Just right", "ok", 0], ["Too hard", "hard", -5]].map(([label, word, change]) =>
    h("button", { class: "chip pick", onclick: (e) => answer(e.currentTarget, word, change) }, label));

  let hardest = set.moves.length - 1;
  const picks = set.moves.map((m, i) => h("button", { class: "chip pick" + (i === hardest ? " on" : ""), onclick: () => {
    hardest = i;
    picks.forEach((p, j) => p.classList.toggle("on", j === i));
  } }, MOVES[m[0]].name));
  const note = h("input", { maxlength: 80, placeholder: "Legs burned. Breathe out and stay.", "aria-label": "Your note" });
  const name = h("input", { maxlength: 16, placeholder: "Your first name", value: state.name, "aria-label": "Your name", autocomplete: "given-name" });

  const send = () => {
    state.name = str(name.value, 16);
    save();
    if (!state.name) { name.focus(); return toast("Add a name so your friend knows it’s you"); }
    sendSet({ from: state.name, reply: !!(friend && !set.demo), moves: asDone(set.moves, steps), hard: [hardest, note.value.trim() || "This part got me. Stay with it."],
      relay: set.relay
        ? { legs: set.relay.legs + 1, steps: set.relay.steps + steps, names: [...set.relay.names, state.name].slice(-4) }
        : { legs: 1, steps, names: [state.name] },
      t: friend && !set.demo ? state.shared[friend] : steps, pair: friend && !set.demo ? friend : undefined }, "You’ve been ghosted. I did my minute, now move beside my ghost. No signup.");
  };

  fill(screen,
    h("h1", {}, headline),
    h("div", { class: "center counter" }, count,
      h("div", { class: "row center" },
        h("button", { class: "round small-round", onclick: () => adjust(-1), "aria-label": "One step fewer" }, "−"),
        h("span", { class: "muted small" }, "steps. Fix the count if it’s off."),
        h("button", { class: "round small-round", onclick: () => adjust(1), "aria-label": "One step more" }, "+")),
      withLine),
    bonusLines(out),
    unlocked && h("p", { class: "unlock" }, `New move unlocked: ${unlocked[1].name}`),
    relayStrip(set.relay, steps),
    weekStrip(),
    h("div", { class: "effort" }, h("strong", {}, "How was that?"), h("div", { class: "chips" }, effort)),
    h("section", { class: "card" },
      h("h2", {}, "Leave your friend a note"),
      h("p", { class: "muted small" }, "They see it at the part you found hardest."),
      h("div", { class: "chips" }, picks), note, name),
    h("button", { class: "btn-main", onclick: send }, friend && !set.demo ? `Share back with ${friend}` : "Share with a friend"),
    h("div", { class: "pair" },
      h("button", { class: "btn-second", onclick: () => shareStory(`+${steps}`, friend ? `Moved with ${friend}` : "I showed up", `${state.days} days showed up, ${state.steps} steps`) }, "Share story"),
      h("button", { class: "btn-second", onclick: () => { linked = null; show("today"); } }, "Done")));
  countUp(count, steps, "+");
  screen.querySelector(".pips .now")?.classList.add("pop");
  if (out.goalHit || out.checkpoint || out.look || out.revived || unlocked) confetti();
}

/* ---------- Send ---------- */
const sendSet = (set, message) => openSend(setLink(set), message, () => show(showPreview, set), "", !!set.reply);
function openSend(url, message, preview, to = "", reply = false) {
  const shared = () => usage.mark(reply ? "replyAction" : "setAction");
  const text = `${message} ${url}`;
  openSheet(
    h("h2", {}, to ? `Send your link to ${to}` : "Send it to a friend"),
    h("a", { class: "btn-main", target: "_blank", rel: "noopener", onclick: shared, href: `https://wa.me/?text=${encodeURIComponent(text)}` }, "Send on WhatsApp"),
    navigator.share && h("button", { class: "btn-second", onclick: async () => {
      try { await navigator.share({ text: message, url }); shared(); }
      catch (err) { if (err.name !== "AbortError") toast("Try Copy link instead"); }
    } }, "Share another way"),
    h("button", { class: "btn-second", onclick: () => copy(url, shared) }, "Copy link"),
    preview && h("button", { class: "text-btn", onclick: preview }, "See what your friend sees"));
}
function copy(text, onCopied) {
  navigator.clipboard?.writeText(text).then(() => { onCopied?.(); toast("Link copied"); }, () => prompt("Copy this link", text))
    ?? prompt("Copy this link", text);
}

function showPreview(set) {
  fill(screen,
    h("p", { class: "banner" }, "Preview: this is what your friend opens"),
    h("div", {}, h("h1", {}, `${set.from} saved you a spot.`), h("p", { class: "muted" }, "Move beside their ghost. No signup.")),
    ghostScene(set.from, "march", state.outfit),
    chips(set.moves),
    set.hard?.[1] && h("p", { class: "small lime" }, `${set.from} left a note at the hard part.`),
    h("button", { class: "btn-main", onclick: () => start({ ...set, self: true }) }, "Race this ghost"),
    h("button", { class: "text-btn", onclick: () => show("today") }, "Back to my app"));
}

/* ---------- Trail ---------- */
function showTrail() {
  const marks = [
    { at: 0, label: "Start" },
    ...UNLOCKS.map(([, m]) => ({ at: m.unlock, label: `${m.name} unlocks` })),
    ...state.flags.map((f) => ({ at: f.at, label: `${f.from}: “${f.note}”`, flag: true })),
  ].sort((a, b) => b.at - a.at);
  const hereIndex = marks.findIndex((m) => m.at <= state.steps);
  const friends = Object.entries(state.shared).filter(([, n]) => n > 0);
  const f = flame();
  const habitDay = state.sessions.length ? daysBetween(state.sessions[0].d, today()) + 1 : 0;
  const total = h("strong", { class: "huge" });

  const tabs = h("div", { class: "tabs", role: "tablist" }, ["Path", "Friends", "Rewards"].map((name) =>
    h("button", { role: "tab", "aria-selected": String(name === trailTab), class: name === trailTab ? "on" : "",
      onclick: () => { trailTab = name; show("trail"); } }, name)));

  const panes = {
    Path: () => [
      weekStrip(),
      state.sessions.length > 0 && h("button", { class: "btn-second", onclick: () => show(showWeek, weekStart(today())) }, "Play my week so far"),
      h("ol", { class: "path" }, marks.map(({ at, label, flag }, i) =>
        h("li", { class: [state.steps >= at && "reached", flag && "note", i === hereIndex && "here"].filter(Boolean).join(" ") },
          h("strong", {}, label), h("span", { class: "muted small" }, i === hereIndex ? `${at} steps. You are here.` : `${at} steps`)))),
      h("section", { class: "card" },
        h("h2", {}, weeksText(f.weeks)),
        h("p", { class: "muted small" }, `Weeks in a row you reached your own goal. Best: ${f.best}.`),
        h("p", { class: "muted small" }, f.passUsed ? "This month’s rest week is used." : "One rest week a month covers itself, for exams or a cold."),
        habitDay > 0 && h("div", { class: "habit" },
          h("p", { class: "small" }, habitDay <= 66 ? `Day ${habitDay} of about 66, roughly what a new habit takes.` : `Day ${habitDay}. This is a habit now.`),
          h("div", { class: "meter" }, h("b", { style: `width:${Math.min(100, (100 * habitDay) / 66)}%` })))),
      weekChart(),
      h("button", { class: "btn-second", onclick: addReminder }, "Add reminders to my calendar"),
      state.steps > 0 && h("button", { class: "text-btn", onclick: () => copy(restoreLink()) }, "Using another browser? Copy your restore link"),
    ],
    Friends: () => [
      friendsBoard(),
      friends.length > 0 && h("section", { class: "card" }, h("h2", {}, "Steps together"),
        friends.map(([n, s]) => h("div", { class: "row between" }, h("span", {}, n), h("strong", { class: "lime" }, s)))),
      h("button", { class: "btn-main", onclick: openNudge }, "Nudge a friend"),
      h("button", { class: "btn-second", onclick: () => invite() }, "Add a friend"),
    ],
    Rewards: () => [
      wardrobe(),
      badgeShelf(),
      state.steps > 0 && h("button", { class: "btn-second", onclick: () => shareStory(String(state.steps), "steps and counting", `${state.days} days showed up`) }, "Share to your story"),
    ],
  };
  fill(screen,
    h("header", { class: "top" }, h("span", { class: "brand" }, "Your trail")),
    h("div", {}, total, h("p", { class: "muted" }, "steps. None of them ever go backwards.")),
    tabs, panes[trailTab]());
  // Count up only on arrival, not on every tab tap.
  if (countedSteps === state.steps) total.textContent = state.steps;
  else countUp(total, state.steps);
  countedSteps = state.steps;
}

/* ---------- Coach ---------- */
// Used only if the server cannot be reached. The same words stop the server coach.
const RISK = /pain|hurt|dizz|faint|chest|breathless|short of breath|can'?t breathe|injur|surgery|pregnan|starv|purg|not eating|suicid|self.?harm|want to die/i;

async function askCoach(text) {
  usage.mark("coach");
  if (state.profile?.knees && !/knee/i.test(text)) text = `${text}, go easy on my knees`;
  const last = lastSession();
  const body = { text, history: {
    steps: state.steps, sessions: state.sessions.length, days_away: daysAway(),
    last_seconds: last?.secs || 0, last_effort: state.lastEffort,
  } };
  try {
    const res = await fetch("api/coach", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body), signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(res.status);
    return await res.json();
  } catch {
    usage.mark("error");
    if (RISK.test(text)) return { stop: true, message: "Please skip exercise for now and check with a doctor or someone you trust. If it feels urgent, call 112." };
    return { source: "offline", why: "The coach is offline, so here is a gentle starter.",
      moves: [{ id: "march", sec: 15 }, { id: "wallpush", sec: 15 }], trace: ["Safety words checked", "Coach unreachable"] };
  }
}

function showCoach() {
  const top = [h("header", { class: "top" }, h("span", { class: "brand" }, "Coach")),
    h("div", { class: "tabs", role: "tablist" }, ["Ask the coach", "My plans"].map((name) =>
      h("button", { role: "tab", "aria-selected": String(name === coachTab), class: name === coachTab ? "on" : "",
        onclick: () => { coachTab = name; show("coach"); } }, name)))];
  if (coachTab === "My plans") return fill(screen, top, myPlans());

  const box = h("textarea", { rows: 3, maxlength: 300, "aria-label": "Tell the coach about today",
    placeholder: "e.g. five minutes, hostel room, never done a push-up" });
  const out = h("div", {});
  const button = h("button", { class: "btn-main", id: "build" }, "Build my set");
  button.addEventListener("click", async () => {
    if (!box.value.trim()) { box.focus(); return toast("Tell me a little first"); }
    button.disabled = true;
    button.textContent = "Building…";
    fill(out, h("div", { class: "card thinking", role: "status" }, h("i"), h("i"), h("i"), "Coach is working"));
    coachPlan = await askCoach(box.value.trim());
    button.disabled = false;
    button.textContent = "Build my set";
    renderPlan(out);
    out.scrollIntoView({ behavior: "smooth" });
  });
  fill(screen,
    top,
    h("div", {}, h("h1", {}, "Make it fit you."), h("p", { class: "muted" }, "Say it in your own words.")),
    box,
    h("div", { class: "chips" }, ["Exhausted from exams", "My knees feel stiff", "First time, feeling awkward"]
      .map((t) => h("button", { class: "chip pick", onclick: () => { box.value = t; } }, t))),
    button,
    h("p", { class: "muted small" }, "Your words go to Google’s Gemini, so don’t type personal details. This is not medical advice."),
    out);
  if (coachPlan) renderPlan(out);
}

function renderPlan(out) {
  const p = coachPlan;
  // One lime button per screen: once there is a set, starting it is the main action.
  const build = screen.querySelector("#build");
  if (build) build.className = p.stop ? "btn-main" : "btn-second";
  if (p.stop) return fill(out, h("section", { class: "card warn plan" }, h("h2", {}, "Let’s pause here"), h("p", {}, p.message)));
  const moves = (p.moves || []).filter((m) => Object.hasOwn(MOVES, m.id)).map((m) => [m.id, num(m.sec, 5, 60)]);
  if (!moves.length) return fill(out, h("p", { class: "muted" }, "Could not build a set. Try again."));
  const label = p.source === "gemini" ? "Built by the AI coach" : "Built by the built-in rules";
  fill(out, h("section", { class: "card plan" },
    h("small", { class: "lime" }, label),
    h("h2", {}, p.why || ""),
    chips(moves),
    h("ul", { class: "trace" }, (p.trace || []).map((t, i) => h("li", { style: `--n:${i}` }, String(t)))),
    h("button", { class: "btn-main", onclick: () => start({ from: null, moves, hard: null, fixed: true }) }, "Start this set"),
    state.plans.length < MAX_PLANS && h("button", { class: "btn-second", onclick: () => show(showBuilder, undefined, moves.map((m) => [m[0], Math.max(10, Math.min(30, m[1]))])) }, "Save as my plan"),
    state.profile && h("button", { class: "btn-second", onclick: addReminder }, `Remind me ${goal()} days a week at ${state.profile.when}`)));
}

/* ---------- sheet and boot ---------- */
let opener = null; // where focus goes back to when the sheet closes
const behind = (on) => { screen.inert = on; nav.inert = on; };
function openSheet(...content) {
  if (sheet.hidden) opener = document.activeElement;
  fill(sheet, h("div", { class: "sheet-back", onclick: closeSheet }),
    h("div", { class: "sheet-body", role: "dialog", "aria-modal": "true", tabindex: "-1" }, content,
      h("button", { class: "text-btn", onclick: closeSheet }, "Close")));
  sheet.hidden = false;
  document.getElementById("toast").classList.remove("show");
  const body = sheet.querySelector(".sheet-body");
  const title = sheet.querySelector("h2");
  if (title) body.setAttribute("aria-label", title.textContent);
  behind(true);
  body.focus();
}
function closeSheet() {
  if (sheet.hidden) return;
  sheet.hidden = true;
  sheet.style.bottom = "";
  behind(false);
  if (opener?.isConnected) opener.focus({ preventScroll: true });
}
// Phone keyboards cover the bottom of the page, so lift the sheet above them.
window.visualViewport?.addEventListener("resize", () => {
  const view = window.visualViewport;
  const covered = view.scale > 1.01 ? 0 : Math.max(0, window.innerHeight - view.height - view.offsetTop);
  sheet.style.bottom = covered > 80 ? `${covered}px` : "";
});

for (const b of nav.querySelectorAll("button")) {
  b.prepend(icon(b.dataset.tab));
  b.addEventListener("click", () => show(b.dataset.tab));
}
function boot() {
  if (state.sample && location.hash) restoreMine(); // a friend's link belongs in your real progress
  linked = readLink(); current = null;
  usage.visit(linked);
  show("today");
  if (linkNote) toast(linkNote);
}
window.addEventListener("hashchange", boot);
window.addEventListener("keydown", (e) => { if (e.key === "Escape") closeSheet(); });
boot();
