// Only inserted for comic requests. This also applies to saved user presets.
export const wardrobeContract = `【柏宝绘逐格穿搭协议 W1｜同步维护现实穿搭、位置和动作，优先于其他衣着示例】
先逐名核对插件的【角色固定外貌库】【当前造型】及锁定表。按角色全名和本人衣物编号读取 outfit、wear、locked。首图首格从该表开始，不能拿角色常服、状态摘要、示例、后文或旧图替换。确无记录且正文明确时才在本人条目用 wardrobeEdits 逐件 add 建首档并引用原文。未说明则留未知。显式空表与无记录有别。
按已确定的读序排列 Base 的位置句和 characters，同一格共用完全相同的 panel。先按本格入口状态选择镜头内仍穿着的衣物，clothing 用 [{"id":"本人衣物编号"}]，不要在 tag 重复或另拟款式。无入镜衣物填 []，完全遮挡加 clothingHidden:"occluded"。特写、出画、回忆、想象和翻页不改变现实穿搭。泡内人物与装饰槽不参与存档。
每格只结算本格正文已发生的变化。仅在动作所属格本人条目加 wardrobeAfter，quote 只复制本段中连续的原文短句（不超过450字，保留原标点，不改写、不拼接、不额外加引号），找不到原文依据时省略整个 wardrobeAfter，wear 以本人编号为键。例 {"wardrobeAfter":{"quote":"她摘下围巾","wear":{"w1":{"off":true}}}}，w1 换成实际编号。穿回 off:false，穿法改变用 state 写仍有效的完整状态，恢复用 state:null。新增、替换、修订、永久移除在 wardrobeAfter.wardrobeEdits 按原协议写，new 编号同批同人不重复。没有变化就省略 wardrobeAfter。已有档案不得在格首另发 wear、wardrobe 或换装。
下一格只承接上一格结算后的全量状态，未变项逐件保留。上一页末格同样先结算再交给下一页首格。人物再次入镜从其最近状态继续。末格即使是特写也要结算真实变化。每页仍填 visualState 的事实及其他变化，插件会合并穿搭，不在页尾或顶层另写第二份穿搭。输出前逐格比对本人编号、穿法、状态、归属及事件顺序。保留原有发型、妆容等非衣着变化字段。检查过程不写入图片。
【逐格位置与动作｜和穿搭同步，所有漫画页必填】
每个 images[i] 增加 scenePanels 数组，按 Base 阅读顺序每格一项。panel 与 characters 的位置句完全一致。首格读最新【末格站位与动作】及正文，逐人写全在场者（含画外）的位置、朝向、姿势和当前动作。每页首格重列全员，后格沿用未变项，只写变化。按真实场景的固定参照物描述，反打或裁切不改变实际站位。正文新动作、移位和结束优先，动作完成写结果姿势或 action:null，禁止把瞬间动作重复到后格。
例 "scenePanels":[{"panel":"This is the top panel.","people":{"甲":{"position":"by the door","at":[0.2,0.5],"action":"standing, waving"},"乙":{"position":"at the table","at":[0.7,0.5],"action":"seated, reading"}},"pairs":[["甲","乙","to the left of"]]}]。键用角色全名，position、action 和关系用简短英文绘图词。位置明确时另填 at:[左右,纵深]，0到1从场景左到右、从前到后，使用固定场景坐标，不随镜头反转，勿用画布 center 代替。多人在场必须逐对记录相对位置，三人三对，N人共N×(N−1)/2对，每对只写一个方向，按 A 关系 B 读取，含前后左右、远近、朝向或接触。移动者写 moved:true 并更新涉及他的每一对，其他对沿用。末格记录中第四项为 true 表示仅有位置参照，须按正文补足关系，不可凭空确定左右。
【连续性硬约束】同一场景，先承接最近的末格，再逐格只改正文明确改变的项目。人物全名固定，换景别、反打、换页不改变角色前后左右，不把屏幕位置当世界位置。已有位置或关系改变仅在发生移动的角色写 moved:true、moveQuote（本格正文中明确发生移动的连续原句）；动作或姿态变化、停止时写 actionQuote（本格动作原句），动作停止用 action:null。两者可共用 quote。无变化只写空对象，不靠改写坐标或颠倒 pairs 的主客体换位。真实离场和切场在本格写 frameQuote 引用原句。每格检查 Base、人物 tag、nl、互动、朝向与上格连续，禁止同一对角色在没有位移时交换前后。人物 tag 中的站位和姿势由插件补入，不要另写重复或相反的关系。
【身体朝向独立于机位】双人及多人每格在 scenePanels 项中另列 facing，例如 "facing":[["甲","乙","same"]]。两人同向排队用 same，身体相向用 opposite，背靠背用 back，身体成直角用 perpendicular。按角色全名逐对记录，不确定就留空。前后位置、身体朝向、头部视线、相机是四件事；背面镜头、正面镜头、反打、主观镜头、转头看人都不能单独证明身体转向。只有正文明确身体转向时才改变朝向，在对应项第四位逐字引用转身原句。例 ["甲","乙","opposite","甲转身面向乙"]。移动、说话、挥手不自动改变身体朝向。Base、人物描述和 interactions 的 sourcePose、targetPose 必须一致。
暂时出画仍在场，禁止为了补全记录强行画人。真实离场用 leave:["全名"]，切换地点或跳时用 reset:true 再列全员。回忆、想象、装饰格用 nonReality:true，禁止覆盖现实。Base、人物 tag、互动与镜头内可见的动作及空间关系一致，近景只写看得见的部分。每页 visualState.complete 和 facts 仍按原规则填写。`;

