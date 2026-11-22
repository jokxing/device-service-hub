# 性能基线

## Web 首轮测量（2026-11-17）

本轮仅建立生产构建基线，未实施路由拆包或宣称性能提升。范围为独立 React Web 的登录页与内存演示工作台；不代表已登录真实业务列表、门户、RN 或微前端性能。

### 测量条件

Windows 本机现有 Edge 无头模式，视口 1440×1100；使用 Vite 生产包预览 4193，每组冷缓存导航三次，取中位数。模拟移动网络设为 150ms 延迟、下载 200000 字节/秒、上传 93750 字节/秒，CPU 降速 4 倍；这是桌面仿真，不是真机数据。生产预览实际启用传输压缩，资源数据记录 encodedBodySize，不以开发服务器结果替代生产结果。

| 页面 | 本机 FCP 中位数 | 模拟移动条件 FCP 中位数 | 每次导航压缩 JS 正文 | 模拟条件长任务总耗时中位数 |
| --- | ---: | ---: | ---: | ---: |
| 登录 `/login` | 104 ms | 2704 ms | 439328 字节 | 175 ms |
| 演示工作台 `/tickets` | 164 ms | 2984 ms | 439328 字节 | 340 ms |

FCP 是首次内容绘制，不等于真实数据加载完成、可交互时间或用户体验评分。三次样本不能代表总体分布。构建中主 JS 为 1401.73 kB，构建器 gzip 估计为 443.11 kB；与浏览器资源正文统计采用不同统计方式，不应直接混为同一数值。

### 内存与生命周期观察

在同一个演示应用实例中，经设备台账→维修记录→工单工作台进行 10 轮客户端导航，采样前通过 CDP 主动 GC。测试只操作演示导航，不写真实业务数据。

| 导航轮数 | JS 堆（字节） | DOM 节点数 | JS 事件监听数 |
| --- | ---: | ---: | ---: |
| 0 | 7438820 | 846 | 409 |
| 1 | 8798400 | 859 | 409 |
| 5 | 10120072 | 859 | 409 |
| 10 | 10322400 | 859 | 409 |

节点与监听数量在预热后稳定，未观察到随本轮导航次数同步增长；堆存在预热增长，后段增幅收窄。尚未完成长时间运行、保留对象路径和堆快照对比，因此不据此判定有内存泄漏，也不据此证明无泄漏。浏览器运行错误记录为空。

### 已确认瓶颈与下一步

`App.tsx` 静态导入全部页面和演示布局，生产构建只有一个主 JS，登录页会加载其他业务页面代码。首个优化应针对独立 Web 做路由按需加载，并复测相同条件。微前端当前使用 UMD 库构建，实施前需检查动态导入与该构建的兼容，不能直接套用拆包配置或降低体积告警阈值。

内存后续应增加真实业务详情、图片预览打开关闭、弹窗及会话切换的长时间测量；发现持续增长后，再沿堆快照检查保留对象。未测量的部分包括 LCP/CLS/INP、真实数据完成时间、真实手机、图片上传、线上 CDN/TLS 与服务器压缩配置。

### 复测

Windows 在项目根目录通过现有 npm 包装脚本执行。先保持本项目 API 运行，再构建并启动独立性能预览：

```powershell
.\scripts\npm-local.ps1 run build:web
.\scripts\npm-local.ps1 run preview:web:performance
```

保留预览窗口，另开终端执行：

```powershell
.\scripts\npm-local.ps1 run measure:web:performance
```

脚本使用现有 Edge 和项目本地浏览器 profile；每次测试禁用缓存，不打印或保存凭据。结果覆盖 `.local/performance/web-baseline.json`，不提交原始本机报告。测试结束在专用预览终端按 Ctrl+C；4193 不属于日常业务入口，不新增 API Origin 白名单。登录页仅读取未登录状态，本脚本不提交登录请求。

## Web 路由按需加载（2026-11-17）

独立 Web 使用 React.lazy 加载业务页面与布局，演示 Provider 仅在演示布局中创建，保留演示分支内跨页面数据。路由加载使用 Suspense 提示，资源失败提供显式重载入口，不自动重试业务写入。真实会话仍由原 SessionBoundary 管理，接口及权限不变。

| 指标 | 基线 | 按需加载后 | 变化 |
| --- | ---: | ---: | ---: |
| 构建入口 JS（未压缩） | 1401.73 kB | 120.61 kB | 业务文件分离，非总包体积下降 |
| 登录页冷缓存压缩 JS 正文 | 439328 字节 | 125471 字节 | 减少约 71% |
| 演示工作台冷缓存压缩 JS 正文 | 439328 字节 | 255519 字节 | 减少约 42% |
| 模拟移动条件登录长任务总耗时中位数 | 175 ms | 248 ms | 增加；拆包有额外调度与执行开销 |
| 模拟移动条件工作台长任务总耗时中位数 | 340 ms | 262 ms | 本轮样本减少 |

沿用上一轮脚本、Edge、视口、缓存、网络与 CPU 条件，每组三次。优化后 FCP 为登录 1432ms、工作台 1416ms，但页面已有加载提示，FCP 可能反映提示而非业务页面，因此不据此宣称完整页面加载提速。下一轮需添加业务内容就绪时间并重新测量前后版本，同时分析动态资源请求瀑布。原始优化后数据位于 `.local/performance/web-after-lazy.json`，可执行 `node scripts/measure-web-performance.mjs after-lazy` 复测。

内存导航 10 轮后强制 GC：堆为 10585424 字节，节点为 919，监听为 409；第 1 轮起节点/监听稳定。相较基线存在额外懒加载与边界开销，不能把本轮视为内存优化，也没有完成泄漏判定。

微前端 UMD 构建自动内联动态模块，仍输出单个 tickets.umd.js（本轮 1466.47 kB，构建器 gzip 475.30 kB），不声称微前端获得路由网络拆包收益。已通过根构建、统一微前端构建、verify:ui、verify:micro-unified；verify:connected-ui 首次设备读取等待超时，在构建结束后单独重跑通过。生产预览专项脚本 `scripts/verify-web-route-loading.mjs` 核对登录不请求无关业务路由文件、加载失败展示错误及点击重载恢复。已查看资源失败截图。

## Web 业务内容就绪复测（2026-11-17）

本轮补齐内容就绪计时与 JS/CSS 请求瀑布，不修改业务页面或路由。计时在浏览器 document 初始化阶段注册 MutationObserver，从导航开始计时：登录页要求可见标题、账号/密码输入和可用提交按钮；演示工作台要求可见标题、非空表格数据行及操作入口，再经过两个 requestAnimationFrame 回调。此指标是 DOM 内容就绪的近似值，不是像素级绘制完成、完整可交互时间，也不涵盖登录后的真实 API 列表。

使用相同脚本、Edge、视口和上一轮网络/CPU 条件，各组三次冷缓存导航。对照包在忽略目录 `.local/performance/baseline-dist` 单独构建，仅通过临时 Vite 插件以 HEAD（dfc7cbe）的静态导入 App.tsx 替换当前入口，其余源文件保持当前版本；未回退工作区或修改业务源码。这是路由改动的受控对照，不是完整历史版本性能重现。对照包入口 1401.73 kB，与前次静态导入基线一致。两组运行均无浏览器脚本异常。

| 页面 | 本机内容就绪：静态导入 | 本机内容就绪：按需加载 | 模拟移动条件：静态导入 | 模拟移动条件：按需加载 |
| --- | ---: | ---: | ---: | ---: |
| 登录 `/login` | 123 ms | 393 ms | 3053 ms | 2577 ms |
| 演示工作台 `/tickets` | 130 ms | 398 ms | 3139 ms | 3627 ms |

本轮模拟移动条件登录内容就绪减少约 16%，工作台增加约 16%；本机两页都有额外按需加载开销。样本量小且仅一轮顺序对照，不作为总体分位数或稳定收益承诺。压缩 JS 正文仍为静态导入 439328 字节、按需加载登录 125471 字节/工作台 255519 字节。下载量减少与内容就绪变快是不同结论。

瀑布中，按需加载工作台第 2 次样本：入口 JS 182～824 ms，DemoLayout 从 1396 ms 开始请求，TicketsPage 与 TicketWorkspace 到 2599 ms 才开始请求，table 模块从 2607 ms 到 3374 ms，内容就绪为 3712 ms。布局内嵌页面的 lazy 边界存在串行发现模块的等待；这是下一轮应优先处理并复测的方向，而不是继续增加拆分数量。登录同样有 SessionBoundary 到 LoginPage 的依赖阶段，但本轮受益于总下载量减少。

两组原始报告分别为 `.local/performance/web-before-ready.json` 与 `web-after-ready.json`，包含逐资源相对开始/结束时间、正文大小和发起类型，不含请求头、Cookie、响应正文或凭据。计时观察器本身也有开销，本轮内存值不能直接与旧脚本混用，未新增内存改善结论。

复测当前版本在专用生产预览运行时执行：

```powershell
.\scripts\npm-local.ps1 run measure:web:performance -- current-ready
```

