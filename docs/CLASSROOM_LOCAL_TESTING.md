# 课堂版本：运行与测试

## 当前入口

- Tell：`http://localhost:3000/tell`
- Ask：`http://localhost:3000/ask`
- 后台：`http://localhost:3000/admin.html`

流程：打开分组链接 → 填写姓名 → V0 → Tell/Ask 干预 → V1 → 自动 AI 回应并进入对话 → V2 → 完成。
现场完成随机分组，再向两组分别发链接。网站按链接确定条件，不再自行随机分组，不需要预先导入名单。首页不提供让学生自行选组的按钮。

姓名必填，建议与问卷填写完全一致。后台显示姓名，研究 JSON 提供 `identity_mapping`（课次、编号、姓名）用于配对。同名学生会有不同编号，不会合并记录；问卷最好同时填写参与者编号。姓名字段不会自动加入 AI 请求或盲评文本。如果学生主动在 idea 正文里写姓名，原文不会自动删改。

统一使用研究流程，已移除教学模式；网站不另行采集同意操作。过去的无同意演示记录保留但不再允许继续，不会转换为研究记录。

同一浏览器标签页保存个人访问令牌，刷新会恢复当前记录。重试注册沿用同一令牌，不会重复创建。已注册者打开另一组入口会提示回到原入口，防止覆盖分组。测试两组请分别使用独立浏览器会话；同名不作为登录凭证。清除浏览器数据或换设备不会凭姓名恢复他人记录。

## 每次上课前

在服务器环境中设置新的 `CLASSROOM_SESSION_ID` 并重启服务。两个路径注册到同一课次，课次冻结模型和协议版本。切换 AI 配置应使用新的课次 ID。旧链接已生成的参与记录保留；旧个人链接首次使用时也必须补填姓名。

当前 `.env.local` 已切换为 `AI_MODE=deepseek`、`deepseek-flash`，并继续使用独立本地 PostgreSQL。Tell、Ask 和两组自由对话的真实 API 测试已通过；不是模拟回复。管理密钥位于该文件的 `ADMIN_EXPORT_TOKEN`，勿提交 Git 或转发。

真实接入需私下填写：

```dotenv
AI_MODE=deepseek
DEEPSEEK_API_KEY=你的密钥
DEEPSEEK_BASE_URL=https://api.deepseek.com
DEEPSEEK_MODEL=你的账户可用并决定冻结的模型
CLASSROOM_SESSION_ID=新的课次编号
```

重启后再进入课堂。没有 OpenAI 回退。生产禁止模拟模式。

## 本地重启

测试数据库在 `/tmp/idea-evol-pg.EYJxOR/data`，端口 55439，库名 `idea_evol_hk_test_classroom`。临时目录可能被系统清理，不能当正式数据存储。

```sh
# 数据库已经运行时无需再次执行
/opt/homebrew/opt/postgresql@14/bin/pg_ctl -D /tmp/idea-evol-pg.EYJxOR/data -l /tmp/idea-evol-pg.EYJxOR/server.log -o '-p 55439 -k /tmp/idea-evol-pg.EYJxOR -h 127.0.0.1' start
npm run dev
```

## 迁移与验证

姓名通过 `ALTER TABLE ... ADD COLUMN IF NOT EXISTS name text` 增量加入，不清空已有数据。部署到阿里云前使用 owner 账号运行：

```sh
# 先设置 MIGRATION_DATABASE_URL、CONFIRM_NEW_DATABASE、APP_DATABASE_ROLE 和 TLS 配置
npm run db:classroom
```

自动检查：

```sh
npm run check
npm test
node --env-file=.env.local tests/classroom-integration.js
```

本次测试覆盖必填姓名、两组入口、重试不重复建档、同名不同编号、刷新恢复、已注册者禁止改组、后台姓名对应表、阶段顺序、版本不可覆盖、导出隔离和 70 人模拟首轮并发。已完成真实 DeepSeek Tell/Ask 及自由对话冒烟测试，尚未完成教室网络和真实供应商并发验收。浏览器工具此前被管理员安全策略检查阻止，页面可视化需在本机浏览器确认。

