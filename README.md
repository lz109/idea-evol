# Info Day Pitch Lab prototype

一個 mobile-first 的兩輪 pitch 體驗。評分和回饋由服務端 OpenAI API 產生。

## 本機預覽

```bash
npm install
npm run dev
```

然後開啟 `http://localhost:3000`。本機 AI 聯調需要先配置 `.env.local`，並在 Supabase 依檔名順序執行 `supabase/migrations/001_initial.sql` 至 `005_unified_pitch.sql`。項目自帶的本地服務器會同時運行靜態頁面與 `/api` Functions。

## 已包含

- 匿名 participant UUID 與 6 位短碼
- 首页选择简体中文、English 或繁體中文；开始后锁定，并以该语言生成 AI feedback
- 建立 participant 時隨機分配三種回饋條件
- 單一 pitch 輸入框，以文字引導參與者先說明問題、再提出 solution，並自動保存草稿
- 兩輪提交；第二輪預填第一輪內容
- 兩輪 feedback 後都可查看匿名排行榜；可展开每位参与者的最高分完整 pitch
- AI 依固定 rubric 評分，並按隨機實驗條件產生不同風格的 feedback
- participant 與兩次 submission 以 `participantId` 配對
- 時間、prompt/rubric/model 版本等研究欄位
- localStorage 斷點恢復與本機記錄查看
- Supabase 集中資料記錄、服務端平衡隨機分組與即時排行榜
- 受密碼保護的 `/admin.html` dashboard 與 CSV 匯出
- 資料庫 RLS、服務端 secret、IP hash rate limit 與短暫失敗重試

正式後端設定請看 [`docs/SUPABASE_SETUP.md`](docs/SUPABASE_SETUP.md)。

## 開發安全

- OpenAI 與 Supabase secret 只放在 `.env.local` 或 Vercel 服務端環境變數中。
- 本機目前可以連接指定的 Supabase project；測試提交會真實寫入該資料庫。
- 同一 participant 每輪只有一筆資料；失敗時重試原提交，不會新增一筆用來刷分。
- AI 功能先在本地分支測試，確認後才合併和部署。
