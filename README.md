# 百宝箱 · 微信小程序端（原生）

由 `D:\Code\GitCode` 下的两个仓库移植而来：

| 仓库 | 角色 | 说明 |
| --- | --- | --- |
| `Intelligence` | 后端 | Spring Boot 4.1 / Java 17 / MySQL / JWT（本次新增微信登录接口） |
| `IntelligencePortal` | Web 前端 | React 18 + TS + antd 5（功能基准，未改动） |
| `IntelligenceMini` | **本目录** | 微信小程序（原生 WXML/WXSS/JS，无第三方框架、无 npm 依赖） |

小程序端**不依赖任何 npm 包**，克隆下来直接用微信开发者工具打开即可编译。

---

## 一、快速开始

### 1. 后端地址（`config/index.js`）

```js
module.exports = {
  API_BASE: 'https://<隧道域名>/api',   // 当前由 tunnel.ps1 自动改写
  ...
}
```

- **开发者工具模拟器**：可以直接填局域网地址 `http://192.168.31.215:8080/api`
  （配合「不校验合法域名」），不依赖隧道。
- **真机预览 / 体验版**：必须是公网 HTTPS 地址，跑一次 `deploy/tunnel.ps1` 会自动改写这里
  （原文备份为 `config/index.js.bak`）。

### 2. 导入项目

1. 打开「微信开发者工具」→ 导入项目 → 目录选 `D:\Code\GitCode\IntelligenceMini`
2. AppID 已填好：`wxe31ccd77b45ba881`（`project.config.json`）
3. 本地开发勾选：**详情 → 本地设置 → 不校验合法域名、web-view、TLS 版本以及 HTTPS 证书**

### 3. 微信登录配置（已完成 ✅）

`AppID` / `AppSecret` 已写入后端的环境变量文件（`.env`，已在 `.gitignore` 中，不会进仓库）：

```dotenv
WX_APP_ID=wxe31ccd77b45ba881
WX_APP_SECRET=***   # 见桌面「微信小程序secret.txt」
```

后端 `application.yml` 里是占位：

```yaml
app:
  wx:
    app-id: ${WX_APP_ID:}
    app-secret: ${WX_APP_SECRET:}
```

> **已实测打通**：`POST /api/auth/wx-login` 用假 code 调用，微信官方返回 `invalid code`（errcode 40029）。
> 这说明 AppID/Secret 正确、网络可达、`code2session` 代码无误——只差小程序里 `wx.login()` 给的真 code。

### 4. 公网 HTTPS 隧道

```powershell
powershell -ExecutionPolicy Bypass -File .\deploy\tunnel.ps1
```

脚本会自动挑一种可用方案：

| 模式 | 依赖 | 域名形态 |
| --- | --- | --- |
| `serveo`（默认，免安装） | 系统自带 `ssh` | `https://xxx.serveousercontent.com` |
| `cloudflared` | `cloudflared.exe` 放在 `deploy/` 或 PATH | `https://xxx.trycloudflare.com` |

脚本会：检查后端是否活着 → 起隧道 → 抓取公网 URL → 自动改写 `config/index.js` 的 `API_BASE`
→ 打印需要填到微信后台的域名。

> ⚠️ **serveo 免费隧道约 1 小时会过期，域名会变**，变了要重新配一次 request 合法域名。
> 想要固定域名，见下面第 5 条。

### 5. 配置 request 合法域名（⚠️ 待办：等固定域名）

微信公众平台 → **开发管理 → 开发设置 → 服务器域名 → request 合法域名**，
填入公网域名（带 `https://`，不带端口、不带 `/api`）。

**当前状态**：后台里填的是临时 serveo 域名，那个隧道已过期，所以**真机预览现在还连不上**。
开发者工具模拟器（勾选「不校验合法域名」）不受影响。

要真正跑通真机，需要一个固定域名，二选一：

- **备案域名 + nginx 443 反代**（正式发布必须走这条）
- **Cloudflare Named Tunnel / cpolar 固定域名**（临时但稳定，不用每次重配）

### 6. 账号打通（重要）

小程序首次用「微信一键登录」会**自动新建一个空账号**，和 Web 端的数据不通。
要让两端共用同一份保管箱，在小程序登录页：

1. 切到「账号密码登录」
2. 输入你在 Web 端用的用户名密码
3. **勾选「同时绑定微信」**再登录

绑定成功后，以后微信一键登录进的就是同一个账号。

