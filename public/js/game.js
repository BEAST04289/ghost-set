// What brings people back: a weekly flame, a daily challenge with a head-to-head record,
// a friends board, badges, story cards, a 4-tap start, one small habit and reminders.

/* ---------- days and weeks (a week starts on Monday) ---------- */
const addDays = (day, n) => {
  const d = new Date(`${day}T12:00`);
  d.setDate(d.getDate() + n);
  return dayString(d);
};
const weekStart = (day) => addDays(day, -((new Date(`${day}T12:00`).getDay() + 6) % 7));
const sessionsIn = (week) => state.sessions.filter((s) => weekStart(s.d) === week);
const daysIn = (list) => new Set(list.map((s) => s.d)).size;
const weekDays = () => daysIn(sessionsIn(weekStart(today())));
const goal = () => state.profile?.goal || 3;

/* ---------- flame: a weekly streak that forgives ---------- */
// Weeks in a row you reached your own goal. It is worked out from your history each time,
// so there is no counter to get out of step. One missed week a month is covered by a rest
// pass, and a friend challenge or the game in the week after a break brings the flame back.
function flame() {
  const now = weekStart(today());
  let week = state.sessions.length ? weekStart(state.sessions[0].d) : now;
  const byWeek = {};
  for (const s of state.sessions) (byWeek[weekStart(s.d)] ||= []).push(s);
  let weeks = 0, best = 0, lost = 0, revivable = 0, passMonth = "";
  for (; week <= now; week = addDays(week, 7)) {
    const list = byWeek[week] || [];
    const duel = list.some((s) => s.duel);
    if (week === now && !duel) revivable = lost;
    if (duel) weeks += lost;
    lost = 0;
    // A past week keeps the goal you had then, so changing your goal never costs a flame.
    const need = week === now ? goal() : list[list.length - 1]?.g || goal();
    if (daysIn(list) >= need) weeks += 1;
    else if (week < now && weeks) {
      if (passMonth !== week.slice(0, 7)) passMonth = week.slice(0, 7);
      else { lost = weeks; weeks = 0; }
    }
    best = Math.max(best, weeks);
  }
  return { weeks, best, revivable, passUsed: passMonth === today().slice(0, 7) };
}
const weeksText = (n) => (!n ? "Flame not lit yet" : n === 1 ? "1 week flame" : `${n} week flame`);

// Seven dots, Monday to Sunday: the days you moved this week.
function weekStrip() {
  const start = weekStart(today());
  const done = new Set(sessionsIn(start).map((s) => s.d));
  const f = flame();
  return h("button", { class: "week", onclick: () => show("trail") },
    h("span", { class: "row between" },
      h("strong", {}, done.size >= goal() ? "Week goal reached" : `${done.size} of ${goal()} days this week`),
      h("span", { class: "small" + (f.weeks ? " lime" : " muted") }, weeksText(f.weeks))),
    h("span", { class: "pips" }, [..."MTWTFSS"].map((letter, i) => {
      const day = addDays(start, i);
      return h("i", { class: [done.has(day) && "on", day === today() && "now"].filter(Boolean).join(" ") }, letter);
    })),
    f.revivable > 0 && h("span", { class: "small lime" }, `A friend challenge or the freeze game brings back your ${weeksText(f.revivable)}.`));
}

/* ---------- daily challenge ---------- */
const DUEL_SECONDS = 30;
const CHALLENGES = [
  { move: "sitstand", title: "Sit to stand", target: 9 },
  { move: "wallpush", title: "Wall push-ups", target: 8 },
  { move: "march", title: "Marching", target: 30 },
];
const dayNumber = () => Math.floor(Date.parse(today()) / 86400000);

