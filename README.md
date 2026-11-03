# Info Day Pitch Lab prototype

一個 mobile-first 的兩輪 pitch 體驗。評分和回饋由服務端 OpenAI API 產生。

## 本機預覽

```bash
npm install
npm run dev
```

然後開啟 `http://localhost:3000`。本機 AI 聯調需要先配置 `.env.local`，並在 Supabase 依檔名順序執行 migrations；學生課堂版本還需要執行 `019_student_class_profile.sql`、`020_idea_baseline_survey.sql` 和 `021_motivational_display_scores.sql`。項目自帶的本地服務器會同時運行靜態頁面與 `/api` Functions。

语音输入采用 Azure Speech 香港 `eastasia` 区域实时转写。启用步骤见 [`docs/AZURE_SPEECH_SETUP.md`](docs/AZURE_SPEECH_SETUP.md)。

## 已包含

- 匿名 participant UUID 與 6 位短碼
- 首页选择简体中文、English 或繁體中文；开始后锁定，并以该语言生成 Feedback
- Version 0 評分完成後，由服務端立即平衡分配至 `inquiry` 或 `conclusion`
- 單一 pitch 輸入框，以文字引導參與者先說明問題、再提出 solution，並自動保存草稿
- 可选择普通话、粤语、繁体国语或英语；Azure Speech 会把文字实时显示在输入框，停止后由参与者检查和修改
- 以內容無關的開放式提示收集最多 500 字的 Pitch，不設最低字數
- 兩輪提交；第二輪預填第一輪內容
- Round 1 同頁顯示總分和實驗組對應的文字 Feedback，不向參與者顯示具體評分維度
- 選擇修改時進入 Round 2，顯示新分數及相對 Round 1 的分數變化；選擇保留時以 V0 作為最終版本
- 最終版本確定後、最終成績頁顯示前，兩組均完成相同的 5 題 Feedback perception 問卷；部分答案可在重新整理後恢復
- 參與者的 idea 不會在公開頁面展示；完整記錄僅供受權研究團隊透過管理員匯出查看
- AI 使用基於 Dean et al. (2006) 情境化改編的 Novelty、Workability、Relevance、Specificity 四維 rubric；它是 adapted research rubric，不是已驗證的 AI 量表
- 評分與 Feedback 由兩個互不接收實驗組別或歷史 Feedback 的請求分開生成；Inquiry/Conclusion 仍針對相同問題並保持相同順序
- 參與者只看到精確總分和文字 Feedback；四維等級與理由僅保存在研究資料和管理員匯出中
- participant 與兩次 submission 以 `participantId` 配對
- 建立匿名體驗前自報是否首次參加；答案用於辨識可能的重複參與，不限制提交或改變實驗分組
- 時間、prompt/rubric/model 版本等研究欄位
- localStorage 斷點恢復與本機記錄查看
- Supabase 集中資料記錄與服務端平衡隨機分組
- 受密碼保護的 `/admin.html` dashboard 與 CSV 匯出
- 資料庫 RLS、服務端 secret、IP hash rate limit 與短暫失敗重試

正式後端設定請看 [`docs/SUPABASE_SETUP.md`](docs/SUPABASE_SETUP.md)。

## 開發安全

- OpenAI 與 Supabase secret 只放在 `.env.local` 或 Vercel 服務端環境變數中。
- 本機目前可以連接指定的 Supabase project；測試提交會真實寫入該資料庫。
- 同一 participant 每輪只有一筆資料；失敗時重試原提交，不會新增一筆用來刷分。
- AI 功能先在本地分支測試，確認後才合併和部署。
