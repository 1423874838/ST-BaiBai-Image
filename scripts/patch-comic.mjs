#!/usr/bin/env node
/**
 * ST-BaiBai-Image 漫画模式自动补丁脚本（抗压缩变量名变化 + 兼容 CRLF/LF）
 * 功能：
 * 1. 新增「漫画对白气泡」开关（comicDialogue，默认开启）：
 *    - 开启时按《漫画世界书770》规范生成简体中文对白气泡/心声/旁白/拟音与段末 Text:，
 *      保留运行时 Text:/气泡标签，自动去除漫画模式下的 no text 质量词与 text 负面词。
 *    - 关闭时恢复原版纯视觉无对白漫画模式。
 * 2. 新增「漫画色彩模式」选项（comicColorMode：color 全彩漫画 / monochrome 黑白漫画）：
 *    - 全彩漫画：保持原版全彩规则与角色固有色彩。
 *    - 黑白漫画：按《漫画世界书770》黑白脱色规范输出灰阶、网点与明暗对比，
 *      生图时自动附加 monochrome, greyscale, screentone 并排除彩色词。
 * 3. 自动更新 manifest.json 版本号/缓存参数与插件内置更新源地址（支持 GITHUB_REPOSITORY / FORK_REPO）。
 * 4. 内置 ES 模块语法校验与补丁断言，任一锚点未命中即报错退出，防止推送损坏构建。
 */

import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const ROOT = process.cwd();
const JS_PATH = path.join(ROOT, "dist", "index.js");
const MANIFEST_PATH = path.join(ROOT, "manifest.json");
const FORK_REPO = (process.env.FORK_REPO || process.env.GITHUB_REPOSITORY || "").trim();

const DIALOGUE_CONTRACT = [
  "【文字、对白与气泡演出契约（简体中文）】",
  "1. 对白语言：对白、心声、旁白、拟音一律写成简体中文并写入对应段末的 Text:（正文为其他语种时先译成自然简体中文，保留原意、语气与标点节奏；不出现日文假名或繁体字，拟音用中文拟声词）。本页任一段含 Text: 时，Base 行必须写 text, chinese text；整页无 Text: 时不写。",
  "2. 标记转译与排版方向：气泡与文字类型词只用 speech bubble、thought bubble、narration、sound effects；语气写在人物段用 shouting、whispering、trembling；文字方向只用 縦書き、横書き。对话→speech bubble, 縦書き（强烈语气/怒喊加 shouting，耳语加 whispering，发抖加 trembling）；思考/心声→thought bubble, 縦書き；音效/拟音→sound effects（不加气泡）；客观叙述/时空提示→narration, 横書き（禁止塞入抒情描写）。对白与心声按日漫 縦書き（列序右→左）；旁白框、屏幕/信件道具字及外语对白用 横書き。每条预期气泡须在 Text: 之前的视觉部分写明 縦書き 或 横書き，不可省略；縦書き/横書き、气泡说明与编号绝不写进 Text:。",
  "3. 气泡外形、位置与指向：类型词表达不了的气泡形状、位置与尾向用英文完整句描述（对白靠近发言人、尾巴指向嘴巴，如 The speech bubble is in the upper right of the panel, and its tail points to her mouth.；心声尾巴指向头部；旁白与拟音无尾；远处声音加 The speech bubble has a dashed outline.；电话/广播/机械音加 The speech bubble is rectangular.；画外对白加 The speech bubble sits on the panel edge, and its tail points out of the panel.；无尾声源/画外音加 The speech bubble has no tail.；同一人物连续紧密两句加 The two speech bubbles are connected.）。同格多条文字按先读居右上、后读居左下排列，文字区让开脸与主动作。",
  "4. 原句落格、对话拆分与归属：保留正文对白、心声、独立拟音的原句文字、标点、归属与出现顺序；转译时剥掉外层「」**【】{}()等符号，Text: 后直接跟文本、严禁外包任何引号括号，Text: 后不得再追加任何视觉标签。若一句对白包含多段停顿或不是一口气说出的多段话，必须拆成多句（如「你好，我是工藤新一。」→拆为「你好」与「我是工藤新一。」）。同格同一人物多句对白共用一个 characters[] 条目，在 Text: 前的视觉部分写明多泡阅读次序与位置，Text: 后多句以空行(\\n\\n)分隔。可见人物的对白与心声归入该人物 characters[].tag 末尾的 \\nText:；旁白、拟音与画外对白归入 Base 行 tag 末尾的 \\nText:，不建立人物槽位。"
].join("\n");

