"use strict";
const byId = id => document.getElementById(id);
let days, password = "";
const node = (tag, text, cls = "") => {
  const n = document.createElement(tag);
  n.textContent = text; n.className = cls;
  return n;
};
function render() {
  const i = Number(byId("date").value), d = days[i];
  const rate = (n, total) => total ? Math.round(n * 100 / total) + "%" : "—";
  const tile = (title, value) => {
    const el = node("div","","box");
    el.append(node("small",title), node("b",value,"value"));
    return el;
  };
  byId("totals").replaceChildren(tile("Browsers",d.visitors),tile("First full sets",d.firstFinish),
    tile("Finished / started",rate(d.finished,d.started)),tile("Reply opens",d.replyOpen));
  function bars(id, pairs) {
    byId(id).replaceChildren(...pairs.map(([key,title]) => {
      const row = node("div","","row"), bar = node("div","","bar"), fill = node("i","");
      fill.style.width = rate(d[key],d.visitors || 1);
      bar.append(fill);
      row.append(node("span",title),bar,node("b",d[key]));
      return row;
    }));
  }
  bars("activity", [["started","Started a set"],["finished","Finished a set"],["inviteAction","Invite action"],
    ["inviteOpen","Invite opened"],["replyAction","Reply action"],["replyOpen","Reply opened"],
    ["setAction","Other share"],["coach","Used coach"],["error","Saw an error"]]);
  bars("sources", [["linkedin","LinkedIn"],["whatsapp","WhatsApp"],["other","Other sites"],["unknown","Unattributed"]]);
  byId("retention").replaceChildren(...[1,7].map(offset => {
    const base = days[i+offset]?.first, count = d["d"+offset];
    const valid = base && count <= base;
    return node("p", "Day " + offset + " · " + (valid ? rate(count,base) + " ("+count+" of "+base+")" : "No reliable baseline yet"));
  }));
}
async function refresh() {
  const active = password;
  byId("status").textContent = "Checking counts…";
  try {
    const r = await fetch("/api/pulse",{method:"POST",cache:"no-store",credentials:"omit",
      headers:{Authorization:"Bearer "+active}});
    if (!r.ok) throw Error(r.status === 401 ? "Check your dashboard password." : "Counts are unavailable. Try again later.");
    const data = await r.json();
    if (!password || active !== password) return;
    days = data.days;
    const previous = byId("date").selectedIndex;
    byId("date").replaceChildren(...days.map((d,i) => new Option((i ? "" : "Today · ")+d.date,i)));
    byId("date").selectedIndex = Math.max(0,previous);
    byId("history").replaceChildren(...days.map(d => {
      const row = node("tr","");
      for (const k of ["date","visitors","started","finished","inviteOpen","replyOpen","coach"]) row.append(node("td",d[k]));
      return row;
    }));
    byId("stamp").textContent = "Updated " + new Date().toLocaleTimeString("en-IN",{timeZone:"Asia/Kolkata"}) + " IST";
    byId("lock").hidden = true;
    byId("report").hidden = false;
    byId("status").textContent = days.some(d=>d.visitors) ? "" : "Waiting for the first opted-in visit. Earlier activity is unavailable.";
    render();
  } catch (e) { byId("status").textContent = e.message; }
}
byId("login").onsubmit = e => {
  e.preventDefault(); password = byId("key").value.trim(); byId("key").value = ""; refresh();
};
byId("date").onchange = render;
byId("refresh").onclick = refresh;
byId("exit").onclick = () => location.reload();
window.addEventListener("pageshow", e => { if (e.persisted) location.reload(); });
