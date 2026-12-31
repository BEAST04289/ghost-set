// Two ideas from friends who tested the app: build your own plan, and nudge a friend in your own words.

/* ---------- my plans ---------- */
// A plan is { name, moves: [[id, seconds]], days: [0 = Monday ... 6 = Sunday] }, kept on this phone.
const MAX_PLANS = 5, MAX_MOVES = 6;
const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const weekday = () => (new Date().getDay() + 6) % 7;
const todaysPlan = () => state.plans.find((p) => p.days.includes(weekday()));
const openMoves = () => Object.keys(MOVES).filter((id) => MOVES[id].unlock <= state.steps && !(state.profile?.knees && MOVES[id].knee));
const startPlan = (plan) => start({ from: null, moves: plan.moves, hard: null, fixed: true });
const planLine = (plan) => `${lengthOf(plan.moves)}: ${plan.moves.map(([id]) => MOVES[id].name.toLowerCase()).join(", ")}`;

function myPlans() {
  return [
    h("div", {}, h("h1", {}, "Build your own plan."), h("p", { class: "muted" }, "Pick the moves, the time and the days.")),
    state.plans.map((plan, i) => h("section", { class: "card" },
      h("h2", {}, plan.name),
      h("p", { class: "muted small" }, planLine(plan)),
      plan.days.length > 0 && h("p", { class: "small lime" }, plan.days.map((d) => DAY_NAMES[d].slice(0, 3)).join(", ")),
      h("div", { class: "pair" },
        h("button", { class: "btn-second", onclick: () => startPlan(plan) }, "Start"),
        h("button", { class: "btn-second", onclick: () => show(showBuilder, i) }, "Edit")))),
    state.plans.length < MAX_PLANS
      ? h("button", { class: "btn-main", onclick: () => show(showBuilder) }, state.plans.length ? "Build another plan" : "Build my plan")
      : h("p", { class: "muted small center" }, `You have ${MAX_PLANS} plans. Edit or delete one to make room.`)];
}

// index: which plan to edit, or nothing for a new one. draft: moves to begin with, such as the coach's set.
function showBuilder(index, draft) {
  const old = state.plans[index];
  const plan = old ? structuredClone(old) : { name: "", moves: draft || [["march", 15], ["wallpush", 15]], days: [] };
  const name = h("input", { id: "plan-name", maxlength: 24, placeholder: "Hostel morning", value: plan.name });
  const list = h("div", { class: "list" }), add = h("div", { class: "chips" }), total = h("p", { class: "muted small" });

  const paint = () => {
    fill(list, plan.moves.map((move, i) => {
      const change = (by) => { move[1] = Math.max(10, Math.min(30, move[1] + by)); buzz(8); paint(); };
      const label = MOVES[move[0]].name;
      return h("div", { class: "item plan-move" },
        h("span", { class: "grow" }, h("strong", {}, label)),
        h("button", { class: "round small-round", "aria-label": `${label}: less time`, disabled: move[1] <= 10, onclick: () => change(-5) }, "−"),
        h("b", {}, `${move[1]}s`),
        h("button", { class: "round small-round", "aria-label": `${label}: more time`, disabled: move[1] >= 30, onclick: () => change(5) }, "+"),
        h("button", { class: "gear", "aria-label": `Remove ${label}`, disabled: plan.moves.length === 1, onclick: () => { plan.moves.splice(i, 1); paint(); } }, icon("x")));
    }));
    fill(add, plan.moves.length < MAX_MOVES
      ? openMoves().map((id) => h("button", { class: "chip pick", onclick: () => { plan.moves.push([id, 15]); buzz(8); paint(); } }, `+ ${MOVES[id].name}`))
      : h("p", { class: "muted small" }, `${MAX_MOVES} moves is plenty.`));
    total.textContent = `${lengthOf(plan.moves)}, with short rests.`;
  };
  paint();

  const days = h("div", { class: "pips" }, [..."MTWTFSS"].map((letter, d) =>
    h("button", { class: plan.days.includes(d) ? "on" : "", "aria-label": DAY_NAMES[d], "aria-pressed": String(plan.days.includes(d)), onclick: (e) => {
      plan.days = plan.days.includes(d) ? plan.days.filter((x) => x !== d) : [...plan.days, d].sort();
      e.currentTarget.classList.toggle("on", plan.days.includes(d));
      e.currentTarget.setAttribute("aria-pressed", String(plan.days.includes(d)));
    } }, letter)));

  const store = () => {
    plan.name = name.value.trim() || "My plan";
    if (old) state.plans[index] = plan;
    else state.plans.push(plan);
    save();
  };
  const leave = () => { coachTab = "My plans"; show("coach"); };

  fill(screen,
    h("header", { class: "top" }, h("h1", {}, old ? "Edit plan" : "New plan"), h("button", { class: "icon-btn", onclick: leave }, icon("x"), "Close")),
    h("div", {}, h("label", { class: "field", for: "plan-name" }, "Name"), name),
    h("div", {}, h("p", { class: "field" }, "Moves, in order"), list), total,
    h("div", {}, h("p", { class: "field" }, "Add a move"), add),
    h("div", {}, h("p", { class: "field" }, "Which days? It waits for you on Today."), days),
    h("button", { class: "btn-main", onclick: () => { store(); leave(); toast("Plan saved"); } }, "Save plan"),
    h("button", { class: "btn-second", onclick: () => { store(); startPlan(plan); } }, "Save and start now"),
    old && h("button", { class: "text-btn danger", onclick: () => { state.plans.splice(index, 1); save(); leave(); toast("Plan deleted"); } }, "Delete plan"));
}

/* ---------- nudge a friend ---------- */
const NUDGE_IDEAS = ["I just moved. Your turn.", "Your legs called. They miss you.", "Reels can wait. I can’t.", "Lazy day? Perfect. One minute, with me."];

function openNudge() {
  const friends = [...new Set([...Object.keys(state.shared), ...Object.keys(state.board)])].slice(-5);
  let to = friends[0] || "";
  const choose = (value, row) => (e) => {
    for (const b of row().children) b.classList.toggle("on", b === e.currentTarget);
    value();
  };
  const people = h("div", { class: "chips" }, [...friends, ""].map((n) =>
    h("button", { class: "chip pick" + (n === to ? " on" : ""), onclick: choose(() => { to = n; }, () => people) }, n || "Someone new")));
  const text = h("input", { maxlength: 100, placeholder: "Or write your own", "aria-label": "Your message" });
  const ideas = h("div", { class: "chips" }, NUDGE_IDEAS.map((idea) =>
    h("button", { class: "chip pick", onclick: choose(() => { text.value = idea; }, () => ideas) }, idea)));
  const name = h("input", { maxlength: 16, placeholder: "Your first name", value: state.name, "aria-label": "Your name" });
  openSheet(
    h("h2", {}, "Nudge a friend"),
    h("p", { class: "muted small" }, "They open your words, with a one-minute set ready to go."),
    friends.length > 0 && people, ideas, text, !state.name && name,
    h("button", { class: "btn-main", onclick: () => {
      const message = text.value.trim();
      if (!message) { text.focus(); return toast("Pick a message or write one"); }
      if (!name.value.trim()) { name.focus(); return toast("Add your name so they know it’s you"); }
      state.name = name.value.trim();
      save();
      openSend(setLink({ from: state.name, moves: setToShare(), hard: null, t: state.shared[to] || 0, pair: to || undefined, nudge: message }), message);
    } }, "Send nudge"));
}
