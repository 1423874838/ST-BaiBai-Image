import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createChatu8} from './chatu8.mjs';

const ctx={extensionSettings:{},name1:"Alex",name2:"Kai",chat:[{mes:"昨天",is_user:true},{mes:"今天"}]};
const api=createChatu8(()=>ctx);
const segments=[{id:"P1",sourceLine:0,text:"天空放晴"},{id:"P2",sourceLine:3,text:"走到车站"}];
const preset={example:{entries:[
  {role:"system",content:"{{//comment}}style"},
  {role:"assistant",content:"disabled",enabled:false},
  {role:"user",content:"{{char}} / {{正文}} / {{上下文}}",triggerMode:"trigger",triggerWords:"天空,海",andTriggerWords:"车站"},
  {role:"assistant",content:"skip",triggerMode:"trigger",triggerWords:"晴",andTriggerWords:"落雪"}
]}};
test("chatu8: named profiles, old history, and safe import",()=>{
  assert.equal(api.parse({test_context_profiles:preset})[0].name,"example");
  assert.equal(api.parse({entries:preset.example.entries})[0].entries.length,4);
  assert.equal(api.parse({history:[{user:"a",assistant:"b"}]})[0].entries[1].role,"assistant");
  assert.throws(()=>api.parse({secret:{api_key:"never import"}}),/上下文预设/);
  assert.ok(!JSON.stringify(api.parse({a:{...preset.example,api_key:"SECRET"}})).includes("SECRET"));
});
test("chatu8: only enabled and triggered messages, no extra body or prompt",async()=>{
  ctx.extensionSettings.bbiChatu8Contexts={profiles:api.parse(preset),index:0,enabled:true};
  assert.deepEqual(await api.messages(ctx,1,{},segments,()=>assert.fail("unused world info"),""),[
    {role:"system",content:"style"},{role:"user",content:"Kai / 天空放晴\n走到车站 / Alex: 昨天"}]);
  assert.throws(()=>api.compose({entries:[]},{}),/没有命中/);
  ctx.extensionSettings.bbiChatu8Contexts.enabled=false;
  assert.equal(api.active(),false);
});
test("chatu8: user variables remain request-local",()=>{
  const p=api.parse([{content:"{{setvar::x::a}}{@getvar::x@}"}])[0];
  assert.equal(api.compose(p,{},ctx)[0].content,"a");
  assert.equal(ctx.chatMetadata,undefined);
});
test("chatu8: XML wrapper, multiple anchors, empty tags, thought exclusion",()=>{
  const r=api.plan('<think>image###wrong###</think><images><image><imgthink>regex:车站</imgthink>image### train ###</image><image><regex>天空</regex>image### sky ###</image></images>',segments,2);
  assert.deepEqual(r.images.map(x=>[x.position,x.tag]),[["P2","train"],["P1","sky"]]);
  assert.throws(()=>api.plan('image### ###',segments,1),/没有可用/);
  assert.equal(api.plan('no images',segments,1),null);
});
test("chatu8: structured composition and character centers",()=>{
  const x=api.image("size: 1216x832;\nartist: ink;\nScene Composition:\n  （总景）\nbeach;\nCharacter 1 Prompt: man, coat | centers: 0.35, 0.55;\nCharacter 1 UC: hat;\nCharacter 2 Prompt: woman;\nUC: fog;");
  assert.equal(x.tag,"ink, beach");
  assert.equal(x.size,"landscape");
  assert.equal(x.characters[0].tag,"man, coat");
  assert.deepEqual(x.characters[0].center,{x:.35,y:.55});
  assert.equal(x.characters[0].negative,"hat");
  assert.equal(x.characters[1].tag,"woman");
  assert.equal(x.negative,"fog");
});
test("chatu8: fixed stream segments and no cross-job replacement",()=>{
  const markers=new Map([["M1",{position:"P1"}],["M2",{position:"P2"}]]);
  assert.deepEqual(api.plan("image###a###image###b###",segments,2,markers).images.map(x=>x.sourceLine),[0,3]);
  assert.throws(()=>api.plan("image###a###",segments,2,markers),/配图位置/);
});
test("chatu8: installed bundle and prompt isolation hooks",()=>{
  const js=readFileSync(new URL("../dist/index.js",import.meta.url),"utf8");
  assert.ok(js.includes(createChatu8.toString()));
  assert.ok(js.includes("if(__chat8.active())return __chat8.messages("));
  assert.ok(js.includes("ref:__chat8.mount"));
});
