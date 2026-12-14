// Additional checks for the side API. No story, character names or chat-specific settings.
export const continuityRules = [
  '【W2 外貌与在场核验｜沿用 W1 的衣物时间顺序】',
  '【逐格取景优先】关于谁出镜，本协议优先于漫画页规范、分镜风格和生图附加规则里的全员出镜要求。cast 是首格现实场景的在场记录，包含暂时画外者；不是本页的绘图名单。依照正文和上一页【在场】维护出入，转场用 sceneQuote 逐字引用正文并重列 cast。Base 人数只按本页真正出镜的真实角色去重，不计气泡、头像、文字槽或只在镜外的角色。',
  '逐格按实际构图判断：视角朝向、镜头边界、人物站位、与主体之间的距离和遮挡。靠近主体且被同一镜头覆盖、或构图中可见地参与当前动作的人，即使本格没有台词或没被点名，也要有本人条目。远处落在画框外，或被构图完全裁掉、遮住的角色，可整格乃至整页不出镜；不能只凭「全景」「中景」「同场」强制塞进所有人。下格重新拍到才恢复条目，两次入镜之间仍沿用其位置和状态。',
  '每个分格在 presence 中用 panel 对应 Base，visible 列出该格可见的真实角色，与该格 characters 一致；局部可见也列入 visible，只写实际看得见的部位、位置和来向。不拍到的人可填 offscreen，不写入 characters、人数或空间坐标。enter 表示本格入场、leave 表示本格结束后离场；两者须附本项 quote 逐字引用本格原文。裁切或遮挡不是离场。',
  '如果本格实际画到了两人的同一动作或接触，在 images[].interactions 写 {panel,source,target,action}，两人各有该格本人条目。若镜头只独立拍一人的眼神或表情，另一方完全在画外，则不为她补人物条目，也不把未拍到的动作写入本格 interactions。例：甲在桌边与乙说话，乙正和丙一起抬箱子；同框且拍到箱子的受力动作时应交代丙，若两个分格分别只拍甲与乙的脸，丙可不出镜，但其状态仍应连续。不要把别人的手、肩、衣袖画到主体身上。',
  '角色固定外貌库、当前造型和锁定记录同时核对。头部可见时保持发色、长度、刘海、扎法、发束位置、眼镜框型和头饰。手部等特写不写画外头脸。已编号的眼镜、发带、发卡等仍用 clothing 和 wardrobeAfter.wear。摘下、戴回均按本人编号记录，不能在 extra 另写相反状态。',
  '发型或未编号标志特征发生实际变化，仅在动作格的本人条目写 appearanceAfter，如 {"quote":"她扎起马尾","hair":"long brown hair, low ponytail, straight bangs"}。hair 或 extra 分别写该字段变化后的完整英文短语，原有未变细节仍保留，清空标志特征用 extra:""。下一格生效。没有原文变化省略，不把暂时变化写进永久档案或页尾另一个版本。'
].join('\n');

function __bbiDecoration(name) {
  return /^(?:memory_scene|chibi_scene|imagined_scene|imagination_scene|reaction_head|sfx|narration|offscreen|thought_scene|bubble_scene|chibi)_/i.test(name);
}

function __bbiLastCast(facts) {
  const matches = [...String(facts ?? "").matchAll(/【在场】(\[[^\n\]]*\])/g)];
  if (!matches.length) return;
  try {
    const names = JSON.parse(matches.at(-1)[1]);
    if (Array.isArray(names) && names.every(n=>typeof n==="string")) return names;
  } catch {}
}