// Only use the order in Base. Do not use screen coordinates, character order or
// a guessed grid. A costume in a memory bubble belongs to a different timeline.
export function __bbiPanelWardrobe(rows, page, source, parseWear, parseEdits) {
  const base = String(page.tag ?? page.prompt ?? "").toLowerCase();
  const cut = str => String(str ?? "").trim().toLowerCase().replace(/[。.!?]+$/, "");
  const key = row => cut(row.panel || row.tag?.match(/^This is the [^.,\n]{1,80} panel\./i)?.[0]);
  const at = row => {
    const id = key(row);
    const index = id ? base.indexOf(id) : -1;
    return index < 0 ? Infinity : index;
  };
  const prop = name => /^(?:memory_scene|imagined_scene|imagination_scene|reaction_head|sfx|narration|offscreen|thought_scene|bubble_scene|chibi)_/i.test(name);
  const pending = new Map();
  const seen = new Set();
  const normalize = s => String(s ?? "").replace(/\s+/g, " ").trim();
  const text = normalize(source);
  let lastQuote = 0, panelStart = 0, lastPanel;
  // Keep the original order inside each panel. Older responses without panel
  // labels can still show clothes, but cannot move a change to an arbitrary panel.
  rows.sort((a,b) => at(a) - at(b));
  for (const row of rows) {
    const {name} = row;
    let event = row.wardrobeAfter;
    delete row.wardrobeAfter;
    if (prop(name)) {
      for (const field of ["wear","wardrobeEdits","wardrobe","wardrobePatch","outfit","outfitRefs"]) delete row[field];
      continue;
    }
    const position = at(row);
    // Validate the optional delta before panel checks. A bad citation must not
    // discard the row, consume a previous valid change or advance the cursor.
    const start = lastPanel === position ? panelStart : lastQuote;
    let quote = typeof event?.quote === "string" ? normalize(event.quote) : "";
    let found = -1;
    if (event && quote && quote.length <= 450) {
      found = text.indexOf(quote, start);
      if (found < 0) {
        // Accept an extra pair of quotation marks only if the inside is verbatim.
        const pairs = {'"':'"', "'":"'", "“":"”", "‘":"’", "「":"」", "『":"』"};
        if (pairs[quote[0]] === quote.at(-1)) {
          quote = quote.slice(1, -1).trim();
          if (quote) found = text.indexOf(quote, start);
        }
      }
    }
    if (event && found < 0) {
      console.warn("[柏宝绘] wardrobeAfter.quote 无法核对，已跳过该次穿搭变化，继续出图。");
      event = undefined;
    }
    if (event && !Number.isFinite(position) && !/\b1 panel\b/i.test(base))
      throw new Error("穿搭变化缺少可定位的 panel");
    const id = JSON.stringify([name, key(row)]);
    if (key(row) && seen.has(id) && (event || pending.has(name)))
      throw new Error("同角色同一格重复结算穿搭");
    seen.add(id);
    const prev = pending.get(name);
    if (prev) {
      if (!Number.isFinite(position) || position <= prev.position)
        throw new Error("无法确定穿搭变化的下一格");
      row.wear = prev.wear;
      row.wardrobeEdits = prev.wardrobeEdits;
      pending.delete(name);
    } else {
      // Only initial add operations are legal before the action. The resolver checks
      // whether the entry really is new against the live per-character record.
      row.wardrobeSeed = true;
      if (row.wardrobeEdits)
        row.wardrobeEdits = Object.fromEntries(Object.entries(row.wardrobeEdits).filter(([,v]) => v.kind === "add"));
    }
    if (!event) continue;
    lastPanel = position;
    panelStart = start;
    lastQuote = Math.max(lastQuote, found);
    const wear = parseWear(event.wear);
    const edits = event.wardrobeEdits;
    const wardrobeEdits = edits && parseEdits(Object.fromEntries(Object.entries(edits).map(([id, value]) =>
      [id, {...value, quote, sourcePosition:undefined}])));
    if ((!wear && !wardrobeEdits) ||
        Object.keys(wardrobeEdits ?? {}).length !== Object.keys(edits ?? {}).length ||
        Object.keys(wear ?? {}).length !== Object.keys(event.wear ?? {}).length)
      throw new Error("无效的 wardrobeAfter 穿搭变动");
    pending.set(name, {position, wear, wardrobeEdits});
  }
  // Keep facts and non-clothing deltas. Never infer a complete outfit from a
  // cropped final panel, and do not replay a duplicate end-of-page prediction.
  const state = page.visualState ?? {};
  const changes = __bbiWithoutWardrobe(state.changes);
  for (const [name, {wear, wardrobeEdits}] of pending) {
    changes[name] = {...changes[name], ...(wear && {wear}), ...(wardrobeEdits && {wardrobeEdits})};
  }
  page.visualState = {...state, changes};
}

export function __bbiWithoutWardrobe(changes) {
  const out = Object.create(null);
  for (const [name, item] of Object.entries(changes ?? {})) {
    if (!item || typeof item !== "object") continue;
    const {outfit, wear, wardrobeEdits, ...other} = item;
    if (Object.keys(other).length) out[name] = other;
  }
  return out;
}

// Filter standalone garment tokens only. Preserve dialogue, actions, props,
// panel descriptions and visual details unrelated to clothing.
export function __bbiCleanClothes(tag, isGarment) {
  const split = tag.search(/\n\s*Text:/i);
  const head = split < 0 ? tag : tag.slice(0, split);
  return head.split(/[,，]/).filter(piece => !isGarment(piece.trim().replace(/^(?:wearing|wears)\s+/i, "")))
    .join(",") + (split < 0 ? "" : tag.slice(split));
}

// Return a list of IDs. An ID that is unknown, retired, belongs to someone else
// or is currently off cannot be promoted into the outfit by a visibility guess.
export function __bbiVisibleClothes(row, chosen, known, resolve, wear, key) {
  const view = row.framing || row.tag || "";
  const items = new Map();
  const hidden = row.clothingHidden === "occluded" || row.clothingVisible === false;
  if (hidden) return [];
  const add = id => {
    const text = resolve(id);
    if (!text || wear[key(text)]?.off) return;
    items.set(id, {id});
  };
  for (const item of chosen ?? []) if (item.id) add(item.id);
  const close = (/\b(?:close[- ]?up|headshot|face only|hands? only|detail shot)\b/i.test(view) && !/medium close[- ]?up/i.test(view)) ||
    /\b(?:face|hands?|eyes?) only\b/i.test(row.tag);
  const full = /\b(?:full body|wide shot)\b/i.test(view);
  const upper = /\b(?:medium shot|medium close[- ]?up|upper body|bust shot|waist[- ]up|torso view)\b/i.test(view);
  if (!close && (full || upper || /\blower body\b/i.test(view))) {
    const visible = full ? ["上装","外搭","下装","连身","袜品","鞋履","头饰","颈饰","手饰","腰饰"]
      : upper ? ["上装","外搭","连身","头饰","颈饰"] : ["下装","连身","袜品","鞋履"];
    for (const item of known) if (visible.includes(item.category)) add(item.id);
  }
  // Let the native framing filter handle older responses without a selection.
  if (chosen === undefined && !items.size && !close) return undefined;
  return [...items.values()];
}