不传标签时也写入 `web-current-ready.json`，避免覆盖首轮历史基线。脚本以 networkidle 等待采样结束，但内容计时由 document 内观察器提前记录，不把 networkidle 的额外等待作为页面就绪时间。已执行 Web 生产构建和两组共 12 次导航测量；本轮未修改运行时代码，未重跑业务写入套件。下一轮先消除工作台模块串行请求并复测，再推进门户性能专项。

## 演示路由加载分组（2026-11-17）

本轮针对上一轮发现的 DemoLayout → TicketsPage/表格串行请求，将演示布局与三个演示页面通过 `app/demoRoutes.ts` 聚合为同一按需加载组。App 保留原路由和父布局节点，不重建 DemoProvider、不改变演示跨页状态；登录和真实服务页面继续单独按需加载。取舍是首次进入演示入口时同时获取三个演示页面代码，避免为这组较小页面逐层发现模块；不扩大到整个真实服务应用。

沿用相同内容就绪脚本、Edge、视口、CPU/网络及三次冷缓存导航取中位数。原始数据为 `.local/performance/web-grouped-ready.json`。

| 指标 | 分组前 | 分组后 |
| --- | ---: | ---: |
| 模拟移动条件工作台内容就绪 | 3627 ms | 3180 ms |
| 模拟移动条件登录内容就绪 | 2577 ms | 2495 ms |
| 本机工作台内容就绪 | 398 ms | 393 ms |
| 本机登录内容就绪 | 393 ms | 394 ms |
| 工作台压缩 JS 正文 | 255519 字节 | 233168 字节 |
| 登录压缩 JS 正文 | 125471 字节 | 109016 字节 |

模拟移动条件下本轮工作台内容就绪减少约 12%，正文请求减少约 9%；登录时间小幅变化不作稳定收益承诺。本机内容就绪基本不变，仍存在动态加载开销。与静态导入对照的 3139 ms 相比，分组后的工作台 3180 ms 基本相当，不能宣称超过静态导入版本；本轮是在保留登录入口隔离及较小下载量的前提下消除之前的加载退步。

分组后第 2 次工作台模拟样本：demoRoutes 从 1371 ms 开始请求，共享表格所在 CompactRecordCard 模块从 1375 ms 开始请求，其他依赖在同一阶段发现；不再等布局解析后于约 2600 ms 才开始请求页面和表格。资源请求数及体积变化包含构建器重新安排共享模块的结果，不把 chunk 文件名视为稳定接口。UMD 仍内联为单文件，1466.70 kB / 构建器 gzip 475.38 kB，不宣称微前端获得网络拆包收益。

生产资源专项检查补充断言：登录不请求 demoRoutes 及管理员/任务/订单页面模块；演示入口请求聚合模块且不再请求独立 DemoLayout/TicketsPage 文件。继续覆盖资源失败后的显式重载恢复，保存并检查工作台截图。未添加依赖、预取全站页面、自动重试写入或修改认证逻辑。

本轮实际验证：`run build`、`run build:micro:unified`、`run verify:ui`、`run verify:connected-ui`、`run verify:micro-unified` 及 `node scripts/verify-web-route-loading.mjs` 均通过；检查工作台桌面和窄屏截图。曾尝试通过 build:shell 转发额外 CLI 参数，因 PowerShell/npm 包装参数传递失败；随后使用仓库已有完整统一构建命令通过。测试专用 4193 预览结束后停止；未提交 Git。未测真实设备、已登录业务列表内容就绪、LCP/INP 或长时内存，不扩大本轮性能结论。

## 门户生产性能基线（2026-11-17）

本轮仅建立 Next.js 用户门户基线，未实施性能优化。先阅读当前安装版本的 Server/Client Components 与 Linking and Navigating 文档，沿用 Server Components 读取设备、Client Components 处理交互的现有边界；不修改业务页面、认证、缓存或预取配置。

### 条件与计时边界

使用新构建的 Next.js 16.4.5 production start（3000），Windows 本机 Edge 无头模式、1440×1100、浏览器 HTTP 缓存禁用，每页每种条件进行 3 次完整文档导航取中位数。模拟移动条件与 Web 相同：CPU 4 倍降速、150ms 延迟、下载 200000B/s、上传 93750B/s；仍是桌面仿真，不是真机。浏览器进程复用，服务端及运行时存在预热，不等同于进程冷启动。

登录页保持未登录；设备页使用本地专用库的 reporter.a 种子账号。测试会话经原门户登录接口创建，结束后通过退出接口撤销，Cookie 从测量浏览器清除。未创建或修改工单/订单，未将账号密码、Cookie、HTML 正文或完整请求头写入报告。

内容就绪由 document 内 MutationObserver 记录：登录页需有可见标题、账号/密码输入与可用提交按钮；设备页需出现当前用户授权设备卡片及详情链接，再经过两个 requestAnimationFrame 回调。此值是 SSR DOM 内容就绪的近似时间，可能早于浏览器 paint 时间，**不等于绘制完成或 hydration/交互就绪**。脚本在采样后触发空表单校验，并实际点击站内导航，分别确认客户端事件已可工作，但没有记录交互就绪时刻。JS/CSS 体积使用浏览器 encodedBodySize；HTML 内联样式和 RSC 数据计入 HTML 正文，不能仅看 CSS 文件体积。

### 首屏测量

| 页面 | 本机内容就绪 | 模拟移动内容就绪 | 模拟移动 FCP | 模拟移动 TTFB | 压缩 JS 正文 | 压缩 CSS 正文 | 压缩 HTML 正文中位数 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 登录 `/login` | 71 ms | 372 ms | 384 ms | 152 ms | 262876 字节 | 3687 字节 | 22166 字节 |
| 本人设备 `/devices` | 83 ms | 429 ms | 412 ms | 153 ms | 248537 字节 | 5043 字节 | 15962 字节 |

两页模拟条件下第 2 次样本各请求 15 个 JS 文件，最后一项 JS/CSS 资源分别到 1790ms 和 1798ms 才接收完成，晚于 SSR 内容出现。浏览器脚本异常记录为空；本轮观察区间内长任务总耗时均为 0ms，不据此证明没有 hydration 开销或 INP 已达标。三次样本和顺序执行只用于工程基线，不代表总体分位数或稳定线上 SLA。

当前可确认：SSR 已将设备数据放到首屏 HTML，内容显示不需要等客户端全部 JS 下载完成；后续优化应先增加客户端交互就绪与 JS 组成归因，检查公共壳及 Ant Design 客户端依赖的贡献，再决定是否延后不参与首屏的交互模块。不能把 Web 的演示模块合并策略直接搬到门户，也不能为提速缓存个人数据。

### 导航内存观察

同一个已登录文档中，通过门户导航依次访问“我的报修 → 我的订单 → 我的设备”，共 10 轮；每次等待目标标题及网络空闲，并通过文档内标记断言没有退化为完整文档重载。采样前强制 GC。

| 轮数 | JS 堆（字节） | DOM 节点数 | JS 事件监听数 |
| --- | ---: | ---: | ---: |
| 0 | 4823836 | 202 | 341 |
| 1 | 6697848 | 231 | 371 |
| 5 | 7564160 | 629 | 384 |
| 10 | 7946804 | 629 | 384 |

后半段节点/监听稳定，堆仍有增长；App Router 客户端状态、页面预热和框架保留对象尚未逐项归因。未做堆快照保留链、长时间循环或服务端进程内存测量，不能证明无泄漏，也不将增长直接判为泄漏。测量覆盖当前账号的本机数据量，不代表大量记录的表现。

### 复测与实际验证

先保持本项目数据库/API 可用，门户使用完整生产构建及生产启动。构建时应停止旧门户实例，构建完成后重新启动，避免旧进程混用新产物；不要同时重复监听 3000。

```powershell
.\scripts\npm-local.ps1 run build:portal
.\scripts\npm-local.ps1 run start:portal
```

另开终端执行：

```powershell
.\scripts\npm-local.ps1 run measure:portal:performance
```

可在命令后传入由小写字母、数字和连字符组成的报告标签。默认输出忽略文件 `.local/performance/portal-baseline.json`，逐资源只保留路径、相对时间和大小；截图 `.local/performance/portal-devices-baseline.png` 为私有本机记录。截图不代表真机验证。脚本复用项目浏览器和 API 环境辅助函数，不保存认证状态文件。

本轮 `build:portal`、`verify:portal` 与测量共 12 次文档导航和 30 次客户端导航均通过，已核对设备截图；回归包含 SSR、HttpOnly/Strict Cookie、Origin、个人 no-store、跨用户隔离、退出撤销及窄屏。首次普通权限构建遇到 `.next` 写入 EPERM，停止已确认的本项目旧生产进程后在允许的本机执行环境重建成功；首次测量标题识别未排除装饰点而超时，修正采样选择器后完整重跑通过。没有使用失败采样生成统计。

尚未覆盖门户支付收银台、图片、已登录详情交互就绪、LCP/CLS/INP、真机或公网网络。下一轮聚焦门户客户端交互就绪与首屏 JS 归因，不扩展业务功能。

## 门户交互反馈与首屏模块归因（2026-11-17）

本轮仅扩展测量脚本与构建归因，不修改门户运行时代码，也不宣称已完成性能优化。沿用上一轮同一 production build、Edge、1440×1100、HTTP 缓存禁用及本机/模拟移动两组条件，每页各三次导航。

### 内容出现后，何时能收到交互反馈