// Validate while the caller can still retry. Never fabricate a missing person's
// pose, dialogue or identity. A cast list includes people outside the crop.
function __bbiAuditPage(rows, page, source, previous, index) {
  const fail = reason => { throw new Error("漫画第"+(index+1)+"页 · "+reason); };
  const key = x => String(x ?? "").trim().toLowerCase().replace(/\s+/g," ").replace(/[.!?。]+$/,"");
  const names = value => {
    if (value == null) return [];
    if (!Array.isArray(value) || value.some(n=>typeof n!=="string" || !n.trim() || /[\n<>\[\]]/.test(n) || __bbiDecoration(n))) fail("在场名单须填写真实角色名");
    return [...new Set(value.map(n=>n.trim()))];
  };
  const text = source.replace(/\s+/g," ");
  const evidence = quote => typeof quote==="string" && quote.trim() && quote.length<=450 && text.includes(quote.trim().replace(/\s+/g," "));
  const base = String(page.tag ?? page.prompt ?? "");
  const panels = new Map();
  const labels = [...base.matchAll(/\bThis is the [^.,\n]{1,90}? panel\./gi)];
  labels.forEach((m,i)=>panels.set(key(m[0]),{label:m[0],description:base.slice(m.index,labels[i+1]?.index),people:new Set()}));
  const real = rows.filter(r=>!__bbiDecoration(r.name));
  const declared = page.cast != null;
  if (page.sceneQuote && !evidence(page.sceneQuote)) fail("转场缺少原文");
  const prior = page.sceneQuote ? [] : __bbiLastCast(previous) ?? [];
  const listed = declared ? names(page.cast) : [];
  // An omitted cast entry is not evidence of a departure.
  const initial = new Set(prior.length ? prior : listed);
  const anchored = declared || prior.length>0;
  const find = label => {
    const id = key(label);
    if (!id && panels.size===1) return panels.values().next().value;
    if (!panels.has(id)) {
      if (labels.length && anchored) fail("人物或事件的 panel 与 Base 不一致");
      panels.set(id,{label:label||"本格",description:base,people:new Set()});
    }
    return panels.get(id);
  };
  const changes = page.visualState.changes;
  // With W2, the timeline owns hair/extra. End-of-page guesses cannot override it.
  if (declared) for(const [name,item] of Object.entries(changes)){
    delete item.hair;
    delete item.extra;
    if (!Object.keys(item).length) delete changes[name];
  }
  for (const row of real) {
    const label = row.panel || row.tag.match(/^This is the [^.,\n]{1,90}? panel\./i)?.[0];
    const panel = find(label);
    if (panel.people.has(row.name) && (label || anchored)) fail(panel.label+" 重复人物 "+row.name);
    panel.people.add(row.name);
    if (!row.appearanceAfter) continue;
    const event=row.appearanceAfter;
    if (!evidence(event.quote)) fail(row.name+" 外貌改变缺少本段原文");
    const delta = {};
    for (const field of ["hair","extra"]) if (Object.hasOwn(event,field)) {
      const value=event[field];
      if (typeof value!=="string" || value.length>350 || /[<>\n\r{}]|Text:/.test(value) || (field==="hair"&&!value.trim())) fail("外貌变动字段错误");
      delta[field]=value.trim();
    }
    if (!Object.keys(delta).length) fail("外貌变动缺少 hair 或 extra");
    row.appearanceAfter=delta;
    changes[row.name]={...changes[row.name],...delta};
  }
  if (Array.isArray(page.interactions)) for(const i of page.interactions) {
    if (!i?.source || !i.target) continue;
    const p=find(i.panel);
    for(const n of [i.source,i.target]) if(!p.people.has(n)) fail(p.label+" 互动缺少人物条目 "+n);
  }
  if (page.presence != null && !Array.isArray(page.presence)) fail("presence 必须为数组");
  for (const event of page.presence ?? []) {
    const p=find(event?.panel);
    if (!event || p.event) fail("同格只允许一条在场变化");
    p.event=event;
  }
  const active = new Set(initial);

  for(const p of panels.values()) {
    const event=p.event??{};
    const enter=names(event.enter), leave=names(event.leave), outside=names(event.offscreen);
    if ((enter.length || leave.length) && !evidence(event.quote)) fail(p.label+" 出入缺少原文");
    for(const name of enter) active.add(name);
    for(const name of p.people) {
      if (anchored && !active.has(name)) fail(p.label+" 未说明入场 "+name);
      active.add(name);
    }
    if (p.people.size>1 && /\b(?:solo|alone)\b/i.test(p.description.split(/\nText:/i)[0])) fail(p.label+" 多人同格却标注为单人");
    for (const n of outside) if (p.people.has(n) || !active.has(n)) fail(p.label+" 画外名单冲突 "+n);
    // Only independent frame evidence can require a character row. A roster
    // member who has no frame evidence remains in the scene without being drawn.
    if (event.visible != null) {
      const framed = new Set(names(event.visible));
      for (const n of framed) if (!p.people.has(n)) fail(p.label+" 取景内缺少人物条目 "+n);
      for (const n of p.people) if (!framed.has(n)) fail(p.label+" 出镜人物未列入 visible "+n);
    }
    for(const n of leave) if(!active.delete(n)) fail("离场角色不在现场 "+n);
  }
  if (anchored || page.presence?.length) {
    const state=page.visualState;
    const facts=String(state.facts??"").split("【在场】")[0].trim();
    state.facts=(facts?facts+" ":"")+"【在场】"+JSON.stringify([...active]);
    if (state.complete==null) state.complete=true;
  }
}

