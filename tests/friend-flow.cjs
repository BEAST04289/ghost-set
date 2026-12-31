// Offline smoke test. Uses real app scripts with a minimal DOM and mocked sharing.
// Run from the repository root with Node 20+: node tests/friend-flow.cjs
// The same journey in a real browser is in tests/browser_flow.py.
const assert = require("node:assert/strict"), vm = require("node:vm"), fs = require("node:fs");
class Element {
  constructor(tag) {
    this.tag = tag; this.nodeType = 1; this.kids = []; this.dataset = {};
    this.style = {setProperty() {}}; this.classList = {remove(){},add(){},toggle(){}};
  }
  setAttribute(k,v) {this[k] = v}
  append(...kids) {this.kids.push(...kids)}
  replaceChildren(...kids) {this.kids = kids}
  addEventListener(k,v) {this[k] = v}
  get textContent() {return this.kids.map(x=>x.textContent ?? x).join('')}
  set textContent(t) {this.kids=[t]}
  all(){return [this,...this.kids.flatMap(x=>x.all?.() || [])]}
  querySelectorAll(k){return this.all().filter(el=>el.tag===k||'.'+el.className===k)}
  querySelector(k){return this.querySelectorAll(k)[0]}
  focus(){}
}
const base='https://example.test/';
function open(link=base, data={}, overrides={}) {
  const roots={};const el=id=>roots[id]??=new Element(id);
  const env=vm.createContext({console, atob, btoa,TextDecoder,TextEncoder,Date,performance,
    clearTimeout(){}, setTimeout(){}, requestAnimationFrame(){},navigator:{},
    document:{getElementById:el,createElement:x=>new Element(x),createElementNS:(_,x)=>new Element(x),addEventListener(){}},
    location:new URL(link),localStorage:{getItem:k=>data[k],setItem:(k,v)=>data[k]=v,removeItem:k=>delete data[k]},
    window:{addEventListener(){},matchMedia:()=>({matches:true})}});
  Object.assign(env,overrides);
  const run=s=>vm.runInContext(s,env);
  for(const [,src] of fs.readFileSync('public/index.html','utf8').matchAll(/<script src="(js\/[^"]+)"/g))
    vm.runInContext(fs.readFileSync('public/'+src,'utf8'),env,{filename:src});
  const click=(s,id="screen")=>{
    const button=el(id).querySelectorAll("button").find(b=>b.textContent===s);
    assert.ok(button,'missing '+s+' in '+el(id).textContent);return button.click()
  };
  const name=n=>el("sheet").querySelector("input").value=n;
  // Without navigator.share the sheet offers WhatsApp and Copy link.
  const whatsapp=()=>{
    const anchor=el("sheet").querySelector("a");let stopped=false;
    anchor.click({currentTarget:anchor,preventDefault(){stopped=true}});
    return stopped?null:new URL(anchor.href).searchParams.get("text")?.split(" ").pop();
  };
  const share=async (s,n)=>{
    click(s);name(" ");assert.equal(whatsapp(),null);assert.equal(el("toast").textContent,"Enter your name first");
    name(n);const url=whatsapp();
    assert.ok(url.startsWith(base+'#s='));
    let copied;env.navigator.clipboard={writeText:async s=>{copied=s}};
    await click("Copy link","sheet");assert.equal(copied,url);
    return url;
  };
  return {el,run,click,name,share,data,env};
}
(async()=>{
  const a=open();
  assert.doesNotMatch(a.el("screen").textContent,/Riya|demo/);
  assert.match(a.el("screen").textContent,/Start solo/);
  assert.equal(a.run('forPlayer(waitingSet()).friend'),null);
  const invite=await a.share('Add a friend','Shaurya');
  assert.equal(a.run('Object.keys(state.board).length'),0);
  {
    const events={}, data={};
    const browser=()=>open(base,data,{window:{
      matchMedia:()=>({matches:false}),
      addEventListener:(name,callback)=>{events[name]=callback;}
    }});
    const t=browser(), screen=t.el("screen");
    const groups=()=>screen.querySelectorAll(".home-group");
    assert.deepEqual(groups().map(g=>g.querySelector("h2").textContent),["Today"]);
    assert.equal(screen.querySelectorAll(".home-install").length,0);
    assert.equal(screen.querySelectorAll("button").filter(btn=>btn.textContent.startsWith("Add a friend")).length,1);
    t.run('addSteps(10,"Jo",30);state.board.Jo={k:1};save();show("today")');
    const [daily,friends]=groups();
    assert.equal(friends.querySelector("h2").textContent,"With friends");
    assert.doesNotMatch(daily.textContent,/friend|home screen/i);
    const [add,nudge]=friends.querySelectorAll("button");
    assert.match(add.textContent,/^Add a friend/);
    assert.match(nudge.textContent,/^Nudge a friend/);
    assert.notEqual(add.querySelector("path").d,nudge.querySelector("path").d);
    add.click();
    assert.equal(t.el("sheet").querySelector("h2").textContent,"Add a friend");
    t.run("closeSheet()");
    nudge.click();
    assert.equal(t.el("sheet").querySelector("h2").textContent,"Nudge a friend");
    t.run("closeSheet()");
    daily.querySelectorAll("button").find(btn=>btn.querySelector(".plus")).click();
    assert.equal(t.run("state.steps"),12);
    assert.match(groups()[0].textContent,/Done for today/);
    const install=screen.querySelector(".home-install");
    assert.equal(screen.kids.at(-1),install);
    install.click();
    assert.equal(t.el("sheet").querySelector("h2").textContent,"Add to home screen");
    t.run("closeSheet()");
    let removed=false;
    install.remove=()=>{removed=true;};
    t.env.document.querySelectorAll=selector=>selector.includes(".home-install")?[install]:[];
    events.appinstalled();
    assert.ok(removed);
    const next=browser();
    assert.equal(next.el("screen").querySelectorAll(".home-install").length,0);
    events.beforeinstallprompt({preventDefault(){}});
    next.run('show("today")');
    assert.ok(next.el("screen").querySelector(".home-install"));
    assert.ok(browser().el("screen").querySelector(".home-install"));
    assert.equal(open(base,data).el("screen").querySelectorAll(".home-install").length,0);
    console.log("PASS home groups, invite, nudge, habit, installation and standalone mode");
  }
  const b=open(invite);
  assert.match(b.el("screen").textContent,/Shaurya invited you/);
  assert.equal(b.run('forPlayer(waitingSet()).relay'),null);
  const response=await b.share('Share back with Shaurya','Aditi');
  const back=open(response,a.data);
  assert.match(back.el("screen").textContent,/Aditi shared back/);
  for(const [link,data,friend] of [[response,a.data,'Aditi'],[invite,b.data,'Shaurya']]){
    const t=open(link,data);
    assert.equal(t.run('Object.keys(state.board).join()'),friend);
    assert.equal(t.run('state.steps'),0);
    t.run('trailTab="Friends";show("trail")');
    assert.ok(t.el("screen").textContent.includes(friend));
  }
  console.log('PASS first visit, empty name, copy/WhatsApp URLs, invite, share back, board, reload');
  {
  // A synthetic browser can opt in without sharing actual links, notes or IDs.
  const prod="https://ghosted-bay.vercel.app/";
  const submitted=[], requests=[], memory={};
  let time=Date.now();
  const testBrowser=(url=prod)=>open(url,memory,{
    crypto:require("node:crypto"),Date:class extends Date {static now(){return time;}},
    setTimeout(cb){if (cb.name==="flush") return Promise.resolve().then(cb);},
    fetch:async (url,opts)=>{assert.equal(url,"/api/pulse"); requests.push(opts);submitted.push(JSON.parse(opts.body));return {ok:true};}
  });
  const wait=()=>new Promise(resolve=>setImmediate(resolve));
  const first=testBrowser(invite.replace(base,prod));
  await wait();assert.equal(submitted.length,0);
  first.click("Allow counts");await wait();
  assert.equal(requests[0].referrerPolicy,"strict-origin");
  assert.equal(requests[0].mode,"same-origin");
  assert.equal(requests[0].redirect,"error");
  assert.deepEqual(submitted[0].flags,["inviteOpen"]);
  assert.equal(submitted[0].age,0);
  assert(!JSON.stringify(submitted).includes("Shaurya"));
  assert(!JSON.stringify(submitted).includes("#s="));
  first.run('usage.mark("inviteOpen")');await wait();assert.equal(submitted.length,1);
  first.run('runSet=(root,set,done)=>{window.done=done};record=()=>{};start(waitingSet());window.done({completed:false,steps:3})');
  await wait();assert.deepEqual(submitted.at(-1).flags,["inviteOpen","started"]);
  first.run('window.done({completed:true,steps:10})');await wait();
  assert.deepEqual(submitted.at(-1).flags,["finished","firstFinish","inviteOpen","started"]);
  first.run('state.sample=true;usage.mark("coach");state.sample=false');await wait();
  assert.equal(submitted.length,3);
  for(const age of [1,7]){
    time+=86400000*(age===1?1:6);
    testBrowser();await wait();assert.equal(submitted.at(-1).age,age);
    assert.notEqual(submitted.at(-1).token,submitted[0].token);
  }
  const last=testBrowser(); last.run("showSettings()"); last.click("Turn off counts");
  last.run('usage.mark("coach")');await wait();
  assert.equal(submitted.length,5);
  console.log("PASS opt-in, opt-out, private links, partial workouts, deduplication, sample and day 1/7");
  }
  const native=open();native.env.navigator.share=async()=>{throw {name:"AbortError"}};
  native.click('Add a friend');native.name('Riya');
  await native.click("Share","sheet");assert.equal(native.el("sheet").hidden,false);
  let sent,calls=0,release;
  native.env.navigator.share=o=>{sent=o;calls++;return new Promise(r=>release=r)};
  const first=native.click("Share","sheet"), second=native.click("Share","sheet");
  release();await first;await second;
  assert.equal(calls,1);assert.equal(native.el("sheet").hidden,true);
  assert.match(open(sent.url).el("screen").textContent,/Riya invited you/);
  const failure=open();failure.env.navigator.share=async()=>{throw new Error("unavailable")};
  failure.click("Add a friend");failure.name("Sam");await failure.click("Share","sheet");
  assert.equal(failure.el("sheet").hidden,false);assert.match(failure.el("toast").textContent,/WhatsApp or Copy link/);
  console.log('PASS native share, cancellation, double tap, real friend named Riya, failed share');

  // Opening your own invitation must not make you your own friend.
  const own=open(invite,a.data);
  assert.equal(own.run('Object.keys(state.board).includes("Shaurya")'),false);
  assert.match(own.el("toast").textContent,/your own link/);

  // An invitation on its own is not activity.
  const fresh=open(invite);
  assert.equal(fresh.run('Object.keys(state.shared).length'),0);
  assert.equal(fresh.run('BADGES[1][1]()'),false);
  assert.equal(fresh.run('state.sessions.length+state.steps'),0);

  // A second invitation from the same friend replaces the waiting one.
  const twice=open(invite);
  const again=a.run('setLink({from:"Shaurya",moves:[["march",20,13]],invite:true,paced:true,t:0})');
  const newer=open(again,twice.data);
  assert.equal(newer.run('state.inbox.length'),1);

  // Chat apps glue punctuation on; cut-off links say so.
  assert.match(open(invite+").").el("screen").textContent,/Shaurya invited you/);
  for(const bad of ['#s=bad','#s=','#s='+invite.split('=')[1].slice(0,30),'#d=zzz']){
    const t=open(base+bad);
    assert.match(t.el("screen").textContent,/Add a friend/);
    assert.match(t.el("toast").textContent,/incomplete/,bad);
  }

  // A reply forwarded to someone else is just a set, and broken old storage is left alone.
  const third=open(response,{'ghostset.v1':JSON.stringify({name:"Kabir"})});
  assert.doesNotMatch(third.el("screen").textContent,/shared back/);
  const odd=open(base,{'ghostset.v1':JSON.stringify({steps:77,flags:null})});
  assert.equal(odd.run('state.steps'),77);

  // Names: trimmed, invisible characters dropped, emoji never cut in half.
  const n=open();
  assert.equal(n.run('str("  \\u202eAna\\u200b  ",16)'),'Ana');
  assert.equal(n.run('str("abcdefghijklmno😀z",16)'),'abcdefghijklmno😀');
  assert.equal(n.run('str("\\u200b\\u200f",16)'),'');

  // Progress saved by the old version keeps working; the demo friend is set aside.
  const legacy=(extra)=>({'ghostset.v1':JSON.stringify({name:"Sh",steps:90,days:2,shared:{Riya:40,Asha:50},
    rivalry:{Riya:[1,0]},board:{Asha:{k:1,w:"2026-01-05"}},sessions:[{d:"2026-01-05",steps:90,with:"Riya"}],...extra})});
  const old=open(base,legacy());
  assert.equal(old.run('Object.keys(state.shared).join()'),'Asha');
  assert.equal(old.run('state.steps'),90);
  assert.equal(old.run('state.oldDemo.shared'),40);
  const realRiya=open(base,legacy({board:{Riya:{k:2,w:"2026-01-05"}}}));
  assert.equal(realRiya.run('state.shared.Riya'),40);

  // Reviewer sample data cannot be sent out as an invitation.
  const sample=open();sample.run('enterSample();invite()');
  assert.match(sample.el("sheet").textContent,/Sample data is on/);
  console.log('PASS own link, no fake activity, duplicates, broken links, names, old storage, sample mode');
  for(const [code,title] of [
    ['setLink({from:"Lea",moves:[["march",15,10]],t:10})','Lea saved you a spot.'],
    ['setLink({from:"Mia",moves:[["march",15,10]],nudge:"hi"})','Mia nudged you.'],
    ['duelUrl({from:"Adi",move:"march",count:8})','Adi challenged you.']])
    assert.ok(open(a.run(code)).el("screen").textContent.includes(title));
  console.log('PASS older set, nudge, challenge');
  const ch=open();
  const ownChallenge=ch.run('duelUrl({from:"Ada",move:"march",count:8,usual:6})');
  assert.equal(open(ownChallenge,ch.data).run('Object.keys(state.board).length'),0, 'own challenge should not add self');
  assert.equal(open(ownChallenge).run('state.duel.usual'),6);
  const oldDuel=ch.run('baseUrl()+"#d="+encode({n:"Mira",e:"march",c:9,u:7})');
  assert.equal(open(oldDuel).run('state.duel.usual'),7);
  assert.equal(open(invite,a.data).run('linkNote.includes("your own")'),true);
  const legacyOwn=ch.run('baseUrl()+"#s="+encode({n:"Ada",m:[["march",15,10]],u:state.id})');
  assert.equal(open(legacyOwn,ch.data).run('Object.keys(state.board).length'),0);

  // Reopening an earlier invite must not discard the friend's updated activity.
  const updated=b.run('addSteps(12,"Shaurya",30);save(); setLink({from:"Aditi",moves:[["march",15,10]],t:12,pair:"Shaurya",reply:true})');
  const later=open(updated,a.data);
  assert.equal(later.run('state.board.Aditi.k'),1);
  const earlier=open(response,a.data);
  assert.equal(earlier.run('state.board.Aditi.k'),1,'old link reduced days');
  assert.equal(earlier.run('state.shared.Aditi'),12);
  // A forwarded, unplayed invitation cannot establish shared steps or unlock a badge.
  assert.equal(third.run('Object.keys(state.shared).length'),0,'unplayed invitation awarded steps');
  const training=open();
  training.run('state.mine=[["march",15,10]];save()');
  const newFriend=open(await training.share("Add a friend","Kai"));
  assert.equal(newFriend.run('BADGES[1][1]()'),false,'invite awarded a badge');
  // Restore to a fresh browser, with and without completed workouts.
  const restored=open(later.run('restoreLink()'));
  assert.equal(restored.run('state.board.Aditi?.k'),1,'pre-workout restore lost board');
  assert.equal(restored.run('linkNote'),'Friends restored');
  const after=open(b.run('restoreLink()'));
  assert.equal(after.run('state.board.Shaurya?.k'),0,'restore lost friends');
  assert.equal(after.run('state.steps'),12);
  assert.equal(open(b.run('restoreLink()'),after.data).run('state.steps'),12);
  console.log("PASS own and legacy challenges, old activity, unplayed invites and restore");
})().catch(err=>{console.error(err);process.exitCode=1});
