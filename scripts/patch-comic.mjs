#!/usr/bin/env node
/**
 * ST-BaiBai-Image 漫画模式自动补丁脚本（全动态变量捕获 + 兼容 CRLF/LF）
 * 特点：所有压缩后的函数名、参数名、局部变量名均通过正则动态捕获，不写死任何混淆标识符。
 */

import fs from "node:fs";
import { createHash } from "node:crypto";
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
  "4. 台词精简、拆分与归属：只提取当段核心台词，单个气泡内最多 12 个字，保留原意、语气、归属与出现顺序；转译时剥掉外层「」**【】{}()等符号，Text: 后直接跟文本、严禁外包任何引号括号，Text: 后不得再追加任何视觉标签。若一句对白包含多段停顿或不是一口气说出的多段话，必须拆成多句（如「你好，我是工藤新一。」→拆为「你好」与「我是工藤新一。」）。同格同一人物多句对白共用一个 characters[] 条目，在 Text: 前的视觉部分写明多泡阅读次序（先读居右上、后读居左下）与位置，Text: 后多句以空行(\\n\\n)分隔。可见人物的对白与心声归入该人物 characters[].tag 末尾的 \\nText:；手绘拟声词/拟音严禁放进 Base 行（否则全局注意力会把拟声词吸进角色对话气泡并在目标位置生成乱码），必须在 characters[] 中单独建立拟声词槽位（name 填 sfx_1/sfx_2，不计入 Base 人数；tag 写所属画格句 + sound effects, chinese text + 手绘白描边质感，严禁写 speech bubble 或 not inside a speech bubble，末尾写 \\nText: 中文拟声词；negative 必填 speech bubble, thought bubble, dialogue box, person, 1girl, 1boy, face；关闭 AI 默认角色位置时 center 必须紧贴发出声音或动作的部位旁边（避免甩到远处被旁边角色气泡吸走））；仅旁白框(narration)与画外对白归入 Base 行末尾 \\nText:。",
  "5. 气泡颜色与发言人发色严格绑定（黑白漫画模式时忽略此条）：谁说的话/谁的心声，就只能使用该发言人自己的发色作为气泡颜色（如粉发→pink、黑发→black、棕发→brown、金发→yellow、蓝发→blue 等），气泡内文字使用高对比度颜色（深色气泡配 white text，浅色气泡配 black text，例如 black speech bubble with white text / pink speech bubble with black text / brown speech bubble with white text）。落笔前必须逐格核对每个 characters[] 条目：确认该条目里的气泡颜色与当前角色自身发色完全一致，且英文位置尾向句中的气泡颜色词与标签一致，严禁把双方的气泡颜色写反或张冠李戴。"
].join("\n");

const DIALOGUE_V2_ADDENDUM = [
  "【对白气泡 V2 输出格式补充】",
  "- Base 行(tag):本页任一段含 Text: 时，在 Base 行视觉词末尾写 text, chinese text；严禁在 Base 行写手绘拟声词的描述或 Text:（防止被吸进角色气泡及引发乱码）；仅存在旁白框或画外对白时在 Base 视觉末尾写 narration, 横書き / 画外 speech bubble 位置英文句并附 \\nText:，其余视觉部分保持单行。",
  "- characters[].tag:该人物本格有对白或心声时，在视觉标签末尾写 speech bubble 或 thought bubble（全彩模式下严格绑定发言人发色与高对比字色，如 pink speech bubble with black text / black speech bubble with white text，黑白模式忽略颜色）、縦書き(外语对白用 横書き)、必要语气词及位置尾向英文完整句，再换行写 \\nText: 精简核心台词（单气泡最多 12 字，剥掉外层引号括号，多句以空行 \\n\\n 分隔，Text: 后不得再写视觉标签）；无对白则不写 Text:。",
  "- 独立拟声词槽位(characters[] 里的 sfx_1):{\"name\":\"sfx_1\",\"tag\":\"This is the wide horizontal panel at the bottom of the page. sound effects, chinese text, hand-drawn white-outlined Chinese sound effect lettering floating directly on the background, slightly tilted\\nText: 沙沙\",\"nl\":\"\",\"center\":{\"x\":0.85,\"y\":0.78},\"negative\":\"speech bubble, thought bubble, dialogue box, person, 1girl, 1boy, face\"}。",
  "- 示例片段:Base 含 text, chinese text；characters[0].tag 末尾为 pink speech bubble with black text, 縦書き, The pink speech bubble is in the upper right of the panel, and its tail points to her mouth.\\nText: 欢迎回来。"
].join("\n");

const OFFSCREEN_REACTION_RULE = [
  "【同场画外角色的 Q 版小头像】角色确实在场、本格主体画面没有拍到她，且正文需要交代她在这一刻的反应或发言时，可加一个小型 Q 版头像。它是本格的边角标记，不另开分格，不画第二具身体，不增加 Base 人数，也不触发回忆或想象云朵。同一角色已在本格主体中清晰出镜时省略。单人特写也可用这个方法交代另一方的反应。",
  "先确认头像主人和对白主人。甲说话、乙只作反应时，把乙的头像贴在甲的气泡外角，例如左下角；该泡仍属甲，颜色取甲的主发色，尾尖仍指甲。乙在画外说话时，可只呈现乙自己的对白气泡，乙的头像贴该泡外角，尾巴朝乙的画外位置；全彩时用乙的主发色，黑白时用灰阶。若乙有正式回答，把回答写进乙自己的气泡。无对白泡时可贴本格留白处。选角须避开正文、尾尖及下一泡的阅读入口。",
  "头像独立放进 characters[]，name 用 reaction_head_N，tag 写所属画格、头像主人的姓名或固定外貌、tiny chibi reaction head, head only 及具体角落。按此刻状态还原发型、头饰、眼神、眉口和脸朝向。嘴部正被占用时沿用原文可见口型和神态，不画成开口说话。成年角色在亲密情境中的口部动作按当下镜头与原文处理；未成年或年龄不明的角色用非露骨的表情反应。",
  "小字为可选项。漫画文字开启时，每个头像旁最多一条贴近头像的无框手写短注，状态词或简短回应均可，例如『一愣』或『知道啦』。全文限 1～5 个简体汉字，不加符号。在头像自己的 tag 中写 small borderless handwritten aside，再以插件的 Text: 格式收尾；头像只作表情或文字关闭时省略短注与 Text:。正式对白仍走原画外对白格式，只写一次；不要把短注加进旁人的气泡或分配给 sfx_N。",
].join(" ");

const BUBBLE_STATE_SCOPE = "当前楼层的衣着和空间状态只约束泡外人物。memory_scene_N 和 chibi_scene_N 的动作、位置和可见服装取自该气泡对应的叙述；只有原文明说延续同一套衣服时才沿用。";

// Exact default text from 0.4.46.4 for migrating saved presets.
const LEGACY_BUBBLE_PARAGRAPH = [
  "目标 P/M 文段中，角色口头讲述具体经历、在心中回忆具体往事，或想象具体情景，任一情况都触发 Q 版云朵气泡。旁白若明确写出角色想起什么事，即使没有对白也触发，尾随小圆泡指向回忆者的头部。只有『想起往事』等提示而无可辨认内容时，省略小场景。",
  "给云朵留出足够面积，尾随小圆泡连回所属人物。常规场景在 Base 所属格和独立 chibi_scene_1 中写明泡内人物、动作、对象、相对站位及必要道具。槽位写 inside a cloud-shaped thought bubble, chibi, super deformed, full body。双人复杂互动可拆 chibi_scene_1/2，在气泡区域内错开 center。固定外貌沿用角色设定，衣着和反应按泡内事件。",
].join("\n");

const BUBBLE_SCENE_TRIGGER = "【云朵气泡的画风】先判断泡内所画的事件。角色讲起或在心中想起确实发生过的具体往事，用云朵气泡画出回忆，尾随小圆泡指向回忆者。泡内沿用本页的全局画风、正常人物比例、线条与着色，独立槽命名 memory_scene_1、memory_scene_2 等；Base 和该回忆槽的视觉 tag 都不写 chibi、super deformed 或 Q 版。即使以对白讲述，往事仍按回忆处理。角色对尚未发生的事作假设、想象，或口述其他可视化的非回忆情景时，沿用 Q 版云朵与 chibi_scene_N，泡内写 chibi, super deformed, full body。同一段先回忆再设想时，按各自事件分别选画风。只笼统提及往事而无可画内容时，省略泡内小场景。";
const BUBBLE_SCENE_DETAILS = "给云朵留足空间，以 inside a cloud-shaped thought bubble 定位泡内场景。常规场景在 Base 所属格和对应的角色槽位写明动作、对象、相对站位及必要道具。双人可分槽并在泡内错开 center。角色面部入镜时按当时的反应写表情；外貌沿用角色设定，衣着取自泡内事件。仅对 Q 版槽应用下文标有 chibi_scene_N 的细则。";

const ADULT_BUBBLE_ACTION_RULE = [
  "【云朵内画面的取材】只读目标 P/M 文段中引出这个云朵的那段口述、回忆或想象。先分清泡外谁在讲述、回忆或想象，以及泡内谁在何处做什么，再把原文明示的主要动作写入对应角色的视觉 tag。表情、反应、道具和站位只作补充；原文只有反应时，保留已知细节，省略无法确定的动作或姿势。",
  "【泡内角色表情】逐一判断每位 Q 版角色在气泡所画瞬间的反应。面部入镜时，将原文明确描述或由当下反应支持的表情写成具体英文视觉 tag，放在对应的 chibi_scene_N.tag 内。同一槽位有多人时，把各自的表情紧跟在所属角色的动作之后。失落可用 downcast eyes, drooping eyebrows；明确NSFW场景中，按照原文情景输出性爱时的表情tag。眉眼、视线和嘴部须与当下情绪一致，不能把紧张、伤心或不适统一写成微笑，也不能照搬泡外讲述者的表情。原文缺少情绪线索时用 neutral expression；面部未入镜时省略表情 tag。",
  "泡内服装按每个角色分别判断：以原文明示的着装为先，其次用活动可确定的服装。例如在校上体育课且提到换好运动服，就画运动服；明确穿校服上课才写校服。只有地点、没有穿搭线索时，省略不确定的衣物 tag。场所、床铺和亲密气氛本身不构成裸露依据；明确 NSFW 画面的服装还须符合下文的可见部位要求。Base 如需提及服装，必须与该云朵槽位一致。",
  "别名、槽位名和 Q 版画风都不改变同一角色的年龄。",
  "【角色云朵气泡内的动作标签】仅当口述、回忆或想象的气泡画面明确描写性行为时，按该气泡原文选用具体英文动作 tag，写入对应 chibi_scene_N 的 tag。nsfw 只表示分级，不能替代动作。",
  "例如明确为四足跪姿后入时用 doggystyle；只明确口交时用 oral，原文能区分时用 fellatio 或 cunnilingus。只选原文支持的动作、姿势与对象；不因背面机位、暧昧对白或 Q 版画风推断性行为。",
  "【NSFW 云朵的可见部位】确认泡内画面本身明确为NSFW内容时，每位入镜 Q 版女性角色的 chibi_scene_N.tag 至少写明一处实际可见的裸露部位，从 bare buttocks、breasts out、visible vulva 中按该角色动作、原文和镜头选用。若同槽有多人，明确部位属于哪位角色。服装、遮挡和镜头须与选定部位一致，保留其余有原文依据的衣物，至少选一处即可。只将部位标签放在对应的泡内角色视觉 tag 中。",
  "双人拆槽时分别标明谁做动作、谁接受动作。此情形覆盖常规的 Base 动作双写：Base 画格句只定位云朵、泡内人数和构图，具体性行为 tag 只进入该云朵相关参与者的视觉 tag。不要复制给泡外人物、其他云朵、sfx_N 或 Text:。",
].join(" ");

const DIALOGUE_THINKING_ADDENDUM = [
  "【对白与气泡思考及自查补充】",
  OFFSCREEN_REACTION_RULE,
  "- 逐格规划时同步确认每格文字归属：对白/心声归对应角色槽位末尾 \\nText:；手绘拟声词必须建独立 sfx_N 槽位（带留白 center 与 negative:\"speech bubble, thought bubble, dialogue box, person, 1girl, 1boy, face\"，严禁放进 Base 行，也严禁在视觉词里写 not inside a speech bubble）；仅旁白/画外对白归 Base 行末尾。",
  "- 落笔前核对：全页分镜与格内多泡严格遵循日漫「从右到左、从上到下」阅读顺序（先发生/先说居右上、后反应居左下）；单气泡台词不超过 12 字；全彩模式下每条气泡颜色与发言人发色及英文位置句完全一致（不张冠李戴）；本页有文字时 Base 行已写 text, chinese text；所有 Text: 均为简体中文且严禁外包「」**【】{}()等符号；每条预期气泡在 Text: 前均已写明气泡类型、縦書き/横書き 及位置尾向英文句，Text: 后不再追加视觉标签。" + BUBBLE_SCENE_TRIGGER,
  BUBBLE_SCENE_DETAILS,
  ADULT_BUBBLE_ACTION_RULE
].join("\n");

const STATE_SPATIAL_REF_RULE = "【正文状态与空间分段捕捉、女角色胸部大小及生图前强制复述（必做）】\n正文会被多个 <details><summary>状态与衣着</summary>...</details> 及 <details><summary>角色空间状态</summary>...</details> 分割为不同文段，插件已自动按文段位置提取并附在正文末尾的「已捕获的正文状态与空间分段索引」中。\n每生成一张图（对应目标场景所在的 P 编号或 M 编号文段）前，必须先在 <thinking> 中严格执行以下复述，再输出该图的 JSON：\n1. 若目标场景文段存在对应的「状态与衣着」区块，必须先复述：\n   本张图包含角色的衣着为：（对应「状态与衣着」区块的完整 tag 内容）\n   随后在泡外对应人物的提示词（characters[].tag / wardrobe / outfitView 等）中直接使用其中「态：...」与「衣：...」的英文 tag 内容（黑白漫画模式下将具体色相词脱色为灰阶明暗词）。\n2. 若目标场景文段存在对应的「角色空间状态」区块，必须先复述：\n   本张图角色空间位置参考为：（对应「角色空间状态」区块的完整内容）\n   随后在紧接着生成的该图提示词（Base 布局、characters[].tag 姿态、interactions）中严格对齐泡外对应角色的「位置｜姿态｜朝向｜支点｜双手占用」，禁止违背或改写。\n3. 若目标场景文段同时处于某个「状态与衣着」区块与某个「角色空间状态」区块内，则必须同时复述上述两句，缺一不可。\n4. 【女角色胸部大小必复述与必填 tag】除上述内容外，每张图生成前还必须先输出当前场景内所有出场女角色的胸部大小，格式例如：\n   本张图女角色胸部大小：（角色1：A罩杯，角色2：D罩杯）\n   同时硬性规定：生成的图片 tag 中，每位女角色的 characters[].tag（或 V1 @character 段）必须显式加上与该罩杯/设定对应的英文胸部大小提示词（例如 A罩杯必须加上 A cup 或 flat chest / small breasts；B罩杯加 B cup / small breasts；C罩杯加 C cup / medium breasts；D罩杯及以上加 D cup / large breasts / huge breasts 等），严禁遗漏。\n（注：简单模式下若正文包含上述区块或出场女角色，允许且必须在 JSON 之前输出仅含上述复述句的简短 <thinking>...</thinking> 块。）" + "\n" + BUBBLE_STATE_SCOPE;

const STATE_SPATIAL_THINKING = "- 【每图必做复述】在写每张图 JSON 前，核对「已捕获的正文状态与空间分段索引」中该 P/M 文段对应的状态块：有「状态与衣着」则先复述「本张图包含角色的衣着为：（对应tag内容）」，有「角色空间状态」则先复述「本张图角色空间位置参考为：（对应内容）」（二者同时存在则同时复述），并且必须输出当前场景内所有女角色的胸部大小（如「本张图女角色胸部大小：（角色1：A罩杯，角色2：D罩杯）」），随后按复述内容写泡外人物的衣着、空间姿态，并确保每位女角色的 tag 中都显式加上对应的英文胸部大小提示词（如 A cup / flat chest / small breasts / medium breasts / large breasts 等）。" + "\n" + BUBBLE_STATE_SCOPE;

const MONO_COLOR_RULE =
  "14. 色彩与光影(黑白漫画脱色):当前处于黑白漫画模式。禁止在 Base、characters[].tag 及衣着/道具描述中使用具体色相词(blue/brown/pink/red/green/yellow/purple/orange/gold/cyan/warm light/青/茶/粉/红/蓝/绿等一律改写为 dark/light/white/black/grey 等灰阶明暗词);Base 必须写 monochrome, greyscale, screentone, manga(严禁写 full color);自适应使用网点纸(screentone)、高对比明暗与清晰墨线;各格只写光源方向和明暗对比,不写环境色。";

const MONO_SIMPLE_COLOR_RULE =
  "【色彩(黑白漫画脱色)】当前为黑白漫画模式：Base 必须写 monochrome, greyscale, screentone, manga（禁止 full color）；Base、人物与衣着中禁止出现具体色相词，统一改写为 dark/light/white/black/grey 等灰阶明暗词，只写光源方向、网点纸与明暗对比，不写环境色。";

const DEFAULT_CUSTOM_PANEL_STYLES = [
  {
    id: "custom_romcom_daily",
    label: "日式男性向恋爱漫画（专业重构）",
    description:
      "日式右开本非对称五大版面、高频声源拟声词、跨格出框、发言人气泡配色与云朵气泡。",
    rule: [
      "日式男性向恋爱漫画（专业重构）分镜稿。以读者在这一页看见和理解的顺序组织画面，采用商业日漫的高张力非对称版面与声源拟声词演出。保留当前预设的人物造型、线条和着色。",
      "【1　取舍原文】先确定这页结束时，读者比开头多知道了什么。只取原文支持的事件、说话人和反应。每格画一个可定格的瞬间。先保住事件因果、人物归属和阅读顺序，再选择版面效果。按插件原有格式直接输出，规划过程不写进图或台词。",
      "【2　分配镜头】先找本页最值得读者停留的一格。决定关系变化的动作、第一次看清的神情或关键答复可以占大格。铺垫、动作细节和短促反应使用小格，信息足够就收页。一次递物通常只需读清“谁递给谁”和“对方怎样回应”，不必拆成逐帧动作。",
      "恋爱戏用可见的表演呈现潜台词。原文写迟疑，可在答话前留一格手停在半空或视线移开的无言反应。相同机位可以重复，前提是第二格有读者能辨认的变化。删除后不影响理解或情绪停顿的格直接合并。不要为了增加格数虚构下一步动作。",
      "【3　五大商业日漫非对称版面与跨格出框（拒绝均分呆板格）】整页严格遵循右开本「从右到左、从上到下」阅读路径：先读完上排，再转下一排最右，以清晰格沟区分排组。整页铺满边到边并保持窄沟（edge to edge, narrow gutters），严禁整页机械堆砌等宽等高的四宫格或均分横条，也避免相邻两页重复同一种版面骨架。Base 依实际阅读顺序用英文写整体版面、总格数和各格唯一位置句、景别、主体、事件；角色、对白和拟声词槽位复用所属格的位置句。云朵、对白泡、拟声词、装饰性出框不计格数，承载独立瞬间且有格框的插格计一格。",
      "按本页剧情张力主动选用并轮换以下五种主版面：",
      "A　经典三段式景别呼吸（日常对话/约会推进）：采用清晰黑实线框与极窄白沟（crisp solid black borders, narrow white gutters）。常用顶排「右窄空镜/竖格＋左宽双人中景」定场，中排做「大特写→中远景→侧脸近景」的三格景别呼吸切换，底排用通栏宽格交代结果或背影余韵；排数和格数按原文信息量灵活增减，两人动作清楚时可同格完成问答。",
      "B　满幅出血特写＋悬浮眼神小格（细腻小动作/贴近暧昧）：将最具张力的肢体小动作或贴近瞬间画成满幅出血主格（full-bleed panel），在主格偏左或左右边缘嵌入窄竖条悬浮眼神/微表情反应小格（floating narrow vertical eye/face reaction inset），确保读者视线先落主焦点再入反应插格（不抢先剧透）；底排大出血近景也可在右下角嵌一枚内收动作小格交代贴近瞬间。",
      "C　纵贯前景大立绘破框压格（人物亮相/情绪主导）：将核心人物锚定在右侧纵贯大半页的前景主立绘，右栏先读，左栏自上而下排布多格不规则小格（俯拍双人、局部道具特写、反打反应等）推进交互。前景立绘直接破框压在左侧黑框与白沟之上。",
      "D　黑沟/无框羽化转场（回忆/幻想/强烈情绪沉溺）：情绪沉溺、回忆或幻想桥段将白沟切为纯黑底黑沟（black gutters, dark page background），主画面与大脸情绪特写之间取消硬黑框改用柔边羽化交叠（borderless panels with soft feathered blend），配矩形硬边旁白框（rectangular narration box）；场景切回现实时，可在底部用关键道具居中对切两半的对称过渡格（split symmetric transition panel）或复现先前物件衔接，中段可穿插一格局部 Q 版吐槽小格制造反差。由角色讲述或想起的具体情景按下文云朵规则处理。",
      "E　高潮整页单格（Full-Page Splash）：表白、惊艳定格、强情绪爆发或亲密高潮瞬间取消分格，整页单格大画幅（full page comic）配极致光影、集中线或星芒柔光，按原文声源与情绪配手绘拟声词和气泡（单轮最多两页）。连续多页时，可用前页末格抛悬念，下一页右上首格揭示原文已有的答案。",
      "- 精细跨格出框规则（Outside Border / Breaking Frame）：多格页在版面 C 纵贯压格、女主惊艳回眸/贴近镜头、大幅抬手/递物或强张力主格时主动运用出框（远景定场格与拥挤小格不出框）。须在 Base 对应画格句与该角色 characters[].tag 中同时写 outside border, breaking frame 并指明具体越框部位与方向（如 her head and flowing hair extend cleanly past the top black border / her upper body and shoulder overlap the black panel borders cleanly, drawn on top of the frame lines）。出框部位必须完整覆盖在黑框与窄沟之上、绝不被黑线截断，且绝不遮挡格沟转折、相邻格人物五官或对白尾尖。",
      "遇到跨栏、插格或破框，沿格沟试读一遍；若“先读左侧反应还是右下动作”有歧义，就改用清晰横排。三格问答示意：右上两人同框、甲发问 → 左上乙停顿 → 下方通栏乙回答（仅作顺序示例，内容须从本段取材）。",
      "【4　调度和连续性】先确定同场人物位于画面哪侧、面向谁、谁拿着什么。近景保留辨认对象所需的一处线索，如另一人肩部、发丝或同一件道具，避免双人互动中切出孤立单人中景。视线反打须相接。换到互动轴另一侧之前，用正面中性机位、较宽全景或可见的人物移动重新交代站位。",
      "区分人物自己的左手与画面左侧。涉及交接，只写这一瞬间谁伸手、谁握住物件、支点在哪里，下一格从上一格结果开始。肩、肘、腕的方向应能连成相容的姿态。裁切掉的肢体或衣物省略。同一原地场景保留一处稳定背景参照，细节集中在表情、接触点或关键物件上。",
      "【5　五类日漫气泡与文字演出】先从原文确定每句由谁说、对谁说，再安排气泡。每个角色只在所属格的角色槽位末尾写自己的 Text:，每泡对应一句，单泡最多 12 字，角色槽位声明的气泡数须与 Text: 句数严格 1:1 相等（严禁多声明空气泡）。优先保留原句意图和语气；听者特写仍可呈现对方的画外对白，尾巴朝发声的画外方向。",
      "同排气泡先右后左，换排从右重新开始。全彩用发言者主发色，英文气泡 tag 与英文位置句使用同一颜色名，字色用对比清楚的黑或白；相同发色靠位置和尾尖区分，发色不明用中性色；黑白页使用灰阶。对白尾尖指嘴，心声小圆泡指头，旁白用无尾矩形框（rectangular narration box）。若尾巴交叉，先移动气泡或拆格，保留对话次序。",
      "按情绪精准匹配五类气泡与文字载体：",
      "- 常规对白：round speech bubble；",
      "- 低声私语/悄悄话：dotted speech bubble / dashed-outline speech bubble（虚线轮廓气泡）；",
      "- 害羞/发抖/气息不稳/亲密低语：wavy speech bubble / trembling speech bubble（可带 … 或 ❤️），或紧贴人物脸侧的迷你手绘细线菱形气息泡（tiny narrow diamond-shaped hand-drawn breath bubble with thin irregular outline，放 1～3 字中文气息词并实写入该角色 \nText:）；",
      "- 惊呼/羞恼/强冲击：jagged speech bubble；内心独白/转场陈述：thought bubble 或 rectangular narration box；",
      "- 轻声补刀/内心吐槽：画格角落无框手写小字（small borderless hand-lettered aside text，仅原文有补充语气时使用，实写入对应 Text:）。给脸、手和气泡预留互不遮挡的位置。",
      "【6　高频中文手绘拟声词（独立 sfx_N 槽位与防进气泡铁律）】只要画面存在可见动作、肢体接触、心跳颤动、衣料摩擦、脚步、端杯/放物或亲密声响，每页优先主动安排 1～3 组紧贴声源的中文手绘拟声/拟态词（仅在刻意留白静默的停顿格保持无声）。每组拟声词严禁放进 Base 行，必须在 characters[] 中单独建槽（name 填 sfx_1、sfx_2、sfx_3…，不计入 Base 人数）：",
      "- tag 写法：所属画格位置句 + sound effects, chinese text + 手绘笔触质感词 + \nText: 1～3 字常见简笔中文拟声/拟态词。严禁写假名/英文/生僻字，也不要写“挪了挪”“揉捏”这类书面动词（防止被模型塞进对话泡），改用纯拟声/拟态词（如 扑通、咚咚、一颤、蹭、蹭蹭、沙沙、哒哒、咔嗒、啾、吸溜、咕嘟、唔…、哈啊❤️、咚！、啪！、咯噔、刷——）。sfx_N.tag 内严禁出现 speech bubble 或任何含 bubble 字样的词。",
      "- 两类笔触质感：轻柔/心跳/扭捏/贴近/颤动/亲密声效用 hand-drawn Chinese manga sound effects with clean white outline, floating directly on the background, slightly tilted（可按氛围配 tiny hand-drawn hearts / tiny tremor lines）；冲击/碰撞/爆发用 expressive black brush-stroke Chinese manga sound effects with dry-brush streaks, sharp tapered ends, and white outline。",
      "- 防进气泡与声源定位铁律：① negative 必填 speech bubble, thought bubble, dialogue box, person, 1girl, 1boy, face；② 关闭 AI 默认角色位置时，center 必须紧贴发出声音或动作的具体部位旁边（如手指触碰处、衣角、杯口、肩旁），严禁甩到无关远处；③ 优先把 sfx_N 放在无对话气泡的纯动作格；若同格已有对话气泡，sfx_N 的 center 须放在该格气泡的对角相反侧，与嘴部及对白泡保持至少 0.30 间距；构图过挤时可省去次要拟声词。",
      "【7　微表情、漫符、人物反应与云朵】眉眼、嘴角、视线各围绕同一种当下反应，避免冲突情绪词堆砌；善用具体微表情与漫符增强日漫演出——偷瞄/躲闪（sidelong glance, looking away, blush）、水光眸/睫毛轻颤（teary eyes, half-closed eyes, long eyelashes）、鼓腮/耳根红（pout, puffed cheeks, ear blush）、心动氛围（heavy blush, sparkle, floating hearts, soft bokeh）、慌乱吐槽（sweatdrop, flying sweatdrops, motion lines, wavy mouth, gloom）。画格可以只留反应者的脸，不必强行把两张脸都塞进特写。依下列画外反应规则选择局部近景或气泡角落的小头像。",
      OFFSCREEN_REACTION_RULE,
      BUBBLE_SCENE_TRIGGER,
      BUBBLE_SCENE_DETAILS,
      ADULT_BUBBLE_ACTION_RULE,
      "【8　NSFW / 亲密场景女性身体细化描写与特写镜头规则】",
      "- 女性身体与肌肤质感细化描写（仅限当前剧情尺度下实际可见部位，严格贴合人设与真实比例）：",
      "  ① 体态与曲线忠实人设：按角色设定精准写出胸部尺寸（flat chest / small breasts / medium breasts / large breasts / huge breasts），细化腰臀曲线（narrow waist, wide hips, soft thighs）、锁骨肩颈（collarbone, bare shoulders）、背部脊线与腿部轮廓，严禁违背人设随意夸大或畸形描绘。",
      "  ② 肌肤光影与物理互动细节：随情绪与升温叠加细腻肌肤层次——红晕蔓延（full-body blush, chest blush, ear blush, flushed skin）、细密汗珠与水光质感（sweat, glistening skin, shiny skin, steaming body）、衣物半褪/掀起的真实褶皱与勒痕（clothes pull, skirt lift, strap slip, tousled clothes, elastic indentation），以及手指按压或肢体贴合时的真实软组织微陷（soft skin indentation where fingers press），只写画笔可见的物理细节。",
      "- NSFW / 亲密场景特写镜头与切入格（Cut-In）规则：",
      "  ① 每格单一核心视觉焦点：优先聚焦当前剧情最具张力的可见部位与接触点——胸部与锁骨曲线（chest / cleavage focus）> 臀胯与大腿曲线（hip / ass / thigh focus）> 腰腹与衣物半褪层次（midriff / clothes lift focus）> 手指按压/牵引/贴合的核心接触点 > 迷离/含泪微表情特写（teary eyes, flushed face, trembling），每格只锁 1 个主焦点不贪多。",
      "  ② 大胆收紧景别与前景连贯：特写格采用 close-up / extreme close-up 配合浅景深突出肌肤光影与接触受力；未入镜部位的服饰一律不写（防止画面被迫拉远把已脱/画外衣物画回）；同时在画面边缘保留另一方的手、发丝或衣袖作为互动锚点，维持双人亲密张力；亲密高潮瞬间直接切入整页单格（full page comic）呈现极致情绪与光影定格。",
      "【9　交稿检查】按右上起读的顺序检查三遍：先读格，核对版面是否非对称饱满且无阅读歧义，只看画面能否理解变化；再看手、视线与拟声词，前后站位、持物、衣着是否接得上，有声源处是否补齐独立 sfx_N 且避开气泡；最后只读气泡，逐句核对发言者、发色配色、位置、尾尖与 Text:。删去画外细节、否定词（如 no glasses / no shoes）和会诱发误画的词（如 wearing contact lenses）。全页不追加会篡改整体画风的画师、媒介或渲染词，局部漫画演出（如 Q 版/豆豆眼吐槽小格）只写进所属画格。",
    ].join("\n")
  }
];