function todaysChallenge() {
  const pool = state.profile?.knees ? CHALLENGES.filter((c) => !MOVES[c.move].knee) : CHALLENGES;
  return pool[dayNumber() % pool.length];
}
const targetDuel = () => {
  const c = todaysChallenge();
  return { from: "Pace", demo: true, outfit: "", move: c.move, count: c.target, usual: 0 };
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
// Head to head with one friend: [your wins, their wins].
const rivalry = (name) => (Object.hasOwn(state.rivalry, name) ? state.rivalry[name] : [0, 0]);

/* ---------- progress, friends and badges ---------- */
const stepsIn = (prefix) => state.sessions.filter((s) => s.d.startsWith(prefix)).reduce((n, s) => n + s.steps, 0);

function weekChart() {
  const days = [...Array(7)].map((_, i) => addDays(today(), i - 6));
  const totals = days.map((d) => stepsIn(d));
  const top = Math.max(...totals, 1);
  return h("section", { class: "card" },
    h("h2", {}, "Last 7 days"),
    h("div", { class: "chart" }, days.map((d, i) =>
      h("div", {}, h("span", { class: "small" }, totals[i] || ""),
        h("b", { style: `height:${Math.max(4, (70 * totals[i]) / top)}px`, class: totals[i] ? "on" : "" }),
        h("span", { class: "muted small" }, "SMTWTFS"[new Date(`${d}T12:00`).getDay()])))),
    h("p", { class: "muted small" }, `This month ${stepsIn(today().slice(0, 7))} steps. This year ${stepsIn(today().slice(0, 4))}.`));
}

// Ranked by days shown up, not by strength, so a beginner can be first.
function friendsBoard() {
  const week = weekStart(today());
  let rows = Object.entries(state.board).map(([name, f]) => ({ name, days: f.w === week ? f.k : 0 }));
  rows.push({ name: "You", me: true, days: weekDays() });
  rows.sort((a, b) => b.days - a.days || (b.me ? 1 : -1));
  return h("section", { class: "card" },
    h("h2", {}, "Who showed up this week"),
    rows.map((r, i) => {
      const [won, lost] = rivalry(r.name);
      return h("div", { class: "rank" + (r.me ? " me" : "") },
        h("b", {}, i + 1),
        h("span", { class: "grow" }, h("strong", {}, r.name),
          !r.me && won + lost > 0 && h("span", { class: "muted small" }, `You ${won}, ${r.name} ${lost}`)),
        h("span", { class: "small" }, `${r.days} ${r.days === 1 ? "day" : "days"}`));
    }),
    h("p", { class: "muted small" }, rows.length > 1
      ? "Numbers update when a friend sends you a new link."
      : "No friends here yet. Open a friend’s link to add them, and share yours back so they can add you."));
}

const BADGES = [
  ["First step", () => state.sessions.length > 0],
  ["Better together", () => Object.keys(state.shared).length > 0],
  ["Challenge winner", () => state.wins > 0],
  ["Came back", () => state.comebacks > 0],
  ["Goal week", () => flame().best > 0],
  ["100 steps", () => state.steps >= 100],
];
function badgeShelf() {
  const won = BADGES.map(([, has]) => has());
  return h("section", { class: "card" },
    h("h2", {}, `Badges, ${won.filter(Boolean).length} of ${BADGES.length}`),
    h("div", { class: "badges" }, BADGES.map(([name], i) =>
      h("span", { class: won[i] ? "on" : "" }, icon(won[i] ? "check" : "lock"), name))));
}

/* ---------- looks: rewards your friends can see on your ghost ---------- */
const EARNED = {
  headband: () => state.steps >= 50,
  cap: () => state.days >= 3,
  shades: () => state.wins > 0,
  cape: () => flame().best > 0,
  crown: () => state.steps >= 500,
};
// Adds anything newly earned and returns the first one, so the result screen can offer it.
function earnLooks() {
  const fresh = Object.keys(LOOKS).filter((id) => EARNED[id]() && !state.looks.includes(id));
  state.looks.push(...fresh);
  return fresh[0];
}
function lookPicture(id) {
  const svg = svgEl("svg", { viewBox: "18 -2 64 74", "aria-hidden": "true" });
  const fig = makeFigure("me", id);
  fig.draw("march", 1);
  svg.append(fig.el);
  return svg;
}
function wardrobe() {
  const pick = (id) => { state.outfit = id; save(); buzz(12); show("trail"); };
  return h("section", { class: "card" },
    h("h2", {}, "Your look"),
    h("p", { class: "muted small" }, "Friends see it on your ghost."),
    h("div", { class: "looks" }, ["", ...Object.keys(LOOKS)].map((id) => {
      const open = !id || state.looks.includes(id);
      return h("button", { class: state.outfit === id ? "on" : "", disabled: !open, "aria-pressed": String(state.outfit === id), onclick: () => pick(id) },
        lookPicture(id), h("strong", {}, id ? LOOKS[id].name : "Plain"),
        h("span", { class: "muted small" }, state.outfit === id ? "Wearing" : open ? "Tap to wear" : LOOKS[id].how));
    })));
}

/* ---------- story card ---------- */
// The address is the most important line: it is how a stranger who sees the story finds the app.
// Everything sits above the bottom fifth, which story apps cover with their reply bar.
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
  g.lineCap = g.lineJoin = "round";

  // A friend's ghost and you, side by side.
  const figure = (pose, left, color, look) => {
    const p = pose.map(([x, y]) => [left + x * 5.4, 190 + y * 5.4]);
    g.strokeStyle = color;
    g.lineWidth = 32;
    for (const line of [[1, 2], [2, 3, 4], [2, 5, 6], [1, 7, 8], [1, 9, 10]]) {
      g.beginPath();
      line.forEach((i, n) => (n ? g.lineTo(...p[i]) : g.moveTo(...p[i])));
      g.stroke();
    }
    g.beginPath();
    g.arc(p[0][0], p[0][1], 46, 0, Math.PI * 2);
    g.stroke();
    const wear = LOOKS[look];
    if (!wear) return;
    g.save();
    g.translate(...p[0]);
    g.scale(5.4, 5.4);
    g.strokeStyle = g.fillStyle = "#F4F7F2";
    g.lineWidth = 4;
    if (wear.cape) g.fill(new Path2D("M0 14L-22 50L-7 54Z"));
    if (wear.line) g.stroke(new Path2D(wear.line));
    if (wear.fill) g.fill(new Path2D(wear.fill));
    g.restore();
  };
  figure(POSES.march[1], 90, "#4A524B");
  figure(POSES.march[0], 450, "#B7FF00", state.outfit);

  g.textAlign = "center";
  const text = (value, y, size, color, weight = 800) => {
    g.fillStyle = color;
    g.font = `${weight} ${size}px Manrope, sans-serif`;
    g.fillText(value, 540, y, 960);
  };
  text(big, 1090, 270, "#B7FF00");
  text(title, 1210, 70, "#F4F7F2");
  text(sub, 1285, 44, "#A4AEA5", 500);
  g.fillStyle = "#B7FF00";
  g.beginPath();
  g.roundRect(120, 1350, 840, 120, 40);
  g.fill();
  text(location.host, 1428, 52, "#101800");
  text("Ghosted. Every rep moves you forward.", 1545, 40, "#F4F7F2", 500);
  return c;
}