脚本从内容就绪后每 100ms 尝试一次无业务写入的合成点击。登录页保留空输入，捕获 submit 防止浏览器原生提交，等待表单校验错误出现；设备页点击“打开门户导航”，同时检查 aria-expanded 与可见的抽屉导航链接。完成后关闭抽屉，并继续原十轮客户端导航检查。本轮记录的是这两个具体动作的反馈时间，包含轮询粒度、事件回放/提前 hydration 及处理开销；不是通用 TTI、INP，也不是全部组件 hydration 完成时刻。重复合成点击的结果不能当作单次真人点击时延。

| 页面 | 本机内容就绪 | 本机交互反馈 | 模拟移动内容就绪 | 模拟移动交互反馈 |
| --- | ---: | ---: | ---: | ---: |
| 登录空表单校验 | 57 ms | 239 ms | 385 ms | 2011 ms |
| 设备页导航菜单内容 | 62 ms | 229 ms | 425 ms | 2021 ms |

均为三次中位数。模拟条件每次登录采样进行了 16 次点击尝试，设备页 15 次；说明早期 SSR DOM 可见不能证明其 React 事件已可处理。表单/菜单反馈约 2 秒，而内容约 0.4 秒出现，应分别报告。轮询与打开抽屉会影响主线程和 DOM，故本轮长任务/内存不能直接与无探测基线混作优化前后对比。

### 实际下载文件与客户端入口的对应

`analyze-portal-chunks.mjs` 将采样中的实际 JS 资源与同一构建的 client-reference manifest 关联，并核对 BUILD_ID。每个下载文件只统计一次，不将各组件共享依赖反复累加。

| 构建文件（本轮哈希名） | 压缩正文 | 关联或代码证据 |
| --- | ---: | --- |
| `3r-okv0vpv6lc.js` | 65367 字节 | 代码含 React DOM/React 错误处理标记，两页共同下载 |
| `0yrt9dcpn2cf_.js` | 44308 字节 | 代码含 AppRouter 标记，两页共同下载 |
| `1toobl79klnk9.js` | 35796 字节 | 含 Ant Design 标记；与错误页及登录表单/服务壳、刷新入口关联 |
| `42n2gw_s9k95q.js` | 31228 字节 | Providers、页面客户端入口与 Next 引用共享 |
| `29hfkk98sbn5m.js` | 29508 字节 | 登录页 LoginForm 的客户端引用关联 |
| `3uct-i97qhpmi.js` | 11994 字节 | 设备页壳/刷新入口关联，代码含 rc-drawer 标记 |

登录仍下载 262876 字节 JS，设备页 248537 字节，各 15 个文件。以上是文件级引用关系和代码标记证据，不能将整个共享文件的大小归为某个组件或某个 npm 包的独占体积；未关联到业务入口的文件也不能直接判为无用。没有生成源码映射或按包精确字节占比，不虚构“Ant Design 占 X%”。

下一步候选是门户导航抽屉：当前它在服务壳中静态引入，设备首屏已有相关依赖。可先验证将抽屉延后到打开时加载的收益，同时补测首次打开菜单的时间与加载反馈；不能为了降低首屏数字让首次操作失去响应。React/Next 运行时为必要基础依赖，当前没有理由更换框架或盲目拆包。登录表单依赖另行评估，不在本轮扩大改造。

### 复测与验证

保持本机生产门户及专用数据库/API 运行：

```powershell
.\scripts\npm-local.ps1 run measure:portal:interaction
.\scripts\npm-local.ps1 run analyze:portal:chunks
```

第一条保存 `.local/performance/portal-interaction.json`，第二条保存 `portal-chunks-interaction.json`。归因必须紧接测量、使用同一生产构建；重建后需重新测量，脚本对 BUILD_ID 不匹配直接失败。普通 `measure:portal:performance` 仍保留无早期交互探测的原基线口径。各标签截图按 `portal-devices-<标签>.png` 保存，属于私有本机证据。

本轮完整交互测量共 12 次文档导航、30 次客户端导航成功，浏览器异常为空，测试会话均经退出撤销。脚本语法检查和归因脚本通过。首次测量因 page.evaluate 未显式传参而中断，修正后重跑；进一步收紧菜单可见内容口径后再次完整采样，本表仅使用最终结果。`verify:portal` 首次因 API 短暂不可达中断，确认原 API 已恢复 401 正常响应后重跑通过；未新建重复 API 进程。没有修改应用源码，因此未重复构建已经测量的生产包。仍未覆盖真实手机、支付、全部表单或长时间内存保留链。

## 门户抽屉按需加载（2026-11-17）

本轮实施门户首个运行时性能调整：PortalServiceChrome 不再静态导入 Drawer。PortalMenu 仅在第一次菜单请求后渲染 React.lazy 的 PortalNavDrawer；未打开菜单不请求抽屉模块。PortalNavLinks 保留侧栏/抽屉的同一导航映射，不复制菜单或权限判断。服务端页面、Cookie、个人 no-store 和业务提交逻辑不变。

加载期间提供状态与“取消”，失败由菜单局部错误边界显示提示，可关闭或显式重载整页。取消不阻止浏览器完成模块下载，但不会重新打开菜单。已请求的边界保留，后续通过 Drawer 的 open 属性关闭，保留退出动画与触发器焦点恢复；pathname 变化仍关闭。身份与选中态来自当前 props，不缓存用户资料到模块级变量。

### 实测收益与代价

相同 Edge、生产服务、冷 HTTP 缓存和模拟移动条件下各 3 次取中位数。优化前沿用上两轮保存的报告；优化后分别运行不打开菜单的 `drawer-idle` 与打开菜单的 `drawer-open`。顺序小样本不作为稳定线上收益承诺。

| 指标 | 优化前 | 本轮 |
| --- | ---: | ---: |
| 设备页未打开菜单时压缩 JS 正文 | 248537 字节 | 239788 字节 |
| 登录页压缩 JS 正文 | 262876 字节 | 263014 字节 |
| 模拟条件设备内容就绪（不打开菜单） | 429 ms | 433 ms |
| 模拟条件登录内容就绪（不打开菜单） | 372 ms | 371 ms |
| 模拟条件首次菜单内容反馈（早期点击探测） | 2021 ms | 2237 ms |
| 首次打开菜单后设备页累计压缩 JS 正文 | 248537 字节 | 249789 字节 |
| 模拟条件登录校验反馈 | 2011 ms | 1998 ms |

设备首屏少下载 8749 字节（约 3.5%）；首次打开菜单后累计体积略增，菜单内容反馈增加约 216ms。登录差异很小，不宣称登录提速或总包体积下降。保留此改动的收益只在于未使用抽屉时减少首屏下载；它不是所有操作都更快的优化，也不能把下载延后描述为代码被删除。首次操作的加载状态可见并可取消，属于明确取舍。

早期点击探测仍为内容出现后每 100ms 的合成点击，等待可见抽屉导航内容，包含 hydration、轮询及延后模块下载，不是单次真人操作延迟或 INP。没有将加载提示出现当作菜单内容已完成。归因报告 `portal-chunks-drawer-idle.json` 与 `portal-chunks-drawer-open.json` 对应同一 BUILD_ID；原始测量为 `portal-drawer-idle.json`、`portal-drawer-open.json`，均留忽略目录 `.local/performance`。

### 验证

已通过完整根构建（包括门户生产构建）、`verify:ui`、`verify:portal`、`verify:portal-menu`，以及两组各 12 次页面测量、各 30 次客户端导航。菜单专项在已完成首屏后拦截新增 JS 请求，验证确实发生延后请求；持有资源期间取消不会在加载完后弹出；资源失败不破坏设备内容，关闭/重开保留明确错误，显式重载后恢复。也检查导航后关闭、Esc 与触发器焦点恢复。已核对 390px 加载、失败、恢复菜单截图；测试只创建并撤销种子账号会话，不写业务记录。

复测可通过 `measure:portal:performance -- drawer-idle` 和直接执行 `node scripts/measure-portal-performance.mjs drawer-open --interactions`，随后分别 `node scripts/analyze-portal-chunks.mjs drawer-idle` 与 `drawer-open`。Windows npm 命令使用现有本地包装脚本；节点命令也只使用项目依赖。

尚未验证真机、首次用户输入的标准事件性能指标、长时堆保留链或公网条件。门户生产服务已恢复，未提交 Git。后续应根据实际使用偏好决定是否继续首屏资源优化，不因这次有限收益继续机械拆分每个组件。

## RN 独立 APK 模拟器性能基线（2026-11-17）

本轮新增 `measure:mobile:performance:android` 采样脚本，未修改 RN 业务页面。按用户当前安排跳过真机，使用 MuMu Android 15、720×1280、x86_64 与本机 loopback API。新构建并覆盖安装当前源码的本地签名 release APK，关闭 DEBUGGABLE，主机产物与设备安装包 SHA-256 一致，标识前缀 `1f3cfa854061`；不依赖 Metro，不以 Expo Go/Web 数据替代原生性能。APK 77091133 字节，包含 arm64-v8a/x86_64 两种架构，不能把双架构安装包大小直接当作单设备下载优化空间。

### 启动与内容观测