// Keep this local to one response. A new batch receives the last confirmed
// snapshot through the native facts prompt, never through shared global state.
export function __bbiReadScene(facts) {
  if (typeof facts !== "string") return;
  // Streaming summaries can contain several JSON snapshots separated by ；.
  const marker = "【末格站位与动作】";
  const at = facts.lastIndexOf(marker);
  if (at < 0) return;
  const s = facts.slice(at+marker.length).trimStart();
  let depth=0, quoted=false;
  for (let i=0;i<s.length;i++) {
    if (quoted && s[i]==="\\") { i++; continue; }
    if (s[i]==='"') quoted=!quoted;
    if (quoted) continue;
    if (s[i]==="{") depth++;
    if (s[i]==="}" && --depth===0) {
      try {
        const value=JSON.parse(s.slice(0,i+1));
        if (!value.people || typeof value.people!=="object" || !Array.isArray(value.pairs)) return;
        const people=Object.entries(value.people);
        if (people.length>32 || people.some(([,p])=>typeof p?.position!=="string" || typeof p.action!=="string")) return;
        if (value.pairs.length>496 || value.pairs.some(p=>!Array.isArray(p)||p.length<3||p.slice(0,3).some(x=>typeof x!=="string"))) return;
        return value;
      } catch { return; }
    }
  }
}

export function __bbiSceneText(text, corrections) {
  if (typeof text!=="string" || !corrections.length) return text;
  const split=text.search(/\s*Text:/i);
  const head=split<0?text:text.slice(0,split);
  const tail=split<0?"":text.slice(split);
  const escape=s=>s.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
  const unique=new Map(corrections.filter(([a,b])=>a && a!==b).map(([a,b])=>[a.toLowerCase(),b]));
  if (!unique.size) return text;
  const pattern=[...unique.keys()].sort((a,b)=>b.length-a.length).map(escape).join("|");
  return head.replace(new RegExp("(?<![a-z0-9_])(?:"+pattern+")(?![a-z0-9_])","gi"),
    match=>unique.get(match.toLowerCase())).replace(/,\s*,/g,",")+tail;
}

export function __bbiInverse(relation) {
  const flip={"behind":"in front of","in front of":"behind","to the left of":"to the right of",
    "to the right of":"to the left of","left of":"right of","right of":"left of",
    "beside":"beside","next to":"next to","facing":"facing","opposite":"opposite"};
  const parts=relation.toLowerCase().split(" and ");
  if (parts.every(p=>Object.hasOwn(flip,p))) return parts.map(p=>flip[p]).join(" and ");
}