function shareStory(big, title, sub) {
  storyCard(big, title, sub).toBlob(async (blob) => {
    const file = new File([blob], "ghosted.png", { type: "image/png" });
    // Chat apps can show the text as a link people can tap. An image alone cannot be tapped.
    const post = { files: [file], text: `Move beside my ghost: ${baseUrl()}` };
    if (navigator.canShare?.(post)) return navigator.share(post).catch(() => {});
    h("a", { href: URL.createObjectURL(blob), download: "ghosted.png" }).click();
    toast("Story image saved");
  });
}

/* ---------- one small habit ---------- */
const HABITS = [
  ["drop", "Drink a glass of water first"],
  ["drop", "Add one fruit today"],
  ["drop", "Some dal, curd, eggs or paneer"],
  ["moon", "Sleep 30 minutes earlier"],
  ["drop", "One meal without your phone"],
];
function habitRow() {
  const done = state.habitDay === today();
  const [symbol, habit] = HABITS[dayNumber() % HABITS.length];
  return h("button", { class: "item", disabled: done, onclick: () => {
    state.habitDay = today();
    state.steps += 2;
    save();
    buzz(15);
    show("today");
    toast("+2 steps");
  } },
    icon(symbol),
    h("span", { class: "grow" }, h("strong", {}, habit),
      h("span", { class: "muted small" }, done ? "Done for today" : "Today’s habit · Tap when done")),
    !done && h("span", { class: "plus" }, "+2"),
    icon(done ? "check" : "box"));
}