使用已登录种子报修账号的本机会话，每次 force-stop 本项目包后再打开设备页，进行三次进程冷启动。系统和文件缓存未清理，因此不是 Android 重启或磁盘冷缓存场景。

| 次数 | Android am TotalTime | 内容观测上界（含 ADB/UIAutomator 开销） |
| --- | ---: | ---: |
| 1 | 351 ms | 2714 ms |
| 2 | 198 ms | 2412 ms |
| 3 | 192 ms | 2545 ms |

活动启动中位数 198ms 仅代表 Android 活动启动统计，不等于 RN 渲染、SecureStore 会话恢复和设备接口完成。内容观测在 UIAutomator 返回中寻找授权设备标识，本次三次均在首个 dump 中出现，无法得出精确业务内容就绪时间；2545ms 中位数只是观测上界，包含明显的工具开销，不能描述为页面实际加载耗时。后续若要优化启动，应先增加应用内精确时标或原生 trace，再做同口径前后对照。

### 订单列表滚动

本地种子账号订单列表总数为 20，使用第一页现有数据，不额外生成业务记录。在 720×1280 上执行向上六次、向下六次各 350ms 滑动，中间及间隔存在 ADB/UI 观测开销，总采样窗口 9089ms；确认中途可访问性层级发生变化，且已核对原生订单截图。

Android `dumpsys gfxinfo` 报告窗口帧 435 个，janky frame 为 0，帧耗时 p50/p90 均为 5ms。这是当前 release APK、模拟器和这组滑动的窗口统计，不是 JS FPS、INP、持续滚动压力测试或真机结论；不宣称所有列表无卡顿。原始窗口帧数据保存在忽略目录，未安装新 profiler 或修改系统采样配置。

### 同一进程的详情往返内存

预热后，从设备列表进入同一授权设备详情，再按 Android 返回，重复 10 轮。操作只读取设备，不进入支付或退款，不取消订单或修改已有记录；每轮确认设备内容和列表返回，采样 PID 始终一致。第 0/1/5/10 轮停顿 1 秒后读取进程 meminfo，没有强制 GC。

| 往返轮数 | 总 PSS（KiB） | 总 RSS（KiB） | Java Heap PSS（KiB） | Native Heap PSS（KiB） |
| --- | ---: | ---: | ---: | ---: |
| 0 | 138190 | 229192 | 11096 | 32308 |
| 1 | 139217 | 231284 | 10088 | 31684 |
| 5 | 143309 | 236420 | 11164 | 32916 |
| 10 | 147012 | 241192 | 12492 | 33524 |

PSS 从 134.95MiB 到 143.57MiB，增加约 8.62MiB，后半段仍增长，未观察到明确平台期。PSS/RSS 涵盖整个进程，并非 Hermes JS 堆；Java/native heap、图形、路由预热和系统回收尚未归因。不能凭此认定泄漏，也不能宣称无泄漏。下一轮优先延长相同只读往返、增加空闲回收观察与保留对象分析，再决定代码优化，不直接套用 Web 堆采样结论。

### 复测与实际验证

先保持本项目数据库/API 运行，打开已有模拟器；模拟器路径与 serial 继续只在忽略配置中维护。最新本地 APK 的构建与打开仍用原命令：

```powershell
.\scripts\npm-local.ps1 run build:mobile:apk:local
.\scripts\npm-local.ps1 run open:mobile:apk:local
.\scripts\npm-local.ps1 run measure:mobile:performance:android
```

已有当前包时不需每次重建。脚本要求本机 reporter.a（种子显示名及授权设备核对），未登录时使用原原生表单登录，不替换其他用户会话。报告为 `.local/performance/mobile-android/baseline.json`，meminfo 与帧原始数据在同目录；截图 `.local/mobile-performance-orders.png`、`.local/mobile-performance-devices.png` 均为私有本机证据。不保存会话凭据、密码、SDK 结果或支付签名。

本轮 `check:mobile`、`build:mobile`、`build:mobile:apk:local`、APK 覆盖安装、包哈希/非 debug 校验以及三次启动、十二次滑动、十轮同进程详情往返实际通过，已核对两张原生截图。依赖检查使用 Expo 本地版本映射，未联网核验最新兼容版本；没有升级依赖。最初模拟器停在 stopping，正常 launch 未恢复，经用户在管理器重新启动后连通；没有修改 ADB serial 或强制终止其他项目进程。构建与 Metro 导出结束后才进行采样，API reverse 最终保持本机 3001。

本轮未新增渠道付款/退款验收、业务写入、数据库迁移、线上部署或真机/iOS 性能结论，未提交 Git。此次交付是当前 release APK 的可复测基线，不是性能优化收益。

## RN 内存延长与空闲观察（2026-11-17）

本轮扩展既有采样脚本，新增 `measure:mobile:memory:android`；复用相同的非 debug、无 Metro 本地 release APK（SHA-256 前缀 `1f3cfa854061`）。没有修改应用运行时代码、升级依赖或重建 APK。真机继续按当前安排跳过。

先重启本项目应用进程、打开授权设备页，记录不操作的 30/60 秒空闲对照；随后在同一进程中进行 30 轮设备列表→详情→Android 返回；最后继续前台空闲，观察操作停止后 30/60/120 秒。PID、Activity 和 ViewRoot 在本轮保持一致；全程只读设备，不进入支付或业务提交。脚本采样 Android meminfo 的总 PSS/RSS、Java/Native/Code/Private Other PSS，以及 View、Activity、ViewRoot、Local Binder 数，保留阶段名及累计经过时间。空闲时间是等待的标称时长，累计时间另含 ADB/采样开销。

### 结果

| 阶段 | PSS（MiB） | View 数 | Local Binder 数 |
| --- | ---: | ---: | ---: |
| 启动后空闲对照起点 | 141.22 | 62 | 21 |
| 空闲 30 秒 | 131.42 | 62 | 21 |
| 空闲 60 秒 | 131.87 | 62 | 21 |
| 导航起点（第 0 轮） | 131.69 | 62 | 21 |
| 第 1 轮 | 136.21 | 90 | 21 |
| 第 5 轮 | 140.05 | 118 | 41 |
| 第 10 轮 | 143.99 | 144 | 66 |
| 第 20 轮 | 143.44 | 90 | 44 |
| 第 30 轮 | 146.27 | 116 | 20 |
| 操作后空闲 30 秒 | 143.40 | 62 | 20 |
| 操作后空闲 60 秒 | 142.02 | 62 | 20 |
| 操作后空闲 120 秒 | 142.06 | 62 | 20 |

Activity 始终为 1，ViewRoot 始终为 1。第 20 轮 View/Binder 明显回落，停止操作后 View 回到初始 62，Binder 20 与起点 21 接近；PSS 也部分回落，最后 60 秒基本持平。针对本轮应用 PID 的日志只保存了 `GC freed` 数值片段，观察到 11 条 ART 回收事件；未保存或输出其他应用日志、凭据及 SDK 结果。ART 事件不能代替 Hermes 回收或保留对象图。

因此，上一轮十次往返的上升不足以证明页面持续泄漏：本轮并非单向累积，原生 View/Binder 对象可回到接近基线。但是，总 PSS 在空闲后仍比导航起点增加约 10.37MiB，不是全部恢复，也不能证明无泄漏。

### 驻留增量仍需归因

| Android 分类 | 导航起点 PSS（KiB） | 操作后空闲 120 秒 PSS（KiB） |
| --- | ---: | ---: |
| Java Heap | 3700 | 4212 |
| Native Heap | 29588 | 31660 |
| Code | 58348 | 57892 |
| Private Other | 28116 | 36128 |
| 总 PSS | 134853 | 145472 |

Private Other 增加 8012KiB（约 7.82MiB），Native Heap 增加约 2.02MiB。Private Other 是 Android 内存记账分类，不能直接命名为 Hermes JS 堆、缓存或泄漏对象。尚未获取其分配调用栈及保留路径；后续归因应聚焦这部分，并把 JS/native/系统映射区分开。当前没有证据支持某个业务组件需要“泄漏修复”，不以空闲回落包装为代码优化收益。

代码检查覆盖 `useApiResource` 的 active/AbortController 卸载取消，传输层 finally 中的超时与 abort listener 清理，设备读取回调的稳定依赖、SessionProvider 的 AppState 监听卸载、设备详情导航与布局组合。未发现设备页保存历史页面/数据的无界模块缓存或缺失的已知请求/监听清理。静态检查不证明第三方导航、原生实现或所有业务路径都无泄漏；其他图片/支付场景不在这次只读设备循环范围。

### 复测与交付

保持已配置模拟器、当前本地 APK 及本机数据库/API 可用：

```powershell
.\scripts\npm-local.ps1 run measure:mobile:memory:android
```

脚本核对安装包哈希与 release 状态，结果保存到 `.local/performance/mobile-android-memory/baseline.json`，阶段原始 meminfo 与 `gc-events.json` 同目录；progress.json 用于记录运行中阶段，不替代成功结束报告。GC 提取仅保留数值消息，不记录完整 logcat。截图为 `.local/mobile-memory-devices.png`，属于私有模拟器证据。原十轮启动/滚动基线命令继续保留。

