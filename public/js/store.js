// Everything is kept on the phone. A workout travels to a friend inside the link itself.
const STORE_KEY = "ghostset.v1";
const blank = () => ({
  name: "", steps: 0, days: 0, shared: {}, sessions: [], inbox: [], flags: [],
  movedOn: null, away: false, bonusOn: null, muted: false,
  reps: {}, wins: 0, comebacks: 0, duel: null, duelSeen: "", board: {}, rivalry: {},
  profile: null, habitDay: "", effort: 0, lastEffort: "", mine: null,
  outfit: "", looks: [], weekSeen: "", plans: [],
  id: "", cleaned: false,
});

let state = loadState();

function loadState() {
  try { return dropDemoFriend({ ...blank(), ...JSON.parse(localStorage.getItem(STORE_KEY) || "{}") }); }
  catch { return blank(); }
}
// Earlier versions filed workouts with the demo "Riya" as if she were a friend. A real friend
// always leaves a board entry or a link in the inbox, so only clear her when neither exists and
// the board has never been full enough to push anyone out. The numbers are set aside, not lost.
function dropDemoFriend(s) {
  if (s.cleaned || s.sample) return s;
  try { // odd saved data must never cost someone their progress
    s.cleaned = true;
    const demoNotes = DEMO_SETS.map((d) => d.hard[1]);
    const real = Object.hasOwn(s.board, "Riya") || Object.keys(s.board).length >= 5
      || s.inbox.some((x) => x.from === "Riya") || s.flags.some((f) => f.from === "Riya" && !demoNotes.includes(f.note));
    if (!real && (Object.hasOwn(s.shared, "Riya") || Object.hasOwn(s.rivalry, "Riya"))) {
      s.oldDemo = { shared: s.shared.Riya || 0, rivalry: s.rivalry.Riya || null };
      delete s.shared.Riya;
      delete s.rivalry.Riya;
    }
    if (!real) s.flags = s.flags.filter((f) => f.from !== "Riya");
  } catch { /* leave it as it was */ }
  return s;
}
function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch { /* private window */ }
}

function dayString(d) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
const today = () => dayString(new Date());
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
const lastSession = () => state.sessions[state.sessions.length - 1];

// state.away is the "Demo: skip 3 days" switch.
function daysAway() {
  if (state.away) return 3;
  const last = lastSession();
  return last ? daysBetween(last.d, today()) : 0;
}

