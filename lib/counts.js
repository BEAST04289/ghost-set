const flags = ["started","finished","firstFinish","inviteAction","inviteOpen","replyAction","replyOpen","setAction","coach","error"];
const sources = ["linkedin","whatsapp","other","unknown"];
const ages = [-1,0,1,7];
const dayNow = () => Math.floor((Date.now() + 19800000) / 86400000);
const prefix = "counts-v1/";

function nameFor(d, today) {
  if (!d || Object.keys(d).sort().join() !== "age,day,flags,source,token" ||
      !Number.isInteger(d.day) || ![today,today-1].includes(d.day) ||
      typeof d.token !== "string" || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(d.token) ||
      !sources.includes(d.source) || !ages.includes(d.age) ||
      !Array.isArray(d.flags) || d.flags.length > flags.length || !d.flags.every(f => flags.includes(f))) return null;
  const mask = d.flags.reduce((m,f) => m | (1 << flags.indexOf(f)), 0);
  return prefix + [d.day,d.token,d.age,d.source,mask].join("/");
}

// Merge snapshots by day and daily token. Retries and out-of-order delivery are harmless.
function aggregate(paths, today) {
  const rows = Array.from({length:30}, (_,i) => ({
    date: new Date((today-i)*86400000).toISOString().slice(0,10), visitors:0, first:0, d1:0, d7:0,
    ...Object.fromEntries([...flags,...sources].map(f=>[f,0]))
  }));
  const browsers = new Map();
  for (const path of paths) {
    if (!path.startsWith(prefix)) continue;
    const [day,id,age,source,mask] = path.slice(prefix.length).split("/");
    const row = rows[today-Number(day)];
    if (!row || !sources.includes(source) || !id) continue;
    const key = day + "/" + id;
    if (!browsers.has(key)) {
      browsers.set(key,0);
      row.visitors++;
      row[source]++;
      if (age === "0") row.first++;
      if (age === "1") row.d1++;
      if (age === "7") row.d7++;
    }
    const old = browsers.get(key);
    flags.forEach((f,i) => { if ((mask & ~old) & (1 << i)) row[f]++; });
    browsers.set(key, old | Number(mask));
  }
  return rows;
}
module.exports = {nameFor,aggregate,dayNow,prefix};
