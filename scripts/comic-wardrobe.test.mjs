// Run from the repository root against the built extension:
// node --test scripts/comic-wardrobe.test.mjs
import {test} from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";

const source = readFileSync("dist/index.js","utf8").replaceAll("import.meta", '({url:"https://example.invalid/index.js"})');
const api = vm.createContext({
  $:()=>{}, window:{}, navigator:{userAgent:"node"}, console, URL, structuredClone,
  AbortController, TextEncoder, TextDecoder, Uint8Array, Blob, crypto, performance,
  setTimeout:()=>0, clearTimeout:()=>{}
});
new vm.Script(source).runInContext(api);
// Discover the minified entry points by stable protocol strings.
const fn = start => {
  const at = source.indexOf(start);
  assert.ok(at >= 0, start);
  return api[source.slice(source.lastIndexOf("function ",at),at+80).match(/^function ([\w$]+)/)[1]];
};
const parse = fn("AI 返回的 JSON 缺少 images 数组");
const render = fn("m.hasTimedAt(I.sourceLine)||b===I.sourceLine");
const serialize = fn("outfit 为款式，wear 为状态");
const points = fn("a=c=>c.stateSourceLine??c.sourceLine");
const serializeRoles = fn("a=o;return Object.fromEntries(a.map(l=>[l,{...s[l],outfit:");
const assemble = fn('m=v&&l.nai.comicAnalysisMode==="fast";if(v)');
const archive = fn("if(f&&_saved)return true");
const read = fn("includeLocks===!1?void 0:c,f=");
const segments = [{id:"P1",text:"小林摘下围巾。小周系上领带。她卷起袖口。",sourceLine:0},
  {id:"P2",text:"她重新戴上围巾。小周笑了。",sourceLine:1}];
const current = {"小林":{outfit:"red scarf; blue shirt; black jeans",wear:{
  "red scarf":{id:"w1"},"blue shirt":{id:"w2",state:"buttoned",locked:true},"black jeans":{id:"w3"}}},
  "小周":{outfit:"brown coat; gray tie",wear:{"brown coat":{id:"w1"},"gray tie":{id:"w2",off:true}}}};
