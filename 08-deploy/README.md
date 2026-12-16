# 《長廊 · 2005》恐怖迷宮

《長廊 · 2005》是一款 Three.js / WebGL 第一人稱恐怖迷宮遊戲（單機版 + 十人聯機版）。

## 快速開始

- 大廳：`05-delivery/lobby.html`（或啟動服務端後造訪 `/`）— 動態血腥封面上可選單機、聯機與設定面板。
- 單機版：`05-delivery/maze.html`（服務端 `/maze`）— 固定 1F 循環殘留層，找磁帶、避開追擊實體、抵達樓梯間。
- 聯機版：`05-delivery/maze-online.html`（服務端 `/maze-online`）— 最多十人共享權威迷宮。
- 兩版共用設定面板（五分頁 43 控件）、免按鍵滑鼠轉向（5 檔靈敏度）、五檔畫質與無障礙選項。
- 完成安裝後在 `08-deploy` 執行 `npm run dev`，瀏覽 `http://localhost:8787/`。

## 說明文件

- [恐怖迷宮說明](04-docs/長廊2005_恐怖迷宮說明.md) — 玩法、關卡、雙軌同步與驗證。
- [1F 循環殘留層規格](04-docs/长廊2005-1F循环残留层-升级版迷宫规格.md) — 關卡地圖與 Blender 尺寸。

---

## 舊版歸檔：設計闖關與室內展示（2026-11-30 起，僅供歷史查閱）

以下為本專案早期的家居設計關卡與三維展示紀錄，已非現行主線；新版 `長廊 · 2005` 已全面取代其入口與品牌。

## Git历史说明

本仓库于2026年11月12日根据留存文件补建。历史阶段标签可追溯至2026年10月19日。
所有Git提交时间为实际导入时间；阶段日期来自归档、文档和验证记录，不是当时已经存在的Git提交。
主分支为main，未添加任何远程仓库。导入提交使用中性身份Project Archive Import，不代表学生本人签名。

四个完整程序快照、一个家具扩充阶段的部分材料、最早课程文档与当前文件均已纳入。
当前代码保持原样，源码package.json的1.3.0与历史交付记录1.4.0的差异保留在说明中。

## 使用入口

- 直接打开 `05-delivery/index.html` 可体验当前离线网页。
- `02-source` 保存源码和本地Three.js依赖，`03-tests` 保存原有测试脚本和记录。
- `04-docs` 保存使用说明和课程文档；`06-temp`不进入版本管理。
- `07-retrospective/git-import`保存逐阶段文件来源与SHA-256校验。
- `07-retrospective/history-evidence`保存原始归档及部分历史材料。
- [Git版本管理说明](04-docs/Git版本管理说明.md)提供查看历史与继续提交的方法。
- [历史导入说明](07-retrospective/Git历史导入说明.md)说明完整性、来源和限制。

## 查看历史

```powershell
git log --all --graph --decorate --oneline
git show archive/initial-v1.0.0:02-source/package.json
git diff archive/lighting-v1.3.0 archive/layouts-v1.4.0 -- 02-source/floorplans.js
```

2026年11月12日的归档操作仅建立版本管理，没有重新宣称历史浏览器测试为当时的测试结果。2026年11月30日新增游戏版的验证记录另列于上方。游戏版 HUD 现有「千禧风格」「Y2K氛围：开/关」「1984：开/关」与「场景：原味/西部1984/哥谭/复古未来」四个视觉按钮；前两者分别切换 Chrometide 渐变天空/CRT 后制与 1984 城市条纹落日/霓虹剪影，后者循环切换三组抖音参考风格（同时改变天空、背景剪影、室内染色与后制），详见 `04-docs/长廊2005-旧版设计与开发归档.md`，验证见 `03-tests/environment.cjs`。

## 開源着色器堆疊（2026-12-03）

`02-source/game-shaders.js` 移植 David Lettier《3D Game Shaders For Beginners》的 Cel Shading、Outlining、Posterization、Pixelization、Dilation、Sharpen、Flow Mapping、Foam 與 LUT 思路，建立「環境合成 → 法線／深度 → 風格化合成」三通道；HUD 可用「渲染」按鈕循環原味／卡通／像素／HD-2D／水景，並以「渲染參數」面板即時調整 LUT、像素網格、泛光閾值等 uniform。API 見 `window.__game.shaders`，驗證見 `03-tests/shaders.cjs` 與 `MANIFEST-SHA256-開源着色器更新.json`。原編輯器四檔未變動。

## 設計審美與互動升級（2026-12-03）

`02-source/game-design.css` + `game-design.js` 依 Hallmark／Taste Skill／UI-UX Pro Max／Jakub's Skills 的規則重做遊戲外殼：HUD 由單行擠壓改為雙行 Grid（主操作／工作室工具），eyebrow 改中文署名、追蹤字距收斂，按鈕改兩級層次與克制微交互，加入錯落入場、focus-visible 與 prefers-reduced-motion。設計層用 DOM 移動保留全部按鈕 id 與事件，功能零回歸。API `window.__game.design`，驗證 `03-tests/design.cjs` 與 `MANIFEST-SHA256-設計審美升級.json`。原編輯器四檔未變動。

## 服務端動態版（2026-12-03）

`07-server/` 是 Node.js + Express 的服務端動態版：`npm start` 後開 `http://127.0.0.1:8787`。它為既有單檔遊戲加上 SSR 委託面板、存檔 API（跨裝置續玩）與排行榜；資料從 `02-source` 真實模組提取，存檔落在 `data/` 純 JSON。橋接腳本只注入 HTML 尾部，遊戲模組零改動。API 與啟動說明見 `07-server/README.md`，驗證見 `03-tests/server.cjs` 與 `MANIFEST-SHA256-服務端動態版.json`。原編輯器四檔未變動。

## 色彩對比度修正（2026-12-03）

修掉兩個病灶：一是千禧／珍珠風格把任務面板底板改成近白、文字仍是淺色（實測 1.25:1）；二是材質全被 lerp 到同一粉彩明度、加上全域名目自發光與地板網格薄膜，畫面亮度中位數達 0.79。現在染色保留原明度（只換色相），並為五種風格各設明度／金屬度／自發光上限；後處理新增可調 `contrast`（預設 1.14）。面板與畫布浮層小字改深色底襯，全數達 WCAG AA。驗證見 `03-tests/contrast.cjs` 與 `MANIFEST-SHA256-對比度修正.json`。