/* ---------- links ---------- */
function encode(obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function decode(text) {
  const bin = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
}

const num = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(Number(v) || 0)));
// Drops invisible and direction-flipping characters, and never cuts an emoji in half.
const str = (v, max) => [...String(v ?? "").replace(/[\u0000-\u001f\u007f-\u009f\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, "").trim()]
  .slice(0, max).join("").trim();
// A random tag for this browser, so opening your own link doesn't make you your own friend.
function myId() {
  if (!state.id) { state.id = Math.random().toString(36).slice(2, 10); save(); }
  return state.id;
}

const readLook = (v) => (Object.hasOwn(LOOKS, v) ? v : "");
// A relay is a set passed on from friend to friend: [how many legs, steps so far, last names].
function readRelay(c) {
  if (!Array.isArray(c) || !Array.isArray(c[2])) return null;
  return { legs: num(c[0], 1, 999), steps: num(c[1], 0, 100000), names: c[2].slice(-4).map((n) => str(n, 16)).filter(Boolean) };
}

const MAX_FRIENDS = 20;

// A link can be edited by anyone, so check every field before using it.
function readSet(raw) {
  if (!raw || !Array.isArray(raw.m)) return null;
  const moves = raw.m.slice(0, 6)
    .filter((m) => Array.isArray(m) && Object.hasOwn(MOVES, m[0]))
    .map((m) => [m[0], num(m[1], 5, 60), num(m[2], 0, 60)]);
  if (!moves.length) return null;
  const hard = Array.isArray(raw.h)
    ? [num(raw.h[0], 0, moves.length - 1), str(raw.h[1], 80)]
    : null;
  return { from: str(raw.n, 16) || "A friend", moves, hard, invite: raw.i === 1 || raw.i === 2, paced: raw.i === 1, // "Shared back" is only true for the person it was addressed to, not for someone it was forwarded to.
    reply: raw.b === 1 && !!state.name && str(raw.p, 16).toLowerCase() === state.name.toLowerCase(), t: num(raw.t, 0, 100000), outfit: readLook(raw.o), relay: readRelay(raw.c), nudge: str(raw.g, 100) };
}

const setKey = (s) => JSON.stringify([s.from, s.moves, s.hard, s.nudge || "", !!s.invite, !!s.reply, !!s.paced]);
const baseUrl = () => location.href.split("#")[0];
const setLink = (set) =>
  `${baseUrl()}#s=${encode({ v: 1, n: set.from, i: set.invite ? (set.paced ? 1 : 2) : undefined, b: set.reply ? 1 : undefined, u: myId(), m: set.moves, h: set.hard, t: set.t, p: set.pair, g: set.nudge || undefined, k: weekDays(), w: weekStart(today()),
    o: state.outfit || undefined, c: set.relay ? [set.relay.legs, set.relay.steps, set.relay.names] : undefined })}`;
// A challenge link: name, move, reps, your usual, shared steps and your days this week.
const duelUrl = (d) => `${baseUrl()}#d=${encode({ v: 1, sender: myId(), n: d.from, e: d.move, c: d.count, u: d.usual, t: d.t, p: d.pair, k: weekDays(), w: weekStart(today()), o: state.outfit || undefined })}`;
function readDuel(raw) {
  if (!raw || !CHALLENGES.some((c) => c.move === raw.e)) return null;
  return { from: str(raw.n, 16) || "A friend", move: raw.e, count: num(raw.c, 0, 200), usual: num(raw.u, 0, 200), t: num(raw.t, 0, 100000), outfit: readLook(raw.o) };
}
// Old links can be reopened. Keep the most recent week and the best count for that week.
function recordFriend(name, data) {
  const w = str(data.w, 10);
  const k = num(data.k, 0, 7);
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(w) && w <= weekStart(today());
  const next = { w: valid ? w : "", k: valid ? k : 0 };
  const previous = Object.hasOwn(state.board, name) && state.board[name];
  if (previous && (previous.w > next.w || (previous.w === next.w && previous.k >= next.k))) return;
  state.board = Object.fromEntries([...Object.entries(state.board).filter(([n]) => n !== name),
    [name, next]].slice(-MAX_FRIENDS));
}
function remember(name, raw) {
  recordFriend(name, raw);
  // Invitations have a routine for pacing. They aren't completed shared workouts.
  if (raw.i === 1 || raw.i === 2) return;
  const ours = !raw.p || str(raw.p, 16).toLowerCase() === state.name.toLowerCase();
  const inSet = Array.isArray(raw.m) ? raw.m.reduce((n, m) => n + num(m?.[2], 0, 60), 0) : num(raw.c, 0, 200);
  const together = Math.max(Object.hasOwn(state.shared, name) ? state.shared[name] : 0, ours ? num(raw.t, 0, 100000) : inSet);
  if (together > 0) state.shared[name] = together; // opening a link alone is not moving together
}
const restoreLink = () =>
  `${baseUrl()}#r=${encode({ name: state.name, steps: state.steps, days: state.days, shared: state.shared, board: state.board,
    profile: state.profile, id: state.id, wins: state.wins, looks: state.looks, plans: state.plans, outfit: state.outfit, sessions: state.sessions.slice(-40) })}`;

function readPlans(list) {
  return (Array.isArray(list) ? list : []).slice(0, 5).map((p) => ({
    name: str(p?.name, 24) || "My plan",
    moves: (Array.isArray(p?.moves) ? p.moves : []).slice(0, 6)
      .filter((m) => Array.isArray(m) && Object.hasOwn(MOVES, m[0])).map((m) => [m[0], num(m[1], 10, 30)]),
    days: (Array.isArray(p?.days) ? p.days : []).filter((d) => Number.isInteger(d) && d >= 0 && d < 7),
  })).filter((p) => p.moves.length);
}
function readProfile(p) {
  if (!p || typeof p !== "object") return null;
  return { level: num(p.level, 0, 2), knees: !!p.knees, goal: [2, 3, 5].includes(p.goal) ? p.goal : 3,
    when: /^([01]\d|2[0-3]):[0-5]\d$/.test(p.when) ? p.when : "18:00" };
}

// Something to tell the person about the link they just opened.
let linkNote = "";
const BROKEN_LINK = "That link is incomplete. Ask your friend to send it again.";

// Returns a friend's set if the page was opened from one.
function readLink() {
  linkNote = "";
  const match = location.hash.match(/^#([srd])=([\w-]+)(?:[.,!?;:)\]'"]|%[0-9A-F]{2})*$/i);
  if (!match) {
    if (/^#[srd]=/.test(location.hash)) linkNote = BROKEN_LINK;
    return null;
  }
  try {
    const raw = decode(match[2]);
    if (match[1] === "r") {
      const steps = num(raw.steps, 0, 100000);
      // A new user can have friends before the first workout. Only import a zero-step
      // backup into a fresh profile. Never overwrite existing progress on a tie.
      const empty = !state.id && !state.name && !state.steps && !state.sessions.length &&
        !Object.keys(state.board).length && !state.profile && !state.plans.length;
      const friends = Object.entries(raw.board || {}).slice(-MAX_FRIENDS);
      if (steps > state.steps || (empty && friends.length)) {
        for (const [key, data] of friends) {
          const name = str(key, 16);
          if (name && data && typeof data === "object") recordFriend(name, data);
        }
        state.steps = steps;
        state.days = num(raw.days, 0, 10000);
        state.name = str(raw.name, 16);
        state.id = str(raw.id, 12) || state.id;
        state.shared = Object.fromEntries(Object.entries(raw.shared || {}).slice(0, 20)
          .map(([k, v]) => [str(k, 16), num(v, 0, 100000)]));
        state.sessions = (Array.isArray(raw.sessions) ? raw.sessions : []).slice(-40)
          .filter((s) => /^\d{4}-\d\d-\d\d$/.test(s?.d) && daysBetween(s.d, today()) >= 0 && daysBetween(s.d, today()) < 400)
          .map((s) => ({ d: s.d, steps: num(s.steps, 0, 500), with: str(s.with, 16), ...(s.duel && { duel: true }), ...([2, 3, 5].includes(s.g) && { g: s.g }) }));
        state.profile = readProfile(raw.profile);
        state.wins = num(raw.wins, 0, 10000);
        state.plans = readPlans(raw.plans);
        state.looks = (Array.isArray(raw.looks) ? raw.looks : []).filter(readLook);
        state.outfit = state.looks.includes(raw.outfit) ? raw.outfit : "";
        save();
        linkNote = steps ? "Progress restored" : "Friends restored";
      }
      return null;
    }
    // Challenge links reserve u for the usual rep count. Set links use u for the sender.
    const sender = match[1] === "d" ? raw.sender : raw.u;
    if (sender && sender === state.id) {
      linkNote = "That’s your own link. Send it to a friend.";
      return null;
    }
    if (match[1] === "d") {
      const duel = readDuel(raw);
      if (!duel) linkNote = BROKEN_LINK;
      if (duel && state.duelSeen !== match[2]) {
        state.duel = { ...duel, key: match[2] };
        remember(duel.from, raw);
        save();
      }
      return null;
    }
    const set = readSet(raw);
    if (!set) { linkNote = BROKEN_LINK; return null; }
    const seen = state.inbox.find((s) => setKey(s) === setKey(set));
    remember(set.from, raw);
    if (!seen) {
      // A newer invitation from the same friend replaces the one still waiting.
      const older = (s) => set.invite && s.invite && !s.done && s.from === set.from;
      state.inbox = [set, ...state.inbox.filter((s) => !older(s))].slice(0, 5);
    }
    save();
    if (seen?.done) linkNote = `You’ve already done this set. ${set.from} is on your Friends board.`;
    return seen?.done ? null : set;
  } catch {
    linkNote = BROKEN_LINK;
    return null;
  }
}
