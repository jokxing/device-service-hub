# Next.js 设备服务门户

## 当前交付范围

`apps/portal` 使用 Next.js 16 App Router、React、TypeScript、Ant Design 和 CSS Modules。当前提供登录、授权设备列表、动态设备详情、文字报修、本人分页记录与详情、维修完成确认、退出及加载/错误/未找到页面；共用现有 NestJS API 和 PostgreSQL，不增加业务后端或数据库访问层。

门户只对报修用户开放。管理员与维修人员继续使用 React 后台；门户已贯通最小文字业务闭环，图片上传、退回和重新打开尚未接入。现有 React 用户入口保留为回归基线。设备仍为虚构样例，接口和数据库会话是真实实现，没有硬件通信。

需报价工单的本人详情支持报价查看、指定版本确认、拒绝原因提交与服务订单快照。维修员发布新版后，门户展示当前版供重新决定，并只读回看历史版及拒绝原因。本人可取消待开工订单，关联工单同时结束，保留原报价、金额快照与取消记录。决定由 NestJS 原子完成，个人数据 no-store，订单不代表付款；门户已只读展示维修中状态、开工人与时间，开工后不能直接取消；已接通本人对报价型维修结果的完成确认，订单与工单同时完成；真实支付尚未开放，见 [维修报价与订单](QUOTES.md)。拒绝交互与状态回看执行 `verify:quote-rejections` 和 `verify:portal-quote-rejections`；新版展示、旧决定冲突和第 3 版订单验证使用 `verify:quote-revisions-ui`，不增加第二套业务后端。

新增 `features/quotes` 的服务端查询、确认交互与转发，以及 `features/orders` 的订单快照查询/展示和取消表单；`app/api/tickets/[id]/quote/accept/route.ts`、`app/api/orders/[id]/cancel/route.ts` 只组装转发。报修、完成确认、报价决定及订单取消共用 `features/auth/server/commands.ts` 的 `reporterPost`，保留调用方原 UUID 与版本，不跨应用导入后台 Hook 或绕过 NestJS。报价及订单条目展示在门户内部复用 `QuoteItems`。取消入口纯规则 canCancelOrder 与 RN 共用 contracts/order-rules；取消窗口由订单 ID/工单版本标识，关闭重读实际状态，同原因重试复用原意图。验证使用 `verify:order-cancellations` 与 `verify:portal-order-cancellations`。

报价型结果及完成确认复用原确认交互和转发，订单按服务端实际状态展示，不将维修完成表述为付款。履约增量执行 `verify:order-fulfillment`、`verify:order-fulfillment-ui` 和原确认回归。

相关增量执行 `verify:orders`、`verify:portal-quotes`，并回归 `verify:portal`、`verify:portal-tickets` 和 `verify:portal-confirmations`；共享种子账号套件串行运行。

订单列表 /orders 和独立详情 /orders/[id] 已接入，只读取本人数据；列表为 PageHeader/ContentCard、状态色标卡片与服务端分页筛选；详情 OrderSnapshot 使用信息格/报价条目面板/金额与状态说明，并复用 TicketDetails 与支付区（保留测试环境标记）。原维修操作通过关联报修入口完成。筛选/页码保存在 URL，越界重定向保留筛选；共享 RecordPagination 与原报修页共用。订单查询和会话配置仍留 server-only，执行 verify:order-queries、verify:order-queries-ui 及原门户回归。

独立订单详情已增加 features/payments 的本地模拟支付单入口。Server Components 通过 reporterGet 读取本人记录，Client Component 使用原 MutationModal/useApiMutation 创建；app/api/orders/[id]/payments 只调用 reporterPost。仅待开工订单可创建，金额来自 NestJS 订单快照；创建不代表付款，不接真实渠道。关闭/成功重读当前 URL，保留订单列表筛选上下文。验证使用 verify:mock-payments、verify:mock-payments-ui。

## 目录职责

### 支付宝沙箱入口

本人独立订单详情增加支付宝沙箱区域，保留本地模拟支付，两者不能在同一订单上同时存在未关闭或成功记录。`AlipaySandboxPayments` 负责服务端记录展示，`AlipaySandboxActions` 使用原 MutationModal/useApiMutation；业务路径集中在 payments/api.ts，server/alipay-sandbox.ts 复用 reporterGet/reporterPost。仅固定官方沙箱收银台地址允许客户端跳转，私钥不进入门户、浏览器或共享契约。

