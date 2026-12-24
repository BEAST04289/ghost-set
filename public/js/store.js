// Everything is kept on the phone. A workout travels to a friend inside the link itself.
const STORE_KEY = "ghostset.v1";
const blank = () => ({
  name: "", steps: 0, days: 0, shared: {}, sessions: [], inbox: [], flags: [],
  movedOn: null, away: false, bonusOn: null, muted: false,
});

let state = loadState();

function loadState() {
  try { return { ...blank(), ...JSON.parse(localStorage.getItem(STORE_KEY) || "{}") }; }
  catch { return blank(); }
}
function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch { /* private window */ }
}

function today() {
  const d = new Date(), p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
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
const str = (v, max) => String(v ?? "").slice(0, max).trim();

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
  return { from: str(raw.n, 16) || "A friend", moves, hard, t: num(raw.t, 0, 100000) };
}

const setKey = (s) => JSON.stringify([s.from, s.moves, s.hard]);
const baseUrl = () => location.href.split("#")[0];
const setLink = (set) =>
  `${baseUrl()}#s=${encode({ v: 1, n: set.from, m: set.moves, h: set.hard, t: set.t })}`;
const restoreLink = () =>
  `${baseUrl()}#r=${encode({ name: state.name, steps: state.steps, days: state.days, shared: state.shared, sessions: state.sessions.slice(-14) })}`;

// Returns a friend's set if the page was opened from one.
function readLink() {
  const match = location.hash.match(/^#([sr])=([\w-]+)$/);
  if (!match) return null;
  try {
    const raw = decode(match[2]);
    if (match[1] === "r") {
      const steps = num(raw.steps, 0, 100000);
      if (steps > state.steps) {
        state.steps = steps;
        state.days = num(raw.days, 0, 10000);
        state.name = str(raw.name, 16);
        state.shared = Object.fromEntries(Object.entries(raw.shared || {}).slice(0, 20)
          .map(([k, v]) => [str(k, 16), num(v, 0, 100000)]));
        state.sessions = (Array.isArray(raw.sessions) ? raw.sessions : []).slice(-14)
          .filter((s) => /^\d{4}-\d\d-\d\d$/.test(s?.d))
          .map((s) => ({ d: s.d, steps: num(s.steps, 0, 500), with: str(s.with, 16) }));
        save();
      }
      return null;
    }
    const set = readSet(raw);
    if (!set) return null;
    const seen = state.inbox.find((s) => setKey(s) === setKey(set));
    state.shared[set.from] = Math.max(state.shared[set.from] || 0, set.t);
    if (!seen) state.inbox = [set, ...state.inbox].slice(0, 5);
    save();
    return seen?.done ? null : set;
  } catch {
    return null;
  }
}