## 零依赖上线版与一键启动（2026-12-07）

`08-deploy/` 是自包含的线上发布目录：根目录 `package.json` 无任何依赖，`07-server/server.js` 用 Node 原生 http 实现与 Express 版相同的 API（health 返回 `version: 2.0.0-node-http`），绑定 `0.0.0.0`。首次云端部署因沙箱禁止 npm 拉取 http tarball（Express 装不上）而失败，故改为零依赖路线。目录相对结构必须保留（`ssr.js` 引用 `../../05-delivery`、`data.js` 引用 `../../02-source`），不能只上传 `07-server/`。启动命令就是 `node 07-server/server.js`。

线上地址 `https://jingju-design-studio.app.workbuddy.host/?sharecode=FZ24MLU4MB`，**必须带 sharecode**，否则会被平台「链接不完整」页拦下。本地预览 `http://localhost:8787/`（无 base path）。

双击 `08-deploy/start.bat` 即可一键启动：自动定位工程目录、直接用 `node` 绕开本机 PowerShell 执行策略对 `npm.ps1` 的拦截、检测端口已监听则只打开浏览器不重复启动，支持 `PORT` 与 `CORRIDOR_NO_BROWSER=1`。`package.json` 另加 `dev` 别名（`start` 不变）。PowerShell 中请用 `npm.cmd` 或 `.\start.bat`，不要直接调用 `npm`。原 `07-server/`（Express 版）保留为本地开发版。

## 创意层：撤销／重做、每日灵感盲盒、成就（2026-12-07）

`02-source/game-creative.js` + `game-creative.css`：25 步场景快照的撤销／重做（`Ctrl+Z` / `Ctrl+Y` / `Ctrl+Shift+Z`，家具／房间／光影一起还原）；每日灵感盲盒 6 张固定种子卡（故事、配色、4 件家具、光照），「一键套用」按剩余预算自动跳过超支品项，「换一张」才推进种子；5 枚成就徽章存 `jingju-creative-badges-v1`，不影响原存档。概念借鉴 `ArthurClemens/JavaScript-Undo-Manager`（MIT）、`cprosche/mulberry32`（公有领域）、`johnmorrisdotca/tane`（MIT），授权见 `04-docs/GitHub_相关代码调研.md` 第十一节，无运行时依赖。验证 `03-tests/creative.cjs`，完整回归 21/21。

## 简易模式（2026-12-07）

`02-source/game-simple.js` + `game-simple.css` 默认开启：HUD 主操作只留 4 个按钮（委托板／每日灵感盲盒／提交设计／更多工具），其余 13 个进阶按钮收进抽屉；首次进入三步引导，委托面板有动态「下一步」提示；署名旁「完整模式」一键还原，模式存 `jingju-simple-mode-v1`。功能一个不少，只是按使用频率分层。验证 `03-tests/simple.cjs`，390px 手机两种模式无横向溢出，完整回归 22/22。

## 角色视角与程序式人物模型（2026-12-07）

`02-source/game-character.js` + `game-character.css` 用程序式阶层建立 44 部件人形（骨盆／躯干／头／头发／细框眼镜／双臂／双腿），髋高由腿长推导、鞋底落在 y=0，待机呼吸、行走摆臂摆膝；`game-explore.js` 让 Avatar 与住户改用新模型（旧简易模型保留 fallback）。HUD「角色视角」按钮一键以眼睛高度（约 1.58m）进入第一人称并自动面向客厅，探索中 `F` 切换第一／第三人称。概念借鉴 `SpaceChakra/humanoid-rig`、`VicenteBarrientos/ossature`、`JamesLMilner/threejs-fps-controls`（皆 MIT），无外部模型档。验证 `03-tests/character.cjs`，完整回归 23/23。

## 夏日2005 PS2 电影感视觉层（2026-12-07）

`02-source/game-summer.js` + `game-summer.css`：右下角「☀ 夏日2005」开关（默认开、记住选择）与「午后／黄昏／雨夜」三色调循环。CSS 滤镜只作用于画布，胶片叠层（颗粒／扫描线／漏光／暗角）`pointer-events:none`，不拦截操作、不改面板文字配色。`game-atmosphere.js` 新增 `summerMode` uniform 与 `setSummer()`：天空转奶油色暖阳、1984 城市剪影在日光下淡出，既有 `setCity()`／`setTheme()` 与所有旧旗标不变。角色同步 PS2 化（光滑皮肤、成片头发、眼睛高光、夏日服装，部件 44→58、45→60），骨架与操作不变。

亮天空曾让画布浮层小字降到 3.47:1，已在 `game-summer.css` 加 `body[data-summer="on"]` 作用域的深色底衬修回，对比度 8/8 全过。验证 `03-tests/summer.cjs` 8 项，完整 **24/24 回归全过**，截图 `90-summer-afternoon.png`、`92-summer-character.png`，校验值见 `MANIFEST-SHA256-夏日2005最終版.json`。原编辑器四核心文件未变动。

> 环境提示：C 盘曾写满（0 字节），测试截图通过 `CORRIDOR_SHOT_DIR` 与 `NODE_OPTIONS=--require D:/42629/corridor-shot-shim.cjs` 导向 D 盘，项目 `06-temp` 旧截图已移动备份到 `D:\42629\jingju-backup\06-temp`（未删除）。建议清理 C 盘后再做大规模构建。

## 角色卡司：参考影片的 4 个角色做成游戏内 3D 模型（2026-12-08）

从两段屏幕录制抽帧后确认参考影片里是 4 个角色，全部做成程序化 3D 模型并接进探索模式（离线单档、零外部资源）：

| kind | 角色 | 造型 | 场景位置 |
|---|---|---|---|
| `designer` | 设计师（主角） | 米白罗纹针织衫、浅蓝水洗牛仔、帆布鞋、齐刘海黑短发、右手卷尺 | 玩家本体（第一／第三人称） |
| `neighbor` | 邻居女孩 | 粉色碎花拉链外套＋白T、牛仔短裤、左手掌机 | 客厅住户，`T` 键交谈 |
| `boy` | 骑车少年 | 白色宽版T（红胸章）、浅蓝宽松牛仔、深色背包 | 客厅靠窗 |
| `cat` | 棕白猫 | 棕背白腹、绿眼竖瞳、长尾三节 | 客厅地板 |

