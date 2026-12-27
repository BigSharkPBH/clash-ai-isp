# clash-ai-isp

面向 **FlClash / Mihomo**（兼容 Clash Verge Rev、并计划支持 iOS Shadowrocket 分流同步）的链式静态住宅代理（ISP）分流覆写脚本（独立无远端依赖版）。

## 核心特性

- **链式静态住宅 IP**：通过机场前置中转连接你的静态住宅代理（`dialer-proxy`），将 OpenAI / Claude / Gemini / Google 账号 / 支付与风控验证等挑 IP 服务稳定锁定在静态住宅 IP 上。
- **智能容灾通道**：日常主力固定一个节点，仅在断线时自动 `fallback` 到延迟最低的美国节点，避免 IP 频繁跳动。
- **Google Play 独立防劈叉**：进程级（`com.android.vending`）+ 全套域名统一分组，修复 `services.googleapis.cn` 误走直连问题。
- **大流量分流不占静态带宽**：YouTube、社交、GitHub、HuggingFace、Docker、海外网盘、流媒体走日常高速代理；国内与常见系统更新走内置 GeoData 直连，**零远端规则集依赖**。
- **DNS 防泄漏**：内置 Fake-IP + 国内/海外分流 DNS + 自动为代理服务器域名绑定国内解析，并拦截 QUIC/STUN/TURN 泄漏。

---

## 支持平台一览

| 平台 | 推荐客户端 | 接入方式 | 自动同步 |
| :--- | :--- | :--- | :---: |
| **Windows / macOS / Android** | **FlClash**（推荐） | 直接通过 URL 导入远程 JS 覆写脚本 | ✅ 原生支持 |
| **Windows / macOS** | Clash Verge Rev | 复制脚本到「全局扩展脚本」保存（原生暂不支持远程 JS URL） | ⚠️ 需手动粘贴或配合本地同步脚本 |
| **iOS (iPhone / iPad)** | **Shadowrocket（小火箭）** | 小火箭不执行 Clash JS 脚本，需使用代理链（代理通过）+ `.sgmodule` / `.conf` 分流规则 | 🔧 规划中（见下方说明） |

---

## 一、快速上手（普通用户，30 秒可用）

**无需配置私有仓，无需 Cloudflare**：

1. 打开本仓库的 [`override.js`](./override.js)，复制全部内容。
2. 修改顶部第 2 部分的 `RESIDENTIAL_PROXIES`，填入你自己的静态住宅代理信息（`server`、`port`、`username`、`password`）：
   ```js
   const RESIDENTIAL_PROXIES = [
       {
           name: '🏠 静态住宅节点',
           server: 'your.isp-proxy.example',
           port: 1080,
           type: 'socks5',
           username: 'YOUR_USERNAME',
           password: 'YOUR_PASSWORD',
           tls: false,
           udp: true
       }
   ];
   ```
3. 在 **FlClash**（覆写 / 脚本）或 **Clash Verge Rev**（订阅页右侧「全局扩展脚本」）中粘贴保存即可生效。

---

## 二、🤖 懒人配置：直接发给 AI 帮你配

如果你不想手动改代码，或者想让 AI 一步步带你搭建多端自动同步，可以直接复制下面这段提示词发给任意 AI 助手：

> 请读取这个 GitHub 仓库的 `override.js` 和 `README.md`：`https://github.com/BigSharkPBH/clash-ai-isp`
>
> 我的需求是：
> 1. 帮我把下面这个静态住宅代理信息填入 `override.js`，生成一份我可以直接粘贴进 FlClash / Clash Verge 的完整脚本（或者一步步教我用 Cloudflare Worker 搭建多端自动同步）。
> 2. 我的代理信息如下：
>    - 协议：socks5（或 http）
>    - 地址：`<填写服务器地址>`
>    - 端口：`<填写端口>`
>    - 用户名：`<填写用户名>`
>    - 密码：`<填写密码>`

---

## 三、进阶：多端自动同步（公开仓 + 私有仓 + Cloudflare Worker）

适合希望在 **Windows / macOS / Android (FlClash)** 多端通过一个 URL 自动同步规则与凭据、彻底告别手动导入文件的用户。

### 架构原理

- **公开仓（`clash-ai-isp`）**：维护单文件核心规则 `override.js`（不含任何密钥，接受社区 PR）。
- **私有仓（`clash-ai-isp-private`）**：只存放一个 `proxies.json` 文件维护你的代理凭据。
- **Cloudflare Worker（绑定你自己的域名）**：校验 URL 中的随机口令后，实时拉取公开仓的 `override.js` 和私有仓的 `proxies.json`，在云端拼装成完整脚本返回给各端客户端。

