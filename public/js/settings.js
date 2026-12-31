// Settings: your plan, sound, your data, adding the app to the home screen, and tools for reviewers.

const BACKUP_KEY = "ghostset.mine"; // your real progress, kept safe while sample data is on

function setPlan(key, value) {
  state.profile = { level: 0, knees: false, goal: 3, when: "18:00", ...state.profile, [key]: value };
  save();
  buzz(10);
}

// A row of choices, taken from the same questions as the 4-tap start.
function choices(key, label) {
  const [, , options] = QUESTIONS.find(([k]) => k === key);
  const now = state.profile ? state.profile[key] : key === "goal" ? 3 : undefined;
  const chipsRow = h("div", { class: "chips" }, options.map(([text, value]) =>
    h("button", { class: "chip pick" + (now === value ? " on" : ""), "aria-pressed": String(now === value), onclick: (e) => {
      setPlan(key, value);
      for (const b of chipsRow.children) {
        b.classList.toggle("on", b === e.currentTarget);
        b.setAttribute("aria-pressed", String(b === e.currentTarget));
      }
      toast("Saved");
    } }, text)));
  return h("div", {}, h("p", { class: "field" }, label), chipsRow);
}

function showSettings() {
  const name = h("input", { id: "my-name", maxlength: 16, value: state.name, placeholder: "Your first name", autocomplete: "given-name",
    onchange: () => { state.name = name.value.trim(); save(); toast("Saved"); } });
  const sound = h("button", { class: "switch", role: "switch", "aria-checked": String(!state.muted), "aria-label": "Sound and voice", onclick: () => {
    state.muted = !state.muted;
    save();
    sound.setAttribute("aria-checked", String(!state.muted));
    tick(); // a sample, silent when muted
  } }, h("i"));

  fill(screen,
    h("header", { class: "top" }, h("h1", {}, "Settings"), h("button", { class: "icon-btn", onclick: () => show("today") }, icon("x"), "Close")),
    h("section", { class: "card" },
      h("h2", {}, "You"),
      h("div", {}, h("label", { class: "field", for: "my-name" }, "Name your friends see"), name),
      choices("goal", "Days a week"),
      choices("when", "Reminder time"),
      choices("knees", "Knees"),
      h("div", { class: "row between" }, h("strong", {}, "Sound and voice"), sound),
      h("button", { class: "btn-second", onclick: addReminder }, "Add reminders to my calendar")),
    !installed() && h("section", { class: "card settings-install" },
      h("h2", {}, "Keep it on your home screen"),
      h("p", { class: "muted small" }, "It opens full screen, and works without internet after the first visit."),
      h("button", { class: "btn-second", onclick: addToHome }, "Add to home screen")),
    h("section", { class: "card" },
      h("h2", {}, "Your data"),
      h("p", { class: "muted small" }, "Your progress stays in this browser. There is no account. Optional usage counts are separate and exclude your personal details. A link you send carries your name, note and steps to the friend who opens it. Keep your restore link private. It includes your progress and Friends board. What you type to the coach goes to Google’s Gemini."),
      h("button", { class: "btn-second", onclick: () => copy(restoreLink()) }, "Copy my restore link"),
      h("button", { class: "btn-second", onclick: openRestore }, "Restore from a link"),
      h("button", { class: "text-btn danger", onclick: openDelete }, "Delete my data")),
    usage.card(true),
    h("section", { class: "card" },
      h("h2", {}, "For reviewers"),
      h("p", { class: "muted small" }, "See what takes time to reach. Your own progress is kept and comes back."),
      state.sample
        ? h("button", { class: "btn-second", onclick: leaveSample }, "Back to my own data")
        : h("button", { class: "btn-second", onclick: enterSample }, "See week 3 with sample data"),
      h("button", { class: "btn-second", onclick: () => {
        state.away = true;
        state.movedOn = null;
        save();
        show("today");
        toast("Pretending 3 days passed");
      } }, "Skip 3 days")),
    h("p", { class: "muted small center" }, "Ghosted is not medical advice. Stop if anything hurts."));
}