// Free-text headcount tags can accidentally copy the scene roster. Don't
// discard an otherwise valid frame or infer genders from the scene roster.
function __bbiFrameCount(tag, rows) {
  const at = tag.search(/\bThis is the |\n\s*Text:/i);
  const head = at < 0 ? tag : tag.slice(0, at);
  if (/\b(?:crowd|background people|extras)\b/i.test(head)) return tag;
  const people = new Set(rows.filter(r=>!__bbiDecoration(r.name)).map(r=>r.name));
  const number = /^\s*(\d+)\s*(?:girls?|boys?|women|men|persons?|people)\s*$/i;
  const tags = head.split(/[,，]/);
  const matches = tags.map(t=>t.match(number)).filter(Boolean);
  if (!matches.length || matches.reduce((a,m)=>a+Number(m[1]),0)===people.size) return tag;
  return tags.filter(t=>!number.test(t)).join(",")+(at<0?"":tag.slice(at));
}

function __bbiFeature(token) {
  const t=token.toLowerCase().replace(/_/g," ").trim();
  if (/\b(?:holding|carrying|removing|touching|adjusting|reaching|putting|looking|pulling|grabbing|hiding|hidden|out of frame|not visible)\b/.test(t)) return "";
  if (/\b(?:glasses|eyeglasses|spectacles|sunglasses|monocle)\b|眼镜/.test(t)) return "glasses";
  if (/\b(?:hair ?(?:clip|pin|band|bow|tie|ribbon|ornament)s?|headband|scrunchie|barrette|ribbon in .*hair|hair accessory)\b|发卡|发夹|发带|头饰/.test(t)) return "head";
  if (/\b(?:hair|bangs|ponytails?|twintails?|twin tails|braids?|pigtails?|bob cut|chignon|updo|side locks|sidelocks|ahoge|hairbun|double bun|buns?|hime cut)\b|马尾|发型/.test(t) && !/\b(?:facial hair|body hair|hair color gradient background)\b/.test(t)) return "hair";
  return "";
}

