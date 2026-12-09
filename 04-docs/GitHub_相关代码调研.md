# GitHub 相关代码调研（境居任務所 / Three.js 室內設計遊戲）

> 檢索日期：2026-12-01。方式：GitHub 公開 API（repository search + tree / contents 讀取），未登入帳號。
> 狀態：2026-12-01 已完成第一輪移植——ecy88214、xinao-seven、RoomCraft 的演算法與 inkjs／Yarn 的腳本結構已轉成遊戲側模組（`game-geometry.js`、改進的 `game-explore.js`／`game-dialogue.js`／`game-tools.js`）；所未引入大型外部執行期。原編輯器 `app.js`、`floorplans.js`、`style-furniture.js`、`05-delivery/index.html` 未變動。詳見交接總覽第 14 節與 `03-tests/oss-integrations-results.json`。

## 一、結論速覽

與本遊戲最相關的是三類專案：

1. **2D/3D 联动室內設計器**：蓝图式户型编辑、家具拖放、2D 平面与 3D 场景联动、户型模板。
2. **程序化家具与碰撞/吸附算法**：不依赖外部 GLB 的模型构建、OBB/SAT 碰撞、净距检查、门洞通行。
3. **叙事/对话引擎与导出工具**：分支对话脚本、PNG/JSON/CSV 导出、购物清单。

许可提醒：下列仓库中只有标明 **MIT** 的可安全借鉴实现；标为「无许可」的仓库只能参考思路与结构，不可直接复制源码。

## 二、候选仓库清单（按相关度排序）