> 以后改分流规则只需改公开仓；手机上想换代理凭据，直接用 GitHub App 编辑私有仓的 `proxies.json` 提交，各端刷新订阅即可同步！

### 部署步骤（仅需配置一次）

#### 1. 创建私有仓库

在 GitHub 新建一个 **Private（私有）** 仓库（例如 `clash-ai-isp-private`），在根目录新建 `proxies.json`（格式参考本仓库的 [`proxies.example.json`](./proxies.example.json)）。

#### 2. 生成最小权限 GitHub Token

进入 GitHub `Settings` -> `Developer settings` -> `Personal access tokens` -> `Fine-grained tokens` -> `Generate new token`：
- **Repository access**：选择 `Only select repositories`，仅勾选你的私有仓库 `clash-ai-isp-private`。
- **Permissions**：点击 `+ Add permissions`，搜索 **`Contents`** 并勾选，确认权限为 **`Read-only`**。
- 生成后保存这个 Token（`github_pat_...`）。

#### 3. 部署 Cloudflare Worker 并绑定自定义域名

1. 登录 Cloudflare Dashboard，进入 `计算` -> `Workers 和 Pages` -> `创建` -> `创建 Worker`（Hello World 模板），命名为 `clash-ai-isp` 并先点部署。
2. 点击右上角 **`</> 编辑代码`**，清空默认代码，粘贴本仓库 [`worker/worker.js`](./worker/worker.js) 的全部内容并部署。
3. 回到 Worker 详情页 -> **`设置`** -> **`变量和机密`**，添加以下 4 个变量：

| 变量名 | 类型 | 示例值 | 说明 |
| :--- | :--- | :--- | :--- |
| `ACCESS_TOKEN` | **密钥 (Secret)** | `随机24–32位字母数字` | 访问口令（不要带 `/`），防止他人访问 |
| `GITHUB_TOKEN` | **密钥 (Secret)** | `github_pat_xxx...` | 第 2 步生成的私有仓只读 Token |
| `PUBLIC_REPO` | 变量 (Text) | `BigSharkPBH/clash-ai-isp` | 公开仓库地址 |
| `PRIVATE_REPO` | 变量 (Text) | `BigSharkPBH/clash-ai-isp-private` | 私有仓库地址 |

4. 切换到顶部 **`域`** 标签 -> `添加` -> `自定义域`，绑定你在 Cloudflare 的子域名（例如 `clash.yourdomain.com`）。绑定完成后可选关闭默认的 `*.workers.dev`。

#### 4. 在各端客户端填入专属链接

你的专属覆写脚本 URL 为：

```text
https://clash.yourdomain.com/<你的ACCESS_TOKEN>/override.js
```

- **Windows / macOS / Android（FlClash）**：导入机场订阅后，在「脚本 / 覆写」中选择通过 URL 导入上述链接并启用即可。
  > 💡 **小提示**：如果首次导入新域名时提示 `HTTP 502`，先临时关闭 FlClash 代理开关直连导入（或等 1–2 分钟待 DNS 刷新）即可解决。
- **跳过缓存强制刷新**：如需跳过 60 秒边缘缓存立刻拉取最新更改，可在链接末尾加上 `?nocache=1`。

---

## 四、iOS Shadowrocket（小火箭）说明

Shadowrocket 不直接执行 Clash/Mihomo 的 JS 覆写脚本，但可以配合同一套静态住宅节点实现相同效果：
1. 在小火箭中手动添加静态住宅 Socks5 节点，点击节点右侧 `i` -> **「代理通过」** 选择你的高速机场节点（构成链式代理）。
2. 分流规则可通过远程 **模块（`.sgmodule`）** 或 **配置文件（`.conf`）** 导入，将 AI / Google 等挑 IP 域名指向该静态住宅节点，大流量走 `PROXY`，国内走 `DIRECT`。

---

## 五、本地测试构建（可选）

如果你想在本地直接合并公开脚本与私有 `proxies.json` 进行测试：

```bash
node scripts/build-private.mjs ../clash-ai-isp-private/proxies.json dist/override.private.js
```

`dist/` 和 `proxies.json` 均已加入 `.gitignore`，不会误提交到公开仓库。

---

## 六、欢迎贡献（PR 指南）

欢迎提交 Pull Request 共同完善分流规则！
- 新增 AI / 风控 / 支付等需要静态住宅 IP 的域名：添加到 `override.js` 的 `staticIpDomains`。
- 新增海外下载源 / 流媒体 / 社交 / 面板等大流量域名：添加到 `highSpeedDomains`。
- 新增 Google Play 相关域名：添加到 `googlePlayDomains`。
- 新增国内或系统直连规则：添加到 `directRules`。
- 提交 PR 时请勿修改 `RESIDENTIAL_PROXIES` 中的占位符示例。