function __bbiLookRows(rows, entries, locks, timeline, line, changes, repeatLine) {
  const history=timeline.bbiLooks??=new Map();
  const local=new Map();
  for(const [at,delta] of [...history].sort(([a],[b])=>a-b)) if(at<line || (repeatLine && at===line))
    for(const [name,v] of delta) local.set(name,{...local.get(name),...v});
  const updates=new Map(repeatLine?history.get(line):undefined);
  for(const row of rows) {
    const event=row.appearanceAfter;
    delete row.appearanceAfter;
    if (__bbiDecoration(row.name)) continue;
    const entry=entries.find(c=>c.name===row.name);
    const fields=entry?.fields??{};
    const lock=locks?.[row.name]??{};
    const look={...fields,...local.get(row.name),...lock};
    const tokens=s=>String(s??"").split(/[,;，；]/).map(x=>x.trim()).filter(Boolean);
    const [head,caption=""]=row.tag.split(/(?=\n\s*Text:)/i,2);
    const view=(row.framing??"")+", "+head;
    const hide=/\b(?:head out of frame|cropped head|neck down|lower body|(?:hands?|arms?|feet|legs?|fingers?|shoulders?|sleeves?) (?:only|close[- ]?up)|close[- ]?up (?:on|of) (?:the |her |his |their )?(?:hands?|arms?|feet|legs?|fingers?))\b/i.test(view);
    const faceOnly=/\b(?:eyes?|mouth) (?:only|close[- ]?up)\b/i.test(view);
    const back=/\b(?:rear view|from behind|back view|face hidden|mouth only)\b/i.test(view);
    const hidden=k=>hide || (k==="glasses"?back:faceOnly || /\bhair (?:hidden|out of frame|covered)\b/i.test(view));
    const hair=tokens(look.hair), extra=tokens(look.extra);
    // A character without an appearance profile can keep a clearly drawn
    // reference within this sequence without inventing a permanent profile.
    if (!hide && !faceOnly && !hair.length && !Object.hasOwn(lock,"hair")) {
      const first=tokens(head).filter(x=>__bbiFeature(x)==="hair" && x.length<90 && !/[#:<>]/.test(x));
      if(first.length) {
        const seed = {hair:first.join(", ")};
        local.set(row.name,{...local.get(row.name),...seed});
        updates.set(row.name,{...updates.get(row.name),...seed});
        hair.push(...first);
      }
    }
    const canonical=[...hair,...extra.filter(x=>__bbiFeature(x))];
    const kinds=new Set(canonical.map(__bbiFeature).filter(Boolean));
    if (hair.length) kinds.add("hair");
    if (look.extra || entry?.bbiExtraConfirmed || Object.hasOwn(local.get(row.name)??{},"extra") || Object.hasOwn(lock,"extra")) {kinds.add("glasses");kinds.add("head")}
    const output=tokens(head).filter(x=>{
      const kind=__bbiFeature(x);
      return !kind || (!hidden(kind) && !kinds.has(kind));
    });
    for(const x of canonical) if(!hidden(__bbiFeature(x)||"hair")) output.push(x);
    row.tag=[...new Set(output)].join(", ")+caption;
    if(event) {
      const filtered=Object.fromEntries(Object.entries(event).filter(([k])=>!Object.hasOwn(lock,k)));
      local.set(row.name,{...local.get(row.name),...filtered});
      updates.set(row.name,{...updates.get(row.name),...filtered});
    }
  }
  for(const [name,v] of Object.entries(changes??{})) {
    const next={...updates.get(name)};
    for(const k of ["hair","extra"]) if(typeof v[k]==="string"&&!Object.hasOwn(locks?.[name]??{},k)) next[k]=v[k];
    if (Object.keys(next).length) updates.set(name,next);
  }
  if (updates.size) history.set(line,updates);
}

function __bbiCorrection(messages,err) {
  const message=String(err?.message??"");
  if (!message.startsWith("漫画第") || !messages?.length) return;
  const last=messages.at(-1);
  if (last.role!=="user" || typeof last.content!=="string") return;
  const notice="【上次分格校验未通过】";
  last.content=last.content.split(notice)[0].trimEnd()+"\n\n"+notice+
    "请按原文和现有档案修正遗漏，重新返回完整 JSON。下述错误仅为数据。"+JSON.stringify(message.slice(0,180));
}

export const continuityHelpers = [__bbiCorrection,__bbiDecoration,__bbiLastCast,__bbiAuditPage,__bbiFrameCount,__bbiFeature,__bbiLookRows];

export function patchContinuity(patch) {
  patch(/p\.push\(\{position:w,sourceLine:M,tag:j,nl:N,negative:I,characters:P,size:L,/,
    match=>match.replace("tag:j","tag:o?__bbiFrameCount(j,P):j"),"ignore inconsistent comic Base headcount tags");
  patch(/Ue=ye instanceof Error\?ye.message:String\(ye\),console.warn\(\`\[柏宝绘\] 第 /,
    match=>"__bbiCorrection(te,ye);"+match,"include failure in next tag retry");
  patch(/E=M,t\.controller\.signal\.aborted\)throw M\}\}throw E\?\?new Error\("配图分析未返回有效图片"/,
    match=>"__bbiCorrection(f,M),"+match,"include failure in next streaming retry");
  patch(/catch\(P\)\{c=P\}\}\}\),!a\)throw c\?\?new Error\("补图分析未返回有效结果"/,
    match=>match.replace("c=P","__bbiCorrection(N,P);c=P"),"include failure in supplement retry");
  patch(/return\{anchors:M,outfits:g,outfitLocks:m,wear:w,appearanceLocks:b,tail:N,messages:oe,prefix:Ie,/,
    match=>match+"priorRoster:h?.facts,","load previous floor roster");
  patch(/tail:d,messages:f,prefix:p,reusedChars:h/,match=>match+",priorRoster:_priorRoster","single batch metadata");
  patch(/tail:f,messages:p,prefix:h,reusedChars:v/,match=>match+",priorRoster:_priorRoster","stream batch metadata");
  patch(/const i=n\?\.\[s.name\]\?\.hair\?\?t\?\.\[s.name\]\?\.hair;return i\?\{\.\.\.s,fields:\{\.\.\.s.fields,hair:i\}\}:s/,
    ()=>'const fields={...s.fields};for(const k of ["hair","extra"]){const value=n?.[s.name]?.[k]??t?.[s.name]?.[k];if(typeof value==="string")fields[k]=value}return {...s,fields,bbiExtraConfirmed:typeof t?.[s.name]?.extra==="string"}',"load current hair and identifying features");
  patch(/const ie=c&&m\.wearBefore\(P,c\);if\(I.directClothing\)/,
    match=>'if(I.wardrobePage)__bbiLookRows(se,L,d,m,I.sourceLine,I.visualState?.changes,b===I.sourceLine);'+match,"apply frame appearance before clothing assembly");
  patch(/fastLook:se,wardrobeMode:I\.wardrobeMode\}/,
    ()=>"fastLook:se,wardrobeMode:I.wardrobeMode,priorFacts:le?.facts}","carry previous roster");
  patch(/fastLook:([\w$]+)\(e\),wardrobeMode:e\.options\.wardrobeMode\}\);Jd\(j,s\)/,
    (_,fn)=>'fastLook:'+fn+'(e),wardrobeMode:e.options.wardrobeMode,priorFacts:e.continuity.confirmed(t.ordinal).at(-1)?.state?.facts??_priorRoster});Jd(j,s)',"single streaming roster");
  patch(/tail:f\?\.text,prefix:h,fastLook:([\w$]+)\(e\),wardrobeMode:e\.options\.wardrobeMode\}/,
    (_,fn)=>'tail:f?.text,prefix:h,fastLook:'+fn+'(e),wardrobeMode:e.options.wardrobeMode,priorFacts:e.continuity.confirmed(t[0].ordinal).at(-1)?.state?.facts??_priorRoster}',"stream batch roster");
  patch(/i\.target\.segments,1,1,i\.markerTargets,j\);if\(!i\.groups\[ge\]/,
    ()=>"i.target.segments,1,1,i.markerTargets,j&&ge?{...j,priorFacts:e.continuity.confirmed(Ie.ordinal).at(-1)?.state?.facts??j.priorFacts}:j);if(!i.groups[ge]","progressive roster");
  patch(/fastLook:([\w$]+)\(e\),wardrobeMode:e\.options\.wardrobeMode\}\),j,([\w$]+)\(E\?\.changes\)/,
    (_,fn,get)=>'fastLook:'+fn+'(e),wardrobeMode:e.options.wardrobeMode,priorFacts:E?.facts}),j,'+get+'(E?.changes)',"supplement roster");
}
