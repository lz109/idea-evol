# Info Day Pitch Lab prototype

一個 mobile-first 的兩輪 pitch 體驗。AI 評分和回饋目前由服務端固定規則模擬。

## 本機預覽

```bash
python3 -m http.server 4173
```

然後開啟 `http://localhost:4173`。

## 已包含

- 匿名 participant UUID 與 6 位短碼
- 简体中文、English、繁體中文三种界面语言，可随时切换并保留进度
- 建立 participant 時隨機分配三種回饋條件
- Problem / Solution 兩欄輸入、字數提示、自動保存草稿
- 兩輪提交；第二輪預填第一輪內容
- 第一輪 feedback 後的匿名排行榜，以及跳過第二輪的退出選項
- 固定規則模擬分數、rubric 與不同實驗條件的 feedback
- participant 與兩次 submission 以 `participantId` 配對
- 時間、prompt/rubric/model 版本等研究欄位
- localStorage 斷點恢復、本機記錄查看與 JSON 匯出
- Supabase 集中資料記錄、服務端平衡隨機分組與即時排行榜
- 受密碼保護的 `/admin.html` dashboard 與 CSV 匯出
- 資料庫 RLS、服務端 secret、IP hash rate limit 與短暫失敗重試

正式後端設定請看 [`docs/SUPABASE_SETUP.md`](docs/SUPABASE_SETUP.md)。

## 原型限制

在 Supabase migration 和 Vercel 環境變數尚未設定前，localhost 會使用本機 fallback；非 localhost 部署会明确报错，不会假装已经保存研究数据。
