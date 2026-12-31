// Submit the real form handler against a fake browser and synthetic credentials.
const assert = require("node:assert/strict");
const fs = require("node:fs"), vm = require("node:vm");
const key = require("node:crypto").randomBytes(24).toString("base64url");
const elements = {}, calls = [];
const element = () => ({value:"", style:{}, selectedIndex:-1, append(){}, replaceChildren(){}});
const el = id => elements[id] ??= element();
const context = vm.createContext({
  document:{getElementById:el, createElement:element}, window:{addEventListener(){}},
  Option:function(){}, fetch:async (url,options) => {
    calls.push({url,options});
    if(options.referrerPolicy !== "strict-origin") return {ok:false,status:403};
    if(options.headers.Authorization !== "Bearer "+key) return {ok:false,status:401};
    return {ok:true,json:async()=>({days:require("../lib/counts.js").aggregate([],0)})};
  }
});
vm.runInContext(fs.readFileSync("public/js/insights.js","utf8"), context);
async function submit(text) {
  el("key").value = text;
  el("report").hidden = true;
  el("login").onsubmit({preventDefault(){}});
  await new Promise(resolve=>setImmediate(resolve));
  return el("status").textContent;
}
(async()=>{
  for (const entry of [key,'  '+key+' ', '"'+key+'"', 'GHOSTED_DASHBOARD_KEY="'+key+'"']) {
    assert.match(await submit(entry),/first opted-in/);
    assert.equal(el("report").hidden,false);
    const {url,options} = calls.at(-1);
    assert.equal(url,"/api/pulse");
    assert.equal(options.mode,"same-origin");
    assert.equal(options.redirect,"error");
    assert.equal(el("key").value,"");
  }
  const count = calls.length;
  for(const entry of ["GHOSTED_DASHBOARD_KEY","••••••••","BLOB_READ_WRITE_TOKEN="+key,"GEMINI_API_KEY="+key]){
    assert.match(await submit(entry),/copy/i);
    assert.equal(calls.length,count);
  }
  assert.match(await submit("x".repeat(32)),/password/i);
  assert.equal(el("report").hidden,true);
  console.log("PASS dashboard request policy, pasted values and failed login");
})().catch(error=>{console.error(error);process.exitCode=1;});
