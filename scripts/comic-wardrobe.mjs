import {continuityRules,continuityHelpers,patchContinuity} from "./comic-continuity.mjs";
// Only inserted for comic requests. This also applies to saved user presets.
export const wardrobeContract = `【柏宝绘逐格穿搭协议 W1｜只管现实衣着，优先于其他衣着示例】
先逐名核对插件的【角色固定外貌库】【当前造型】及锁定表。按角色全名和本人衣物编号读取 outfit、wear、locked。首图首格从该表开始，不能拿角色常服、状态摘要、示例、后文或旧图替换。确无记录且正文明确时才在本人条目用 wardrobeEdits 逐件 add 建首档并引用原文。未说明则留未知。显式空表与无记录有别。
按已确定的读序排列 Base 的位置句和 characters，同一格共用完全相同的 panel。先按本格入口状态选择镜头内仍穿着的衣物，clothing 用 [{"id":"本人衣物编号"}]，不要在 tag 重复或另拟款式。无入镜衣物填 []，完全遮挡加 clothingHidden:"occluded"。特写、出画、回忆、想象和翻页不改变现实穿搭。泡内人物与装饰槽不参与存档。
每格只结算本格正文已发生的变化。仅在动作所属格本人条目加 wardrobeAfter，quote 逐字摘录本格原句，wear 以本人编号为键。例 {"wardrobeAfter":{"quote":"她摘下围巾","wear":{"w1":{"off":true}}}}，w1 换成实际编号。穿回 off:false，穿法改变用 state 写仍有效的完整状态，恢复用 state:null。新增、替换、修订、永久移除在 wardrobeAfter.wardrobeEdits 按原协议写，new 编号同批同人不重复。没有变化就省略 wardrobeAfter。已有档案不得在格首另发 wear、wardrobe 或换装。
下一格只承接上一格结算后的全量状态，未变项逐件保留。上一页末格同样先结算再交给下一页首格。人物再次入镜从其最近状态继续。末格即使是特写也要结算真实变化。每页仍填 visualState 的事实及其他变化，插件会合并穿搭，不在页尾或顶层另写第二份穿搭。输出前逐格比对本人编号、穿法、状态、归属及事件顺序。保留原有发型、妆容等非衣着变化字段。检查过程不写入图片。`;