const DIALOGUE_V2_ADDENDUM = [
  "【对白气泡 V2 输出格式补充】",
  "- Base 行(tag):本页任一段含 Text: 时，在 Base 行视觉词末尾写 text, chinese text；若存在旁白、独立拟音或画外对白，在 Base 视觉末尾写 narration, 横書き / sound effects / 画外 speech bubble 位置英文句，再于最末尾换行写 \\nText: 简体中文原文（多句空行 \\n\\n 分隔），其余视觉部分保持单行。",
  "- characters[].tag:该人物本格有对白或心声时，在视觉标签末尾写 speech bubble 或 thought bubble、縦書き(外语对白用 横書き)、必要语气词及位置尾向英文完整句，再换行写 \\nText: 剥掉外层引号括号的简体中文原文（多句以空行 \\n\\n 分隔，Text: 后不得再写视觉标签）；无对白则不写 Text:。",
  "- 示例片段:Base 含 text, chinese text；characters[0].tag 末尾为 speech bubble, 縦書き, The speech bubble is in the upper right of the panel, and its tail points to her mouth.\\nText: 欢迎回来。"
].join("\n");

const DIALOGUE_THINKING_ADDENDUM = [
  "【对白与气泡思考及自查补充】",
  "- 逐格规划时同步确认每格的文字来源与归属（对白/心声归对应 characters[].tag 末尾 \\nText:；旁白/拟音/画外对白归 Base 行末尾 \\nText:）。",
  "- 落笔前核对：本页有文字时 Base 行已写 text, chinese text；所有 Text: 均为简体中文且严禁外包「」**【】{}()等符号；每条预期气泡在 Text: 前均已写明气泡类型、縦書き/横書き 及位置尾向英文句，Text: 后不再追加视觉标签。"
].join("\n");

const MONO_COLOR_RULE =
  "14. 色彩与光影(黑白漫画脱色):当前处于黑白漫画模式。禁止在 Base、characters[].tag 及衣着/道具描述中使用具体色相词(blue/brown/pink/red/green/yellow/purple/orange/gold/cyan/warm light/青/茶/粉/红/蓝/绿等一律改写为 dark/light/white/black/grey 等灰阶明暗词);Base 必须写 monochrome, greyscale, screentone, manga(严禁写 full color);自适应使用网点纸(screentone)、高对比明暗与清晰墨线;各格只写光源方向和明暗对比,不写环境色。";

const MONO_SIMPLE_COLOR_RULE =
  "【色彩(黑白漫画脱色)】当前为黑白漫画模式：Base 必须写 monochrome, greyscale, screentone, manga（禁止 full color）；Base、人物与衣着中禁止出现具体色相词，统一改写为 dark/light/white/black/grey 等灰阶明暗词，只写光源方向、网点纸与明暗对比，不写环境色。";

function replaceOnce(code, regex, replacer, label, diagKeyword = "") {
  const flags = regex.flags.includes("g") ? regex.flags : regex.flags + "g";
  const re = new RegExp(regex.source, flags);
  const matches = [...code.matchAll(re)];
  if (matches.length !== 1) {
    if (diagKeyword) {
      const idx = code.indexOf(diagKeyword);
      if (idx >= 0) {
        console.error(`[patch-comic] Diagnostic snippet around "${diagKeyword}":\n`, code.slice(Math.max(0, idx - 80), idx + 320));
      }
    }
    throw new Error(`[patch-comic] Anchor "${label}" expected 1 match, found ${matches.length}`);
  }
  const next = code.replace(regex, replacer);
  if (next === code) {
    throw new Error(`[patch-comic] Anchor "${label}" produced no change`);
  }
  console.log(`OK [${label}]`);
  return next;
}