`game-character.js` 用 `CAST` 表驱动 `buildHuman()` / `buildCat()`：躯干是「髋→腰→肋→肩」四段锥形叠合、肩肘膝有关节球、鞋头用球体做圆头帆布鞋，配件（卷尺／掌机／背包）锚在手掌与上背；`game-explore.js` 的 `makeAvatar()`/`makeResident()`/`placeCast()` 分别摆放主角、住户与在場角色，`state()` 回报 `cast`/`castParts`。骨架与 `ground contract`（鞋底 y=0、眼高 1.58m）不变，`rig.update(t, moving, speed01)` 签名不变，所以玩法与既有测试不受影响。

QA：`03-tests/character-cast.cjs` 在屋外摄影棚逐角色拍正面／3-4 全身与并排卡司（`D://42629//jingju-cast-qa`），避免家具遮挡。限制：这是「早期 3D CG 的低多边形还原」，不是扫描级写实模型；要更写实需引入 GLTF 管线（base64 内嵌 + 加载器）。完整回归 24 套全过，原编辑器四核心文件未变动。

> 修過的坑：`placeCast()` 的 yaw 曾寫成 `atan2(dx,dz)+Math.PI`，而模型正面是 +z，多餘的 180° 讓角色全部背對客廳中心；住戶原本沒有設 `rotation.y`。兩處都已在 2026-12-08 修正，線上截圖可看到正臉。

## 角色即時對話：客廳裡的人會自己聊起來（2026-12-08）

新增 `02-source/game-chatter.js` ＋ `game-chatter.css`。進入探索模式後，住戶與少年會依話題庫自己對話，不需要玩家按 T：

- **10 段話題**：冷氣太冷、給綠植取名「禮拜一」、貓在驗收地板、設計師的捲尺、這種天氣只想喝冰的、作業字在抖、要不要一起吃飯、牆的顏色；另有「雨天」「夜晚」兩段只在對應環境出現（`when` 條件）。貓只插一句「喵」，由少年翻譯。
- **呈現**：3D 頭頂座標投影成 DOM 氣泡，先「…」再出字，奶油紙質配深墨字（對比 15.1:1）。水平出畫不畫、垂直夾在安全區、牆後的人不畫（`explore.sightBlocked()` 用牆體 AABB 做線段相交）。
- **身體反應**：說話者與聽者互相轉身（yaw 逐幀 lerp、結束回位），說話時點頭與手勢微動；這些疊加在 `rig.update()` 之上，不會破壞原本的呼吸與步態。
- **玩家介入**：走近 3.2 m 出現「按 R 插一句」，三種語氣（關心／打趣／接話）各有回應，冷卻 18 秒。
- **API**：`__game.chatter`（`start/stop/now(id)/next/choose(tone)/topics()/setSpeed/state`）。

驗證：`03-tests/chatter.cjs` 七項全過，完整回歸 **25 套**全過；截圖 `90-chatter-join.png`（插話）、`91-chatter-bubbles.png`（氣泡）。原編輯器四核心檔案未變動。

## 2005 街區實景層：把參考影片的環境搬進遊戲（2026-12-08）

新增 `02-source/game-place05.js` ＋ `game-place05.css`（`build-game.cjs` 已註冊），右下角「🏪 05 街區」按鈕進場。這是一個**獨立場景層**：進場時隱藏 `house.root` 與所有 `items`，建自己的 `Group`（502 個 mesh），退場全部還原（相機、fov、燈光、`toneMappingExposure`、`controls`）。

- **一條巷子、四個房間**：巷口 → 店內 → 樓梯 → 二樓露台。`GX=2.2`、`Z_FRONT=-2.7`、`Z_BACK=6.7`，店內地板 0.54、八級台階（`.19 × .34`，起於 z=2.5）、露台 1.52、眼高 1.612；碰撞是 2D AABB ＋ 半徑 0.24，高度用 `groundAt()` 階梯函數。
- **22 組 Canvas 程序化貼圖**：混凝土、水磨石、抹灰、便利店粉招牌、遮陽棚條紋、荷葉邊、吊旗（欢迎光临／特价）、售貨機面板、海報牆、碎花桌布、蕾絲、塗鴉牆（青春／夢／ROCK／HOPE／办证上网）、2005 年八月日曆、漫畫、紙箱、鐵格柵、窗外街景、樹蔭 gobo、白瓷磚。零外部圖片。
- **可玩的細節**：老式落地扇會轉（`rotation.z=t*6.5`）、貓坐在第二級台階、店內可走進去、露台能走到窗邊看街。
- **API**：`__game.place05.enter/exit/toggle/state/teleport/setPos/lookAtPoint/groundAt/debug`；`teleport` 點位 `alley/steps/store/stairs/landing/door`。

> 修過的坑（重要）：`app.js` 建 OrbitControls 時設 `minDistance=5`，而渲染迴圈每格無條件呼叫 `controls.update()`，會把第一人稱相機沿視線**硬拉退 4 米**。症狀是「巷口看起來正常，店內／貼牆視角全變成後退四米的另一面牆」——樓梯塗鴉牆怎麼調都看不到就是這個原因。修法：進場保存並放開 `minDistance/maxDistance/enableDamping`（探索模式另放開 `maxPolarAngle`），退場還原。`game-explore.js` 同一問題一併修好。

驗證：`03-tests/place05.cjs` 九項全過並輸出七張取景（`D://42629//jingju-place05-qa`）；完整回歸 街區 9/9、探索 10/10、對話 7/7、夏日 8/8、主流程 12/12、互動 14/14、服務端 20/20。原編輯器四核心檔案未變動。

## 寫實度升級 ＋ 夏末2005 風格預設（2026-12-08）

**一、`game-style.js` 新增第 6 個預設 `summer2005`**（美術風格提案 §9 落地）

