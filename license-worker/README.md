# 焦大建模授权服务（Cloudflare Workers + D1）

此服务为焦大建模提供联网卡密校验。创始人卡密通过 Worker Secret `FOUNDER_CODE` 保存，不写入 APK、HTML 或 Git 仓库。普通卡密仅以 SHA-256 哈希存储。

## API
- `POST /activate`：正文 `{"code":"卡密"}`，返回会话 token 与角色。
- `POST /verify`：请求头 `Authorization: Bearer <token>`，校验会话及卡密状态。
- `POST /admin/create`：创始人会话调用，正文 `{"count":5,"days":7}`，返回一次性显示的测试卡密。
- `POST /admin/revoke`：创始人会话调用，正文 `{"code":"测试卡密"}`，撤销卡密。

## 部署步骤
1. 安装 Wrangler 并登录 Cloudflare。
2. 在 Cloudflare 创建 D1 数据库 `jiaoda-license`，把数据库 ID 写入 `wrangler.toml`。
3. 执行 `npx wrangler d1 migrations apply jiaoda-license --remote`。
4. 设置创始人卡密：`npx wrangler secret put FOUNDER_CODE`。在命令提示中输入你单独保存的创始人永久卡密。不要把它发到聊天、源码或 GitHub。
5. 执行 `npx wrangler deploy`，记录 Worker URL。
6. 将 Worker URL 配置到 APK 授权页面的 API 地址后，重新构建 APK。

## 重要说明
- 目前此仓库只提交授权服务端代码和数据库结构；尚未部署到你的 Cloudflare 账户，也没有可用的线上 API URL。
- 在 API URL 配置并部署之前，不能声称 APK 已经完成联网授权。
- 创始人卡密永久有效；普通测试卡密可设定有效天数并可撤销。
- 会话最长 30 天，启动时应重新调用 /verify；服务端不可用时授权入口应保持锁定。
- 建议后续为 Worker 配置固定的允许来源、速率限制和审计日志。