function main() {
  if (!fs.existsSync(JS_PATH)) {
    throw new Error(`dist/index.js not found at ${JS_PATH}`);
  }
  // 统一将 CRLF 转为 LF，避免 Git 检出或跨平台换行符差异导致多行正则失配
  let code = fs.readFileSync(JS_PATH, "utf8").replace(/\r\n/g, "\n");

  // 1. Aw(e): normalize ", Text:" -> "\nText:" so wardrobe/outfit insertions stay before \nText:
  code = replaceOnce(
    code,
    /function (?<fn>[\w$]+)\(e\)\{const t=e\.search\(\/\\nText:\/i\),n=t<0\?e:e\.slice\(0,t\),i=t<0\?"":e\.slice\(t\);return (?<zn>[\w$]+)\(n\)\.filter\(s=>!\/\^character name\\s\*\\\(\(\?:copyright\|work\) name\\\)\$\/i\.test\(s\)\)\.join\(", "\)\+i\}/,
    (_, fn, zn) =>
      `function ${fn}(e){const r=e.replace(/\\r\\n?/g,\`\\n\`).replace(/,\\s*Text:/gi,\`\\nText:\`),t=r.search(/\\nText:/i),n=t<0?r:r.slice(0,t),i=t<0?"":r.slice(t);return ${zn}(n).filter(s=>!/^character name\\s*\\((?:copyright|work) name\\)$/i.test(s)).join(", ")+i}`,
    "Aw normalize Text:",
    "character name"
  );

  // 2. Quality tags (Oc) & Default negative prompt (Z1)
  code = replaceOnce(
    code,
    /function (?<oc>[\w$]+)\(e\)\{return (?<gu>[\w$]+)\(e\)\?\.quality\.trim\(\)\|\|e\.qualityTags\.trim\(\)\|\|(?<pc>[\w$]+)\(e\.model\)\}function (?<z1>[\w$]+)\(e\)\{const n=\k<gu>\(e\)\?\.negative\.trim\(\)\|\|e\.undesiredContent\.trim\(\);if\(n\)return n;const i=(?<no>[\w$]+)\(e\.model\);if\(!e\.comicMode\|\|!(?<sn>[\w$]+)\(e\.model\)\|\|(?<lo>[\w$]+)\(e\.model\)\)return i;const s=new Set\(\["multiple views","multiple scenes","comic","screentone","halftone","dithering"\]\);return i\.split\(","\)\.map\(o=>o\.trim\(\)\)\.filter\(o=>!s\.has\(o\.toLowerCase\(\)\)\)\.join\(", "\)\}/,
    (...args) => {
      const { oc, gu, pc, z1, no, sn, lo } = args.at(-1);
      return (
        `function ${oc}(e){const t=${gu}(e)?.quality.trim()||e.qualityTags.trim()||${pc}(e.model);return e.comicMode&&${sn}(e.model)&&e.comicDialogue!==!1?t.split(",").map(n=>n.trim()).filter(n=>n&&!/^no\\s+text$/i.test(n)).join(", "):t}` +
        `function ${z1}(e){const m=e.comicMode&&${sn}(e.model)&&e.comicColorMode==="monochrome",c=r=>m?[r,"color, colorful, vibrant colors"].filter(Boolean).join(", "):r,n=${gu}(e)?.negative.trim()||e.undesiredContent.trim();if(n)return c(n);const i=${no}(e.model);if(!e.comicMode||!${sn}(e.model)||${lo}(e.model))return i;const s=new Set(["multiple views","multiple scenes","comic","screentone","halftone","dithering",...e.comicDialogue!==!1?["text","speech bubble","thought bubble"]:[]]);return c(i.split(",").map(o=>o.trim()).filter(o=>!s.has(o.toLowerCase())).join(", "))}`
      );
    },
    "Quality & Negative comic dialogue + monochrome support",
    '"multiple views","multiple scenes"'
  );

  // 3a. Base prompt builder (Lc) — 独立匹配，不再与 tk 强绑定
  code = replaceOnce(
    code,
    /function (?<lc>[\w$]+)\(e,t,n=""\)\{if\(e\.comicMode&&(?<sn>[\w$]+)\(e\.model\)\)\{const a=(?<ia>[\w$]+)\(t\),r=\/\^\\s\*\(\?:<image>\\s\*\)\?@\(\?:page\|position\)\\b\/i\.test\(t\),l=a\?(?<qh>[\w$]+)\(a\):t\.trim\(\)\.replace\(\/\^<image>\\s\*\/i,""\)\.replace\(\/\\s\*<\\\/image>\$\/i,""\);if\(r&&!a\)return (?<sm>[\w$]+)\(l\);const u=(?<nc>[\w$]+)\(l\)\.replace\(\/\\s\*\\n\+\\s\*\/g,", "\);return\[(?<xf>[\w$]+)\(e\),u,(?<oc>[\w$]+)\(e\)\]\.filter\(Boolean\)\.join\(", "\)\}const i=\k<xf>\(e\),s=\k<oc>\(e\),o=\[i,t\.trim\(\),s\]\.filter\(Boolean\)\.join\(", "\);return (?<yr>[\w$]+)\(e\.model\)&&n\.trim\(\)\?`\$\{o\}\. \$\{n\.trim\(\)\}`:o\}/,
    (...args) => {
      const { lc, sn, ia, qh, sm, nc, xf, oc, yr } = args.at(-1);
      return `function ${lc}(e,t,n=""){if(e.comicMode&&${sn}(e.model)){const a=${ia}(t),r=/^\\s*(?:<image>\\s*)?@(?:page|position)\\b/i.test(t),l=a?${qh}(a):t.trim().replace(/^<image>\\s*/i,"").replace(/\\s*<\\/image>$/i,""),d=e.comicDialogue!==!1,m=e.comicColorMode==="monochrome",f=v=>m?["monochrome, greyscale, screentone",v.replace(/(?:^|,\\s*)full\\s+color(?=\\s*(?:,|$))/gi,"").replace(/^,\\s*|\\s*,$/g,"")].filter(Boolean).join(", "):v;if(r&&!a)return d?f(l):${sm}(l);if(d){const k=l.replace(/\\r\\n?/g,\`\\n\`).replace(/,\\s*Text:/gi,\`\\nText:\`),x=k.search(/(?:^|\\n)Text:/i),b=x>=0?k.slice(0,x).trim():k.trim(),y=x>=0?k.slice(x).replace(/^\\n+/,""):"",u=f(b.replace(/\\s*\\n+\\s*/g,", ")),v=[${xf}(e),u,${oc}(e)].filter(Boolean).join(", ");return y?\`\${v}\\n\${y}\`:v}const u=f(${nc}(l).replace(/\\s*\\n+\\s*/g,", "));return[${xf}(e),u,${oc}(e)].filter(Boolean).join(", ")}const i=${xf}(e),s=${oc}(e),o=[i,t.trim(),s].filter(Boolean).join(", ");return ${yr}(e.model)&&n.trim()?\`\${o}. \${n.trim()}\`:o}`;
    },
    "Lc comic dialogue + monochrome base prompt",
    'if(e.comicMode&&'
  );

  // 3b. Character caption builder (tk) — 独立匹配
  code = replaceOnce(
    code,
    /function (?<tk>[\w$]+)\(e\)\{const t=e\.tag\.replace\(\/\\r\\n\?\/g,`\n`\)\.replace\(\/,\\s\*Text:\/g,`\nText:`\),n=t\.indexOf\(`\nText:`\),/,
    (...args) => {
      const { tk } = args.at(-1);
      return `function ${tk}(e){const t=e.tag.replace(/\\r\\n?/g,\`\\n\`).replace(/,\\s*Text:/gi,\`\\nText:\`),n=t.search(/(?:^|\\n)Text:/i),`;
    },
    "tk character caption Text: normalization",
    "e.tag.replace("
  );

  // 4. E1 char_caption builder: only strip character Text:/bubbles when comicDialogue === false
  code = replaceOnce(
    code,
    /char_caption:(?<tk>[\w$]+)\((?<h>[\w$]+)\?\{\.\.\.(?<b>[\w$]+),tag:(?<nc>[\w$]+)\(\k<b>\.tag\),nl:\k<nc>\(\k<b>\.nl\)\}:\k<b>\)/,
    (...args) => {
      const { tk, h, b, nc } = args.at(-1);
      return `char_caption:${tk}(${h}&&e.comicDialogue===!1?{...${b},tag:${nc}(${b}.tag),nl:${nc}(${b}.nl)}:${b})`;
    },
    "E1 char_caption conditional strip",
    "char_caption:"
  );

  // 5. Render profile helper (wg/Kb): set text dynamically based on comicDialogue !== false
  code = replaceOnce(
    code,
    /function (?<wg>[\w$]+)\(e,t="nai"\)\{return\{mode:t==="nai"&&e\.comicMode&&e\.model\.includes\("nai-diffusion-5"\)\?"comic-v2":"illustration",text:!1\}\}/,
    (...args) => {
      const { wg } = args.at(-1);
      return `function ${wg}(e,t="nai"){const n=t==="nai"&&e.comicMode&&e.model.includes("nai-diffusion-5");return{mode:n?"comic-v2":"illustration",text:n&&e.comicDialogue!==!1}}`;
    },
    "Render profile text flag",
    '"comic-v2":"illustration",text:!1'
  );

  // 6. Default NAI config + settings normalization/migration
  code = replaceOnce(
    code,
    /comicPanelStyle:"eromanga",comicGutter:"bleed",comicAntiPossession:!1,/,
    'comicPanelStyle:"eromanga",comicGutter:"bleed",comicDialogue:!0,comicColorMode:"color",comicAntiPossession:!1,',
    "Default NAI settings",
    'comicPanelStyle:"eromanga"'
  );

  code = replaceOnce(
    code,
    /comicAntiPossession:typeof i\.comicAntiPossession=="boolean"\?i\.comicAntiPossession:t\.comicAntiPossession,/,
    'comicDialogue:typeof i.comicDialogue=="boolean"?i.comicDialogue:t.comicDialogue,comicColorMode:i.comicColorMode==="monochrome"?"monochrome":"color",comicAntiPossession:typeof i.comicAntiPossession=="boolean"?i.comicAntiPossession:t.comicAntiPossession,',
    "Settings normalization/migration",
    "comicAntiPossession:typeof"
  );

  // 7. ex(e) (Section 5 comic style/gutter/color rules): switch rule 14 between full color and monochrome
  code = replaceOnce(
    code,
    /i\.push\("14\. 色彩与光影\(全彩\):页面用 full color;人物保持本镜头已确认的发色、瞳色与服装色，包含正文明确的临时变化。"\),/,
    () =>
      `i.push(e.comicColorMode==="monochrome"?${JSON.stringify(MONO_COLOR_RULE)}:"14. 色彩与光影(全彩):页面用 full color;人物保持本镜头已确认的发色、瞳色与服装色，包含正文明确的临时变化。"),`,
    "ex(e) dynamic color/monochrome rule 14",
    "14. 色彩与光影(全彩)"
  );

  // 8. K$ (standard/fast comic spec assembly): inject dialogue rules dynamically when comicDialogue !== false
  code = replaceOnce(
    code,
    /if\((?<rd>[\w$]+)\(n,i\)\)\{let r=(?<tx>[\w$]+)\+(?<ex>[\w$]+)\(i\.nai\)\+`\n\n`\+(?<jg>[\w$]+);/,
    (...args) => {
      const { rd, tx, ex, jg } = args.at(-1);
      return (
        `if(${rd}(n,i)){let r=${tx}+${ex}(i.nai)+\`\\n\\n\`+${jg};` +
        `if(i.nai.comicDialogue!==!1){` +
        `r=r.replace("只用画面讲故事。对白情绪用动作与表情表达，省略文字、气泡、旁白和拟音。",${JSON.stringify(DIALOGUE_CONTRACT)})` +
        `.replace("禁止换行、禁止 <image> 包装、禁止 @page/@panel/@character 等任何标记。","禁止 <image> 包装、禁止 @page/@panel/@character 等旧标记；仅含旁白/拟音/画外对白时在最末尾换行写 \\\\nText: 原文。")` +
        `+\`\\n\\n\`+${JSON.stringify(DIALOGUE_V2_ADDENDUM)};` +
        `}`
      );
    },
    "K$ dynamic dialogue injection",
    "━━━ 六、附加规则"
  );

  // 9. K$ extra rules line
  code = replaceOnce(
    code,
    /以下自然语言画面要求优先于默认取舍,但不改变输出格式、标记对应、数量和纯视觉叙事要求。/,
    '以下自然语言画面要求优先于默认取舍,但不改变输出格式、标记对应、数量与当前对白设置。',
    "K$ extra rules wording"
  );

  // 10. Y$ (V2 & streaming thinking checklist)
  code = replaceOnce(
    code,
    /function (?<yfn>[\w$]+)\(e,t,n,i,s\)\{if\(i\.backend==="nai"\)\{if\((?<rd>[\w$]+)\(n,i\)\)return s==="fixed-markers"\?(?<jfn>[\w$]+):(?<nx>[\w$]+);/,
    (...args) => {
      const { yfn, rd, jfn, nx } = args.at(-1);
      return `function ${yfn}(e,t,n,i,s){if(i.backend==="nai"){if(${rd}(n,i)){const c=s==="fixed-markers"?${jfn}:${nx};return i.nai.comicDialogue!==!1?c+\`\\n\\n\`+${JSON.stringify(DIALOGUE_THINKING_ADDENDUM)}:c}`;
    },
    "Y$ dynamic dialogue thinking checklist",
    'return s==="fixed-markers"?'
  );

  // 11. q$ (simple mode) & H$ (simple mode skeleton example)
  code = replaceOnce(
    code,
    /,(?<jg>[\w$]+),f,(`【角色与状态】[\s\S]*?`),"【色彩】full color，保留本镜头已确认的发色、瞳色与服装主色，包含正文明确的临时变化。"\];return t\.comicExtraRules\?\.trim\(\)&&h\.push\(`【用户附加规则】以下内容原样保留，画面要求优先于默认取舍，但不改变JSON格式、标记对应和纯视觉叙事要求。/,
    (...args) => {
      const jg = args[1];
      const mid = args[2];
      return (
        `,t.comicDialogue!==!1?${jg}.replace("只用画面讲故事。对白情绪用动作与表情表达，省略文字、气泡、旁白和拟音。",${JSON.stringify(DIALOGUE_CONTRACT)})+\`\\n\\n\`+${JSON.stringify(DIALOGUE_V2_ADDENDUM)}:${jg},f,${mid},` +
        `t.comicColorMode==="monochrome"?${JSON.stringify(MONO_SIMPLE_COLOR_RULE)}:"【色彩】full color，保留本镜头已确认的发色、瞳色与服装主色，包含正文明确的临时变化。"];` +
        `return t.comicExtraRules?.trim()&&h.push(\`【用户附加规则】以下内容原样保留，画面要求优先于默认取舍，但不改变JSON格式、标记对应与当前对白设置。`
      );
    },
    "q$ simple mode dynamic dialogue + monochrome",
    "【色彩】full color"
  );

  code = replaceOnce(
    code,
    /o=r=>`girl, long black hair, blue eyes, \$\{s\[r\]\.action\}, \$\{s\[r\]\.shot\}`,a=`SFW, 1girl, comic, \$\{i\} panels, \$\{s\.map\(r=>`\$\{r\.layout\} \$\{r\.shot\}, \$\{r\.action\}`\)\.join\(", "\)\}, full color, afternoon light, high complexity`;/,
    'o=r=>`${e.comicColorMode==="monochrome"?"girl, long dark hair, dark eyes":"girl, long black hair, blue eyes"}, ${s[r].action}, ${s[r].shot}${e.comicDialogue!==!1&&r===0?", speech bubble, 縦書き, The speech bubble is in the upper right of the panel, and its tail points to her mouth.\\nText: 欢迎回来。":""}`,a=`SFW, 1girl, comic, ${i} panels, ${s.map(r=>`${r.layout} ${r.shot}, ${r.action}`).join(", ")}, ${e.comicColorMode==="monochrome"?"monochrome, greyscale, screentone, high contrast":"full color, afternoon light"}, high complexity${e.comicDialogue!==!1?", text, chinese text":""}`;',
    "H$ simple mode dynamic example",
    "afternoon light, high complexity"
  );

  // 12. Vue UI: inject「漫画对白气泡」switch &「漫画色彩模式」select right before「减弱同人角色带入的原作画风」
  code = replaceOnce(
    code,
    /(?<m>[\w$]+)\.value\?\((?<w>[\w$]+)\(\),(?<s>[\w$]+)\("div",(?<d4>[\w$]+),\[(?<cache>[\w$]+)\[\d+\]\|\|\(\k<cache>\[\d+\]=(?<c>[\w$]+)\("span",\{class:"bbi-field-label"\},"留白方案",-1\)\),(?<n>[\w$]+)\((?<pt>[\w$]+),\{modelValue:(?<ot>[\w$]+)\.value,"onUpdate:modelValue":\k<cache>\[\d+\]\|\|\(\k<cache>\[\d+\]=(?<W>[\w$]+)=>\k<ot>\.value=\k<W>\),options:(?<j>[\w$]+)\((?<oe>[\w$]+)\),"aria-label":"留白方案"\},null,8,\["modelValue","options"\]\)\]\)\):(?<K>[\w$]+)\("",!0\),\k<m>\.value\?\(\k<w>\(\),\k<s>\("p",(?<x4>[\w$]+)," 留白决定画格之间和页面边缘如何分隔。"\+(?<R>[\w$]+)\((?<at>[\w$]+)\.value\.description\),1\)\):\k<K>\("",!0\),(?=\k<m>\.value&&(?<qe>[\w$]+)\.value!=="simple"\?\(\k<w>\(\),\k<s>\("label",[\w$]+,\[\k<cache>\[\d+\]\|\|\(\k<cache>\[\d+\]=\k<c>\("span",\{class:"bbi-field-label"\},"减弱同人角色带入的原作画风",-1\)\),(?<we>[\w$]+)\(\k<c>\("input",\{"onUpdate:modelValue":\k<cache>\[\d+\]\|\|\(\k<cache>\[\d+\]=\k<W>=>\k<j>\((?<g>[\w$]+)\)\.nai\.comicAntiPossession=\k<W>\),type:"checkbox",class:"bbi-checkbox"\},null,512\),\[\[(?<ut>[\w$]+),\k<j>\(\k<g>\)\.nai\.comicAntiPossession\]\]\)\]\)\))/,
    (match, ...args) => {
      const { m, w, s, c, n, pt, W, j, K, we, g, ut } = args.at(-1);
      const dialogueUi =
        `${m}.value?(${w}(),${s}("label",{key:"bbi-comic-dialogue",class:"bbi-switch-row"},[${c}("span",{class:"bbi-field-label"},"漫画对白气泡"),${we}(${c}("input",{"onUpdate:modelValue":${W}=>${j}(${g}).nai.comicDialogue=${W},type:"checkbox",class:"bbi-checkbox"},null,512),[[${ut},${j}(${g}).nai.comicDialogue!==!1]])])):${K}("",!0),` +
        `${m}.value?(${w}(),${s}("p",{key:"bbi-comic-dialogue-hint",class:"bbi-field-hint"},"开启后按日漫气泡规范生成简体中文对白、心声、旁白与拟音，并保留 Text: 与气泡标签；关闭则恢复纯视觉无对白漫画。")):${K}("",!0),`;
      const colorUi =
        `${m}.value?(${w}(),${s}("div",{key:"bbi-comic-color",class:"bbi-select-row"},[${c}("span",{class:"bbi-field-label"},"漫画色彩模式"),${n}(${pt},{modelValue:${j}(${g}).nai.comicColorMode==="monochrome"?"monochrome":"color","onUpdate:modelValue":${W}=>${j}(${g}).nai.comicColorMode=${W}==="monochrome"?"monochrome":"color",options:[{value:"color",label:"全彩漫画(默认)"},{value:"monochrome",label:"黑白漫画(网点脱色)"}],"aria-label":"漫画色彩模式"},null,8,["modelValue"])])):${K}("",!0),` +
        `${m}.value?(${w}(),${s}("p",{key:"bbi-comic-color-hint",class:"bbi-field-hint"},${j}(${g}).nai.comicColorMode==="monochrome"?"黑白漫画模式：按灰阶网点脱色规则生成提示词，生图时自动附加 monochrome/screentone 并排除彩色词。":"全彩漫画模式：保持角色固有发色、瞳色与服装色彩及连续场景环境光。",1)):${K}("",!0),`;
      return `${match}${dialogueUi}${colorUi}`;
    },
    "Vue UI comicDialogue switch & comicColorMode select",
    "减弱同人角色带入的原作画风"
  );

  // 13. Update comicMode UI hint text (optional soft replacement)
  code = code.replace(
    "插件分开传入页面布局和各格人物，用动作与表情表现剧情，画面不加对白。",
    "插件分开传入页面布局和各格人物，支持切换中文对白气泡及全彩/黑白漫画模式。"
  );

  // 14. Optional: redirect plugin's built-in update checker URL to this Fork
  if (FORK_REPO) {
    const upstreamRaw = "https://raw.githubusercontent.com/stilljy-commits/ST-BaiBai-Image/main/manifest.json";
    const forkRaw = `https://raw.githubusercontent.com/${FORK_REPO}/main/manifest.json`;
    if (code.includes(upstreamRaw)) {
      code = code.replaceAll(upstreamRaw, forkRaw);
      console.log(`OK [Update URL redirected -> ${forkRaw}]`);
    }
  }

  // 15. Syntax verification (ES Module compatible check via vm.Script)
  new vm.Script(code.replace(/\bimport\.meta\b/g, '({url:""})'), { filename: "dist/index.js" });
  console.log("OK [ESM syntax verification passed]");

  // 16. Post-patch assertions
  const assertions = [
    ["comicDialogue default", code.includes("comicDialogue:!0")],
    ["comicColorMode default", code.includes('comicColorMode:"color"')],
    ["Dialogue contract embedded", code.includes("【文字、对白与气泡演出契约（简体中文）】")],
    ["Monochrome rule embedded", code.includes("色彩与光影(黑白漫画脱色)")],
    ["UI dialogue switch", code.includes("漫画对白气泡")],
    ["UI color mode select", code.includes("漫画色彩模式")],
    ["Runtime conditional char_caption strip", code.includes("e.comicDialogue===!1")],
    ["Runtime quality no text filter", code.includes("!/^no\\s+text$/i.test(n)")],
    ["Runtime negative text exclusion", code.includes('"text","speech bubble","thought bubble"')],
    ["Runtime monochrome negative", code.includes("color, colorful, vibrant colors")]
  ];
  for (const [name, ok] of assertions) {
    if (!ok) throw new Error(`[patch-comic] Post-patch assertion failed: ${name}`);
  }
  console.log(`OK [All ${assertions.length} post-patch assertions passed]`);

  fs.writeFileSync(JS_PATH, code, "utf8");

  // 17. Update manifest.json
  if (fs.existsSync(MANIFEST_PATH)) {
    const mf = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));
    const baseVer = String(mf.version || "0.4.35").replace(/-comic$/, "");
    mf.version = `${baseVer}-comic`;
    mf.js = `dist/index.js?ver=${mf.version}`;
    if (FORK_REPO) {
      mf.homePage = `https://github.com/${FORK_REPO}`;
    }
    const patchNote = "自动补丁：新增「漫画对白气泡」开关（简体中文气泡与 Text: 支持）及「漫画色彩模式」（全彩/黑白网点脱色）选项。";
    const notes = Array.isArray(mf.release_notes) ? mf.release_notes : [];
    if (!notes.includes(patchNote)) {
      mf.release_notes = [patchNote, ...notes];
    }
    fs.writeFileSync(MANIFEST_PATH, JSON.stringify(mf, null, 2) + "\n", "utf8");
    console.log(`OK [manifest.json updated -> v${mf.version}]`);
  }
}

main();
