# Idea Evol 香港独立部署

本仓库已改为普通 PostgreSQL + 常驻 Node.js 服务。部署目标是独立香港站点；旧 Supabase 数据、旧域名和旧 Vercel 项目不参与迁移。AI 提示词、模型调用方式和 Azure Speech 保留，外部服务的地域支持和实际网络可用性需要上线前单独验证。不得将仅能打开首页视为上线完成。

## 当前可交付内容

- `api/_database.js`：连接池、验证服务器证书的 TLS、限定数据库函数及管理视图，参数化查询。
- `scripts/init-database.js`：顺序执行 001–018 的业务 SQL，移除 Supabase ACL 和 PostgREST 通知，建立普通 PostgreSQL 权限。
- `database/postgres.sql`：受限会话验证函数、并发重复分组修复。
- `scripts/server.js`：静态资源白名单、完整 query 参数、请求体限制、健康检查、优雅退出。
- `Dockerfile`、`deploy/compose.yaml`、`deploy/Caddyfile`：非 root 应用容器、日志轮转、反向代理、自动 HTTPS。Caddy 替代手动维护 Nginx 证书，应用端口不发布到公网。

初始化必须使用新库，库名为 `idea_evol_hk` 或其下划线后缀。脚本拒绝非空数据库；完成后重复运行只核验安装指纹，不重置数据。后续数据库变更应新增受审查的增量迁移，不能删除安装标记强行重跑。

## 第一个人工步骤：创建独立资源

在阿里云控制台创建以下资源。不要复用旧项目资源或环境变量。

1. **ECS：**中国香港，Ubuntu 24.04 LTS，x86_64。试运行可从 2 vCPU / 4 GiB、40 GiB 系统盘开始；正式并发容量需要压测决定。分配公网 IPv4。按量付费便于测试，购买前核对账单。
2. **网络：**ECS 与 RDS 位于同一香港 VPC。安全组开放公网 TCP 80、443；SSH 22 只允许你的管理 IP。不要开放 3000、5432。
3. **RDS PostgreSQL：**香港，同一 VPC，建议 PostgreSQL 17。新建独立数据库 `idea_evol_hk`。生产数据建议高可用系列并开启自动备份；测试可按预算选择规格，不把测试单机视为高可用部署。
4. **账号：**迁移/对象所有者 `idea_evol_owner`，应用普通账号 `idea_evol_app`，分别设置独立随机密码。迁移账号需能建表、函数、视图、扩展并管理本库授权；应用账号不要授予数据库读写全权限、超级用户、建库、建角色、BYPASSRLS 或其他角色成员资格。应用所需权限由初始化脚本授予。
5. **RDS 连接：**白名单只允许新 ECS 的私网 IP；不需要开数据库公网地址。在 RDS 开启 SSL，保护私网连接地址，并下载 CA 证书。
6. **域名：**选择新域名或独立子域名，添加 A 记录指向新 ECS。若没有 IPv6 配置，不保留指向别处的 AAAA 记录。不要更改旧站域名的记录。

到这里先把新服务器的公网 IP、SSH 用户、SSH 密钥的本地路径、新域名、RDS 私网地址及 PostgreSQL 版本提供给协作者。不要把密码或 API Key 发到聊天中。可在服务器或本地受忽略的环境文件中填写。

