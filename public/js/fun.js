// The fun layer: daily challenge, flame (a streak that forgives), story cards,
// friends board, badges, a 3-tap start and one small habit a day.

/* ---------- daily challenge ---------- */
const DUEL_SECONDS = 30;
const CHALLENGES = [
  { move: "sitstand", title: "Sit-to-stand sprint", riya: 9 },
  { move: "wallpush", title: "Wall push-up rush", riya: 8 },
  { move: "march", title: "March attack", riya: 30 },
];
const dayNumber = () => Math.floor(Date.parse(today()) / 86400000);

function todaysChallenge() {
  const pool = state.profile?.knees ? CHALLENGES.filter((c) => !MOVES[c.move].knee) : CHALLENGES;
  return pool[dayNumber() % pool.length];
}
const riyaDuel = () => {
  const c = todaysChallenge();
  return { from: "Riya", demo: true, move: c.move, count: c.riya, usual: 0 };
};
// Your "usual" is the average of your last three tries.
const usualOf = (move) => {
  const tries = state.reps[move] || [];
  return tries.length ? Math.round(tries.reduce((a, b) => a + b, 0) / tries.length) : 0;
};
// First time: most reps wins. After that: whoever beats their own usual by more.
// This lets a beginner beat a much fitter friend.
function judge(me, them) {
  const fair = me.usual > 0 && them.usual > 0;
  const a = fair ? me.count / me.usual : me.count;
  const b = fair ? them.count / them.usual : them.count;
  return { fair, result: Math.abs(a - b) < 1e-9 ? "tie" : a > b ? "win" : "loss" };
}

/* ---------- flame: a streak that forgives ---------- */
const PASSES = 3; // free rest days a month
const month = () => today().slice(0, 7);
const passesUsed = () => (state.passMonth === month() ? state.passUsed : 0);
const passesLeft = () => PASSES - passesUsed();
const missedSince = (day) => Math.max(0, daysBetween(day, today()) - 1);

function flameShown() {
  return state.flameDay && missedSince(state.flameDay) <= passesLeft() ? state.flame : 0;
}

// Call after any finished workout. Returns true if a sleeping flame was relit.
function lightFlame(withFriend) {
  if (state.flameDay !== today()) {
    const missed = state.flameDay ? missedSince(state.flameDay) : 0;
    if (!state.flameDay) state.flame = 1;
    else if (missed <= passesLeft()) {
      if (missed) { state.passUsed = passesUsed() + missed; state.passMonth = month(); }
      state.flame += 1;
    } else {
      state.asleep = { was: state.flame, on: today() };
      state.flame = 1;
    }
    state.flameDay = today();
  }
  let relit = false;
  // A friend challenge within two days brings a sleeping flame back. Never for money.
  if (withFriend && state.asleep && daysBetween(state.asleep.on, today()) <= 2) {
    state.flame += state.asleep.was;
    state.asleep = null;
    relit = true;
  }
  state.bestFlame = Math.max(state.bestFlame, state.flame);
  return relit;
}

/* ---------- progress, friends and badges ---------- */
const stepsIn = (prefix) => state.sessions.filter((s) => s.d.startsWith(prefix)).reduce((n, s) => n + s.steps, 0);
const weekDays = () => new Set(state.sessions.filter((s) => daysBetween(s.d, today()) < 7).map((s) => s.d)).size;

function weekChart() {
  const days = [...Array(7)].map((_, i) => dayString(new Date(Date.now() - (6 - i) * 86400000)));
  const totals = days.map((d) => stepsIn(d));
  const top = Math.max(...totals, 1);
  return h("section", { class: "card" },
    h("strong", {}, "Last 7 days"),
    h("div", { class: "chart" }, days.map((d, i) =>
      h("div", {}, h("span", { class: "small" }, totals[i] || ""),
        h("b", { style: `height:${Math.max(4, (70 * totals[i]) / top)}px`, class: totals[i] ? "on" : "" }),
        h("span", { class: "muted small" }, "SMTWTFS"[new Date(`${d}T12:00`).getDay()])))),
    h("p", { class: "muted small" }, `This month ${stepsIn(month())} steps · This year ${stepsIn(today().slice(0, 4))}`));
}

function friendsBoard() {
  const rows = Object.entries(state.board).map(([name, f]) => ({ name, days: f.k }));
  if (!rows.length) rows.push({ name: "Riya (demo)", days: 3 });
  rows.push({ name: "You", days: weekDays(), me: true });
  rows.sort((a, b) => b.days - a.days);
  return h("section", { class: "card" },
    h("strong", {}, "Who showed up this week"),
    rows.slice(0, 6).map((r, i) => h("div", { class: "row between" + (r.me ? " lime" : "") },
      h("span", {}, `${i + 1}. ${r.name}`), h("span", {}, `${r.days} of 7 days`))),
    h("p", { class: "muted small" }, "Ranked by days, not strength. Friends’ numbers come from their last link."));
}

