// Optional, daily browser counts. No Ghosted account, friend ID or link is used.
const usage = (() => {
  const KEY = "ghosted.counts.1";
  const DAY = 86400000;
  const now = () => Math.floor((Date.now() + 19800000) / DAY); // Asia/Kolkata
  const read = () => {
    try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
  };
  const write = obj => {
    try { localStorage.setItem(KEY, JSON.stringify(obj)); return true; } catch { return false; }
  };
  const supported = () => {
    try {
      return location.hostname === "ghosted-bay.vercel.app" && navigator.globalPrivacyControl !== true &&
        navigator.doNotTrack !== "1" && !!crypto.randomUUID && !!localStorage;
    } catch { return false; }
  };
  const allowed = () => supported() && !state.sample && !window.SPEED && read().allow === true;
  function source() {
    try {
      const ref = document.referrer ? new URL(document.referrer).hostname : "";
      const tag = new URL(location.href).searchParams.get("utm_source")?.toLowerCase();
      if (tag === "linkedin" || /(^|\.)(linkedin\.com|lnkd\.in)$/.test(ref)) return "linkedin";
      if (tag === "whatsapp" || /(^|\.)(whatsapp\.com|wa\.me)$/.test(ref)) return "whatsapp";
      return ref && ref !== location.hostname ? "other" : "unknown";
    } catch { return "unknown"; }
  }
  let timer, sending = false, traffic = false;
  function pageview() {
    if (traffic || !allowed()) return;
    traffic = true;
    // Use a fixed page path. Fragments may contain a private restore or invite.
    window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };
    window.va("beforeSend", event => allowed() && event.type === "pageview"
      ? { ...event, url: location.origin + "/" } : null);
    const script = document.createElement("script");
    script.src = "/_vercel/insights/script.js";
    script.referrerPolicy = "no-referrer";
    document.head?.append(script);
  }
  function mark(...flags) {
    if (!allowed()) return;
    try {
      const data = read(), day = now();
      if (data.day !== day) {
        Object.assign(data, { day, token: crypto.randomUUID(), source: source(), flags: [], sent: null });
      }
      data.flags = [...new Set(data.flags.concat(flags))].sort();
      if (!write(data) || data.sent === data.flags.join(",")) return;
      clearTimeout(timer);
      timer = setTimeout(flush, 12000);
    } catch { /* Usage reporting must never interrupt exercise or sharing. */ }
  }
  async function flush() {
    if (!allowed() || sending) return;
    const d = read();
    if (d.day !== now() || !Array.isArray(d.flags) || d.sent === d.flags.join(",")) return;
    const age = d.day - d.first;
    sending = true;
    try {
      const response = await fetch("/api/pulse", {
        method: "POST", headers: { "Content-Type": "application/json" }, keepalive: true,
        // The API checks Origin. Send only the origin, never the link path or query.
        credentials: "omit", mode: "same-origin", redirect: "error", referrerPolicy: "strict-origin", cache: "no-store",
        body: JSON.stringify({ day: d.day, token: d.token, source: d.source,
          age: [0,1,7].includes(age) ? age : -1, flags: d.flags })
      });
      const latest = read();
      if (response.ok && latest.token === d.token && latest.allow) {
        latest.sent = d.flags.join(",");
        write(latest);
        if (latest.flags.join(",") !== latest.sent) timer = setTimeout(flush, 2000);
      }
    } catch { /* Retry the current day on the next action, resume or online event. */ }
    finally { sending = false; }
  }
  function visit(set) {
    if (!allowed()) return;
    mark(...(set?.reply ? ["replyOpen"] : set?.invite ? ["inviteOpen"] : []));
    try { pageview(); } catch { /* page measurement is optional */ }
  }
  function choose(yes) {
    clearTimeout(timer);
    const ok = write(yes ? { allow:true, first:now() } : { allow:false });
    if (yes && ok) visit(linked);
    if (!ok) toast("Browser storage unavailable. Counts are off.");
    show("today");
  }
  function card(settings = false) {
    if (!supported() || state.sample) return null;
    const pref = read().allow;
    if (!settings && pref !== undefined) return null;
    const button = (label, yes) => h("button", { class:"chip pick", onclick:() => choose(yes) }, label);
    return h("section", { class:"card" },
      h("h2", {}, settings ? "Usage counts · " + (pref ? "on" : "off") : "Help improve Ghosted?"),
      h("p", { class:"muted small" }, "Optional. Share visits, traffic source, workout starts and finishes, invite activity, coach use, errors and returns with Ghosted on Vercel. A random tag changes daily. No names, link contents or workout details. Change this in Settings."),
      h("div", {class:"chips"}, pref === undefined ? [button("Allow counts", true), button("No thanks", false)]
        : button(pref ? "Turn off counts" : "Allow counts", !pref)));
  }
  window.addEventListener("pagehide", flush);
  window.addEventListener("online", flush);
  document.addEventListener("visibilitychange", () => document.hidden ? flush() : visit(null));
  window.addEventListener("error", () => mark("error"));
  window.addEventListener("unhandledrejection", () => mark("error"));
  return { card, visit, mark, reset() { clearTimeout(timer); try { localStorage.removeItem(KEY); } catch {} } };
})();
