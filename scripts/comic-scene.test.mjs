import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import {__bbiPanelScene as apply, __bbiReadScene, __bbiSceneFacts} from "./comic-wardrobe.mjs";
const first = {panel:"top panel",people:{
  A:{position:"door",action:"standing",at:[0.1,0.2]},
  B:{position:"desk",action:"reading",at:[0.5,0.2]},
  C:{position:"window",action:"waving",at:[0.8,0.8]}},
  pairs:[["B","C","seated in front of"]]};
const make = (...scenePanels) => ({tag:"top panel. bottom panel.",scenePanels,
  visualState:{complete:true,facts:"same room",changes:{}}});
const row = (name, panel="top panel")=>({name,panel,tag:"wide shot\nText: Hello"});
test("three pairs, including unseen participant, without drawing them",()=>{
  const rows=[row("A"),row("B")];
  const state=apply(rows,make(first));
  assert.equal(state.pairs.length,3);
  assert.deepEqual(state.pairs.find(([a,b])=>a==="A"&&b==="C"),["A","C","to the left of and in front of"]);
  assert.match(rows[0].tag,/door, standing, to the left of B\nText: Hello$/);
  assert.doesNotMatch(rows[1].tag,/of C/);
  assert.equal(state.people.C.action,"waving");
});
test("Base order, motion, action end, and immutable earlier frame",()=>{
  const page=make({panel:"bottom panel",people:{A:{position:"sofa",at:[1,1],action:null}}},first);
  const end=apply([],page);
  assert.equal(page.sceneTimeline[0].people.A.action,"standing");
  assert.equal(end.people.A.action,"");
  assert.ok(end.pairs.some(([a,b,s])=>a==="A"&&b==="B"&&s==="to the right of and behind"));
  assert.ok(end.pairs.some(([a,b,s])=>a==="B"&&b==="C"&&s==="seated in front of"));
});
test("cross-page return, closeup, memory, exit and scene reset",()=>{
  const start=apply([],make(first));
  const rows=[row("C","bottom panel"),{...row("A","bottom panel"),tag:"face only"}];
  const page=make({panel:"top panel",nonReality:true,reset:true},{panel:"bottom panel",leave:["B"]});
  const end=apply(rows,page,start);
  assert.match(rows[0].tag,/window, waving/);
  assert.equal(rows[1].tag,"face only");
  assert.equal(end.pairs.length,1);
  assert.equal(end.people.B,undefined);
  assert.equal(start.people.B.action,"reading");
  assert.deepEqual(JSON.parse(page.visualState.facts.split("【末格站位与动作】")[1]),end);
  assert.deepEqual(apply([],make({reset:true}),end),{people:{},pairs:[]});
});
test("partial, legacy and unrelated responses stay independent",()=>{
  const page=make({people:{A:{position:"stairs"},B:{position:"floor"}},pairs:[null,["A","A","invalid"]]});
  page.visualState.complete=false;
  assert.deepEqual(apply([],page).pairs,[["A","B","stairs / floor",true]]);
  assert.equal(page.visualState.facts,"same room");
  assert.equal(apply([],make()),undefined);
});
test("installed response parser forwards scene data into next page and final summary",()=>{
  const code=readFileSync(new URL("../dist/index.js", import.meta.url),"utf8");
  for(const fn of [apply,__bbiSceneFacts]) assert.ok(code.includes(fn.toString()));
  const marker=code.indexOf('AI 返回的 JSON 缺少 images 数组');
  const start=code.lastIndexOf("function ",marker);
  const parser=code.slice(start,code.indexOf("}function ",marker)+1);
  // Discover each dependency from its call site. Minified names may swap roles.
  const ctx={__bbiPanelScene:apply,__bbiSceneFacts,__bbiPanelWardrobe:()=>{},__bbiWithoutWardrobe:x=>x};
  const bind=(pattern,fn=x=>x)=>{
    const name=parser.match(pattern)?.[1];
    assert.ok(name,"missing parser dependency "+pattern);
    assert.ok(!Object.hasOwn(ctx,name),"duplicate dependency "+name);
    ctx[name]=fn;
  };
  bind(/const r=([\w$]+)\(e\);if\(!Array\.isArray\(r\.images\)/,JSON.parse);
  bind(/=([\w$]+)\(g\?[\w$]+\.statePosition/);
  bind(/=([\w$]+)\([\w$]+\.tag\?\?/);
  bind(/=([\w$]+)\([\w$]+\.characters,m/);
  bind(/=([\w$]+)\([\w$]+\.size\?\?/);
  bind(/_sceneSource,([\w$]+),[\w$]+\)/);
  bind(/_sceneSource,[\w$]+,([\w$]+)\)/);
  bind(/&&([\w$]+)\(P,[\w$]+,[\w$]+,t,o\?\.prefix/,()=>[]);
  bind(/const v=([\w$]+)\(r\.visualState/);
  bind(/=([\w$]+)\([\w$]+\.interactions,m\)/,()=>[]);
  bind(/images:h,changes:([\w$]+)\(r\.changes/,()=>[]);
  const parse=runInNewContext("("+parser+")",ctx);
  const images=[make(first),make({panel:"top panel",people:{A:{action:"walking",actionQuote:"开始走路"}}})];
  images.forEach((img,i)=>Object.assign(img,{position:"P"+i,characters:[row("A")]}));
  const result=parse(JSON.stringify({images,visualState:make().visualState}),images.map((x,i)=>({id:x.position,sourceLine:i,text:i?"开始走路":"站在门口"})),1,2,undefined,{});
  assert.match(result.images[1].characters[0].tag,/door, walking/);
  assert.match(result.visualState.facts,/walking/);
  assert.equal(result.images[1].sceneEnd.pairs.length,3);
  const segments=images.map((x,i)=>({id:x.position,sourceLine:i,text:i?"开始走路":"站在门口"}));
  const single=parse(JSON.stringify({images:[images[1]]}),segments,1,1,undefined,
    {sceneSeed:result.images[0].sceneEnd,scenePreviousLine:0});
  assert.equal(JSON.stringify(single.images[0]),JSON.stringify(result.images[1]));
});

const initial = {panel:"top panel",people:{A:{position:"door",action:"standing",at:[.5,.9]},B:{position:"table",action:"seated",at:[.5,.2]}},pairs:[["A","B","behind"]]};
const wrong = {panel:"bottom panel",people:{A:{position:"window",action:"sitting",at:[.5,.1]}},pairs:[["B","A","behind"]]};
test("unsupported reversal is removed from both character prompts and the matching Base section only",()=>{
  const p=make(initial,wrong);
  p.tag="top panel. A behind B. bottom panel. A is sitting in front of B. B behind A.";
  const rows=[{name:"A",panel:"This is the bottom panel.",tag:"sitting, window, in front of B\nText: sitting in front of B",nl:"A is sitting in front of B"},
    {name:"B",panel:"bottom panel",tag:"behind A, seated"}];
  const end=apply(rows,p,undefined,"两人继续聊天。");
  assert.deepEqual(end.pairs,[["A","B","behind"]]);
  assert.equal(rows[0].tag,"standing, door, behind B\nText: sitting in front of B");
  assert.equal(rows[0].nl,"A is standing behind B");
  assert.equal(rows[1].tag,"in front of A, seated, table");
  assert.equal(p.sceneBase,"top panel. A behind B. bottom panel. A is standing behind B. B in front of A.");
  assert.deepEqual(end.people.A.at,[.5,.9]);
});
test("only an anchored move or reset can overturn an established relation",()=>{
  const prior=apply([],make(initial),undefined,"开场");
  const source="甲走到乙前方，在窗边坐下。";
  const delta=structuredClone(wrong);
  delta.people.A.moved=true;
  delta.people.A.moveQuote="错误引用";
  delta.reset=true;
  assert.deepEqual(apply([],make(delta),prior,source),prior);
  delta.reset=false;
  delta.people.A.moveQuote="甲走到乙前方";
  delta.people.A.actionQuote="在窗边坐下";
  const end=apply([],make(delta),prior,source);
  assert.equal(end.people.A.position,"window");
  assert.equal(end.people.A.action,"sitting");
  assert.deepEqual(end.pairs,[["B","A","behind"]]);
  assert.deepEqual(apply([],make({reset:true,frameQuote:"换了场景"}),prior,"换了场景").people,{});
});
test("confirmed snapshots survive batch boundaries, omitted scene rows and reverse order",()=>{
  const page=make(initial);
  const seed=apply([],page,undefined,"开场");
  const parsed=__bbiReadScene(page.visualState.facts+"；下一段");
  assert.deepEqual(parsed,seed);
  const rows=[row("A","bottom panel"),row("B","bottom panel")];
  const end=apply(rows,make(),parsed,"继续聊天");
  assert.match(rows[0].tag,/standing, behind B/);
  assert.match(rows[1].tag,/seated, in front of A/);
  assert.deepEqual(end,seed);
  assert.equal(__bbiReadScene("【末格站位与动作】{bad"),undefined);
});

test("queue direction survives a reverse camera and late interaction pose merge",()=>{
  const p=make({...initial,facing:[["A","B","same"]]},
    {panel:"bottom panel",facing:[["B","A","opposite","乙回头看看钟"]]});
  p.tag="top panel. queue. bottom panel. reverse camera, facing each other.";
  p.interactions=[{panel:"bottom panel",source:"B",target:"A",sourcePose:"face to face, waving",targetPose:"face-to-face"}];
  const rows=[row("A","bottom panel"),row("B","bottom panel")];
  rows[0].tag="wide shot, facing each other\nText: face to face";
  const end=apply(rows,p,undefined,"乙回头看看钟");
  assert.deepEqual(end.facing,[["A","B","same"]]);
  assert.match(p.sceneBase,/reverse camera, facing the same direction/);
  assert.match(rows[0].tag,/facing the same direction.*\nText: face to face$/);
  assert.equal(p.interactions[0].sourcePose,"facing the same direction, waving");
  assert.equal(p.interactions[0].targetPose,"facing the same direction");
  assert.deepEqual(__bbiReadScene(p.visualState.facts).facing,end.facing);
});
test("a sourced turn can change facing without moving, exit clears pair",()=>{
  const seed=apply([],make({...initial,facing:[["A","B","same"]]}),undefined,"排队");
  const end=apply([],make({panel:"top panel",facing:[["B","A","opposite","乙转身面向甲"]]}),seed,"乙转身面向甲");
  assert.deepEqual(end.facing,[["B","A","opposite"]]);
  assert.deepEqual(end.pairs,seed.pairs);
  assert.equal(apply([],make({leave:["A"],frameQuote:"甲离场"}),end,"甲离场").facing,undefined);
});
test("camera alone cannot imply body direction, solo crop does not introduce another person",()=>{
  const start=make(initial);
  start.tag="top panel. camera from behind.";
  assert.equal(apply([row("A"),row("B")],start).facing,undefined);
  const seed=apply([],make({...initial,facing:[["A","B","same"]]}));
  const close={name:"A",panel:"top panel",tag:"headshot, looking back"};
  apply([close],make({panel:"top panel"}),seed,"甲回头");
  assert.equal(close.tag,"headshot, looking back");
});
test("three-person interaction correction stays scoped to its own pair",()=>{
  const p=make({...first,facing:[["A","B","same"],["B","C","opposite"]]});
  p.interactions=[{source:"A",target:"B",sourcePose:"facing each other"},{source:"B",target:"C",sourcePose:"facing each other"}];
  apply([row("A"),row("B"),row("C")],p);
  assert.equal(p.interactions[0].sourcePose,"facing the same direction");
  assert.equal(p.interactions[1].sourcePose,"facing each other");
});
test("legacy panel labels carry an explicit direction across a shot change",()=>{
  const page=make();
  page.tag="top panel. facing the same direction. bottom panel. facing each other.";
  const rows=["top panel","bottom panel"].flatMap(k=>[row("A",k),row("B",k)]);
  assert.deepEqual(apply(rows,page,undefined,"等车").facing,[["A","B","same"]]);
  assert.doesNotMatch(page.sceneBase,/facing each other/);
});
