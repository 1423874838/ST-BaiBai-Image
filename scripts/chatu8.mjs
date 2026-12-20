// Independent adapter for st-chatu8 context exports. Never import API profiles.
export function createChatu8(getContext) {
  const key="bbiChatu8Contexts";
  const text=x=>typeof x==="string"?x:"";
  const list=x=>Array.isArray(x)?x:[];
  const state=()=>{
    const settings=getContext()?.extensionSettings;
    return settings ? (settings[key]??={enabled:false,index:0,profiles:[]}) : null;
  };
  const active=()=>state()?.enabled===true;
  function entry(x,i){
    return {name:text(x.name)||"条目 "+(i+1),role:["system","assistant","user"].includes(x.role)?x.role:"user",
      content:text(x.content),enabled:![false,0,"false"].includes(x.enabled),
      triggerMode:x.triggerMode==="trigger"?"trigger":"always",triggerWords:text(x.triggerWords),andTriggerWords:text(x.andTriggerWords)};
  }
  function parse(input,file="导入预设"){
    const obj=typeof input==="string"?JSON.parse(input.replace(/^\uFEFF/,"")):input;
    const direct=x=>Array.isArray(x?.entries)||Array.isArray(x?.history);
    const root=obj?.test_context_profiles??obj;
    const groups=Array.isArray(root)?(root.some(direct)?root.map((x,i)=>[x?.name||file+" "+(i+1),x]):[[file,{entries:root}]]):
      direct(root)?[[root.name||file,root]]:Object.entries(root??{});
    const result=[];
    for(const [name,p] of groups){
      if(!direct(p))continue;
      const rows=Array.isArray(p.entries)?p.entries:list(p.history).flatMap(h=>["user","assistant"].filter(r=>text(h?.[r])).map(role=>({role,content:h[role]})));
      const entries=rows.filter(x=>typeof x?.content==="string").map(entry);
      if(entries.length)result.push({name:String(name),entries});
    }
    if(!result.length)throw Error("没有可导入的条目，请从智绘姬导出「上下文预设」，不要选择 API 配置。");
    return result;
  }
  function compose(profile,vars,context={}){
    const local=new Map(),global=new Map();
    const hit=s=>text(s).split(/[,，]/).some(w=>w.trim()&&vars.正文.includes(w.trim()));
    const messages=[];
    for(const e of profile.entries){
      if(!e.enabled || (e.triggerMode==="trigger"&&(!hit(e.triggerWords)||(e.andTriggerWords.trim()&&!hit(e.andTriggerWords)))))continue;
      let value=e.content.replace(/\{\{\/\/[\s\S]*?\}\}|\/\/\*[\s\S]*?\*+\/+|^\s*\/\/\*.*$/gm,"");
      value=value.replace(/\{\{((?:set|get)(?:global)?var::[\s\S]*?|[^{}]+)\}\}|\{@([\s\S]*?)@\}/gi,(all,a,b)=>{
        const name=(a??b).trim();
        const m=/^(set|get)(global)?var::([^:]+)(?:::(.*))?$/is.exec(name);
        if(m){
          const store=m[2]?global:local,k=m[3].trim();
          if(m[1].toLowerCase()==="set"){store.set(k,m[4]??"");return "";}
          const bank=m[2]?context.extensionSettings?.variables?.global:context.chatMetadata?.variables;
          return store.get(k)??(bank&&Object.hasOwn(bank,k)?String(bank[k]):"");
        }
        const dice=/^roll[: ]+(\d*)d(\d+)$/i.exec(name);
        if(dice&&Number(dice[2])>0)return String(Array.from({length:Math.min(100,Number(dice[1]||1))},()=>1+Math.floor(Math.random()*Math.min(1e6,Number(dice[2])))).reduce((x,y)=>x+y,0));
        return Object.hasOwn(vars,name)?vars[name]:all;
      }).trim();
      if(value)messages.push({role:e.role,content:value});
    }
    if(!messages.length)throw Error("LLM 预设没有命中可发送的条目，请检查条目开关和触发词。");
    return messages;
  }
  async function messages(ctx,floor,options,segments,world,characterData){
    const cfg=state(),profile=cfg?.profiles[cfg.index];
    if(!profile)throw Error("请先导入并选择 LLM 预设。");
    const c=getContext()||ctx;
    const clean=x=>text(x).replace(/<bbi_image>[\s\S]*?<\/bbi_image>|image\s*###[\s\S]*?###|<think(?:ing)?>[\s\S]*?<\/think(?:ing)?>/gi,"").trim();
    const body=segments.map(s=>clean(s.text)).filter(Boolean).join("\n");
    const prior=list(ctx.chat).slice(0,floor).filter(x=>!x.is_system);
    const history=prior.slice(Math.max(0,prior.length-(options.contextMessages??5))).map(x=>(x.name||(x.is_user?ctx.name1:ctx.name2)||"")+": "+clean(x.mes)).join("\n");
    const user=ctx.name1||c.name1||"",char=ctx.name2||c.name2||"";
    const card=c.characters?.[c.characterId]??{};
    const raw=text(card.description||card.data?.description);
    const cast=text(characterData).replace(/^【角色固定外貌库】[^\n]*\n?/,"").trim();
    const wb=profile.entries.some(e=>e.enabled&&/\{\{世界书(?:触发)?\}\}/.test(e.content))?await world():"";
    return compose(profile,{正文:body,上下文:history,楼层信息:body,世界书触发:wb,世界书:wb,
      user,char,description:raw,人设:raw,persona:c.powerUserSettings?.persona_description||"",
      lastMessage:body,lastUserMessage:clean(prior.findLast(x=>x.is_user)?.mes),用户需求:body,
      当前角色:char,角色启用列表:cast.startsWith("（当前为空")?"":cast,通用角色启用列表:raw,
      当前服装:"",服装列表:"",通用服装启用列表:"",当前tag:""},c);
  }
  const marker=/image\s*###((?:(?!image\s*###)[\s\S])*?)###/gi;
  function image(raw){
    const input=raw.trim().replace(/<\/?(?:bbi_image|tag|render|nl|size|slot|pending|negative|characters)\b[^>]*>/gi,"");
    const fields=[...input.matchAll(/(?:^|[;；\n])\s*(scene composition|base prompt|prompt|size|artist|negative prompt|negative|uc|character\s*(\d+)\s*(prompt|uc|negative))\s*[:：]/gi)];
    const map=new Map(),parts=[];
    let size="portrait",negative="";
    const tidy=v=>v.replace(/^\s*（[^）\n]*）\s*/gm,"").replace(/[;；\s]+$/,"").trim();
    if(!fields.length)parts.push(input);
    else {
      parts.push(tidy(input.slice(0,fields[0].index)));
      fields.forEach((m,i)=>{
        const key=m[1].toLowerCase();
        let str=tidy(input.slice(m.index+m[0].length,fields[i+1]?.index));
        if(key==="size"){
          const dims=str.match(/(\d+)\s*[x×*:：]\s*(\d+)/i);
          if(dims?+dims[1]>+dims[2]:/landscape|横/.test(str))size="landscape";
        }else if(m[2]){
          const id=m[2],row=map.get(id)??{name:"Character "+id,tag:"",nl:""};
          if(m[3].toLowerCase()==="prompt"){
            row.tag=str.replace(/\|\s*centers?\s*[:：]\s*\(?\s*([.\d]+)\s*[,，]\s*([.\d]+)\s*\)?/ig,(_,x,y)=>{
              if(+x>=0&&+x<=1&&+y>=0&&+y<=1)row.center={x:+x,y:+y};
              return "";
            }).trim();
          }else row.negative=str;
          map.set(id,row);
        }else if(/^(?:negative|uc)/.test(key))negative=str;
        else parts.push(str);
      });
    }
    const characters=[...map.values()].filter(x=>x.tag);
    return {tag:parts.filter(Boolean).join(", ")||characters.map(x=>x.tag).join(", "),negative,nl:"",size,characters};
  }
  function plan(raw,segments,max,markers){
    let input=String(raw).replace(/<(think|thinking|analysis)>[\s\S]*?<\/\1>/gi,"");
    const containers=[...input.matchAll(/<images\b[^>]*>([\s\S]*?)<\/images>/gi)];
    if(containers.length)input=containers.at(-1)[1];
    marker.lastIndex=0;
    const blocks=[...input.matchAll(marker)];
    if(!blocks.length){
      if(active()&&!/^\s*\{/.test(input))throw Error("LLM 预设未返回完整的 image###…###，请检查预设输出格式。");
      return null;
    }
    const groups=markers?[...markers.values()]:[];
    let last=0;
    const items=blocks.map(m=>{
      const context=input.slice(last,m.index).split(/<image\b[^>]*>/i).at(-1);
      last=m.index+m[0].length;
      const anchor=(context.match(/<regex>([\s\S]*?)<\/regex>/i)?.[1]??context.match(/regex\s*[:：]\s*([^\n<]+)/i)?.[1]??"").trim().replace(/^["']|["';；]$/g,"").trim();
      return {img:image(m[1]),anchor};
    }).filter(x=>x.img.tag);
    if(!items.length)throw Error("image### 中没有可用的绘图内容。");
    if(groups.length&&items.length!==groups.length)throw Error("预设返回 "+items.length+" 张图，本批有 "+groups.length+" 个配图位置。");
    const selected=items.slice(0,Math.max(1,max||items.length));
    const images=selected.map(({img,anchor},i)=>{
      const g=groups[i],id=g?.position??g?.positions?.at(-1);
      const norm=x=>x.replace(/\s+/g,"");
      const parts=norm(anchor).split(/\.\*\??|\.\.\.|…+/).filter(Boolean);
      const matched=anchor&&segments.find(s=>s.id===anchor||parts.length&&parts.every(x=>norm(s.text).includes(x)));
      const point=g?segments.find(s=>s.id===id):matched||segments[Math.ceil((i+1)*segments.length/selected.length)-1];
      if(!point)throw Error("找不到图片对应的正文位置。");
      return {...img,position:point.id,sourceLine:point.sourceLine};
    });
    return {images,changes:[],chatu8:true};
  }
  function mount(el){
    if(!el||el.dataset.ready)return;
    el.dataset.ready="1";
    const ctx=getContext(),cfg=state();
    const node=(parent,kind,label,cls="")=>{
      const x=document.createElement(kind);x.className=cls;if(label)x.textContent=label;parent.appendChild(x);return x;
    };
    const btn=(p,label,fn)=>{const b=node(p,"button",label,"menu_button");b.type="button";b.onclick=fn;return b;};
    if(!cfg)return;
    const save=()=>ctx.saveSettingsDebounced?.();
    const current=()=>cfg.profiles[cfg.index];
    function check(p,title,checked,change){
      const lab=node(p,"label");const x=node(lab,"input");x.type="checkbox";x.checked=checked;lab.append(" "+title);
      x.onchange=()=>change(x);return x;
    }
    function field(p,val,change,kind="input"){
      const x=node(p,kind,"","bbi-input");x.value=val;x.style.width="100%";x.oninput=()=>{change(x.value);save();};return x;
    }
    function select(p,items,value,change){
      const x=node(p,"select","","bbi-input");
      for(const [v,t] of items)x.add(new Option(t,v));
      x.value=String(value);x.onchange=()=>{change(x.value);save();};return x;
    }
    function bar(p){const x=node(p,"div");x.style.cssText="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:6px 0";return x;}
    function render(){
      el.replaceChildren();
      const header=bar(el);
      check(header,"启用 LLM 预设（独占）",cfg.enabled,x=>{
        if(x.checked&&!current()?.entries.some(e=>e.enabled&&e.content.trim())){
          x.checked=false;status.textContent="请先导入并开启至少一个非空条目。";return;
        }
        cfg.enabled=x.checked;save();render();
      });
      const file=node(el,"input");file.type="file";file.accept=".json,application/json";file.hidden=true;
      btn(header,"导入 JSON",()=>file.click());
      const status=node(el,"p",cfg.enabled?"仅使用启用的预设条目。关闭后恢复柏宝绘原设置。":"请选择智绘姬的「上下文预设」JSON，API 设置沿用柏宝绘。","bbi-field-hint");
      file.onchange=async()=>{
        const f=file.files?.[0];if(!f)return;
        try{
          const batch=parse(await f.text(),f.name.replace(/\.json$/i,""));
          for(const p of batch){
            const name=p.name;let n=2;
            while(cfg.profiles.some(q=>q.name===p.name))p.name=name+" ("+(n++)+")";
          }
          cfg.index=cfg.profiles.length;cfg.profiles.push(...batch);save();render();
        }catch(err){status.textContent="导入失败 · "+err.message;file.value="";}
      };
      if(!current())return;
      const p=current(),tools=bar(el);
      const chooser=select(tools,cfg.profiles.map((v,i)=>[i,v.name]),cfg.index,v=>{cfg.index=+v;render();});
      chooser.style.cssText="flex:1;min-width:100px;max-width:100%";
      btn(tools,"删除预设",()=>{
        if(!confirm("删除预设「"+p.name+"」？"))return;
        cfg.profiles.splice(cfg.index,1);cfg.index=0;cfg.enabled=false;save();render();
      });
      node(el,"p","正文用 {{正文}}，历史用 {{上下文}}。输出 image###提示词###。点击条目展开编辑，修改自动保存。","bbi-field-hint");
      const wrap=node(el,"div");wrap.style.cssText="max-height:55vh;overflow:auto;overscroll-behavior:contain";
      const refresh=i=>{save();const top=wrap.scrollTop;render();const next=el.querySelector('[data-items]');next.scrollTop=top;
        if(i>=0){const d=next.children[i];d.open=true;d.scrollIntoView({block:"nearest"});}};
      wrap.dataset.items="";
      p.entries.forEach((e,i)=>{
        const d=node(wrap,"details");d.style.cssText="padding:7px;border-bottom:1px solid #8885";
        const sum=node(d,"summary");sum.style.cssText="cursor:pointer;overflow-wrap:anywhere";
        const enabled=check(sum,"",e.enabled,x=>{e.enabled=x.checked;save();caption();});
        enabled.onclick=ev=>ev.stopPropagation();
        const label=node(sum,"span");
        const caption=()=>{label.textContent=(i+1)+" · "+e.role+" · "+e.name;label.style.opacity=e.enabled?1:0.55;};caption();
        const name=field(d,e.name,v=>{e.name=v;caption();});name.placeholder="条目名";
        const row=bar(d);
        select(row,["system","user","assistant"].map(v=>[v,v]),e.role,v=>{e.role=v;caption();});
        select(row,[["always","常驻"],["trigger","关键词触发"]],e.triggerMode,v=>{e.triggerMode=v;keywords.hidden=v!=="trigger";});
        const keywords=node(d,"div");keywords.hidden=e.triggerMode!=="trigger";
        field(keywords,e.triggerWords,v=>e.triggerWords=v).placeholder="任一关键词，用逗号分隔";
        field(keywords,e.andTriggerWords,v=>e.andTriggerWords=v).placeholder="同时命中此组任一词（可选）";
        const area=field(d,e.content,v=>e.content=v,"textarea");area.rows=7;area.style.minHeight="130px";
        const controls=bar(d);
        for(const [dir,title] of [[-1,"上移"],[1,"下移"]])btn(controls,title,()=>{
          p.entries.splice(i,1);p.entries.splice(i+dir,0,e);refresh(i+dir);
        }).disabled=!p.entries[i+dir];
        btn(controls,"删除条目",()=>{if(confirm("删除这个条目？")){p.entries.splice(i,1);refresh(-1);}});
      });
      btn(el,"添加条目",()=>{p.entries.push(entry({},p.entries.length));refresh(p.entries.length-1);});
    }
    render();
  }
  return {active,parse,compose,messages,marker,image,plan,mount};
}

export function patchChatu8(input,replaceOnce){
  let code=input;
  const edit=(pattern,fn,label)=>{code=replaceOnce(code,pattern,fn,"Chatu8 / "+label);};
  const context=code.match(/function ([\w$]+)\(\)\{try\{return window\.SillyTavern\?\.getContext\?\.\(\)\?\?null/);
  if(!context)throw Error("Chatu8: missing host context");
  // Mount in the same Vue settings group as the original system prompts.
  edit(/([\w$]+)\(([\w$]+),\{title:"置顶系统提示词",open:!1\},\{default:([\w$]+)\(\(\)=>\[([\w$]+)\("p",/,
    (m,h,section,slot,el)=>h+'('+section+',{title:"LLM 预设 · 智绘姬",open:!1},{default:'+slot+'(()=>['+el+'("div",{ref:__chat8.mount})]),_:1}),'+m,"settings");
  edit(/async function [\w$]+\(e,t,n,s,i,o,r,a=[\w$]+\(\),l=[\w$]+\(a\),c="select-scenes",d=0\)\{const f=e\.chat\[t\],p=i\?\?[\w$]+\(f\?\.mes\?\?"",S\.excludes\.customStripTags\),h=/,
    m=>m.slice(0,-3)+';if(__chat8.active())return __chat8.messages(e,t,n,p.segments,async()=>{const w=await e.getWorldInfoPrompt?.(p.segments.map(x=>x.text),2048,true);return [w?.worldInfoBefore,w?.worldInfoAfter,...(w?.worldInfoDepth??[]).flatMap(d=>d.entries??[])].filter(Boolean).join("\\n")},o);const h=',"exclusive prompt");
  edit(/function [\w$]+\(e,t,n,s,i,o\)\{(?=if\(o\?\.wardrobeMode==="floor"\)o=)/,
    m=>m+'if(t.length&&typeof e==="string"&&!/^\\s*\\{/.test(e)){const _plan=__chat8.plan(e,t,s,i);if(_plan)return _plan}',"secondary response");
  edit(/function [\w$]+\(e,t,n,s=\{\},i=!0,o,r,a=\{\},l=new Map\)\{const c=e\.promptEnvironment\.profile;/,
    m=>m+'if(t.chatu8||__chat8.active())return t;',"stream bypass");
  edit(/o=!!e\.channel&&e\.profile\.mode!=="illustration"&&e\.options\.streamProgressivePages===!0/,
    m=>m.replace('o=','o=!__chat8.active()&&'),"complete hash blocks before dispatch");
  edit(/for\(const ([\w$]+) of ([\w$]+)\.images\)\{if\(!P\.nl\)/,
    (m,item,plan)=>m.replace('if(!P.nl)','if('+plan+'.chatu8||__chat8.active())continue;if(!P.nl)'),"keep preset characters");
  edit(/if\(!t\.easterEggOnly&&([\w$]+)\.mode!=="illustration"&&\([\w$]+\(([\w$]+),/,
    (m,mode,plan)=>m.replace("if(","if(!__chat8.active()&&!"+plan+".chatu8&&"),"skip wardrobe resolver");
  edit(/if\(!r&&!h&&S\.defaultBackend==="nai"&&S\.nai\.comicEasterEgg===!0/,m=>m.replace("if(","if(!__chat8.active()&&"),"no extra scene prompt");
  edit(/function [\w$]+\(e,t\)\{const n=[\w$]+\(\),s=n\?\.chat\[t\];if\(!n\|\|!s\|\|![\w$]+\(s\)\|\|n\.getCurrentChatId\(\)!==e\)return;const i=\[\.\.\.S\.excludes\.customStripTags\]/,
    m=>m.replace("{const n","{if(__chat8.active())return;const n"),"pause automatic floor prompt");
  edit(/async function [\w$]+\(e\)\{if\(e\.profile\.mode==="illustration"\|\|!e\.body\|\|!e\.binding\|\|e\.options\.wardrobeMode==="floor"/,
    m=>m.replace("if(","if(__chat8.active()||"),"pause tail prompt");
  // Use one pattern for display slots, prompt hiding, slot replacement and scanning.
  const both=String.raw`/<bbi_image>[\s\S]+?<\/bbi_image>|image\s*###(?:(?!image\s*###)[\s\S])+?###/gi`;
  edit(/const ([\w$]+)="\/<bbi_image>[^"]+",([\w$]+)=\/<bbi_image>[^,]+,([\w$]+)="div\[data-bbi-slot\]"/,
    (_,str,re,slot)=>'const '+str+'='+JSON.stringify(both)+','+re+'='+both+','+slot+'="div[data-bbi-slot]"',"chat regex");
  edit(/e\.replace\(\/<bbi_image>[^,]+,r=>s\+\+!==t/,()=> 'e.replace('+both+',r=>s++!==t',"replace slot");
  edit(/function [\w$]+\(e\)\{return\/<[^;]{1,12}bbi_image\\b\/i\.test\(e\?\?""\)\}/,
    m=>m.replace("return/","return /image\\s*###[\\s\\S]+?###/i.test(e)||/"),"prevent duplicate analysis");
  edit(/function [\w$]+\(e\)\{const t=String\(e\?\?""\),n=\/<[^,]+bbi_image\\b[^,]+,s=\[\],i=\[\]/,
    m=>m.replace('String(e??"")','String(e??"").replace(__chat8.marker,"")'),"clean story");
  edit(/function [\w$]+\(e\)\{(?=const t=[\w$]+=>[\w$]+\.trim\(\)\.replace\([^;]{1,85}n=e\.replace\(\/\^<bbi_image)/,
    m=>m+'if(/^image\\s*###/i.test(e))return __chat8.image(e.replace(/^image\\s*###|###$/gi,""));',"direct image");
  edit(/function [\w$]+\(e,t,n=""\)\{(?=if\(e\.comicMode&&[\w$]+\(e\.model\)\)\{const __bbiBaseParsed)/,
    m=>m+'if(__chat8.active())return t.trim();',"raw NAI prompt");
  edit(/l=\[[\w$]+\(e\),[\w$]+\(e\.model\)\?"":a\?\.negative\]\.filter\(Boolean\)\.join\(", "\)/,
    m=>'l=__chat8.active()?(t.negative||""):'+m.slice(2),"raw NAI negative");
  edit(/function [\w$]+\(e,t\)\{return [\w$]+\(e\.positive,\(t\.nl\?\?""\)\.trim\(\)\|\|t\.prompt\)\}/,
    m=>m.replace('return ','return __chat8.active()?t.prompt:'),"simple positive");
  edit(/function [\w$]+\(e,t\)\{return [\w$]+\(e\.negative,t\.negative\)\}/,
    m=>m.replace('return ','return __chat8.active()?(t.negative||""):'),"simple negative");
  edit(/\{prompt:e\.prompt,nl:e\.nl\?\?"",characters:r,seed:e\.seed,size:c\}/,m=>
    m.replace('characters:r','negative:e.negative??"",characters:r'),"forward global negative");
  edit(/ucPreset:3,qualityToggle:!0,dynamic_thresholding:/,m=>
    m.replace("qualityToggle:!0","qualityToggle:!__chat8.active()"),"disable backend quality additions");
  edit(/const _useCoords=e\.aiUseCoords===!1,/,()=>
    'const _useCoords=e.aiUseCoords===!1||(__chat8.active()&&!!t.characters?.some(x=>x.center)),',"explicit coordinates");
  edit(/const _cap=([\w$]+)\(h&&e\.comicDialogue===!1\?/,m=>
    m.replace("const _cap=","const _cap=__chat8.active()?b.tag:"),"preserve character prompts");
  edit(/return _isSfx\(_c\)\?/,m=>m.replace("return ","return !__chat8.active()&&"),"skip SFX defaults");
  edit(/const _fmtCap=\(_c,_raw\)=>\{if\(/,m=>m+'__chat8.active()||',"skip SFX weights");
  return 'const __chat8=('+createChatu8.toString()+')('+context[1]+');\n'+code;
}