---

## 二、后端改动（本次新增 / 修复）

### 新增：微信登录

| 接口 | 说明 |
| --- | --- |
| `POST /api/auth/wx-login` | body `{ code }`。code 换 openid；已绑定则直接登录，未绑定则自动建号（系统内首个用户仍是 ADMIN） |
| `POST /api/auth/wx-bind` | body `{ code, username, password }`。校验密码后把微信绑定到**已有账号**，让小程序和 Web 端共用同一份保管箱 |

新增/改动的文件：

```
Intelligence/src/main/java/com/xwq/intelligence/
├── user/WxAuthService.java              新增：code2session + 登录 / 绑定
├── user/dto/WxLoginRequest.java         新增
├── user/dto/WxBindRequest.java          新增
├── user/User.java                       + wx_openid 字段
├── user/UserRepository.java             + findByWxOpenid / existsByWxOpenid
├── user/AuthController.java             + /wx-login、/wx-bind
├── security/SecurityConfig.java         + 两个接口加入 permitAll
└── common/ErrorCode.java                + 1030~1032 微信相关错误码
```

`wx_openid` 字段由 Hibernate `ddl-auto: update` 自动建列，**不需要手工执行 DDL**。

### 修复：保管箱条目更新时密码不能留空

`VaultItemRequest.password` 原来带 `@NotBlank`，导致「只改用户名、密码留空」这类更新请求直接 400。
现在把非空校验下沉到 `VaultItemService.create`，更新时留空表示不修改密码。

> 这个 bug 在 Web 端同样存在，本次一并修好了。

---

## 三、三种联调方式

### A. 本地开发（开发者工具模拟器，最快）

- `config/index.js` 填局域网地址，如 `http://192.168.31.215:8080/api`
- 开发者工具勾选「不校验合法域名」
- ⚠️ **模拟器可以，真机不行**——真机访问不了局域网 IP

### B. 真机预览（内网穿透临时方案）

仓库自带 `deploy/tunnel.ps1`：

```powershell
powershell -ExecutionPolicy Bypass -File .\deploy\tunnel.ps1
```

它会：

1. 启动 `cloudflared tunnel --url http://localhost:8080`
2. 抓取生成的 `https://xxx.trycloudflare.com`
3. 自动改写 `config/index.js` 的 `API_BASE`（原文件备份为 `.bak`）
4. 打印需要填到微信后台的域名

然后在**微信公众平台 → 开发管理 → 开发设置 → 服务器域名 → request 合法域名**里填：

```
xxx.trycloudflare.com
```

> ⚠️ 只填域名，**不带** `https://`、不带端口、不带 `/api`。
> ⚠️ quick tunnel 的域名**每次重启都会变**，变了要重新配一次。要固定域名请用 Cloudflare Named Tunnel 或 cpolar。
> ⚠️ cloudflared.exe 需自行下载后放到 PATH 或 `deploy/` 目录下。

### C. 正式发布

必须换成**已 ICP 备案**的域名，nginx 配 443 反代到后端，再配到 request 合法域名。

---

## 四、功能对照表

| Web 页面 | 小程序页面 | 备注 |
| --- | --- | --- |
| `pages/Login.tsx` | `pages/login/index` | 微信一键登录 + 账号密码登录（可勾选同时绑定微信） |
| `pages/Register.tsx` | `pages/register/index` | 从「我的」页进入 |
| `pages/Profile.tsx` | `pages/mine/index` | 资料、改密码、管理入口、退出登录 |
| `pages/Vault/List.tsx` | `pages/vault/list/index` | 应用筛选 chips、搜索、批量显示密码、卡片列表 |
| `pages/Vault/ItemDetail.tsx` | `pages/vault/detail/index` | 明文显示 / 复制、编辑、删除 |
| `pages/Vault/ItemForm.tsx` | `pages/vault/edit/index` | 新建 / 编辑；密码留空 = 不修改 |
| `pages/Vault/Apps.tsx` | `pages/vault/apps/index` | 应用 CRUD + emoji 图标选择 |
| `pages/Vault/Import.tsx` | `pages/vault/import/index` | 3 步流程：粘贴 → 核对（可逐条编辑）→ 完成 |
| `pages/Vehicle/Vehicles.tsx` | `pages/vehicle/list/index` | 车辆列表；长按可编辑 / 删除 |
| `pages/Vehicle/Detail.tsx` | `pages/vehicle/detail/index` + `pages/vehicle/record/index` | 统计、类别汇总、月度柱状图、费用记录增删改 |
| `pages/Vehicle/Categories.tsx` | `pages/vehicle/categories/index` | 类别 CRUD + 扩展字段（metaSchema）编辑器 |
| `pages/Admin/Users.tsx` | `pages/admin/users/index` | 分页、增删改、解锁 |
| `pages/Admin/Groups.tsx` | `pages/admin/groups/index` | 组 CRUD + 成员增减 |