用户确认后，NestJS 从订单快照读取金额、保存独立沙箱记录并签发电脑网站支付收银台 URL。用户返回订单后自动读取服务端支付记录，手动渠道查单作为补充；不以跳转、返回参数、按钮或客户端成功提示更新支付状态。当前采用电脑网站支付产品，手机窄屏只验证门户布局，不代表手机网站支付或 RN SDK 已接入。下单签名包含固定本地门户 return_url。收银台返回先经过公开的 /payments/alipay-return 页面，再由浏览器同源导航到原订单，保持 SameSite=Strict Cookie 边界；返回页只携带 paymentReturn=alipay 展示标记，不接受渠道返回状态作为支付依据。AlipaySandboxReturnStatus 每 3 秒通过 router.refresh 读取经过本人鉴权、no-store 的服务端记录，最多自动读取 10 次，已支付或已关闭即停止；等待时显示确认中，超过次数提供刷新记录及原手动渠道查单入口，不自动调用支付写命令。组件离页清理定时器，切换订单重置等待次数。NestJS 已提供验签通知入口，实际沙箱公网通知验收证据见 QUOTES.md。门户刷新读取服务端实际结果，最近核验时间涵盖查单和通知。旧收银台链接不会自动获得新增的返回地址。

沙箱待核实记录阻止开工、取消和本地模拟支付；验签查单成功后允许原开工流程，已成功沙箱单不能直接取消，未开工订单的已支付沙箱单可申请全额退款并查询，管理员在 React 独立订单详情执行；申请后暂停开工，成功核验后结束订单/工单，原支付事实保留。原因表单复用 RequestRefundAction，模拟与沙箱请求分开。本人可通过“关闭沙箱支付”确认关单，服务端先查单、调用渠道关闭、再查单核对；结果不明保留待核实，若已付款则保留成功。显式查单发现截止后仍待付款时走同一关单流程；交易尚未创建且原链接有效时不能提前本地关闭。支付核实关闭后可回关联报修取消订单，关单本身不取消维修。过期必须核对渠道结果，不能凭本地时钟将已支付交易关闭。校验、迁移及证据见 QUOTES.md。

```text
apps/portal/
├─ next.config.ts
├─ .env.example
└─ src/
   ├─ app/
   │  ├─ layout.tsx、providers.tsx、globals.css
   │  ├─ login/page.tsx
   │  ├─ (service)/layout.tsx
   │  ├─ (service)/devices/page.tsx
   │  ├─ (service)/devices/[id]/page.tsx
   │  ├─ (service)/devices/[id]/repair/page.tsx
   │  ├─ (service)/devices/loading.tsx
   │  ├─ (service)/tickets/page.tsx、loading.tsx
   │  ├─ (service)/tickets/[id]/page.tsx
   │  ├─ api/auth/login/route.ts
   │  ├─ api/auth/logout/route.ts
   │  ├─ api/tickets/route.ts
   │  ├─ api/tickets/[id]/confirm/route.ts
   │  └─ error.tsx、not-found.tsx
   ├─ features/auth/
   │  ├─ api.ts（客户端登录与退出请求）
   │  ├─ components/（登录表单与退出按钮）
   │  └─ server/（会话读取与登录/退出适配）
   ├─ features/devices/
   │  ├─ components/（设备卡片与状态）
   │  └─ server/queries.ts
   ├─ features/tickets/
   │  ├─ api.ts（客户端报修与完成确认请求）
   │  ├─ components/（报修表单、记录卡片、详情、状态标签、确认操作与弹窗）
   │  ├─ server/（本人查询与提交适配）
   │  └─ constants.ts、types.ts、rules.ts、tickets.module.css
   ├─ features/quotes/
   │  ├─ api.ts（客户端报价确认请求）
   │  ├─ components/、server/（报价展示、确认与服务端适配）
   │  └─ types.ts、rules.ts、quotes.module.css
   ├─ features/orders/
   │  ├─ api.ts、rules.ts、constants.ts、types.ts（取消请求、入口规则与类型）
   │  └─ components/、server/（订单快照、取消表单、查询与转发）
   └─ shared/
      ├─ components/（PortalServiceChrome、PageHeader、ContentCard、门户导航与布局样式）
      ├─ api/、hooks/（客户端请求与提交生命周期）
      ├─ utils/（日期与页码）
      └─ server/（内部请求、Cookie 配置与来源/JSON 检查）
```