export function __bbiPanelScene(rows, page, previous, source) {
  delete page.sceneBase; delete page.sceneNl;
  const normalize=x=>typeof x==="string"?x.replace(/\s+/g," ").trim():"";
  const story=normalize(source);
  let lastEvidence=0;
  const strict=typeof source==="string";
  const clean = x => typeof x === "string" && x.length <= 150 && !/[<>\r\n{}\[\]]|::|Text:/i.test(x) ? x.trim() : "";
  const label = x => clean(x).toLowerCase().replace(/[。.!?]+$/, "").replace(/^this is the /,"").replace(/\s+/g," ");
  const real = x => x && !/^(?:memory_scene|imagined_scene|imagination_scene|reaction_head|sfx|narration|offscreen|thought_scene|bubble_scene|chibi)_/i.test(x);
  const originalBase=String(page.tag ?? page.prompt ?? "");
  const base = originalBase.toLowerCase();
  const baseEdits=[];
  const list = x => Array.isArray(x) ? x : [];
  const frames = list(page.scenePanels).slice(0,64).filter(f => f && typeof f === "object");
  const rowKey=row=>label(row.panel || row.tag?.match(/^This is the [^.,\n]{1,80} panel\./i)?.[0]);
  // Missing entries must not break inheritance for the other frames.
  for (const row of rows) {
    const key=rowKey(row);
    if (real(row.name) && key && !frames.some(f=>label(f.panel)===key)) frames.push({panel:key});
  }
  if (!frames.length && (previous || rows.length) && /\b1 panel\b/i.test(base)) frames.push({});
  if (!frames.length) {
    __bbiSceneFacts(page.visualState,previous);
    return previous;
  }
  page.sceneTimeline = [];
  const offset = f => {
    const id = label(f.panel);
    const i = id ? base.indexOf(id) : -1;
    return i < 0 ? Infinity : i;
  };
  frames.sort((a,b) => offset(a)-offset(b));
  const people = new Map(Object.entries(previous?.people ?? {}));
  const pairs = new Map();
  const pairId = (a,b) => JSON.stringify([a,b].sort());
  for (const pair of previous?.pairs ?? []) pairs.set(pairId(pair[0],pair[1]),pair);
  // Spatial depth is not a camera direction or a body orientation.
  const facing=new Map();
  const phrases={
    same:["facing the same direction","facing in the same direction","facing the same way"],
    opposite:["facing each other","face to face","face-to-face","facing one another"],
    back:["back to back","back-to-back"],
    perpendicular:["bodies at right angles"]
  };
  const readFacing=text=>{
    const head=String(text??"").split(/Text:/i)[0].toLowerCase();
    const found=Object.keys(phrases).filter(k=>phrases[k].some(s=>head.includes(s)));
    return found.length===1?found[0]:undefined;
  };
  const snapshot=()=>({people:Object.fromEntries(people),pairs:[...pairs.values()],
    ...facing.size?{facing:[...facing.values()]}:{}});
  for (const item of list(previous?.facing)) {
    if (!Array.isArray(item)) continue;
    const [a,b,dir]=item;
    if (people.has(a)&&people.has(b)&&Object.hasOwn(phrases,dir)) facing.set(pairId(a,b),item);
  }
  const forget = name => {
    for (const [id,[a,b]] of pairs) if (a===name || b===name) pairs.delete(id);
  };
  let changed = false;
  for (const frame of frames) {
    if (frame.nonReality === true) continue;
    const key = label(frame.panel);
    let nextEvidence=lastEvidence;
    const supported = quote => {
      if (!strict) return true;
      const q=normalize(quote);
      if (!q || q.length>450) return false;
      const i=story.indexOf(q,lastEvidence);
      if (i<0) return false;
      nextEvidence=Math.max(nextEvidence,i);
      return true;
    };
    const rejected=new Map();
    const correct=(name,from,to)=>{
      if (!from || from===to) return;
      if (!rejected.has(name)) rejected.set(name,[]);
      rejected.get(name).push([from,to]);
    };
    const visible = rows.filter(row => real(row.name) &&
      (key ? label(row.panel || row.tag?.match(/^This is the [^.,\n]{1,80} panel\./i)?.[0]) === key :
        frames.length === 1 && /\b1 panel\b/i.test(base)));
    const transition=(frame.reset===true || list(frame.leave).length) && supported(frame.frameQuote ?? frame.quote);
    if (frame.reset === true && (transition || !people.size)) { people.clear(); pairs.clear(); facing.clear(); changed = true; }
    for (const name of transition ? list(frame.leave) : []) {
      if (people.delete(name)) {
        forget(name);
        for (const [id,[a,b]] of facing) if (a===name || b===name) facing.delete(id);
        changed = true;
      }
    }
    const entries = frame.people && typeof frame.people === "object" && !Array.isArray(frame.people) ? frame.people : {};
    const participants = new Map(Object.entries(entries));
    for (const row of visible) if (!list(frame.leave).includes(row.name) && !participants.has(row.name) && !people.has(row.name)) participants.set(row.name,{});
    for (const [raw, fields] of participants) {
      const name = clean(raw);
      if ((!people.has(name) && people.size >= 32) || !real(name) || !fields || typeof fields !== "object") continue;
      const prior = people.get(name);
      const canMove=!prior || !strict || (fields.moved===true && supported(fields.moveQuote ?? fields.quote));
      const proposed=clean(fields.position);
      const position = canMove || !prior?.position ? proposed || prior?.position || "" : prior.position;
      correct(name,proposed,position);
      const requested=fields.action===null?"":clean(fields.action) || prior?.action || "";
      const action=!prior || !prior.action || requested===prior.action || supported(fields.actionQuote ?? fields.quote)
        ? requested : prior.action;
      correct(name,requested,action);
      const point = Array.isArray(fields.at) && fields.at.length===2 &&
        fields.at.every(n=>Number.isFinite(n) && n>=0 && n<=1) ? [...fields.at] : undefined;
      const moved = canMove && (fields.moved === true || (point && prior?.at ?
        point.some((v,i)=>v!==prior.at[i]) : position !== prior?.position));
      if (prior && moved) forget(name);
      const at = canMove ? point ?? (moved ? undefined : prior?.at) : prior.at ?? point;
      people.set(name,{position,action,...at ? {at} : {}});
      changed = true;
    }
    for (const item of list(frame.pairs).slice(0,496)) {
      if (!Array.isArray(item)) continue;
      const [a,b,relation] = item.slice(0,3).map(clean);
      if (a === b || !people.has(a) || !people.has(b) || !relation) continue;
      const existing=pairs.get(pairId(a,b));
      if (existing && !existing[3]) {
        // An explicit, sourced movement above invalidates only its own pairs.
        const current=existing[0]===a?existing[2]:__bbiInverse(existing[2]);
        if (current && current!==relation) correct(a,relation+" "+b,current+" "+b);
        continue;
      }
      pairs.set(pairId(a,b),[a,b,relation]);
      changed = true;
    }
    // For omitted pairs retain both anchors, never guess a side or a distance.
    const names = [...people.keys()];
    for (let i=0;i<names.length;i++) for (let j=i+1;j<names.length;j++) {
      const a=names[i], b=names[j], id=pairId(a,b);
      if (pairs.has(id) && !pairs.get(id)[3]) continue;
      const u=people.get(a).at, v=people.get(b).at;
      if (u && v) {
        const horizontal=u[0]<v[0]?"to the left of":u[0]>v[0]?"to the right of":"";
        const depth=u[1]<v[1]?"in front of":u[1]>v[1]?"behind":"";
        if (horizontal || depth) {
          pairs.set(id,[a,b,[horizontal,depth].filter(Boolean).join(" and ")]);
          continue;
        }
      }
      const x=people.get(a).position, y=people.get(b).position;
      pairs.set(id,[a,b,x && y ? (x===y ? "same location: "+x : x+" / "+y) : "unknown",true]);
    }
    const from=offset(frame);
    const to=frames.map(offset).find(i=>i>from && Number.isFinite(i)) ?? originalBase.length;
    const section=Number.isFinite(from)?originalBase.slice(from,to):frames.length===1?originalBase:"";
    const interactions=list(page.interactions).filter(x=>x && typeof x==="object" &&
      (label(x.panel)===key || (!x.panel && frames.length===1)));
    const visibleNames=[...new Set(visible.map(r=>r.name).filter(n=>people.has(n)))];
    const fixesFor=dir=>Object.entries(phrases).filter(([k])=>k!==dir)
      .flatMap(([,words])=>words.map(word=>[word,phrases[dir][0]]));
    const updated=new Set();
    for (const item of list(frame.facing)) {
      if (!Array.isArray(item)) continue;
      const [a,b,dir,quote]=item;
      if (!people.has(a)||!people.has(b)||a===b||typeof dir!=="string"||!Object.hasOwn(phrases,dir)) continue;
      const id=pairId(a,b);
      if (updated.has(id)) continue;
      updated.add(id);
      const prior=facing.get(id);
      if (prior && prior[2]!==dir && !(typeof quote==="string" &&
        /转身|转过身|转向|转体|转了身|转动身体|面向|背对|面对面|背靠背|身体转|turn(?:s|ed|ing)? (?:around|to face)|pivot(?:s|ed|ing)?\b/i.test(quote) && supported(quote))) continue;
      facing.set(id,[a,b,dir]);
      changed=true;
    }
    // Only two visible participants can own an unnamed relation.
    if (visibleNames.length===2) {
      const [a,b]=visibleNames,id=pairId(a,b);
      if (!facing.has(id)) {
        const values=[section,...visible.map(r=>r.tag),...interactions.flatMap(x=>[x.sourcePose,x.targetPose])];
        const dirs=new Set(values.map(readFacing).filter(Boolean));
        if (dirs.size===1) { facing.set(id,[a,b,[...dirs][0]]); changed=true; }
      }
    }
    const duo=visibleNames.length===2?facing.get(pairId(...visibleNames))?.[2]:undefined;
    for (const [id,[a,b,dir]] of facing) {
      const fixes=fixesFor(dir);
      for (const name of [a,b]) {
        const person=people.get(name);
        if (!person) continue;
        if (people.size===2) people.set(name,{...person,action:__bbiSceneText(person.action,fixes),
          position:__bbiSceneText(person.position,fixes)});
      }
      const pair=pairs.get(id);
      if (pair && !pair[3]) pairs.set(id,[pair[0],pair[1],__bbiSceneText(pair[2],fixes)]);
    }
    lastEvidence=nextEvidence;
    page.sceneTimeline.push({panel:clean(frame.panel),...snapshot()});
    const pageFixes=duo?fixesFor(duo):[];
    // Interaction poses are appended later.
    for (const x of interactions) {
      if (typeof x.source!=="string" || typeof x.target!=="string") continue;
      const dir=facing.get(pairId(x.source,x.target))?.[2];
      for (const field of ["sourcePose","targetPose"]) {
        const name=field==="sourcePose"?x.source:x.target;
        const fixes=[...(rejected.get(name)??[]),...(dir?fixesFor(dir):[])];
        if (typeof x[field]==="string") x[field]=__bbiSceneText(x[field],fixes);
      }
    }
    for (const row of visible) {
      const person = people.get(row.name);
      if (!person || typeof row.tag !== "string") continue;
      if (duo) {
        row.tag=__bbiSceneText(row.tag,fixesFor(duo));
        if (row.nl) row.nl=__bbiSceneText(row.nl,fixesFor(duo));
      }
      // An off-camera participant stays in the record, not in the drawing.
      if (/\b(?:close[- ]?up|headshot|face only|hands? only|detail shot|eyes only)\b/i.test((row.framing||"")+" "+row.tag)) continue;
      const extra = [person.position,person.action];
      if (duo) extra.push(phrases[duo][0]);
      const fixes=rejected.get(row.name)??[];
      const pose=person.action.match(/\b(standing|sitting|seated|kneeling|lying down|crouching)\b/i)?.[0];
      if (pose) for (const other of ["standing","sitting","seated","kneeling","lying down","crouching"]) {
        if (other!==pose.toLowerCase()) fixes.push([other,pose]);
      }
      for (const [a,b,relation,derived] of pairs.values()) {
        if (derived || (row.name!==a && row.name!==b)) continue;
        const target=row.name===a?b:a;
        const rel=row.name===a?relation:__bbiInverse(relation);
        if (!rel || !visible.some(r=>r.name===target)) continue;
        extra.push(rel+" "+target);
        const opposite=__bbiInverse(rel);
        if (opposite) {
          fixes.push([opposite+" "+target,rel+" "+target]);
          // Match both "A behind B" and "A is standing behind B" in Base.
          if (pose) for (const verb of ["standing","sitting","seated","kneeling","lying down","crouching"])
            for (const link of [" "," is "]) pageFixes.push([
              row.name+link+verb+" "+opposite+" "+target,row.name+link+pose+" "+rel+" "+target]);
        }
      }
      for (const [wrong,right] of fixes) for (const link of [" "," is "])
        pageFixes.push([row.name+link+wrong,row.name+link+right]);
      row.tag=__bbiSceneText(row.tag,fixes);
      if (row.nl) row.nl=__bbiSceneText(row.nl,fixes);
      const cut = row.tag.search(/\s*Text:/i);
      const head = cut < 0 ? row.tag : row.tag.slice(0,cut);
      const add = [...new Set(extra.filter(t=>t && !head.toLowerCase().includes(t.toLowerCase())))];
      if (add.length) row.tag = [head,...add].join(", ")+(cut<0?"":row.tag.slice(cut));
    }
    if (pageFixes.length && (Number.isFinite(from) || frames.length===1))
      baseEdits.push([Number.isFinite(from)?from:0,to,pageFixes]);
  }
  if (baseEdits.length) {
    let result=originalBase;
    for (const [start,end,fixes] of baseEdits.reverse())
      result=result.slice(0,start)+__bbiSceneText(result.slice(start,end),fixes)+result.slice(end);
    if (result!==originalBase) page.sceneBase=result;
    if (frames.length===1 && page.nl) page.sceneNl=__bbiSceneText(page.nl,baseEdits[0][2]);
  }
  if (!changed) { __bbiSceneFacts(page.visualState,previous); return previous; }
  const end = snapshot();
  __bbiSceneFacts(page.visualState,end);
  return end;
}