const BADGES = [
  ["First step", () => state.sessions.length > 0],
  ["Better together", () => Object.keys(state.shared).length > 0],
  ["Challenge winner", () => state.wins > 0],
  ["Came back", () => state.comebacks > 0],
  ["5 days", () => state.days >= 5],
  ["100 steps", () => state.steps >= 100],
];
const badgeShelf = () => h("section", { class: "card" }, h("strong", {}, "Badges"),
  h("div", { class: "chips" }, BADGES.map(([name, won]) =>
    h("span", { class: "chip" + (won() ? " on" : " locked") }, won() ? `★ ${name}` : name))));

/* ---------- story card ---------- */
function storyCard(big, title, sub) {
  const c = document.createElement("canvas");
  c.width = 1080;
  c.height = 1920;
  const g = c.getContext("2d");
  g.fillStyle = "#050706";
  g.fillRect(0, 0, 1080, 1920);
  const glow = g.createRadialGradient(540, 0, 0, 540, 0, 1200);
  glow.addColorStop(0, "#1b2e17");
  glow.addColorStop(1, "rgba(5,7,6,0)");
  g.fillStyle = glow;
  g.fillRect(0, 0, 1080, 1920);

  const p = POSES.march[0].map(([x, y]) => [255 + x * 5.7, 200 + y * 5.7]);
  g.strokeStyle = "#B7FF00";
  g.lineWidth = 34;
  g.lineCap = g.lineJoin = "round";
  for (const line of [[1, 2], [2, 3, 4], [2, 5, 6], [1, 7, 8], [1, 9, 10]]) {
    g.beginPath();
    line.forEach((i, n) => (n ? g.lineTo(...p[i]) : g.moveTo(...p[i])));
    g.stroke();
  }
  g.beginPath();
  g.arc(p[0][0], p[0][1], 50, 0, Math.PI * 2);
  g.stroke();

  g.textAlign = "center";
  const text = (value, y, size, color, weight = 800) => {
    g.fillStyle = color;
    g.font = `${weight} ${size}px Manrope, sans-serif`;
    g.fillText(value, 540, y, 960);
  };
  text(big, 1250, 280, "#B7FF00");
  text(title, 1390, 70, "#F4F7F2");
  text(sub, 1480, 46, "#A4AEA5", 500);
  text("Ghost Set", 1740, 54, "#F4F7F2");
  text("Every rep moves you forward", 1815, 40, "#B7FF00", 500);
  return c;
}

function shareStory(big, title, sub) {
  storyCard(big, title, sub).toBlob(async (blob) => {
    const file = new File([blob], "ghost-set.png", { type: "image/png" });
    if (navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file] }).catch(() => {});
    h("a", { href: URL.createObjectURL(blob), download: "ghost-set.png" }).click();
    toast("Story image saved");
  });
}

/* ---------- small habit, funny nudges ---------- */
const HABITS = [
  "Drink a glass of water before your set",
  "Add one fruit today",
  "Have dal, curd, eggs or paneer with a meal",
  "Sleep 30 minutes earlier tonight",
  "Eat one meal without your phone",
];
const NUDGES = [
  "Your chair misses you. Sit, stand, repeat.",
  "One minute. Shorter than an ad break.",
  "The wall says it has been lonely.",
  "Even your phone wants you to stand up.",
];
const nudge = () => NUDGES[Math.floor(Math.random() * NUDGES.length)];

function habitCard() {
  const done = state.habitDay === today();
  return h("section", { class: "card row between" },
    h("div", { class: "grow" }, h("p", { class: "muted small" }, "One small habit"),
      h("strong", {}, HABITS[dayNumber() % HABITS.length])),
    h("button", { class: "pill", disabled: done, onclick: () => {
      state.habitDay = today();
      state.steps += 2;
      save();
      show("today");
      toast("+2 steps");
    } }, done ? "Done" : "Done +2"));
}

/* ---------- 3-tap start ---------- */
const QUESTIONS = [
  ["level", "How often do you exercise?", [["Never", 0], ["Sometimes", 1], ["Often", 2]]],
  ["knees", "How are your knees?", [["Fine", false], ["Go easy on them", true]]],
  ["place", "Where will you move?", [["Hostel room", "hostel room"], ["Home", "home"], ["Gym", "gym"]]],
];
function profileText() {
  const p = state.profile;
  if (!p) return "";
  return [["first time, never exercised", "I exercise sometimes", "push me a bit harder"][p.level],
    p.knees ? "go easy on my knees" : "", `in my ${p.place}`].filter(Boolean).join(", ");
}
function openStart(step = 0, answers = {}) {
  const [key, question, options] = QUESTIONS[step];
  openSheet(
    h("p", { class: "muted small" }, `${step + 1} of ${QUESTIONS.length}`),
    h("h2", {}, question),
    options.map(([label, value]) => h("button", { class: "btn-second", onclick: async () => {
      answers[key] = value;
      if (step + 1 < QUESTIONS.length) return openStart(step + 1, answers);
      state.profile = answers;
      save();
      closeSheet();
      toast("Building your first set…");
      coachPlan = await askCoach(profileText());
      show("coach");
      screen.querySelector(".hero")?.scrollIntoView();
    } }, label)));
}
