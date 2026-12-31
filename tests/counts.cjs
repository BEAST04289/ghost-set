const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { aggregate, nameFor, dayNow } = require("../lib/counts.js");
const handle = require("../api/pulse.js");
const day = dayNow();
const record = { day, age:0, source:"linkedin", token:randomUUID(), flags:[] };
const path = (p={})=>nameFor({...record,...p},day);
for (const bad of [{name:"private"},{flags:["note"]},{day:day-4},{source:"https://foo"},{token:"bad"},{age:12}]) assert.equal(path(bad),null);
const one = path({flags:["started"]}), two = path({flags:["finished","started"]});
const rows = aggregate([two,path(),one,two,path({age:1,token:randomUUID()}),path({age:7,token:randomUUID()})],day);
assert.equal(rows[0].visitors,3);
for (const f of ["started","finished","first","d1","d7"]) assert.equal(rows[0][f],1);
assert.equal(rows[0].linkedin,3);
assert.equal(rows[1].visitors,0);
assert(!JSON.stringify(rows).includes(record.token));
console.log("PASS daily rollups, retries, retention and strict schema");
const origin = "https://ghosted-bay.vercel.app";
const headers = {origin, "content-type":"application/json"};
async function request(overrides={}) {
  const result = { setHeader(){}, status(code){ this.code=code; return this; }, end(){}, json(v){this.data=v;} };
  await handle({method:"POST",headers,body:record,...overrides},result);
  return result;
}
(async()=>{
  process.env.VERCEL_ENV = "production";
  process.env.GHOSTED_DASHBOARD_KEY = randomUUID();
  for (const [req,status] of [
    [{method:"GET"},405],
    [{headers:{...headers,origin:"https://example.org"}},403],
    [{headers:{...headers,authorization:"Bearer "+randomUUID()}},401],
    [{headers:{...headers,"content-type":"text/plain"}},415],
    [{body:{...record,steps:123}},400], [{body:{}},400]
  ]) assert.equal((await request(req)).code,status);
  console.log("PASS private dashboard access controls and invalid requests");
})().catch(e=>{ console.error(e); process.exitCode=1; });