export function __bbiSceneFacts(state, end) {
  if (!state || !end || state.complete !== true || typeof state.facts !== "string" || !state.facts.trim()) return;
  const marker = "【末格站位与动作】";
  state.facts = state.facts.split(marker)[0].trim()+"\n"+marker+JSON.stringify(end);
}

export function patchSceneContinuity(input, replaceOnce) {
  let code=input;
  const edit=(re,fn,label)=>{code=replaceOnce(code,re,fn,"Comic continuity / "+label);};
  const capture = (re,label) => {
    const matches=[...code.matchAll(new RegExp(re.source,"g"))];
    if (matches.length!==1) throw new Error("Comic continuity dependency changed: "+label);
    return matches[0][1];
  };
  const facts=capture(/includePending:!1\}\):void 0,([\w$]+)=oe,be=r\?\.card/,"ordinary facts");
  edit(/fastLook:[\w$]+,wardrobeMode:[\w$]+\.wardrobeMode(?=\}\);if\(h&&)/,m=>m+',sceneSeed:__bbiReadScene('+facts+'?.facts)',"ordinary");
  edit(/facts:v\?([\w$]+)\.facts\|\|h\.facts:""/,(_,ctx)=> 'facts:'+ctx+'.facts||h.facts||""',"standard continuity");
  edit(/tail:N,messages:oe,prefix:[\w$]+,reusedChars:d\.length-f\.length/,m=>
    m+',sceneSeed:__bbiReadScene(y)',"stream context");
  for (const [prefix,tail] of [["p","d"],["h","f"]]) {
    edit(new RegExp("prefix:"+prefix+",reusedChars:"),m=>'sceneSeed:_sceneSeed,'+m,"read stream "+prefix);
    edit(new RegExp("tail:"+tail+"\\?\\.text,prefix:"+prefix+",fastLook:"),m=>'sceneSeed:_sceneSeed,'+m,"pass stream "+prefix);
  }
  edit(/fastLook:[\w$]+\(e\),wardrobeMode:e\.options\.wardrobeMode\}\),[\w$]+,[\w$]+\(([\w$]+)\?\.changes\)/,(m,state)=>
    'sceneSeed:__bbiReadScene('+state+'?.facts),'+m,"supplement");
  const opts=capture(/i\.target\.segments,1,1,i\.markerTargets,([\w$]+)\)/,"progressive options");
  edit(/let N=\[\];const [\w$]+=\([\w$]+,xe\)=>\{const oe=\[\.\.\.xe,/,m=>'let _priorScene='+opts+'?.sceneSeed,_priorLine;'+m,"progressive cursor");
  edit(/i\.target\.segments,1,1,i\.markerTargets,([\w$]+)\)/,(_,o)=>
    'i.target.segments,1,1,i.markerTargets,'+o+'&&{...'+o+',sceneSeed:_priorScene,scenePreviousLine:_priorLine})',"progressive seed");
  edit(/N=[\w$]+,P\.set\([\w$]+,Oe\),L\.set\([\w$]+,he\)/,m=>
    '_priorScene=re.images[0].sceneEnd,_priorLine=re.images[0].sourceLine,'+m,"advance after approval");
  return code;
}