后端原有的审计底稿模块（审计项目、底稿、重要性、调整分录、LLM 调用）已整体移除，
Web 端本来就没接，小程序也没做，两端均无相关代码残留。

---

## 五、目录结构

```
IntelligenceMini/
├── app.js / app.json / app.wxss        全局入口、路由与 tabBar、全局样式
├── project.config.json                 开发者工具项目配置
├── config/index.js                     后端地址等全局配置
├── utils/
│   ├── request.js                      wx.request 封装（JWT 注入 / 401 / 业务码解包）
│   ├── api.js                          全部后端接口
│   ├── storage.js                      本地存储（替代 localStorage）
│   ├── clipboard.js                    复制 + 延时清空剪贴板
│   └── format.js                       日期 / 金额 / 数字格式化
├── components/
│   ├── empty/                          空状态
│   ├── stat-grid/                      统计数字块
│   └── bar-chart/                      轻量柱状图（纯 view，不依赖 echarts）
├── pages/
│   ├── login/ register/ mine/
│   ├── vault/   list · detail · edit · apps · import
│   ├── vehicle/ list · detail · record · categories
│   └── admin/   users · groups
└── deploy/tunnel.ps1                   内网穿透联调脚本
```

---

## 六、已知限制与注意事项

1. **剪贴板是隐私接口，必须在后台声明（否则复制功能直接失效）**
   `wx.setClipboardData` 属于微信隐私接口。若后台《用户隐私保护指引》没有声明
   「剪贴板」，真机上会报：

   ```
   setClipboardData:fail api scope is not declared in the privacy agreement (errno 112)
   ```

   **必须做的后台配置**（微信公众平台 → 设置 → 服务内容声明 → 用户隐私保护指引
   → 更新 → 增加信息类型 → 勾选「剪贴板」→ 填写使用目的 → 生成并提交审核）。
   声明后约 5 分钟生效。

   代码侧已经做好了兜底：`components/privacy-dialog` 是自定义授权弹窗，
   `app.js` 通过 `wx.onNeedPrivacyAuthorization` 触发它；用户点「同意并继续」后
   会提示「请再点一次复制」——因为 iOS 要求写剪贴板必须发生在用户点击的
   **同步上下文**里，授权弹窗会打断手势链，自动重试在 iOS 上会静默失败。

2. **剪贴板无法可靠自动清空**
   小程序没有官方「清空剪贴板」API，也没有后台静默读取能力。
   `utils/clipboard.js` 里的延时覆盖是尽力而为（会多弹一次系统提示），
   所以提示文案写的是「N 秒后剪贴板会被覆盖」，不承诺一定成功。

3. **图表降级**
   Web 端用 `@ant-design/plots` 的折线图，小程序端改用纯 view 实现的柱状图
   （`components/bar-chart`），统计口径也做了修正：
   Web 端画「月度油耗」时用的是**全期** FUEL 总额除以全期里程，逐月重复同一数值，
   小程序端改为按月画**花费**，数值准确。

4. **文件导入受限**
   Web 端的小熊油耗 CSV 导入（`wx.chooseMessageFile`）只能选「微信会话中的文件」，
   不能选手机本地任意文件。小程序端暂未移植该入口，油耗记录请用「记一笔」录入。

5. **包体 2MB 限制**
   本项目无第三方依赖，体积很小；后续若引入图表库需注意分包。

6. **审核**
   密码保管箱属于敏感功能，**建议先用体验版自用**。
   正式提审需要选择正确类目，个人主体可能受限。

7. **注册入口位置**
   小程序审核不允许把「注册/登录」做成独立引导页，所以注册入口放在「我的」页；
   微信一键登录首次使用会自动建号，实际使用无感知。

7. **WXML 不能调用页面方法**
   页面里所有格式化都在 JS 里预处理成字段（`updatedText`、`confidenceText` 等），
   新增页面时注意这条约束。