`__game.style.apply('summer2005')` 即可套用；`__game.style.restore()` 還原。參數逐字照抄提案：`valueCeil .86 / metalCap .18 / roughFloor .55 / emissiveCap .06 / lightPull .90`，色板取自 §3（`#4E8C82 #DFA6AC #B7B1A4 #E6C0A2 #F1E3C7 #23383A #C0503C #86664B #C9D8DB`），常量掛在 `window.JingjuStyle.PALETTE`。

- **`keepMaps:true`**：前五個預設會先把 `material.map` 設成 null（去材質化），這個預設保留貼圖，顏色只作染色。因 §9 的 `lightPull .90` 在保留貼圖時會把材質洗白，另給 `colorPull:.30`，原因寫在程式碼註解。
- **膠片質感**由 `cfg.film` 驅動：`#jingjuFilm` 兩層（暗角 `multiply` ＋ 內嵌 SVG 顆粒 `overlay` `.06`），畫布套 `saturate(.88) contrast(1.04)`；還原時淡出並清空。
- `game.js` 導出 `__game.style`（getter），風格引擎首次可從外部呼叫。

**二、`game-place05.js` 材質寫實化**

- `nrm()` 用 Sobel 從既有畫布反推**法線貼圖**、`rmap()` 由亮度生成**粗糙度貼圖**，`MTN()` 組裝；同圖按 uuid 快取。
- 水泥／抹灰／水磨石 512→**1024**，瓷磚 256→**512**，各向異性 4→**16**；新增骨料、油漬、擦痕、批刀痕、剝落、裂縫網、磚縫積灰。
- **接觸陰影 `blob()` ＋ 牆腳遮蔽 `aoStrip()`**：紙箱、盆栽、貓、牆地交接處都有落影，不再是「貼紙」感。
- 光照：主光 `4.9 #FFE9C2 bias -0.00035 normalBias .022`、天光 `#C9D8DB`、地面反彈 `#C9A882`、曝光 `1.30`。
- **踏面 UV 修正**：`BoxGeometry` 每面 UV 恆為 0..1，4.4×0.34m 踏面被壓成 13:1 而變「木紋」；改為踢面純色 + 踏面另鋪 `repeat(4.2,.42)` 的平面。
- `game-place05.css` 追加膠片層（顆粒 .06／暗角／降飽和）。

驗證：新增 `03-tests/style2005.cjs` 7/7；完整回歸 style 8/8、game 12/12、interaction 14/14、explore 10/10、summer 8/8、chatter 7/7、place05 9/9、style2005 7/7、server 20/20，全程零例外、零外部請求。原編輯器四核心檔案未動。

## 改版：推翻房屋設計，換成恐怖迷宮《長廊 · 2005》（2026-12-09）

**玩法換了。** 不再是佈置房間，而是在一條會轉彎、會重複、會把你送回原地的走廊裡找齊 5 支磁帶，並避開那個只有紅眼睛的人形。

- 入口：`http://127.0.0.1:8787/maze`（舊首頁右下角也有橫幅）、或直接雙擊 `05-delivery/maze.html`。
- 產出：`node 02-source/build-maze.cjs` → `05-delivery/maze.html`（**1.39 MB 單檔，零外部請求**）。
- 回歸：`node 03-tests/maze.cjs` → **23/23**。

技術上比較值得記的三點：

1. **three r170 全量內聯**。`build-maze.cjs` 把 `vendor/three.module.js` 結尾的 `export { ... }`（415 個匯出）切成 `window.THREE`，再接遊戲本體，整段包進一個 `<script type="module">`。代價是 1.39 MB，換來 `file://` 雙擊就能玩、`page.on('request')` 只有本頁一條。
2. **燈光四層**。主光錐只有 26°，筆直長廊裡兩側牆全在錐外，必須補一盞「泛光副燈」；否則會出現「站在走廊中間卻什麼都看不見」。`three` 的衰減是 `1/d^decay`，強度調高就會對著 1 米內的牆炸成死白，最終靠「降強度 + 降 decay + 泛光副燈」把近處壓回 ACES 的線性區。日光燈只固定開 3 盞並每幀**移動**到最近燈位，避免 `PointLight` 數量變動觸發著色器重編譯。
3. **怪物用不受光材質**。`MeshBasicMaterial` 純黑，被手電筒貼臉照也不會變灰白——一旦它會反光，恐怖感立刻掉一半。

回歸抓到一個真 bug：`updateSanity` 判「是否正對著它」用了 `atan2(dx,dz)`，而相機前向量是 `(-sin(yaw),-cos(yaw))`，差 180°，導致「盯著它看會掉理智」這條核心機制**完全沒生效**。改成 `atan2(-dx,-dz)` 才通過。

原編輯器四核心檔案（`index.html` / `app.js` / `floorplans.js` / `style-furniture.js`）未變動；舊「設計闖關」版仍在 `05-delivery/index-設計闖關版.html`，服務端 `/` 照舊，只多了一個入口橫幅。詳細說明見 `04-docs/長廊2005_恐怖迷宮說明.md`。

## 追加：千禧年層與突臉（2026-12-09）

同一天又做了一輪「再恐怖一點 + 千禧年怪誕 + 突臉」。沒有改玩法，改的是**資訊差**與**訊號**。

**新增的東西**

- **CRT 電視（2 台）**：紙箱墊高、螢光綠雪花、螢幕上偶爾閃一張臉。是走廊裡唯一的冷綠光。
- **VHS 疊層**：全螢幕掃描線 + 下滾亮帶 + 右下角 `● 00:03:12 SP` 時間碼。
- **假出口**：冷白燈箱（真出口是番茄紅）。走過去門後面是磚，同時彈出 Windows 98 的「長廊.exe 執行了一個非法操作」。
- **假磁帶**：外觀一樣、標籤被劃掉。撿起來理智 −26。
- **牆上海報 3 張**：1999 千禧蟲警告 / 尋人啟事 / 盜版光碟「極速賽車 2000 · 100 合 1」。
- **撥號上網音 / 老電話鈴**：WebAudio 合成，每 38–72 秒一次。
- **白影**：理智低於 68 時，走廊盡頭會站一個不該站著的東西，0.42 秒淡掉。
- **它在黑暗裡換位置**：只有你看不到它的時候才發生。你轉身走廊是空的，再轉回來它近了四格。

**突臉（四種觸發）**