export function patchPanelScene(input, replaceOnce) {
  let code = replaceOnce(input, /sourceLine:([\w$]+),tag:([\w$]+),nl:N,negative:([\w$]+),characters:P,size:L,/,
    (_,line,tag,neg)=>'sourceLine:'+line+',tag:_scenePage?.sceneBase??'+tag+',nl:_scenePage?.sceneNl??N,negative:'+neg+',characters:P,size:L,...o?{wardrobePage:true}:{},..._scene?{sceneEnd:_scene,sceneTimeline:_scenePage.sceneTimeline??[]}: {},',"Scene / resolved page");
  code = replaceOnce(code, /;return\{images:h,changes:([\w$]+)\(r\.changes,c,!!o\?\.fastLook\)/, (match) =>
    ';if(o)__bbiSceneFacts(v,h.at(-1)?.sceneEnd)'+match, "Scene / protect last panel in final facts");
  code=patchSceneContinuity(code,replaceOnce);
  return [__bbiReadScene,__bbiSceneText,__bbiInverse,__bbiPanelScene,__bbiSceneFacts].map(fn=>fn.toString()).join("\n")+"\n"+code;
}

// Keep the fork's layout, style, balloon and illustration builders untouched.
// Fail closed on an upstream schema change instead of shipping a partial patch.
export function patchComicWardrobe(input, replaceOnce) {
  let code = input;
  const patch = (pattern, fn, label) => {
    code = replaceOnce(code, pattern, fn, "Comic wardrobe / " + label);
  };
  const nameOf = re => {
    const matches = [...code.matchAll(new RegExp(re.source, "g"))];
    if (matches.length !== 1) throw new Error("Wardrobe dependency changed: " + re);
    return matches[0][1];
  };
  const wear = nameOf(/function ([\w$]+)\(e,t=!1\)\{if\(!e\|\|typeof e!="object"\|\|Array\.isArray\(e\)\)return;const n=Object\.create\(null\);for\(const\[s,i\]of Object\.entries\(e\)\.slice\(0,(?:t\?void 0:)?16\)\)/);
  const edits = nameOf(/function ([\w$]+)\(e,t\)\{if\(!e\|\|typeof e!="object"\)return;const n=Object\.create\(null\),s=Array\.isArray\(e\)\?e\.slice\(0,16\)/);
  const garment = nameOf(/const ([\w$]+)=e=>!![\w$]+\([\w$]+\(e\)\);function [\w$]+\(e,t,n\)\{const s=[\w$]+\(n\?\.own/);
  const state = nameOf(/function ([\w$]+)\(e\)\{return e\?\.state!==void 0\?e.state\?\?""/);
  const joinWear = nameOf(/function ([\w$]+)\(e,t\)\{const n=Object\.assign\(Object\.create\(null\),e\);for\(const\[s,i\]of Object\.entries\(t\?\?\{\}\)\)\{const o=\{\.\.\.n\[s\],\.\.\.i\}/);
  const items = nameOf(/function ([\w$]+)\(e,t\)\{const n=[\w$]+\(e\),s=new Set\(n\.flatMap\(o=>t\?\.\[[\w$]+\(o\)\]\?\.id/);

  // Both primary and supplemental jobs use the same structured wardrobe format.
  // Never mutate the user's saved mode or the options of an illustration job.
  patch(/,m=v&&l\.nai\.comicAnalysisMode==="fast";r&&\(r=([\w$]+)\(r\)\);/,
    (_,strip) => ',m=v&&l.nai.comicAnalysisMode==="fast";if(v)n={...n,wardrobeMode:"classic"};r&&(r='+strip+'(r));', "request-local structured format");
  patch(/,([\w$]+)=[\w$]+\?"只在visualState\.changes中记录[\s\S]{1,1600}?(?=,[\w$]+=\[r\?\.trim\(\),\1,await b\])/,
    (_,contract) => ','+contract+'=v?'+JSON.stringify(wardrobeContract)+':""' , "one state contract");
  patch(/([\w$]+)=\[r\?\.trim\(\),([\w$]+),await b\]([\s\S]{1,600}?)return ([\w$]+)\.push\(\{role:"user",content:([\w$]+)\}\),\4\}/,
    (m,list,contract,body,messages) => m.replace("return "+messages+".push", "if(v)"+messages+'.push({role:"system",content:'+contract+'});return '+messages+'.push'), "contract precedes story");
  patch(/([\w$]+)=\[r\?\.trim\(\),[\w$]+,await b\]/, (_,list) => list+'=[r?.trim(),v&&!r?.includes("【当前造型】")?"【当前造型】{}":null,await b]' , "explicit empty archive");
  patch(/可靠身份与已确认改设；可见字段按需复用，当前衣着以正文为准/,
    () => "可靠身份与已确认改设；可见字段按需复用，衣着从插件当前造型逐格递推", "archive priority");
  patch(/\.\.\.r\?\{outfit:([\w$]+)\(r,i\)\}:\{\},\.\.\.Object\.keys\(d\)\.length\?\{wear:d\}/,
    (_,serialize) => '...typeof r==="string"?{outfit:'+serialize+'(r,i)}:{},...Object.keys(d).length?{wear:d}', "distinguish empty outfit");
  patch(/,r=o\.filter\(l=>n\.includes\(l\)\),a=r\.length\|\|o\.length!==1\?r:o;return Object\.fromEntries\(a\.map\(l=>\[l,\{\.\.\.s\[l\],outfit:/,
    () => ',a=o;return Object.fromEntries(a.map(l=>[l,{...s[l],outfit:', "send every named outfit, including aliases");
  patch(/自行搭配只写本格tag，勿写入clothing或档案。/, () => "无依据的衣物不新增。", "no ungrounded wardrobe");
  patch(/当格款式","replaces":\["被替换编号"\]\}，无替换省略replaces。旧档一条混写多件、其中一件已脱时，用text单写仍穿着的衣物。/,
    () => '新建档前的衣物描述"}。已有档案只按实际编号引用。', "prefer known IDs");
  patch(/d=o\?\.fastLook&&o\.wardrobeMode==="floor",f=o\?\.fastLook&&!o\.wardrobeMode\?/,
    () => 'f=o?.fastLook&&!o.wardrobeMode?', "retain wardrobe fields on floor mode");
  patch(/if\(d\)for\(const ([\w$]+) of P\)delete \1\.wardrobeEdits,[^;]+delete \1\.outfit;/, () => "", "remove obsolete field stripping");
  patch(/\.\.\.d\?\{directClothing:!0\}:\{\},/, () => "", "always assemble structured clothes");
  patch(/if\(d\)\{for\(const m of\[v,\.\.\.h\.map\(b=>b\.visualState\)\]\)if\(m\)\{delete m\.wardrobeEdits;[^}]+delete b\.outfit,delete b\.wear\}\}/, () => "", "preserve final wardrobe");
  patch(/(function [\w$]+\(e,t,n,s,i,o\)\{)(const r=[\w$]+\(e\);if\(!Array\.isArray\(r\.images\)\)throw new Error\("AI 返回的 JSON 缺少 images 数组"\);)/,
    (_,start,body) => start+'if(o?.wardrobeMode==="floor")o={...o,wardrobeMode:"classic"};'+body+'if(o&&r.images.length&&r.visualState)r.visualState.changes=__bbiWithoutWardrobe(r.visualState.changes);', "no later top-level override");
  patch(/\.\.\.([\w$]+)\?\{visualState:\1\}:\{\},\.\.\.o\?\.fastLook\?/,
    (_,state) => '...'+state+'?{visualState:'+state+'}:o?{visualState:{changes:{},facts:"",complete:false}}:{},...o?.fastLook?' , "carry unchanged state without invented facts");
  patch(/l\.clothingHidden==="occluded"&&\(h\.clothingHidden="occluded"\);/,
    match => match+'if(l.wardrobeAfter!=null)h.wardrobeAfter=l.wardrobeAfter;', "retain panel events through parsing");
  patch(/s&&Array\.isArray\(l\.clothing\)&&l\.clothing\.length<=24/,
    () => 'Array.isArray(l.clothing)&&l.clothing.length<=24', "parse IDs in all comic modes");
  patch(/([\w$]+)=([\w$]+)&&\2\.filter\(([\w$]+)=>\3\.sourceLine<=([\w$]+)\),([\w$]+)=\1&&([\w$]+)\(P,\4,\1,t,o\?\.prefix/,
    (match,lines,all,row,line,timed) => {
      const page=nameOf(/P=[\w$]+\(([\w$]+)\.characters,m,!!o,!!o\?\.fastLook,f\)/);
      const source=lines+'.filter(x=>g||!(o.scenePreviousLine<'+line+'&&o.scenePreviousLine>=x.sourceLine)&&!p.some(prev=>prev.sourceLine<'+line+'&&prev.sourceLine>=x.sourceLine)).map(x=>x.text).join("\\n")';
      return match.replace(','+timed+'=',',_scenePage=o&&'+page+',_sceneSource='+lines+'&&'+source+
        ',_wardrobe='+lines+'&&__bbiPanelWardrobe(P,'+page+',_sceneSource,'+wear+','+edits+')'+
        ',_scene='+lines+'&&__bbiPanelScene(P,'+page+',p.at(-1)?.sceneEnd??o.sceneSeed,_sceneSource),'+timed+'=');
    }, "advance per panel before native resolution");

  // Resolve the incoming frame against the actual record. Never append guessed
  // tag clothes to a known outfit. Preserve native lock, cosplay and ID logic.
  const person=nameOf(/const\{name:([\w$]+),wardrobeEdits:y,outfitRefs:g,clothing:/);
  const rest=nameOf(/wardrobePatch:[\w$]+,\.\.\.([\w$]+)\}=b;delete \1\.invalidWardrobe/);
  const resolver=nameOf(/Object\.hasOwn\(o,[\w$]+\),([\w$]+)=[\w$]+\(L,y,t,/);
  const delta=nameOf(/const ([\w$]+)=[\w$]+\.wear\([\w$]+&&[\w$]+\.wear\?/);
  const current=joinWear+'(h['+person+'],'+delta+')';
  patch(/const\{name:[\w$]+,wardrobeEdits:y,outfitRefs:g,clothing:[\w$]+,wardrobePatch:[\w$]+,\.\.\.[\w$]+\}=b;/,
    m=>m.replace("const{","let {").replace(",...",",wardrobeSeed:_seed,..."), "separate first appearance from transitions");
  patch(/(L=[\w$]+\?\?P,[\w$]+=Object\.hasOwn\(o,[\w$]+\)),([\w$]+=[\w$]+\(L,y,t,)/,
    (_,init,resolve)=>init+';if(L!==void 0&&_seed){y=void 0;delete '+rest+'.wear}const '+resolve, "first frame uses maintained outfit");
  patch(/,([\w$]+)!==void 0\)\{const oe=([\w$]+)=>\2\.trim\(\)\.toLowerCase\(\)\.replace\(\/\\s\+\/g," "\),[\w$]+=\2=>/,
    (m,clothes) => ');if(typeof '+resolver+'.outfit==="string"){'+rest+'.tag=__bbiCleanClothes('+rest+'.tag,'+garment+');const _current='+current+';'+clothes+'=__bbiVisibleClothes('+rest+','+clothes+','+items+'('+resolver+'.outfit,_current),id=>'+resolver+'.visible([id]),_current,x=>x.trim().toLowerCase().replace(/\\s+/g," "))}if('+m.slice(1), "resolve visible clothes per person");
  patch(/([\w$]+)\.state&&([\w$]+)\(\1\.state\)\]\.filter\(Boolean\)\.join\(" "\)/,
    (_,item,translate)=>translate+'('+state+'('+current+'[re]))].filter(Boolean).join(" ")', "inherit state and explicit resets");
  patch(/const P=([\w$]+)\.sourceLine\+\(m\.hasTimedAt\(\1\.sourceLine\)\?1:0\)/,
    (m,image)=>m.replace("?1:0","||b==="+image+".sourceLine?1:0"), "adjacent pages at same paragraph");
  patch(/(async function [\w$]+\(e,t,n,s=!1\)\{)(const i=[\w$]+\(\),o=[\w$]+\(e\),r=[\w$]+\(e.chatId,o\);r&&await r,e.controller.signal.throwIfAborted\(\);const a=t\[0\]\.input)/,
    (_,before,after) => before+'if(e.profile.mode==="comic-v2")await e.core.earlierAnalysesReady(t[0]);'+after, "wait for previous batch before snapshot");
  patch(/v&&e\.options\.wardrobeMode!=="floor"&&\(f=([\w$]+)\.prefix\)/, (_,ctx)=>'v&&(f='+ctx+'.prefix)' , "do not replay confirmed text");
  patch(/N=h&&e\.options\.wardrobeMode!=="floor"&&e\.inputFinished/,
    () => 'N=h&&e.profile.mode!=="comic-v2"&&e.options.wardrobeMode!=="floor"&&e.inputFinished', "last panel is authoritative");
  patch(/!e\.body\|\|!e\.binding\|\|e\.options\.wardrobeMode==="floor"\)return;/,
    () => '!e.body||!e.binding||e.options.wardrobeMode==="floor"||e.continuity.confirmed().length)return;', "no post-panel clothing inference");

  // The automatic floor job can finish before or after tag generation.
  // Give confirmed panel points priority for this exact story/swipe only.
  const hash = nameOf(/if\(f&&\(f.signal.aborted\|\|f.point.end!==m.length\|\|f.point.hash!==([\w$]+)\(m\)\)/);
  patch(/const ([\w$]+)=[\w$]+\(h\),y=f\?\.point\?\?\(\1\?\.basis===o\?\1\.floorWardrobe:void 0\),g=/,
    (m,archive)=>m.replace(",y=",',_panels=r.some(x=>x.comicWardrobe),_saved='+archive+'?.basis===o&&'+archive+'.panelStory==='+hash+'(m);if(f&&_saved)return true;const y=_panels||_saved?void 0:'), "guard delayed fallback");
  patch(/\[v\]:\{basis:o,\.\.\.y\?\{floorWardrobe:y\}:\{\},points:/,
    () => '[v]:{basis:o,...(_panels||_saved)?{panelStory:'+hash+'(m)}:{},...y?{floorWardrobe:y}:{},points:', "scope priority to matching story hash");
  patch(/(return [\w$]+\(e,t,\[\.\.\.r\.values\(\)\],n\.flatMap\(c=>c\.wardrobePoints\?\?\[\]\)\))\}/,
    (_,body) => body+'.map(x=>n.some(page=>page.wardrobePage)?{...x,comicWardrobe:true}:x)}', "mark confirmed comic points");

  patch(/(const p=[\w$]+\(i\.chat\[t\]\.mes,e\.stripTags,c,d\));\(p\.length\|\|/,
    (_,before) => before+';if(c.length&&e.profile.mode==="comic-v2")for(const point of p)point.comicWardrobe=true;(p.length||', "mark streamed confirmations");
  patch(/const ([\w$]+)=[\w$]+\(d,[\w$]+,Ee\.images,!0,Ee\.visualState\);await /,
    (m,points)=>m.replace(";await ",';if('+points+'[0]?.comicWardrobe&&!a)'+points+'.replaceWardrobePoints=true;await '), "replace stale whole-floor checkpoints");
  patch(/g=([\w$]+)\?\.basis===o&&Array\.isArray\(\1\.points\)\?\1\.points\.filter/,
    m=>'g=!r.replaceWardrobePoints&&'+m.slice(2), "keep incremental checkpoints on continuation");
  patch(/副 AI 直接描写画面穿搭，正文结束后单独分析一次整楼，统一更新档案。/,
    () => "逐格维护穿搭、位置、动作和多人相对位置，出画保留，离场清除站位。已确认的漫画末格优先，独立整楼分析只作无配图记录时的后备。", "settings explanation");
  code = patchPanelScene(code,replaceOnce);
  return [__bbiWithoutWardrobe, __bbiPanelWardrobe, __bbiCleanClothes, __bbiVisibleClothes].map(fn=>fn.toString()).join("\n") + "\n" + code;
}