本轮 30 次同进程只读往返、前置 60 秒和后置 120 秒空闲对照均实际完成，最终原生设备截图已检查；脚本语法与 diff 检查通过。没有强制 GC、发送内存压力、改系统配置或依赖进程重启伪造同进程内存回落。应用源码和 APK 未变化，因此没有重复构建或重跑与本轮无关的业务写入套件。当前结论限这一个模拟器、一个现有数据场景和这段观察窗口，不作真机或全应用无泄漏承诺。未提交 Git。

## 微前端生产基线与卸载保留对象（2026-11-17）

本轮只增加测量工具和记录，未修改主应用或子应用运行时代码。先重新执行 `build:micro:unified`，使用现有本机 4174 统一生产入口、Edge 无头模式 1440×1100 与专用本地库管理员会话；测量期间不写业务记录，结束撤销测试会话并清理浏览器 Cookie。样本场景为管理员现有 47 条工单列表及 4 台设备，不代表商业生产规模。

HTTP 缓存禁用；模拟移动条件沿用 CPU4x、150ms 延迟、下载 200000B/s、上传 93750B/s。每个页面/切换条件三次取中位数。当前统一静态验证服务使用 no-store 且未启用 gzip/Brotli；下表为浏览器实际未压缩正文，不与此前 Vite/Next 的压缩字节直接比较。该服务仅用于本地验证，数据不代表生产 CDN/TLS/反向代理表现。

### 完整文档导航与子应用切换

内容就绪在 Shadow DOM 内检查实际管理员工单数据行或授权设备卡片链接，再经过两个动画帧；不以主应用或子应用加载提示为完成。观测器会在阶段结束断开；计时并非通用可交互时间或 INP。

| 完整文档导航 | 本机内容就绪 | 模拟移动内容就绪 | 首屏实际 JS 正文（含主应用） |
| --- | ---: | ---: | ---: |
| React 工单后台 | 797 ms | 12213 ms | 1853631 字节 |
| Vue 设备台账 | 93 ms | 3780 ms | 483679 字节 |

每组切换先刷新到主应用总览，开始一个新的文档；随后依次首次进入 React、首次进入 Vue、返回 React、返回 Vue。切换时间从主应用导航点击开始，包括旧子应用卸载、新实例挂载与实际数据出现。

| 切换步骤 | 本机内容就绪 | 模拟移动内容就绪 | 本阶段新增 JS 正文 |
| --- | ---: | ---: | ---: |
| 首次进入 React | 765 ms | 9654 ms | 1466704 字节 |
| 首次进入 Vue | 63 ms | 1406 ms | 96752 字节 |
| 返回 React | 92 ms | 770 ms | 0 字节 |
| 返回 Vue | 60 ms | 401 ms | 0 字节 |

同一文档内重复进入不再下载 JS，是 qiankun 文档内入口/生命周期缓存的表现；即使 HTTP 缓存关闭，也不能将此当作首次进入性能。React 首次下载包含现有单文件 UMD，主应用也包含自己的 React/qiankun 运行时；本轮没有改变依赖共享策略或拆 UMD。未压缩传输是当前条件下的重要成本，不能据此声称所有生产微前端都需要 12 秒。

### 卸载后 DOM/监听增长及无观测器对照

在同一文档先预热两个子应用，再执行 20 轮 React → Vue → 总览，每次在总览断言两个子应用根节点都已移除，主动 GC 后采样。主测量发现节点/监听随轮数增长，因此补跑一组**不注入页面 DOM 观测器、计时器或点击监听**的对照，以排除测量代码保留旧 DOM。对照在第 0/20 轮保存两份堆快照，仅留忽略目录。

| 对照轮数 | JS 堆（字节） | DOM 节点计数 | JS 事件监听计数 |
| --- | ---: | ---: | ---: |
| 0 | 16271276 | 280 | 317 |
| 1 | 16760224 | 241 | 454 |
| 5 | 18292844 | 561 | 1026 |
| 10 | 19801004 | 961 | 1741 |
| 20 | 20353708 | 1761 | 3171 |

第 1～20 轮每轮增加约 80 个节点、143 个监听，尽管可见子应用根均为 0，且旧的“路由监听数量稳定”检查仍可通过。全局 CDP 计数包含已脱离文档但仍存活的对象，与页面中可见元素数不同。第 0/1 轮存在预热及采样波动，因此不据单个起点判断斜率。

堆快照中 React 的 `[data-device-service-root]`、ShadowRoot 和 React qiankun wrapper 从各 1 个变成各 21 个，全部标为 detached。已定位一条强保留路径：窗口定时器回调上下文 → Map → qiankun-head → 旧 React 根。该 Map 的压缩变量 R 与本次 UMD 内动态 CSS 模块对应；核对当前安装源码 `@rc-component/util/es/Dom/dynamicCSS.js`，其 `containerCache` 是强引用 Map，用于 attachTo/实际样式容器映射，并提供独立的 clearContainerCache 函数。项目当前 React Root.unmount 会清理 React 树，但未清理该工具的样式容器缓存。

这是已复现的旧 DOM 保留路径，不能继续将“可见根为 0/路由监听稳定”描述为完整内存释放。也不能仅凭一条路径认定它是所有堆增长的唯一原因。**以上为修复前记录**，后续修复需要为 React 子应用卸载补充有范围约束的样式容器缓存清理，并重新核对 detached root、监听增长、样式与浮层、登录/切换/异常恢复；不直接修改 node_modules 或升级框架。

### 复测、隐私及验证

保持本项目数据库/API 与统一生产预览可用：

```powershell
.\scripts\npm-local.ps1 run measure:micro:performance
.\scripts\npm-local.ps1 run measure:micro:memory
```

第一条输出 `.local/performance/micro-baseline.json`，包含构建文件 SHA-256、逐资源路径/大小、12 次文档导航、24 次切换时序及 20 轮内存。第二条输出 `micro-memory-control.json`，另保存 `micro-memory-control-0.heapsnapshot`、`micro-memory-control-20.heapsnapshot`。堆快照可能含应用内数据，已核对被 `.gitignore` 忽略，不公开或提交；保留路径的私有分析摘要为 `micro-retainer-path.json`。测试不保存请求头、Cookie、密码或 HTML/业务响应正文到性能报告。React/Vue 截图留在 `.local/performance`，已查看。

本轮统一构建、性能测量、无观测器对照、`verify:micro-unified` 和 `test:micro-navigation` 通过；回归覆盖鉴权数据范围、路由/历史、Shadow DOM、浮层、390px、跨应用通信、卸载读取取消和失败恢复。首次测量会话断言因按根路径读取不到 `/api` Cookie 中断，改为正确 Cookie 路径后完整重跑，未改认证配置。分析堆快照与对照发现的问题如上保留，不将业务回归通过等同于无滞留。

本轮未部署、未改变压缩/缓存策略或业务代码，真机仍跳过，未提交 Git。

### React 卸载修复复测（2026-11-17）

同条件执行 `verify:micro:memory`，报告 `.local/performance/micro-after-fix.json`，快照 `micro-after-fix-0.heapsnapshot` 与 `micro-after-fix-20.heapsnapshot`。修复前快照单独保留。仅清理 rc-util Map 时仍复现旧根，继续定位到图标库独立 Map；最终同时处理两个容器保留来源，具体边界见 MICRO_FRONTENDS.md。

| 轮数 | JS 堆（字节） | DOM 节点计数 | JS 事件监听计数 | detached React 根 |
| --- | ---: | ---: | ---: | ---: |
| 0 | 16247024 | 204 | 174 | 0 |
| 1 | 16725680 | 89 | 168 | 未采快照 |
| 5 | 18222268 | 105 | 168 | 未采快照 |
| 10 | 19698552 | 125 | 168 | 未采快照 |
| 20 | 20167304 | 165 | 168 | 0 |

已消除本次复现的旧 React 根增长（修复前 1→21）及每轮监听累积（修复前第 20 轮 3171）。JS 堆仍增长，预热后全局节点仍约每轮增加 4；本轮不认定所有内存问题已解决，也不把局部回归当作全局无泄漏证明。真机仍跳过，无部署或 Git 提交。
`verify:micro:memory`、`build:micro:unified`、`verify:micro-unified`、`verify:ui`、`verify:connected-ui`、`test:micro-navigation` 均通过；另复核 Web/API 构建通过。已查看微前端 390px 列表与桌面详情弹窗截图，图标、浮层与侧栏位置正常。

## 根级 parcel 保留修复与长循环（2026-11-20）

修复前保留链为根级 parcels → parcel.customProps.domElement，快照中的 parcel 记录从第 0 轮 2 个增加至第 20 轮 43 个；普通 detached div 每轮约增加 4 个。定位依据为本地实际堆快照和已安装 single-spa/qiankun 源码，不将所有 detached 节点直接认定为业务泄漏。修复使用两个固定 parcel 的公开重新挂载接口，业务根仍逐次销毁，边界见 MICRO_FRONTENDS.md。

复测命令：

```powershell
.\scripts\npm-local.ps1 run verify:micro:memory:long
```

Edge 无页面观测器、4174 统一生产产物、1440×1100、未限速、HTTP 缓存禁用；先预热两子应用，再同文档切换 100 轮，末轮空闲 30 秒后 GC。数据和第 0/100 轮快照位于忽略的 .local/performance/micro-parcel-reuse-long*，快照不公开。报告新增 detached 普通 div、parcel 记录及 V8 code 节点 self_size 汇总；这些堆结构计数与 CDP 堆总量是不同口径。

