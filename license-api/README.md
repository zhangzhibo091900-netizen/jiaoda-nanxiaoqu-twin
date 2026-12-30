# 焦大建模 Render 授权 API

## 当前状态
本目录是可部署的 Node.js API。Render 免费 Web Service 可运行服务；数据库建议使用 Neon 的免费 PostgreSQL，数据不会随 Render 服务休眠/重启而丢失。

## 部署
1. 在 Neon 创建 PostgreSQL 项目，复制连接串（包含 SSL）。
2. 登录 Render，选择 New -> Blueprint，连接 GitHub 仓库 `zhangzhibo091900-netizen/jiaoda-nanxiaoqu-twin`。
3. Render 读取仓库根目录 `render.yaml`，创建 `jiaoda-license-api` 服务。
4. 在 Render 服务 Environment 中填入：
   - `DATABASE_URL`：Neon PostgreSQL 连接串
   - `FOUNDER_CODE`：你自己的创始人永久卡密（设置为 Secret；不要提交到 GitHub）
5. 部署完成后访问 `https://你的服务名.onrender.com/health`，应返回 `{"ok":true,"service":"jiaoda-license"}`。

## API
- POST /activate `{"code":"卡密"}`
- POST /verify，Authorization: Bearer token
- POST /admin/create，创始人 token，`{"count":10,"days":7}`
- POST /admin/revoke，创始人 token，`{"code":"JD-..."}`

创始人卡密只保存在 Render 环境变量中；数据库只存普通卡密 SHA-256 哈希。服务端不提供查看已有卡密功能，生成后只显示一次。