// Only use the order in Base. Do not use screen coordinates, character order or
// a guessed grid. A costume in a memory bubble belongs to a different timeline.
export function __bbiPanelWardrobe(rows, page, source, parseWear, parseEdits, previous, index) {
  const base = String(page.tag ?? page.prompt ?? "").toLowerCase();
  const cut = str => String(str ?? "").trim().toLowerCase().replace(/[。.!?]+$/, "");
  const key = row => cut(row.panel || row.tag?.match(/^This is the [^.,\n]{1,80} panel\./i)?.[0]);
  const at = row => {
    const id = key(row);
    const index = id ? base.indexOf(id) : -1;
    return index < 0 ? Infinity : index;
  };
  const prop = __bbiDecoration;
  const pending = new Map();
  const seen = new Set();
  const normalize = s => String(s ?? "").replace(/\s+/g, " ").trim();
  const text = normalize(source);
  let lastQuote = 0, panelStart = 0, lastPanel;
  // Keep the original order inside each panel. Older responses without panel
  // labels can still show clothes, but cannot move a change to an arbitrary panel.
  rows.sort((a,b) => at(a) - at(b));
  for (const row of rows) {
    const {name, wardrobeAfter: event} = row;
    delete row.wardrobeAfter;
    if (prop(name)) {
      for (const field of ["wear","wardrobeEdits","wardrobe","wardrobePatch","outfit","outfitRefs"]) delete row[field];
      continue;
    }
    const position = at(row);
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
    const quote = typeof event.quote === "string" ? normalize(event.quote) : "";
    if (lastPanel !== position) {
      panelStart = lastQuote;
      lastPanel = position;
    }
    const found = text.indexOf(quote, panelStart);
    if (!quote || quote.length > 450 || found < 0)
      throw new Error("wardrobeAfter.quote 必须逐字引用本段原文");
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
  __bbiAuditPage(rows,page,source,previous,index);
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
  return head.split(/[,，]/).filter(piece => (__bbiFeature(piece) || !isGarment(piece.trim().replace(/^(?:wearing|wears)\s+/i, ""))))
    .join(",") + (split < 0 ? "" : tag.slice(split));
}

// Return a list of IDs. An ID that is unknown, retired, belongs to someone else
// or is currently off cannot be promoted into the outfit by a visibility guess.
export function __bbiVisibleClothes(row, chosen, known, resolve, wear, key) {
  const view = row.framing || row.tag || "";
  const items = new Map();
  const hidden = row.clothingHidden === "occluded" || row.clothingVisible === false;
  if (hidden) return [];
  const managed=new Set(known.map(x=>__bbiFeature(x.phrase)).filter(x=>x==="glasses" || x==="head"));
  const noHead=/\b(?:hands?|feet|legs?|arms?|shoulders?) (?:only|close[- ]?up)|head out of frame|lower body|neck down|close[- ]?up (?:of|on) (?:the |her |his )?hands?\b/i.test(view+" "+row.tag);
  const visibleHead=k=>!noHead && !(k==="glasses" && /from behind|back view|face hidden|rear view/i.test(view));
  if(managed.size){
    const [base,text=""]=row.tag.split(/(?=\n\s*Text:)/i,2);
    row.tag=base.split(",").filter(x=>!managed.has(__bbiFeature(x))).join(",")+text;
  }
  const add = id => {
    const text = resolve(id);
    if (!text || wear[key(text)]?.off) return;
    const kind=__bbiFeature(text);
    if(managed.has(kind) && !visibleHead(kind))return;
    items.set(id, {id});
  };
  for (const item of chosen ?? []) if (item.id) add(item.id);
  for(const item of known) {
    const kind=__bbiFeature(item.phrase);
    if (managed.has(kind) && visibleHead(kind) && /headshot|face|portrait|body|medium|wide|head close|eye close/i.test(view)) add(item.id);
  }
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
  const wear = nameOf(/function ([\w$]+)\(e,t=!1\)\{if\(!e\|\|typeof e!="object"\|\|Array\.isArray\(e\)\)return;const n=Object\.create\(null\);for\(const\[s,i\]of Object\.entries\(e\)\.slice\(0,16\)\)/);
  const edits = nameOf(/function ([\w$]+)\(e,t\)\{if\(!e\|\|typeof e!="object"\)return;const n=Object\.create\(null\),s=Array\.isArray\(e\)\?e\.slice\(0,16\)/);
  const garment = nameOf(/const ([\w$]+)=e=>!![\w$]+\([\w$]+\(e\)\);function [\w$]+\(e,t,n\)\{const s=[\w$]+\(n\?\.own/);
  const state = nameOf(/function ([\w$]+)\(e\)\{return e\?\.state!==void 0\?e.state\?\?""/);
  const joinWear = nameOf(/function ([\w$]+)\(e,t\)\{const n=Object\.assign\(Object\.create\(null\),e\);for\(const\[s,i\]of Object\.entries\(t\?\?\{\}\)\)\{const o=\{\.\.\.n\[s\],\.\.\.i\}/);
  const items = nameOf(/function ([\w$]+)\(e,t\)\{const n=[\w$]+\(e\),s=new Set\(n\.flatMap\(o=>t\?\.\[[\w$]+\(o\)\]\?\.id/);

  // Both primary and supplemental jobs use the same structured wardrobe format.
  // Never mutate the user's saved mode or the options of an illustration job.
  patch(/,m=v&&l\.nai\.comicAnalysisMode==="fast";r&&\(r=([\w$]+)\(r\)\);/,
    (_,strip) => ',m=v&&l.nai.comicAnalysisMode==="fast";if(v)n={...n,wardrobeMode:"classic"};r&&(r='+strip+'(r));', "request-local structured format");
  patch(/,Ke=me\?"只在visualState\.changes中记录[\s\S]{1,1100}?(?=,lt=\[r\?\.trim\(\),Ke,await b\])/,
    () => ',Ke=v?'+JSON.stringify(wardrobeContract+"\n"+continuityRules)+':""', "one state contract");
  patch(/return Te\.push\(\{role:"user",content:yt\}\),Te\}/,
    () => 'if(v)Te.push({role:"system",content:Ke});return Te.push({role:"user",content:yt}),Te}', "contract precedes story");
  patch(/lt=\[r\?\.trim\(\),Ke,await b\]/, () => 'lt=[r?.trim(),v&&!r?.includes("【当前造型】")?"【当前造型】{}":null,await b]', "explicit empty archive");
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
  patch(/if\(d\)for\(const me of P\)delete me\.wardrobeEdits,[^;]+delete me\.outfit;/, () => "", "remove obsolete field stripping");
  patch(/\.\.\.d\?\{directClothing:!0\}:\{\},/, () => "", "always assemble structured clothes");
  patch(/if\(d\)\{for\(const m of\[v,\.\.\.h\.map\(b=>b\.visualState\)\]\)if\(m\)\{delete m\.wardrobeEdits;[^}]+delete b\.outfit,delete b\.wear\}\}/, () => "", "preserve final wardrobe");
  patch(/(function [\w$]+\(e,t,n,s,i,o\)\{)(const r=[\w$]+\(e\);if\(!Array\.isArray\(r\.images\)\)throw new Error\("AI 返回的 JSON 缺少 images 数组"\);)/,
    (_,start,body) => start+'if(o?.wardrobeMode==="floor")o={...o,wardrobeMode:"classic"};'+body+'if(o&&r.images.length&&r.visualState)r.visualState.changes=__bbiWithoutWardrobe(r.visualState.changes);', "no later top-level override");
  patch(/\.\.\.le\?\{visualState:le\}:\{\},\.\.\.o\?\.fastLook\?/,
    () => '...le?{visualState:le}:o?{visualState:{changes:{},facts:"",complete:false}}:{},...o?.fastLook?', "carry unchanged state without invented facts");
  patch(/l\.clothingHidden==="occluded"&&\(h\.clothingHidden="occluded"\);/,
    match => match+'if(l.appearanceAfter!=null)h.appearanceAfter=l.appearanceAfter;if(l.wardrobeAfter!=null)h.wardrobeAfter=l.wardrobeAfter;', "retain panel events through parsing");
  patch(/s&&Array\.isArray\(l\.clothing\)&&l\.clothing\.length<=24/,
    () => 'Array.isArray(l.clothing)&&l.clothing.length<=24', "parse IDs in all comic modes");
  patch(/H=U&&U\.filter\(me=>me\.sourceLine<=M\),se=H&&/,
    match => match.replace(",se=",',_wardrobe=H&&__bbiPanelWardrobe(P,E,H.filter(x=>g||!p.some(prev=>prev.sourceLine<M&&prev.sourceLine>=x.sourceLine)).map(x=>x.text).join("\\n"),'+wear+','+edits+',p.at(-1)?.visualState?.facts??o.priorFacts,m),se='), "advance per panel before native resolution");

  // Resolve the incoming frame against the actual record. Never append guessed
  // tag clothes to a known outfit. Preserve native lock, cosplay and ID logic.
  patch(/const\{name:E,wardrobeEdits:y,outfitRefs:g,clothing:w,wardrobePatch:M,\.\.\.j\}=b;/,
    () => 'let {name:E,wardrobeEdits:y,outfitRefs:g,clothing:w,wardrobePatch:M,wardrobeSeed:_seed,...j}=b;', "separate first appearance from transitions");
  patch(/L=I\?\?P,U=Object\.hasOwn\(o,E\),H=([\w$]+)\(L,y,t,/,
    (_,resolve) => 'L=I??P,U=Object.hasOwn(o,E);if(L!==void 0&&_seed){y=void 0;delete j.wear}const H='+resolve+'(L,y,t,', "first frame uses maintained outfit");
  patch(/,w!==void 0\)\{const oe=ge=>ge\.trim\(\)\.toLowerCase\(\)\.replace\(\/\\s\+\/g," "\),le=ge=>/,
    () => ');if(typeof H.outfit==="string"){j.tag=__bbiCleanClothes(j.tag,'+garment+');const _current='+joinWear+'(h[E],ie);w=__bbiVisibleClothes(j,w,'+items+'(H.outfit,_current),id=>H.visible([id]),_current,x=>x.trim().toLowerCase().replace(/\\s+/g," "))}if(w!==void 0){const oe=ge=>ge.trim().toLowerCase().replace(/\\s+/g," "),le=ge=>', "resolve visible clothes per person");
  patch(/ge\.state&&le\(ge\.state\)\]\.filter\(Boolean\)\.join\(" "\)/,
    () => 'le('+state+'('+joinWear+'(h[E],ie)[re]))].filter(Boolean).join(" ")', "inherit state and explicit resets");
  patch(/const P=I\.sourceLine\+\(m\.hasTimedAt\(I\.sourceLine\)\?1:0\)/,
    () => 'const P=I.sourceLine+(m.hasTimedAt(I.sourceLine)||b===I.sourceLine?1:0)', "adjacent pages at same paragraph");
  patch(/(async function [\w$]+\(e,t,n,s=!1\)\{)(const i=[\w$]+\(\),o=[\w$]+\(e\),r=[\w$]+\(e.chatId,o\);r&&await r,e.controller.signal.throwIfAborted\(\);const a=t\[0\]\.input)/,
    (_,before,after) => before+'if(e.profile.mode==="comic-v2")await e.core.earlierAnalysesReady(t[0]);'+after, "wait for previous batch before snapshot");
  patch(/v&&e\.options\.wardrobeMode!=="floor"&&\(f=Ce\.prefix\)/,
    () => 'v&&(f=Ce.prefix)', "do not replay confirmed text");
  patch(/N=h&&e\.options\.wardrobeMode!=="floor"&&e\.inputFinished/,
    () => 'N=h&&e.profile.mode!=="comic-v2"&&e.options.wardrobeMode!=="floor"&&e.inputFinished', "last panel is authoritative");
  patch(/!e\.body\|\|!e\.binding\|\|e\.options\.wardrobeMode==="floor"\)return;/,
    () => '!e.body||!e.binding||e.options.wardrobeMode==="floor"||e.continuity.confirmed().length)return;', "no post-panel clothing inference");

  // The automatic floor job can finish before or after tag generation.
  // Give confirmed panel points priority for this exact story/swipe only.
  const hash = nameOf(/if\(f&&\(f.signal.aborted\|\|f.point.end!==m.length\|\|f.point.hash!==([\w$]+)\(m\)\)/);
  patch(/const E=([\w$]+)\(h\),y=f\?\.point\?\?\(E\?\.basis===o\?E\.floorWardrobe:void 0\),g=/,
    (_,archive) => 'const E='+archive+'(h),_panels=r.some(x=>x.comicWardrobe),_saved=E?.basis===o&&E.panelStory==='+hash+'(m);if(f&&_saved)return true;const y=_panels||_saved?void 0:f?.point??(E?.basis===o?E.floorWardrobe:void 0),g=', "guard delayed fallback");
  patch(/\[v\]:\{basis:o,\.\.\.y\?\{floorWardrobe:y\}:\{\},points:/,
    () => '[v]:{basis:o,...(_panels||_saved)?{panelStory:'+hash+'(m)}:{},...y?{floorWardrobe:y}:{},points:', "scope priority to matching story hash");
  patch(/(return [\w$]+\(e,t,\[\.\.\.r\.values\(\)\],n\.flatMap\(c=>c\.wardrobePoints\?\?\[\]\)\))\}/,
    (_,body) => body+'.map(x=>n.some(page=>page.wardrobePage)?{...x,comicWardrobe:true}:x)}', "mark confirmed comic points");
  patch(/p\.push\(\{position:w,sourceLine:M,tag:j,nl:N,negative:I,characters:P,size:L,/,
    match => match+'...o?{wardrobePage:true}:{},', "distinguish comic from illustration");
  patch(/(const p=[\w$]+\(i\.chat\[t\]\.mes,e\.stripTags,c,d\));\(p\.length\|\|/,
    (_,before) => before+';if(c.length&&e.profile.mode==="comic-v2")for(const point of p)point.comicWardrobe=true;(p.length||', "mark streamed confirmations");
  patch(/const ye=([\w$]+)\(d,H,Ee.images,!0,Ee.visualState\);await /,
    (_,fn) => 'const ye='+fn+'(d,H,Ee.images,!0,Ee.visualState);if(ye[0]?.comicWardrobe&&!a)ye.replaceWardrobePoints=true;await ', "replace stale whole-floor checkpoints");
  patch(/g=E\?\.basis===o&&Array\.isArray\(E\.points\)\?E\.points\.filter/,
    () => 'g=!r.replaceWardrobePoints&&E?.basis===o&&Array.isArray(E.points)?E.points.filter', "keep incremental checkpoints on continuation");
  patch(/副 AI 直接描写画面穿搭，正文结束后单独分析一次整楼，统一更新档案。/,
    () => "首格读取当前造型，逐格按正文变化更新。已确认的漫画末格优先，独立整楼分析只作无配图记录时的后备。", "settings explanation");
  patchContinuity(patch);
  return [...continuityHelpers,__bbiWithoutWardrobe, __bbiPanelWardrobe, __bbiCleanClothes, __bbiVisibleClothes].map(fn=>fn.toString()).join("\n") + "\n" + code;
}
