# 香港生产部署交接

更新日期：2026-12-03。本文替代早期旧版网站的部署交接；当前使用课堂实验版，不使用旧评分流程或 Supabase RPC 初始化脚本。

## 已部署资源

- 域名：`idea-evol.cloud`。
- ECS：香港，公网 `47.239.68.168`，私网 `172.20.167.79`，Ubuntu 26.04.1，SSH 用户 `root`。
- 网站目录：`/opt/idea-evol`。
- PostgreSQL 数据库：`idea_evol_hk`（不是实例显示名 `idea-evol-hk-db`）。
- RDS 内网地址：`pgm-j6cn966zkm46ieno.pg.cnhk.rds.aliyuncs.com:5432`。
- 运行账号 `idea_evol_app`；迁移账号 `idea_evol_owner`。
- 镜像：`idea-evol-hk:hk-20261203-v3`，由当前本地代码在 ECS 构建。
- 当前课堂 ID：`classroom-20261203-v3`。
- 数据库 TLS：`verify-full`，已验证证书且服务端报告 SSL 连接。
- AI：真实 DeepSeek，沿用本地配置的模型，密钥仅在受保护的环境文件中。

## 已完成验证

- 新数据库原先没有业务表；已通过 `scripts/init-classroom.js` 初始化 `classroom` schema。
- 应用运行账号无超级管理员、建库、建角色或绕过 RLS 权限。
- 从 ECS 测试 Tell 和 Ask：注册、真实 AI 首次回复、Ask 逐题作答、V1、真实 AI 自由对话、V2、完成。
- 草稿恢复、回看反馈、研究数据及盲评导出通过。
- 重建应用容器后，两条已完成测试记录仍在 RDS 中。
- 本次生成的两个 `DEPLOYMENT TEST` 参与者及专用测试场次在验证后清理，正式课堂不保留这些模拟数据。
- 公网 HTTP 80 入口返回 308，跳转对应的 HTTPS 地址。
- Docker 服务已设为开机启动，应用及 Caddy 配置为 `restart: unless-stopped`；尚未实际重启整个 ECS。
- 70 人模拟并发在本地通过；没有做云端 70 人真实 DeepSeek 并发测试。

## 域名与 HTTPS 已验证

2026-12-02：Google 和 Cloudflare 公共 DNS 均返回 `47.239.68.168`。Caddy 已成功取得 Let's Encrypt 正式证书，并启用自动续期。

从公网指定已确认的目标 IP、保持域名及完整 TLS 证书验证，`/tell`、`/ask`、`/admin.html`、`/readyz` 均返回 HTTP 200，TLS 验证结果为 0；未认证的管理 API 返回 401。

本机默认 DNS 解析器当时仍缓存此前的不存在结果，因此普通域名访问可能需要等待本地/运营商 DNS 缓存更新。尚未完成大陆实际网络下的浏览器现场测试。

目标入口：
- `https://idea-evol.cloud/tell`
- `https://idea-evol.cloud/ask`
- `https://idea-evol.cloud/admin.html`

## 配置和管理

本地 `.env.deployment-input` 保存连接参数；`.env.production` 保存运行配置、DeepSeek 密钥及 `ADMIN_EXPORT_TOKEN`；`.env.migration` 保存迁移账号连接信息。它们均被 Git 忽略，请勿分享文件内容或提交到仓库。生产密钥与本地测试管理员密钥独立。

服务器对应文件位于 `/opt/idea-evol`；环境文件权限为 600。CA 公共证书位于 `deploy/secrets/rds-ca.pem`。管理员入口使用 `.env.production` 中的 `ADMIN_EXPORT_TOKEN`。

以下命令在服务器上运行：

```sh
cd /opt/idea-evol
docker compose --env-file deploy/deploy.env -f deploy/compose.yaml ps
docker compose --env-file deploy/deploy.env -f deploy/compose.yaml logs --tail=50 app web
```

DNS 生效后如果要立即重新尝试证书申请，可以重启 web（不要频繁重启以免触发证书服务限流）：

```sh
docker compose --env-file deploy/deploy.env -f deploy/compose.yaml restart web
```

以后修改代码需重新上传、构建镜像并更新容器；当前代码尚有本地未提交修改，不要认为 GitHub 已包含本次部署版本。

每次正式课堂前设置独立的 `CLASSROOM_SESSION_ID` 并重建应用容器，避免前期用户测试与课堂场次混在一起；历史数据不会因此删除。

RDS 自动备份策略和恢复演练尚未通过控制台核验。正式收集课堂数据前应确认备份策略，并完成大陆网络与预期负载验证。旧 Supabase 数据、旧域名和本地测试数据库均未迁入或改动。


## 2026-12-03 更新已部署

V1 提交后自动反馈，协议 classroom-2026-12-03-v3。Tell 给出具体改进建议后自由交流；Ask 提出问题后以对话形式继续引导，不限制每次一句话。V0 首轮和 V2 完成提示保持原规则。

SSH 来源更新后成功部署 hk-20261203-v3，容器健康。云端独立场次验证两组真实 DeepSeek V1 回复、后续对话、草稿恢复、V2 和导出通过。公网 Tell/Ask/readyz 返回 200 且 TLS 验证通过；公网 app.js SHA256 与本地新版一致。

测试场次 deployment-check-20261203-v3 的两条模拟记录在验证后清理，其他研究记录保留。正式课堂 ID 为 classroom-20261203-v3，旧浏览器刷新后会提示重新填写姓名。旧镜像 hk-20261202 及服务器 .env.production.pre-v3、deploy/deploy.env.pre-v3 保留供回滚；这些备份包含敏感配置，不要分享。
