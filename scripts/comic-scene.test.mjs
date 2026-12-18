import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import {__bbiPanelScene as apply, __bbiSceneFacts} from "./comic-wardrobe.mjs";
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
  const ctx={__bbiPanelScene:apply,__bbiSceneFacts, __bbiPanelWardrobe:()=>{},__bbiWithoutWardrobe:x=>x,
    j2:JSON.parse, W2:x=>x,ti:x=>x,F2:x=>x,wf:x=>x,la:x=>x,xf:x=>x,U2:()=>[],Tb:x=>x,q2:()=>[],K2:()=>[]};
  const parse=runInNewContext("("+parser+")",ctx);
  const images=[make(first),make({panel:"top panel",people:{A:{action:"walking"}}})];
  images.forEach((img,i)=>Object.assign(img,{position:"P"+i,characters:[row("A")]}));
  const result=parse(JSON.stringify({images,visualState:make().visualState}),images.map((x,i)=>({id:x.position,sourceLine:i,text:"test"})),1,2,undefined,{});
  assert.match(result.images[1].characters[0].tag,/door, walking/);
  assert.match(result.visualState.facts,/walking/);
  assert.equal(result.images[1].sceneEnd.pairs.length,3);
});