被抓住 / 它貼到 2.7m 內 / 撿到假磁帶 / 走到假出口。

規格是可驗的數字，不是感覺：臉高滿屏、寬約 46%（16:9 等比放大的上限，硬拉寬會變成一張餅）；4% 幀內完成（≈14ms，遠快於 100ms 的驚嚇反射潛伏期）；總時長 0.34s；每 72ms 重繪並錯位 1–4px；冷卻 1.6 秒（死亡級不冷卻）；聲音是 2–4kHz 尖嘯 + 24–96Hz 衝擊 + 噪音爆。

**三張臉**：`0 不該在這裡`（比例全對但眼睛太白太大）、`1 笑`（嘴角超出臉緣、牙太整齊）、`2 錯位`（兩眼一高一低、多一隻眼）。全部由 Canvas 程序化繪製，80×80 畫完再合成到 320×180，靠 `image-rendering:pixelated` 放大 4 倍保持塊狀。

**回歸**：`node 03-tests/maze-y2k.cjs` → **29/29**（臉的中央有內容、四角必須純黑、三張互不相同、突臉確實改變畫面、冷卻生效、假磁帶不計數且扣理智、假出口觸發彈窗、CRT 綠光與雪花輪播、白影一閃就沒、時間碼在跑、死亡必觸發大突臉、零外部請求、無例外）。`node 03-tests/maze.cjs` 仍 23/23。

設計理由與完整規格見 `04-docs/長廊2005_恐怖迷宮說明.md` §7。

---

## 追加：十人联机《長廊 · 2005》（2026-12-09）

单机恐怖迷宫之上，新增了一套 **10 人以内线上合作恐怖闯关**，与单机版双轨并存、互不干扰。

### 入口与产物

| | 单机版 | 联机版 |
|---|---|---|
| 入口 | `/maze`，或直接双击 `05-delivery/maze.html` | `/maze-online`（需启动服务端） |
| 文件 | `05-delivery/maze.html` 10,726,005 B，SHA256 `90648b4f2d56bd736cbdec74f40391fa9125eac12ed76cdc2b868134ad242531` | `05-delivery/maze-online.html` 10,697,237 B，SHA256 `290bc5e76918db7192747206eed391645cd69a65a95293b2d0d8b978f3bbd4ef` |
| 网络 | 零外部请求、`file://` 可玩 | 零外部资源请求，但需要 `/ws/maze` WebSocket |
| 构建 | `node 02-source/build-maze.cjs` | `node 02-source/build-maze-online.cjs` |

启动：`node 07-server/server.js` → `http://127.0.0.1:8787/maze-online`。大厅可建房（6 位房间码）／加入／快速加入／「独自勘查（单机）」，**单机无任何门槛**。

### 主理人已裁定的三项

- **人数上限 10**：`MAX_PLAYERS = 10`，第 11 人拒绝；3/5/8/10 四档自动缩放迷宫尺寸、怪物数、物资数。
- **单机保留但无门槛**：大厅一键直达。2026-12-14 起**两版同步**代入固定「1F 循环残留层」关卡骨架（见 `04-docs/长廊2005-1F循环残留层-升级版迷宫规格.md`）：单机版由 `genLoopMaze()` 生成，联机版由共享层 `carveLoopLayout()` 生成，按 23×23 基准等比映射到 15/19/23/27 四档网格；联机版在其上叠加分区、闸门、集结厅与物资分配。此后任何关卡/玩法/视觉更新都必须两版一起改、一起构建、一起部署。
- **语音**：主理人选择外挂 Discord；**v1 实际不做实时语音**，只做 8 条预设喊话 + 8m 距离气泡 + 3m 照片展示。原因是无距离衰减的常亮语音会抹平「分开走」的恐惧来源。Discord 集成与 WebRTC 邻近语音列 v2 —— 这是本版**唯一与选择表单不一致**的地方，详见 `04-docs/玩法侧-10人联机合作改造方案.md` 附录 §2。

### 技术骨架

- **服务端权威**：`07-server/maze-net/maze-room.js`，20Hz tick。位置／朝向／电量／手电／怪物／闸箱／物资／出口判定全在服务端；客户端只发 10B input 与低频事件。
- **零新增依赖**：`ws-mini.js` 手写 RFC6455 最小实现（握手、text/bin 帧、分片、ping/pong、粘包半包），`07-server/package.json` 仍只有 express。
- **确定性世界**：`02-source/maze-shared.js` 同一份 UMD 代码被 Node 与浏览器共用，用房间 seed 两端复算同一张迷宫。Voronoi 多源 BFS 分区、区界封堵、出口 3×3 集结厅、拓扑变更后重跑 `bfsDist`。48 组种子验证通过。
- **二进制协议 + 插值**：`packInput` 固定 10B；10 人快照 146B（预算 <150B）；客户端 `Vault(3)` 以 100ms 延迟插值远端玩家与怪物，思路借 `geckosio/snapshot-interpolation`（BSD-3）。
- **灯光铁律**：固定 3 盏 `PointLight` 逐帧移动、绝不增删（避免 shader 重编译）。本机手电 = 2 盏 SpotLight + additive 体积光锥 mesh；远端玩家只用假光锥，0 真光源。浏览器实测 `pointLights === 3`。

### 参考的风格与开源

主理人指定的 `The Corridor`（Three.js 第一人称心理恐怖）风格已移植四项：体积光手电筒（Fresnel / axialFade / shaftNoise shader）、35mm VHS 分级（5 组 grain / scanline / aberration / vignette / redHell / 时间码）、6 片撕碎照片（改为联机「3m 内可见队友那一片」）、5 种变异走廊循环（由 `everPowered` 全房推进）。另外借 `pacify`（MIT）的 20Hz 结构、`Unknown-Hotel`（MIT）的感知 context。取回清单见 `02-source/vendor-oss/fetch-report.json`，许可证说明内嵌在源码头部。

### 玩法要点

四区供电，闸箱**按住 6 秒**通电，期间本人手电强制熄灭；同时通电上限 2 区 —— 你要亮，就得让某个人黑。磁带里是撕碎的照片线索，出口条件用 `everPowered`（曾经通电即可）+ 全员到出口 + 无人倒地 + 磁带数达标。倒地可救每人 1 次、2 人按住 5 秒、90 秒 bleedout 后观战。怪物瞬移要求「出发格与落地格都无人可见」+ 全局 2.5s 最小间隔。

