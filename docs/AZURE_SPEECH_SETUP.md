# Azure Speech 实时转写配置

网页使用 Azure Speech 的香港 `eastasia` 区域进行实时语音转文字。浏览器只取得短期授权令牌，不会取得 Azure Speech key。

## 1. 创建 Speech resource

1. 登录 [Azure Portal](https://portal.azure.com/)。
2. 搜索并创建 **Speech service** 或 **Azure AI services Speech** resource。
3. Region 选择 **East Asia**（代码为 `eastasia`，物理位置为香港）。
4. 本地单人测试可选择 **Free F0**；正式活动多人同时使用应选择 **Standard S0**。F0 只允许一个实时并发连接。
5. 创建完成后，打开 **Keys and Endpoint**，复制其中一个 Key。

## 2. 配置本地环境变量

在 `.env.local` 加入：

```dotenv
AZURE_SPEECH_KEY=your-speech-resource-key
AZURE_SPEECH_REGION=eastasia
```

不要把真实 key 写入 `.env.example`、浏览器代码或提交到 GitHub。修改环境变量后重新运行：

```bash
npm run dev
```

## 3. 本地测试

1. 使用 `http://localhost:3000` 打开应用；localhost 可以获得浏览器麦克风权限。
2. 建立匿名体验并进入 idea 输入页。
3. 选择普通话、粤语、国语（繁体）或 English。
4. 点击“开始语音输入”并允许麦克风权限。
5. 讲话时文字应实时显示在 idea 输入框。
6. 点击停止后检查并手动修改文字，再正常提交。

如果浏览器拒绝麦克风，请在地址栏的网站权限中重新允许。线上网页必须使用 HTTPS；Vercel 默认满足该要求。

## 4. 配置 Vercel

在 Vercel → Project Settings → Environment Variables 添加：

```dotenv
AZURE_SPEECH_KEY=...
AZURE_SPEECH_REGION=eastasia
```

至少应用到 Production；如果需要 Preview 测试，也应用到 Preview。保存后重新部署。

## 安全与数据流

- `AZURE_SPEECH_KEY` 只由 `/api/speech-token` 在服务器端读取；
- 参与者必须持有有效的匿名 session 才能取得短期 Azure token；
- token 请求受现有 IP rate limit 保护；
- 浏览器使用短期 token 直接连接 Azure Speech，不经过 Supabase，也不上传到 S3；
- 应用不保存录音文件；只在参与者最终点击提交后保存其编辑后的 idea；
- 单次语音输入最长 90 秒，转写期间不可编辑，停止后恢复编辑；
- 本地打包的 Azure Speech Browser SDK 位于 `vendor/azure-speech-sdk.js`，版本由 `package.json` 中的依赖锁定。