阿里云参考：
- [RDS 私网与公网连接](https://help.aliyun.com/zh/rds/apsaradb-rds-for-postgresql/apply-for-or-release-a-public-endpoint-on-apsaradb-rds-for-postgresql-instance-4)
- [RDS SSL 和 CA 证书](https://help.aliyun.com/zh/rds/apsaradb-rds-for-postgresql/configure-ssl-encryption-for-an-apsaradb-rds-for-postgresql-instance)
- [香港托管与 ICP 备案](https://help.aliyun.com/zh/dns/pubz-filing-domain-name-related-faq)

## 数据库账号引导

使用 RDS 管理员在新库中确认对象所有者及授权。不要把运行应用的账号设成数据库所有者。PostgreSQL 14 等旧版本的 public schema 默认权限尤其需要检查。

```sql
-- 仅在新建的 idea_evol_hk 数据库中执行。
ALTER SCHEMA public OWNER TO idea_evol_owner;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
REVOKE ALL ON SCHEMA public FROM idea_evol_app;
-- 初始化脚本随后会授予 USAGE、必要的函数 EXECUTE、管理视图 SELECT。
```

RDS 若不允许变更 schema 所有者，使用具有对应权限的迁移账号，至少由管理员完成上述 REVOKE；脚本会检查应用账号是否仍有 CREATE 权限并拒绝不安全的配置。`pgcrypto` 若不允许由迁移账号安装，可由管理员先在这个空库中安装。

## 获得服务器后继续执行

在新 ECS 安装 Docker Engine 和 Compose 插件，检查 `docker version`、`docker compose version`。将本次修改后的完整仓库上传至 `/opt/idea-evol`；在修改尚未推送前，直接克隆 GitHub 不会包含这些改造。

创建配置文件：

```sh
cd /opt/idea-evol
cp .env.example .env.production
cp deploy/migration.env.example .env.migration
cp deploy/deploy.env.example deploy/deploy.env
chmod 600 .env.production .env.migration deploy/deploy.env
```

填写：

- `.env.production`：新库应用连接串、APP_ORIGIN、新的 ADMIN_EXPORT_TOKEN/IP_HASH_SALT，以及现有 AI 和语音的服务配置。数据库密码在 URL 中需要百分号编码。新生成随机值，不复制旧站的管理员密码或 salt。
- `.env.migration`：仅填迁移账号连接串、CA 文件路径、确认库名，不放 AI 密钥。
- `deploy/deploy.env`：DOMAIN 只填主机名，不带协议或路径；ACME_EMAIL 填证书联系邮箱；APP_VERSION 填发布版本标签。
- 将下载的 RDS **CA 公共证书**保存为 `deploy/secrets/rds-ca.pem`，确保容器 UID 1000 可读；这不是数据库私钥。不要设置 `rejectUnauthorized=false`。
- 若外部服务尚不可用，先完成数据库和网页测试，但不要开放正式参与入口。当前未添加自动切换 AI 模型，避免改变研究条件。

构建、初始化、启动：

```sh
docker compose --env-file deploy/deploy.env -f deploy/compose.yaml build app
docker compose --env-file deploy/deploy.env -f deploy/compose.yaml --profile tools run --rm migrate
docker compose --env-file deploy/deploy.env -f deploy/compose.yaml up -d app web
docker compose --env-file deploy/deploy.env -f deploy/compose.yaml ps
```

迁移容器使用 owner 凭据；应用容器只加载普通账号凭据。Caddy 需要域名解析正确、80/443 可达，以自动申请 HTTPS 证书。`TRUST_PROXY=1` 仅用于本 Compose 网络，不能在开放应用端口的部署中直接使用。

## 验收与正式研究

- `/healthz` 检查进程，`/readyz` 检查数据库连接；它们不代表 AI、语音或完整业务正常。
- 用测试库完成匿名参与、两轮提交、重复提交、反馈分组、问卷保存/恢复、联系方式、管理后台与 CSV。
- AI 真实请求单独验证：模型确实可用、JSON 输出符合结构、延迟及失败重试行为符合预期。香港服务器本身不保证任何供应商的地域支持。
- 大陆电信、联通、移动以及活动现场 Wi-Fi 实测；语音包括普通话、粤语、英语及手机麦克风授权。
- 现场同一公网 IP 的限流当前仍沿用旧逻辑：创建参与者每小时 8 次、提交每小时 12 次。大型校园 NAT/活动场景可能误限流，需要确定活动规模后设计调整，不能将其当作已验证的多人活动容量。
- 测试使用 `idea_evol_hk_staging` 等独立库；正式使用干净的 `idea_evol_hk`，避免测试数据改变平衡分组。不要在含正式数据的库中清空参与者。
- 确认 RDS 自动备份、保留时长，并在另一个测试库演练恢复。

## 发布、回退与边界

部署前保留前一版本镜像和数据库备份。应用回退只能在数据库结构兼容时恢复原镜像；不要用旧站数据库作为回退目标，也不要为回退覆盖新研究数据。不要随意运行 `docker compose down -v`，它会删除 HTTPS 证书状态卷。

当前本地有 PostgreSQL 14 可做真实集成测试；目标 RDS 17 及 Docker 镜像需要在新 ECS 上再次验收。没有云资源凭据时，不声称已部署或已验证大陆可达。所有本地测试只连接隔离临时数据库，不调用旧 Supabase 或付费 AI。