**v2 未做**：双人抬运（仅留 `F.CARRYING` 位）、荧光路标、私有地图、观战相机、实时语音、Discord 集成。完整差异台账见两份 `04-docs/` 文档的交付对齐附录。

### 回归

```
node 03-tests/server.cjs            # 20 / 20
node 03-tests/maze.cjs              # 23 / 23
node 03-tests/maze-y2k.cjs          # 29 / 29
node 03-tests/maze-net.cjs          # 68 / 68（真实 WebSocket，含 2 人 / 10 人房）
node 03-tests/maze-online-view.cjs  # 23 / 23（Playwright + Edge 实测 WebGL）
node 03-tests/maze-mouselook.cjs    # 29 / 29（鼠标视角：Pointer Lock + 免按键直转双路径 + 5 档灵敏度可调）
node 03-tests/maze-settings.cjs     # 35 / 35（设置面板：两版五分页、43 个控件、实时生效、按键重绑、持久化）
node 03-tests/maze-pause.cjs        # 45 / 45（ESC 暂停菜单：单机五选项＋二次确认＋返回标题；联机菜单＋离开房间）
node 03-tests/maze-examhall.cjs     # 19 / 19（考场层：试卷墙／黑板／荧光灯／灰尘／雾环）
node 03-tests/maze-chase.cjs        # 21 / 21（追击实体：证件笑脸／CRT 校服／相位故障）
node 03-tests/maze-lobby3d.cjs      # 9 / 9（3D 等待大厅：单机标题／联机等待共用 FBX 教室 GLB）
node 03-tests/avatar.cjs            # 29 / 29（8 名学生角色选择 + 待机大厅走位 + 联机 ghost 模型）
```

### 待機大廳走動（2026-12-16 追加）

主理人要求「讓這個人物在待機大廳裡也可以移動」。現在**單機標題待機**與**聯機等待大廳**的 3D 教室裡，都可以用鍵盤操作自己選的學生走動：

- **操作**：`WASD`／方向鍵走動（以監視器鏡頭為準：`W`／`↑` 往教室前方、`S`／`↓` 往後、`A`／`D` 左右），按住 `Shift` 奔跑。角色會轉向移動方向，依實際速度切換 `Idle`／`Walk`／`Run` 骨骼動畫（步伐節奏隨速度縮放），被課桌擋住時不會原地踏步。
- **碰撞導航**：`02-source/tools/lobby_nav.py` 由 `horror-lobby.glb` 離線生成 0.15 m 可走位圖 `02-source/lobby-nav.json`（每格 2×2 超取樣，高度帶 0.28–1.72 m 的課桌／椅子／講台／牆／門框算障礙；按半身半徑 0.20 m 膨脹後輸出 base64 位圖，約 2.8 KB，構建時內聯為 `window.__MZ_LOBBY_NAV__`，零外部請求）。執行期角色只查中心所在格，逐小步沿軸滑動，撞到課桌停下、可貼著桌子滑行，不會穿模；可沿課桌間走道走到講台前，再從前門進入後方走廊（走廊盡頭樓梯以硬邊界截斷）。
- **出生點**：`avatars/avatars.json` 的 `lobby.pos` 改為 `[0.88, 0, 0.60]`（教室走道交匯處、面向鏡頭；原本的 `[1.15, 1.55]` 站在課桌裡），配置若誤落在障礙格會自動吸附到最近可走格。
- **不打擾遊戲**：只在 3D 大廳啟用時接管走動鍵；焦點在輸入框／文字域或設定面板開啟時不接管（在代號欄打字不會讓角色走動）；換角色留在原地不重置；開局後大廳退場立即放開所有按鍵，WASD 交還給迷宮。兩版面板的角色列下方各加一行「WASD／方向鍵 在教室走動 · 按住 Shift 奔跑」提示。
- **回歸**：`03-tests/avatar.cjs` 29/29（走動 13 項：出生點在可走格、D 右走 Walk＋面向 +X、撞課桌停住不穿模、Shift+W Run＋速度 >2＋往 -Z、方向鍵←走 -X、整段不離可走格、換角色留在原地、開局後不接管 WASD、輸入框打字不誤走、聯機房主與加入者都能走且 players 廣播不受影響；以及原有 chip／預設水手服／即時換人／localStorage／ghost SkinnedMesh＋Idle／身高／零外部請求／無 JS 例外）。headless 軟體渲染只有約 5 fps，測試以逐幀取樣的歷史做斷言，不依賴固定毫秒數。

### 鼠标视角（2026-12-09 追加）

两版都支持两条转视角路径，任一环境下鼠标都能用：
1. **Pointer Lock 主路径**：点击画面锁定鼠标后直接移动（headless 实测可用）。
2. **拖拽兜底**：锁定失败（`file://`／iframe／浏览器策略拒绝）时，**按住左键拖动画面**即可转视角——`mousemove` 不再硬性要求 `pointerLockElement`。单机版同时修正了「从未锁定成功却按 Esc/失焦就误暂停」的问题（只有锁定成功后释放才暂停）。两版 HUD 均补上提示。

`maze-mouselook.cjs` 用 Playwright 真实鼠标事件分别验证两条路径：Pointer Lock 可用时直接以位移转向；注入脚本强制 `requestPointerLock` 失败后，**全程不按下任何鼠标键**、只移动鼠标也必须改变 yaw/pitch（右移 yaw 减／下移 pitch 减）。同时验证相机跟随、锁定失败不误暂停、旧的按住拖曳状态仍向后相容、全程零 JS 例外。另验证 5 档灵敏度系统：预设第 3 档 `0.0030`（较旧版 `0.0022` 更跟手），`[` `]` 或 `-` `=` 实时切换（HUD 显示 `n/5`），相同位移在高档产生更大转向幅度；单机与联机版均有免按键转向断言。