function replaceOnce(code, regex, replacer, label, diagKeyword = "") {
  const flags = regex.flags.includes("g") ? regex.flags : regex.flags + "g";
  const re = new RegExp(regex.source, flags);
  const matches = [...code.matchAll(re)];
  if (matches.length !== 1) {
    if (diagKeyword) {
      const idx = code.indexOf(diagKeyword);
      if (idx >= 0) {
        console.error(
          `[patch-comic] Diagnostic snippet around "${diagKeyword}":\n`,
          code.slice(Math.max(0, idx - 80), idx + 360)
        );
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


// Recognize unmodified stock rules saved by superseded releases (348021e & 43db983b).
function isWithdrawnRomcomRule(rule) {
  if (rule.length !== 6212 && rule.length !== 5691) return false;
  let hash = 2166136261;
  for (let i = 0; i < rule.length; i++) hash = Math.imul(hash ^ rule.charCodeAt(i), 16777619);
  const h = hash >>> 0;
  return (rule.length === 6212 && h === 832834383) || (rule.length === 5691 && h === 147904248);
}

export function applyCustomPanelStylesPatch(code) {
  // C1. Panel style lookup helper (Jl) + __bbiDefaultCustomPanelStyles + __bbiNormCustomPanelStyles
  // Supports both brand-new custom styles AND non-destructive overrides of built-in styles.
  let jlName = "";
  code = replaceOnce(
    code,
    /function (?<jl>[\w$]+)\((?<e>[\w$]+)\)\{return (?<ga>[\w$]+)\.find\((?<t>[\w$]+)=>\k<t>\.id===\k<e>\)\?\?\k<ga>\[0\]\}(?=function [\w$]+\([\w$]+\)\{return [\w$]+\.find\()/,
    (...args) => {
      const { jl, e, ga, t } = args.at(-1);
      jlName = jl;
      return (
        `const __bbiDefaultCustomPanelStyles=${JSON.stringify(DEFAULT_CUSTOM_PANEL_STYLES)};` +
        isWithdrawnRomcomRule.toString() +
        `function __bbiNormCustomPanelStyles(_l){` +
        `if(_l===void 0)return __bbiDefaultCustomPanelStyles.map(_x=>({..._x}));` +
        `if(!Array.isArray(_l))return[];` +
        `const _seen=new Set,_o=[];` +
        `for(const _x of _l){if(!_x||typeof _x!="object")continue;` +
        `const _id=typeof _x.id=="string"?_x.id.trim():"",_lb=typeof _x.label=="string"?_x.label.trim():"",_rl=typeof _x.rule=="string"?_x.rule.trim():"",_ds=typeof _x.description=="string"?_x.description.trim():"";` +
        `if(!_id||!_lb||(!_rl&&_id!=="universal")||_seen.has(_id))continue;_seen.add(_id);` +
        `if(_id==="custom_romcom_daily"&&isWithdrawnRomcomRule(_rl)){const stock=__bbiDefaultCustomPanelStyles[0];` +
        `const desc=(_ds&&_ds!=="按事件选择五种右开本版面，保持动作连续，按发言人配色，按声源定位拟声词，具体回忆与想象用 Q 版云朵。"&&_ds!=="日式右开本排版、动作与镜头连续、发言人气泡配色、云朵气泡与独立拟声词。")?_ds:stock.description;` +
        `_o.push({...stock,label:_lb,description:desc});continue}` +
        `if(_id==="custom_romcom_daily"&&(_rl.startsWith("日式日常恋爱动态分镜:")||_rl.startsWith("日式男性向恋爱漫画（专业重构·")||_rl.startsWith("日式男性向恋爱漫画（大师分镜重构版）")||_rl.startsWith("日式男性向恋爱漫画（大师分镜终版·"))){_o.push({...__bbiDefaultCustomPanelStyles[0]});continue}_o.push({id:_id,label:_lb,description:_ds||"自定义分镜风格",rule:_id==="custom_romcom_daily"?_rl.replace(${JSON.stringify(LEGACY_BUBBLE_PARAGRAPH)},${JSON.stringify(BUBBLE_SCENE_TRIGGER + "\n" + BUBBLE_SCENE_DETAILS)}).replace("孤立头像仅在轻松吐槽时偶用小型 Q 版，严肃桥段用人物所在场景的局部近景。",${JSON.stringify("依下列画外反应规则选择局部近景或气泡角落的小头像。" + "\n" + OFFSCREEN_REACTION_RULE)}):_rl})}` +
        `return _o}` +
        `function ${jl}(${e},_c){return(Array.isArray(_c)?_c.find(${t}=>${t}.id===${e}):void 0)??${ga}.find(${t}=>${t}.id===${e})??${ga}[0]}`
      );
    },
    "Custom panel styles helper & lookup",
    ".find("
  );

  // C2. Pass comicCustomPanelStyles at all Jl(obj.comicPanelStyle) call sites
  const jlCallRe = new RegExp(`\\b${jlName.replace(/\$/g, "\\$")}\\(([\\w$]+)\\.comicPanelStyle\\)`, "g");
  let callCount = 0;
  code = code.replace(jlCallRe, (_, obj) => {
    callCount += 1;
    return `${jlName}(${obj}.comicPanelStyle,${obj}.comicCustomPanelStyles)`;
  });
  if (callCount < 2) {
    throw new Error(`[patch-comic] Expected >=2 ${jlName}(obj.comicPanelStyle) call sites, found ${callCount}`);
  }
  console.log(`OK [Custom panel styles lookup call sites (${callCount})]`);

  // C3. Ensure default NAI settings include comicCustomPanelStyles (when invoked standalone on already-patched dist)
  if (!code.includes("comicCustomPanelStyles:__bbiNormCustomPanelStyles(void 0)")) {
    code = replaceOnce(
      code,
      /comicPanelStyle:"eromanga",comicGutter:"bleed",/,
      'comicCustomPanelStyles:__bbiNormCustomPanelStyles(void 0),comicPanelStyle:"eromanga",comicGutter:"bleed",',
      "Custom panel styles default setting",
      'comicPanelStyle:"eromanga"'
    );
  }

  // C4. Config normalization/migration: persist comicCustomPanelStyles & accept custom IDs in comicPanelStyle
  code = replaceOnce(
    code,
    /comicPanelStyle:(?<ga>[\w$]+)\.find\((?<c>[\w$]+)=>\k<c>\.id===(?<s>[\w$]+)\.comicPanelStyle\)\?\.id\?\?(?<t>[\w$]+)\.comicPanelStyle,/,
    (...args) => {
      const { ga, c, s, t } = args.at(-1);
      return `comicCustomPanelStyles:__bbiNormCustomPanelStyles(${s}.comicCustomPanelStyles),comicPanelStyle:(${ga}.find(${c}=>${c}.id===${s}.comicPanelStyle)??__bbiNormCustomPanelStyles(${s}.comicCustomPanelStyles).find(${c}=>${c}.id===${s}.comicPanelStyle))?.id??${t}.comicPanelStyle,`;
    },
    "Custom panel styles config normalization",
    "comicPanelStyle:"
  );

  // C5. NaiPanel setup: capture Vue ref() and wire dynamic options + built-in/custom edit & reset CRUD
  const refMatch = code.match(
    /__name:"NaiPanel",setup\([^)]*\)\{const [\w$]+=[\w$]+\(\(\)=>[\w$]+\.defaultBackend==="nai"\),[\w$]+=(?<refFn>[\w$]+)\(!1\)/
  );
  if (!refMatch?.groups?.refFn) {
    throw new Error('[patch-comic] Failed to capture Vue ref() in NaiPanel setup');
  }
  const refFn = refMatch.groups.refFn;

  code = replaceOnce(
    code,
    /(?<De>[\w$]+)=(?<Ga>[\w$]+)\.map\((?<h1>[\w$]+)=>\(\{value:\k<h1>\.id,label:\k<h1>\.label\}\)\),(?<Ue>[\w$]+)=(?<Ha>[\w$]+)\.map\((?<h2>[\w$]+)=>\(\{value:\k<h2>\.id,label:\k<h2>\.label\}\)\),(?<tt>[\w$]+)=(?<ne>[\w$]+)\(\{get:\(\)=>(?<k>[\w$]+)\.nai\.comicPanelStyle\?\?"eromanga",set:(?<h3>[\w$]+)=>\{\k<k>\.nai\.comicPanelStyle=\k<h3>\}\}\),(?<bt>[\w$]+)=\k<ne>\(\{get:\(\)=>\k<k>\.nai\.comicGutter\?\?"bleed",set:(?<h4>[\w$]+)=>\{\k<k>\.nai\.comicGutter=\k<h4>\}\}\),(?<xt>[\w$]+)=\k<ne>\(\(\)=>(?<jl>[\w$]+)\(\k<tt>\.value\)\)/,
    (...args) => {
      const { De, Ga, h1, Ue, Ha, h2, tt, ne, k, h3, bt, h4, xt, jl } = args.at(-1);
      return (
        `${De}=${ne}(()=>{const _ov=${k}.nai.comicCustomPanelStyles??[],_bIds=new Set(${Ga}.map(_x=>_x.id)),_base=${Ga}.map(_x=>{const _m=_ov.find(_y=>_y.id===_x.id);return{value:_x.id,label:_m?_m.label+"（已编辑）":_x.label}}),_extra=_ov.filter(_x=>!_bIds.has(_x.id)).map(${h1}=>({value:${h1}.id,label:${h1}.label}));return[..._base,..._extra]}),` +
        `${Ue}=${Ha}.map(${h2}=>({value:${h2}.id,label:${h2}.label})),` +
        `${tt}=${ne}({get:()=>${k}.nai.comicPanelStyle??"eromanga",set:${h3}=>{${k}.nai.comicPanelStyle=${h3}}}),` +
        `${bt}=${ne}({get:()=>${k}.nai.comicGutter??"bleed",set:${h4}=>{${k}.nai.comicGutter=${h4}}}),` +
        `${xt}=${ne}(()=>${jl}(${tt}.value,${k}.nai.comicCustomPanelStyles)),` +
        `__psIsCustom=${ne}(()=>!${Ga}.some(_x=>_x.id===${tt}.value)),` +
        `__psIsBuiltinEdited=${ne}(()=>${Ga}.some(_x=>_x.id===${tt}.value)&&(${k}.nai.comicCustomPanelStyles??[]).some(_x=>_x.id===${tt}.value)),` +
        `__psOpen=${refFn}(!1),__psEditId=${refFn}(""),__psEditBuiltin=${refFn}(!1),__psLabel=${refFn}(""),__psDesc=${refFn}(""),__psRule=${refFn}(""),__psErr=${refFn}("");` +
        `function __psStartNew(){__psEditId.value="",__psEditBuiltin.value=!1,__psLabel.value="",__psDesc.value="",__psRule.value="",__psErr.value="",__psOpen.value=!0}` +
        `function __psStartEdit(){const _cur=${jl}(${tt}.value,${k}.nai.comicCustomPanelStyles);_cur&&(__psEditId.value=_cur.id,__psEditBuiltin.value=${Ga}.some(_x=>_x.id===_cur.id),__psLabel.value=_cur.label,__psDesc.value=_cur.description??"",__psRule.value=_cur.rule??"",__psErr.value="",__psOpen.value=!0)}` +
        `function __psCancel(){__psOpen.value=!1,__psErr.value=""}` +
        `function __psSave(){const _lb=__psLabel.value.trim(),_rl=__psRule.value.trim(),_ds=__psDesc.value.trim();if(!_lb){__psErr.value="请填写风格名称";return}if(!_rl&&__psEditId.value!=="universal"){__psErr.value="请填写分镜提示词内容";return}const _list=[...${k}.nai.comicCustomPanelStyles??[]];if(__psEditId.value){const _i=_list.findIndex(_y=>_y.id===__psEditId.value),_item={id:__psEditId.value,label:_lb,description:_ds||"自定义分镜风格",rule:_rl};_i>=0?_list[_i]=_item:_list.push(_item);${k}.nai.comicCustomPanelStyles=_list,${k}.nai.comicPanelStyle=__psEditId.value}else{const _nid="custom_"+Date.now();_list.push({id:_nid,label:_lb,description:_ds||"自定义分镜风格",rule:_rl}),${k}.nai.comicCustomPanelStyles=_list,${k}.nai.comicPanelStyle=_nid}__psOpen.value=!1,__psErr.value=""}` +
        `function __psDelete(){if(!__psIsCustom.value)return;${k}.nai.comicCustomPanelStyles=(${k}.nai.comicCustomPanelStyles??[]).filter(_y=>_y.id!==${tt}.value),${k}.nai.comicPanelStyle=${Ga}[0].id,__psOpen.value=!1,__psErr.value=""}` +
        `function __psResetBuiltin(){if(!__psIsBuiltinEdited.value)return;${k}.nai.comicCustomPanelStyles=(${k}.nai.comicCustomPanelStyles??[]).filter(_y=>_y.id!==${tt}.value),__psOpen.value=!1,__psErr.value=""}const __bbiPsVoid=void 0`
      );
    },
    "NaiPanel setup custom & built-in panel styles CRUD",
    "comicPanelStyle??\"eromanga\""
  );

  // C6. NaiPanel render: inject edit button for ALL styles (built-in + custom), plus delete (custom) or reset (edited built-in)
  code = replaceOnce(
    code,
    /(?<m>[\w$]+)\.value\?\((?<w>[\w$]+)\(\),(?<s>[\w$]+)\("div",(?<i4>[\w$]+),\[(?<cache>[\w$]+)\[\d+\]\|\|\(\k<cache>\[\d+\]=(?<c>[\w$]+)\("span",\{class:"bbi-field-label"\},"附加分镜风格",-1\)\),[\s\S]*?\k<m>\.value\?\(\k<w>\(\),\k<s>\("p",(?<o4>[\w$]+),(?<R>[\w$]+)\([\w$]+\.value\.description\),1\)\):(?<K>[\w$]+)\("",!0\),\k<m>\.value\?\(\k<w>\(\),\k<s>\("p",(?<r4>[\w$]+)," 分镜风格决定画格怎么排、重点放在哪。「仅通用规则」让模型按事件安排。已有图片需先重写提示词再重画，才会用新风格。 "\)\):\k<K>\("",!0\),/,
    (match, ...args) => {
      const { m, w, s, c, R, K } = args.at(-1);
      const customUi =
        `${m}.value?(${w}(),${s}("div",{key:"bbi-ps-actions",style:"display:flex;gap:8px;flex-wrap:wrap;margin:6px 0 8px"},[` +
        `${c}("button",{type:"button",class:"bbi-btn bbi-btn-sm",onClick:__psStartNew},"新建自定义风格"),` +
        `${c}("button",{type:"button",class:"bbi-btn bbi-btn-sm",onClick:__psStartEdit},"编辑当前风格"),` +
        `__psIsCustom.value?(${w}(),${s}("button",{key:0,type:"button",class:"bbi-btn bbi-btn-danger bbi-btn-sm",onClick:__psDelete},"删除当前风格")):${K}("",!0),` +
        `__psIsBuiltinEdited.value?(${w}(),${s}("button",{key:1,type:"button",class:"bbi-btn bbi-btn-danger bbi-btn-sm",onClick:__psResetBuiltin},"恢复默认")):${K}("",!0)` +
        `])):${K}("",!0),` +
        `${m}.value&&__psOpen.value?(${w}(),${s}("div",{key:"bbi-ps-editor",style:"padding:10px;border:1px solid var(--bbi-border, rgba(128,128,128,.3));border-radius:8px;margin-bottom:10px;display:flex;flex-direction:column;gap:8px;background:var(--bbi-surface-2, transparent)"},[` +
        `${c}("div",{class:"bbi-field-label"},${R}(__psEditId.value?(__psEditBuiltin.value?"编辑内置分镜风格":"编辑自定义分镜风格"):"新建自定义分镜风格"),1),` +
        `${c}("input",{class:"bbi-input",type:"text",placeholder:"风格名称（如：日式日常恋爱）",value:__psLabel.value,onInput:_ev=>{__psLabel.value=_ev.target.value}},null,40,["value"]),` +
        `${c}("input",{class:"bbi-input",type:"text",placeholder:"简短说明（可选，显示在下拉框下方）",value:__psDesc.value,onInput:_ev=>{__psDesc.value=_ev.target.value}},null,40,["value"]),` +
        `${c}("textarea",{class:"bbi-input",rows:5,style:"min-height:96px;resize:vertical",placeholder:"分镜提示词规则（仿照内置风格写明画格节奏、边框、景别偏好及英文画格描述示例）",value:__psRule.value,onInput:_ev=>{__psRule.value=_ev.target.value}},null,40,["value"]),` +
        `__psErr.value?(${w}(),${s}("p",{key:0,class:"bbi-field-hint",style:"color:var(--bbi-danger, #d32f2f);margin:0"},${R}(__psErr.value),1)):${K}("",!0),` +
        `${c}("div",{style:"display:flex;gap:8px;justify-content:flex-end"},[` +
        `${c}("button",{type:"button",class:"bbi-btn bbi-btn-sm",onClick:__psCancel},"取消"),` +
        `${c}("button",{type:"button",class:"bbi-btn bbi-btn-primary bbi-btn-sm",onClick:__psSave},"保存并切换")` +
        `])` +
        `])):${K}("",!0),`;
      return `${match}${customUi}`;
    },
    "Vue UI custom & built-in panel styles editor",
    "附加分镜风格"
  );

  return code;
}

export function applyDetailsStateCapturePatch(code) {
  // D1. Upgrade Hn(e, t) to capture <details><summary>状态与衣着</summary> & <details><summary>角色空间状态</summary>
  // blocks by character offset, attach active state to each P# segment, and append grouped index to promptText.
  code = replaceOnce(
    code,
    /function (?<hn>[\w$]+)\((?<e>[\w$]+),(?<t>[\w$]+)\)\{const (?<n>[\w$]+)=String\(\k<e>\?\?""\),(?<s>[\w$]+)=(?<cf>[\w$]+)\(\[\.\.\.(?<iv>[\w$]+)\(\k<n>,\k<t>\),\.\.\.(?<ss>[\w$]+)\(\k<n>,new RegExp\((?<vr>[\w$]+),"g"\)\)\]\),(?<i>[\w$]+)=(?<hfn>[\w$]+)\(\k<n>\)\.map\((?<o>[\w$]+)=>\(\{sourceLine:\k<o>\.index,text:(?<mfn>[\w$]+)\(\k<n>,\k<o>,\k<s>\)\}\)\)\.filter\(\k<o>=>!!\k<o>\.text\)\.map\(\(\k<o>,(?<r>[\w$]+)\)=>\(\{id:`P\$\{\k<r>\+1\}`,\.\.\.\k<o>\}\)\);return\{promptText:\k<i>\.map\(\k<o>=>`\$\{\k<o>\.text\} ⟦\$\{\k<o>\.id\}⟧`\)\.join\(`\n\n`\),segments:\k<i>\}\}/,
    (...args) => {
      const { hn, e, t, n, s, cf, iv, ss, vr, i, hfn, o, mfn, r } = args.at(-1);
      return (
        `function __bbiExtractDetailsStates(_raw){` +
        `const _out=[],_re=/<details\\b[^>]*>[\\s\\S]*?<summary\\b[^>]*>([\\s\\S]*?)<\\/summary>([\\s\\S]*?)<\\/details>/gi;` +
        `for(const _m of _raw.matchAll(_re)){` +
        `const _sum=_m[1].replace(/<[^>]+>/g,"").trim();` +
        `const _k=_sum.includes("状态与衣着")?"clothing":_sum.includes("角色空间状态")?"spatial":"";` +
        `if(!_k)continue;` +
        `const _txt=_m[2].replace(/<br\\s*\\/?>/gi,"\\n").replace(/<\\/(?:div|p|li|tr)>/gi,"\\n").replace(/<[^>]+>/g,"").split("\\n").map(_l=>_l.trim()).filter(Boolean).join("\\n");` +
        `if(_txt)_out.push({kind:_k,start:_m.index,end:_m.index+_m[0].length,text:_txt})}` +
        `return _out}` +
        `function __bbiFormatStateIndex(_segs){` +
        `const _groups=[];` +
        `for(const _sg of _segs){` +
        `const _c=_sg._stateClothing||"",_sp=_sg._stateSpatial||"";` +
        `if(!_c&&!_sp)continue;` +
        `const _prev=_groups[_groups.length-1];` +
        `if(_prev&&_prev.c===_c&&_prev.sp===_sp)_prev.ids.push(_sg.id);` +
        `else _groups.push({ids:[_sg.id],c:_c,sp:_sp})}` +
        `if(!_groups.length)return"";` +
        `const _lines=["【已捕获的正文状态与空间分段索引（为对应段落场景生图前必须复述）】"];` +
        `for(const _g of _groups){` +
        `const _rng=_g.ids.length>1?_g.ids[0]+"～"+_g.ids[_g.ids.length-1]:_g.ids[0];` +
        `_lines.push("- 适用段落 "+_rng+"：");` +
        `if(_g.c)_lines.push("  · 状态与衣着："+_g.c.replace(/\\n+/g," / "));` +
        `if(_g.sp)_lines.push("  · 角色空间状态："+_g.sp.replace(/\\n+/g," / "))}` +
        `return _lines.join("\\n")}` +
        `function ${hn}(${e},${t}){` +
        `const ${n}=String(${e}??""),_det=__bbiExtractDetailsStates(${n}),` +
        `${s}=${cf}([...${iv}(${n},${t}),...${ss}(${n},new RegExp(${vr},"g")),..._det.map(_b=>({start:_b.start,end:_b.end}))]),` +
        `${i}=${hfn}(${n}).map(${o}=>{` +
        `const _tx=${mfn}(${n},${o},${s});if(!_tx)return null;` +
        `let _c="",_sp="";` +
        `for(const _b of _det){if(_b.end<=${o}.start){if(_b.kind==="clothing")_c=_b.text;else if(_b.kind==="spatial")_sp=_b.text}}` +
        `return{sourceLine:${o}.index,text:_tx,..._c?{_stateClothing:_c}:{},..._sp?{_stateSpatial:_sp}:{}}` +
        `}).filter(Boolean).map((${o},${r})=>({id:\`P\${${r}+1}\`,...${o}}));` +
        `const _base=${i}.map(${o}=>\`\${${o}.text} ⟦\${${o}.id}⟧\`).join(\`\\n\\n\`),_idx=__bbiFormatStateIndex(${i});` +
        `return{promptText:_idx?_base+\`\\n\\n\`+_idx:_base,segments:${i}}}`
      );
    },
    "Hn() capture <details> 状态与衣着 / 角色空间状态",
    "⟦${"
  );

  // D2. Streaming/marker batch builder: append __bbiFormatStateIndex(r) to batch promptText
  code = replaceOnce(
    code,
    /const (?<a>[\w$]+)=\{\s*segments:(?<r>[\w$]+),promptText:\k<r>\.map\((?<c>[\w$]+)=>`\$\{\k<c>\.text\} ⟦\$\{\k<c>\.id\}⟧`\)\.join\(`\n\n`\)\}/,
    (...args) => {
      const { a, r, c } = args.at(-1);
      return `const _bIdx=__bbiFormatStateIndex(${r}),_bTxt=${r}.map(${c}=>\`\${${c}.text} ⟦\${${c}.id}⟧\`).join(\`\\n\\n\`),${a}={segments:${r},promptText:_bIdx?_bTxt+\`\\n\\n\`+_bIdx:_bTxt}`;
    },
    "Streaming batch promptText state index",
    "本批有"
  );

  return code;
}


// Stored edits refer to assembled rule text. Apply individual edits only when their
// source is still unambiguous (counts and examples may vary between real requests).
function ruleEdits(base, draft) {
  const edits = [];
  function compare(oldLines, newLines, left, right, offsetInSource) {
    let first = 0;
    while (first < oldLines.length && first < newLines.length && oldLines[first] === newLines[first]) first++;
    if (first) {
      offsetInSource += first;
      left = oldLines[first - 1];
      oldLines = oldLines.slice(first);
      newLines = newLines.slice(first);
    }
    let end = 0;
    while (end < oldLines.length && end < newLines.length &&
      oldLines[oldLines.length - 1 - end] === newLines[newLines.length - 1 - end]) end++;
    if (end) {
      right = oldLines[oldLines.length - end];
      oldLines = oldLines.slice(0, -end);
      newLines = newLines.slice(0, -end);
    }
    if (!oldLines.length && !newLines.length) return;
    // Split around an unchanged unique line near the middle to keep unrelated edits independent.
    const positions = new Map();
    newLines.forEach((line, i) => positions.set(line, positions.has(line) ? -1 : i));
    const counts = new Map();
    for (const line of oldLines) counts.set(line,(counts.get(line) || 0) + 1);
    const center = Math.floor(oldLines.length / 2);
    for (let offset = 0; offset < oldLines.length; offset++) {
      const i = (center + offset) % oldLines.length, line = oldLines[i], j = positions.get(line);
      if (line && counts.get(line) === 1 && j >= 0) {
        compare(oldLines.slice(0, i), newLines.slice(0, j), left, line, offsetInSource);
        compare(oldLines.slice(i + 1), newLines.slice(j + 1), line, right, offsetInSource + i + 1);
        return;
      }
    }
    edits.push({ at: offsetInSource, from: oldLines, to: newLines, left, right });
  }
  compare(base ? base.split("\n") : [], draft ? draft.split("\n") : [], null, null, 0);
  return edits;
}

function resolveRule(text, record) {
  const edits = record?.edits;
  const lines = text ? text.split("\n") : [], changes = [];
  let skipped = 0;
  for (const edit of Array.isArray(edits) ? edits : []) {
    if (!Array.isArray(edit?.from) || !Array.isArray(edit.to) || !edit.to.every(v => typeof v === "string")) continue;
    const { from, to, left, right } = edit;
    if (record.source === text) {
      changes.push({ at: edit.at, length: from.length, to });
      continue;
    }
    const matches = [];
    for (let i = 0; i + from.length <= lines.length; i++) {
      if (from.every((line, j) => lines[i + j] === line)) matches.push(i);
    }
    const candidates = from.length && matches.length === 1 ? matches : matches.filter(i =>
      (left === null ? i === 0 : lines[i - 1] === left) &&
      (right === null ? i + from.length === lines.length : lines[i + from.length] === right));
    if (candidates.length === 1) changes.push({ at: candidates[0], length: from.length, to });
    else skipped++;
  }
  for (const change of changes.sort((a, b) => b.at - a.at)) lines.splice(change.at, change.length, ...change.to);
  return { value: lines.join("\n"), skipped };
}

function reviewPieces(before, after) {
  const pieces = [];
  const words = str => str.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[\p{L}\p{N}_]+|[^\s]|\s+/gu) || [];
  const a = words(before), b = words(after);
  function append(oldText, newText) {
    if (!oldText && !newText) return;
    const prev = pieces.at(-1);
    if (prev && prev.before === prev.after && oldText === newText) {
      prev.before += oldText; prev.after += newText;
    } else pieces.push({before:oldText, after:newText, useNew:true});
  }
  function refine(left, right) {
    if (!left.length || !right.length || left.length * right.length > 250000) {
      append(left.join(""),right.join("")); return;
    }
    const width = right.length + 1, table = new Uint32Array((left.length + 1) * width);
    for (let i=left.length-1;i>=0;i--) for (let j=right.length-1;j>=0;j--) {
      const at=i*width+j;
      table[at]=left[i]===right[j]?1+table[at+width+1]:Math.max(table[at+width],table[at+1]);
    }
    let i=0,j=0,removed="",inserted="";
    while (i<left.length || j<right.length) {
      if (i<left.length && j<right.length && left[i]===right[j]) {
        append(removed,inserted); removed=""; inserted="";
        append(left[i++],right[j++]);
      } else if (i<left.length && (j===right.length || table[(i+1)*width+j]>=table[i*width+j+1])) removed+=left[i++];
      else inserted+=right[j++];
    }
    append(removed,inserted);
  }
  // Encode tokens so literal newlines cannot become separators in the line diff.
  const encoded = tokens => tokens.map(v=>JSON.stringify(v)).join("\n");
  let pos=0;
  for (const edit of ruleEdits(encoded(a),encoded(b))) {
    const shared=a.slice(pos,edit.at).join("");
    append(shared,shared);
    refine(a.slice(edit.at,edit.at+edit.from.length),edit.to.map(v=>JSON.parse(v)));
    pos=edit.at+edit.from.length;
  }
  const tail=a.slice(pos).join("");
  append(tail,tail);
  return pieces;
}

function ruleDialogHost(entry) {
  const root = entry.getRootNode();
  // The theme root survives closing settings and keeps background results in sync with theme changes.
  const host = entry.closest(".bbi-root") || (root instanceof ShadowRoot ? root : document.body);
  if (!host.querySelector("style[data-bbi-rule-dialogs]")) {
    const style = document.createElement("style");
    style.dataset.bbiRuleDialogs = "";
    style.textContent = `
      dialog.bbi-rule-modal {position:fixed;inset:0;margin:auto;box-sizing:border-box;width:min(var(--bbi-rule-width,520px),calc(100% - 32px));max-width:none;max-height:90vh;max-height:90dvh;padding:0;gap:0;overflow:hidden;color:var(--bbi-ink);font:inherit}
      dialog.bbi-rule-modal::backdrop {background:var(--bbi-overlay);backdrop-filter:blur(3px)}
      dialog.bbi-rule-modal:not([open]) {display:none}
      dialog[data-bbi-rules] {--bbi-rule-width:var(--bbi-win-max-w)}
      dialog[data-bbi-rule-review] {--bbi-rule-width:1060px}
      .bbi-rule-modal > .bbi-modal-head {position:static;margin:0;padding:14px 18px;border-bottom:1px solid var(--bbi-line)}
      .bbi-rule-modal > .bbi-modal-foot {flex-wrap:wrap;padding:12px 18px;border-top:1px solid var(--bbi-line)}
      .bbi-rule-modal > header,.bbi-rule-modal > footer {flex:none}
      .bbi-rule-content,.bbi-rule-fields {display:grid;align-content:start;gap:14px;min-width:0}
      .bbi-rule-content {padding:16px 18px;min-height:0;overflow:auto;overscroll-behavior:contain}
      .bbi-rule-content .bbi-field-hint {margin:0;color:var(--bbi-ink-soft)}
      .bbi-rule-modal button[hidden],.bbi-rule-modal [role=status]:empty {display:none}
      .bbi-rule-fields .bbi-modal-field,.bbi-rule-pane {padding:12px;background:var(--bbi-surface);border:1px solid var(--bbi-line);border-radius:var(--bbi-radius)}
      .bbi-rule-content textarea {resize:vertical;min-height:4em;line-height:1.55;width:100%;box-sizing:border-box}
      .bbi-rule-content .bbi-modal-field {gap:5px;min-width:0}
      .bbi-rule-modal .compare {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
      .bbi-rule-pane {min-width:0;overflow-wrap:anywhere}
      .bbi-rule-pane h4,.bbi-rule-pane h5 {margin:0}
      .bbi-rule-pane pre {white-space:pre-wrap;overflow-wrap:anywhere;font:inherit;user-select:text;margin:4px 0 12px}
      .bbi-rule-pane .edit {display:inline;text-align:start;padding:0 2px;border:0;border-radius:3px;font:inherit;white-space:pre-wrap;overflow-wrap:anywhere;cursor:pointer;color:var(--bbi-ink);background:color-mix(in srgb,#e5484d 38%,var(--bbi-surface))}
      .bbi-rule-pane .addition {background:color-mix(in srgb,#388bff 40%,var(--bbi-surface))}
      .bbi-rule-modal .popup {position:fixed;z-index:3;display:flex;gap:4px;padding:6px;border:1px solid var(--bbi-line-strong);border-radius:var(--bbi-radius);box-shadow:var(--bbi-shadow);background:var(--bbi-bg)}
      .bbi-rule-modal :focus-visible {outline:2px solid var(--bbi-accent);outline-offset:2px}
      @media(max-width:640px){
        dialog.bbi-rule-modal {width:calc(100% - 16px);max-height:94dvh}
        .bbi-rule-modal .compare {grid-template-columns:minmax(0,1fr)}
        .bbi-rule-modal .bbi-rule-pane {max-height:34dvh;overflow:auto}
        .bbi-rule-modal > .bbi-modal-foot {gap:6px;padding:10px}
        .bbi-rule-content {padding:12px}
      }
    `;
    host.append(style);
  }
  return host;
}

function ruleDialog(parent, title) {
  const dialog = document.createElement("dialog");
  dialog.className = "bbi-modal bbi-rule-modal";
  dialog.setAttribute("aria-label", title);
  const header = document.createElement("header");
  header.className = "bbi-modal-head";
  const heading = document.createElement("span");
  heading.className = "bbi-modal-title";
  heading.textContent = title;
  header.append(heading);
  const body = document.createElement("div");
  body.className = "bbi-rule-content";
  const footer = document.createElement("footer");
  footer.className = "bbi-modal-foot";
  dialog.append(header, body, footer);
  parent.append(dialog);
  return {dialog, body, footer};
}

function reviewRuleResult(before, after, labels, apply, discard, host) {
  const {dialog, body, footer} = ruleDialog(host, "副 API 修改完成");
  dialog.dataset.bbiRuleReview="";
  function el(tag,parent,text=""){const n=document.createElement(tag);n.textContent=text;parent.append(n);return n;}
  function btn(parent,label,fn){const n=el("button",parent,label);n.type="button";n.className="bbi-btn";n.onclick=fn;return n;}
  el("p",body,"红色为替换或删除，蓝色为新增。点选高亮可保留原文或采用修改。").className="bbi-field-hint";
  const grid=el("div",body);grid.className="compare";
  const left=el("article",grid),right=el("article",grid);
  left.className=right.className="bbi-rule-pane";
  el("h4",left,"修改前").className=el("h4",right,"修改后").className="bbi-field-label";
  let popup;
  function hide(){popup?.remove();popup=null;}
  const sections={};
  let changeCount=0;
  for(const [key,source] of Object.entries(before)){
    el("h5",left,labels[key]).className="bbi-modal-label";el("pre",left,source);
    el("h5",right,labels[key]).className="bbi-modal-label";const preview=el("pre",right);
    sections[key]=reviewPieces(source,after[key]);
    for(const part of sections[key]){
      if(part.before===part.after){preview.append(document.createTextNode(part.after));continue;}
      changeCount++;
      const mark=btn(preview,"",event=>{
        event.stopPropagation();hide();popup=el("div",dialog);popup.className="popup";
        popup.setAttribute("role","group");popup.setAttribute("aria-label","选择这处修改");
        for(const [useNew,label] of [[false,"保留原版"],[true,"使用修改版"]]){
          const choice=btn(popup,label,()=>{part.useNew=useNew;paint();hide();mark.focus({preventScroll:true});});
          choice.classList.add("bbi-btn-sm");
          if(part.useNew===useNew)choice.classList.add("bbi-btn-primary");
          choice.setAttribute("aria-pressed",String(part.useNew===useNew));
        }
        const box=mark.getBoundingClientRect(),size=popup.getBoundingClientRect();
        popup.style.left=Math.max(4,Math.min(box.left,innerWidth-size.width-4))+"px";
        popup.style.top=(box.bottom+size.height+4<=innerHeight?box.bottom+3:Math.max(4,box.top-size.height-3))+"px";
        popup.firstElementChild.focus({preventScroll:true});
      });
      mark.className=part.before?"edit":"edit addition";
      function paint(){
        mark.textContent=part.useNew?(part.after||part.before):(part.before||"〔略去新增〕");
        mark.style.textDecoration=part.useNew && !part.after?"line-through":"none";
        mark.title=(part.useNew?"使用修改版":"保留原版")+" · "+(part.before?(part.after?"替换":"删除"):"新增");
        mark.setAttribute("aria-label",mark.title+"："+mark.textContent);
      }
      paint();
    }
  }
  const status=el("p",body);status.className="bbi-field-hint";status.setAttribute("role","status");
  if(!changeCount)status.textContent="副 API 返回的文本与原文一致。";
  dialog.addEventListener("click",e=>{if(popup && !popup.contains(e.target))hide();});
  dialog.addEventListener("scroll",hide,true);
  dialog.addEventListener("keydown",e=>{if(e.key==="Escape" && popup){e.preventDefault();e.stopPropagation();hide();}});
  function finish(){dialog.close();dialog.remove();}
  function cancel(){finish();discard();}
  btn(footer,"取消",cancel);
  btn(footer,"确定",()=>{
    const result=Object.fromEntries(Object.entries(sections).map(([key,parts])=>[key,parts.map(p=>p.useNew?p.after:p.before).join("")]));
    try{apply(result);finish();}catch(err){status.textContent=err.message;}
  }).classList.add("bbi-btn-primary");
  dialog.addEventListener("cancel",e=>{e.preventDefault();cancel();});
  dialog.showModal();
}

async function openRuleEditor(settings, build, complete, entry) {
  if (openRuleEditor.resume) {openRuleEditor.resume(entry); return;}
  const host = ruleDialogHost(entry);
  const {dialog, body, footer: rows} = ruleDialog(host, "完整生图规则");
  dialog.dataset.bbiRules = "";
  function add(tag, parent, text = "") {
    const el = document.createElement(tag);
    el.textContent = text;
    parent.append(el);
    return el;
  }
  function button(parent, text, click) {
    const el = add("button", parent, text);
    el.type = "button"; el.className = "bbi-btn"; el.onclick = click;
    return el;
  }
  function labeled(parent, label) {
    const wrap = add("label", parent);
    wrap.className = "bbi-modal-field";
    add("span", wrap, label).className = "bbi-modal-label";
    return wrap;
  }
  function select(parent, label, items) {
    const wrap = labeled(parent, label);
    const el = add("select", wrap);
    el.className = "bbi-input bbi-select";
    for (const [value, title] of items) add("option", el, title).value = value;
    return el;
  }
  const labels = {top:"置顶系统规则", general:"基础系统提示词", spec:"后端规范、漫画分镜与气泡", contract:"输出协议与示例", thinking:"生成检查规则", archive:"穿搭存档规则"};
  add("p", body, "按当前渠道和预设展开。正文、世界书和角色资料在生成时另行填入。").className = "bbi-field-hint";
  const mode = select(body, "生成方式", [["select-scenes","常规选图"],["fixed-markers","固定标记"]]);
  mode.value = settings.autoTag.streamGen ? "fixed-markers" : "select-scenes";
  const fields = add("div", body);
  fields.className = "bbi-rule-fields";
  const {dialog:requestMenu, body:menu, footer:requestActions} = ruleDialog(dialog, "副 API 修改需求");
  const askOpen=button(rows,"用副 API 修改",()=>{requestMenu.showModal();instruction.focus();});
  requestMenu.addEventListener("cancel",e=>e.stopPropagation());
  const channels = settings.channels || [];
  const channel = select(menu, "副 API", channels.map(c => [c.id, c.name || c.model || c.id]));
  if (channels.some(c => c.id === settings.assignments?.tagGen)) channel.value = settings.assignments.tagGen;
  const target = select(menu, "修改范围", [["all","全部规则"]]);
  const instruction = add("textarea", labeled(menu,"修改要求"));
  instruction.rows = 5;
  instruction.className = "bbi-input"; instruction.placeholder = "说明要怎样修改规则"; instruction.setAttribute("aria-label","修改要求");
  let controller, snapshot, revision = 0, resetPending = false;
  const editors = new Map(), original = new Map();
  const isDirty = () => resetPending || [...editors].some(([key, field]) => field.value !== original.get(key));
  const status = add("p",body); status.className="bbi-field-hint"; status.setAttribute("role","status");
  const save = button(rows, "保存规则", () => {
    const records = {...(settings.autoTag.fullRuleEdits || {})};
    if (JSON.stringify(records[snapshot.scope] || {}) !== snapshot.saved) {
      status.textContent = "设置已在其他位置更改，请重新打开后保存。"; return;
    }
    const updates = resetPending ? {} : {...(records[snapshot.scope] || {})};
    for (const [key, field] of editors) {
      if (!resetPending && field.value === original.get(key)) continue;
      const diff = ruleEdits(snapshot.base[key], field.value);
      if (diff.length) updates[key] = {source:snapshot.base[key], edits:diff}; else delete updates[key];
    }
    if (Object.keys(updates).length) records[snapshot.scope] = updates; else delete records[snapshot.scope];
    settings.autoTag.fullRuleEdits = records;
    snapshot.saved = JSON.stringify(updates); resetPending = false;
    for (const [key, field] of editors) original.set(key,field.value);
    status.textContent = "已保存，下一次生成 tag 时生效。";
  });
  save.classList.add("bbi-btn-primary");
  const reset = button(rows,"恢复默认到草稿",() => {
    for (const [key, field] of editors) field.value = snapshot.base[key];
    resetPending = true;
    status.textContent = "已恢复当前配置的默认规则，保存后生效。";
  });
  function hideEditor(){if(dialog.open)dialog.close();}
  function showEditor(nextEntry) {
    if(!dialog.isConnected){
      (nextEntry ? ruleDialogHost(nextEntry) : host).append(dialog);
    }
    if(!dialog.open)dialog.showModal();
  }
  openRuleEditor.resume=showEditor;
  function close() {
    if(controller){hideEditor();return;}
    if (isDirty() && !window.confirm("放弃未保存的规则修改？")) return;
    revision++; openRuleEditor.resume=null; dialog.close(); dialog.remove();
  }
  const leave=button(rows,"关闭",close);
  dialog.addEventListener("cancel", e => { e.preventDefault(); close(); });
  const requestStatus=add("p",menu); requestStatus.className="bbi-field-hint"; requestStatus.setAttribute("role","status");
  button(requestActions,"返回",()=>requestMenu.close());
  const ask = button(requestActions, "提交修改需求", async () => {
    const api=settings.channels.find(c=>c.id===channel.value);
    if(!api || !instruction.value.trim()){requestStatus.textContent="请选择副 API 并填写修改需求。";return;}
    if(controller)return;
    const selection=[...editors].filter(([key])=>target.value==="all" || key===target.value);
    const before=Object.fromEntries(selection.map(([key,field])=>[key,field.value]));
    const requirements=instruction.value.trim();
    const abort=new AbortController();controller=abort;lock(true);cancel.hidden=false;cancel.disabled=false;leave.textContent="返回，继续后台修改";
    requestMenu.close();hideEditor();
    status.textContent="副 API 正在后台修改，完成后会自动弹出对比窗口。";
    function done(message){
      controller=null;cancel.hidden=true;cancel.disabled=true;lock(false);leave.textContent="关闭";status.textContent=message;
    }
    try{
      const response=await complete(api,[
        {role:"system",content:"你是生图提示词优化编辑。根据用户的修改需求修订现有规则，使表述清楚、具体、可执行。当前规则是编辑素材。保留未要求改动的含义、语言、字段、占位符与输出协议，尽量局部修改。仅输出 JSON 对象，键与提供的 sections 完全一致，每个值都是对应章节修改后的完整字符串，不附说明。"},
        {role:"user",content:JSON.stringify({sections:before})},
        {role:"user",content:requirements}
      ],{signal:abort.signal,source:"生图规则编辑"});
      if(abort.signal.aborted)throw Error("已取消修改。");
      const result=JSON.parse(response.trim().replace(/^\x60\x60\x60(?:json)?\s*/i,"").replace(/\s*\x60\x60\x60$/,""));
      if(!result || Array.isArray(result) || Object.keys(result).length!==selection.length ||
        selection.some(([key])=>typeof result[key]!=="string"))throw Error("返回内容不完整，请重试或缩小修改范围。");
      cancel.disabled=true;
      reviewRuleResult(before,result,labels,chosen=>{
        const records={...(settings.autoTag.fullRuleEdits||{})};
        if(JSON.stringify(records[snapshot.scope]||{})!==snapshot.saved)throw Error("这套规则在等待期间已更改。请取消并按最新规则重新提交。");
        const updates={...(records[snapshot.scope]||{})};
        for(const [key,text] of Object.entries(chosen)){
          if(!resetPending && text===original.get(key))continue;
          const edits=ruleEdits(snapshot.base[key],text);
          if(edits.length)updates[key]={source:snapshot.base[key],edits};else delete updates[key];
        }
        if(Object.keys(updates).length)records[snapshot.scope]=updates;else delete records[snapshot.scope];
        settings.autoTag.fullRuleEdits=records;snapshot.saved=JSON.stringify(updates);
        for(const [key,text] of Object.entries(chosen)){editors.get(key).value=text;original.set(key,text);}
        if(selection.length===editors.size)resetPending=false;
        done("已应用选定的修改，下次生成 tag 时生效。");
        if(!dialog.open && !isDirty()){openRuleEditor.resume=null;dialog.remove();}
      },()=>{
        done("已丢弃本次 AI 修改。");
        if(!dialog.open && !isDirty()){openRuleEditor.resume=null;dialog.remove();}
        else showEditor();
      },dialog.parentNode);
    }catch(err){
      done(abort.signal.aborted?"已取消修改。":"副 API 修改失败："+(err?.message||err));
      showEditor();
    }
  });
  ask.classList.add("bbi-btn-primary");
  const cancel = button(rows,"取消后台请求",()=>controller?.abort());
  rows.append(reset, cancel, leave, save);
  cancel.hidden=true;
  cancel.disabled=true;
  function lock(value){
    for(const el of [mode,save,reset,askOpen,ask,channel,target,instruction,...editors.values()])el.disabled=value;
    if(!channels.length)askOpen.disabled=true;
  }
  async function load() {
    const ticket = ++revision, planning = mode.value;
    lock(true); status.textContent = "正在读取生成规则…";
    try {
      const data = await build(planning);
      if (ticket !== revision) return;
      resetPending = false; snapshot = data; snapshot.planning = planning;
      editors.clear(); original.clear(); fields.replaceChildren(); target.length=1;
      let skipped = 0;
      for (const [key,base] of Object.entries(data.base)) {
        const resolved = resolveRule(base,settings.autoTag.fullRuleEdits?.[data.scope]?.[key]);
        skipped += resolved.skipped;
        const wrap=labeled(fields,labels[key]);
        const field=add("textarea",wrap);
        field.className="bbi-input";
        field.rows=Math.max(2,Math.min(12,base.split("\n").length+1));
        field.value=resolved.value; editors.set(key,field); original.set(key,field.value);
        add("option",target,labels[key]).value=key;
      }
      status.textContent = skipped ? "部分旧修改与当前模板不匹配，已显示当前规则。" : channels.length ? "" : "可手动编辑；使用 AI 修改需先配置副 API。";
      lock(false);
    } catch(err) {status.textContent="读取失败："+(err?.message||err); mode.disabled=false;}
  }
  mode.onchange=() => {
    if (isDirty() && !window.confirm("切换会放弃当前未保存的修改，继续？")) {mode.value=snapshot.planning;return;}
    load();
  };
  dialog.showModal();
  await load();
}

function applyFullRuleEditorPatch(code) {
  const request = code.match(/await ([\w$]+)\([\w$]+,\[\{role:"user",content:"Reply with ok\."\}\],\{source:"Vertex 连通性测试"\}\)/)?.[1];
  const setup = code.match(/return ([\w$]+)\.autoTag\.prompts\[[\w$]+\]\.trim\(\)\.length>0\}const __tspList=/)?.[1];
  if (!request || !setup) throw Error("Cannot locate the secondary API client or settings store");
  code = replaceOnce(code, /topSystemPrompts:\[\],activeTopSystemPromptId:""/,
    match => "fullRuleEdits:{}," + match, "Default full-rule edits");
  code = replaceOnce(code, /topSystemPrompts:\(Array\.isArray\((?<options>[\w$]+)\.topSystemPrompts\)/,
    (match,...args) => {
      const {options} = args.at(-1);
      return `fullRuleEdits:${options}.fullRuleEdits&&typeof ${options}.fullRuleEdits==="object"&&!Array.isArray(${options}.fullRuleEdits)?${options}.fullRuleEdits:{},${match}`;
    },"Persist full-rule edits");

  const insertion = code.indexOf("const __bbiTopSys=");
  const start = code.lastIndexOf("async function ", insertion);
  const end = code.indexOf("}function ",code.indexOf("--- 目标正文",insertion)) + 1;
  if (insertion < 0 || start < 0 || end <= insertion) throw Error("Cannot locate tag message builder");
  let body = code.slice(start,end);
  const signature = body.match(/^async function (?<builder>[\w$]+)\((?<ctx>[\w$]+),(?<floor>[\w$]+),(?<options>[\w$]+),[\w$]+,[\w$]+,[\w$]+,[\w$]+,(?<profile>[\w$]+)=[\w$]+\(\),(?<env>[\w$]+)=[\w$]+\([\w$]+\),(?<plan>[\w$]+)="select-scenes",[\w$]+=0\)\{/);
  if (!signature) throw Error("Cannot identify tag generation context");
  const {builder,options,env,plan,profile} = signature.groups;
  const prefix = signature[0].slice(0,-2) + ",__preview=null){";
  body = prefix + `
    const __scope=JSON.stringify([${env}.backend,${env}.backend==="nai"?[${env}.nai.model,${env}.nai.comicMode,${env}.nai.comicPanelStyle,${env}.nai.comicAnalysisMode]:${env}.backend==="comfyui"?${env}.comfy?.id:null,${profile}.nl,${plan},${options}.activeTopSystemPromptId||""]);
    const __records=${options}.fullRuleEdits?.[__scope]||{};
    function __rule(key,base){
      if(__preview){__preview.base[key]=base;return base}
      return __records[key]?resolveRule(base,__records[key]).value:base;
    }
  ` + body.slice(signature[0].length);
  body = replaceOnce(body, /=[\s]*await (?=[\w$]+\([\w$]+\.chat,[\w$]+,[\w$]+\.name1,[\w$]+\.name2)/,
    () => '=__preview?"":await ', "Preview without worldbook retrieval");
  body = replaceOnce(body, /(?<val>[\w$]+)\?(?<call>[\w$]+)\(\[(?<segments>[\w$]+)\.segments\.map/,
    (_,val,call,segments) => `${val}&&!__preview?${call}([${segments}.segments.map`, "Preview without floor vocabulary");
  body = replaceOnce(body, /__bbiTopSys&&(?<arr>[\w$]+)\.push\(\{role:"system",content:__bbiTopSys\}\);/,
    (_,arr) => `const __top=__rule("top",__bbiTopSys);__top&&${arr}.push({role:"system",content:__top});`, "Effective top rule");
  body = replaceOnce(body, /(?<arr>[\w$]+)\.push\(\{role:"system",content:(?<val>[\w$]+)\}\),(?=[\w$]+&&[\w$]+\.push\(\{role:"system",content:[\w$]+\()/,
    (_,arr,val) => `(__rulePush("general",${val})),`, "Effective base system rule");
  body = replaceOnce(body, /(?<spec>[\w$]+)&&(?<arr>[\w$]+)\.push\(\{role:"system",content:\k<spec>\}\),(?<simple>[\w$]+)\|\|\k<arr>\.push\(\{role:"system",content:(?<contract>[\w$]+)\}\);const (?<think>[\w$]+)=(?<expr>[^;]+);\k<think>&&\k<arr>\.push\(\{role:"system",content:\k<think>\}\);/,
    (_,spec,arr,simple,contract,think,expr) => `__rulePush("spec",${spec}),${simple}||__rulePush("contract",${contract});const ${think}=${expr};${simple}||__rulePush("thinking",${think});function __rulePush(key,value){const effective=__rule(key,value||"");if(effective)${arr}.push({role:"system",content:effective})}`, "Effective backend, contract and thinking rules");
  body = replaceOnce(body, /,(?<block>[\w$]+)=\[(?<task>[\w$]+)\?\.trim\(\),(?<archive>[\w$]+),await (?<vocab>[\w$]+)\]/,
    (_,block,task,archive,vocab) => `;const __archive=${archive}?__rule("archive",${archive}):"";if(__preview)return {scope:__scope,base:__preview.base,saved:JSON.stringify(__records)};const ${block}=[${task}?.trim(),__archive,await ${vocab}]`, "Effective archive rule and preview return");
  code = code.slice(0,start) + [ruleEdits,resolveRule,reviewPieces,ruleDialogHost,ruleDialog,reviewRuleResult,openRuleEditor].map(fn => fn.toString()).join("\n") + "\n" + body + code.slice(end);
  return replaceOnce(code, /(?<create>[\w$]+)\((?<section>[\w$]+),\{title:"置顶系统提示词",open:!1\},\{default:(?<slot>[\w$]+)\(\(\)=>\[(?<el>[\w$]+)\("p"/,
    (match,...args) => {
      const {el} = args.at(-1);
      const preview = `mode=>${builder}({chat:[{mes:"",is_user:false}]},0,${setup}.autoTag,null,undefined,null,null,undefined,undefined,mode,0,{base:{}})`;
      return `${el}("button",{type:"button",class:"bbi-btn",onClick:event=>openRuleEditor(${setup},${preview},${request},event.currentTarget)},"浏览与编辑完整生图规则"),${match}`;
    }, "Settings entry for the full rule editor");
}

export function applyTopSystemPromptPatch(code) {
  // T1. Add global helpers + default autoTag fields (topSystemPrompts, activeTopSystemPromptId)
  code = replaceOnce(
    code,
    /prompts:\{jailbreak:"",naiSpec:"",naiV5Spec:"",comfySpec:"",comfyThinking:"",naiThinking:"",naiV5Thinking:""\}\}/,
    (match) => `topSystemPrompts:[],activeTopSystemPromptId:"",${match}`,
    "Default autoTag topSystemPrompts fields",
    'prompts:{jailbreak:""'
  );

  // T2. Define __bbiNormTopSystemPrompts & __bbiGetActiveTopSystemPrompt right before config normalization of prompts
  code = replaceOnce(
    code,
    /(?<batch>streamAnalysisBatchSize:[\w$]+\((?<r>[\w$]+)\.streamAnalysisBatchSize\),)prompts:\(\(\)=>\{/,
    (...args) => {
      const { batch, r } = args.at(-1);
      return (
        `${batch}` +
        `topSystemPrompts:(Array.isArray(${r}.topSystemPrompts)?(()=>{const _s=new Set,_o=[];for(const _x of ${r}.topSystemPrompts){if(!_x||typeof _x!="object")continue;const _id=typeof _x.id=="string"?_x.id.trim():"",_nm=typeof _x.name=="string"?_x.name.trim():"",_ct=typeof _x.content=="string"?_x.content:"";if(!_id||!_nm||_s.has(_id))continue;_s.add(_id),_o.push({id:_id,name:_nm,content:_ct})}return _o})():[]),` +
        `activeTopSystemPromptId:typeof ${r}.activeTopSystemPromptId=="string"?${r}.activeTopSystemPromptId.trim():"",` +
        `prompts:(()=>{`
      );
    },
    "Normalize autoTag topSystemPrompts & activeTopSystemPromptId",
    "streamAnalysisBatchSize:"
  );

  // T3. Inject active top system prompt as the VERY FIRST role:"system" message (before jailbreak)
  code = replaceOnce(
    code,
    /(?<se>[\w$]+)=\[\],(?<we>[\w$]+)=\((?<n>[\w$]+)\.prompts\?\.jailbreak\?\?""\)\.trim\(\)\|\|(?<xg>[\w$]+);\k<se>\.push\(\{role:"system",content:\k<we>\}\),/,
    (...args) => {
      const { se, we, n, xg } = args.at(-1);
      return (
        `${se}=[];` +
        `const __bbiTopSys=(()=>{const _id=(${n}.activeTopSystemPromptId??"").trim(),_list=Array.isArray(${n}.topSystemPrompts)?${n}.topSystemPrompts:[];if(!_id)return"";const _hit=_list.find(_x=>_x&&_x.id===_id);return typeof _hit?.content=="string"?_hit.content.trim():""})();` +
        `__bbiTopSys&&${se}.push({role:"system",content:__bbiTopSys});` +
        `const ${we}=(${n}.prompts?.jailbreak??"").trim()||${xg};${se}.push({role:"system",content:${we}}),`
      );
    },
    "Inject topSystemPrompt at top of LLM system messages",
    "prompts?.jailbreak"
  );

  // T4. Settings setup: wire reactive state & preset CRUD right after custom prompt modal refs
  // Capture computed fn (ne) and ref fn (ee) and settings store (k) from Settings setup
  const settingsSetupRef = code.match(
    /__name:"index",setup\([^)]*\)\{const [\w$]+=\[\{value:"auto",label:"自动"\}[\s\S]{0,300}?(?<ne>[\w$]+)\(\{get:\(\)=>/
  );
  if (!settingsSetupRef?.groups?.ne) {
    throw new Error('[patch-comic] Failed to capture computed() in Settings setup');
  }
  const neFn = settingsSetupRef.groups.ne;

  code = replaceOnce(
    code,
    /(?<N>[\w$]+)=(?<ee>[\w$]+)\(null\),(?<W>[\w$]+)=\k<ee>\(""\),(?<Y>[\w$]+)=\k<ee>\(null\);function (?<X>[\w$]+)\((?<I>[\w$]+)\)\{return (?<k>[\w$]+)\.autoTag\.prompts\[\k<I>\]\.trim\(\)\.length>0\}/,
    (match, ...args) => {
      const { ee, k } = args.at(-1);
      return (
        `${match}` +
        `const __tspList=${neFn}(()=>Array.isArray(${k}.autoTag.topSystemPrompts)?${k}.autoTag.topSystemPrompts:[]),` +
        `__tspOpts=${neFn}(()=>[{value:"",label:"不使用（留空）"},...__tspList.value.map(_x=>({value:_x.id,label:_x.name}))]),` +
        `__tspSel=${neFn}({get:()=>{const _id=${k}.autoTag.activeTopSystemPromptId??"";return __tspList.value.some(_x=>_x.id===_id)?_id:""},set:_v=>{${k}.autoTag.activeTopSystemPromptId=_v;const _hit=__tspList.value.find(_x=>_x.id===_v);if(_hit){__tspName.value=_hit.name,__tspBody.value=_hit.content}else{__tspName.value="",__tspBody.value=""}__tspMsg.value=""}}),` +
        `__tspInitHit=__tspList.value.find(_x=>_x.id===(${k}.autoTag.activeTopSystemPromptId??"")),` +
        `__tspName=${ee}(__tspInitHit?.name??""),__tspBody=${ee}(__tspInitHit?.content??""),__tspMsg=${ee}("");` +
        `function __tspNew(){${k}.autoTag.activeTopSystemPromptId="",__tspName.value="",__tspBody.value="",__tspMsg.value="已切换到新建空白方案，填写后点击「保存方案」即可生效。"}` +
        `function __tspSave(_asNew=!1){const _nm=__tspName.value.trim(),_ct=__tspBody.value;if(!_nm){__tspMsg.value="请先填写方案名称";return}const _arr=[...__tspList.value],_curId=_asNew?"":__tspSel.value;if(_curId){const _idx=_arr.findIndex(_x=>_x.id===_curId);if(_idx>=0)_arr[_idx]={id:_curId,name:_nm,content:_ct};${k}.autoTag.topSystemPrompts=_arr,${k}.autoTag.activeTopSystemPromptId=_curId,__tspMsg.value="已保存方案「"+_nm+"」"}else{const _nid="tsp_"+Date.now();_arr.push({id:_nid,name:_nm,content:_ct}),${k}.autoTag.topSystemPrompts=_arr,${k}.autoTag.activeTopSystemPromptId=_nid,__tspMsg.value="已新建并启用方案「"+_nm+"」"}}` +
        `function __tspDel(){const _curId=__tspSel.value;if(!_curId)return;${k}.autoTag.topSystemPrompts=__tspList.value.filter(_x=>_x.id!==_curId),${k}.autoTag.activeTopSystemPromptId="",__tspName.value="",__tspBody.value="",__tspMsg.value="已删除该方案并切回不使用"}`
      );
    },
    "Settings setup topSystemPrompt CRUD",
    "autoTag.prompts["
  );

  // T5. Settings render: capture Select component (St) from 基本设置, then inject 置顶系统提示词 section right before 自定义提示词
  const selectMatch = code.match(
    /title:"基本设置",open:!1\},\{default:[\w$]+\(\(\)=>\[[\w$]+\("div",[\w$]+,\[[\w$]+\[\d+\]\|\|\([\w$]+\[\d+\]=[\w$]+\("span",\{class:"bbi-field-label"\},"主题",-1\)\),[\w$]+\((?<St>[\w$]+),\{modelValue:/
  );
  if (!selectMatch?.groups?.St) {
    throw new Error('[patch-comic] Failed to capture Select component in Settings render');
  }
  const StComp = selectMatch.groups.St;

  code = replaceOnce(
    code,
    /(?<D>[\w$]+)\((?<At>[\w$]+),\{title:"自定义提示词",open:!1\},\{default:(?<Ve>[\w$]+)\(\(\)=>\[(?<u>[\w$]+)\("ul",[\w$]+,\[\((?<op>[\w$]+)\(\),(?<bl>[\w$]+)\([\w$]+,null,[\w$]+\([\w$]+,[\w$]+=>\k<u>\("li",[\s\S]*?(?<R>[\w$]+)\([\w$]+\.label\)/,
    (match, ...args) => {
      const { D, At, Ve, u, op, bl, R } = args.at(-1);
      // Also find createCommentVNode helper (Z) in Settings render by checking nearby `:Z("",!0)` or use `null` safely via ternary
      const topSection =
        `${D}(${At},{title:"置顶系统提示词",open:!1},{default:${Ve}(()=>[` +
        `${u}("p",{class:"bbi-field-hint"},"生图分析时，当前选中方案的内容会作为第一条 system 消息放置在最上方（位于破限词与所有规范之前）。支持保存多套方案并随时切换；选择「不使用」则不注入。"),` +
        `${u}("div",{class:"bbi-select-row"},[` +
        `${u}("span",{class:"bbi-field-label"},"当前方案"),` +
        `${D}(${StComp},{modelValue:__tspSel.value,"onUpdate:modelValue":_v=>{__tspSel.value=_v},options:__tspOpts.value,"aria-label":"置顶系统提示词方案"},null,8,["modelValue","options"])` +
        `]),` +
        `${u}("div",{style:"display:flex;gap:8px;flex-wrap:wrap;margin:8px 0"},[` +
        `${u}("button",{type:"button",class:"bbi-btn bbi-btn-sm",onClick:__tspNew},"新建方案"),` +
        `${u}("button",{type:"button",class:"bbi-btn bbi-btn-primary bbi-btn-sm",onClick:()=>__tspSave(!1)},"保存当前方案"),` +
        `${u}("button",{type:"button",class:"bbi-btn bbi-btn-sm",onClick:()=>__tspSave(!0)},"另存为新方案"),` +
        `__tspSel.value?(${op}(),${bl}("button",{key:0,type:"button",class:"bbi-btn bbi-btn-danger bbi-btn-sm",onClick:__tspDel},"删除当前方案")):null` +
        `]),` +
        `${u}("div",{style:"display:flex;flex-direction:column;gap:8px;margin-top:4px"},[` +
        `${u}("input",{class:"bbi-input",type:"text",placeholder:"方案名称（如：通用置顶规则 / 日漫强化）",value:__tspName.value,onInput:_ev=>{__tspName.value=_ev.target.value}},null,40,["value"]),` +
        `${u}("textarea",{class:"bbi-input",rows:6,style:"min-height:120px;resize:vertical",placeholder:"输入系统提示词内容，生图时将放置在最上方（第一条 system 消息）...",value:__tspBody.value,onInput:_ev=>{__tspBody.value=_ev.target.value}},null,40,["value"])` +
        `]),` +
        `__tspMsg.value?(${op}(),${bl}("p",{key:0,class:"bbi-field-hint",style:"margin-top:6px"},${R}(__tspMsg.value),1)):null` +
        `])}),`;
      return `${topSection}${match}`;
    },
    "Settings render 置顶系统提示词 section",
    '"自定义提示词"'
  );

  return code;
}


export function applyNaiPollingPatch(code) {
  // Capture B1 (balance query fn) and V1 (free quota image estimator fn)
  const b1Match = code.match(
    /function (?<v1>[\w$]+)\((?<e1>[\w$]+)\)\{return \k<e1>\?\k<e1>\.unavailable\?0:Math\.round\(\k<e1>\.percent\*17\.3\):null\}async function (?<b1>[\w$]+)\((?<e2>[\w$]+),(?<t2>[\w$]+)\)\{if\(!\k<e2>\.key\.trim\(\)\)throw new [\w$]+\("填写 API Key 后可查询余额","missing-key"\)/
  );
  if (!b1Match?.groups?.b1 || !b1Match?.groups?.v1) {
    throw new Error('[patch-comic] Failed to capture NAI balance query functions (B1/V1)');
  }
  const { b1: B1Fn, v1: V1Fn } = b1Match.groups;

  // N1. Default NAI config: add naiPolling & naiPollDisabledIds
  code = replaceOnce(
    code,
    /endpoints:\[(?<fi>[\w$]+)\(\)\],activeEndpointId:(?<xd>[\w$]+),/,
    (...args) => {
      const { fi, xd } = args.at(-1);
      return `endpoints:[${fi}()],activeEndpointId:${xd},naiPolling:!1,naiPollDisabledIds:[],`;
    },
    "Default NAI naiPolling fields",
    "activeEndpointId:"
  );

  // N2. Config normalization/migration: persist naiPolling & naiPollDisabledIds
  code = replaceOnce(
    code,
    /endpoints:(?<a>[\w$]+),activeEndpointId:typeof (?<s>[\w$]+)\.activeEndpointId=="string"&&\k<a>\.some\((?<c>[\w$]+)=>\k<c>\.id===\k<s>\.activeEndpointId\)\?\k<s>\.activeEndpointId:\k<a>\[0\]\.id,/,
    (match, ...args) => {
      const { s, c } = args.at(-1);
      return `${match}naiPolling:typeof ${s}.naiPolling=="boolean"?${s}.naiPolling:!1,naiPollDisabledIds:Array.isArray(${s}.naiPollDisabledIds)?${s}.naiPollDisabledIds.filter(${c}=>typeof ${c}=="string"):[],`;
    },
    "Normalize NAI naiPolling & naiPollDisabledIds",
    "activeEndpointId:typeof"
  );

  // N3. Round-robin endpoint selector inside NAI generate-image request (rotates on each image & retry)
  code = replaceOnce(
    code,
    /if\((?<x>[\w$]+)=await fetch\((?<xb>[\w$]+)\((?<e>[\w$]+)\.url,"generate-image"\),\{method:"POST",headers:\{"Content-Type":"application\/json",Authorization:`Bearer \$\{\k<e>\.key\.trim\(\)\}`\},body:JSON\.stringify\((?<d>[\w$]+)\),signal:(?<p>[\w$]+)\.signal\}\),!\k<x>\.ok\)/,
    (...args) => {
      const { x, xb, e, d, p } = args.at(-1);
      return (
        `const __bbiEp=(()=>{` +
        `if(!${e}?.naiPolling||!Array.isArray(${e}.endpoints))return{name:"",url:${e}.url,key:${e}.key};` +
        `const _dis=new Set(Array.isArray(${e}.naiPollDisabledIds)?${e}.naiPollDisabledIds:[]);` +
        `const _pool=${e}.endpoints.filter(_z=>_z&&!_dis.has(_z.id)&&typeof _z.url=="string"&&_z.url.trim()&&typeof _z.key=="string"&&_z.key.trim());` +
        `if(!_pool.length)return{name:"",url:${e}.url,key:${e}.key};` +
        `const _idx=(globalThis.__bbiNaiRrIdx=(globalThis.__bbiNaiRrIdx??0)+1)-1;` +
        `const _pick=_pool[_idx%_pool.length];` +
        `console.info(\`[柏宝绘] NAI 轮询接入点: \${_pick.name||_pick.id} (\${(_idx%_pool.length)+1}/\${_pool.length})\`);` +
        `return _pick})();` +
        `if(${x}=await fetch(${xb}(__bbiEp.url,"generate-image"),{method:"POST",headers:{"Content-Type":"application/json",Authorization:\`Bearer \${__bbiEp.key.trim()}\`},body:JSON.stringify(${d}),signal:${p}.signal}),!${x}.ok)`
      );
    },
    "NAI generate-image round-robin polling",
    '"generate-image"'
  );

  // N4. NaiPanel setup: capture computed (ne), ref (ee), settings store (k), current endpoint (r), activeEndpointId computed (c)
  const naiSetup = code.match(
    /__name:"NaiPanel",setup\([^)]*\)\{const [\w$]+=(?<ne>[\w$]+)\(\(\)=>(?<k>[\w$]+)\.defaultBackend==="nai"\),[\w$]+=(?<ee>[\w$]+)\(!1\)/
  );
  if (!naiSetup?.groups?.ne || !naiSetup?.groups?.ee || !naiSetup?.groups?.k) {
    throw new Error('[patch-comic] Failed to capture NaiPanel setup helpers for polling');
  }
  const { ne: neFn, ee: eeFn, k: kStore } = naiSetup.groups;

  code = replaceOnce(
    code,
    new RegExp(`(?<c>[\\w$]+)=${neFn.replace(/\$/g, "\\$")}\\(\\{get:\\(\\)=>(?<r>[\\w$]+)\\.value\\.id,set:(?<H>[\\w$]+)=>\\{${kStore.replace(/\$/g, "\\$")}\\.nai\\.activeEndpointId=\\k<H>\\}\\}\\)`),
    (match, ...args) => {
      const { c } = args.at(-1);
      return (
        `${match},` +
        `__npBalMap=${eeFn}({}),__npBusyAll=${eeFn}(!1),` +
        `__npPoolCnt=${neFn}(()=>{const _dis=new Set(${kStore}.nai.naiPollDisabledIds??[]);return ${kStore}.nai.endpoints.filter(_z=>!_dis.has(_z.id)&&_z.url?.trim()&&_z.key?.trim()).length});` +
        `function __npIsOn(_id){return!(${kStore}.nai.naiPollDisabledIds??[]).includes(_id)}` +
        `function __npToggle(_id,_on){const _cur=Array.isArray(${kStore}.nai.naiPollDisabledIds)?${kStore}.nai.naiPollDisabledIds:[];${kStore}.nai.naiPollDisabledIds=_on?_cur.filter(_x=>_x!==_id):Array.from(new Set([..._cur,_id]))}` +
        `async function __npQueryOne(_ep){if(!_ep?.id)return;__npBalMap.value={...__npBalMap.value,[_ep.id]:{loading:!0,data:__npBalMap.value[_ep.id]?.data??null,error:""}};try{const _d=await ${B1Fn}({url:_ep.url,key:_ep.key});__npBalMap.value={...__npBalMap.value,[_ep.id]:{loading:!1,data:_d,error:""}}}catch(_err){__npBalMap.value={...__npBalMap.value,[_ep.id]:{loading:!1,data:null,error:_err instanceof Error?_err.message:"查询失败"}}}}` +
        `async function __npRefreshAll(){if(__npBusyAll.value)return;__npBusyAll.value=!0;try{await Promise.allSettled(${kStore}.nai.endpoints.map(_ep=>__npQueryOne(_ep)))}finally{__npBusyAll.value=!1}}` +
        `function __npFmtBal(_st){if(!_st)return"未查询";if(_st.loading)return"查询中…";if(_st.error)return _st.error;const _d=_st.data;if(!_d)return"无数据";const _an="Anlas "+(_d.totalAnlas??"—")+"（订"+(_d.subscriptionAnlas??"—")+"/购"+(_d.purchasedAnlas??"—")+"）";const _fr=_d.usage?(_d.usage.unavailable?"免费 0%（暂不可用）":"免费 "+_d.usage.percent+"%（约"+${V1Fn}(_d.usage)+"张）"+(_d.usage.purchasedPercent?" +额外"+_d.usage.purchasedPercent+"%":"")):"免费额度未返回";return _an+" ｜ "+_fr}` +
        `function __npSelectEp(_id){${c}.value=_id}const __npVoid=void 0`
      );
    },
    "NaiPanel setup polling & multi-balance state",
    "activeEndpointId="
  );

  // N5. NaiPanel render: inject polling toggle & multi-API balance overview right after single-endpoint balance widget BP
  code = replaceOnce(
    code,
    /(?<D>[\w$]+)\((?<BP>[\w$]+),\{endpoint:(?<r>[\w$]+)\.value\},null,8,\["endpoint"\]\),/,
    (match, ...args) => {
      const { r } = args.at(-1);
      // Capture render helpers (u, j, R, op, bl, fg, le) cleanly
      const rh = code.match(
        /(?<u>[\w$]+)\("div",\{class:"bbi-field-head"\},\[\k<u>\("span",\{class:"bbi-field-label"\},"接口地址"\)\],-1\)/
      );
      const jh = code.match(
        /options:(?<j>[\w$]+)\([\w$]+\),"aria-label":"附加分镜风格"/
      );
      const lp = code.match(
        /title:"自定义提示词",open:!1\},\{default:[\w$]+\(\(\)=>\[[\w$]+\("ul",[\w$]+,\[\((?<op>[\w$]+)\(\),(?<bl>[\w$]+)\((?<fg>[\w$]+),null,(?<le>[\w$]+)\(/
      );
      const rStr = code.match(
        /" 留白决定画格之间和页面边缘如何分隔。"\+(?<R>[\w$]+)\(/
      );
      if (!rh?.groups?.u || !jh?.groups?.j || !lp?.groups?.op || !lp?.groups?.bl || !lp?.groups?.fg || !lp?.groups?.le || !rStr?.groups?.R) {
        throw new Error('[patch-comic] Failed to capture Vue render helpers for NAI polling UI');
      }
      const { u } = rh.groups;
      const { j } = jh.groups;
      const { op, bl, fg, le } = lp.groups;
      const { R } = rStr.groups;

      const pollingUi =
        `${u}("div",{key:"bbi-nai-polling-box",style:"margin:10px 0;padding:10px;border:1px solid var(--bbi-border, rgba(128,128,128,.28));border-radius:8px;background:var(--bbi-surface-2, transparent);display:flex;flex-direction:column;gap:8px"},[` +
        `${u}("label",{class:"bbi-switch-row",style:"margin:0"},[` +
        `${u}("span",{class:"bbi-field-label"},${R}("多 API 轮询调用（当前有效池："+__npPoolCnt.value+" 个）"),1),` +
        `${u}("input",{type:"checkbox",class:"bbi-checkbox",checked:${j}(${kStore}).nai.naiPolling===!0,onChange:_ev=>{${j}(${kStore}).nai.naiPolling=_ev.target.checked}},null,40,["checked"])` +
        `]),` +
        `${u}("p",{class:"bbi-field-hint",style:"margin:0"},"开启后，每次生图自动轮换调用下方已勾选且填好地址与 Key 的接入点（失败重试自动切换下一个）。点上方「+」可添加多个 API。"),` +
        `${u}("div",{style:"display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:2px"},[` +
        `${u}("span",{class:"bbi-field-label",style:"font-size:12px"},"全部接入点余额与免费额度"),` +
        `${u}("button",{type:"button",class:"bbi-btn bbi-btn-sm",disabled:__npBusyAll.value,onClick:__npRefreshAll},${R}(__npBusyAll.value?"查询中…":"一键刷新全部余额"),1)` +
        `]),` +
        `${u}("div",{style:"display:flex;flex-direction:column;gap:6px"},[(` +
        `${op}(),${bl}(${fg},null,${le}(${j}(${kStore}).nai.endpoints,_ep=>` +
        `${u}("div",{key:_ep.id,style:"display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:6px;border:1px solid "+(_ep.id===${r}.value.id?"var(--bbi-accent, #5b8def)":"var(--bbi-border, rgba(128,128,128,.22))")+";background:var(--bbi-surface, transparent);flex-wrap:wrap"},[` +
        `${u}("input",{type:"checkbox",class:"bbi-checkbox",title:"勾选参与轮询",checked:__npIsOn(_ep.id),onChange:_ev=>__npToggle(_ep.id,_ev.target.checked)},null,40,["checked"]),` +
        `${u}("button",{type:"button",style:"background:none;border:0;padding:0;cursor:pointer;font-weight:600;color:inherit;text-align:left",title:"点击切换到此接入点编辑",onClick:()=>__npSelectEp(_ep.id)},${R}((_ep.name||"未命名接入点")+(_ep.id===${r}.value.id?" [当前]":"")),1),` +
        `${u}("span",{style:"flex:1;min-width:160px;font-size:12px;opacity:.88;color:"+(__npBalMap.value[_ep.id]?.error?"var(--bbi-danger, #d32f2f)":"inherit")},${R}(__npFmtBal(__npBalMap.value[_ep.id])),1),` +
        `${u}("button",{type:"button",class:"bbi-btn bbi-btn-sm",style:"padding:2px 8px;font-size:12px",disabled:!!__npBalMap.value[_ep.id]?.loading,onClick:()=>__npQueryOne(_ep)},${R}(__npBalMap.value[_ep.id]?.loading?"…":"刷新"),1)` +
        `])),128))])` +
        `]),`;
      return `${match}${pollingUi}`;
    },
    "NaiPanel render polling & multi-API balance overview",
    '{endpoint:'
  );

  return code;
}


export function applyMinTriggerTokensPatch(code) {
  // M1. Default autoTag.minTriggerTokens = 0
  code = replaceOnce(
    code,
    /minImages:0,maxImages:2,retryCount:1,/,
    'minImages:0,maxImages:2,retryCount:1,minTriggerTokens:0,',
    "Default autoTag.minTriggerTokens",
    "minImages:0,maxImages:2"
  );

  // M2. Normalize autoTag.minTriggerTokens on config load
  code = replaceOnce(
    code,
    /retryCount:typeof (?<r>[\w$]+)\.retryCount=="number"&&Number\.isFinite\(\k<r>\.retryCount\)\?Math\.min\(5,Math\.max\(0,Math\.floor\(\k<r>\.retryCount\)\)\):(?<t>[\w$]+)\.autoTag\.retryCount,/,
    (match, ...args) => {
      const { r } = args.at(-1);
      return `${match}minTriggerTokens:typeof ${r}.minTriggerTokens=="number"&&Number.isFinite(${r}.minTriggerTokens)?Math.max(0,Math.floor(${r}.minTriggerTokens)):0,`;
    },
    "Normalize autoTag.minTriggerTokens",
    "retryCount:typeof"
  );

  // M3. Runtime check in runForFloor (skip automatic trigger if message tokens < minTriggerTokens)
  code = replaceOnce(
    code,
    /if\(!(?<t>[\w$]+)\.manual&&!(?<k>[\w$]+)\.autoTag\.enabled\)\{(?<log>[\w$]+)\("runForFloor:skip",\{floor:(?<e>[\w$]+),reason:"auto-tag-disabled"\}\);return\}if\([\w$]+\(\)\)\{[\w$]+\(\k<e>,"chat-excluded",\k<t>\.manual,"该角色已被排除，不生成生图 tag"\);return\}const (?<s>[\w$]+)=(?<n>[\w$]+)\.chat\[\k<e>\],[\s\S]*?const (?<o>[\w$]+)=\k<s>\.mes,/,
    (match, ...args) => {
      const { t, k, log, e, n, o } = args.at(-1);
      // Match ends with `const o=s.mes,` inside a comma declaration list, so insert check right after `const o=s.mes;`?
      // Wait: `const o=s.mes,r=t.slot,...` is a single const statement! Let's insert right BEFORE `const o=s.mes,` using `s.mes` directly!
      const tail = `const ${o}=`;
      const idx = match.lastIndexOf(tail);
      const before = match.slice(0, idx);
      const after = match.slice(idx);
      const guard =
        `if(!${t}.manual&&!${t}.slot&&(${k}.autoTag.minTriggerTokens??0)>0){` +
        `const _raw=String(${match.match(/const ([\w$]+)=\w+\.mes,$/) ? "" : ""}${args.at(-1).s}.mes??"").replace(/<bbi_image[\\s\\S]*?<\\/bbi_image>/gi,"").trim();` +
        `const _tok=typeof ${n}.getTokenCount=="function"?${n}.getTokenCount(_raw):(()=>{let _c=0,_a=0;for(const _ch of _raw)/[\\u3000-\\u9fff\\uf900-\\ufaff\\uac00-\\ud7af]/.test(_ch)?_c++:_a++;return Math.round(_c+_a/4)})();` +
        `if(_tok<${k}.autoTag.minTriggerTokens){${log}("runForFloor:skip",{floor:${e},reason:"below-min-trigger-tokens",tokens:_tok,minTriggerTokens:${k}.autoTag.minTriggerTokens});return}}`;
      return `${before}${guard}${after}`;
    },
    "Runtime minTriggerTokens gate in runForFloor",
    "auto-tag-disabled"
  );

  // M4. Settings UI: add 自动触发最小 Token 数 numeric input right after 提示词分析重试次数 hint
  code = replaceOnce(
    code,
    /(?<u>[\w$]+)\("label",[\w$]+,\[[\w$]+\[\d+\]\|\|\([\w$]+\[\d+\]=\k<u>\("span",\{class:"bbi-field-label"\},"提示词分析重试次数",-1\)\),[\w$]+\(\k<u>\("input",\{"onUpdate:modelValue":[\w$]+\[\d+\]\|\|\([\w$]+\[\d+\]=[\w$]+=>(?<j>[\w$]+)\((?<k>[\w$]+)\)\.autoTag\.retryCount=[\w$]+\),[\s\S]*?"提示词请求失败或返回格式有误时，最多再试几次。填 0 就只试一次。",-1\)\)/,
    (match, ...args) => {
      const { u, j, k } = args.at(-1);
      const ui =
        `,${u}("label",{key:"bbi-min-trigger-tokens",class:"bbi-num-row"},[` +
        `${u}("span",{class:"bbi-field-label"},"自动触发最小 Token 数"),` +
        `${u}("input",{class:"bbi-input bbi-num",type:"number",min:"0",step:"50",value:${j}(${k}).autoTag.minTriggerTokens??0,onInput:_ev=>{const _v=Math.max(0,Math.floor(Number(_ev.target.value)||0));${j}(${k}).autoTag.minTriggerTokens=_v}},null,40,["value"])` +
        `]),` +
        `${u}("p",{key:"bbi-min-trigger-tokens-hint",class:"bbi-field-hint"},"AI 回复低于此估算 Token 数时不自动触发生成 tag（填 0 表示不限制）。手动点击楼层画笔按钮不受影响。")`;
      return `${match}${ui}`;
    },
    "Settings UI 自动触发最小 Token 数",
    "提示词分析重试次数"
  );

  return code;
}


const SMALL_PANEL_RULE = [
  "【小分格取景约束】小分格（辅助小格、窄格、边角格、切入小格）尽量避免使用远景/全景（如 wide shot、long shot、establishing shot），优先采用特写（close-up）、近景或半身中景（upper body / medium shot）以保证人物面部表情与核心细节清晰可辨；远景仅保留给面积较大的主格或通栏格。",
  OFFSCREEN_REACTION_RULE,
  "【日漫阅读顺序与分镜逻辑（强制）】严格遵循日本漫画「从右到左、从上到下」阅读顺序排布全页分镜与格内气泡：时间上先发生的动作/先说的话必须放在更靠右或更靠上的画格（如「右上 → 右下 → 左侧」或「顶部 → 右下 → 左下」），严禁把先发生的事件排在左侧而把后续反应排在右侧导致阅读倒置；同一格内多条气泡按先读居右上、后读居左下排列。分镜内容必须符合因果与时空逻辑，上一格的动作、姿势与对白自然衔接下一格的反应与结果，不得跳戏、断层或自相矛盾；同一页跨分镜中角色间已建立的相对位置与持续肢体接触，只要文段未明确描写解除或改变，须在拍到对应部位的后续画格中持续保持。",
  "【双人互动连贯（避免反应格变孤立单人）】连续双人互动或服务场景中，切到单方表情/对白反应格时，必须收紧为脸部或肩部以上特写（face close-up / head and shoulders only, cropped above chest），可在前景或画格底部边缘保留互动线索（如另一方发丝、搭在肩上的手、动作牵引感或明确视线），禁止切出单人独自完整入镜的中景/全景。",
  "【分镜信息量、防重复与防无意义水格】严禁连续分镜内容重复：同一页内相邻画格之间、以及前后连续两张漫画之间，必须存在明显的动作阶段推进、机位/景别切换或表情转折，禁止把相同机位、相同构图或同一动作换说法重复绘制（未进入新阶段时切换观察角度、切入特写、转给表情反应或直接合并画格）。严禁无意义水格：每一格都必须承载实质剧情、核心互动动作、关键情绪反应、高价值视觉焦点或重要对白，禁止为了凑格数插入无叙事价值的纯过渡空镜（如单纯膝盖/小腿挪动、脚踝、空白床单、衣角等）；信息量不足时直接减少格数或扩大主格，不塞水格。",
  BUBBLE_SCENE_TRIGGER,
  BUBBLE_SCENE_DETAILS,
  ADULT_BUBBLE_ACTION_RULE
].join("\n");

const NORMAL_IGNORE_EGG_RULE = "【彩蛋隔离】正文常规生图阶段请忽略世界书中的【本轮彩蛋灵感】内容，只按目标正文剧情生成常规图片（彩蛋页将由插件在正文生图结束后单独额外生成）。";

export function applyWorldbookWhitelistAndEasterEggPatch(code) {
  // Capture global settings store name (k) from NaiPanel
  const storeMatch = code.match(
    /__name:"NaiPanel",setup\([^)]*\)\{const [\w$]+=[\w$]+\(\(\)=>(?<k>[\w$]+)\.defaultBackend==="nai"\)/
  );
  if (!storeMatch?.groups?.k) {
    throw new Error('[patch-comic] Failed to capture global settings store for worldbook/easter-egg');
  }
  const kStore = storeMatch.groups.k;

  // W1. Add includedWorldNames & includedWorldInfoPatterns to excludes default (sv) and normalizer (pv)
  code = replaceOnce(
    code,
    /return\{excludedChars:\[\],excludedWorldNames:\[\],excludedWorldInfoPatterns:\[\],customStripTags:\[\]\}/,
    'return{excludedChars:[],excludedWorldNames:[],excludedWorldInfoPatterns:[],includedWorldNames:[],includedWorldInfoPatterns:[],customStripTags:[]}',
    "Default excludes includedWorldNames/Patterns",
    "excludedWorldNames:[]"
  );

  code = replaceOnce(
    code,
    /excludedWorldInfoPatterns:Array\.isArray\((?<n>[\w$]+)\.excludedWorldInfoPatterns\)\?\k<n>\.excludedWorldInfoPatterns\.filter\((?<s>[\w$]+)=>typeof \k<s>=="string"&&\k<s>\.trim\(\)\.length>0\):(?<t>[\w$]+)\.excludedWorldInfoPatterns,/,
    (match, ...args) => {
      const { n, s, t } = args.at(-1);
      return (
        `${match}` +
        `includedWorldNames:Array.isArray(${n}.includedWorldNames)?${n}.includedWorldNames.filter(${s}=>typeof ${s}=="string"&&${s}.trim().length>0):${t}.includedWorldNames,` +
        `includedWorldInfoPatterns:Array.isArray(${n}.includedWorldInfoPatterns)?${n}.includedWorldInfoPatterns.filter(${s}=>typeof ${s}=="string"&&${s}.trim().length>0):${t}.includedWorldInfoPatterns,`
      );
    },
    "Normalize includedWorldNames/Patterns",
    "excludedWorldInfoPatterns:Array.isArray"
  );

  // W1b. Preserve includedWorldNames/Patterns when shared excludes sync (_v) runs
  code = replaceOnce(
    code,
    /(?<k>[\w$]+)\.excludes=\{excludedChars:(?<e>[\w$]+)\.excludedChars,excludedWorldNames:\k<e>\.excludedWorldNames,excludedWorldInfoPatterns:\k<e>\.excludedWorldInfoPatterns,customStripTags:\k<e>\.customStripTags\}/,
    (...args) => {
      const { k, e } = args.at(-1);
      return `${k}.excludes={excludedChars:${e}.excludedChars,excludedWorldNames:${e}.excludedWorldNames,excludedWorldInfoPatterns:${e}.excludedWorldInfoPatterns,includedWorldNames:Array.isArray(${k}.excludes?.includedWorldNames)?${k}.excludes.includedWorldNames:[],includedWorldInfoPatterns:Array.isArray(${k}.excludes?.includedWorldInfoPatterns)?${k}.excludes.includedWorldInfoPatterns:[],customStripTags:${e}.customStripTags}`;
    },
    "Preserve includedWorldNames/Patterns during shared excludes sync",
    "excludes={excludedChars:"
  );

  // W2. Replace Vy(e, t) world info filter with WHITELIST mode + Easter Egg entry filter
  code = replaceOnce(
    code,
    /function (?<vy>[\w$]+)\((?<e>[\w$]+),(?<t>[\w$]+)\)\{const (?<n>[\w$]+)=\k<e>\.world\?\.trim\(\);if\(\k<n>&&\k<t>\.excludedWorldNames\.includes\(\k<n>\)\)return!0;const (?<s>[\w$]+)=\k<e>\.comment\?\.trim\(\);if\(!\k<s>\)return!1;for\(const (?<i>[\w$]+) of \k<t>\.excludedWorldInfoPatterns\)\{const (?<o>[\w$]+)=\k<i>\.trim\(\);if\(!\k<o>\)continue;let (?<r>[\w$]+)=!1;try\{\k<r>=new RegExp\(\k<o>,"i"\)\.test\(\k<s>\)\}catch\{\k<r>=\k<s>\.toLowerCase\(\)\.includes\(\k<o>\.toLowerCase\(\)\)\}if\(\k<r>\)return!0\}return!1\}/,
    (...args) => {
      const { vy, e, t } = args.at(-1);
      return (
        `function ${vy}(${e},${t}){` +
        `const _nm=${e}.world?.trim()??"",_cm=${e}.comment?.trim()??"",_ct=typeof ${e}.content=="string"?${e}.content:"";` +
        `if(!(${kStore}?.nai?.comicEasterEgg===!0)&&(_cm.includes("本轮彩蛋灵感")||_ct.includes("【本轮彩蛋灵感】")))return!0;` +
        `const _books=Array.isArray(${t}?.includedWorldNames)?${t}.includedWorldNames:[],` +
        `_pats=Array.isArray(${t}?.includedWorldInfoPatterns)?${t}.includedWorldInfoPatterns.filter(_p=>typeof _p=="string"&&_p.trim()):[];` +
        `if(!_books.length&&!_pats.length)return!0;` +
        `if(_books.length&&(!_nm||!_books.includes(_nm)))return!0;` +
        `if(_pats.length){if(!_cm)return!0;let _hit=!1;for(const _p of _pats){const _q=_p.trim();if(!_q)continue;try{_hit=new RegExp(_q,"i").test(_cm)}catch{_hit=_cm.toLowerCase().includes(_q.toLowerCase())}if(_hit)break}if(!_hit)return!0}` +
        `return!1}`
      );
    },
    "World info whitelist + Easter Egg filter in Vy()",
    "excludedWorldNames.includes"
  );

  // W3. Redirect Settings setup worldbook handlers from excluded* to included*
  code = replaceOnce(
    code,
    /function (?<fe>[\w$]+)\((?<I>[\w$]+)\)\{return (?<k>[\w$]+)\.excludes\.excludedWorldNames\.includes\(\k<I>\)\}function (?<de>[\w$]+)\(\k<I>\)\{const (?<b>[\w$]+)=\k<k>\.excludes\.excludedWorldNames,(?<B>[\w$]+)=\k<b>\.indexOf\(\k<I>\);\k<B>>=0\?\k<b>\.splice\(\k<B>,1\):\k<b>\.push\(\k<I>\)\}const (?<ue>[\w$]+)=(?<ee>[\w$]+)\(""\);function (?<tt>[\w$]+)\(\)\{const \k<I>=\k<ue>\.value\.trim\(\);if\(!\k<I>\)\{\k<ue>\.value="";return\}\k<k>\.excludes\.excludedWorldInfoPatterns\.includes\(\k<I>\)\|\|\k<k>\.excludes\.excludedWorldInfoPatterns\.push\(\k<I>\),\k<ue>\.value=""\}function (?<bt>[\w$]+)\(\k<I>\)\{const \k<b>=\k<k>\.excludes\.excludedWorldInfoPatterns\.indexOf\(\k<I>\);\k<b>>=0&&\k<k>\.excludes\.excludedWorldInfoPatterns\.splice\(\k<b>,1\)\}/,
    (...args) => {
      const { fe, I, k, de, b, B, ue, ee, tt, bt } = args.at(-1);
      return (
        `function ${fe}(${I}){return(${k}.excludes.includedWorldNames??=[]).includes(${I})}` +
        `function ${de}(${I}){const ${b}=(${k}.excludes.includedWorldNames??=[]),${B}=${b}.indexOf(${I});${B}>=0?${b}.splice(${B},1):${b}.push(${I})}` +
        `const ${ue}=${ee}("");` +
        `function ${tt}(){const ${I}=${ue}.value.trim();if(!${I}){${ue}.value="";return}(${k}.excludes.includedWorldInfoPatterns??=[]).includes(${I})||${k}.excludes.includedWorldInfoPatterns.push(${I}),${ue}.value=""}` +
        `function ${bt}(${I}){const ${b}=(${k}.excludes.includedWorldInfoPatterns??=[]).indexOf(${I});${b}>=0&&${k}.excludes.includedWorldInfoPatterns.splice(${b},1)}`
      );
    },
    "Settings setup worldbook whitelist handlers",
    "excludes.excludedWorldNames.includes"
  );

  // W4. Update Settings render: 排除世界书内容 -> 附加世界书内容 + bind includedWorldNames / includedWorldInfoPatterns
  code = replaceOnce(
    code,
    /title:"排除世界书内容"/,
    'title:"附加世界书内容"',
    "Settings section title 附加世界书内容",
    "排除世界书内容"
  );
  code = replaceOnce(
    code,
    /" 从生成 tag 参考的世界书里剔除对画面无用的条目,省 token 也避免干扰。名单与柏宝书共享;仅影响副 API。 "/,
    '" 只将下方选中的世界书（或匹配条目名规则的激活条目）附加发送给生成 tag 参考，未选中的世界书不会发送。仅影响副 API。 "',
    "Settings section hint 附加世界书内容",
    "从生成 tag 参考的世界书里剔除"
  );
  code = replaceOnce(
    code,
    /"整本排除 · 已选 "/,
    '"整本附加 · 已选 "',
    "Settings label 整本附加",
    "整本排除 · 已选"
  );
  code = replaceOnce(
    code,
    /"未排除任何世界书,全部激活条目都会进 tag 生成参考。"/,
    '"未选择任何附加世界书，当前不会发送世界书内容。"',
    "Settings empty hint 附加世界书",
    "未排除任何世界书"
  );
  code = replaceOnce(
    code,
    /"按条目名过滤"/,
    '"按条目名附加（可选）"',
    "Settings label 按条目名附加",
    "按条目名过滤"
  );
  code = replaceOnce(
    code,
    /"整本排除世界书"/,
    '"整本附加世界书"',
    "Settings modal title 整本附加世界书",
    "整本排除世界书"
  );
  code = replaceOnce(
    code,
    /" 本 · 已排除 "/,
    '" 本 · 已附加 "',
    "Settings modal footer 已附加",
    "本 · 已排除"
  );
  // Replace UI bindings inside Settings render for excludedWorldNames / excludedWorldInfoPatterns
  const settingsUiIdx = code.indexOf('title:"附加世界书内容"');
  if (settingsUiIdx < 0) throw new Error('[patch-comic] Settings UI 附加世界书内容 not found');
  const headPart = code.slice(0, settingsUiIdx);
  const tailPart = code
    .slice(settingsUiIdx)
    .replace(/([\w$]+\([\w$]+\))\.excludes\.excludedWorldNames/g, "($1.excludes.includedWorldNames??[])")
    .replace(/([\w$]+\([\w$]+\))\.excludes\.excludedWorldInfoPatterns/g, "($1.excludes.includedWorldInfoPatterns??[])")
    .replace("用于过滤 MVU 机制条目,不需要可删。", "填写后仅附加条目备注名匹配该关键词或正则的条目；留空则附加已选世界书的全部激活条目。");
  code = headPart + tailPart;
  console.log("OK [Settings UI bindings switched to includedWorldNames/Patterns]");

  // E1. Default NAI config & normalizer: add comicEasterEgg: !1
  code = replaceOnce(
    code,
    /comicColorMode:"color",comicAntiPossession:!1,/,
    'comicColorMode:"color",comicEasterEgg:!1,comicAntiPossession:!1,',
    "Default NAI comicEasterEgg",
    'comicColorMode:"color"'
  );

  code = replaceOnce(
    code,
    /comicColorMode:(?<i>[\w$]+)\.comicColorMode==="monochrome"\?"monochrome":"color",comicAntiPossession:/,
    (...args) => {
      const { i } = args.at(-1);
      return `comicColorMode:${i}.comicColorMode==="monochrome"?"monochrome":"color",comicEasterEgg:typeof ${i}.comicEasterEgg=="boolean"?${i}.comicEasterEgg:!1,comicAntiPossession:`;
    },
    "Normalize NAI comicEasterEgg",
    'comicColorMode==="monochrome"'
  );

  // E2. Inject small-panel framing constraint + normal-pass Easter Egg isolation into K$ & q$
  code = replaceOnce(
    code,
    /(?<r>[\w$]+)\+="\\n\\n"\+"【正文状态与空间分段捕捉/,
    (match, ...args) => {
      const { r } = args.at(-1);
      return `${r}+="\\n\\n"+${JSON.stringify(SMALL_PANEL_RULE)}+"\\n\\n"+${JSON.stringify(NORMAL_IGNORE_EGG_RULE)};${match}`;
    },
    "Inject small-panel & Easter Egg isolation rule in K$",
    "【正文状态与空间分段捕捉"
  );

  code = replaceOnce(
    code,
    /(?<h>[\w$]+)\.push\("【正文状态与空间分段捕捉/,
    (match, ...args) => {
      const { h } = args.at(-1);
      return `${h}.push(${JSON.stringify(SMALL_PANEL_RULE)},${JSON.stringify(NORMAL_IGNORE_EGG_RULE)});${match}`;
    },
    "Inject small-panel & Easter Egg isolation rule in q$",
    "【正文状态与空间分段捕捉"
  );

  // E3. Dedicated independent Easter Egg pass in runForFloor using ILLUSTRATION MODE prompts & renderProfile
  code = replaceOnce(
    code,
    /if\(!(?<oe>[\w$]+)\)\{(?<ri>[\w$]+)\.delete\((?<m>[\w$]+)\),[\s\S]*?return\}for\(const (?<G>[\w$]+) of \k<oe>\.images\)\k<G>\.renderProfile=(?<W>[\w$]+);/,
    (match, ...args) => {
      const { oe, ri, m, G, W } = args.at(-1);
      const tailAnchor = `for(const ${G} of ${oe}.images)${G}.renderProfile=${W};`;
      const idx = match.lastIndexOf(tailAnchor);
      const before = match.slice(0, idx);
      const ctx = code.match(
        /const (?<ae>[\w$]+)=\{plan:null\},(?<se>[\w$]+)=(?<ue>[\w$]+)=>\{const [\w$]+=(?<lo>[\w$]+)\(\k<ue>,(?<p>[\w$]+)\.segments,(?<h>[\w$]+)\?0:(?<M>[\w$]+)\.minImages,\k<h>\?Number\.MAX_SAFE_INTEGER:\k<M>\.maxImages,void 0,[\w$]+\.mode==="illustration"\?void 0:\{fastLook:(?<X>[\w$]+)\}\);[\s\S]*?if\((?<ce>[\w$]+)\)\{const [\w$]+=(?<ad>[\w$]+)\(\k<ce>,(?<Q>[\w$]+)\);await (?<So>[\w$]+)\(\k<ce>,(?<Ae>[\w$]+),\{signal:(?<v>[\w$]+)\.signal,[\s\S]*?else await (?<Fr>[\w$]+)\(\k<Ae>,/
      );
      const rhMatch = code.match(
        /(?<r>[\w$]+)\?`重写提示词\(第 \$\{(?<e>[\w$]+)\} 楼/
      );
      const ifMatch = code.match(
        /(?<Ae2>[\w$]+)=await (?<IfFn>[\w$]+)\((?<nVar>[\w$]+),(?<eVar>[\w$]+),(?<MVar>[\w$]+),[\s\S]{0,120}?,(?<pVar>[\w$]+),(?<heVar>[\w$]+)\.text,[\w$]+,(?<VVar>[\w$]+),(?<NVar>[\w$]+),"select-scenes",/
      );
      const extraMatch = code.match(
        /const (?<oVar>[\w$]+)=[\w$]+\.mes,[\w$]+=[\w$]+\.slot,[\s\S]{0,800}?(?<tArg>[\w$]+)\.manual\?toastr\.info|if\(!(?<tArg2>[\w$]+)\.manual&&![\w$]+\.autoTag\.enabled\)/
      );
      const wtOtMatch = code.match(
        /if\([\w$]+\)return (?<wtFn>[\w$]+)\([\w$]+\)\[[\w$]+\.seq\]!==[\w$]+\?null:[\w$]+\([\w$]+,[\w$]+\.seq,[\w$]+\([\w$]+\.images\[0\]\)\);[\s\S]{0,600}?/
      );
      const otMatch = code.match(
        /const [\w$]+=(?<OtFn>[\w$]+)\([\w$]+\);for\(const [\w$]+ of [\w$]+\.images\)[\w$]+\.slotId=/
      );
      const oMatch = code.match(/const (?<oVar>[\w$]+)=[\w$]+\.mes,(?<rVar>[\w$]+)=(?<tArg>[\w$]+)\.slot,/);
      if (!ctx?.groups || !rhMatch?.groups || !ifMatch?.groups || !wtOtMatch?.groups || !otMatch?.groups || !oMatch?.groups) {
        throw new Error('[patch-comic] Failed to capture runForFloor vars for illustration Easter Egg pass');
      }
      const { lo, p, h, M, ce, ad, Q, So, Ae, v, Fr } = ctx.groups;
      const { r, e } = rhMatch.groups;
      const { IfFn, nVar, heVar, VVar, NVar } = ifMatch.groups;
      const { wtFn } = wtOtMatch.groups;
      const { OtFn } = otMatch.groups;
      const { oVar, tArg } = oMatch.groups;
      const eggPass =
        `if(!${r}&&!${h}&&${kStore}.defaultBackend==="nai"&&${kStore}.nai.comicEasterEgg===!0&&${p}.segments.length>0&&!${v}.signal.aborted){` +
        `const _hasEgg=${Ae}.some(_x=>_x.role==="system"&&typeof _x.content=="string"&&_x.content.includes("本轮彩蛋灵感"));` +
        `if(!_hasEgg&&${tArg}.easterEggOnly){toastr.warning("当前未检测到附加世界书中的【本轮彩蛋灵感】，请先在设置中附加对应世界书","柏宝绘");${ri}.delete(${m});return}if(_hasEgg){try{` +
        `const _lastSeg=${p}.segments[${p}.segments.length-1];` +
        `const _storyChars=Array.from(new Set([...${oe}.images.flatMap(_im=>Array.isArray(_im.characters)?_im.characters.map(_c=>String(_c?.name??"").trim()).filter(Boolean):[]),...${wtFn}(${oVar}).flatMap(_rw=>${OtFn}(_rw).characters.map(_c=>String(_c?.name??"").trim()).filter(Boolean))]));` +
        `const _eggPrompt=[` +
        `"【独立彩蛋图生成任务（插图模式，额外第 "+(${oe}.images.length+1)+" 张）】",` +
        `"本楼正文出场角色（仅读取角色身份与外貌，严禁依据正文剧情内容生图）："+(_storyChars.length?_storyChars.join("、"):"请从上方角色固定外貌库选取本楼出场角色"),` +
        `"要求：",` +
        `"1. 本次采用普通插图模式（非漫画分格，禁止使用 comic / panels / 分格 / 气泡 / Text:），按插图规范输出恰好 1 张完整插图（images 数组长度必须为 1，position 固定填 \\""+_lastSeg.id+"\\"）。",` +
        `"2. 画面内容、场景、动作与氛围必须【完全且仅仅】依据系统消息（附加世界书）中的【本轮彩蛋灵感】创作，不要画正文剧情。",` +
        `"3. 出场女角色的 characters[].tag 必须显式加上与设定一致的英文胸部大小提示词（如 A cup / flat chest / small breasts / medium breasts / large breasts 等），生图前在思考块列出各女角色胸部大小。",` +
        `"4. 返回合法 JSON（changes:[]，images:[{position:\\""+_lastSeg.id+"\\", ...}]）。 ⟦"+_lastSeg.id+"⟧"` +
        `].join("\\n");` +
        `const _eggN={...${NVar},nai:{...${NVar}.nai,comicMode:!1}};` +
        `const _eggMsgs=await ${IfFn}(${nVar},${e},{...${M},minImages:1,maxImages:1},null,{segments:[_lastSeg],promptText:_eggPrompt},${heVar}.text,"",${VVar},_eggN,"select-scenes",0);` +
        `const _eggHolder={plan:null};` +
        `const _eggVal=_raw=>{const _ep=${lo}(_raw,${p}.segments,1,1,void 0,void 0);if(!_ep.images.length)throw new Error("彩蛋图未返回图片");_ep.images[0].position=_lastSeg.id;_ep.images[0].sourceLine=_lastSeg.sourceLine;_ep.images[0].renderProfile={mode:"illustration",text:!1};_ep.images[0].slotId="bbi_easter_egg";_eggHolder.plan=_ep};` +
        `const _eggSrc=\`彩蛋插图(第 \${${e}} 楼)\`;` +
        `if(${ce}){const _ro=${ad}(${ce},${Q});await ${So}(${ce},_eggMsgs,{signal:${v}.signal,source:_eggSrc,validate:_eggVal,..._ro?{reasoningOverride:_ro}:{}})}else await ${Fr}(_eggMsgs,{signal:${v}.signal,source:_eggSrc,validate:_eggVal});` +
        `if(_eggHolder.plan?.images?.[0]){${oe}.images.push(_eggHolder.plan.images[0]);console.info("[柏宝绘] 已额外生成插图模式彩蛋图，总计 "+${oe}.images.length+" 张")}` +
        `}catch(_eggErr){console.warn("[柏宝绘] 彩蛋图额外生成失败（不影响常规正文图片）:",_eggErr);toastr.warning("彩蛋图生成失败，常规正文图片已正常保留","柏宝绘")}}}`;
      const newAfter = `for(const ${G} of ${oe}.images)${G}.renderProfile||(${G}.renderProfile=${W});`;
      return `${before}${eggPass}${newAfter}`;
    },
    "Dedicated illustration-mode Easter Egg pass in runForFloor",
    ".renderProfile="
  );

  // E4. UI in「默认参数」menu (NaiPanel): add 彩蛋功能 switch right after「插图提示词附加英文描述」
  code = replaceOnce(
    code,
    /(?<u>[\w$]+)\("div",[\w$]+,\[\k<u>\("div",[\w$]+,\[[\w$]+\[\d+\]\|\|\([\w$]+\[\d+\]=\k<u>\("div",\{class:"bbi-field-head"\},\[\k<u>\("span",\{class:"bbi-field-label"\},"竖图尺寸（宽 × 高）"\)\],-1\)\),[\w$]+\(\k<u>\("input",\{class:"bbi-input",type:"text","onUpdate:modelValue":[\w$]+\[\d+\]\|\|\([\w$]+\[\d+\]=[\w$]+=>(?<j>[\w$]+)\((?<k>[\w$]+)\)\.nai\.portraitSize=[\w$]+\)/,
    (match, ...args) => {
      const { u, j, k } = args.at(-1);
      const eeUi =
        `${u}("label",{key:"bbi-comic-easter-egg",class:"bbi-switch-row"},[` +
        `${u}("span",{class:"bbi-field-label"},"彩蛋功能"),` +
        `${u}("input",{type:"checkbox",class:"bbi-checkbox",checked:${j}(${k}).nai.comicEasterEgg===!0,onChange:_ev=>{${j}(${k}).nai.comicEasterEgg=_ev.target.checked}},null,40,["checked"])` +
        `]),` +
        `${u}("p",{key:"bbi-comic-easter-egg-hint",class:"bbi-field-hint"},"开启后，在设定的生图数量基础上，在正文末尾额外输出 1 页彩蛋页（内容严格遵循附加世界书中的【本轮彩蛋灵感】）；关闭时自动忽略【本轮彩蛋灵感】。"),`;
      return `${eeUi}${match}`;
    },
    "NaiPanel 默认参数 UI 彩蛋功能 switch",
    '"竖图尺寸（宽 × 高）"'
  );

  return code;
}


export function applyDialogueNewlineFixPatch(code) {
  // NL1. Ds(): preserve blank lines (\n\n) when multiline flag is true
  code = replaceOnce(
    code,
    /function (?<ds>[\w$]+)\((?<e>[\w$]+),(?<t>[\w$]+),(?<n>[\w$]+),(?<s>[\w$]+)=!1\)\{const (?<i>[\w$]+)=typeof \k<e>=="string"\?\k<e>\.trim\(\)\.replace\(\/\[\\r\\n\]\+\/g,\k<s>\?`\n`:" "\):"";/,
    (...args) => {
      const { ds, e, t, n, s, i } = args.at(-1);
      return `function ${ds}(${e},${t},${n},${s}=!1){const ${i}=typeof ${e}=="string"?(${s}?${e}.trim().replace(/\\r\\n?/g,\`\\n\`):${e}.trim().replace(/[\\r\\n]+/g," ")):"";`;
    },
    "Ds() preserve multi-sentence blank lines in Text:",
    "不得包含 bbi_image/tag/nl/negative/size 标签"
  );

  // NL2. lo(): preserve newlines in V2 Base tag when it contains Text:
  code = replaceOnce(
    code,
    /const (?<T>[\w$]+)=(?<ds>[\w$]+)\((?<x>[\w$]+)\.tag\?\?\k<x>\.prompt,"tag",(?<h>[\w$]+),\/\^\\s\*<image>\/i\.test\(String\(\k<x>\.tag\?\?\k<x>\.prompt\?\?""\)\)\);/,
    (...args) => {
      const { T, ds, x, h } = args.at(-1);
      return `const ${T}=${ds}(${x}.tag??${x}.prompt,"tag",${h},/^\\s*<image>|^\\s*Text:/im.test(String(${x}.tag??${x}.prompt??"")));`;
    },
    "lo() preserve Text: newlines in V2 Base tag",
    'tag 不能为空'
  );

  // NL3. xt(): preserve newlines when reading saved <bbi_image> Base tag containing Text:
  code = replaceOnce(
    code,
    /(?<S>[\w$]+)=\/\^\\s\*<image\[\\s>\]\/i\.test\((?<m>[\w$]+)\)\?\k<m>\.trim\(\)\.replace\(\/\\r\\n\?\/g,`\n`\):(?<t>[\w$]+)\(\k<m>\);/,
    (...args) => {
      const { S, m, t } = args.at(-1);
      return `${S}=/^\\s*<image[\\s>]|^\\s*Text:/im.test(${m})?${m}.trim().replace(/\\r\\n?/g,\`\\n\`):${t}(${m});`;
    },
    "xt() preserve Text: newlines in saved <bbi_image>",
    "replace(/<tag>"
  );

  return code;
}


export function applyEasterEggRedrawButtonPatch(code) {
  // R0. Allow easterEggOnly to run even when the floor already has <bbi_image> tags
  code = replaceOnce(
    code,
    /if\((?<su>[\w$]+)\((?<o>[\w$]+)\)&&!(?<t>[\w$]+)\.replace&&!(?<r>[\w$]+)&&!(?<c>[\w$]+)\)\{[\w$]+\([\w$]+,"already-has-image-tag",/,
    (match, ...args) => {
      const { t } = args.at(-1);
      return match.replace(`&&!${args.at(-1).c}){`, `&&!${args.at(-1).c}&&!${t}.easterEggOnly){`);
    },
    "Allow easterEggOnly when floor already has image tags",
    "already-has-image-tag"
  );

  // R1. Skip normal story LLM loop when t.easterEggOnly is true
  code = replaceOnce(
    code,
    /let (?<oe>[\w$]+)=null,(?<_e>[\w$]+)="";for\(let (?<G>[\w$]+)=0;\k<G><=(?<ie>[\w$]+)&&!\k<oe>;\k<G>\+\+\)\{/,
    (match, ...args) => {
      const { oe, _e } = args.at(-1);
      const oMatch = code.match(/const [\w$]+=[\w$]+\.mes,[\w$]+=(?<tArg>[\w$]+)\.slot,/);
      if (!oMatch?.groups?.tArg) throw new Error('[patch-comic] Failed to capture tArg for easterEggOnly loop skip');
      const { tArg } = oMatch.groups;
      return `let ${oe}=${tArg}.easterEggOnly?{changes:[],images:[]}:null,${_e}="";if(!${tArg}.easterEggOnly)for(let ${args.at(-1).G}=0;${args.at(-1).G}<=${args.at(-1).ie}&&!${oe};${args.at(-1).G}++){`;
    },
    "Skip normal story LLM loop when easterEggOnly",
    '=null,_e="";for(let '
  );

  // R2. Skip comic wardrobe post-processor Vu() when t.easterEggOnly is true
  code = replaceOnce(
    code,
    /if\((?<W>[\w$]+)\.mode!=="illustration"&&\((?<Vu>[\w$]+)\((?<oe>[\w$]+),/,
    (match, ...args) => {
      const oMatch = code.match(/const [\w$]+=[\w$]+\.mes,[\w$]+=(?<tArg>[\w$]+)\.slot,/);
      const { tArg } = oMatch.groups;
      return `if(!${tArg}.easterEggOnly&&${match.slice(3)}`;
    },
    "Skip Vu() comic post-processor when easterEggOnly",
    '.mode!=="illustration"&&('
  );

  // R3. In Ks() save handler: when t.easterEggOnly, replace ONLY existing bbi_easter_egg tag (or append at end) & trigger ONLY its generation
  code = replaceOnce(
    code,
    /const (?<P>[\w$]+)=(?<s>[\w$]+)\.swipe_id\?\?0,(?<U>[\w$]+)=(?<oe>[\w$]+)\.images\.length>0&&\((?<k>[\w$]+)\.autoTag\.autoGenerate\|\|!!(?<r>[\w$]+)\)&&!(?<h>[\w$]+);if\(\k<U>\)if\(\k<r>\)(?<xa>[\w$]+)\((?<w>[\w$]+),(?<e>[\w$]+),\k<P>,\k<r>\.seq,"force"\);else for\(let (?<G>[\w$]+)=0;\k<G><\k<oe>\.images\.length;\k<G>\+\+\)\k<xa>\(\k<w>,\k<e>,\k<P>,\k<G>\);let (?<te>[\w$]+)="";const (?<q>[\w$]+)=\{key:[\w$]+,value:[\w$]+\([\w$]+,[\w$]+\?\?0\)\},(?<J>[\w$]+)=await (?<Ks>[\w$]+)\(\k<e>,(?<G2>[\w$]+)=>\{if\(\k<r>\)return (?<wt>[\w$]+)\(\k<G2>\)\[\k<r>\.seq\]!==(?<l>[\w$]+)\?null:(?<Qm>[\w$]+)\(\k<G2>,\k<r>\.seq,(?<bo>[\w$]+)\(\k<oe>\.images\[0\]\)\);/,
    (match, ...args) => {
      const { P, s, U, oe, k, r, h, xa, w, e, G, wt, Qm, bo } = args.at(-1);
      const oMatch = code.match(/const [\w$]+=[\w$]+\.mes,[\w$]+=(?<tArg>[\w$]+)\.slot,/);
      const otMatch = code.match(/const [\w$]+=(?<Ot>[\w$]+)\([\w$]+\);for\(const [\w$]+ of [\w$]+\.images\)[\w$]+\.slotId=/);
      const { tArg } = oMatch.groups;
      const { Ot } = otMatch.groups;
      // Only trigger normal xa loop when NOT easterEggOnly; inside Ks handle easterEggOnly cleanly!
      return match
        .replace(
          `if(${U})if(${r})`,
          `if(${U}&&!${tArg}.easterEggOnly)if(${r})`
        )
        .replace(
          `if(${r})return ${wt}(`,
          `if(${tArg}.easterEggOnly){const _all=${wt}(${args.at(-1).G2}),_rawEgg=${bo}(${oe}.images[0]);let _ei=_all.findIndex(_rw=>${Ot}(_rw).slotId==="bbi_easter_egg");if(_ei<0&&_all.length>0&&${k}.nai.comicMode&&${Ot}(_all[_all.length-1]).renderProfile?.mode==="illustration")_ei=_all.length-1;if(_ei>=0){${k}.autoTag.autoGenerate&&${xa}(${w},${e},${P},_ei,"force");return ${Qm}(${args.at(-1).G2},_ei,_rawEgg)}${k}.autoTag.autoGenerate&&${xa}(${w},${e},${P},_all.length,"force");return ${args.at(-1).G2}.trimEnd()+"\\n\\n"+_rawEgg}if(${r})return ${wt}(`
        );
    },
    "Ks() surgical replace/append for easterEggOnly",
    '.swipe_id??0,'
  );

  // R4. Forward easterEggOnly option in _2(e, t={})
  code = replaceOnce(
    code,
    /async function (?<fn>[\w$]+)\((?<e>[\w$]+),(?<t>[\w$]+)=\{\}\)\{await (?<pc>[\w$]+)\(\k<e>,\{manual:!0,replace:\k<t>\.replace,note:\k<t>\.note\}\)\}/,
    (...args) => {
      const { fn, e, t, pc } = args.at(-1);
      return `async function ${fn}(${e},${t}={}){await ${pc}(${e},{manual:!0,replace:${t}.replace,note:${t}.note,easterEggOnly:${t}.easterEggOnly})}`;
    },
    "Forward easterEggOnly in _2()",
    "manual:!0,replace:"
  );

  // R5. Show "重新生成彩蛋页 tag" button ONLY inside the top-right three-dot menu of cards tagged with <slot>bbi_easter_egg</slot>
  code = replaceOnce(
    code,
    /(?<u>[\w$]+)\("button",\{class:"bbi-fab",type:"button",title:"编辑提示词",onClick:[\w$]+\[\d+\]\|\|\([\w$]+\[\d+\]=(?<G>[\w$]+)=>\{(?<c>[\w$]+)\.value=!1,[\w$]+\(\)\}\)\},\[(?<D>[\w$]+)\((?<re>[\w$]+),\{name:"edit",size:15\}\)\]\),/,
    (match, ...args) => {
      const { u, G, c, D, re } = args.at(-1);
      const fn2Match = code.match(/async function (?<fn2>[\w$]+)\([\w$]+,[\w$]+=\{\}\)\{await [\w$]+\([\w$]+,\{manual:!0,replace:/);
      const propsMatch = code.match(/\{chatId:(?<tp>[\w$]+)\.chatId,messageId:\k<tp>\.messageId,swipeId:\k<tp>\.swipeId,seq:\k<tp>\.seq,slotId:\k<tp>\.slotId,/);
      const blkMatch = code.match(/title:"编辑提示词"[\s\S]{0,220}?\?\((?<op>[\w$]+)\(\),(?<bl>[\w$]+)\("button",[\s\S]{0,220}?\):(?<cm>[\w$]+)\("",!0\)/);
      if (!fn2Match?.groups?.fn2 || !propsMatch?.groups?.tp || !blkMatch?.groups?.op || !blkMatch?.groups?.bl || !blkMatch?.groups?.cm) {
        throw new Error('[patch-comic] Failed to capture card menu helpers for Easter Egg redraw button');
      }
      const { fn2 } = fn2Match.groups;
      const { tp } = propsMatch.groups;
      const { op, bl, cm } = blkMatch.groups;
      const eggMenuBtn =
        `(${tp}.slotId==="bbi_easter_egg"||(typeof ${tp}.rawTag=="string"&&${tp}.rawTag.includes("<slot>bbi_easter_egg</slot>")))` +
        `?(${op}(),${bl}("button",{key:"bbi-egg-regen",class:"bbi-fab",type:"button",title:"重新生成彩蛋页 tag（插图模式，不影响本楼正文图片）",onClick:${G}=>{${c}.value=!1,${fn2}(${tp}.messageId,{easterEggOnly:!0})}},[${D}(${re},{name:"sparkles",size:15})]))` +
        `:${cm}("",!0),`;
      return `${match}${eggMenuBtn}`;
    },
    "Card three-dot menu Easter Egg button (marked bbi_easter_egg only)",
    'title:"编辑提示词"'
  );

  return code;
}

export function applyAiUseCoordsPatch(code) {
  if (code.includes("aiUseCoords:!0") && code.includes("__bbiParseCenter") && code.includes("【漫画分格角色坐标精准定位规范（AI默认角色位置已关闭）】")) {
    console.log("SKIP [AI default character position & comic coordinate prompt patch already applied]");
    return code;
  }

  const COMIC_COORDS_RULE =
    "【漫画分格角色坐标精准定位规范（AI默认角色位置已关闭）】\n" +
    "当前已关闭「AI 默认角色位置」（NAI 将以 use_coords: true 按坐标绘制每个角色），因此必须为 characters[] 中每一条人物对象补充精确的 \"center\" 字段：\n" +
    "1. 格式规范：\"center\":{\"x\":0.280,\"y\":0.200}（归一化小数 0.000–1.000，保留 2~3 位小数；x 为页面从左到右，y 为页面从上到下）。\n" +
    "2. 格×角色槽坐标映射铁律（必须严格落在对应画格的几何区域内，与 Base 分格布局句完全一致）：\n" +
    "   - 顶排双格：左上格 x≈0.220–0.320, y≈0.160–0.260（如 {\"x\":0.280,\"y\":0.200}）；右上格 x≈0.680–0.780, y≈0.160–0.260（如 {\"x\":0.720,\"y\":0.200}）。\n" +
    "   - 中排画格：y≈0.460–0.560，x 按该格在页面中的左/中/右位置分配（如中左小格 {\"x\":0.250,\"y\":0.520}，中右大格 {\"x\":0.680,\"y\":0.520}）。\n" +
    "   - 底部通栏大格：y≈0.740–0.840；单人居中 x≈0.500；双人同格采用左右+轻微高低错落（如左下 {\"x\":0.260,\"y\":0.820}、右上 {\"x\":0.740,\"y\":0.740}），既拉开景深又为上方对白气泡留空。\n" +
    "   - 竖向单大格或竖图双人贴近互动：采用一高一低斜向错落坐标（如 {\"x\":0.350,\"y\":0.580} 与 {\"x\":0.680,\"y\":0.420}），避免头部重叠并留出气泡空间。\n" +
    "3. 同格多人防重叠：同一画格内 ≥2 名角色时，横向间距须 ≥0.26（且可错开 y 轴 0.06–0.14 表现前后/高低差），严禁两名角色坐标重叠或漂移出所属画格。\n" +
    "4. 思考块坐标对账：输出 JSON 前，先在 <thinking> 中逐格列出「格×角色坐标映射」（如 格1(右上) char_1{0.720,0.200} | 格2(左上) char_2{0.280,0.200} | 格4(底通栏) char_3{0.740,0.740}、char_4{0.260,0.820}），核对无越界、无撞车后再输出 JSON。";

  const ILLUST_COORDS_RULE =
    "\n\n[Character Coordinates (AI Default Position OFF)]\n" +
    "Because AI Default Character Position is turned OFF (use_coords: true), include a \"center\" field formatted as {\"x\":0.350,\"y\":0.580} (normalized 0.000-1.000, x = left-to-right, y = top-to-bottom) for every item in characters[]:\n" +
    "- Solo character: {\"x\":0.500,\"y\":0.500} (or slightly off-center for dynamic framing).\n" +
    "- 2 characters in vertical/portrait framing: stagger both x and y (e.g., {\"x\":0.350,\"y\":0.580} and {\"x\":0.680,\"y\":0.420}) for clear depth and headroom.\n" +
    "- 2+ characters side-by-side: separate horizontally by at least 0.26 (e.g., 0.280 / 0.720) with subtle vertical stagger if heights or depths differ.";

  if (!code.includes("aiUseCoords:!0")) {
    // 1. Default NAI setting: aiUseCoords: true (matching st-chatu8 AI_use_coords default true)
    code = replaceOnce(
      code,
      /comicAntiPossession:!1,/,
      "aiUseCoords:!0,comicAntiPossession:!1,",
      "Default NAI aiUseCoords"
    );

    // 2. Normalize aiUseCoords in NAI settings normalizer
    code = replaceOnce(
      code,
      /comicAntiPossession:typeof (?<s>[\w$]+)\.comicAntiPossession=="boolean"\?\k<s>\.comicAntiPossession:(?<t>[\w$]+)\.comicAntiPossession,/,
      (match, ...args) => {
        const { s, t } = args.at(-1);
        return `aiUseCoords:typeof ${s}.aiUseCoords=="boolean"?${s}.aiUseCoords:${t}.aiUseCoords,${match}`;
      },
      "Normalize NAI aiUseCoords"
    );

    // 3. Preserve optional center field in <bbi_image> <characters> JSON parser
    code = replaceOnce(
      code,
      /const (?<C>[\w$]+)=(?<T>[\w$]+),(?<L>[\w$]+)=(?<t>[\w$]+)\(typeof \k<C>\.name=="string"\?\k<C>\.name:""\),(?<V>[\w$]+)=\([\w$]+=>[\s\S]{1,120}\)\(typeof \k<C>\.tag=="string"\?\k<C>\.tag:""\),(?<N>[\w$]+)=\k<t>\(typeof \k<C>\.nl=="string"\?\k<C>\.nl:""\),(?<W>[\w$]+)=\k<t>\(typeof \k<C>\.negative=="string"\?\k<C>\.negative:""\);return \k<L>&&\k<V>\?\[\{name:\k<L>,tag:\k<V>,nl:\k<N>,\.\.\.\k<W>\?\{negative:\k<W>\}:\{\}\}\]:\[\]/,
      (match, ...args) => {
        const { C, L, V, N, W } = args.at(-1);
        return match.replace(
          `{name:${L},tag:${V},nl:${N},...${W}?{negative:${W}}:{}}`,
          `{name:${L},tag:${V},nl:${N},...${W}?{negative:${W}}:{},...${C}.center!==void 0?{center:${C}.center}:{}}`
        );
      },
      "Preserve character center in <bbi_image> parser"
    );

    // 4. Preserve optional center / centers / coordinates field in LLM JSON characters parser
    code = replaceOnce(
      code,
      /for\(const (?<m>[\w$]+) of\["negative","outfit","wardrobe","outfitView","panel"\]\)if\(typeof (?<a>[\w$]+)\[\k<m>\]=="string"\)try\{const (?<S>[\w$]+)=(?<Ds>[\w$]+)\(\k<a>\[\k<m>\],`characters\[\$\{(?<o>[\w$]+)\}\]\.\$\{\k<m>\}`\s*,(?<t>[\w$]+)\);\(\k<S>\|\|\k<m>==="outfit"\|\|\k<m>==="wardrobe"\|\|\k<m>==="outfitView"\)&&\((?<p>[\w$]+)\[\k<m>\]=\k<S>\)\}catch\{\}/,
      (match, ...args) => {
        const { a, p } = args.at(-1);
        return `${match}const _rc=${a}.center??${a}.centers??${a}.coordinates;if(_rc!==void 0&&_rc!==null&&_rc!=="")${p}.center=_rc;`;
      },
      "Preserve character center in LLM JSON parser"
    );

    // 5. Append normalized coordinate rule to naiV5Spec (illustration mode) when aiUseCoords is OFF (false)
    code = replaceOnce(
      code,
      /(?<l>[\w$]+)=\((?<s>[\w$]+)\.nai\.comicExtraRules\?\?""\)\.trim\(\);return \k<l>&&\((?<a>[\w$]+)\+=`[\s\S]{1,220}\$\{\k<l>\}`\),\k<a>\}const (?<o>[\w$]+)=(?<n>[\w$]+)\?\((?<e>[\w$]+)\.prompts\?\.naiV5Spec\?\?""\)\.trim\(\)\|\|(?<tv>[\w$]+):\((?:\k<e>)\.prompts\?\.naiSpec\?\?""\)\.trim\(\)\|\|(?<xS>[\w$]+),(?<r>[\w$]+)=(?<ll>[\w$]+)\(\k<o>,(?<t>[\w$]+)\);return \k<n>\?`\$\{\k<r>\}\n\$\{(?<Zv>[\w$]+)\}`:\k<r>/,
      (match, ...args) => {
        const { s, n, r, Zv } = args.at(-1);
        const oldRet = `return ${n}?\`\${${r}}\n\${${Zv}}\`:${r}`;
        const newRet = `const _coordHint=${n}&&${s}?.nai?.aiUseCoords===!1?${JSON.stringify(ILLUST_COORDS_RULE)}:"";return ${n}?\`\${${r}}\${_coordHint}\n\${${Zv}}\`:${r}`;
        if (!match.includes(oldRet)) {
          throw new Error("[patch-comic] Unexpected naiV5Spec return statement");
        }
        return match.replace(oldRet, newRet);
      },
      "Inject coordinate instruction in naiV5Spec when aiUseCoords is OFF"
    );

    // 6. NAI request payload builder: inject __bbiParseCenter helper & toggle use_coords / centers / characterPrompts
    const helperCode =
      `function __bbiParseCenter(v){` +
      `if(v==null||v==="")return null;` +
      `const _cl=n=>Number(Math.min(1,Math.max(0,n)).toFixed(3));` +
      `if(Array.isArray(v)&&v.length>=2){const x=parseFloat(v[0]),y=parseFloat(v[1]);if(!isNaN(x)&&!isNaN(y))return{x:_cl(x),y:_cl(y)};return null}` +
      `if(typeof v=="object"){const x=parseFloat(v.x??v.X),y=parseFloat(v.y??v.Y);if(!isNaN(x)&&!isNaN(y))return{x:_cl(x),y:_cl(y)};return null}` +
      `if(typeof v!="string")return null;` +
      `const s=v.trim();if(!s)return null;` +
      `try{if((s.startsWith("[")&&s.endsWith("]"))||(s.startsWith("{")&&s.endsWith("}"))){const j=JSON.parse(s);const r=__bbiParseCenter(j);if(r)return r}}catch{}` +
      `const cm=s.match(/^[\\[\\{\\(\\s]*(?:['"]?x['"]?\\s*[:=]\\s*)?([-+]?[0-9.]+)\\s*[,，\\s]\\s*(?:['"]?y['"]?\\s*[:=]\\s*)?([-+]?[0-9.]+)[\\]\\}\\)\\s]*$/i);` +
      `if(cm){const x=parseFloat(cm[1]),y=parseFloat(cm[2]);if(!isNaN(x)&&!isNaN(y))return{x:_cl(x),y:_cl(y)}}` +
      `const gm=s.match(/([a-e])([1-5])/i);` +
      `if(gm){const col={a:.1,b:.3,c:.5,d:.7,e:.9},row={1:.1,2:.3,3:.5,4:.7,5:.9};return{x:col[gm[1].toLowerCase()]??.5,y:row[parseInt(gm[2],10)]??.5}}` +
      `return null}`;

    code = replaceOnce(
      code,
      /(?<prefix>normalize_reference_strength_multiple:(?<e>[\w$]+)\.normalizeRefStrength,)use_coords:!1\};if\((?<Al>[\w$]+)\(\k<e>\.model\)\)(?<p>[\w$]+)\.sm=!1,\k<p>\.sm_dyn=!1,\k<p>\.reference_image_multiple=\[\],\k<p>\.reference_information_extracted_multiple=\[\];else\{\k<p>\.reference_image_multiple_cached=\[\];const (?<h>[\w$]+)=\k<e>\.comicMode&&(?<vn>[\w$]+)\(\k<e>\.model\),(?<w>[\w$]+)=(?<a>[\w$]+)\?(?<fb>[\w$]+)\((?<kl>[\w$]+)\(\k<a>\)\):(?<t>[\w$]+)\.characters\?\?\[\],(?<x>[\w$]+)=(?<Cl>[\w$]+)\(\k<e>\.model\)\?\k<w>\.map\((?<m>[\w$]+)=>\(\{char_caption:(?<Tk>[\w$]+)\(\k<h>&&\k<e>\.comicDialogue===!1\?\{\.\.\.\k<m>,tag:(?<pu>[\w$]+)\(\k<m>\.tag\),nl:\k<pu>\(\k<m>\.nl\)\}:\k<m>\),centers:\[\{x:\.5,y:\.5\}\]\}\)\):\[\];\k<p>\.characterPrompts=\[\],\k<p>\.v4_prompt=\{caption:\{base_caption:(?<r>[\w$]+),char_captions:\k<x>\},use_coords:!1,use_order:!0\},\k<p>\.v4_negative_prompt=\{caption:\{base_caption:(?<l>[\w$]+),char_captions:\k<x>\.map\(\(\k<m>,(?<S>[\w$]+)\)=>\(\{char_caption:(?<f>[\w$]+)\?"":\k<w>\[\k<S>\]\?\.negative\?\.trim\(\)\?\?"",centers:\[\{x:\.5,y:\.5\}\]\}\)\)\},legacy_uc:!1\}\}/,
      (match, ...args) => {
        const { prefix, e, Al, p, h, vn, w, a, fb, kl, t, x, Cl, m, Tk, pu, r, l, S, f } = args.at(-1);
        return (
          `${prefix}use_coords:${e}.aiUseCoords===!1};` +
          `if(${Al}(${e}.model))${p}.sm=!1,${p}.sm_dyn=!1,${p}.reference_image_multiple=[],${p}.reference_information_extracted_multiple=[];` +
          `else{${p}.reference_image_multiple_cached=[];` +
          `const _useCoords=${e}.aiUseCoords===!1,${h}=${e}.comicMode&&${vn}(${e}.model),${w}=${a}?${fb}(${kl}(${a})):${t}.characters??[];` +
          `const _isSfx=_c=>/^sfx(?:_\\d+)?$/i.test(String(_c?.name??"").trim())||(/\\bsound\\s+effects?\\b/i.test(String(_c?.tag??""))&&!/\\bspeech\\s+bubble\\b|\\bthought\\s+bubble\\b/i.test(String(_c?.tag??"")));` +
          `const _sfxNeg="speech bubble, thought bubble, dialogue box, dialogue, talking, speaking, speech bubble tail, bubble outline, rounded box, black speech bubble, pink speech bubble, white speech bubble, colored speech bubble, oval, circle, person, 1girl, 1boy, face";` +
          `const _slotUc=_c=>{const _u=_c?.negative?.trim()??"";return _isSfx(_c)?(_u?_u+", "+_sfxNeg:_sfxNeg):_u};` +
          `const _fmtCap=(_c,_raw)=>{if(!_isSfx(_c)||/-2\\.5::speech bubble::/i.test(_raw))return _raw;const _ti=_raw.search(/(?:^|\\n)Text:/i);const _posW="1.8::sound effects::, 1.5::onomatopoeia::, 1.5::floating text::, 1.4::borderless::, 1.3::outlined text::, ";const _negW=", -2.5::speech bubble::, -2::thought bubble::, -2::dialogue::, -2::speech::, -2::black speech bubble::, -2::pink speech bubble::, -2::white speech bubble::";return _ti>=0?_posW+_raw.slice(0,_ti)+_negW+_raw.slice(_ti):_posW+_raw+_negW};` +
          `const ${x}=${Cl}(${e}.model)?${w}.map((${m},_ci)=>{const _cc=_useCoords?(__bbiParseCenter(${m}.center??${m}.centers??${m}.coordinates)??(${w}.length<=1?{x:.5,y:.5}:{x:Number(((_ci+1)/(${w}.length+1)).toFixed(3)),y:.5})):{x:.5,y:.5};const _cap=${Tk}(${h}&&${e}.comicDialogue===!1?{...${m},tag:${pu}(${m}.tag),nl:${pu}(${m}.nl)}:${m});return{char_caption:_fmtCap(${m},_cap),centers:[_cc]}}):[];` +
          `${p}.characterPrompts=_useCoords?${x}.map((${m},${S})=>({prompt:${m}.char_caption,uc:${f}?"":_slotUc(${w}[${S}]),center:${m}.centers[0],enabled:!0})):[],` +
          `${p}.v4_prompt={caption:{base_caption:${r},char_captions:${x}},use_coords:_useCoords,use_order:!0},` +
          `${p}.v4_negative_prompt={caption:{base_caption:${l},char_captions:${x}.map((${m},${S})=>({char_caption:${f}?"":_slotUc(${w}[${S}]),centers:${m}.centers}))},legacy_uc:!1}}`
        );
      },
      "NAI payload use_coords / centers / characterPrompts"
    );

    // Inject __bbiParseCenter helper right before NAI payload builder
    code = replaceOnce(
      code,
      /(?=function [\w$]+\([\w$]+,[\w$]+\)\{const [\w$]+=[\w$]+\.size\?\?"portrait")/,
      `${helperCode}`,
      "Inject __bbiParseCenter helper"
    );

    // 7. Vue UI: add「AI 默认角色位置」switch in NaiPanel → 默认参数 (anchored to our own bbi-comic-easter-egg block)
    code = replaceOnce(
      code,
      /(?<u>[\w$]+)\("label",\{key:"bbi-comic-easter-egg",class:"bbi-switch-row"\},\[\k<u>\("span",\{class:"bbi-field-label"\},"彩蛋功能"\),\k<u>\("input",\{type:"checkbox",class:"bbi-checkbox",checked:(?<j>[\w$]+)\((?<k>[\w$]+)\)\.nai\.comicEasterEgg===!0,onChange:_ev=>\{\k<j>\(\k<k>\)\.nai\.comicEasterEgg=_ev\.target\.checked\}\},null,40,\["checked"\]\)\]\),\k<u>\("p",\{key:"bbi-comic-easter-egg-hint",class:"bbi-field-hint"\},"[^"]+"\),/,
      (match, ...args) => {
        const { u, j, k } = args.at(-1);
        const sw =
          `${u}("label",{key:"bbi-ai-use-coords",class:"bbi-switch-row"},[` +
          `${u}("span",{class:"bbi-field-label"},"AI 默认角色位置"),` +
          `${u}("input",{type:"checkbox",class:"bbi-checkbox",checked:${j}(${k}).nai.aiUseCoords!==!1,onChange:_ev=>{${j}(${k}).nai.aiUseCoords=_ev.target.checked}},null,40,["checked"])` +
          `]),` +
          `${u}("p",{key:"bbi-ai-use-coords-hint",class:"bbi-field-hint"},"开启时由 NovelAI AI 自动决定角色位置（use_coords: false，与官网默认一致）；关闭时启用漫画/插图精准角色坐标提示词（use_coords: true，按分格区域输出归一化坐标 {x,y}，未指定时按从左到右均匀分布）；彩蛋页固定开启 AI 默认角色位置。"),`;
        return `${match}${sw}`;
      },
      "Vue UI AI 默认角色位置 switch in NaiPanel"
    );
  } else {
    // Upgrade existing v1 naiV5Spec hint & UI hint in-place if upgrading from v1
    code = code.replace(
      /const _coordHint=([\w$]+)&&([\w$]+)\?\.nai\?\.aiUseCoords===!1\?"\\n\\n\[Character Coordinates \(AI Default Position OFF\)\][^"]*":"";/,
      `const _coordHint=$1&&$2?.nai?.aiUseCoords===!1?${JSON.stringify(ILLUST_COORDS_RULE)}:"";`
    );
    code = code.replace(
      `"开启时由 NovelAI AI 自动决定角色位置（use_coords: false，与官网默认一致）；关闭时启用坐标定位（use_coords: true），自动让 LLM 输出角色 5×5 网格坐标（a1–e5），未指定时按从左到右均匀分布。"`,
      `"开启时由 NovelAI AI 自动决定角色位置（use_coords: false，与官网默认一致）；关闭时启用漫画/插图精准角色坐标提示词（use_coords: true，按分格区域输出归一化坐标 {x,y}，未指定时按从左到右均匀分布）；彩蛋页固定开启 AI 默认角色位置。"`
    );
  }

  // 8. Inject Comic Mode precise character coordinate prompt in simple comic mode (xC / q$) when aiUseCoords === false
  code = replaceOnce(
    code,
    /(?<t>[\w$]+)\.comicColorMode==="monochrome"\?"【色彩\(黑白漫画脱色\)】[^"]+":"【色彩】[^"]+"\];(?<arr>[\w$]+)\.push\("【小分格取景约束】[^"]+","【彩蛋隔离】[^"]+"\);/,
    (match, ...args) => {
      const { t, arr } = args.at(-1);
      return `${match}if(${t}.aiUseCoords===!1)${arr}.push(${JSON.stringify(COMIC_COORDS_RULE)});`;
    },
    "Inject comic coordinate rules in simple comic mode (q$)"
  );

  // 9. Include example center coords in simple comic mode JSON example wrapper when aiUseCoords === false
  code = replaceOnce(
    code,
    /(if\((?<t>[\w$]+)\.comicDialogue!==!1\)\{if\(!\/chinese text\/i\.test\(_img\.tag\)\)_img\.tag\+=", text, chinese text";if\(_img\.characters\?\.\[0\]&&!\/Text:\/i\.test\(_img\.characters\[0\]\.tag\)\)_img\.characters\[0\]\.tag\+=[^}]+\})/,
    (match, ...args) => {
      const { t } = args.at(-1);
      return `${match}if(${t}.aiUseCoords===!1&&Array.isArray(_img.characters)){_img.characters.forEach((_c,_i)=>{if(!_c.center)_c.center=_i===0?{x:.28,y:.2}:{x:.72,y:.2}})}`;
    },
    "Inject example center coords in simple comic mode example JSON"
  );

  // 10. Inject Comic Mode precise character coordinate prompt in full comic mode (SC / K$) when aiUseCoords === false
  code = replaceOnce(
    code,
    /(?<a>[\w$]+)\+=[^+]+\+"【小分格取景约束】[^"]+"\+[^+]+\+"【彩蛋隔离】[^"]+";(?=\k<a>\+=[^+]+\+"【正文状态与空间分段捕捉[\s\S]{1,4000}const [\w$]+=\((?<s>[\w$]+)\.nai\.comicExtraRules\?\?""\)\.trim\(\))/,
    (match, ...args) => {
      const { a, s } = args.at(-1);
      return `${match}if(${s}?.nai?.aiUseCoords===!1)${a}+=${JSON.stringify("\n\n"+COMIC_COORDS_RULE)};`;
    },
    "Inject comic coordinate rules in full comic mode (K$)"
  );

  // 11. Easter Egg page ALWAYS forces AI default character position ON (aiUseCoords: true)
  // 11a. In dedicated Easter Egg tag-generation pass: force aiUseCoords:!0 in _eggN and renderProfile
  code = replaceOnce(
    code,
    /const _eggN=\{\.\.\.(?<N>[\w$]+),nai:\{\.\.\.\k<N>\.nai,comicMode:!1\}\};/,
    (match, ...args) => {
      const { N } = args.at(-1);
      return `const _eggN={...${N},nai:{...${N}.nai,comicMode:!1,aiUseCoords:!0}};`;
    },
    "Force aiUseCoords:true in Easter Egg tag-generation pass"
  );
  code = replaceOnce(
    code,
    /_ep\.images\[0\]\.renderProfile=\{mode:"illustration",text:!1\};/,
    `_ep.images[0].renderProfile={mode:"illustration",text:!1,aiUseCoords:!0};`,
    "Mark Easter Egg renderProfile with aiUseCoords:true"
  );
  // 11b. At NAI image generation call site (Nk): force aiUseCoords:!0 whenever card is Easter Egg
  code = replaceOnce(
    code,
    /await (?<Nk>[\w$]+)\((?<e>[\w$]+)\.renderProfile\?(?<G1>[\w$]+)\((?<s>[\w$]+)\.nai,\k<e>\.renderProfile\):\k<s>\.nai,\{prompt:\k<e>\.prompt,/,
    (match, ...args) => {
      const { Nk, e, G1, s } = args.at(-1);
      return `await ${Nk}((()=>{const _nc=${e}.renderProfile?${G1}(${s}.nai,${e}.renderProfile):${s}.nai;return(${e}.slotId==="bbi_easter_egg"||${e}.renderProfile?.aiUseCoords===!0)?{..._nc,aiUseCoords:!0}:_nc})(),{prompt:${e}.prompt,`;
    },
    "Force aiUseCoords:true at NAI generation call site for Easter Egg cards"
  );

  // 12. Preserve aiUseCoords:true inside renderProfile parser (W1) so <render> round-trips cleanly
  code = replaceOnce(
    code,
    /if\(\["illustration","comic-v1","comic-v2"\]\.includes\(String\((?<t>[\w$]+)\.mode\)\)\)return\{mode:\k<t>\.mode,text:\k<t>\.text!==!1\}/,
    (match, ...args) => {
      const { t } = args.at(-1);
      return `if(["illustration","comic-v1","comic-v2"].includes(String(${t}.mode)))return{mode:${t}.mode,text:${t}.text!==!1,...${t}.aiUseCoords===!0?{aiUseCoords:!0}:{}}`;
    },
    "Preserve aiUseCoords in renderProfile parser (W1)"
  );

  // 13. Preserve character center when saving edits in PromptEditor
  code = replaceOnce(
    code,
    /characters:(?<c>[\w$]+)\.value\.map\((?<M>[\w$]+)=>\(\{name:(?<f>[\w$]+)\(\k<M>\.name\),tag:\/\^\\s\*Text:\/im\.test\(\k<M>\.tag\)\?\k<M>\.tag\.trim\(\)\.replace\(\/\\r\\n\?\/g,`[\r\n]+`\):\k<f>\(\k<M>\.tag\),nl:\k<f>\(\k<M>\.nl\),\.\.\.\k<M>\.negative\?\.trim\(\)\?\{negative:\k<f>\(\k<M>\.negative\)\}:\{\}\}\)\)\.filter\(\k<M>=>\k<M>\.name&&\k<M>\.tag\)/,
    (match, ...args) => {
      const { M, f } = args.at(-1);
      return match.replace(
        `{negative:${f}(${M}.negative)}:{}`,
        `{negative:${f}(${M}.negative)}:{},...${M}.center!==void 0?{center:${M}.center}:{}`
      );
    },
    "Preserve character center in PromptEditor save"
  );

  return code;
}


function main() {
  if (!fs.existsSync(JS_PATH)) {
    throw new Error(`dist/index.js not found at ${JS_PATH}`);
  }
  let code = fs.readFileSync(JS_PATH, "utf8").replace(/\r\n/g, "\n");

  const mf = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));
  if (typeof mf.version !== "string" || !mf.version.trim()) throw new Error("Missing upstream manifest version");
  const upstreamVersion = mf.version.trim();
  mf.version = upstreamVersion + "-fix";
  if (FORK_REPO) mf.homePage = `https://github.com/${FORK_REPO}`;
  const patchNote = "自动补丁：新增漫画对白气泡、全彩/黑白模式、自定义/内置分镜编辑、正文<details>状态与空间分段捕捉复述、置顶系统提示词多方案，以及 NovelAI 多 API 轮询与多账号余额/免费额度总览。";
  const notes = Array.isArray(mf.release_notes) ? mf.release_notes : [];
  if (!notes.includes(patchNote)) {
    mf.release_notes = [patchNote, ...notes];
  }


  // 1. Aw(e): normalize ", Text:" -> "\nText:" so wardrobe/outfit insertions stay before \nText:
  code = replaceOnce(
    code,
    /function (?<fn>[\w$]+)\((?<e>[\w$]+)\)\{const (?<t>[\w$]+)=\k<e>\.search\(\/\\nText:\/i\),(?<n>[\w$]+)=\k<t><0\?\k<e>:\k<e>\.slice\(0,\k<t>\),(?<i>[\w$]+)=\k<t><0\?"":\k<e>\.slice\(\k<t>\);return (?<zn>[\w$]+)\(\k<n>\)\.filter\((?<s>[\w$]+)=>!\/\^character name\\s\*\\\(\(\?:copyright\|work\) name\\\)\$\/i\.test\(\k<s>\)\)\.join\(", "\)\+\k<i>\}/,
    (...args) => {
      const { fn, e, t, n, i, zn, s } = args.at(-1);
      return `function ${fn}(${e}){const _r=${e}.replace(/\\r\\n?/g,\`\\n\`).replace(/,\\s*Text:/gi,\`\\nText:\`),${t}=_r.search(/\\nText:/i),${n}=${t}<0?_r:_r.slice(0,${t}),${i}=${t}<0?"":_r.slice(${t});return ${zn}(${n}).filter(${s}=>!/^character name\\s*\\((?:copyright|work) name\\)$/i.test(${s})).join(", ")+${i}}`;
    },
    "Aw normalize Text:",
    "character name"
  );

  // 2. Quality tags (Oc) & Default negative prompt (Z1)
  code = replaceOnce(
    code,
    /function (?<oc>[\w$]+)\((?<e1>[\w$]+)\)\{return (?<gu>[\w$]+)\(\k<e1>\)\?\.quality\.trim\(\)\|\|\k<e1>\.qualityTags\.trim\(\)\|\|(?<pc>[\w$]+)\(\k<e1>\.model\)\}function (?<z1>[\w$]+)\((?<e2>[\w$]+)\)\{const (?<n>[\w$]+)=\k<gu>\(\k<e2>\)\?\.negative\.trim\(\)\|\|\k<e2>\.undesiredContent\.trim\(\);if\(\k<n>\)return \k<n>;const (?<i>[\w$]+)=(?<no>[\w$]+)\(\k<e2>\.model\);if\(!\k<e2>\.comicMode\|\|!(?<sn>[\w$]+)\(\k<e2>\.model\)\|\|(?<lo>[\w$]+)\(\k<e2>\.model\)\)return \k<i>;const (?<s>[\w$]+)=new Set\(\["multiple views","multiple scenes","comic","screentone","halftone","dithering"\]\);return \k<i>\.split\(","\)\.map\((?<o>[\w$]+)=>\k<o>\.trim\(\)\)\.filter\(\k<o>=>!\k<s>\.has\(\k<o>\.toLowerCase\(\)\)\)\.join\(", "\)\}/,
    (...args) => {
      const { oc, e1, gu, pc, z1, e2, n, i, no, sn, lo, s, o } = args.at(-1);
      return (
        `function ${oc}(${e1}){const _q=${gu}(${e1})?.quality.trim()||${e1}.qualityTags.trim()||${pc}(${e1}.model);return ${e1}.comicMode&&${sn}(${e1}.model)&&${e1}.comicDialogue!==!1?_q.split(",").map(_x=>_x.trim()).filter(_x=>_x&&!/^no\\s+text$/i.test(_x)).join(", "):_q}` +
        `function ${z1}(${e2}){const _m=${e2}.comicMode&&${sn}(${e2}.model)&&${e2}.comicColorMode==="monochrome",_c=_r=>_m?[_r,"color, colorful, vibrant colors"].filter(Boolean).join(", "):_r,${n}=${gu}(${e2})?.negative.trim()||${e2}.undesiredContent.trim();if(${n})return _c(${n});const ${i}=${no}(${e2}.model);if(!${e2}.comicMode||!${sn}(${e2}.model)||${lo}(${e2}.model))return ${i};const ${s}=new Set(["multiple views","multiple scenes","comic","screentone","halftone","dithering",...${e2}.comicDialogue!==!1?["text","speech bubble","thought bubble"]:[]]);return _c(${i}.split(",").map(${o}=>${o}.trim()).filter(${o}=>!${s}.has(${o}.toLowerCase())).join(", "))}`
      );
    },
    "Quality & Negative comic dialogue + monochrome support",
    '"multiple views","multiple scenes"'
  );

  // 3a. Base prompt builder (Lc/Kc) — 全局部变量动态捕获
  code = replaceOnce(
    code,
    /function (?<lc>[\w$]+)\((?<e>[\w$]+),(?<t>[\w$]+),(?<n>[\w$]+)=""\)\{if\(\k<e>\.comicMode&&(?<sn>[\w$]+)\(\k<e>\.model\)\)\{const (?<v1>[\w$]+)=(?<ia>[\w$]+)\(\k<t>\),(?<v2>[\w$]+)=\/\^\\s\*\(\?:<image>\\s\*\)\?@\(\?:page\|position\)\\b\/i\.test\(\k<t>\),(?<v3>[\w$]+)=\k<v1>\?(?<qh>[\w$]+)\(\k<v1>\):\k<t>\.trim\(\)\.replace\(\/\^<image>\\s\*\/i,""\)\.replace\(\/\\s\*<\\\/image>\$\/i,""\);if\(\k<v2>&&!\k<v1>\)return (?<sm>[\w$]+)\(\k<v3>\);const (?<v4>[\w$]+)=(?<nc>[\w$]+)\(\k<v3>\)\.replace\(\/\\s\*\\n\+\\s\*\/g,", "\);return\[(?<xf>[\w$]+)\(\k<e>\),\k<v4>,(?<oc>[\w$]+)\(\k<e>\)\]\.filter\(Boolean\)\.join\(", "\)\}const (?<v5>[\w$]+)=\k<xf>\(\k<e>\),(?<v6>[\w$]+)=\k<oc>\(\k<e>\),(?<v7>[\w$]+)=\[\k<v5>,\k<t>\.trim\(\),\k<v6>\]\.filter\(Boolean\)\.join\(", "\);return (?<yr>[\w$]+)\(\k<e>\.model\)&&\k<n>\.trim\(\)\?`\$\{\k<v7>\}\. \$\{\k<n>\.trim\(\)\}`:\k<v7>\}/,
    (...args) => {
      const { lc, e, t, n, sn, ia, qh, sm, nc, xf, oc, yr } = args.at(-1);
      return `function ${lc}(${e},${t},${n}=""){if(${e}.comicMode&&${sn}(${e}.model)){const _a=${ia}(${t}),_r=/^\\s*(?:<image>\\s*)?@(?:page|position)\\b/i.test(${t}),_l=_a?${qh}(_a):${t}.trim().replace(/^<image>\\s*/i,"").replace(/\\s*<\\/image>$/i,""),_d=${e}.comicDialogue!==!1,_m=${e}.comicColorMode==="monochrome",_f=_v=>_m?["monochrome, greyscale, screentone",_v.replace(/(?:^|,\\s*)full\\s+color(?=\\s*(?:,|$))/gi,"").replace(/^,\\s*|\\s*,$/g,"")].filter(Boolean).join(", "):_v;if(_r&&!_a)return _d?_f(_l):${sm}(_l);if(_d){const _k=_l.replace(/\\r\\n?/g,\`\\n\`).replace(/,\\s*Text:/gi,\`\\nText:\`),_x=_k.search(/(?:^|\\n)Text:/i),_b=_x>=0?_k.slice(0,_x).trim():_k.trim(),_y=_x>=0?_k.slice(_x).replace(/^\\n+/,""):"",_u=_f(_b.replace(/\\s*\\n+\\s*/g,", ")),_v=[${xf}(${e}),_u,${oc}(${e})].filter(Boolean).join(", ");return _y?\`\${_v}\\n\${_y}\`:_v}const _u=_f(${nc}(_l).replace(/\\s*\\n+\\s*/g,", "));return[${xf}(${e}),_u,${oc}(${e})].filter(Boolean).join(", ")}const _i=${xf}(${e}),_s=${oc}(${e}),_o=[_i,${t}.trim(),_s].filter(Boolean).join(", ");return ${yr}(${e}.model)&&${n}.trim()?\`\${_o}. \${${n}.trim()}\`:_o}`;
    },
    "Lc comic dialogue + monochrome base prompt",
    "comicMode&&"
  );

  // 3b. Character caption builder (tk) — 全局部变量动态捕获
  code = replaceOnce(
    code,
    /function (?<tk>[\w$]+)\((?<e>[\w$]+)\)\{const (?<t>[\w$]+)=\k<e>\.tag\.replace\(\/\\r\\n\?\/g,`\n`\)\.replace\(\/,\\s\*Text:\/g,`\nText:`\),(?<n>[\w$]+)=\k<t>\.indexOf\(`\nText:`\),/,
    (...args) => {
      const { tk, e, t, n } = args.at(-1);
      return `function ${tk}(${e}){const ${t}=${e}.tag.replace(/\\r\\n?/g,\`\\n\`).replace(/,\\s*Text:/gi,\`\\nText:\`),${n}=${t}.search(/(?:^|\\n)Text:/i),`;
    },
    "tk character caption Text: normalization",
    ".tag.replace("
  );

  // 4. E1 char_caption builder — 动态捕获外层参数 e
  code = replaceOnce(
    code,
    /(?<yr>[\w$]+)\((?<e>[\w$]+)\.model\)\?(?<x>[\w$]+)\.map\((?<b>[\w$]+)=>\(\{char_caption:(?<tk>[\w$]+)\((?<h>[\w$]+)\?\{\.\.\.\k<b>,tag:(?<nc>[\w$]+)\(\k<b>\.tag\),nl:\k<nc>\(\k<b>\.nl\)\}:\k<b>\)/,
    (...args) => {
      const { yr, e, x, b, tk, h, nc } = args.at(-1);
      return `${yr}(${e}.model)?${x}.map(${b}=>({char_caption:${tk}(${h}&&${e}.comicDialogue===!1?{...${b},tag:${nc}(${b}.tag),nl:${nc}(${b}.nl)}:${b})`;
    },
    "E1 char_caption conditional strip",
    "char_caption:"
  );

  // 5. Render profile helper (wg/Kb)
  code = replaceOnce(
    code,
    /function (?<wg>[\w$]+)\((?<e>[\w$]+),(?<t>[\w$]+)="nai"\)\{return\{mode:\k<t>==="nai"&&\k<e>\.comicMode&&\k<e>\.model\.includes\("nai-diffusion-5"\)\?"comic-v2":"illustration",text:!1\}\}/,
    (...args) => {
      const { wg, e, t } = args.at(-1);
      return `function ${wg}(${e},${t}="nai"){const _n=${t}==="nai"&&${e}.comicMode&&${e}.model.includes("nai-diffusion-5");return{mode:_n?"comic-v2":"illustration",text:_n&&${e}.comicDialogue!==!1}}`;
    },
    "Render profile text flag",
    '"comic-v2":"illustration",text:!1'
  );

  // 6. Default NAI config + settings normalization/migration
  code = replaceOnce(
    code,
    /comicPanelStyle:"eromanga",comicGutter:"bleed",comicAntiPossession:!1,/,
    'comicCustomPanelStyles:__bbiNormCustomPanelStyles(void 0),comicPanelStyle:"eromanga",comicGutter:"bleed",comicDialogue:!0,comicColorMode:"color",comicAntiPossession:!1,',
    "Default NAI settings",
    'comicPanelStyle:"eromanga"'
  );

  code = replaceOnce(
    code,
    /comicAntiPossession:typeof (?<i>[\w$]+)\.comicAntiPossession=="boolean"\?\k<i>\.comicAntiPossession:(?<t>[\w$]+)\.comicAntiPossession,/,
    (...args) => {
      const { i, t } = args.at(-1);
      return `comicDialogue:typeof ${i}.comicDialogue=="boolean"?${i}.comicDialogue:${t}.comicDialogue,comicColorMode:${i}.comicColorMode==="monochrome"?"monochrome":"color",comicAntiPossession:typeof ${i}.comicAntiPossession=="boolean"?${i}.comicAntiPossession:${t}.comicAntiPossession,`;
    },
    "Settings normalization/migration",
    "comicAntiPossession:typeof"
  );

  // 7. ex(e) (Section 5 comic style/gutter/color rules) — 动态捕获数组变量 i 和配置参数 e
  code = replaceOnce(
    code,
    /(?<i>[\w$]+)\.push\("14\. 色彩与光影\(全彩\):页面用 full color;人物保持本镜头已确认的发色、瞳色与服装色，包含正文明确的临时变化。"\),(?=\k<i>\.push\("15\.[\s\S]*?(?<e>[\w$]+)\.comicAntiPossession&&\k<i>\.push\("16\.)/,
    (...args) => {
      const { i, e } = args.at(-1);
      return `${i}.push(${e}.comicColorMode==="monochrome"?${JSON.stringify(MONO_COLOR_RULE)}:"14. 色彩与光影(全彩):页面用 full color;人物保持本镜头已确认的发色、瞳色与服装色，包含正文明确的临时变化。"),`;
    },
    "ex(e) dynamic color/monochrome rule 14",
    "14. 色彩与光影(全彩)"
  );

  // 8 & 9. K$ (standard/fast comic spec assembly) — 锚定末尾 comicExtraRules 区块，不受函数参数个数或顶部拼接方式变化影响
  code = replaceOnce(
    code,
    /const (?<l>[\w$]+)=\((?<i>[\w$]+)\.nai\.comicExtraRules\?\?""\)\.trim\(\);return \k<l>&&\((?<r>[\w$]+)\+=`\n\n━━━ 六、附加规则\(优先级最高\) ━━━\n以下自然语言画面要求优先于默认取舍,但不改变输出格式、标记对应、数量和纯视觉叙事要求。\n\$\{\k<l>\}`\),\k<r>\}/,
    (...args) => {
      const { l, i, r } = args.at(-1);
      return (
        `if(${i}.nai.comicDialogue!==!1){` +
        `${r}=${r}.replace("只用画面讲故事。对白情绪用动作与表情表达，省略文字、气泡、旁白和拟音。",${JSON.stringify(DIALOGUE_CONTRACT)})` +
        `.replace("禁止换行、禁止 <image> 包装、禁止 @page/@panel/@character 等任何标记。","禁止 <image> 包装、禁止 @page/@panel/@character 等旧标记；仅含旁白/拟音/画外对白时在最末尾换行写 \\nText: 原文。")` +
        `.replace("white border, afternoon light, high complexity","white border, afternoon light, high complexity, text, chinese text")` +
        `.replace("girl, long black hair, blue eyes, smiling, holding the door open","girl, long black hair, blue eyes, smiling, holding the door open, speech bubble, 縦書き, The speech bubble is in the upper right of the panel, and its tail points to her mouth.\\nText: 欢迎光临。")` +
        `+\`\n\n\`+${JSON.stringify(DIALOGUE_V2_ADDENDUM)};` +
        `}` +
        `${r}+="\\n\\n"+${JSON.stringify(STATE_SPATIAL_REF_RULE)};const ${l}=(${i}.nai.comicExtraRules??"").trim();return ${l}&&(${r}+=\`\n\n━━━ 六、附加规则(优先级最高) ━━━\n以下自然语言画面要求优先于默认取舍,但不改变输出格式、标记对应、数量与当前对白设置。\n\${${l}}\`),${r}}`
      );
    },
    "K$ dynamic dialogue injection & extra rules wording",
    "━━━ 六、附加规则"
  );

  // 10. Y$ (V2 & streaming thinking checklist) — 兼容任意参数个数与变量名
  code = replaceOnce(
    code,
    /function (?<yfn>[\w$]+)\((?<params>[^)]*)\)\{if\((?<i>[\w$]+)\.backend==="nai"\)\{if\((?<rd>[\w$]+)\((?<rdArgs>[^)]+)\)\)return (?<s>[\w$]+)==="fixed-markers"\?(?<jfn>[\w$]+):(?<nx>[\w$]+);/,
    (...args) => {
      const { yfn, params, i, rd, rdArgs, s, jfn, nx } = args.at(-1);
      return `function ${yfn}(${params}){if(${i}.backend==="nai"){if(${rd}(${rdArgs})){const _c=${s}==="fixed-markers"?${jfn}:${nx};const _d=${i}.nai.comicDialogue!==!1?_c.replace("无换行、无 <image> 包装","无 <image> 包装（仅非人物旁白/拟音/画外对白在末尾以 \\nText: 换行）")+\`\n\n\`+${JSON.stringify(DIALOGUE_THINKING_ADDENDUM)}:_c;return _d+\`\n\`+${JSON.stringify(STATE_SPATIAL_THINKING)}}`;
    },
    "Y$ dynamic dialogue thinking checklist",
    '==="fixed-markers"?'
  );

  // 11. q$ (simple mode) & H$ (simple mode skeleton example) — 全变量动态捕获
  code = replaceOnce(
    code,
    /,(?<jg>[\w$]+),(?<f>[\w$]+),(`【角色与状态】[\s\S]*?`),"【色彩】full color，保留本镜头已确认的发色、瞳色与服装主色，包含正文明确的临时变化。"\];return (?<t>[\w$]+)\.comicExtraRules\?\.trim\(\)&&(?<h>[\w$]+)\.push\(`【用户附加规则】以下内容原样保留，画面要求优先于默认取舍，但不改变JSON格式、标记对应和纯视觉叙事要求。/,
    (...args) => {
      const { jg, f, t, h } = args.at(-1);
      const mid = args[3];
      return (
        `,${t}.comicDialogue!==!1?${jg}.replace("只用画面讲故事。对白情绪用动作与表情表达，省略文字、气泡、旁白和拟音。",${JSON.stringify(DIALOGUE_CONTRACT)})+\`\\n\\n\`+${JSON.stringify(DIALOGUE_V2_ADDENDUM)}:${jg},${f},${mid},` +
        `${t}.comicColorMode==="monochrome"?${JSON.stringify(MONO_SIMPLE_COLOR_RULE)}:"【色彩】full color，保留本镜头已确认的发色、瞳色与服装主色，包含正文明确的临时变化。"];` +
        `${h}.push(${JSON.stringify(STATE_SPATIAL_REF_RULE)});return ${t}.comicExtraRules?.trim()&&${h}.push(\`【用户附加规则】以下内容原样保留，画面要求优先于默认取舍，但不改变JSON格式、标记对应与当前对白设置。`
      );
    },
    "q$ simple mode dynamic dialogue + monochrome",
    "【色彩】full color"
  );

  code = replaceOnce(
    code,
    /(【结构示例】[^\n]*\n\$\{)JSON\.stringify\((?<hfn>[\w$]+)\((?<t>[\w$]+),(?<i>[\w$]+),(?<u>[\w$]+)\)\)(\}`)/,
    (...args) => {
      const prefix = args[1];
      const suffix = args[6];
      const { hfn, t, i, u } = args.at(-1);
      return `${prefix}JSON.stringify((_x=>{if(_x?.images?.[0]){const _img=_x.images[0];if(${t}.comicColorMode==="monochrome"){_img.tag=_img.tag.replace(/full color/gi,"monochrome, greyscale, screentone, high contrast")}if(${t}.comicDialogue!==!1){if(!/chinese text/i.test(_img.tag))_img.tag+=", text, chinese text";if(_img.characters?.[0]&&!/Text:/i.test(_img.characters[0].tag))_img.characters[0].tag+=", speech bubble, 縦書き, The speech bubble is in the upper right of the panel, and its tail points to her mouth.\\nText: 欢迎回来。"}}return _x})(${hfn}(${t},${i},${u})))${suffix}`;
    },
    "q$ simple mode dynamic example wrapper",
    "【结构示例】"
  );

  // 12. Vue UI: inject「漫画对白气泡」switch &「漫画色彩模式」select right before「减弱同人角色带入的原作画风」
  code = replaceOnce(
    code,
    /(?<m>[\w$]+)\.value\?\((?<w>[\w$]+)\(\),(?<s>[\w$]+)\("div",(?<d4>[\w$]+),\[(?<cache>[\w$]+)\[\d+\]\|\|\(\k<cache>\[\d+\]=(?<c>[\w$]+)\("span",\{class:"bbi-field-label"\},"留白方案",-1\)\),(?<n>[\w$]+)\((?<pt>[\w$]+),\{modelValue:(?<ot>[\w$]+)\.value,"onUpdate:modelValue":\k<cache>\[\d+\]\|\|\(\k<cache>\[\d+\]=(?<W>[\w$]+)=>\k<ot>\.value=\k<W>\),options:(?<j>[\w$]+)\((?<oe>[\w$]+)\),"aria-label":"留白方案"\},null,8,\["modelValue","options"\]\)\]\)\):(?<K>[\w$]+)\("",!0\),\k<m>\.value\?\(\k<w>\(\),\k<s>\("p",(?<x4>[\w$]+)," 留白决定画格之间和页面边缘如何分隔。"\+(?<R>[\w$]+)\((?<at>[\w$]+)\.value\.description\),1\)\):\k<K>\("",!0\),(?=\k<m>\.value(?:&&[\w$]+\.value!=="simple")?\?\(\k<w>\(\),\k<s>\("label",[\w$]+,\[\k<cache>\[\d+\]\|\|\(\k<cache>\[\d+\]=\k<c>\("span",\{class:"bbi-field-label"\},"减弱同人角色带入的原作画风",-1\)\),(?<we>[\w$]+)\(\k<c>\("input",\{"onUpdate:modelValue":\k<cache>\[\d+\]\|\|\(\k<cache>\[\d+\]=(?<W2>[\w$]+)=>\k<j>\((?<g>[\w$]+)\)\.nai\.comicAntiPossession=\k<W2>\),type:"checkbox",class:"bbi-checkbox"\},null,512\),\[\[(?<ut>[\w$]+),\k<j>\(\k<g>\)\.nai\.comicAntiPossession\]\]\)\]\)\))/,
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


  // 13b. Custom Panel Styles & <details> State/Spatial Capture
  code = applyCustomPanelStylesPatch(code);
  code = applyDetailsStateCapturePatch(code);
  code = applyTopSystemPromptPatch(code);
  code = applyNaiPollingPatch(code);
  code = applyMinTriggerTokensPatch(code);
  code = applyWorldbookWhitelistAndEasterEggPatch(code);
  code = applyDialogueNewlineFixPatch(code);
  code = applyEasterEggRedrawButtonPatch(code);
  code = applyAiUseCoordsPatch(code);
  code = applyFullRuleEditorPatch(code);

  // 14. Optional: redirect plugin's built-in update checker URL to this Fork
  if (FORK_REPO) {
    const upstreamRaw = "https://raw.githubusercontent.com/stilljy-commits/ST-BaiBai-Image/main/manifest.json";
    const forkRaw = `https://raw.githubusercontent.com/${FORK_REPO}/main/manifest.json`;
    if (code.includes(upstreamRaw)) {
      code = code.replaceAll(upstreamRaw, forkRaw);
      console.log(`OK [Update URL redirected -> ${forkRaw}]`);
    }
  }

  // The settings badge, update comparison and asset URLs share the compiled version constant.
  code = replaceOnce(code, /(\bconst [\w$]+=)("[^"\n]+")(?=;function [\w$]+\([\w$]+,[\w$]+\)\{const [\w$]+=new URL\([\w$]+,[\w$]+\);return [\w$]+\.searchParams\.set\("ver",([\w$]+)\))/,
    (match, declaration, literal, versionName) => {
      if (JSON.parse(literal) !== upstreamVersion || declaration !== `const ${versionName}=`) {
        throw new Error("Upstream bundle version does not match manifest.json");
      }
      return declaration + JSON.stringify(mf.version);
    }, "Align installed runtime version with fork manifest");
  code = replaceOnce(code, /currentNotes:[\w$]+\[[\w$]+\]\?\?\[\](?=,latestNotes:)/,
    () => "currentNotes:" + JSON.stringify(mf.release_notes), "Use installed release notes in settings");
  code = code.replaceAll(`[柏宝绘] 已加载 v${upstreamVersion},`, `[柏宝绘] 已加载 v${mf.version},`);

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
    ["Runtime conditional char_caption strip", code.includes(".comicDialogue===!1")],
    ["Runtime quality no text filter", code.includes("!/^no\\s+text$/i.test(_x)")],
    ["Runtime negative text exclusion", code.includes('"text","speech bubble","thought bubble"')],
    ["Runtime monochrome negative", code.includes("color, colorful, vibrant colors")],
    ["Separate outer wardrobe and imagined scene state in both generators and planning", code.split(BUBBLE_STATE_SCOPE).length - 1 === 3],
    ["Offscreen reaction heads in both generators, planning, preset and migration", code.split(OFFSCREEN_REACTION_RULE).length - 1 === 5],
    ["Memory and imagined bubble prompts in all four paths plus preset migration", code.split(BUBBLE_SCENE_TRIGGER).length - 1 === 5 && code.split(BUBBLE_SCENE_DETAILS).length - 1 === 5],
    ["Adult bubble action rule in both generators, dialogue check and default style", code.split(ADULT_BUBBLE_ACTION_RULE).length - 1 === 4],
    ["Custom panel styles helper", code.includes("__bbiNormCustomPanelStyles")],
    ["Custom panel styles default template", code.includes("custom_romcom_daily")],
    ["UI custom panel style buttons", code.includes("新建自定义风格") && code.includes("保存并切换")],
    ["State & spatial details reference & recitation rule", code.includes("本张图包含角色的衣着为：") && code.includes("本张图角色空间位置参考为：")],
    ["Programmatic <details> state capture", code.includes("__bbiExtractDetailsStates") && code.includes("__bbiFormatStateIndex")],
    ["Background rule review and per-change selection", code.includes("dialog[data-bbi-rule-review]") && code.includes("提交修改需求") && code.includes("reviewRuleResult(before,result,labels")],
    ["Top system prompt presets", code.includes("topSystemPrompts:[]") && code.includes("置顶系统提示词") && code.includes("__bbiTopSys")],
    ["NAI multi-API polling & balances", code.includes("naiPolling:!1") && code.includes("__bbiNaiRrIdx") && code.includes("一键刷新全部余额")],
    ["Min trigger tokens setting & gate", code.includes("minTriggerTokens:0") && code.includes("below-min-trigger-tokens") && code.includes("自动触发最小 Token 数")],
    ["Female bust size recitation & tag rule", code.includes("本张图女角色胸部大小：") && code.includes("flat chest")],
    ["Worldbook whitelist mode", code.includes("title:\"附加世界书内容\"") && code.includes("includedWorldNames") && !code.includes("title:\"排除世界书内容\"")],
    ["Easter Egg card menu button", code.includes("bbi-egg-regen") && code.includes("easterEggOnly") && code.includes("bbi_easter_egg")],
    ["AI default character position switch & comic coords", code.includes("aiUseCoords:!0") && code.includes("__bbiParseCenter") && code.includes("AI 默认角色位置") && code.includes("use_coords:_useCoords") && code.includes("【漫画分格角色坐标精准定位规范（AI默认角色位置已关闭）】") && code.includes("comicMode:!1,aiUseCoords:!0")],
    ["Easter egg dedicated pass & small-panel rule", code.includes("comicEasterEgg:!1") && code.includes("\"彩蛋功能\"") && code.includes("【独立彩蛋图生成任务（插图模式") && code.includes("【小分格取景约束】")]
  ];
  for (const [name, ok] of assertions) {
    if (!ok) throw new Error(`[patch-comic] Post-patch assertion failed: ${name}`);
  }
  console.log(`OK [All ${assertions.length} post-patch assertions passed]`);

  fs.writeFileSync(JS_PATH, code, "utf8");

  // Keep local rebuilds cacheable independently of the public upstream-based version.
  const revision = createHash("sha256").update(code).digest("hex").slice(0, 12);
  mf.js = `dist/index.js?ver=${encodeURIComponent(mf.version)}&rev=${revision}`;
  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(mf, null, 2) + "\n", "utf8");
  console.log(`OK [manifest.json updated -> v${mf.version}]`);
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (isDirectRun) {
  main();
}