/* ---------- your data ---------- */
function openRestore() {
  const box = h("input", { placeholder: "Paste your restore link", "aria-label": "Restore link" });
  openSheet(
    h("h2", {}, "Restore from a link"),
    h("p", { class: "muted small" }, "A link with more steps restores your progress. On a new device you can also restore friends before your first workout."),
    box,
    h("button", { class: "btn-main", onclick: () => {
      const code = box.value.match(/#r=[\w-]+/)?.[0];
      if (!code) return toast("That is not a restore link");
      history.replaceState(null, "", code);
      readLink();
      history.replaceState(null, "", baseUrl());
      show("today");
      toast(linkNote || "Your current progress is already up to date.");
    } }, "Restore"));
}

function openDelete() {
  openSheet(
    h("h2", {}, "Delete everything?"),
    h("p", { class: "muted" }, `Your ${state.steps} steps, notes and settings leave this browser. This can’t be undone.`),
    h("button", { class: "btn-second danger", onclick: () => {
      try { localStorage.removeItem(STORE_KEY); localStorage.removeItem(BACKUP_KEY); } catch { /* private window */ }
      usage.reset();
      state = blank();
      linked = coachPlan = null;
      history.replaceState(null, "", baseUrl());
      show("today");
      toast("Everything is deleted");
    } }, "Delete my data"));
}

/* ---------- sample data for reviewers: made-up friends, three weeks in ---------- */
function enterSample() {
  try { localStorage.setItem(BACKUP_KEY, JSON.stringify(state)); }
  catch { return toast("This needs browser storage, which is off here"); }
  const week = weekStart(today());
  // [weeks ago, day of the week, steps, friend]
  const plan = [[3, 0, 21, "Asha"], [3, 2, 23, "Asha"], [3, 4, 20, "Kabir"], [2, 1, 24, "Asha"], [2, 3, 22, "Kabir"], [2, 5, 26, "Asha"],
    [1, 0, 25, "Asha"], [1, 2, 31, "Kabir"], [1, 4, 28, "Asha"], [1, 6, 30, "Asha"]];
  const sessions = plan.map(([ago, day, steps, friend], i) =>
    ({ d: addDays(week, day - 7 * ago), steps, with: friend, secs: 60, g: 3, ...(i % 4 === 3 && { duel: true }) }));
  // One more yesterday, so the sample is in the middle of a normal week.
  const yesterday = addDays(today(), -1);
  if (yesterday >= week) sessions.push({ d: yesterday, steps: 24, with: "Asha", secs: 60, g: 3 });
  const total = (friend) => sessions.filter((s) => s.with === friend).reduce((n, s) => n + s.steps, 0);
  const note = [3, "Arms shaking. Breathe out on the push."];
  state = { ...blank(), sample: true, name: "You", steps: total("Asha") + total("Kabir"), days: sessions.length, sessions,
    shared: { Asha: total("Asha"), Kabir: total("Kabir") },
    board: { Asha: { k: 2, w: week }, Kabir: { k: 1, w: week } }, rivalry: { Asha: [2, 1], Kabir: [0, 1] }, wins: 2, comebacks: 1,
    reps: { sitstand: [9, 10, 10], wallpush: [7, 8, 9], march: [28, 30, 31] },
    flags: [{ at: 160, from: "Asha", note: note[1] }],
    profile: { level: 0, knees: false, goal: 3, when: "17:30" },
    inbox: [{ from: "Asha", moves: DEMO_SETS[1].moves, hard: note, t: total("Asha"), outfit: "cap", relay: { legs: 3, steps: 71, names: ["Kabir", "Meera", "Asha"] } }] };
  earnLooks();
  state.outfit = "cape";
  linked = null;
  save();
  show("today");
  toast("Sample data is on. Asha and Kabir are made up.");
}

function restoreMine() {
  try { state = { ...blank(), ...JSON.parse(localStorage.getItem(BACKUP_KEY) || "{}") }; } catch { state = blank(); }
  save();
  try { localStorage.removeItem(BACKUP_KEY); } catch { /* fine */ }
}
function leaveSample() {
  restoreMine();
  show("today");
  toast("Back to your own data");
}

/* ---------- home screen and offline ---------- */
let installPrompt = null; // Android and desktop Chrome hand us this; iPhones never do
const INSTALL_KEY = "ghostset.installed";
let installConfirmed = false;
try { installConfirmed = localStorage.getItem(INSTALL_KEY) === "1"; } catch { /* private window */ }
const installed = () => installConfirmed || window.matchMedia("(display-mode: standalone)").matches || !!navigator.standalone;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  installPrompt = e;
  // The browser may offer installation again after an uninstall.
  installConfirmed = false;
  try { localStorage.removeItem(INSTALL_KEY); } catch { /* private window */ }
});
window.addEventListener("appinstalled", () => {
  installPrompt = null;
  installConfirmed = true;
  try { localStorage.setItem(INSTALL_KEY, "1"); } catch { /* private window */ }
  document.querySelectorAll(".home-install, .settings-install").forEach((el) => el.remove());
});

function addToHome() {
  if (installPrompt) {
    installPrompt.prompt();
    installPrompt = null;
    return;
  }
  const apple = /iphone|ipad|ipod/i.test(navigator.userAgent);
  openSheet(
    h("h2", {}, "Add to home screen"),
    h("p", {}, apple ? "In Safari, tap Share, then “Add to Home Screen”." : "Open your browser’s menu, then tap “Add to Home screen” or “Install app”."),
    apple && state.steps > 0 && h("p", { class: "muted small" }, "On iPhone the new icon starts with its own empty storage. Copy your restore link first, then paste it there in Settings."),
    apple && state.steps > 0 && h("button", { class: "btn-second", onclick: () => copy(restoreLink()) }, "Copy my restore link"));
}

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  navigator.serviceWorker.register("sw.js").catch(() => { /* the app works without it */ });
}