`maze-settings.cjs` 验证两版都内联了共用设置模块：入口按钮、五个分页、43 个控件、分页不溢出、FOV 滑杆即时写入相机、开关切换、按键重新绑定、确定后写入 `localStorage`、Esc 关闭，全程零 JS 例外。设置面板由 `02-source/game-settings.js` + `game-settings.css` 提供，构建时内联进两版单文件，仍保持零外部请求；FOV、画质、雾、颗粒、按键、灵敏度、音量、字幕、色盲模式、减少闪烁／晃动、关闭突脸、难度与追击强度均接到实际逻辑，解析度／全屏／垂直同步受浏览器权限限制，作为偏好保存在配置中。

`maze-online-view.cjs` 会输出 4 张截图到 `D:/42629/jingju-maze/online-*.png`（大厅／走廊／红廊／突脸），并校验：WebGL 真的在画、体积光锥 opacity、固定 3 盏灯、两端同种子、两端快照一致、房主唯一性、开局无秒杀、flash 权威、LOOP 03 分级与时间码、8m 气泡距离衰减、6 片照片、突脸、全程零 JS 例外。

### 考場層：2006 中式大學教室（2026-12-10 追加）

按提示词落地了一层「被紅筆改寫」的考場景象，单机与联机两版共用同一套视觉规格：

- **試卷牆**：Canvas 程序化生成 512×512 发黄试卷贴图，层层叠叠、红笔重复同一名字「李秀蘭」与不及格分数「38」，含涂改叉与锯齿撕边；深处墙面用一个 InstancedMesh 全覆盖（1 draw call），起点方圆 4 格内保留原样以保护亮度基线。
- **黑板**：疯狂重叠的粉笔字，不断重复「你被改寫了」。
- **舊木課桌**：4 间深处教室各配黑板 + 2 张课桌（桌面、四腿、座椅）。
- **螢光燈**：自发光灯管 + 光晕，按高频正弦叠加随机掉落模拟剧烈闪烁；不新增真实光源，保持固定 3 盏 PointLight 的着色器铁律。
- **灰塵與霧環**：700 个漂浮灰尘粒子持续上升；10 段半透明雾墙组成环绕整个空间的动态雾环，缓慢旋转。
- 色调整体偏向病态黄绿，配合原有 VHS 扫描线与颗粒。

`maze-examhall.cjs`（19/19）校验名字/分数/重复句、试卷墙与黑板贴图尺寸、教室与课桌数量、荧光灯闪烁（两次取样颜色必须不同）、灰尘数量、雾环、零外部请求与零 JS 例外。诊断接口 `window.__MZ.examState()` / `window.__MZNET.examState()` 可读取上述状态。

### 追擊實體：Backrooms × 中式千禧年夢核（2026-12-10 追加）

把原本「純黑紅眼盒子」換成一隻真正有辨識度的追擊實體，单机与联机两版共用同一套视觉规格：

- **形體**：身高 2.56m、肩寬 0.30m 的瘦長校服人形；手臂 1.52m（垂到膝蓋以下）、腿 1.05m，走路時長臂大幅甩動、小腿幾乎不彎，像被拉長的紙人。
- **證件照笑臉**：128×160 程序化「學生證 STUDENT ID 2005」，照片裡是同一張被印壞的臉——兩個純黑空洞眼窩（沒有眼白、手電照進去不反光）、一條嘴角超出臉緣的固定過寬笑、15 顆數不清的牙。資料欄重複考場層的名字「李秀蘭」與分數「38」，底部印「NOT VALID」。
- **CRT 皮膚**：64×64 褪色黃綠校服貼圖，每 2px 一條掃描線 + 靜電噪點；證件臉另有逐行相位錯位。貼圖用 `NearestFilter`，放大後保留塊狀的 2005 年畫質。
- **相位故障**：每幀以高頻正弦判定故障幀——横向拉寬 7%、笑臉左右滑動、臉色泛病態黃綠、整隻偶爾消失一幀；追擊時 3.05m/s，貼近 6m 內再加速 18%。
- **貼臉**：2.7m 內必觸發；1.7m 內改用大突臉，把那張笑臉直接懟滿螢幕。原有三張 320×180 突臉合約保持不變。

`maze-chase.cjs`（21/21）校验身高、貼圖尺寸、證件笑臉、黑洞眼、四肢比例、追擊速度、相位推進與抖動、零外部請求、零 JS 例外。診斷接口 `window.__MZ.chaseState()` / `window.__MZNET.chaseState()` 可讀取上述狀態。

### 學生角色：玩家自己（2026-12-16 追加）

主理人要求「找多个学生人物模型导入这个游戏当作玩家自己，供玩家选择角色」。CGTrader / Fab / Mixamo / Sketchfab 四个站下载均需账号，本次改用**无需登录、明确授权（CC BY 4.0）**的 Polyfork 低多边形角色库，共 8 名可選：

| id | 名稱 | 模型（Polyfork） | 身高 |
|---|---|---|---|
| `sailor` | 水手服 | School Student | 1.62 m |
| `blazer-boy` | 西裝校服 | Pupil Standing | 1.64 m |
| `blazer-girl` | 灰裙校服 | Pupil Girl | 1.60 m |
| `tracksuit` | 運動服 | Schoolkid | 1.66 m |
| `plaid` | 格紋襯衫 | Student with Backpack | 1.72 m |
| `hoodie` | 米色衛衣 | Student in a Hoodie | 1.68 m |
| `labcoat` | 實驗袍 | Graduate Student | 1.74 m |
| `gown` | 學士袍 | Graduate in Gown | 1.72 m |

