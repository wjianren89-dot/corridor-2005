# 境居任務所 · Node.js / Express 服務端動態版

這是「境居任務所」的**服務端動態網頁**版本（相對於 `05-delivery/index-設計闖關版.html` 的純前端單檔）。
遊戲本體、玩法、着色器與設計外殼完全不變；服务端只增加了三件事：

1. **SSR 外殼**：`/` 由服務端渲染真實的委託／住戶／排行榜情報，再交給原遊戲接管。
2. **存檔 API**：原本同步寫 `localStorage` 的存檔，由橋接腳本雙寫到 `/api/save`，可跨裝置接續。
3. **排行榜**：過關提交寫入 `/api/submit`，服務端按關卡排序、同裝置只留最佳成績。

## 啟動

```bash
cd project/07-server
npm install          # 首次需要；已裝好 node_modules 可略過
npm start            # 或 node server.js
```

預設監聽 `http://127.0.0.1:8787`，打開瀏覽器即可看到 SSR 啟動面板 →「進入設計工作室」→ 委託板 → 接取任務。

環境變數：
- `PORT`：通訊埠（預設 8787）
- `JINGJU_NAME`：排行榜預設顯示名（預設「設計師」）
- `JINGJU_QUIET=1`：關閉存取日誌
- `JINGJU_TEST=1`：啟用 `/api/_reset`（僅測試用）

## API

| 方法 | 路徑 | 說明 |
| --- | --- | --- |
| GET | `/api/health` | 健康檢查 |
| GET | `/api/catalog` | 任務／住戶／家具／定價資料 |
| GET | `/api/save?clientId=` | 讀取存檔 |
| POST | `/api/save` | 寫入存檔（`{clientId, save}`） |
| DELETE | `/api/save?clientId=` | 刪除存檔 |
| GET | `/api/leaderboard?mission=` | 排行榜（不帶 mission 回傳全部） |
| POST | `/api/submit` | 提交成績 |
| GET | `/` | SSR 首頁 |

存檔以 `clientId` 隔離，瀏覽器由 `jingju_client` Cookie 識別；也可用 `X-Client-Id` header 指定。
資料落在 `data/saves.json` 與 `data/leaderboard.json`（純 JSON 檔案，無資料庫依賴）。

## 測試

```bash
cd project/03-tests
node server.cjs      # 20 組檢查，自動在 8791 埠起臨時實例
```

測試結果見 `03-tests/server-results.json`，截圖見 `06-temp/game-qa/53-server-boot.png`、`54-server-game.png`。

## 與單檔版的關係

- `05-delivery/index-設計闖關版.html`：離線單檔，`file://` 直接開，存檔走 `localStorage`。
- `07-server`（本目錄）：需 `node server.js`，存檔走 API，可跨裝置。**兩者共用同一份遊戲原始碼**，服务端版只是在 HTML 尾部注入 SSR 面板與橋接腳本，不修改任何遊戲模組。
- 原編輯器四核心檔（`index.html` / `app.js` / `floorplans.js` / `style-furniture.js`）從未變動。
