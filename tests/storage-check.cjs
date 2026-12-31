// Build check: only the production project may probe its private store.
// The temporary object never enters the dashboard namespace.
const {randomUUID} = require("node:crypto");
(async () => {
  if (process.env.VERCEL_ENV !== "production") return;
  if (!process.env.GHOSTED_DASHBOARD_KEY) return;
  const {put,list,del} = await import("@vercel/blob");
  const prefix = "checks/" + randomUUID();
  const check = await put(prefix,"1",{access:"private",addRandomSuffix:false,allowOverwrite:true});
  try {
    const page = await list({prefix,limit:1});
    if (page.blobs[0]?.pathname !== prefix) throw Error("Storage check failed");
    const handler = require("../api/pulse.js");
    const res = {setHeader(){},status(code){this.code=code;return this;},end(){},json(body){this.rows=body.days?.length;}};
    await handler({method:"POST",headers:{origin:"https://ghosted-bay.vercel.app",
      authorization:"Bearer "+process.env.GHOSTED_DASHBOARD_KEY}},res);
    if(res.code!==200 || res.rows!==30) throw Error("Report unavailable");
    console.log("Private usage storage and authorized dashboard verified");
  } finally { await del(check.url); }
})().catch(() => { console.warn("Private analytics storage unavailable. Check project settings."); });
