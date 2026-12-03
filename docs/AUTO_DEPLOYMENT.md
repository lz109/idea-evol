# GitHub Actions → 阿里云自动部署

流程：推送 main → Actions 测试（单元、独立 PostgreSQL 集成、Docker 构建）→ ECS 约每两分钟检查该工作流 test job → 仅拉取通过测试的最新 main → 构建、增量迁移、切换容器 → Actions 验证线上 readyz 的提交 SHA。

采用服务器主动拉取，不需要给 GitHub runner 开放 SSH，不上传生产密钥，也不在生产机器安装通用 Actions runner。当前实现读取公开仓库 lz109/idea-evol；仓库若改为私有，需另行配置只读凭据。没有自动运行付费的真实 DeepSeek 测试。

## 初始化状态

工作流：`.github/workflows/deploy.yml`。仓库变量 `ALIYUN_AUTO_DEPLOY=true` 才启用 Actions 的线上验收 job；只有服务器端 timer 安装并启动后，才会实际自动部署。变量控制验收 job，不是停止 ECS 部署的开关。

服务器组件：
- `/opt/idea-evol-deployer/pull-deploy.py`：固定安装的部署程序，后续修改这个程序或 systemd 配置需由管理员更新安装，不由每次发布自动覆盖。
- `/opt/idea-evol-deployer/current`：指向当前成功发布目录；初次发布从旧目录 `/opt/idea-evol` 复制环境配置。
- `/opt/idea-evol-releases/<完整提交SHA>`：各版本代码与受保护的环境配置。
- `/opt/idea-evol-deployer/state.json`：已部署版本及失败重试标记。
- `idea-evol-deploy.service` 和 `idea-evol-deploy.timer`：systemd 部署服务和定时检查。

生产 `.env.production`、`.env.migration`、CA 和证书邮箱配置沿用服务器文件，不从 GitHub 读取真实密码。不把本地 .env 上传当作日常部署步骤。Docker 镜像标签与 readyz 的 deploymentSha 对应 Git 提交。

## 使用

提交并推送 main 后，在 GitHub → Actions → Test and deploy to Aliyun 查看结果。PR 仅运行测试。新推送可取消旧的 Actions 运行；服务器构建前后均检查是否仍为最新 main，过期提交不会主动切换。

首次发布会构建镜像；后续通常利用缓存。测试完成后启动部署最多需等约两分钟，再加构建时间。Actions 的线上验收最长等待约 15 分钟；定时器或网络故障会使验收失败，不会误报成功。

若失败，查看：

```sh
sudo systemctl status idea-evol-deploy.timer
sudo journalctl -u idea-evol-deploy.service -n 100 --no-pager
```

修复问题后在 GitHub 重新运行整个工作流（Re-run all jobs）。部署器会识别新的 run attempt。失败的应用切换会尝试恢复上一版本；数据库迁移不自动逆转，因此迁移必须保持向后兼容、采用增量方式。

仅修改界面或普通代码时沿用课堂 ID。修改 `_classroom-ai.js` 中 PROMPT_VERSION 时，自动启用 `classroom-<提交SHA前12位>`，旧记录保留。不要在正式课堂进行中修改实验协议。

暂停自动部署：

```sh
sudo systemctl stop idea-evol-deploy.timer
```

该命令不会终止已经运行的发布。恢复用 `sudo systemctl start idea-evol-deploy.timer`。旧镜像和发布目录保留供回滚；应定期检查磁盘空间，保留所需版本后再清理。

GitHub 工作流成功意味着测试及（启用后）线上版本、数据库健康验证通过，不等于已完成大陆现场网络或真实 DeepSeek 并发验收。