页面只组合业务组件。`shared/server` 使用 `server-only`，不依赖业务模块；业务权限仍由 NestJS 决定。共享接口类型来自 `packages/contracts`，不跨工作区导入 Vite 页面、React Router、DOM 工具或身份上下文。

客户端业务请求集中在对应 `features/auth/api.ts`、`features/tickets/api.ts` 和 `features/quotes/api.ts`，统一维护门户接口路径、参数及返回类型，动态 ID 在该层编码。组件调用具名业务函数，继续负责表单、提交编号、版本与导航；`shared/api/http.ts` 只处理通用传输，不生成请求编号或自动重试。服务端查询与 NestJS 转发仍留在各模块 `server/`，内部地址和 Cookie 配置不进入客户端模块。

## 渲染、会话与缓存

- 设备列表、详情和用户身份由 Server Components 读取，授权内容出现在服务端 HTML 中。登录表单、退出按钮和错误重试为 Client Components；Ant Design 通过 Registry 注入服务端首屏样式。
- 现有 API Cookie `dsh_session` 的 Path 为 `/api`。门户使用独立名称 `dsh_portal_session`、Path `/`，值对应同一套 NestJS 数据库会话机制，不创建第二套身份库；后台 Cookie 的名称和路径不变，两种入口独立登录。
- 登录 Route Handler 检查准确的门户 Origin、JSON 类型和内容大小，再调用 NestJS 登录。成功后将后端会话设置为门户 HttpOnly、SameSite=Strict Cookie；令牌不写入浏览器存储、JSON 或 HTML。HTTPS 门户设置 Secure，本地 HTTP 验证不设置 Secure。
- 服务端只将门户会话转换为 NestJS 所需 Cookie。没有任意目标 URL、通用 API 代理或把浏览器全部 Cookie 转发到内部服务的逻辑。
- NestJS 继续检查写请求 Origin。默认配置仅增加准确的本地门户来源；根环境已有 `WEB_ORIGINS` 时也需显式加入门户来源，不能使用通配或关闭 Guard。
- 个人页面使用动态渲染，内部 fetch 显式 `cache: "no-store"`，认证响应也设置 no-store。React `cache` 只在一次服务端渲染内合并用户读取，不跨请求保存用户数据。
- 登录/退出成功后整页替换导航，清除客户端 Router 状态。退出必须先撤销后端会话，再清除门户 Cookie；失败保留反馈供重试，不声称已退出。
- NestJS 校验设备授权与账号状态；未登录或会话过期跳转登录。不存在和无权访问设备共用未找到页面。App Router 流式响应可能先发出 200，再以 not-found 标记呈现错误；不能仅靠流式页面的状态码判定授权成功。
- 非报修角色登录门户被拒绝，并撤销刚创建的会话。服务端查询还会核对角色，不能只通过隐藏按钮限制入口。

## 文字报修与本人记录

链路：**设备详情 → 发起报修 → 提交 → 管理后台分派与维修处理 → 本人详情确认完成 → 本人列表回看**。

| 门户入口 | 职责 |
| --- | --- |
| `/devices` | 服务端授权设备列表；公共壳 + PageHeader/ContentCard，卡片展示编号、启用状态、类别与位置；刷新调用 `router.refresh` |
| `/devices/[id]` | 服务端授权设备详情；PageHeader 返回、ContentCard + detailGrid 展示类别/型号/位置/状态，启用时可“发起报修” |
| `/devices/[id]/repair` | 服务端读取授权设备；PageHeader + ContentCard 展示设备摘要与文字报修表单，停用时仅提示不可提交 |
| POST `/api/tickets` | 检查来源与会话，仅转交已有 NestJS 创建接口，不生成新提交编号、不添加报修人或状态 |
| `/tickets` | 服务端本人记录与 URL 分页；PageHeader/ContentCard、双列卡片与状态色点、手机单列；非法页码回退、超出末页重定向 |
| `/tickets/[id]` | 服务端本人详情；ContentCard + detailGrid、优先级/状态色标、问题与处理说明面板；报价/历史报价/订单快照与确认动作挂接本页，报价状态色标与卡片壳对齐 |
| POST `/api/tickets/[id]/confirm` | 转交既有确认命令，保留 requestId、expectedVersion 和服务端状态码 |