/* ---------- reminders: a calendar file on your own days and time ---------- */
const NUDGES = [
  "Your chair misses you. Sit, stand, repeat.",
  "One minute. Shorter than an ad break.",
  "The wall says it has been lonely.",
  "Even your phone wants you to stand up.",
  "Reels will survive one minute without you. Probably.",
  "You ghosted leg day. Leg day noticed.",
  "Your friend moved today. Just saying.",
  "Lazy day? Perfect. This takes one minute.",
];
const nudge = () => NUDGES[Math.floor(Math.random() * NUDGES.length)];
const PLAN_DAYS = { 2: ["TU", "FR"], 3: ["MO", "WE", "FR"], 5: ["MO", "TU", "WE", "TH", "FR"] };

function addReminder() {
  const at = state.profile?.when || "18:00";
  const planned = [...new Set(state.plans.flatMap((p) => p.days))].sort();
  const days = planned.length ? planned.map((d) => ["MO", "TU", "WE", "TH", "FR", "SA", "SU"][d]) : PLAN_DAYS[goal()];
  const code = (day) => ["SU", "MO", "TU", "WE", "TH", "FR", "SA"][new Date(`${day}T12:00`).getDay()];
  let first = addDays(today(), 1);
  while (!days.includes(code(first))) first = addDays(first, 1);
  const stamp = first.replaceAll("-", "");
  const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:ghostset", "BEGIN:VEVENT", `UID:${Date.now()}@ghostset`,
    `DTSTAMP:${stamp}T000000Z`, `DTSTART:${stamp}T${at.replace(":", "")}00`, "DURATION:PT5M",
    `RRULE:FREQ=WEEKLY;BYDAY=${days.join(",")}`, `SUMMARY:${nudge()}`, `URL:${baseUrl()}`,
    "BEGIN:VALARM", "TRIGGER:PT0M", "ACTION:DISPLAY", "DESCRIPTION:One small step", "END:VALARM",
    "END:VEVENT", "END:VCALENDAR"].join("\r\n");
  h("a", { href: URL.createObjectURL(new Blob([ics], { type: "text/calendar" })), download: "ghosted.ics" }).click();
  toast(`Open the file to add ${days.length} reminders a week at ${at}`);
}

/* ---------- 4-tap start ---------- */
const QUESTIONS = [
  ["level", "How often do you exercise?", [["Never", 0], ["Sometimes", 1], ["Often", 2]]],
  ["knees", "How are your knees?", [["Fine", false], ["Go easy on them", true]]],
  ["goal", "How many days a week feels easy to keep?", [["2 days", 2], ["3 days", 3], ["5 days", 5]]],
  ["when", "When will you move?", [["After waking", "07:30"], ["After classes", "17:30"], ["Before dinner", "19:30"], ["Before bed", "22:00"]]],
];
function profileText() {
  const p = state.profile;
  if (!p) return "";
  return [["first time, never exercised", "I exercise sometimes", "push me a bit harder"][p.level],
    p.knees ? "go easy on my knees" : ""].filter(Boolean).join(", ");
}
function openStart(step = 0, answers = {}) {
  const [key, question, options] = QUESTIONS[step];
  openSheet(
    h("div", { class: "steps-dots", "aria-label": `Question ${step + 1} of ${QUESTIONS.length}` },
      QUESTIONS.map((_, i) => h("i", { class: i <= step ? "on" : "" }))),
    h("h2", {}, question),
    options.map(([label, value]) => h("button", { class: "btn-second", onclick: async () => {
      answers[key] = value;
      if (step + 1 < QUESTIONS.length) return openStart(step + 1, answers);
      state.profile = answers;
      state.effort = answers.level === 2 ? 5 : 0;
      save();
      closeSheet();
      toast("Building your first set…");
      coachTab = "Ask the coach";
      coachPlan = await askCoach(profileText());
      show("coach");
      screen.querySelector(".plan")?.scrollIntoView({ behavior: "smooth" });
    } }, label)));
}