| 轮数 | GC 后 JS 堆（字节） | DOM 节点 | 事件监听 |
| --- | ---: | ---: | ---: |
| 0 | 16183384 | 85 | 168 |
| 1 | 16713092 | 85 | 168 |
| 5 | 18117480 | 85 | 168 |
| 10 | 19516808 | 85 | 168 |
| 20 | 19887180 | 85 | 168 |
| 50 | 20419780 | 85 | 168 |
| 100 | 20766572 | 85 | 168 |

第 0/100 轮 detached React 根均为 0，detached 普通 div 均为 6，parcel 记录均为 2。全局节点在本次采样保持 85、监听保持 168。第 50→100 轮 JS 堆增加 346792 字节（约 1.7%），并非完全不增长。堆快照 code 节点 self_size 从 5627052 增至 9710376 字节（增加 4083324）；这是 V8 代码及反馈数据的分类证据，与 CDP JSHeapUsedSize 并非可直接相加减的同一指标。另观察到 DevTools 网络资源和浏览器 Performance 记录累积；保留该观测条件，不通过清空这些记录来制造下降曲线。

因此，本轮关闭的是已定位的业务根、监听及根级 parcel 随访问次数累积问题；结果符合前期代码预热为主、后期增长趋缓的解释，不能外推为任意长时间运行或所有页面全局无泄漏。已在相同代码上重复 100 轮，固定计数一致。RN 原有 PSS/PrivateOther 问题仍属独立未收口项；真实资金、真机及公网部署按当前范围跳过。
`build`、`build:micro:unified`、`verify:micro:memory:long`、`verify:micro-unified`、`test:micro-navigation`、`verify:ui` 均通过，脚本语法和 git diff --check 通过。统一入口回归覆盖四角色及账号切换、路由历史、跨应用导航、读取取消、样式/浮层、390px、失败恢复；已查看窄屏列表和跨应用设备详情弹窗截图。未执行 Git 提交。

## RN 分批往返与驻留分类（2026-11-20）

增加 measure:mobile:memory:plateau:android，复用原 release APK（SHA-256 前缀 1f3cfa854061），无 Metro、无运行时代码变更。模拟器为既有 MuMu Android 15，测量前恢复原实例；因此不将本次绝对 PSS 与上次 Android 运行环境的绝对 PSS 当作优化前后收益。比较限定于本次同一 PID 的分批趋势。

```powershell
.\scripts\npm-local.ps1 run measure:mobile:memory:plateau:android
```

协议：启动后前台空闲 60 秒作为对照；三批、每批 20 次设备列表→详情→Android 返回，每次确认详情包含设备编号、返回列表恢复详情入口；每批前台空闲 30/60 秒采样，末批后另观察 30/60/120 秒。持续核对 PID，未强制 GC，不清除应用数据、不操作支付或业务写入。相比旧脚本，复用同一次 UI 层级读取检查同屏字段，减少重复 dump；UIAutomator 仍有观测开销，不用于精确业务延迟。

measure-mobile-performance-android.mjs 保存原始 meminfo 与进度；analyze-mobile-memory.mjs 仅分析保存记录，输出每批空闲后的 PSS 分类、Unknown PSS、malloc Heap Alloc/Free 与对象计数及阶段差值。Unknown/Private Other 不等同于 Hermes JS 堆；malloc 的空闲池不等于已释放给操作系统的内存，也不能用它解释全部 Unknown。原始记录、截图和分析保存在忽略的 .local/performance/mobile-android-plateau，不提交。

### 实测结果

| 阶段 | 总 PSS（KiB） | Private Other（KiB） | Unknown PSS（KiB） | malloc Alloc（KiB） | View | Local Binder |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 0 轮 / control-idle-60s | 123302 | 26244 | 21970 | 29963 | 62 | 38 |
| 20 轮 / batch-idle-60s | 133785 | 33560 | 28993 | 31220 | 62 | 74 |
| 40 轮 / batch-idle-60s | 130800 | 34696 | 32160 | 32444 | 62 | 58 |
| 60 轮 / batch-idle-60s | 129780 | 37600 | 35124 | 33638 | 62 | 79 |
| 60 轮 / after-idle-120s | 129996 | 37600 | 35124 | 33778 | 62 | 79 |

三批空闲后 Activity/ViewRoot 均为 1、View 均为 62，但 Private Other、Unknown 和 malloc Alloc 仍有增长。总 PSS 后两批下降伴随 Code 分类下降，不能据此认定其他分类已稳定。第 60 轮继续空闲 120 秒，Private Other 仍为 37600KiB；因此本轮没有满足“预热后各批驻留稳定”的验收条件。Local Binder 也有波动，单看 View 返回起点不足以证明所有资源释放。

### 独立的内存压力诊断

自然空闲采样全部结束后，只向本项目包发送一次 Android RUNNING_CRITICAL 内存压力事件，在同一 PID 记录之前及 5/30/60 秒后的数据。该组不混入上述自然运行曲线。命令成功后 Private Other 从 37292KiB 下降至 33704KiB（60 秒）；总 PSS 从 129182KiB 到 126434KiB，View 均为 62。

核对当前安装的 RN 原生源码，严重内存压力路径会调度 runtime.instrumentation().collectGarbage，同时 ViewManager 也可处理 trimMemory；但实际日志未捕获新的 JS VM GC 确认，不能仅凭命令成功认定 Hermes 已执行 GC，更不能将全部回落归因于 JS。这里只能证明该压力事件之后部分驻留回落，仍没有给剩余 Unknown 找到分配栈或对象保留路径。独立诊断原始记录保存于忽略目录 pressure*.txt/pressure.json。

### 结论与范围

RN 内存归因仍未闭环。没有修改业务代码、加入运行时清理逻辑或把本次数据包装为优化收益。下一步需要可分析的专用内测构建获取 Hermes/原生分配证据；当前非 debug release APK 的 meminfo 只能提供记账分类，不能提供相应保留路径。该构建与现有 release 性能基线应分开记录。真机、真实资金及公网部署继续跳过。

压力诊断补充：malloc Heap Alloc 从压力前 33567KiB 降至 29909KiB，接近自然起点 29963KiB，说明这部分已分配量可以回收；Native Heap PSS 却基本不变（35528→35472KiB），与分配器空闲空间并不立即返还物理页相容，但没有分配栈，不能认定具体分配器策略。Unknown PSS 从 35123 降至 31535KiB，仍高于起点 21970KiB；剩余映射驻留需要下一步归因。

验证：同一 release APK 的 60 轮采样、独立压力诊断、旧 30 轮与新 60 轮记录的离线解析均完成；脚本语法与 git diff --check 通过，已查看原生列表最终截图。build:mobile（Android JS bundle 与 RN Web 导出）、根 build、build:micro:unified 通过，未重建/替换 APK。check:mobile 中 TypeScript 检查通过，随后 expo install --check 未通过：现有 expo 57.0.32、expo-constants 57.0.23、expo-linking 57.0.13、expo-router 57.0.30 被提示期望相应 .33/.24/.14/.31 补丁版本。本轮没有批量升级依赖或将该检查记为通过；其处理应与当前 release APK 的性能对照分开。未执行 Git 提交。

## 独立 native 分配分析（2026-11-20）

已构建独立包名的非 debuggable profileable release APK（哈希前缀 8a6cc722455f），与原正常 APK（1f3cfa854061）并存。实际安装、独立协议启动、种子报修账号登录、只读设备往返和原包安装哈希复核完成。构建信息与签名单独保存在忽略目录；不改正常 APK、支付记录或生产数据，不将此包用于公网/异地金融入口。配置开关要求 local APK 与 loopback 同时开启，默认/正常/错误组合由 test:mobile-profile-config 验证。

### 采样有效性

首次启动期采样发生 heapprofd_buffer_overran/data_loss 与 client_error，只有 1 个分配快照，分析脚本拒绝该结果。原始失败 trace 留作私有对照，不作为交付数据。随后调整为：一轮页面预热后挂接，再一轮激活 profiler，之后记录 warm-start 与 20 轮正式往返；采样间隔 16KiB、共享缓冲区 32MiB、block_client=true、每 15 秒 dump。操作后自然空闲 60 秒，再单列 RUNNING_CRITICAL 压力事件及 30 秒后观察。两次热身不计入正式 20 轮。

有效重采有 10985 条分配行、18 个连续时间点；未出现 error/data_loss。heapprofd_client_spinlock_blocked 计数为 98000，保留其同步开销提示，不将仪器下的时间或 PSS 作为普通 release 性能收益。

| 阶段 | 最近分配快照累计未释放估算（字节） |
| --- | ---: |
| warm-start | 1392640 |
| cycle-5 | 3014656 |
| cycle-10 | 4866048 |
| cycle-15 | 2834432 |
| cycle-20 | 5210112 |
| idle-30s | 1867776 |
| idle-60s | 1638400 |
| pressure-30s | 720896 |

这些数值由带权 malloc/free 采样累计得到，不是精确活跃对象大小；阶段边界取不晚于 Android boot-time 标记的最近快照，有约 15 秒粒度偏差。runtime attach 不覆盖挂接前已存活分配，因此数值也不代表全部进程原生堆。已将诊断方式、时间标记和配置保存到报告，不与正常 APK 的总 PSS 直接比较。