- `RepairForm` 只管理输入、内容归一化和当前提交意图。标题 60 字符、描述 500 字符，优先级为普通/紧急；与既有接口约束一致，后端 DTO 仍负责运行时校验。
- `clientPost` 和门户自己的 `useApiMutation` 共用于登录、退出与报修，统一提交中状态、同步防重复进入、15 秒超时、卸载取消与错误反馈。业务提交编号留在表单，不在共享 Hook 或 Route Handler 生成。
- 同一规范化内容在当前表单中保留 UUID，响应丢失后重试沿用；修改内容生成新编号。转发保留首次创建 201、重放 200 和业务错误状态。服务端继续执行用户归属、设备授权/启用校验、唯一约束和事务，见 [TEXT_REPAIR.md](TEXT_REPAIR.md)。
- 没有自动重试写请求。请求取消不代表数据库回滚；刷新或重新打开表单会丢失原提交意图，结果不明时先查看本人记录。本轮不增加持久草稿、离线同步或附件。
- 创建成功整页替换至本人详情，避免沿用提交前的 Router 数据；提交时会话失效整页转至登录。本人记录查询不依赖设备当前授权，因此撤销设备授权不影响已有本人报修回看。
- `features/auth/server/resources.ts` 组合身份与资源异常处理，供设备/工单读取使用；`shared/server/request.ts` 供登录/报修校验来源与 JSON。权限规则不移入通用传输层。
- `PageHeader` 共用 eyebrow 标题、蓝色句点与返回按钮；返回文案保持 `← {label}`。列表页可只传标题说明。
- `(service)/layout` 通过 Server Component 读取报修用户，再交给客户端 `PortalServiceChrome` 组装侧栏、顶栏与窄屏抽屉；主内容仍为传入的 Server Components，不把整页改为客户端请求。
- 桌面固定侧栏提供品牌区、用户门户导航（我的设备 / 我的报修 / 我的订单）、环境标记与姓名；顶栏显示面包屑、门户标记与“退出登录”。窄屏隐藏侧栏，用“打开门户导航”抽屉进入相同链接，退出按钮保留在顶栏。
- 导航为门户内实现的 Next Link，不跨应用导入 Web 布局或 CSS；`aria-label="门户导航"` 与链接文案保持不变。设备详情/报修归属“我的设备”，本人记录/详情归属“我的报修”，订单列表/详情归属“我的订单”。

## 报修用户确认完成

- 本人详情仍由 Server Components 读取。仅 `TicketActions` 和确认弹窗为客户端交互，传入确认所需的公开字段，不把整页改为客户端请求。
- `canConfirmTicket` 统一入口展示条件：待确认、有处理结果、没有已有确认记录；权限与真实状态仍由 NestJS 独立校验，不信任前端按钮。
- Ant Design 确认框展示原维修说明和验收含义；取消不提交。提交中禁止关闭图标、遮罩、Esc、取消与重复点击，使用本应用 `MutationModal` 和 `useApiMutation`。
- 当前弹窗固定一个提交编号和原版本，响应丢失后重试沿用。门户转发层不生成编号、不覆盖版本、不自动重试，首次成功及同意图重放均保留 NestJS 的 201 语义。
- 确认成功整页读取当前详情，显示已完成、确认人与时间；列表查询同一条记录。冲突时保留弹窗提示，可取消并点击“刷新进度”核对，不覆盖他人已完成的操作。
- 详情路由和版本作为动作组件的 key；换对象、刷新或账号变化会清理旧弹窗。提交时 401 返回登录页。关闭重开会产生新意图，若先前结果不明应先刷新；取消请求不代表数据库回滚。
- 服务端校验报修人归属、版本、待确认状态和结果存在性，状态与确认记录在原事务中写入。终结状态不能撤销或重开，设备授权变化也不撤销本人历史确认权。完整规则见 [TICKET_CONFIRMATION.md](TICKET_CONFIRMATION.md)。
- 本轮只增加门户适配与界面，未修改 NestJS 业务、共享契约、数据库模型或迁移。

