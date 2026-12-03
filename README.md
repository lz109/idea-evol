# Idea Evol · 香港独立部署版

本仓库现使用普通 PostgreSQL 和常驻 Node.js API，准备部署到阿里云香港。它使用全新数据库、域名和密钥，与旧 Supabase/Vercel 站点隔离。

部署、云资源创建和人工交接步骤见 [香港部署指南](docs/ALIYUN_HK_DEPLOYMENT.md)。历史 Supabase 配置文档仅供旧版本参考，不应作为本版本部署步骤。

## 本地运行

```sh
npm ci
# 按 .env.example 创建 .env.local，填本地测试数据库与服务配置。
npm run dev
```

初始化新库使用独立迁移账号：`node --env-file=.env.migration scripts/init-database.js`。仅接受 `idea_evol_hk` 或其下划线后缀的空库，需设置 `CONFIRM_NEW_DATABASE`。

## 验证

- `npm run check`：语法和既有 rubric 检查。
- `npm test`：HTTP 静态资源隔离、请求体限制、认证和代理边界。
- `npm run test:integration`：仅允许 localhost 的 `idea_evol_hk_test` 或其后缀库；需设置 `DATABASE_URL`、`MIGRATION_DATABASE_URL`、`DATABASE_SSL=disable`、`CONFIRM_NEW_DATABASE`。需要预先建空库和 owner/app 角色。测试写入模拟研究数据，不能运行在正式库。

## 保留的研究功能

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
- PostgreSQL 集中資料記錄與服務端平衡隨機分組
- 受密碼保護的 `/admin.html` dashboard 與 CSV 匯出
- 資料庫 RLS 與最小權限帳號、服務端 secret、IP hash rate limit 與提交重試

## 课堂实验版本（2026-12-02）

当前学生入口已切换为 Idea Workshop：V0 → Tell/Ask → V1 → 自由对话 → V2 → 完成。
没有学生计时器；阶段由学生按主持人口头指令推进。问卷、签到和随访在站外。

当前 Node 服务器只暴露 `/api/classroom`；旧 Pitch Challenge 源码和 SQL 留作迁移历史，不是课堂运行路径。**本版本请使用 Node/Docker 部署，不再直接部署原 Vercel 配置**。旧接口文件仍在历史代码中，不能作为课堂接口使用。

本地运行与验证见 [课堂版本运行说明](docs/CLASSROOM_LOCAL_TESTING.md)。
生产容器的 migrate 服务已改用 `scripts/init-classroom.js`，创建独立 `classroom` schema；不修改旧 `public` 实验数据。首次使用需要配置普通应用角色、owner 迁移账号和新库确认名。不要把旧库连接串带入新环境。

### 姓名登记与双入口更新

现在使用 `/tell`、`/ask` 分别发给现场随机分好的两组。学生先填姓名，再进入 V0；无需名单导入。每次课堂配置新的 `CLASSROOM_SESSION_ID`。姓名仅用于后台配对，不自动发送给 AI，教学模式已移除。部署前重跑 `npm run db:classroom` 以增加姓名字段。