| 仓库 | Star | 许可 | 最后推送 | 与本游戏的对应 | 关键源码 |
|---|---|---|---|---|---|
| [ecy88214/FloorPlan-3D-OpenSource](https://github.com/ecy88214/FloorPlan-3D-OpenSource) | 9 | **MIT** | 2026-11-04 | 纯浏览器 2D/3D 户型编辑、家具排列、材质、3D 漫游、导入导出、多语言；最接近「原编辑器 + 设计工具」的完整参照 | `src/furniture/core/collisionEngine.js`、`snapEngine.js`、`alignmentEngine.js`、`src/layouts/*.js`、`src/scenes/threeScene.js` |
| [xinao-seven/ai-layout-studio](https://github.com/xinao-seven/ai-layout-studio) | 1 | **MIT** | 2026-11-17 | 第一人称漫游碰撞、门洞开口、摆放规则、对齐吸附、程序化 GLB 家具、JSON/PNG 导出；对应 `game-explore.js` 与 `game-rules.js` | `apps/web/src/scene/walk.ts`、`placement.ts`、`geometry.ts`、`snapping.ts`、`components/editor/WalkRig.tsx` |
| [SHAYAN-ABRAR/RoomCraft](https://github.com/SHAYAN-ABRAR/RoomCraft) | 3 | **MIT** | 2026-11-12 | OBB/SAT 碰撞、空间分析、PNG/JSON/CSV 导出、目录与风格面板；对应 `game-rules.js` 与 `game-tools.js` | `src/lib/geometry.ts`、`export.ts`、`components/scene/FurnitureModel.tsx`、`data/catalog.ts` |
| [CodyMQ/threejs-3d-room-designer](https://github.com/CodyMQ/threejs-3d-room-designer) | 465 | 无 | 2024-03-20 | 高星 Blueprint3D 系参考：2D 画墙/改角点、3D 摆产品、尺寸/材质/风格配置；内含约 994 个文件与整套 GLB 家具库 | `Blueprint3D-assets/models/glb/`、`README.md` |
| [thingraph/bp3d-examples](https://github.com/thingraph/bp3d-examples) | 11 | 无 | 2025-07-22 | bp3d（基于 three.js 的室内设计库）示例：2D 户型、3D 实体、gizmo 与吸附、插件架构；家具/门/窗 GLB 与缩略图组织方式可借鉴 | `assets/models/furnitures/`、`assets/models/doors/`、`README.md` |
| [nickorzha/threejs-room-planner](https://github.com/nickorzha/threejs-room-planner) | 39 | 无 | 2023-05-29 | 与上一项同源的 React + Three.js 房间规划器，可对照早期实现 | `Blueprint3D-assets/`、`README.md` |
| [Jarvis219/3D-workspace-configurator](https://github.com/Jarvis219/3D-workspace-configurator) | 1 | 无 | 2026-05-21 | **78 件纯程序化家具**、无外部 GLB、PBR 材质、canvas 生成纹理、撤销重做、存读档；最贴合「家具不要只是立方体」的需求 | `src/data/itemsCatalog.ts`、`src/lib/textures.ts`、`src/store/useWorkspaceStore.ts` |
| [sek1rovich/luna-configurator](https://github.com/sek1rovich/luna-configurator) | 0 | 无 | 2026-10-23 | 无构建步骤的 Three.js 程序化沙发配置器，尺寸/面料/颜色/脚型/靠垫组合，PNG 快照与分享链接 | `js/sofa.js`、`js/textures.js`、`vendor/three/build/three.module.js` |
| [jv-ransika/story-game-engine](https://github.com/jv-ransika/story-game-engine) | 0 | 无 | 2026-11-05 | 第一人称 Three.js 侦探游戏：WASD 移动、E 检查物件/人物、证据门槛控制证词对话、笔记；对应 `game-explore.js` + `game-dialogue.js` | `server/case.ts`、`src/main.ts`、`tests/case.test.ts` |
| [y-lohse/inkjs](https://github.com/y-lohse/inkjs) | 675 | **MIT** | — | Ink 叙事脚本的 JavaScript 移植，适合把现有住户对话树升级为可编写脚本的分支叙事 | 库本体 |
| [YarnSpinnerTool/YarnSpinner](https://github.com/YarnSpinnerTool/YarnSpinner) | 2887 | **MIT** | — | 引擎无关的游戏对话编译器与运行时，成熟度最高；若要做大量住户对话/条件分支可考虑 | 库本体 |
| [inkle/ink-library](https://github.com/inkle/ink-library) | 344 | **MIT** | — | Ink 示例、工具与项目索引，可作为对话脚本写法参考 | 文档与示例 |
| [m4mathew/threeJs-RND](https://github.com/m4mathew/threeJs-RND) | 8 | 无 | 2018-12-16 | 早期 2D 绘图 / 3D 预览原型，含 `DragControls.js`、`TrackballControls.js`；仅作历史参照 | `js/DragControls.js`、`sample.html` |

## 三、按游戏模块的可移植点

### 1. 碰撞与摆放规则（`game-rules.js`）
- `ecy88214` 的 `collisionEngine.js` 只有 54 行且**不依赖 DOM / Three.js**：用分离轴定理（SAT）判断旋转矩形重叠，并计算两家具之间的净距 `polygonDistance`，对墙只警告真正穿墙、不警告靠墙摆放。这套逻辑可直接改写成游戏侧纯函数，替换当前较简单的 bounds 重叠判断。
- 同库的 `snapEngine.js`（42 行）处理旋转家具的半尺寸投影、10 mm 网格、靠墙/靠家具吸附，并优先选择更近的墙；适合做「摆放辅助线」。
- `RoomCraft/src/lib/geometry.ts`（224 行）提供 `footprintCorners`、`footprintAabb`、`obbOverlap` 与空间分析，`export.ts` 提供 PNG/JSON/BOM CSV 下载，可对照现有购物清单与效果图导出。

### 2. 第一人称探索（`game-explore.js`）
- `xinao-seven` 的 `walk.ts`（250 行）定义了行走半径 0.24 m、身高 1.6 m、走/跑速度 2.2/3.6 m/s，并把门洞从墙段中「挖掉」（`subtractGap`），避免共享墙两份副本只开一边的问题；家具用 OBB 碰撞体。这与本项目「门铰链 + 通行碰撞」高度重合。
- `story-game-engine` 展示了 WASD + E 检查 + Esc 释放指针 + N 笔记的交互组织，以及「证据门槛控制对话」的状态机写法。

### 3. 程序化家具（`game-furniture.js`）
- `Jarvis219` 用 78 个程序化物件 + PBR 材质 + canvas 生成纹理，无需任何 `.glb`；其 `itemsCatalog.ts` 的数据结构和 `textures.ts` 的纹理生成方式，可用来扩展本项目的 11 款千禧家具。
- `sek1rovich/luna-configurator` 的 `sofa.js` 是参数化沙发模型（尺寸、面料、脚型、靠垫）与 PNG 快照的完整范例，且无构建步骤。
- `thingraph/bp3d-examples` 的 `assets/models/furnitures/*/` 每个模型配套 `thumbnail.png/jpg`，与本项目「本地生成缩略图」的思路一致。

### 4. 户型模板与 2D/3D 联动（`game-tools.js`）
- `ecy88214` 的 `src/layouts/` 有 Empty / OneBedroom / TwoBedroom / ThreeBedroom / FourBedroom 五套布局，可直接对照本项目 6 种户型模板的数据组织。
- `CodyMQ` 与 `nickorzha` 展示 Blueprint3D 系的 2D 编辑墙角点、3D 同步摆家具、产品尺寸/材质/风格配置，可作为「平面图画房间 → 3D 即时更新」的参照。

### 5. 对话树（`game-dialogue.js`）
- 目前三位住户是手写分支。若要扩展到大量 NPC 与条件对话，`inkjs`（MIT）或 `YarnSpinner`（MIT）提供成熟的脚本语法与运行时；`story-game-engine` 则展示了轻量自研状态机的可行边界。

## 四、建议优先级

1. **先借鉴 MIT 项目的纯算法**：`ecy88214/collisionEngine.js`（SAT + 净距）与 `xinao-seven/walk.ts`（门洞/OBB 碰撞），移植成本低、不引入依赖。
2. **其次对照导出与数据组织**：`RoomCraft/export.ts`、`ecy88214/src/layouts/`。
3. **程序化家具与对话引擎仅作架构参考**：`Jarvis219`、`sek1rovich` 无许可；`inkjs`/`YarnSpinner` 有较大运行时，是否引入需权衡离线单文件游戏的体积。

## 五、检索边界

- 只查了公开仓库；GitHub 代码搜索需要登录，未使用。
- Star 数与推送时间以 2026-12-01 的 API 返回为准。
- 多数仓库无明确 LICENSE，已在表中逐一标注；「无许可」不等于可自由使用。
- 本次没有下载外部模型、没有修改游戏源码、没有运行回归；如需真正接入，应另起一轮实现与测试。

## 六、环境／背景设计补充调研（2026-12-01）

| 项目 | Stars | License | 可借鉴点 | 本作采用方式 |
| --- | --- | --- | --- | --- |
| [mrdoob/three.js `examples/jsm/objects/Sky.js`](https://github.com/mrdoob/three.js/blob/dev/examples/jsm/objects/Sky.js) | — | MIT | Preetham/Hosek 大气散射、太阳盘、程序化体积云 | 精简化 GLSL 移入 `game-atmosphere.js`，随八种时间与八种天气调参 |
| [mrdoob/three.js `examples/jsm/environments/RoomEnvironment.js`](https://github.com/mrdoob/three.js/blob/dev/examples/jsm/environments/RoomEnvironment.js) | — | MIT | 室内环境反射增强 | 以 `envMapIntensity` 微调替代，避免额外 PMREM 开销 |
| [spite/Wagner](https://github.com/spite/Wagner) | 1088 | 未标注 | EffectComposer 多通道后期组织 | 参考其多 pass 结构，实现轻量亮度擷取＋双向模糊＋合成 |
| [Tw1ddle/Sky-Shader](https://github.com/Tw1ddle/Sky-Shader) | 154 | MIT | 交互式天空参数界面 | 仅作参数设计参考，未引入编辑器运行时 |
| [SkyeShark/Eanpa-Sky](https://github.com/SkyeShark/Eanpa-Sky) | 59 | MIT | 体积云与昼夜循环 | 云层思路参考，未引入其大型管线 |

- 本作最终未引入 ES module、完整 postprocessing 库或大型天空运行时；全部改写为游戏侧单文件模块，保持离线交付与「原编辑器不动」边界。
- 实测：官方 Sky 需要 `ShaderMaterial`；单文件打包后无法从场景反推该类，改以 `onBeforeCompile` 完整替换着色器。`#include` 指令必须独占一行，否则合成着色器编译失败并导致画面只显示天空。
- 验证见 `03-tests/environment.cjs` 与 `environment-results.json`；截图 `06-temp/game-qa/33`～`36`。

## 七、千禧年环境画面补充调研（2026-12-01）

> 说明：GitHub 未登录 API 检索触发限流，本轮改用 GitHub 网页搜索结果＋仓库页／raw 源码交叉核对；未使用需要登录的 code search。

| 项目 | License | 可借鉴点 | 本作处理方式 |
| --- | --- | --- | --- |
| [denonmaryland/chrometide](https://github.com/denonmaryland/chrometide) | MIT | 双色天空 `mix(horizon, zenith, pow(y,.48))`、低空 haze、Schlick Fresnel、黄金角单 pass bloom、渐进扫描线；以 90 年代 Bryce 式铬色／薄雾／无尽海面为目标 | **实际移植**：只取 GLSL 思路，改写进 `game-atmosphere.js` 的 Y2K 层；不引入 Fable／路径追踪器／React 界面 |
| [jdawg927/Tron3JS](https://github.com/jdawg927/Tron3JS) | MIT | 霓虹网格、CRT 扫描线、桶形畸变、RGB 色差、暗角参数与配色表 | 仅作 CRT 参数与配色参考；仓库 README 列出计划文件，但当前树中并无实际 shader 文件，故未直接取码 |
| [Pregum/image_effector](https://github.com/Pregum/image_effector) | 未标注 | WebGL2 Y2K／glitch 短片工作室 | 许可不明确，未采用 |
| [mrdoob/three.js](https://github.com/mrdoob/three.js) | MIT | `MeshPhysicalMaterial.iridescence` 与官方后处理管线 | 作为虹彩与后处理结构参考；本作仍用既有 `MeshStandardMaterial`，避免单文件打包后转换材质类 |

- 最终实现：天空球新增 `y2k` uniform 组，按五种风格切换地平线／天顶／haze／太阳／网格色；合成 pass 新增 `scan/aberration/grain/holo/res/time`，形成可开关的 CRT 千禧质感。相关状态由 `__game.atmosphere.state()` 回报。
- 为避免「风格本身高亮＋辉光」把细节冲淡，本轮同步下调 aero 风格的光强与云／地网不透明度；原编辑器四个核心文件仍未改动。
- 验证：`environment.cjs` 7 组检查，十四套回归全通过；截图 `06-temp/game-qa/33`～`36`、`38`～`39`。

## 八、1984 城市 Logo / Synthwave 环境调研（2026-12-01）

> 抖音短链在网页端要求登录，无法取得视频帧；改用公开文章交叉核对：Polargallery 对 Kostya Petrenko「1984 city logos」的报道（纽约蓝黄天际线＋发光太阳、东京放射太阳＋富士山、伦敦霓虹黄大笨钟、柏林红橙电视靶；扫描线、bloom、轻微 CRT 失真），以及 Curio 的 Synthwave Outrun 1984 设计系统（热粉→深紫渐变、青色透视网格、镀铬字体、条纹日轮、纯黑剪影、CRT 扫描线与色差）。

| 项目 | License | 可借鉴点 | 本作处理方式 |
| --- | --- | --- | --- |
| [ArbazMasood533/neon-drift](https://github.com/ArbazMasood533/neon-drift) | MIT | `SUN_FRAG` 条纹落日（下半部缝隙渐粗）、`SKY_FRAG` 垂直渐变、`GRID_FRAG` 世界空间霓虹网格、`POST_FRAG` 色差／扫描线／暗角／颗粒 | **实际移植**：GLSL 思路改写进 `game-atmosphere.js` 的 1984 层与背景板；不引入其游戏引擎／音频／HUD |
| [Sadat-Rakib/Neon-SunRise](https://github.com/Sadat-Rakib/Neon-SunRise) | MIT | 复古未来日落、发光线框地形的构图参考 | 仅作构图参考，未直接取码 |
| [varunagarwal11228/sundown-airshoot](https://github.com/varunagarwal11228/sundown-airshoot) | NOASSERTION | Three.js synthwave 街机射击 | 许可不明确，未采用 |

- 实现：天空球新增 `cityMode/cityTime/cityHorizon/cityZenith/citySunTop/citySunBot/cityNeon/cityBuilding`；另建一张跟随相机的半透明背景板绘制条纹落日与城市剪影（钟楼／电视塔／富士山地标），放在相机远裁剪面之内并让房间几何正常遮挡。合成 pass 增加 VHS 水平抖动、强化扫描线与紫粉色偏。
- 八种时间预设各有配色：清晨粉紫、黄金时刻热粉＋橙黄落日、雨夜深紫＋青色霓虹。
- 验证：`environment.cjs` 8 组检查，十四套回归全通过；截图 `40-city-1984-on.png`、`41-city-1984-off.png`。原编辑器四个核心文件仍未改动。

## 九、三組抖音風格的公開資料調研（2026-12-01）

> 三條抖音短鏈（時光治愈角／钟磊的藝術筆記／苏的灵感抽屉）網頁端均要求登入，無法取得影片幀；改以公開資料交叉還原：1984 加州／西部以 8mm 家庭錄影、Kodak Gold 200、暖高光與光泄漏為核心；哥譚風格由 Anton Furst 在 1989 年《蝙蝠俠》奠定 Dark Deco（Art Deco＋德國表現主義＋黑色電影）；復古未來主義則是 1950–60 太空時代想像（鉻色、流線、火箭鰭、星爆、軌道環）。

| 來源 | 性質 | 本作處理 |
| --- | --- | --- |
| alici.ai「California 1984 nostalgia」／Pond5 1984 California | 公開風格分析 | 提取暖調 LUT、低對比、8mm 顆粒、棕櫚／沙漠公路元素，轉為西部主題調色與背景剪影 |
| Flickle《Gotham》視覺分析／網易哥譚市盤點 | 公開影視美學分析 | 提取 inky blacks、病態琥珀、翠綠、冷調輪光與 Art Deco 尖塔，轉為哥譚主題 |
| artstyles.com Retro Futurism／Raygun Gothic 設計參考 | 公開設計系統 | 提取 #40E0D0／#FF9966／深空藍、星爆、軌道環、飛碟火箭，轉為復古未來主題 |

- 本輪未直接複製第三方 GLSL（前兩輪已移植 neon-drift／chrometide）；三組主題以新的 GLSL 分支與配色表實現在 `game-atmosphere.js`，並與既有 Y2K／1984 圖層互斥。
- 驗證：`environment.cjs` 9 組檢查，十四套回歸全通過；截圖 `42-theme-west/gotham/retro.png`。原編輯器四核心檔案未變動。

## 十、3D Game Shaders For Beginners 開源着色器實戰寶典（2026-12-03）

| 來源 | 授權 | 本作處理 |
| --- | --- | --- |
| [lettier/3d-game-shaders-for-beginners](https://github.com/lettier/3d-game-shaders-for-beginners) | `.cxx/.vert/.frag` 為 MIT；文件本身版權歸作者 | 移植 9 組 GLSL 數學思路到 `game-shaders.js`，未引入 Panda3D／文件文本 |

- Cel Shading：`diffuseIntensity = max(dot(normal, light), 0.0)` 後用 `step` 或三階 if 量化；鏡面用 `step(0.98, ...)`。本作轉為三階亮度量化＋菲涅爾邊光。
- Outlining：以 view-space position／normal texture 在 3×3 窗口取最大差異，`smoothstep(minDistance, maxDistance, mx)` 決定線條；線色為原色乘 `colorModifier` 變暗。本作改用深度＋法線雙重不連續並排除透明玻璃。
- Posterization `levels=10`、Pixelization `pixelSize=5`、Sharpen `neighbor=amount*-1; center=amount*4+1`、Dilation 3×3 極大值、Flow Mapping `flow=texture(...).xy*2-1`、Foam easing `a*a/(2*(a*a-a)+1)`、LUT 16×16×16 區塊取樣——皆照原文公式改寫為 WebGL1 GLSL。
- 驗證：`shaders.cjs` 8 組檢查全過，十四套回歸全過；截圖 `43`～`45` 系列。原編輯器四核心檔案未變動。

## 十一、創意性與易用性：撤銷／重做 + 每日靈感盲盒（2026-12-07）

| 來源 | 授權 | 本作處理 |
| --- | --- | --- |
| [ArthurClemens/JavaScript-Undo-Manager](https://github.com/ArthurClemens/JavaScript-Undo-Manager) | MIT © 2010-2015 Arthur Clemens | 移植「有界命令堆疊」概念，改成 25 步場景快照式 undo/redo；未引入其原始碼 |
| [cprosche/mulberry32](https://github.com/cprosche/mulberry32) | 公有領域（Tommy Ettinger） | 移植 32-bit 種子隨機公式，用於盲盒卡片抽取 |
| [johnmorrisdotca/tane](https://github.com/johnmorrisdotca/tane) | MIT © John Morris | 移植 `dailySeed`／`hashSeed`／seeded pick 的可重現概念：同一天所有人拿到同一張卡，按「換一張」才推進 |

- 新檔案：`02-source/game-creative.js`、`02-source/game-creative.css`；只讀 `window.__studio`／`window.__game`，原編輯器四核心檔案與既有存檔格式不變。
- HUD 新增 4 個按鈕：撤銷／重做（主操作區，快捷鍵 Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z）、每日靈感盲盒／成就（工具區）。
- 盲盒內建 6 套創意卡（夕陽玻璃屋、雨夜霓虹書房、海岸週末、千禧日光房、哥譚夜色、西部 1984），每張卡含故事、配色、4 件家具、時間／天氣／照明；「一鍵套用」會依目前剩餘預算自動略過超支品項，並把家具放進目前房間。
- 成就 5 枚：第一張靈感卡、一鍵設計師、時光倒流、家具收藏家、生活設計師；存於 `jingju-creative-badges-v1`，不影響原有存檔 key。
- 驗證：新增 `creative.cjs` 五組檢查全過；完整 21 套回歸全過；截圖 `60-creative-hud.png`、`61-creative-dialog.png`。原編輯器四核心檔案未變動。

## 十二、角色視角與程序式人體模型（2026-12-07）

| 來源 | 授權 | 本作處理 |
| --- | --- | --- |
| [SpaceChakra/humanoid-rig](https://github.com/SpaceChakra/humanoid-rig) | MIT © 2026 SpaceChakra | 移植「資料驅動角色規格 + 階層化關節 + HIP_Y 由腿長推導、鞋底落在 y=0」的 ground contract；改成無外部模型檔、精簡 44 部件的室內設計師／住戶模型 |
| [VicenteBarrientos/ossature](https://github.com/VicenteBarrientos/ossature) | MIT © 2026 Vicente Barrientos | 借鑑骨骼 parent/length/axis 的階層思維與程序式 FK 姿勢，不引入 R3F／TypeScript 程式碼 |
| [JamesLMilner/threejs-fps-controls](https://github.com/JamesLMilner/threejs-fps-controls) | MIT | 借鑑第一人稱相機跟隨角色朝向的概念；本作原有的碰撞／開門／樓梯邏輯保留 |

- 新檔案：`02-source/game-character.js`、`game-character.css`；修改 `game-explore.js` 讓Avatar與住戶改用新模型（保留舊簡易模型作為 fallback）。
- 「角色視角」按鈕：HUD 主操作區一鍵進入第一人稱，相機落在角色眼睛高度（約 1.58m），並自動面向客廳；探索中按 F 可切換角色視角／第三人稱，第三人稱可看到完整人物與行走動作。
- 人體為程序式階層：骨盆／軀幹／頭／頭髮／眼鏡、左右手臂（肩→肘→手）、左右腿（髖→膝→踝→鞋）；待機有呼吸與微幅轉頭，行走時四肢與膝蓋擺動。角色 44 部件、住戶 45 部件。
- 驗證：新增 `character.cjs` 五組檢查全過；完整 23 套回歸全過；截圖 `80-character-first.png`、`81-character-third.png`。原編輯器四核心檔案未變動。

## 十二、夏日2005 PS2 電影感視覺層（抖音三支影片風格融合）
- 參考抖音《那個未渲染完的午後》《夏日生活模擬器》《05年夏天_未命名(1).rmvb》（@夏個了夏天，LibTV 製作）：PS2 早期 3D CG 的暖調夏日、光滑皮膚、成片頭髮、平光照明、未渲染完的柔焦與 RMVB 影片顆粒。
- 新增 `game-summer.js` / `game-summer.css`：預設開啟、可一鍵關閉的夏日2005圖層；三種色調（午后／黃昏／雨夜）可循環。以 CSS 濾鏡套在畫布上（暖 sepia、飽和、色相、對比），加上 pointer-events:none 的膠片疊層（feTurbulence 顆粒、掃描線、暖調漏光、暗角），完全不攔截操作、不改變任何面板文字配色。
- `game-atmosphere.js` 新增 `setSummer()`／`summerMode` uniform：天空轉為奶油色夏日gradient、暖陽暈與淡雲，背景板的 1984 城市剪影在日光下淡出；既有 `setCity()`／`setTheme()`／`cycleTheme()` 與所有舊旗標完全不變，向後相容。
- 角色外觀升級為 PS2 夏日 CG：設計師米白針織衫＋亞麻褲、住戶 mission 色亞麻衫；光滑皮膚（低粗糙度＋弱自發光）、成片頭髮（頭頂／後腦／兩側／斜劉海疊片）、眼白＋虹膜＋高光＋眉毛＋嘴。設計師 58 部件、住戶 60 部件，骨架關節與地面契約維持不變。
- 驗證：新增 `03-tests/summer.cjs` 八組檢查全過；完整 **24 套回歸全過**（含對比度 8/8）；截圖 `90-summer-afternoon.png`、`92-summer-character.png`（導出至 D 槽備份，因 C 槽已滿）。原編輯器四核心檔案未變動。
