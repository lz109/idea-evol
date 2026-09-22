# Info Day Pitch Lab prototype

一個 mobile-first、零依賴的兩輪 pitch 體驗原型。AI 評分和回饋目前由前端固定規則模擬。

## 本機預覽

```bash
python3 -m http.server 4173
```

然後開啟 `http://localhost:4173`。

## 已包含

- 匿名 participant UUID 與 5 位短碼
- 简体中文、English、繁體中文三种界面语言，可随时切换并保留进度
- 建立 participant 時隨機分配三種回饋條件
- Problem / Solution 兩欄輸入、字數提示、自動保存草稿
- 兩輪提交；第二輪預填第一輪內容
- 第一輪 feedback 後的匿名排行榜，以及跳過第二輪的退出選項
- 固定規則模擬分數、rubric 與不同實驗條件的 feedback
- participant 與兩次 submission 以 `participantId` 配對
- 時間、prompt/rubric/model 版本等研究欄位
- localStorage 斷點恢復、本機記錄查看與 JSON 匯出

## 原型限制

目前資料只在單一裝置的 localStorage，隨機分組也不是跨裝置的 block randomization。正式上線時需要把 session 建立、分組、提交與評分移到後端 API，並將資料寫入資料庫。