### 调用栈证据

Hermes 的 11 个唯一地址已用本地未剥离库解析，Build ID 8d927b4d4757e3548fed384ed5666d66ee44c365 与 trace 一致；覆盖报告中 200 处栈帧出现位置。符号路径和工具路径在忽略的 .local/android-build/memory-profile-symbols.json，结果写入每次独立目录下 symbolized.json；未使用不匹配版本的符号。

从 warm-start 到自然空闲终点，较大的正增量采样路径包括 Skia TextBlob/文字绘制（约 96KiB）、Worklets AnimationFrameCallback/AnimationFrameBatchinator（约 64KiB）以及 Fabric UIManager.createNode（多个约 48～64KiB 调用点）。相同 Worklets 调用点在压力阶段出现约 64KiB 释放，Fabric 创建路径也出现释放。16KiB 采样间隔下的小量估算有明显统计误差，不能从少量正增量或函数名称认定某个业务组件泄漏，也不能把它们全部命名为正常缓存。

整体采样未释放量在自然空闲后只比 warm-start 高约 240KiB，压力阶段又低于 warm-start；这不足以解释此前 release Unknown 分类的全部驻留增长。heapprofd 主要覆盖 malloc/free，不覆盖所有直接 mmap，也不提供 Hermes JS 对象引用图。

### 尚未闭环的范围

尝试使用现有 shell 读取分析进程 maps/smaps，Android user 系统拒绝访问；没有开启 root、放宽 SELinux 或改变正常包权限。该限制与 trace 有效性是两回事：native 分配路径已经获得，剩余 Unknown 的映射分类/对象保留归因仍未闭环。下一步需要仅在独立分析包内部采集自身映射分类，或取得独立 JS 堆保留证据；不能以当前结果宣称所有 RN 内存问题已修复。本轮没有凭猜测修改业务运行时或升级依赖。

本轮验证：独立 profile APK 构建、实际并存安装与 20 轮只读原生采样、有效 trace 分析、Build ID 符号解析、test:mobile-profile-config、build:mobile、根 build、build:micro:unified、verify:mobile-ui、verify:mobile-android 均完成通过；已查看分析包最终列表及默认 Expo Go 首页截图。首次 profile 启动缓冲区溢出如上保留，未计入通过数据。check:mobile 的类型检查通过，Expo 兼容检查仍因前述 4 个既有补丁版本偏差失败，未升级依赖或将其记为通过。

完成分析后已重新执行正常本地 prebuild，确认生成目录 applicationId 恢复 com.deviceservicehub.app，manifest 不再含 profileable 或 deviceservicehubprofile；此操作未重新构建或替换正常 APK。配置测试、脚本语法/格式检查、git diff --check 通过；原始工具、符号配置、原生工程和全部 trace 继续被忽略，未提交 Git。

## RN 自身映射分类（2026-11-21）

为绕开 shell 不能读取目标进程 maps/smaps 的限制，在独立非 debug profile APK 中加入受 DUMP 权限保护的自身读取入口。没有扩大正常包权限，没有 root/SELinux 修改，也不读取内存内容。普通文件及带路径的匿名映射按叶名归并，保留 Hades/Hermes/Scudo 等运行时映射标签。各阶段保存受控 JSON 和独立 meminfo，指明同 PID、读取耗时及读取前后 native 分配计数；这些读数非原子，不能把映射 PSS、总 PSS 与 malloc Alloc 混为一谈。

首版正则解析器读数揭示 Hades 驻留与 Unknown 同方向增长，但读取后的 native 占用明显高于读取前，存在采集器开销。故改为无逐行正则的字符扫描，增加 5 次无导航读取校准及读取前后差量。校准只评价采集器，不是业务性能收益。首版 60 轮延长观察在第 55 个完整样本后发生 UIAutomator dump 超时，没有完整 60 轮及末段空闲验收；其数据与 incomplete 标记保留在忽略目录，不算通过。

校准包仅增量编译 Kotlin/DEX，因现有 Ninja 长路径问题复用上一版已完成的 C++ 产物；对 APK 的全部 48 个 .so 逐项校验 SHA-256，确认一致。完整原生构建已在首版完成，公开 build:mobile:apk:profile 仍可从相同模板重建；没有用缺失或占位 native 库绕过验证。原包及前两版分析包、元数据分别保留于 .local，正常 APK 的安装哈希保持原值。

### 校准后实际结果

采样使用线性扫描器 APK（哈希前缀 1cc8cc56a9d6），没有启动 heapprofd。一轮预热后先作 5 次无导航读取对照：首读 native 计数差量 275984 字节，后四次为 960～2128 字节；读取耗时 19～39ms。随后才建立正式基线，测量 20 轮及空闲/压力阶段。这里的计数差不含全部 Java/Binder 分配，也有其他线程同期变化，不能当作采集器精确归属或业务优化收益。

| 阶段 | meminfo Unknown（KiB） | Hades 命名映射 PSS（KiB） | 两者差额（KiB） | View |
| --- | ---: | ---: | ---: | ---: |
| warm-start | 13349 | 10652 | 2697 | 62 |
| idle-60s | 20029 | 17324 | 2705 | 62 |
| pressure-30s | 19309 | 16604 | 2705 | 62 |

本次 Unknown 增长 6680KiB，Hades 命名映射增长 6672KiB；其余差额只变化 8KiB。压力阶段二者均下降 720KiB。结合实际映射标签及本地 Hermes 库包含的 hades-segment/hermes-free-heap 标记，当前设备详情场景的主要 Unknown 增量已经定位到 Hermes/Hades 堆页驻留，不能继续把它笼统归为未定位的 native malloc 泄漏。

hermes-rt 在三阶段保持 16KiB PSS；hermes-free-heap 保留约 6GiB 虚拟地址空间，但 RSS/PSS 均为 0。Hades 的映射 Size 在自然空闲终点为 24576KiB，PSS 为 17324KiB，不能把虚拟保留空间或映射大小直接当作存活 JS 对象大小。映射数是内核 VMA 统计，不是 JS 对象数或 GC 内部段数。

源码没有因此增加强制 GC、修改堆参数或改业务组件。结论限于映射归因：Hades 驻留中哪些为存活对象、垃圾/空闲单元或碎片，仍需要 JS 堆级证据；当前结果不证明页面对象泄漏，也不能证明所有 RN 场景无泄漏。长循环的 60 轮终点未验收，如前所述不记为通过。原始结果、校准前/后分析和失败记录分别留在忽略目录。

本轮交付验证：映射入口实际调用、无效样本参数拒绝、校准后的 5 次读取对照与 20 轮原生往返/空闲/压力阶段、离线分类分析均完成；原 APK 安装哈希不变，原正常 APK manifest 不含诊断 receiver。正常本地 prebuild 已实测移除 MemoryMapReceiver manifest 入口及生成的 Kotlin 文件，未重建或替换正常 APK。配置隔离测试、脚本语法/格式、git diff --check、Android/Web 导出、根 build、build:micro:unified、默认 Expo Go 回归通过。

RN Web 首次访问 8082 等待超时；仅重启已核实属于本项目的该端口进程，启动时观察到 Metro 缓存无法反序列化并回退全量扫描，重跑 verify:mobile-ui 通过。没有放宽超时或修改应用逻辑来掩盖失败。已查看分析包最终列表截图。check:mobile 的 TypeScript 检查通过，Expo 兼容检查仍因 expo/常量/链接/路由的 4 个已记录补丁版本偏差失败；未升级依赖、未记为通过。所有映射、工具与 APK 继续留在忽略目录，未提交 Git；真机、真实资金和公网部署继续跳过。

## Hermes 数值与映射对照（2026-11-21）

本轮在独立 profile release APK（SHA-256 前缀 `04215f2b0d0e`）通过 RN 现有 `performance.memory` 读取 Hermes 数值。仅分析包同时匹配包名和配置才挂载只读面板，前台每 5 秒更新，卸载清理；普通包和 RN Web 不挂载。复用 `measure:mobile:heap:android` 进行同 PID、20 次设备详情往返、60 秒自然空闲及单列 30 秒压力观察。无 heapprofd，无对象/字符串内容导出，无显式 JS GC 调用。

| 阶段 | JS 堆容量（字节） | JS 已分配（字节） | Unknown PSS（KiB） | Hades PSS（KiB） |
| --- | ---: | ---: | ---: | ---: |
| 预热 | 12582912 | 6565936 | 14536 | 11712 |
| 第 5 轮 | 12582912 | 9424944 | 16040 | — |
| 第 10 轮 | 12582912 | 8051856 | 17932 | — |
| 第 15 轮 | 16777216 | 9314072 | 19580 | — |
| 第 20 轮 | 16777216 | 10535872 | 20736 | — |
| 自然空闲 60 秒 | 16777216 | 10610720 | 20736 | 17904 |
| 压力后 30 秒 | 12582912 | 5012760 | 19436 | 16604 |