const panels = ["This is the upper right panel.","This is the upper left panel.","This is the bottom panel."];
function pages() {
  const images = segments.map(s=>({position:s.id,tag:"comic, 3 panels, "+panels.map((p,i)=>p+(i===1?" Face close-up.":" Full body.")).join(" "),
    characters:panels.map((panel,i)=>({name:"小林",panel,tag:"girl, "+(i===1?"face only":"full body, white dress")+"\nText: 你好",
      clothing:i===1?[]:[{id:"w1"},{id:"w2"},{id:"w3"}]})),
    visualState:{complete:true,facts:"小林在窗边。",changes:{}}}));
  images[0].characters[0].wardrobeAfter={quote:"摘下围巾",wear:{w1:{off:true}}};
  images[0].characters[2].wardrobeAfter={quote:"卷起袖口",wear:{w2:{state:"rolled sleeves"}}};
  images[1].characters[2].wardrobeAfter={quote:"重新戴上围巾",wear:{w1:{off:false}}};
  return images;
}
function plan(images=pages(),mode="floor",extra={},locks={},fastLook=true,story=segments) {
  const job=parse(JSON.stringify({images,changes:[], ...extra}),story,1,2,undefined,{fastLook,wardrobeMode:mode});
  const field=k=>Object.fromEntries(Object.entries(current).map(([n,r])=>[n,r[k]]));
  render(job,[],undefined,new Set,field("outfit"),true,true,locks,true,field("wear"),{});
  return job;
}
for (const mode of ["floor","classic"]) test(mode+" starts from the archive and changes only after a panel",()=>{
  const images=pages();
  images[0].characters[0].wear={w2:{off:true}};
  images[0].characters[0].clothing[1].state="wrong";
  images[0].characters.reverse();
  const job=plan(images,mode);
  const tags=job.images.flatMap(p=>p.characters.map(c=>c.tag));
  assert.match(tags[0],/red scarf, blue shirt buttoned, black jeans\nText: 你好/);
  assert.doesNotMatch(tags.join(" "),/white dress|wrong|wardrobeAfter|wardrobeSeed/);
  assert.doesNotMatch(tags[1],/scarf|shirt|jeans/);
  assert.doesNotMatch(tags.slice(2).join(" "),/scarf/);
  assert.match(tags[2],/shirt buttoned/);
  assert.match(tags[3],/shirt rolled sleeves/);
  assert.equal(job.images[1].visualState.changes["小林"].wear["red scarf"].off,false);
});
test("IDs are local to each role, a hidden frame is not an outfit edit",()=>{
  const images=pages();
  images[0].characters[1].clothingHidden="occluded";
  images[0].characters.push({name:"小周",panel:panels[0],tag:"full body",clothing:["w1","w2"],wardrobeAfter:{quote:"系上领带",wear:{w2:{off:false}}}});
  images[0].characters.push({name:"小周",panel:panels[2],tag:"full body",clothing:["w1","w2"]});
  const result=plan(images).images[0];
  const tags=result.characters.filter(c=>c.name==="小周").map(c=>c.tag);
  assert.match(tags[0],/brown coat/);
  assert.doesNotMatch(tags[0],/tie|red scarf/);
  assert.match(tags[1],/gray tie/);
  assert.equal(result.visualState.changes["小周"].wear["gray tie"].off,false);
});
test("the last event wins over duplicate predictions and a cropped last view",()=>{
  const images=pages();
  const last=images[1];
  last.characters[2].clothingHidden="occluded";
  last.visualState.changes={"小林":{hair:"ponytail",wear:{w1:{off:true}},outfit:"white dress"}};
  const job=plan(images,"floor",{visualState:{complete:true,facts:"end",changes:{"小林":{outfit:"white dress"}}}});
  const lastChanges=job.images[1].visualState.changes["小林"];
  assert.equal(lastChanges.wear["red scarf"].off,false);
  assert.equal(lastChanges.hair,"ponytail");
  assert.equal(job.visualState?.changes?.["小林"]?.outfit,undefined);
  assert.doesNotMatch(job.images[1].characters[2].tag,/scarf|jeans|shirt/);
});
test("same paragraph pages cannot reset sleeves",()=>{
  const images=pages();
  images[1].position="P1";
  delete images[1].characters[2].wardrobeAfter;
  assert.match(plan(images).images[1].characters[0].tag,/shirt rolled sleeves/);
});
test("quote must occur in available source and never in a future page",()=>{
  const images=pages();
  images[0].characters[0].wardrobeAfter.quote="她重新戴上围巾";
  assert.throws(()=>plan(images),/quote/);
});
test("a new garment enters only after a quoted change and cannot replace a locked design",()=>{
  const images=pages();
  images[0].characters[0].wardrobeAfter={quote:"换了白衬衫",wardrobeEdits:{new1:{kind:"replace",from:["w2"],text:"white shirt",slot:"上装"}}};
  images[0].characters[1].clothing=[];
  const tags=plan(images,"floor",{}, {},true,[{...segments[0],text:"小林换了白衬衫。她卷起袖口。"},segments[1]]).images[0].characters.map(c=>c.tag);
  assert.doesNotMatch(tags.join(" "),/white shirt/);
  assert.match(tags[2],/blue shirt/);
  images[0].characters[0].wardrobeAfter={quote:"换上绿围巾",wardrobeEdits:{new1:{kind:"replace",from:["w1"],text:"green scarf",slot:"颈饰"}}};
  delete images[1].characters[2].wardrobeAfter;
  const job=plan(images,"floor",{}, {},true,[{...segments[0],text:"小林换上绿围巾。她卷起袖口。"},segments[1]]);
  assert.match(job.images[0].characters[0].tag,/red scarf/);
  assert.match(job.images[0].characters[2].tag,/green scarf/);
  assert.match(job.images[1].characters[0].tag,/green scarf/);
});
test("no event, invalid visible IDs, scene slots and a role lock cannot change the register",()=>{
  const images=pages().slice(0,1);
  for(const c of images[0].characters){delete c.wardrobeAfter;c.clothing=[{id:"wbad"}];}
  images[0].characters.push({name:"memory_scene_1",panel:panels[1],tag:"blue coat",wardrobeAfter:{quote:"unknown",wear:{w1:{off:true}}}});
  const job=plan(images,"floor",{},{"小林":current["小林"].outfit},false);
  assert.match(job.images[0].characters[0].tag,/red scarf/);
  assert.match(job.images[0].characters.at(-1).tag,/blue shirt buttoned/);
  assert.match(job.images[0].characters.at(-1).tag,/black jeans/);
  assert.equal(job.images[0].visualState.changes.memory_scene_1,undefined);
});
test("no image keeps the fallback protocol, illustration tags stay untouched",()=>{
  const response={images:[],changes:[],visualState:{facts:"done",complete:true,changes:{"小林":{wear:{w1:{off:true}}}}}};
  const job=parse(JSON.stringify(response),segments,0,1,undefined,{fastLook:true,wardrobeMode:"floor"});
  assert.equal(job.visualState.changes["小林"].wear.w1.off,true);
  const ill=parse(JSON.stringify({images:[{position:"P1",tag:"white dress",characters:[]}],changes:[]}),segments,0,1);
  assert.equal(ill.images[0].tag,"white dress");
  assert.equal(ill.images[0].wardrobePage,undefined);
});
test("the actual sub-API prompt contains all roles, locks, current IDs, and no direct-tag floor bypass",async()=>{
  const options=vm.runInContext("_.autoTag",api);
  const settings=vm.runInContext("_",api);
  settings.defaultBackend="nai";
  settings.nai.model="nai-diffusion-5";settings.nai.comicMode=true;
  const profile={naiCharPrompts:true,nl:false,lockedSize:"portrait"};
  const cfg={backend:"nai",nai:{...settings.nai,comicAnalysisMode:"fast"},profile};
  const mock={name1:"You", name2:"Novel",chat:[{name:"Novel",mes:segments[0].text}]};
  api.window.SillyTavern={getContext:()=>mock};
  const list=serialize({changes:serializeRoles(current,[],"小林")},true);
  assert.match(list,/小周/);
  assert.match(list,/"locked":\["w2"\]/);
  assert.match(serialize({changes:{A:{outfit:""}}},true),/"outfit":\{\}/);
  for(const mode of ["select-scenes","fixed-markers"]){
    const msgs=await assemble(mock,0,options,null,{segments,promptText:"正文"},"【角色固定外貌库】小林",list,profile,cfg,mode);
    const combined=msgs.map(m=>m.content).join("\n");
    assert.match(combined,/逐格穿搭协议 W1/);
    assert.match(combined,/wardrobeAfter/);
    assert.doesNotMatch(combined,/衣着直接写入每格|穿搭已由独立任务维护|无需返回衣物编号/);
    assert.ok(msgs.at(-1).content.includes(list));
  }
  assert.equal(options.wardrobeMode,"floor");
});
test("round trip through real floor checkpoints, including late and early fallback",async()=>{
  api.document={querySelector:()=>null};
  const body=segments.map(s=>s.text).join("\n");
  const message={name:"Novel",mes:body};
  const mock={chat:[message],chatMetadata:{},saveChat:async()=>{},getCurrentChatId:()=>"test"};
  api.window.SillyTavern={getContext:()=>mock};
  const basis=read(mock.chat,0,[]).basis;
  const data=points(body,[],plan().images);
  const fallback={point:{...data.at(-1),changes:{"小林":{outfit:"wrong coat"}}},signal:new AbortController().signal};
  const save=(p,job)=>archive(0,"test",message,null,[],basis,p,undefined,undefined,undefined,undefined,job);
  for(const late of [false,true]){
    delete message.extra;
    if(!late)assert.ok(await save([],fallback));
    assert.ok(await save(data));
    if(late)assert.ok(await save([],fallback));
    const record=read(mock.chat,1,[]).changes["小林"];
    assert.equal(record.outfit,undefined);
    assert.equal(record.wear["red scarf"].off,false);
    assert.equal(record.wear["blue shirt"].state,"rolled sleeves");
  }
});
test("cannot reuse an earlier page as evidence for an event",()=>{
  const images=pages();
  images[1].characters[2].wardrobeAfter={quote:"摘下围巾",wear:{w1:{off:true}}};
  assert.throws(()=>plan(images),/quote/);
});
test("a first confirmed garment is registered and inherited across a cut",()=>{
  const images=pages();
  images[0].characters.push({name:"小陈",tag:"full body",panel:panels[0],
    wardrobeEdits:{new1:{kind:"add",slot:"外搭",text:"navy coat",quote:"小陈穿着深蓝大衣"}},clothing:["new1"]});
  images[1].characters.push({name:"小陈",tag:"full body",panel:panels[0],clothing:["new1"]});
  const job=plan(images,"classic",{},{},true,[{...segments[0],text:"小陈穿着深蓝大衣。"+segments[0].text},segments[1]]);
  for(const page of job.images)
    assert.match(page.characters.find(c=>c.name==="小陈").tag,/navy coat/);
  assert.match(job.images[0].visualState.changes["小陈"].outfit,/navy coat/);
});