实现依据：[Next.js Cookie API](https://nextjs.org/docs/app/api-reference/functions/cookies)、[认证与授权边界](https://nextjs.org/docs/app/guides/authentication)、[fetch 缓存](https://nextjs.org/docs/app/api-reference/functions/fetch)。

## 本地运行

使用仓库根锁文件和 npm workspaces，不在门户单独生成锁文件。

1. 按 [API_SETUP.md](API_SETUP.md) 准备数据库与现有 API。保留原 `WEB_ORIGINS`，增加 `http://127.0.0.1:3000`，配置修改后重启 API。
2. 门户默认内部 API 为 `http://127.0.0.1:3001/api`，默认来源为 `http://127.0.0.1:3000`；需覆盖时参考门户 `.env.example` 创建被忽略的 `.env.local`。内部 API 地址不使用 `NEXT_PUBLIC_` 前缀。
3. 仓库根执行 `npm run dev:portal`，访问 `http://127.0.0.1:3000/login`。使用现有报修用户账号，凭据不写入公开文档。

```sh
npm run build:portal   # 门户类型检查与生产构建
npm run start:portal   # 启动已构建门户，本地 3000 端口
npm run verify:portal  # 需要门户与 API 已启动
npm run verify:portal-tickets  # 门户报修、重试、本人记录与分页
npm run verify:portal-confirmations  # 门户确认、防重、冲突与账号隔离
```

开发服务与生产启动共用 3000 端口，二者择一。根 `npm run build` 覆盖 Web、API 和门户。门户产物在 `apps/portal/.next`，已配置忽略，不提交生成目录、环境凭据、缓存或 `tsbuildinfo`。

当前 Windows 环境仍通过仓库 `scripts/npm-local.ps1` 执行 npm，缓存、临时文件与浏览器资料放 `.local`，Next.js 遥测通过进程环境关闭；不安装全局工具，不下载额外浏览器或字体。

## 验证范围

`verify:portal` 检查未登录深链接、真实登录/退出、Cookie 属性、服务端 HTML、no-store、跨用户设备隔离、伪造字段与 Origin 拒绝、非报修角色、会话过期、刷新及 390px 布局。仅操作本轮会话，定向清理，不修改设备、账号授权或人工工单。

`verify:portal-tickets` 使用本轮随机报修账号、授权和停用设备，覆盖字段校验、提交中重复点击、真实创建但响应丢失后的同意图重放、SSR 本人详情、11 条记录的第二页/刷新/前进后退、越界页码、来源与伪造字段拒绝、停用/越权设备、提交时会话失效和跨用户详情。截图包含临时验收记录，结束后按本轮用户及请求编号清理；不按标题批量删除人工数据。共享种子账号的认证异常套件与浏览器套件串行执行。

`verify:portal-confirmations` 通过真实接口生成本轮待确认工单，覆盖取消、手机弹窗、提交中关闭限制、响应丢失后的同意图重放、确认唯一记录与版本、SSR/列表/刷新、过期页面冲突、非法状态、来源、伪造字段、跨用户/跨角色和会话失效。临时工单与维修账号按随机编号清理；未使用 Mock 业务数据或修改人工工单。

2026-11-06：Web/API/门户生产构建、门户浏览器与 SSR 核对、现有 API 权限及 React 登录入口回归通过。截图见 [设备列表](screenshots/portal-devices.png)、[手机设备详情](screenshots/portal-device-detail-mobile.png)。验证环境为本地 Windows、现有 Edge 和独立 PostgreSQL；未部署，未验证 HTTPS 生产环境、RN 或真机。

同日文字报修增量：生产构建、门户报修异常与隔离回归、门户原入口回归、既有报修 API/React 报修界面和原演示界面检查通过；已核对桌面和手机截图。见 [手机报修](screenshots/portal-repair-mobile.png)、[本人记录](screenshots/portal-my-tickets.png)、[手机详情](screenshots/portal-ticket-mobile.png)。没有新增依赖、数据库迁移或 NestJS 业务接口。

同日确认增量：Web/API/门户构建、门户确认与报修回归、原确认 API/React 界面及演示界面回归通过。已检查 [手机确认框](screenshots/portal-confirmation-dialog-mobile.png) 和 [完成详情](screenshots/portal-completed-ticket-mobile.png)。这些是本地浏览器与真实 API 验证，不代表移动端真机或生产部署。

页面展示约定：Web 后台与门户统一使用“支付”“退款”业务名称，并保留“测试环境”标记。正常页面不展示本地模拟支付区域；历史模拟记录与 API 保留原义，不转为支付宝交易。当前渠道为支付宝沙箱，已验收结果不代表真实资金支付。

订单详情通过服务端读取支付记录，客户端负责收银台跳转、查单、关单和全额退款申请。返回页面只读刷新，不以 URL 参数认定成功；金融状态由 NestJS 验签核验。规则、迁移与分层验收证据统一见 [QUOTES.md](QUOTES.md)，不重复维护验收结论。

支付交互：主支付操作位于区域顶部；已关闭尝试归入默认折叠的历史支付记录，查询使用次要文字按钮。手机主支付按钮独占一行。关闭返回 409 时退出确认弹窗，在当前记录展示服务端原因并提供重新尝试关闭；不将未知结果转为 closed。浏览器 pageshow 恢复缓存时重读订单，避免保留离开前的支付弹窗。当前 pending 仍展示待核实，不根据浏览器返回推定渠道未付款或关闭，不在前端推算安全关单时间。

支付数据刷新使用 Next.js router.refresh 合并服务端组件结果；支付查询、退款查询、关单成功与退款弹窗关闭不再重载浏览器文档，刷新期间禁用当前操作。关单成功先收起弹窗，再同步订单及支付数据；无收银台地址的幂等返回同样读取实际记录。仅外部收银台使用完整导航，401 仍转登录。verify:alipay-closures-ui 检查查询触发 RSC 响应、文档标记保留与历史记录展开状态，不能将数据刷新理解为仅修改前端金额或支付状态。
本轮已通过全仓库 build、verify:alipay-closures-ui、verify:alipay-refunds-ui、verify:alipay-sandbox-ui、verify:portal 与 verify:ui，并检查手机截图；未执行实际渠道交易。Windows 下运行中的门户曾造成构建目录 EPERM，停止本项目门户后构建通过并恢复服务。

受保护写操作通过 features/auth/useAuthenticatedMutation 复用通用 useApiMutation，并统一在 401 时完整替换到登录页。业务文案、提交意图、版本和成功回调仍由业务组件负责；登录表单继续使用通用 Hook，退出成功复用同一登录导航函数。shared 不反向依赖 auth，不把权限策略塞入 HTTP 传输层。

门户视觉复用：详情字段使用 `shared/components/DetailField`，设备、报修与订单共用 `DetailGrid.module.css`；工单、报价和订单状态标签共用 `StatusBadge`，业务状态文案及颜色映射留各模块。桌面侧栏和移动抽屉共用门户品牌及用户摘要。以上复用均在门户内部，服务端鉴权和查询继续保留原边界。

本次公共组件整理已通过根构建、`verify:portal`、`verify:portal-tickets` 和 `verify:order-queries-ui`，并核对设备详情窄屏与报价桌面截图。`verify:portal-quotes` 两次均在写入 `service-quote-accepted.png` 时遇到 Windows 文件错误中断，本轮不记为整套通过。

## 性能基线

门户生产登录页与本人设备页的内容就绪、资源体积及十轮客户端导航内存基线见 [PERFORMANCE.md](PERFORMANCE.md)。测量脚本 `measure:portal:performance` 使用专用本地库的报修种子账号，仅创建并撤销测试会话，不写业务记录；HTTP 缓存禁用且检查个人页面 no-store。SSR 内容出现与客户端 hydration/交互就绪分别解释，不把早期内容展示作为交互耗时。当前为基线交付，尚未实施门户包体或内存优化。

交互专项使用 `measure:portal:interaction`，通过空登录校验/可见导航菜单反馈区分 SSR 内容与客户端交互；`analyze:portal:chunks` 将实际下载文件与同一 BUILD_ID 的客户端引用清单关联，不重复累计共享依赖，也不将文件体积当作某组件的独占体积。优化前基线与后续抽屉延后加载数据见 PERFORMANCE.md。

门户导航抽屉由 PortalMenu 在首次打开时通过 React.lazy 加载 PortalNavDrawer；侧栏与抽屉共用 PortalNavLinks，保留菜单内容、选中态和路由行为。加载期间可取消，失败提供关闭提示及显式整页重载。请求过一次后保持加载边界，关闭由 Drawer 管理退出动画及焦点恢复；关闭或离页后完成加载不会重新打开。服务壳仍可服务端渲染，个人查询与身份边界不变。`verify:portal-menu` 覆盖延迟资源、取消、失败恢复和 390px 键盘导航；首屏下载减少与首次打开稍慢的取舍见 PERFORMANCE.md。