View 各阶段为 64，包含面板新增的两个 View。五次无导航采集器对照已保留在报告。Unknown 自然空闲前后增长 6200KiB，与 Hades 增长 6192KiB 对应；压力后两者均回落 1300KiB。JS 已分配在第 5→10 轮已回落，压力阶段后约 4.8MiB，低于预热约 6.3MiB；容量也从 16MiB 回到 12MiB，但 Hades 驻留仍比预热高 4892KiB。因此剩余驻留差额不能直接当作同量的 JS 已分配对象泄漏。这是本场景的数值对照，不是所有业务路径的无泄漏证明。

`performance.memory` 通过本地 RN `NativePerformance.getSimpleMemoryInfo` 调用 `rt.instrumentation().getHeapInfo(false)`，读取 `hermes_heapSize` / `hermes_allocatedBytes`。已分配字节不是全量 GC 后精确存活对象体积，压力通知不等于已确认全量 GC；本轮没有 GC 日志或对象保留图。面板本身会分配和更新 UI；5 秒为计划更新周期，不保证精确新鲜度，数字读取、smaps 和 meminfo 非原子，因此不作为正常包优化收益。原始阶段报告、映射及截图仅保存在忽略的 `.local/performance/mobile-memory-maps`。

实际 APK 完整构建、20 轮采样及分析通过，正常 APK 哈希未变；正常 prebuild 已恢复原 applicationId，并移除 profileable、分析 receiver 和生成的 Kotlin 文件。配置隔离测试、类型检查、Android/Web bundle 导出、全仓及统一微前端构建通过。RN Web 预览先超时，明确传递 Expo `--clear` 重建缓存并恢复后回归通过；默认 Expo Go 首页/须知/返回回归通过，普通首页无分析面板，两端截图已核对。联网 Expo 兼容检查仍提示原有四项补丁偏差而失败；离线依赖表显示兼容不覆盖联网结果。60 轮终点验收仍待补齐，未将本轮 20 轮等同于长循环通过；真机、真实资金及公网生产部署继续按约定跳过。

## 60 轮 Hermes 长循环补验（2026-11-21）

此前中断的长循环已在本轮补齐。复用相同 SHA-256 前缀 `04215f2b0d0e` 的独立分析 APK，从新进程开始，完成一次预热、五次无导航读取对照、60 次只读设备详情往返、60 秒自然空闲及单列 30 秒压力观察。不是延续上一轮压力后的进程，阶段均核对同 PID；报告 continuedFrom 为 null。使用同一采样入口的 `--heap-counters --cycles=60`，采样器与业务代码未修改。

```powershell
.\scripts\npm-local.ps1 -NpmArgs @('run', 'measure:mobile:heap:android', '--', '--cycles=60')
.\scripts\npm-local.ps1 run analyze:mobile:maps
```

| 阶段 | JS 堆容量（字节） | JS 已分配（字节） | Unknown PSS（KiB） | 总 PSS（KiB） |
| --- | ---: | ---: | ---: | ---: |
| 预热 | 12582912 | 7095032 | 14223 | 141849 |
| 第 20 轮 | 16777216 | 12374752 | 20527 | 152185 |
| 第 25 轮 | 16777216 | 13604112 | 21383 | 153854 |
| 第 30 轮 | 16777216 | 10917048 | 22439 | 154814 |
| 第 40 轮 | 16777216 | 13214720 | 24019 | 157032 |
| 第 45 轮 | 20971520 | 14533864 | 24939 | 158542 |
| 第 60 轮 | 20971520 | 17655848 | 27215 | 161845 |
| 自然空闲 60 秒 | 20971520 | 18204384 | 26895 | 161056 |
| 压力后 30 秒 | 16777216 | 5009864 | 23707 | 156393 |

所有记录中 View 均为 64；预热、自然空闲和压力终点的 Activity/ViewRoot 均为 1。没有重现此前第 55 样本后的 UIAutomator 超时，实际第 60 轮及后续阶段完整，采样和离线分析正常退出；最终列表截图已查看。原正常包安装哈希仍为 `1f3cfa854061` 前缀，未替换或清除其数据。

自然空闲 60 秒后 JS 已分配并未回到基线，不能描述为自动空闲释放完成；第 45 轮容量又由 16MiB 增至 20MiB，也不能把中段的容量持平描述为全程平台。压力阶段后 JS 已分配降至约 4.78MiB，低于预热约 6.77MiB，与上一轮 20 轮压力后的 5012760 字节相差 -2896 字节。当前场景未观察到回收后 JS 已分配量随 20→60 轮持续累积的证据；不把不同进程的精确差值解释为优化收益，也不把已分配量当成精确存活对象图。

Hades PSS 为预热 10908KiB、自然空闲 23888KiB、压力后 20700KiB；压力下降 3188KiB，与 Unknown 的 3188KiB 回落一致。Unknown 自然空闲较预热增加 12672KiB，Hades 增加 12980KiB，其他映射和非原子读取存在差异。压力后总 PSS、Hades 驻留与堆容量仍高于预热，不能声称全部进程内存归零或恢复基线，也不能仅凭剩余驻留量判定对象泄漏。压力通知不等于已确认全量 JS GC，本轮没有导出对象保留图，结论限于该模拟器、该 APK 和设备详情往返路径。

本轮补齐的是长循环采集、映射归因及回收对照证据，未更改运行时堆策略或业务逻辑。仅更新文档，不重复前轮已通过的构建/页面回归；Expo 四项补丁兼容检查和更新后的集中回归仍是后续收尾项。真机、真实资金和公网生产部署继续按约定跳过，未提交 Git。

## Expo 补丁兼容与集中回归收尾（2026-11-21）

原四项 Expo 补丁偏差已处理：expo 57.0.32→57.0.33、expo-constants 57.0.23→57.0.24、expo-linking 57.0.13→57.0.14、expo-router 57.0.30→57.0.31，清单保留 ~ 约束。Expo 配套的 CLI、config-plugins、fingerprint、metro-file-map、prebuild-config、modules-autolinking、modules-core 随所需依赖更新；安装时顺带更新而本轮不必需的字体资源、react-fast-compare、drawer-layout、ws 已保留原锁定版本。锁文件中仅 apps/mobile 的 workspace 清单发生变化；React/RN、Web/门户依赖版本未因此升级，不修改业务/API。

最终联网 check:mobile 的 TypeScript 和 Expo 兼容检查通过，test:mobile-profile-config 通过。build:mobile（Android/Web 导出）、根 build、build:micro:unified 通过；verify:mobile-ui 与 verify:mobile-android 实际通过，截图已查看。根构建首轮因沙箱 EPERM 失败，授权范围内重跑通过。预览首次因冷启动打包等待超时，原生构建结束后用两个打包 worker 恢复预览并复测通过；没有修改应用、放宽测试超时或忽略运行错误。不能据此认定单一原因已被完全证明。

正常本地独立 APK 完整构建、安装和只读回归已完成，SHA-256 前缀 `3dcfc3e8e2e9`。实际产物非 debug、不依赖 Metro，manifest 不含分析 receiver、分析协议或 shell profileable。安装准备时 ADB get-state 超时，MuMu 管理器确认 Android 已启动；核实进程路径及端口后仅恢复本项目 5038 ADB 服务，再继续完成验证，未清除模拟器或应用数据。

| 新 APK 观测 | 实际结果 | 解释边界 |
| --- | --- | --- |
| 三次冷进程启动 Activity TotalTime | 377 / 186 / 166 ms | Activity 启动统计，不是业务内容就绪时间 |
| UIAutomator 内容观测上界 | 2674 / 2382 / 2390 ms | 含 ADB 和 dump 开销，不能作为精确首屏时长 |
| 订单列表 12 次滑动 | 列表内容确实变化，窗口帧 433，janky 0，P50/P90 均 5ms | Android gfxinfo 窗口帧，不是 JS FPS、INP 或真机结果 |
| 十轮设备详情往返 | 同 PID，Activity/ViewRoot 各 1，View 71→118 | 短循环即时计数增加，不能描述为全程稳定 |
| 后续同 PID 回看 | 切回前台即为 View 62，空闲 30 秒和压力后 30 秒均为 62 | 中间有 Expo Go 回归引起的后台/前台切换，单独记录，不与原连续前台条件混为一谈 |

十轮末总 PSS 为 147771KiB；同 PID 切回前台、未追加详情导航时为 108827KiB，空闲后 109310KiB、压力后 109901KiB。View 在压力前已回到 62，不能将全部回落归因为压力通知，也不证明所有内存类别均被回收；压力阶段不是已确认全量 GC。补充回看与原始 meminfo 保存在本轮本地报告旁，界面正常且无分析面板。

本轮是在更新后正常 APK 上补充运行与短场景验证，不将不同版本、进程和负载条件的数字计算成性能优化收益。原 1f3cfa854061 正常 APK、元数据与基线报告已分别归档在忽略目录的 before-expo-57-patches / mobile-android-before-expo-57-patches；04215f2b0d0e 分析 APK 和 60 轮完整报告原样保留，其结论仍对应当时版本，不记为新版本再次完成长循环。

当前本地演示性能工作的长循环证据、补丁兼容和集中回归收尾项已完成。测量结果限定于已记录路径、工具与产物，不声称所有页面均达到同一性能指标或全局无泄漏；真机按约定跳过，真实资金及公网生产部署不在本轮范围。没有再次执行人工买家支付或渠道退款，未提交 Git。