const buildBase = fn('__bbiBaseDialogue=');
for(const comicDialogue of [true,false]) for(const comicColorMode of ["color","monochrome"]){
  test("comic base calls quality builder, dialogue="+comicDialogue+", "+comicColorMode,()=>{
    const output=buildBase({model:"nai-diffusion-5",comicMode:true,comicDialogue,comicColorMode,
      qualityTags:"high quality, no text",activeArtistId:"demo",
      artistPresets:[{id:"demo",prompt:"test style",quality:""}]},
      "comic, full color, park, Text: 早安");
    assert.match(output,/test style, /);
    assert.match(output,/high quality/);
    assert.equal(output.includes("no text"),!comicDialogue);
    assert.equal(output.includes("\nText: 早安"),comicDialogue);
    assert.equal(output.includes("monochrome"),comicColorMode==="monochrome");
    assert.equal(output.includes("full color"),comicColorMode==="color");
  });
}

const trio=["林","周","叶"];
function group(){
  return {
    position:"P1", cast:[...trio],
    tag:"comic, 2girls, 1boy, 3 panels, "+panels.map((p,i)=>p+(i===1?" Face close-up.":" Group shot.")).join(" "),
    characters:panels.flatMap((panel,i)=>(i===1?["林"]:trio).map(name=>({panel,name,tag:"person, short blue hair, round glasses, yellow hairpin, smiling\nText: 好"}))),
    visualState:{complete:true,facts:"三人在公园",changes:{}}
  };
}
function readPage(images,priorFacts){
  return parse(JSON.stringify({images,changes:[]}),segments,1,2,undefined,{fastLook:true,wardrobeMode:"floor",priorFacts});
}
function drawGroup(images,fields,wardrobe={},wear={},locks={}){
  const result=readPage(images);
  const entries=trio.map(name=>({name,source:"user",history:[],fields:fields[name]??{}}));
  render(result,entries,undefined,new Set,wardrobe,true,true,{},true,wear,locks);
  return result.images;
}
test("three distinct people survive a portrait cut and a return to the group",()=>{
  const page=group();
  const [img]=drawGroup([page],{林:{hair:"long brown hair, low ponytail",extra:"black glasses, red hairpin"}});
  assert.deepEqual(Array.from(img.characters,c=>c.name),["林","周","叶","林","林","周","叶"]);
  for(const c of img.characters.filter(c=>c.name==="林")){
    assert.match(c.tag,/long brown hair, low ponytail/);
    assert.match(c.tag,/black glasses/);
    assert.match(c.tag,/red hairpin/);
    assert.doesNotMatch(c.tag,/blue hair|round glasses|yellow hairpin/);
    assert.ok(c.tag.endsWith("Text: 好"));
  }
  assert.match(img.visualState.facts,/【在场】/);
});
test("a wide frame can omit a distant person for the entire page, even when Base copied cast",()=>{
  const page=group();
  page.characters=page.characters.filter(c=>c.name!=="叶");
  page.tag=page.tag.replaceAll("Group shot","Wide shot");
  const [img]=readPage([page]).images;
  assert.match(img.visualState.facts,/【在场】\["林","周","叶"\]/);
  assert.doesNotMatch(img.tag,/2girls|1boy/);
  assert.match(img.tag,/3 panels, This is the upper right panel/);
  assert.ok(img.characters.every(c=>c.name!=="叶"));
});
test("visible participant needs a real row; a decoration is not a substitute",()=>{
  const page=group();
  page.characters.pop();
  page.characters.push({name:"reaction_head_1",panel:panels[2],tag:"small face"});
  page.presence=[{panel:panels[2],visible:trio}];
  assert.throws(()=>readPage([page]),/取景内缺少人物条目 叶/);
  page.presence[0]={panel:panels[2],visible:["林","周"],offscreen:["叶"]};
  assert.equal(readPage([page]).images.length,1);
});
test("keep correct headcounts, or omit only incorrect count tokens; don't change dialogue or crowds",()=>{
  const rows=[{name:"林"},{name:"林"},{name:"周"},{name:"sfx_1"}];
  assert.equal(api.__bbiFrameCount("comic, 2girls, 4 panels",rows),"comic, 2girls, 4 panels");
  assert.equal(api.__bbiFrameCount("comic, 2girls, 1boy, 4 panels\nText: 2girls",rows),"comic, 4 panels\nText: 2girls");
  assert.equal(api.__bbiFrameCount("comic, 5 girls, crowd",rows),"comic, 5 girls, crowd");
});
test("interaction needs both named people in that panel, even in a tight crop",()=>{
  const p=group();
  p.interactions=[{source:"林",target:"叶",panel:panels[1],action:"handshake"}];
  assert.throws(()=>readPage([p]),/缺少人物条目 叶/);
  p.characters.push({name:"叶",panel:panels[1],tag:"hands only"});
  const [img]=drawGroup([p],{叶:{hair:"brown hair",extra:"silver glasses"}});
  const hand=img.characters.find(c=>c.name==="叶"&&c.tag.includes("hands only"));
  assert.match(hand.tag,/target#handshake/);
  assert.doesNotMatch(hand.tag,/hair|glasses/);
});
test("same scene retains cast across responses, quoted departure updates roster",()=>{
  const p=group(), q=group();
  q.position="P2";q.cast.pop();q.characters=q.characters.filter(c=>c.name!=="叶");
  q.tag=q.tag.replace("2girls","1girl");
  const facts=readPage([p]).images[0].visualState.facts;
  assert.match(readPage([q],facts).images[0].visualState.facts,/【在场】.*叶/);
  assert.match(readPage([p,q]).images[1].visualState.facts,/【在场】.*叶/);
  p.presence=[{panel:panels[2],leave:["叶"],quote:"叶离开公园"}];
  assert.throws(()=>readPage([p,q]),/出入缺少原文/);
  const story=[{...segments[0],text:"叶离开公园"},segments[1]];
  const job=parse(JSON.stringify({images:[p,q],changes:[]}),story,1,2,undefined,{fastLook:true,wardrobeMode:"floor"});
  assert.doesNotMatch(job.images[1].visualState.facts.split("【在场】").at(-1),/叶/);
});
test("hair event applies on next frame, including over page breaks, and respects lock",()=>{
  const p=group(), q=group();q.position="P2";
  const event={hair:"long brown hair, low ponytail",quote:"小林摘下围巾"};
  p.characters[0].appearanceAfter=event;
  const fields={林:{hair:"loose brown hair"}};
  const imgs=drawGroup([p,q],fields);
  assert.match(imgs[0].characters[0].tag,/loose brown hair/);
  assert.match(imgs[0].characters[3].tag,/low ponytail/);
  assert.match(imgs[1].characters[0].tag,/low ponytail/);
  assert.equal(imgs[0].visualState.changes.林.hair,event.hair);
  const [locked]=drawGroup([p],fields,{},{},{林:{hair:"braided brown hair"}});
  assert.match(locked.characters[3].tag,/braided brown hair/);
  assert.doesNotMatch(locked.characters[3].tag,/low ponytail/);
  assert.equal(locked.visualState.changes.林?.hair,undefined);
  event.quote="不存在的句子";
  assert.throws(()=>readPage([p]),/外貌改变缺少/);
});
test("numbered glasses and headwear survive a close-up, removed items stay off",()=>{
  const p=group();
  const [img]=drawGroup([p],{林:{extra:"round glasses, yellow hairpin"}},{林:"silver glasses; red hairpin"},{林:{"silver glasses":{id:"w1",off:true},"red hairpin":{id:"w2"}}});
  const c=img.characters[3];
  assert.doesNotMatch(c.tag,/glasses|yellow hairpin/);
  assert.match(c.tag,/red hairpin/);
});
test("page-end guesses cannot reset a W2 profile, and extra removal takes effect after the action",()=>{
  const p=group();
  p.visualState.changes={林:{hair:"pink hair",extra:"brown glasses"}};
  p.characters[0].appearanceAfter={quote:"小林摘下围巾",extra:"red hairpin"};
  const [img]=drawGroup([p],{林:{hair:"black hair",extra:"red hairpin, black glasses"}});
  assert.match(img.characters[0].tag,/black glasses/);
  assert.doesNotMatch(img.characters[3].tag,/glasses/);
  assert.match(img.characters[3].tag,/red hairpin/);
  assert.equal(img.visualState.changes.林.extra,"red hairpin");
  assert.equal(img.visualState.changes.林.hair,undefined);
});
test("retry feedback contains the failing panel only once",()=>{
  const messages=[{role:"user",content:"正文"}];
  for(let i=0;i<2;i++)api.__bbiCorrection(messages,new Error("漫画第1页 · 漏画在场角色 叶"));
  assert.equal(messages[0].content.split("漏画在场角色").length,2);
  assert.ok(messages[0].content.startsWith("正文"));
});

function missingPerson(position) {
  const page={...group(),position};
  page.characters.pop();
  page.presence=[{panel:panels[2],visible:trio}];
  return page;
}

async function repairRun(images,respond,controller=new AbortController()) {
  const requests=[];
  let plan;
  await api.__bbiPages(async (messages,validate)=>{
    if(!messages.length)return validate(JSON.stringify({images,changes:[]}));
    const issue=JSON.parse(messages[1].content);
    requests.push(issue);
    validate(await respond(issue));
  },[],controller.signal,(raw,skip)=>{
    plan=parse(raw,segments,images.length,images.length,undefined,{wardrobeMode:"floor"},skip);
  },"test");
  return {requests,plan};
}

test("repair sends only the failed page, keeps valid neighbors and ignores returned global changes",async()=>{
  const first={...group(),tag:"first_unique, "+group().tag};
  const last={...group(),position:"P2",tag:"last_unique, "+group().tag};
  const fixed={...group(),position:"P2",tag:"fixed, "+group().tag};
  const {requests,plan}=await repairRun([first,missingPerson("P2"),last],
    ()=>JSON.stringify({images:[fixed],changes:[{name:"unwanted"}]}));
  assert.equal(requests.length,1);
  assert.equal(requests[0].pageNumber,2);
  assert.match(requests[0].problem,/缺少人物条目 叶/);
  assert.deepEqual(requests[0].page,missingPerson("P2"));
  assert.doesNotMatch(JSON.stringify(requests),/first_unique|last_unique/);
  assert.equal(requests[0].source[0].id,"P2");
  assert.equal(plan.changes.length,0);
  assert.match(plan.images[0].tag,/first_unique/);
  assert.match(plan.images[1].tag,/fixed/);
  assert.match(plan.images[2].tag,/last_unique/);
});

test("failed recheck skips just one page even at minimum count and repairs the next independently",async()=>{
  const {requests,plan}=await repairRun([missingPerson("P1"),group(),missingPerson("P2")],
    issue=>JSON.stringify({images:[issue.pageNumber===1?{position:"P1",tag:"incomplete"}:{...group(),position:"P2"}]}));
  assert.deepEqual(requests.map(i=>i.pageNumber),[1,3]);
  assert.deepEqual(Array.from(plan.images,img=>img.position),["P1","P2"]);
});

test("network, invalid JSON, wrong position and extra pages cannot displace a valid page",async()=>{
  for(const respond of [()=>{throw Error("offline")},()=>"bad json",()=>JSON.stringify({images:[group()]}),
    ()=>JSON.stringify({images:[group(),group()]})]){
    const {plan,requests}=await repairRun([group(),missingPerson("P2")],respond);
    assert.equal(requests.length,1);
    assert.equal(plan.images.length,1);
    assert.equal(plan.images[0].position,"P1");
  }
});

test("all failed pages stop the outer retry loop and abort stays an abort",async()=>{
  await assert.rejects(repairRun([missingPerson("P1")],()=>"{}"),err=>err.bbiTerminal===true);
  const controller=new AbortController();
  await assert.rejects(repairRun([group(),missingPerson("P2")],()=>{controller.abort();return "{}"},controller),{name:"AbortError"});
});

test("progressive batch preserves started pages and keeps jobs after a bad marker",async()=>{
  const saved={};
  const mock=(name,value)=>{saved[name]=api[name];api[name]=value};
  const jobs=[1,2,3].map(id=>({id,ordinal:id,controller:new AbortController(),createdAt:0}));
  const groups=jobs.map(({id})=>({jobId:id,markerId:"M"+id,positions:["P"+id]}));
  const target={segments:jobs.map(({id})=>({id:"P"+id,sourceLine:id,text:"小林笑了。"}))};
  const batch={groups,target,owners:new Map(groups.map(g=>[g.positions[0],g.jobId])),
    markerTargets:new Map(groups.map(g=>[g.markerId,{position:g.positions[0],positions:g.positions}]))};
  const state={controller:new AbortController(),channel:{},profile:{mode:"comic-v2"},
    options:{streamProgressivePages:true,wardrobeMode:"floor"},continuity:{confirmed:()=>[]},
    core:{hasEarlierAnalysesPending:()=>false}};
  const raw=JSON.stringify({changes:[],images:[{...group(),position:"M1"},missingPerson("M2"),{...group(),position:"M3"}]});
  const started=[];
  try {
    for(const name of ["ft","su","Pt","ia"])mock(name,()=>false);
    mock("st",()=>true);
    mock("g1",()=>batch);
    mock("K1",async()=>({messages:[]}));
    mock("Jl",(_,plan)=>plan);
    mock("Zd",(_,image)=>({image}));
    mock("Kl",(_,job)=>started.push(job.id));
    mock("ka",async()=>{});
    for(const ok of [true,false]){
      started.length=0;
      mock("tu",async(_,messages,signal,validate,label,stream)=>{
        if(!messages.length){stream(raw);validate(raw);return}
        assert.deepEqual(started,[1]);
        const issue=JSON.parse(messages[1].content);
        assert.equal(issue.requiredPosition,"M2");
        validate(JSON.stringify({images:[ok?{...group(),position:"M2"}:issue.page]}));
      });
      const result=await api.iO(state,jobs,()=>{});
      assert.deepEqual(started,ok?[1,2,3]:[1,3]);
      assert.equal(result[0].image.position,"P1");
      assert.equal(!!result[1].bbiFailed,!ok);
      assert.equal(result[2].image.position,"P3");
    }
  }finally{Object.assign(api,saved)}
});