- **資產管線**：原始 GLB（~0.9 MB/名，內含 Idle / Walk / Run 骨骼動畫）經 `02-source/tools/glb_slim.py` 壓到 0.35–0.46 MB：WEIGHTS_0 → normalized UNSIGNED_BYTE、JOINTS_0 → UNSIGNED_BYTE、COLOR_0 → normalized UNSIGNED_BYTE、indices → UNSIGNED_SHORT（全部是核心 glTF 2.0 允許的型別，不引入擴充套件），刪掉 NORMAL（大廳用 `computeVertexNormals()` 補回平面法線）與 Polyfork 的 `extras` 參數快照。8 名合計 3.2 MB，base64 內聯後兩版單檔各約 10.7 MB，仍然零外部請求。
- **共用執行期** `02-source/avatars.js`（`window.MZAvatars`）：`list / get / selected / select / instance / picker`；選擇存 `localStorage.mz_avatar_v1`，單機與聯機共用。`instance(id, {mode:'lobby'|'maze'})` 依包圍盒縮到目錄身高、腳底貼 y=0：大廳用受光 `MeshStandardMaterial`，迷宮用 `MeshBasicMaterial`（vertexColors × 0.72 明暗，暗處仍可辨識）。
- **3D 大廳預覽**（`lobby3d.js`）：所選學生站在 FBX 教室裡（出生點 `[0.88, 0, 0.60]` 在走道交匯處、面向鏡頭，由 `avatars/avatars.json` 的 `lobby` 欄決定），待機時播 Idle，並可用 WASD／方向鍵走動、Shift 奔跑（見「待機大廳走動」）；單機標題與聯機等待面板左上角各有一列「學生」chip，點選即時換人。GLB 解碼失敗只會沒有角色，2D 封面回退不受影響。
- **聯機同步**：WS URL 帶 `avatar=<id>`；`server.js` 在 `players` 廣播加入 `avatar`；等待大廳改選時送 `{t:'avatar'}`（僅 lobby 階段）再廣播。開局後 `makeGhost()` 以對方選擇的學生 GLB 取代原本黑剪影，`AnimationMixer` 依實測位移在 Idle / Walk / Run 間切換（<0.45 m/s 站定、>4.0 m/s 跑步、倒地強制 Idle）；模型未就緒或失敗才退回原黑剪影，玩法零改動。
- **回歸**：`03-tests/avatar.cjs` 29/29（單機 chip／預設水手服／即時換人／localStorage；待機大廳走動與課桌碰撞（見上一節）；聯機沿用選擇、多人廣播、改選即時同步、等待大廳走動、開局後雙方 ghost 皆為 SkinnedMesh＋Idle 動畫、身高合理、零外部請求、無 JS 例外）。原有回歸全數維持：maze-net 68/68、maze-online-view 23/23、maze-lobby3d 9/9、server 20/20、maze 23/23、y2k 29/29、mouselook 29/29、settings 35/35、examhall 19/19、chase 21/21。
- 授權標註：Polyfork 角色模型 CC BY 4.0（GLB 內 `asset.copyright` 與大廳底部 credit 已保留）；原始下載位址見 `avatars.json` 的 `source` 欄。

### ESC 暫停選單（2026-12-16 追加）

主理人要求「在 ESC 暫停欄目裡加上返回主界面、選項設置等選項，參考恐怖遊戲的暫停界面」。兩版都補上了縱向清單式選單（暗綠黑面板＋金線標題＋紅色角標＋對講機「PAUSED」閃點），沿用遊戲原本的視覺語言：

- **單機版**（`#mz-screen .mz-pause`）：`PAUSED · 錄影暫停` 標頭＋存活／磁帶／理智三格當前局資訊＋縱向五項——`01 繼續遊戲`（提示鍵 `Esc`）、`02 重新開始`、`03 選項設置`、`04 操作說明`、`05 返回主標題`，選到哪一項下方說明列就跟著換（恐怖遊戲慣例）。
  - **鍵盤導航**：`↑ ↓` 移動焦點、`Enter`／`Space` 確認、`Esc`（或自訂的暫停鍵）在主選單＝繼續遊戲、在子頁＝退回主選單；滑鼠與鍵盤共用同一套按鈕。
  - **二次確認**：`重新開始` 與 `返回主標題` 先進確認框（預設焦點停在「取消」防手滑），分別提示「已收集的磁帶與存活時間都會清空」「本局進度不會保存」。
  - **選項設置往返**：在暫停選單開啟 `MZSettings`（z-index 9999），`Esc`／`×`／`取消`／`確定` 關閉後回到暫停選單並把焦點還給「繼續遊戲」；子頁與確認框裡的 `Esc` 不會被設定面板「吃掉」後再誤觸選單。
  - **返回主標題**：`toTitle()` 復位世界（`resetWorld()`）、存活／磁帶／理智／電量、HUD／OSD／紅屏／閃光／彈窗／突臉圖層，掛起整條 WebAudio（下次開局 `resume()` 喚醒），`L3.setActive(true)` 還原 3D 教室待機大廳與學生角色，標題面板可再次「推門進去」。
  - **氛圍細節**：暫停時總音量壓到 12%（像被隔在門外），繼續或重開時恢復；暫停時存活時間完全凍結。
  - **死亡／勝利畫面**也加上次要按鈕「返回主標題」（不再強迫只能「再走一次」）。
- **聯機版**（`#mz-pause`，`maze-online-hud.html` 內聯）：聯機不暫停世界，`Esc` 打開 `PAUSED · 聯機中` 選單——`01 繼續遊戲`、`02 選項設置`、`03 操作說明`、`04 離開房間`；`離開房間` 二次確認後主動關閉 WS 回大廳（提示已離開，房主自動轉交），**其他隊友留在局內不受影響**。選單開啟時 20Hz 輸入改送「零輸入」讓角色原地站定（避免服務端沿用上一筆輸入讓人自己一直走），同時放開合閘／救援的按住狀態、忽略滑鼠視角。世界、怪物、供電照常推進，HUD 提示同步改為「Esc 選單（繼續 / 選項 / 離開房間）」。
- **回歸**：`03-tests/maze-pause.cjs` 45/45（單機：Esc 暫停、五選項、當前局資訊、時間凍結、音訊壓低、設定往返、↑↓ 導航與說明列、操作說明子頁、重新開始二次確認與確認重開、返回主標題二次確認／數值與 HUD 復位／再開局、死亡畫面返回主標題；聯機：Esc 開關選單、四選項、按鍵前進後開選單角色原地停住（漂移 0）、隊友仍在 playing、設定關閉後回到選單、說明子頁、離開房間二次確認→回大廳、房間未被關掉；全程零 JS 例外）。截圖輸出到 `output/esc-pause-solo.png`、`esc-pause-confirm.png`、`esc-pause-back-title.png`、`esc-pause-online.png`。原有回歸維持：maze-net 68/68（基線哈希已更新為 `e729adc9…`）、maze 23/23、maze-settings 35/35、maze-mouselook 29/29、maze-lobby3d 9/9、maze-online-view 23/23。