## 保持的实验规则

无学生计时器，后台记录服务器 UTC 时间；主持人口头控制节奏。Ask 干预改为聊天式逐题提问，每次回答后仅显示下一道问题，最后用一句感谢语结束；V1 提交后才能自由对话；允许零消息；V1/V2 不预填，支持切换到只读历史对话再返回写作。提交版本不可覆盖。问卷、签到、随访仍在外部。

研究与模拟导出分开。盲评文本和配对密钥分别下载。管理员密钥可访问研究全文和姓名，仅供获授权的研究管理人员使用。

当前 AI 生成期间等待请求完成后再切阶段；失败后可放弃待回复消息进入 V2。真实上线前仍需样本试跑和供应商并发测试。

真实接入验证：2026-12-02。协议 classroom-2026-12-03-v3；诊断及首次干预使用 JSON，后续会话使用纯文本并校验长度，非思考模式。正式实验仍应另建课次并进行多样本语义审查。

会话页展示更新：自由对话页面在聊天记录上方显示已保存的 V1，原 V0 消息标为 ORIGINAL IDEA。用户已确认：V1 同时加入后续模型上下文，作为最新 idea。进入自由对话时加入一次；已有会话在下一次发送时补入，刷新不会重复加入。自 2026-12-03 起，V1 提交后自动生成一条条件对应的回复。V0/V1 原始版本保留，事件标记 chatContextVersion=v1-latest-2026-12-02，供研究分析区分改动前后的记录。

Ask 逐题交互更新：后台保留生成的问题组，浏览器不提前取得未展示问题；学生按顺序作答，不再通过下拉框选题。回答不触发额外 AI 评价，仍可按主持人指示未答完就进入 V1。旧会话保留历史记录并从第一道未答题继续；askInteractionVersion 标记为 sequential-2026-12-02。

独立写作回看更新：Tell/Ask 在 V1 和 V2 均可点击 View previous AI conversation，查看真实已发生的消息，再点击 Back to my writing 返回。切换只隐藏写作表单、不销毁草稿；仍自动保存。回看不重新开放对话、不改变阶段、不重置时间，后台记录 review_opened / review_closed。

语言切换：学生页右上角提供 English / 中文，覆盖姓名登记、V0/V1/V2、Ask 聊天、回看、自由对话和完成页的界面文案。偏好保存在本机浏览器；切换不重建表单、不改变实验阶段或覆盖草稿。已有 AI 回复与参与者原始文本不翻译，选择不会改变模型提示词。后台记录 language_changed 事件及所选语言。


## 2026-12-03：V1 自动反馈与条件对应的后续对话

Tell：提交 V1 后自动获得改进建议，随后自由交流。
Ask：提交 V1 后 AI 围绕最新版想法提出问题；可以多句、多问题，学生直接在聊天框回答，后续继续以提问引导。V0 首轮的逐题作答保持原流程。
V2：只显示保存和完成提示，不生成新反馈。

V1 先独立保存，再生成反馈；生成失败停留 chat-ready，可重试。V1 文本不会被重写。反馈消息标记 v1-feedback，记录开始、完成、失败事件及供应商调用信息。重复成功请求不生成第二条反馈。

本地课堂 ID 为 local-deepseek-20261203-v3，正式站点 ID 为 classroom-20261203-v3（已部署，并通过云端真实 DeepSeek 完整流程测试）。历史参与者数据保留；旧场次浏览器刷新后需要重新填写姓名进入新协议。

## 2026-12-03：协议 v4（Tell/Ask 重写）与本地工具

协议 `classroom-2026-12-03-v4` 取代上文的 Tell 模板与 Ask 逐题问卷：Tell 首轮为简短文字建议；Ask 改为真实对话，每次回答都会等待 AI 回应。下次上课必须使用新的 `CLASSROOM_SESSION_ID`。一键本地数据库（`npm run db:local`）、模拟 AI 和真实 DeepSeek 代理评测（`npm run eval:agent`）见 [LOCAL_DEV_AND_TESTING.md](LOCAL_DEV_AND_TESTING.md)。
