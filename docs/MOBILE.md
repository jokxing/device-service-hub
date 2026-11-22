# React Native 移动端

## 当前交付范围

支付验收补充（2026-11-15）：修复后的独立 Android APK 已完成新订单 1 分沙箱付款、返回后自动显示已支付，以及同一 APP 支付的真实公网通知验签与 HTTP 200 应答；具体证据见文末“新订单支付返回与 APP 公网通知验收”。

`apps/mobile` 是独立 Expo / React Native 工作区，提供服务首页、报修须知、原生 Stack 导航、主题、安全区与滚动布局，已完成浏览器预览和 Android 模拟器验证。

已接通真实登录、会话恢复、退出、授权设备列表/详情、文字报修、本人分页记录/详情、确认完成及维修任务查询/接单、文字处理结果。已接入设备二维码相机入口及手动编号查询，已接入报修详情拍照/相册补充照片及维修任务只读查看；管理员分派继续使用 Web 后台。设备与工单来自同一 NestJS/PostgreSQL，范围由服务端决定；现有 Web 与门户继续保留。

当前已支持维修员首版报价/修订、本人确认/拒绝、本人订单列表与独立详情；维修员可在任务详情开工和提交结果，由本人确认完成。原生端已接入 Android 原生 SDK 沙箱支付、服务端验签查单与未付款关单；旧本地模拟 API 和历史记录保留，正常界面不再创建本地模拟支付。本人可取消符合条件的待开工订单，旧本地记录仍支持全额模拟退款申请与结果查询；RN 已支持本人沙箱退款申请与结果查询；真实资金和原生管理员执行未开放。

异地受限入口现支持报价协商、本人订单查询/取消和维修履约；仅开放本人支付状态读取供取消判断，不开放支付/退款写操作或支付宝 SDK。入口边界与检查命令见 [异地移动端内测](REMOTE_MOBILE_TEST.md)。本机原生 API、临时 HTTPS 和实际手机操作分别验收，不能相互替代。

## 技术与目录

### 共享确认弹窗的窄屏按钮（2026-11-22）

MutationModal 按窗口宽度与系统字体缩放决定按钮排列：有效宽度不足 480 时，主按钮在上、取消在下，均占满弹窗内容宽度；宽屏保留取消左侧、主按钮右侧的并排布局。纵向按钮不使用 flex: 1 拉伸高度，仍保留共享最小点击高度。ActionButton 文本居中并允许在自身容器内收缩布局，保留系统字号与完整文案，不用缩字、截断或省略号掩盖空间不足。

确认报价的原文案“确认报价并生成订单”在 320dp、360dp/1.3 倍字体的原生模拟器弹窗中均保持单行，600dp 下并排展示；实际截图与按钮边界已核对。三种尺寸验证后恢复原屏幕及字体设置。复用原生报价确认流程回归取消不写入、响应丢失后保持相同请求意图重试及唯一订单快照，均通过；接口版次、金额和归属回归通过。提交期间的禁用、返回键保护与业务请求参数不变。本次以用户提供的真机截图定位问题，模拟器验证不能替代修复后实体手机回看。

本轮 check:mobile、Android/Web 导出、根构建、统一微前端构建、RN Web 与默认 Expo Go 界面回归通过。最初预览进程超时，恢复预览并在原生编译结束后串行复测通过；未放宽断言。无线内测 APK 已按原地址重建，未处理或更换隧道；产物与手机覆盖安装指引保留在本机私有文档。修复后的实体手机回看仍待实际操作。

### Android 原生支付

已接入 Android 原生 SDK 沙箱支付；模块、接口、安装包和实际验收证据见本文末尾“Android 原生支付宝支付”。真实资金与 iOS 支付尚未接入。

- Expo SDK 57、React Native 0.86.3、React 19.2.3、TypeScript 和 Expo Router；遵循 SDK 推荐版本组合。当前 Expo Go 设备兼容策略见 [Expo 创建项目说明](https://docs.expo.dev/get-started/create-a-project/) 与 [SDK 版本对应表](https://docs.expo.dev/versions/v57.0.0/)。
- npm workspaces 与根锁文件管理依赖。Web/门户继续使用各自的 React 版本，不全局替换 React；native 动画、Worklets 和手势依赖固定为 SDK 57 兼容组合，根 overrides 避免 transitive peer 引入其他 SDK 版本。
- Metro 使用 `expo/metro-config` 默认 monorepo 配置，启用 Expo 自动模块解析，没有手写 React 别名或旧式 watchFolders。规则见 [Expo monorepo 说明](https://docs.expo.dev/guides/monorepos/)。
- 界面使用 React Native 的 View、Text、Pressable、ScrollView 和 StyleSheet；不导入 Ant Design Web、CSS Modules、DOM 或浏览器存储。共享契约依赖 `packages/contracts`，当前服务角色说明使用共用 Role 类型。

```text
apps/mobile/
├─ app.config.ts          # 本地 APK 模式配置，默认保留 app.json
├─ plugins/               # 局部 Android 内测签名与权限插件
├─ app.json
├─ metro.config.cjs
├─ package.json
├─ tsconfig.json
└─ src/
   ├─ app/
   │  ├─ _layout.tsx       # Provider、Stack 与状态栏
   │  ├─ index.tsx         # 服务首页路由
   │  ├─ guide.tsx         # 报修须知路由
   │  ├─ login.tsx         # 原生登录
   │  └─ (service)/       # 受保护设备路由
   ├─ features/auth/     # api.ts、会话生命周期、SecureStore 与登录
   ├─ features/devices/  # api.ts、授权列表/详情与业务 Hook
   ├─ features/tickets/  # api.ts、报修表单、本人列表/详情与只读工单组件
   ├─ features/tasks/    # api.ts、本人任务、筛选、详情、接单与结果表单
   ├─ features/service/
   │  ├─ HomeScreen.tsx
   │  ├─ GuideScreen.tsx
   │  └─ content.ts       # 流程与角色说明
   └─ shared/
      ├─ theme.ts         # 颜色、字号、行高、间距、圆角与控件尺寸
      ├─ constants/       # 跨业务角色名称等常量
      ├─ api/             # 地址、Bearer 传输、超时与错误
      ├─ hooks/           # 通用读取/写入的取消、防重复操作和清理
      ├─ styles/          # 跨业务正文、说明及错误文字样式
      └─ components/      # Screen、ContentCard、ActionButton、MutationModal
```

路由文件只组装或导出页面。公共组件不依赖业务内容；后续身份、设备与工单按实际功能增加模块，不预建空页面和按钮。

### 模块扩展约定

- 每个业务模块的 `api.ts` 集中接口路径、参数和共享传输类型；页面使用 `useDevices`、`useDevice` 等业务 Hook，不拼接 HTTP 地址。Hook 负责请求状态、取消和清理，业务 API 不保存界面状态。
- 本人报修请求的分页大小由 `features/tickets/constants.ts` 的 `TICKET_PAGE_SIZE` 管理，任务请求沿用 `features/tasks/constants.ts` 的 `TASK_PAGE_SIZE`；当前均为 10 条。分页按钮按服务端返回的 pageSize/total 判断，不在页面重复固定每页数量，也不跨端强制共用配置。
- 认证模块的 API 负责登录、身份核对与撤销；SessionProvider 管理会话生命周期和统一鉴权读取/写入。设备 API 接收鉴权读取函数，不读取 SecureStore、不复制 401 处理，也不把凭据传给页面。
- `shared/api` 只负责地址、HTTP 与通用错误，不导入业务模块。`shared/constants/roles.ts` 保存跨页面角色名称，须知中的职责说明保留在 `features/service/content.ts`；角色文案不构成访问权限判断。
- 公共颜色、字号、行高、间距、圆角与控件尺寸统一使用 theme；页面特有尺寸保留在局部 StyleSheet。业务模块按实际规模增加 `components/`、`hooks/` 等子目录，不为后续设想预建目录。
- 新增报修、任务、账号功能分别放入对应 feature，路由放入 app；只依赖其他模块明确提供的入口。跨端继续只共享契约与适用的纯规则，不从后台或门户导入组件、存储和导航。

`Screen` 的可选 footer 用于页面末尾操作：短内容时靠底，长内容时随页面滚动，保留安全区和底部间距。`Screen` 支持 `dense` 收紧边距；`ActionButton` 支持 `compact`；`ContentCard` 可带 eyebrow/extra；`LoadFeedback` 可带重试。这些为可选参数，旧调用保持兼容。我的设备与我的任务均将「退出登录」放在导航栏右上角（`SessionHeaderAction`），主列表不展示返回箭头。

“我的设备”页：顶部账号摘要，扫码为主操作，报修/订单/任务为次级入口，设备列表区旁放置刷新，卡片展示编号、启用状态与位置摘要，详情为文字入口；加载/空态/错误可重试，不改变鉴权与接口行为。

本轮视觉验收：`tsc --noEmit`、`build:mobile`、`verify:mobile-ui`、`verify:mobile-auth-android`、`verify:mobile-android` 通过。模拟器 Expo Go 登录后核对账号摘要、扫码主按钮、次级导航芯片、授权设备列表/状态徽章、详情文字入口、刷新与退出；截图见 [我的设备](screenshots/mobile-android-devices.png)。`check:mobile` 仍因既有 Expo 小版本差异（expo install --check）未升依赖而告警失败，类型检查本身通过。本轮未重建 APK、未做真机或 RN Web 登录业务验收；RN Web 仅跑了公开页 `verify:mobile-ui`。

“我的报修”页：区块标题与紧凑刷新并列，去掉多余全宽返回按钮（依赖导航返回）；空态与错误重试完善。共用 `TicketCard` 改为编号 eyebrow、状态徽章与文字详情入口，任务列表同步受益但不改任务页布局；`Pagination` 翻页按钮改为 compact。

报修列表视觉验收：`tsc --noEmit`、`build:mobile`、`verify:mobile-ui`、`verify:mobile-tickets-android` 通过。模拟器 Expo Go 核对本人报修区、刷新、状态徽章、详情入口、跨账号隔离及报修提交流程；截图见 [我的报修](screenshots/mobile-android-my-tickets.png)。未改详情页布局，未重建 APK，未做真机验收。

“我的订单”页：区块标题与紧凑刷新并列；状态筛选改为选中高亮的芯片（仍走 URL page/status）；卡片用报修标题 eyebrow、订单号、状态徽章、金额与文字详情入口；空态区分全部/筛选，错误可重试。未改订单详情、支付或取消流程。

订单列表视觉验收：`tsc --noEmit`、`build:mobile`、`verify:mobile-ui` 通过；模拟器 Expo Go 登录后核对本人订单区、筛选芯片、刷新与详情入口，截图见 [我的订单](screenshots/mobile-android-my-orders.png)、[筛选](screenshots/mobile-android-my-orders-filtered.png)。未重建 APK，未做真机验收。

“我的任务”页：账号摘要卡片、本人任务区与紧凑刷新并列；状态筛选改为共用 `FilterChip`；空态区分全部/筛选，错误可重试；列表复用已收紧的 `TicketCard`（查看任务详情）。订单页筛选同步改为该公共芯片。未改任务详情、接单或结果提交流程。

任务列表视觉验收：`tsc --noEmit`、`build:mobile`、`verify:mobile-ui`、`verify:mobile-tasks-android` 通过；模拟器 Expo Go 核对账号摘要、筛选芯片、刷新与任务卡片，截图见 [我的任务](screenshots/mobile-android-my-tasks.png)、[筛选](screenshots/mobile-android-my-tasks-filtered.png)。未重建 APK，未做真机验收。

登录页：隐藏 Stack 顶栏，页面自带安全区；与首页一致的品牌 eyebrow、主标题「登录设备服务」、说明与强调条；表单区保留账号/密码标签与登录按钮，Web 仍仅预览提示。会话恢复反馈页同步收紧文案与重试入口。不改变 SecureStore、鉴权跳转或账号切换清理。

报修详情：顶栏右侧提供「刷新报修详情」图标按钮刷新整页；去掉页内全宽刷新与「返回我的报修」，返回依赖导航返回。报价区「刷新报价与订单」只重读报价/订单/支付局部，确认/拒绝/取消仍回写整页。`useApiResource` 刷新时保留旧数据，仅在请求函数变更时清空，避免内容塌陷导致 ScrollView 回顶。

订单详情同样改为顶栏「刷新订单详情」图标，去掉页内刷新与「返回我的订单」；「取消订单」放回「服务订单」卡片内，与报修详情报价区一致。

取消订单：入口改为卡片内紧凑次级按钮；弹窗摘要行距收紧，说明与原因输入对齐退款/拒绝报价表单密度；底部取消/确认同一行。保留原校验、UUID 意图与关闭重读语义。视觉验收：`tsc --noEmit`、`verify:mobile-order-cancellations-android` 通过；未重建 APK。

扫码查看设备：说明 +「相机扫码」「手动输入」分区卡片；保留开启相机/重新扫码/查看设备与原无障碍标签；维修员仅提示不可用，去掉返回任务大按钮。不改扫码协议、去重与权限校验。

扫码视觉验收：`tsc --noEmit`、`build:mobile`、`verify:mobile-ui`、`verify:device-scan-android` 通过；模拟器 Expo Go 手动输入查询与权限拒绝已核对，截图见 [扫码页](screenshots/mobile-android-device-scan.png)。光学识别与实体相机未在本轮重验；未重建 APK。

设备详情：顶栏「刷新详情」图标；卡片用编号 eyebrow、启用/停用徽章与类别/型号/位置摘要；报修用户且启用时保留主按钮「发起文字报修」，停用给出说明。去掉页内刷新按钮。

设备详情视觉验收：`tsc --noEmit`、`build:mobile`、`verify:mobile-auth-android` 通过；模拟器核对详情卡片与报修入口，截图见 [设备详情](screenshots/mobile-android-device-detail.png)。未重建 APK，未做真机验收。

首页：收紧品牌区与流程卡片，主 CTA「进入设备服务」保留，须知改为次级紧凑按钮；能力说明更新为已支持扫码与现场照片，管理员分派仍指向 Web。

首页视觉验收：`tsc --noEmit`、`build:mobile`、`verify:mobile-ui`、`verify:mobile-android` 通过；截图见 [首页](screenshots/mobile-android-home.png)。未重建 APK，未做真机验收。

报修须知：收紧分区卡片与角色说明字号层级；能力说明与首页一致，已支持扫码与现场照片；保留「提交前准备」「服务角色与访问范围」「维修完成后」标题。

须知视觉验收：`tsc --noEmit`、`build:mobile`、`verify:mobile-ui`、`verify:mobile-android` 通过；截图见 [须知](screenshots/mobile-android-guide.png)、[Web 须知](screenshots/mobile-web-guide.png)。未重建 APK，未做真机验收。

提交报修：设备摘要卡片 +「报修内容」表单区；优先级改为芯片；保留问题标题/描述无障碍标签与「提交报修」；去掉「查看我的报修」大按钮。不改 UUID 防重与离页取消语义。

提交报修视觉验收：`tsc --noEmit`、`build:mobile`、`verify:mobile-tickets-android` 通过；截图见 [报修表单](screenshots/mobile-android-repair.png)。未重建 APK，未做真机验收。

任务详情：与报修详情一致，使用系统返回箭头；顶栏右侧「刷新任务详情」刷新整页。去掉页内全宽刷新/返回。报价/订单分区局部刷新按钮放在对应卡片内；接单与结果提交成功仍回写整页。

登录视觉验收：`tsc --noEmit`、`build:mobile`、`verify:mobile-ui`、`verify:mobile-auth-android` 通过；模拟器 Expo Go 核对登录文案、错误密码拒绝、会话恢复与退出，截图见 [账号登录](screenshots/mobile-android-login.png)。未重建 APK，未做真机验收。

## 启动与构建

异地 Android 独立安装包、局部构建工具链、专用测试账号及受限 HTTPS 入口另见 [异地移动端内测](REMOTE_MOBILE_TEST.md)。JS 静态导出与 APK 验收分别记录；默认 Expo Go 入口仍保留。

使用根目录依赖与锁文件。当前 Windows 环境通过 `scripts/npm-local.ps1` 执行 npm，缓存与临时文件保存在项目 `.local`。

```sh
npm run dev:mobile         # 本地 Metro，8081 端口
npm run dev:mobile:android # 自动连接已打开的模拟器、启动/复用 Metro 并打开项目
npm run dev:mobile:web     # RN Web 独立预览，8082 端口
npm run check:mobile      # TypeScript 与 Expo 依赖版本检查
npm run build:mobile      # Android JS bundle + Web 静态导出
npm run verify:mobile-ui  # 已启动 Metro 时检查 Web 预览
npm run verify:mobile-api # 原生接口、归属、撤销与浏览器边界
npm run verify:mobile-auth-android # 模拟器真实认证与设备链路
npm run verify:mobile-tickets # 原生报修权限、分页与并发防重
npm run verify:mobile-tickets-android # 原生表单、重试和本人记录
npm run verify:mobile-confirmations # 原生确认的归属、版本和并发重放
npm run verify:mobile-confirmations-android # 原生确认框、取消、异常重试和过期页面
npm run verify:mobile-tasks # 原生任务归属、分页筛选、接单防重
npm run verify:mobile-tasks-android # 原生维修角色、任务卡片、取消与异常重试
npm run verify:mobile-results # 原生结果的内容、版本、权限与并发防重
npm run verify:mobile-results-android # 原生结果表单、重试与用户确认闭环
npm run verify:mobile-photos # 图片格式、容量、权限、状态和并发防重
npm run verify:mobile-photos-android # 原生选图、上传重试、恢复与维修人员查看
npm run test:device-tags # 标签协议、版本与外链拒绝
npm run verify:device-scan-api # 编号查询及四角色数据权限
npm run verify:device-scan-ui # Web 设备标签和窄屏布局
npm run verify:device-scan-android # 原生编号/标签输入和授权详情
npm run verify:device-camera-android # 相机预览、输入暂停和权限拒绝
```

RN Web 预览地址为 `http://127.0.0.1:8082`，原生调试使用 8081；两个开发命令可同时运行，React 后台仍使用 5173。脚本禁止自动打开系统浏览器，可手动打开预览链接。

`build:mobile` 的静态导出分别位于 `apps/mobile/dist/android` 与 `apps/mobile/dist/web`，Android 导出仅为 JS/Hermes bundle 和资源。另已交付本地签名的独立 Android 内测 APK，产物、密钥、工具链与端点配置均留在 `.local`；使用 `build:mobile:apk` 与 `verify:mobile-apk:android`，边界见 [异地移动端内测](REMOTE_MOBILE_TEST.md)。根 `npm run build` 继续覆盖 Web/API/门户；没有调用云构建或生成 AAB。

`.expo`、`node_modules`、`dist`、私有环境、下载文件及工具路径配置均配置忽略；不提交运行容器 APK、模拟器镜像或缓存。

## Android 模拟器

原 Expo Go 验证复用 MuMu Android 15 及其 ADB，通过 [Expo 官方 SDK 57 下载入口](https://expo.dev/go?sdkVersion=57&platform=android&device=false)取得运行容器。独立 APK 阶段另在项目 `.local` 配置命令行 SDK/JDK/Gradle，不安装 Android Studio、不改系统环境；MuMu 仍复用原实例，专用 ADB 服务端口可通过本地配置的 `adbServerPort` 指定。无需 Expo 账号或收费构建服务。

ADB 工具绝对路径与设备 serial 放在被忽略的 `.local/android-device.json`，键名分别为 `adbPath`、`serial`；也可通过 `DSH_ADB_PATH`、`DSH_ANDROID_SERIAL` 指定。公开文件不保存个人安装路径。

1. 启动已有模拟器，并确保 `adb devices` 可识别目标实例。
2. 安装 SDK 57 对应的 Expo Go，首次进入时完成并关闭其开发菜单提示。
3. 执行 `npm run dev:mobile:android`，自动连接配置中的模拟器并启动/复用 8081 Metro，然后打开项目。新启动 Metro 时保持窗口运行；复用时保持原 Metro 窗口运行。数据库与 API 仍按 API_SETUP.md 启动。也可在已启动原生 Metro 时单独执行以下命令：

```sh
npm run open:mobile:android    # ADB reverse 转发本机 8081/3001，并打开本项目
npm run verify:mobile-android  # 原生首页、触摸导航、Android 返回与截图
```

ADB reverse 转发 Metro 8081 和 API 3001，后端仍监听本机地址；不开放 LAN/公网或放宽 Web Origin 校验。`EXPO_PUBLIC_API_URL` 仅配置公开 API 地址（默认 `http://127.0.0.1:3001/api`），不得放入密码或令牌。

## 原生身份与接口边界

- `/api/mobile/auth/login`、`me`、`logout` 使用独立原生传输适配；授权设备读取为 `/api/mobile/devices` 和 `/:id`。控制器复用 AuthService、DevicesService，不复制密码校验、会话存储或设备归属规则，不增加数据库表。
- 登录返回短期不透明 Bearer 凭据，服务端只保存摘要，沿用两小时有效期、停用检查与撤销。原生端用 [Expo SecureStore](https://docs.expo.dev/versions/latest/sdk/securestore/) 保存，不写日志、URL、普通存储或共享包常量。退出先撤销服务端会话，再清除本机身份；失败明确反馈。
- 冷启动与回前台校验身份；已有会话在复核期间保留路由，避免系统权限弹窗返回后重建设备页。401 清除持久凭据和设备数据，切换账号重新查询；复核网络失败阻止业务访问并显示重试。请求设定超时、离页取消读取，写操作不自动重试。
- 原生接口拒绝 Origin、Cookie 和 Fetch Metadata 浏览器标头；既有 Web 继续 Cookie + Origin，不能用 Bearer 登录 Web 接口。此传输约束不构成设备真实性证明，身份仍依赖凭据校验。
- RN Web 仅用于公开页面预览，禁用原生账号登录；不将 Bearer 写入 localStorage，不借用 Web Origin 绕过原生接口边界。

MuMu Android 15 的 uiautomator 可能在写完 XML 后以 135/139 退出。验证适配只在输出明确写入成功、旧文件已删除且新 XML 完整时读取；其他失败仍报错，不使用旧快照通过验收。Expo Go 保留页面和滚动位置，检查脚本会恢复本项目首页后再执行导航。

## 文字报修与本人记录

- 入口为设备详情中的“发起文字报修”和设备列表中的“我的报修”；仅报修用户开放，停用设备不显示创建入口。本人列表每页 10 条，支持分页、刷新及详情直达。
- 原生接口为 POST `/api/mobile/tickets`、GET `/api/mobile/tickets/mine`、GET `/api/mobile/tickets/:id`；NativeTicketsController 复用既有 DTO 与 TicketsService。角色、设备授权、启用状态、初始状态、本人归属、分页及并发防重由服务端裁决，不新增表或迁移。
- 表单使用 SDK 57 对应的 [Expo Crypto](https://docs.expo.dev/versions/latest/sdk/crypto/) 生成 UUID v4；同一规范化内容重试沿用提交编号，不自动重试写请求。更改内容后再次提交产生新意图；离页后编号不持久化，结果不明应先核对本人记录，不视为离线同步。
- SessionProvider 统一处理鉴权读取与写入的 401 清理；业务 API 不接触凭据。设备和工单共用 `useApiResource` 的读取、取消与卸载清理，报修意图留在表单内，不放入通用请求层。
- 详情读取已有分派、接单、处理结果和确认记录。本人且有结果的待确认工单可通过原生弹窗验收；入口使用 canConfirmTicket，服务端独立验证身份、归属、状态、结果存在性与版本。

## 本人确认完成

公共 MutationModal 的正文独立滚动；错误提示在上，取消与提交按钮同一行并排；正文区边距与段落间距收紧，避免长表单将按钮裁切在圆角边缘。接单、确认、取消订单和结果表单统一沿用此布局。

- POST `/api/mobile/tickets/:id/confirm` 复用 ConfirmTicketDto 与 TicketConfirmationsService，不增加表、迁移或通用状态修改接口。请求仅带 UUID v4 requestId 与 expectedVersion；状态和确认人、时间由服务端事务写入。
- `ConfirmTicketAction` 组织入口与业务意图，公共 `MutationModal` 只处理展示、提交状态和关闭；原生 [Modal](https://reactnative.dev/docs/modal) 的 Android 返回关闭也受 pending 限制。内容可滚动，样式沿用公共主题。
- 单次窗口的 UUID 与原版本保持不变，响应不明可重试；提交期间禁止重复点击、取消或返回关闭。关闭窗口后重新读取详情，版本冲突不在本地强制修改状态。切换路由或账号会卸载弹窗并取消请求，但取消请求不等于业务回滚。
- 模拟器验收使用本地网关丢弃一条成功响应并返回 502，验证同意图重试只有一条确认记录；同时验证取消不改变状态、冷启动恢复、其他端已完成后的旧页面冲突与刷新。网关仅临时转发模拟器端口，结束后恢复转发并按本轮随机 ID 清理。
- 截图：[确认窗口](screenshots/mobile-android-confirm-dialog.png)、[完成详情](screenshots/mobile-android-confirmed.png)。图中工单及维修员是临时验收数据，不是生产案例。

## 维修任务与接单

- 维修人员登录后进入 `/tasks`，也可从设备页进入“我的任务”。列表支持本人计数、状态筛选、分页和空态；返回列表时刷新真实状态，切换筛选回到第一页。详情为 `/tasks/[id]`。
- 任务列表的退出操作固定在导航栏右上角，长列表滚动后仍可访问；失败通过原生提示反馈。主列表不展示返回箭头。详情使用 dismissTo 返回栈内已有列表，保留筛选与分页；详情直达且栈内没有列表时才替换为列表，避免重复堆叠同名页面。
- 原生接口为 GET `/api/mobile/tasks`、GET `/api/mobile/tasks/:id`、POST `/api/mobile/tasks/:id/accept`；复用 TaskTicketsService、StatusTicketsQueryDto 和 AcceptTicketDto，不增加表或迁移。列表与计数共用当前 assigneeId 条件；旧接单意图重放仍检查当前归属。
- 任务只展示必要设备摘要，不扩大独立设备台账权限。非维修角色被服务端拒绝；跨维修人员和不存在的任务统一返回 404。
- 只有待接单且未接单的任务显示接单动作。窗口内保留原 requestId/expectedVersion，取消不修改状态，关闭后重新查询；成功读取实际处理中状态与接单人、时间。处理中任务已接通文字处理结果提交。
- 任务卡片和详情使用工单模块的只读 TicketCard、TicketRecordDetails；动作和 API 留在 tasks。任务与设备主列表导航栏共用 SessionHeaderAction 退出。共用文字样式、LoadFeedback、useApiResource 与 useApiMutation。公共提交 Hook 只处理防重复点击、取消和卸载清理，业务意图不进入公共层。

## 文字处理结果

- 处理中且未提交结果的本人任务显示“提交处理结果”，表单沿用 MutationModal/useApiMutation，输入归业务组件管理。说明去空白后必须非空且最多 2000 字符，保留内部换行；提交后变为待用户确认。
- POST `/api/mobile/tasks/:id/result` 仅适配原生传输，复用 SubmitTicketResultDto 与 TaskResultsService；角色、当前 assigneeId、状态、版本、规范化说明与幂等重放由既有服务校验。没有增加表、迁移或覆盖结果接口。
- 同一窗口内的相同规范化说明保持原 UUID 和 expectedVersion；说明变化后再次提交是新意图，不能覆盖已提交内容。取消或关闭重开清空输入，关闭后查询实际状态；冲突时保留输入，不能强制覆盖其他端的结果。
- 状态、处理说明、人员及时间从同一记录读取，报修用户可在原生本人详情核对并确认完成。管理员分派仍由 Web 后台负责，原生两种业务角色已贯通文字闭环。

## 缓存与磁盘约束

- npm、TEMP/TMP、浏览器配置、Expo 用户设置、ADB 用户目录和 Gradle 用户缓存均通过启动脚本指向 `.local`，不安装全局 CLI。
- Expo CLI 57 的用户目录使用进程级 `__UNSAFE_EXPO_HOME_DIRECTORY` 覆盖；该设置只由启动脚本传入，不放入项目 `.env` 或客户端变量。
- RN DevTools 的 DotSlash 在 Windows 使用系统 Known Folder 路径，需要单独设置 `DOTSLASH_CACHE`。本地脚本已将其指向 `.local/dotslash`；说明见 [DotSlash 缓存配置](https://github.com/facebook/dotslash/blob/main/website/docs/flags.md)。
- 缓存位置以底层工具实际报告为准；仅设置 APPDATA/TEMP 不能保证 Expo 与 DotSlash 使用项目目录。

## 验证记录与边界

2026-11-06～2026-11-08；Expo Go 与独立 APK 结果分别记录：

| 验证项 | 当前结果 |
| --- | --- |
| TypeScript、Expo 依赖检查、native 依赖树 | 通过，SDK 57 native 库一致 |
| Android JS/Hermes bundle 导出 | 通过 |
| React Native Web 导出与 390px 浏览器预览 | 通过，包含路由、刷新、返回和无运行错误检查 |
| MuMu Android 15 + Expo Go | 通过原生首页/须知，以及真实登录、设备详情、冷启动恢复、退出撤销、账号隔离与 401 清理 |
| 实体 Android 手机、iPhone | 未验证 |
| 本项目独立 APK | 已生成本地签名 release 包，MuMu Android 15 通过 HTTPS 文字闭环；相机/相册、本包光学识别与实体手机待验证 |
| AAB、原生开发构建 | 未生成，未发布商店 |
| 原生鉴权与授权设备 API | 已接入，接口边界与账号归属验证通过 |
| 原生文字报修、本人分页记录与详情 | 已接入；服务端权限与八路并发防重验证通过 |
| 原生报修异常重试与记录恢复 | MuMu + Expo Go 验证通过：网关丢弃成功响应后同意图重试只留一单，详情冷启动恢复，跨账号详情拒绝 |
| 原生确认完成 | 已接入；角色/归属、版本、八路重放及模拟器取消、异常重试、过期页面刷新通过 |
| 原生任务查询与接单 API | 已接入；本人计数/筛选、角色与归属、版本、八路防重和历史意图重放验证通过 |
| 原生任务与接单模拟器 | 通过维修角色登录、状态筛选、取消、异常重试、冷启动、过期版本与跨维修账号隔离 |
| 原生文字处理结果 API | 已接入；内容校验、归属、版本、八路防重、三角色一致性与终结状态重放验证通过 |
| 原生处理结果模拟器 | 通过空内容禁用、取消清理、多行说明、异常重试、冷启动、过期输入保留与报修用户确认闭环 |
| 设备标签与编号查询 | 已接入；协议、四角色权限、Web 二维码及模拟器手动输入验证通过 |
| 原生相机交互 | MuMu + Expo Go 通过相机就绪回调、输入暂停、拒绝权限后的手动查询；预览为灰色画面 |
| 光学识别 | 用户人工验证 MuMu 实时截屏扫码进入设备详情并完成文字闭环；实体摄像头扫码待验证 |
| 现场照片 | API 权限、格式与并发限制通过；MuMu + Expo Go 相册选择、取消、上传重试、冷启动恢复和维修人员查看通过；另验证虚拟系统相机拍摄返回及上传，实体摄像头仍待验证 |

截图：[原生登录](screenshots/mobile-android-login.png)、[授权设备](screenshots/mobile-android-devices.png)、[设备详情](screenshots/mobile-android-device-detail.png)、[模拟器首页](screenshots/mobile-android-home.png)、[模拟器须知](screenshots/mobile-android-guide.png)、[浏览器预览](screenshots/mobile-web-home.png)。模拟器结果与浏览器结果分别记录，不表示硬件设备通信或商业生产交付。

报修截图：[表单](screenshots/mobile-android-repair.png)、[本人列表](screenshots/mobile-android-my-tickets.png)、[报修详情](screenshots/mobile-android-ticket-detail.png)。图中随机标题为临时验收记录，脚本按本轮提交编号精确清理，人工记录不在清理范围内。

任务截图：[本人任务](screenshots/mobile-android-tasks.png)、[接单窗口](screenshots/mobile-android-accept-dialog.png)、[接单后详情](screenshots/mobile-android-task-accepted.png)。图中账号和工单为本轮临时验收数据，结束后精确清理。

处理结果截图：[结果表单](screenshots/mobile-android-result-form.png)、[提交后记录](screenshots/mobile-android-result-submitted.png)、[报修用户查看](screenshots/mobile-android-result-reporter.png)。图中工单和维修员为脚本生成的临时验收数据，测试后定向清理。

## 设备标签与扫码边界

- Web 真实设备详情通过 Ant Design QRCode 生成标签，格式为 `device-service-hub:v1:AC-001`；演示设备不生成真实标签。二维码只携带业务编号，不包含账号、令牌或授权；编号为 1～64 位 ASCII 字母、数字、点、下划线或短横线，首位为字母或数字。
- 纯编解码集中在 `@device-service-hub/contracts/device-tags` 子入口，Web 与 RN 共用。相机只接受明确版本的本平台标签，不打开或请求外部链接；手动输入同时接受设备编号和标签内容。
- 原生 GET `/api/mobile/devices/resolve?code=AC-001` 使用 NativeSessionGuard、DTO 和既有 DevicesService 数据范围。报修用户只能查授权设备；管理员沿用全设备范围；维修人员通过任务获取设备信息，不新增独立设备权限。不存在和无权访问统一返回 404；停用设备可读，但不提供报修入口。
- 相机由用户主动开启，仅请求相机权限；拒绝或启动失败时保留手动输入，永久拒绝提供系统设置入口。不请求麦克风，不保存或上传相机画面。`app.json` 的 camera 插件已进入独立 APK 原生构建；实体摄像头光学识别仍需真机验证。
- 识别回调同步锁定后暂停预览，再查询后端；失败需明确重新扫码。编辑编号暂停识别；离页、后台和查询期间卸载相机，读取请求在离页时取消，避免重复跳转与旧响应覆盖。
- MuMu + Expo Go 已验证编号及完整标签输入、授权查询、外链拒绝和越权提示；这些结果不表示相机实际解码成功。用户已人工验证 MuMu 实时截屏扫码 → 设备详情 → 报修及后续文字闭环；实体 Android/iPhone 摄像头扫码仍待验证。相机就绪回调、输入暂停、拒绝权限后手动查询已通过；先前自动验证相机预览为灰色；后续实时截屏扫码已通过用户人工验收，实体摄像头光学扫码仍待验证。权限验证结束后恢复 Expo Go 原有系统相机授权。

二维码截图：[Web 设备标签](screenshots/device-tag-desktop.png)、[窄屏标签](screenshots/device-tag-mobile.png)、[扫码入口](screenshots/mobile-android-device-scan.png)、[越权提示](screenshots/mobile-android-device-scan-denied.png)、[拒绝相机权限](screenshots/mobile-android-camera-denied.png)。

## 现场照片

已支持待分派工单拍照/相册补充照片，维修人员在本人任务只读查看。图片规则、磁盘与数据库边界及验证记录见 [TICKET_PHOTOS.md](TICKET_PHOTOS.md)。

## 后续验收边界

现场照片规则、原生入口及验证边界见 [TICKET_PHOTOS.md](TICKET_PHOTOS.md)。Web 管理员已支持现场照片查看，门户附件后置。微前端已集成 React 工单后台、Vue 设备台账及最小导航通信，见 [MICRO_FRONTENDS.md](MICRO_FRONTENDS.md)。RN 保持独立，独立 APK 已在 MuMu Android 15 通过 HTTPS 文字闭环验收；实体手机安装、摄像头扫码/拍照与 iOS 原生仍待验证。


## 维修员首版报价

任务详情的需报价分支已增加 features/quotes：api.ts 集中原生路径与契约，useTaskQuote 通过会话 Provider 的 request 读取，TaskQuoteSection 组合摘要与入口，SubmitQuoteAction 管理原生弹窗和动态条目，quoteForm 负责规范化与纯输入规则。未接单只读；处理中、没有报价和结果时可提交首版。已存在报价只读展示当前版与状态，拒绝后的修订继续在 Web 后台完成。

支持条目名称、整数数量、最多两位小数的元单价和备注，限制及整数分计算复用 contracts/quote-rules；预估合计不随请求提交，服务端重新计算。窗口固定原工单版本，同一规范化条目重试保留 Expo Crypto UUID，关闭/成功后重读任务与报价。会话账号、路由和刷新变化时取消读取并清理旧数据；非登录输入关闭 autofill。

GET/POST /api/mobile/tasks/:id/quote 使用 NativeSessionGuard 与 NativeClient，限定维修角色，复用 QuotesService 和 SubmitQuoteDto，当前分派范围、事务、版本、防重和重放归属校验与 Web 一致。维修员适配不开放报价决定或修订；报修用户的独立确认与订单快照适配见后文，支付未接入，不更改 Web Cookie/Origin 边界，也未扩大异地内测网关白名单。

verify:mobile-quotes 覆盖 Bearer/浏览器边界、角色/当前分派、DTO、金额、版本、同/异意图并发及归属变化后重放；test:mobile-quotes 覆盖原生表单规范化、价格精度和边界。构建导出与原生界面验收必须分别记录；本步没有数据库迁移，不把 Android bundle 当作模拟器或真机验收。

首轮无在线设备时的检查：全仓构建、check:mobile、build:mobile、verify:mobile-quotes、test:mobile-quotes、原报价规则/API、原移动鉴权/任务/结果、API/后台入口/原页面与基础 RN Web 导航回归通过。Expo 依赖校验在离线状态使用本地映射。ADB devices 未发现在线设备，因此未执行新增报价的 Android 界面验收、真机或 APK 验收；RN Web 的首页/须知回归不代表报价原生表单已验证。

### 首版报价 Android 验收（2026-11-11）

MuMu Android + Expo Go 运行 verify:mobile-quotes-android 通过：空名称、金额小数精度校验；取消重开清空；两条目合计 24101 分；本地网关仅注入一次提交成功后的错误响应，原内容重试保持 UUID/版本、数据库仅一条报价；重启应用后按当前任务回看待确认报价。已查看 mobile-quote-form-android.png 和 mobile-quote-saved-android.png。使用随机临时账号/工单，测试结束按 ID 清理并恢复原 API 端口映射。此次为模拟器 Expo Go，不是新 APK、实体真机或 iOS 结果。首轮脚本滑动落入文本框，已改为弹窗留白滚动。截图复核发现报价型任务误显示直接处理入口，已限制 canSubmitTaskResult 仅 direct 分支，并提示报价后到 Web 完成订单开工；新增 verify:mobile-quote-gate-android 确认 quoted 隐藏、direct 保留。修正后全仓与移动端构建、纯规则及独立原生入口检查通过。

## 报修用户报价确认与订单快照

本人报修详情的 quoted 分支已组合 MyQuoteSection，useMyQuote 使用会话 Provider 的 request 并行读取当前报价和该工单订单，账号/路由/刷新变化会取消旧请求。QuoteSummary 在维修员和报修用户入口复用；AcceptQuoteAction 使用原生 MutationModal/useApiMutation 与 Expo Crypto UUID，窗口固定原工单版本、报价 ID 与版次。同一窗口重试保留原意图；关闭或成功后重读报修、报价及订单，不将取消请求解释为事务回滚。

GET /api/mobile/tickets/:id/quote 与 GET /api/mobile/orders/by-ticket/:id 仅供本人读取；POST /api/mobile/tickets/:id/quote/accept 复用 OrdersService.acceptQuote 和 AcceptQuoteDto，不复制金额计算、事务或唯一订单规则。NativeClient/NativeSessionGuard 保留无浏览器来源 Cookie、仅 Bearer 的边界；管理员/维修员不能调用报修用户适配，跨用户返回 404。确认入口纯规则 canAcceptQuote 位于 contracts/quote-rules，门户与 RN 共用，不共享 UI 或存储。

订单快照通过 features/orders 的原生组件显示订单号、状态、报价版次、条目和金额。确认不代表付款或开工；本步没有 RN 报价拒绝/修订、独立订单列表、支付、取消或开工功能，也未扩展异地内测网关。无数据库迁移，无新框架或依赖。

verify:mobile-quote-confirmations 覆盖角色/本人范围、原生/浏览器边界、版次/版本校验、服务端快照、同意图并发唯一订单与归属变化后重放。原生交互验收使用 verify:mobile-quote-confirmations-android，构建和运行结果分别记录，不将 JS bundle 或 Web 首页回归记为原生确认验收。

### 本人确认 Android 验收（2026-11-11）

MuMu Android + Expo Go 的 verify:mobile-quote-confirmations-android 通过：确认弹窗展示固定版次与金额、取消不建单、成功响应丢失后同 UUID/版本/报价版次重试、数据库唯一订单、重启后回看订单快照并隐藏确认入口。已查看 mobile-quote-accept-dialog-android.png 与 mobile-quote-order-android.png。临时记录定向清理，API 端口映射已恢复。不是新 APK、真机或 iOS 验收，异地网关仍未扩展。

本人确认增量最终回归：全仓构建、RN 类型/依赖检查与 Android/Web bundle 导出、原生本人报价确认 API/Android 交互、原维修员报价 API、共享报价/原生表单规则、原订单事务、门户报价确认与鉴权、原生鉴权/完成确认、API/后台入口、原页面与基础 RN Web 导航、业务规则均通过。无数据库迁移，未新建外部资源或调用真实支付。

## 报价协商与本人订单查询（2026-11-11）

报修用户可以对待确认报价填写拒绝原因。维修员仅可从最新已拒绝且有审计记录的报价预填修订，表单共用 SubmitQuoteAction，发布生成新版、保留旧版，不覆盖用户曾决定的内容。拒绝和修订弹窗复用 MutationModal/useApiMutation，规范化内容和来源版次参与提交意图，同内容结果不明时保留 UUID，关闭重读。

原生 POST mobile/tickets/:id/quote/reject 与 POST mobile/tasks/:id/quote/revisions 分别复用 QuoteRejectionsService/RejectQuoteDto 和 QuotesService/ReviseQuoteDto，服务端维持当前归属、工单锁、版本条件更新与原事务边界。

报修用户在“我的设备”进入“我的订单”，状态和页码由路由参数管理；列表、总数与独立详情复用 OrdersService、OrdersQueryDto 和现有传输契约。features/orders 保存 API、读取 Hook、页面和状态常量；src/app 只导出路由。订单快照与关联工单处理记录只读，详情返回已有列表，不新增相同列表栈。读请求在账号/路由变化时取消并清理数据。管理员与维修员不能调用报修用户的订单适配。

本增量不含 RN 订单开工、取消、支付、异地网关扩展或新 APK；无数据库迁移。构建、接口和模拟器验证分别记录，既有真机安装包成果不覆盖本增量。

本增量验证：verify:mobile-quote-rejections 与 verify:mobile-negotiation 通过，覆盖角色和本人/当前分派范围、Origin 拒绝、原因规范化、版次与版本冲突、同意图防重、新旧报价保留、服务端金额和订单分页/详情隔离。两组对应 -android 套件通过，验证原因必填和提交回看、修订预填/第 2 版发布、订单入口/详情/返回和状态筛选；已核对 mobile-quote-reject-dialog-android.png、mobile-quote-rejected-android.png、mobile-quote-revision-dialog-android.png、mobile-quote-revised-android.png、mobile-orders-list-android.png、mobile-order-detail-android.png 和 mobile-orders-filtered-android.png。以上为 MuMu + Expo Go，不是独立 APK 或真机验证。

全仓构建、check:mobile、build:mobile 的 Android/Web bundle、报价及业务纯规则、原生首版/确认接口、原报价拒绝/修订/订单事务、鉴权及已连接 Web 页面、原页面与基础 RN Web 导航回归通过。Expo 依赖校验使用离线本地映射；没有执行新的安装包、iOS 或真实渠道验证。

基础 verify:mobile-android 同样通过，原生首页、触摸进入须知与 Android 返回正常。

## 报价型订单开工与履约

当前维修员在任务详情读取关联服务订单，待开工时通过 StartOrderAction 确认开工；已开工后复用 SubmitTaskResultAction 提交文字结果，报修用户仍用 ConfirmTicketAction 确认完成。新 TaskOrderSection 只负责读取与组合，订单与工单状态同步仍在既有 NestJS 事务中完成。直接处理任务保留原入口，未开工报价型任务不显示结果动作。Web/RN 开工与结果入口共用 contracts/order-rules 的纯规则，不共享界面或凭据。

GET mobile/tasks/:id/order 复用 OrdersService，POST mobile/orders/:id/start 复用 OrderStartsService/StartOrderDto；仅当前维修员，保留 NativeClient/NativeSessionGuard 的浏览器/原生边界。开工弹窗固定 UUID 和原工单版本，关闭重读，不自动重试写请求。取消/开工竞争、待处理退款门槛、审计和幂等沿用原服务。新增界面不引入数据库迁移或支付能力，也未扩展异地网关。

订单列表创建时间与快照中的确认/开工/取消时间共用 shared/utils/date，按设备本地时区显示 YYYY-MM-DD HH:mm:ss；ISO 中的 Z 仍表示 UTC，不能仅替换字符冒充本地时间。

本轮新增 verify:mobile-order-fulfillment 和对应 -android 套件通过：未开工结果门槛、当前维修员/本人范围、原生浏览器边界、DTO/版本、开工防重与取消竞争、订单/工单完成同步；模拟器覆盖开工关闭不写入、成功响应丢失后同 UUID/版本重试、文字结果提交、切换报修用户确认完成，以及创建时间格式。已核对 mobile-order-start-dialog-android.png、mobile-order-completed-android.png 与 mobile-order-created-time-android.png。证据为 MuMu + Expo Go；不包含新 APK、真机、iOS、真实支付或异地网关验证。

本轮全仓构建、check:mobile、Android/Web bundle 导出、test:mobile-dates、test:orders、test:mobile-quotes、test:business，以及既有 Web 开工/履约 API 与页面、原生结果/确认 API、鉴权与已连接入口、原页面和 RN Web 基础导航回归均通过。Expo 依赖校验使用离线本地映射。

既有 verify:mobile-results-android 与 verify:mobile-confirmations-android 均通过，覆盖直接处理结果表单清理、结果不明原意图重试、旧窗口冲突、重启回看和用户确认。已核对对应原生结果表单与完成记录截图。
基础 verify:mobile-android 通过：原生首页、触摸导航和 Android 返回正常。

## 本人订单取消

报修详情与独立订单详情共用 features/orders/CancelOrderAction，取消原因去首尾空白后 1～500 字符，复用 ORDER_LIMITS、MutationModal/useApiMutation 与 Expo Crypto UUID。同一规范化原因在结果不明时保持原意图，原因变化才生成新 UUID；关闭、成功或账号/对象变化时清理输入并重读。订单详情通过本人报修接口读取当前工单版本，不将只读订单摘要当成提交版本。

POST mobile/orders/:id/cancel 仅报修用户，复用 OrderCancellationsService 和 CancelOrderDto。服务端仍按本人归属、待开工状态、工单版本及支付状态校验；状态、取消审计和 pending 模拟支付关闭共用既有事务。开工后不能取消，已模拟成功时拒绝并整体回滚。RN 不读取金融记录，取消入口先按订单/工单状态判断，最终以服务端为准；页面说明已模拟成功应在门户查看退款。

canCancelOrder 从门户移到 contracts/order-rules，门户与 RN 使用相同的纯入口规则，不共享 UI 或会话。订单/工单取消记录只读回看，原报价与金额快照保持。无数据库迁移、异地网关扩展、RN 支付或新 APK。

本轮 verify:mobile-order-cancellations 与对应 -android 套件通过：原因校验/规范化、当前归属和原生浏览器边界、版本冲突、六路相同意图只写一条审计、pending 模拟单关闭、模拟成功后的取消回滚、开工竞争；Android 覆盖关闭不写入/重开清空、响应丢失原意图重试、重启回看，以及已开工旧窗口冲突、关闭重读隐藏入口。已核对 mobile-order-cancel-dialog-android.png、mobile-order-cancelled-android.png、mobile-order-cancel-conflict-android.png 与 mobile-order-cancel-after-start-android.png。类型/依赖、业务/订单纯规则和 Android/Web bundle 检查通过；证据为 MuMu + Expo Go，不代表新 APK、真机、iOS 或真实交易验收。

全仓构建、原取消 API/门户界面、报价确认/订单、开工、模拟成功及取消互斥、门户与 API 鉴权、已连接入口、原页面、RN Web 基础导航和基础 Android 导航回归均通过。临时记录定向清理，模拟器 API 映射恢复；本增量未生成新安装包。

## 本地模拟支付

报修用户在独立订单详情读取本人模拟支付记录，创建待支付单、确认本地模拟成功、刷新查单并查看超时关闭。创建与成功确认分别组织 Action 和弹窗，共用 MutationModal/useApiMutation；创建 UUID 在窗口内固定，金额不随请求提交。成功确认绑定原订单/支付单 ID，以服务端终态幂等，不能把客户端跳转或按钮反馈作为结果。关闭、成功后重读订单、工单与支付记录；结果不明不自动重试写请求。

原生 NativePaymentsController 仅提供本人 GET/POST mobile/orders/:id/payments 与 POST mobile/orders/:id/payments/:paymentId/mock-success，复用 PaymentsService 和 CreateMockPaymentDto。金额/币种来自服务端快照，取消/确认共用原工单锁，超时关闭使用数据库时钟。支付记录与维修状态分别显示，页面不依赖手机时钟决定成功或超时，不新增定时任务。创建新单必须使用新 UUID，原创建意图重放保持原记录。

features/payments 集中请求、账号绑定读取 Hook、入口规则、记录展示与动作；订单详情负责组合。读取失败仍可显示订单摘要，但不开放取消/创建/确认；报修详情同样读取本人支付状态后决定取消入口。账号/订单切换取消旧读取，不在本模块保存凭据，不向维修员开放金融接口。当前退款能力见后续“模拟退款申请与查询”章节；管理员处理仍在 Web，不开放原生处理入口。

本增量是本地模拟，不是微信/支付宝沙箱或真实交易；不集成真实支付 SDK，不调用外部支付服务。无数据库迁移、异地网关扩展、新 APK、真机或 iOS 新增验收。

verify:mobile-payments 与 verify:mobile-payments-android 已通过。原生接口覆盖本人/角色/浏览器边界、创建 DTO、金额/币种快照、同意图并发唯一记录、成功终态幂等、取消竞争、数据库时钟超时及新意图重新创建。Android 覆盖两个弹窗关闭不写入、创建 UUID 与成功支付单 ID 的响应丢失重试、冷启动回看、两处取消入口隐藏、刷新超时关闭与重新创建。超时场景仅调整本轮临时支付记录的截止时间，正常新单仍验证为 15 分钟有效期。

已核对 mobile-payment-create-dialog-android.png、mobile-payment-pending-android.png、mobile-payment-confirm-dialog-android.png、mobile-payment-succeeded-android.png、mobile-payment-ticket-gate-android.png 和 mobile-payment-expired-android.png。以上为 MuMu + Expo Go，不属于独立安装包、真机、沙箱或真实支付验证。类型/依赖检查、业务规则和 Android/Web 导出通过。

本轮全仓构建、原模拟支付 API/界面、模拟成功、模拟超时、订单取消/查询、门户与 API 鉴权、原生取消/报价确认 API、已连接入口及原页面回归通过。原生取消交互和基础 Android 导航同样通过；临时记录定向清理，模拟器 API 映射恢复。真实渠道、原生退款命令及新安装包未纳入本轮交付。

## 模拟退款申请与查询

报修用户在独立订单详情的已模拟成功支付单中申请全额模拟退款。RequestMockRefundAction 管理原因与提交意图，RefundSummary 展示待处理或模拟成功、金额、原因、申请时间及处理人/时间。申请不会立即结束订单或变更原支付事实；只有管理员通过现有 Web 操作记录模拟退款成功，订单与工单才按原事务一起结束。申请待处理期间服务端阻止开工。

POST mobile/orders/:id/payments/:paymentId/refund 复用 RefundRequestsService 和 RequestMockRefundDto；原生适配只允许本人申请，不提供管理员处理路由。GET 本人支付记录复用原查询返回退款及处理记录。金额不随请求提交，取自原支付单；规范化原因与 Expo UUID 绑定，同原因结果不明时原意图重试，原因变化才生成新 UUID。关闭、成功和账号/对象变化会清理窗口并重读实际状态，取消请求不等于回滚。

contracts/payment-rules 提供 REFUND_LIMITS.reason 与 canRequestMockRefund，供 API DTO、门户和 RN 按实际职责共用，根入口仍只有类型。仅当前订单待开工、支付已模拟成功且没有退款申请时展示入口；服务端独立校验当前归属、状态、金额和并发。确认模拟成功弹窗已增加支付单编号与金额核对提示。非登录原因输入禁用 autofill，纵向间距沿用紧凑布局和主题 Token。

本增量不修改数据库结构，不接真实退款渠道，不开放原生管理员处理，不扩展异地网关或生成新 APK。待处理与成功分别显示，不把本地模拟记录表述为真实资金退回。

2026-11-12 新增 verify:mobile-refunds 与 verify:mobile-refunds-android 通过：本人/角色/Origin/Cookie/DTO 边界、规范化原因、相同意图六路仅一条申请、全额取自服务端、版本更新和开工竞争、申请期间暂停开工，以及现有 Web 管理员处理后原生回看。Android 覆盖金额核对提示、原因必填、关闭不写入/重开清空、响应丢失后同 UUID/原因重试、待处理回看、管理员完成后刷新与冷启动状态同步。

已核对 mobile-payment-confirm-check-android.png、mobile-refund-request-dialog-android.png、mobile-refund-requested-android.png、mobile-refund-completion-record-android.png 与 mobile-refund-order-cancelled-android.png。以上为 MuMu + Expo Go；不代表真机、独立 APK、沙箱或真实退款。test:payment-rules、test:business、check:mobile 与 Android/Web bundle 导出通过。

本轮全仓构建、原模拟退款申请/管理员处理、模拟支付创建/成功/超时、开工、原生支付、门户/API 鉴权、已连接入口、原页面和 RN Web 基础导航回归通过。共享退款原因限制与入口规则保持原行为，测试临时记录按本轮编号清理，未扩大原生角色权限或异地网关范围。

## Android 原生支付宝支付

Android 本地模块位于 `apps/mobile/modules/alipay-sandbox`，使用 Expo Modules API 封装官方 `com.alipay.sdk:alipaysdk-android:15.8.42@aar`，Gradle 固定版本从 Maven Central 获取。模块仅在用户确认支付后调用 `PayTask.payV2`，后台线程执行，固定 `EnvUtils.EnvEnum.SANDBOX`，并拦截重复调用；只向 JS 返回状态提示，不记录签名串、SDK 原始结果或密码。Expo Go/Web 不具备该模块，入口禁用并提示使用原生安装包。

原生接口为 `GET/POST /api/mobile/orders/:id/alipay-sandbox`，以及 `POST :paymentId/checkout`、`:paymentId/query`、`:paymentId/close`。复用原支付服务与 DTO、Bearer 鉴权和本人范围；订单金额、商户与 APP ID 均取服务端配置和快照。APP 签名使用 `alipay.trade.app.pay` 与 `QUICK_MSECURITY_PAY`；原门户仍使用电脑网站支付。支付单持久化 `checkoutKind`，已有记录默认为 page，新 APP 为 app，同一 UUID 重放不能切换类型；两个入口继续共用待付款唯一约束、工单锁、通知验签及查单终态保护。

RN 正常订单详情显示“支付”和测试环境说明，不再提供创建本地模拟支付入口；已有历史本地记录保留回看。继续支付复用原支付单；SDK 取消、错误或返回应用后核对服务端结果，不能把 `9000` 当作数据库付款事实。待核实/已支付记录阻止取消入口，服务端仍独立拦截开工/取消冲突。关闭支付只关闭未付款交易，不取消服务订单；渠道尚无交易且原签名仍有效时继续保持待核实。

本地原生安装包执行 `npm run build:mobile:apk:local`，输出 `.local/artifacts/android/device-service-hub-local-sdk.apk`，元数据为 `build-info-local.json`；使用现有本地签名，固定 API `http://127.0.0.1:3001/api`，通过 ADB reverse 转发 3001，需本机数据库/API 运行，不需要 Metro，不适用于异地直接连接。使用 `npm run build:mobile:apk` 的原异地 HTTPS 校验仍保留，当前受限网关不开放支付宝写接口。

验收命令：`verify:mobile-alipay` 覆盖原生鉴权/角色/归属、DTO、金额快照、并发同意图重放、继续支付与跨收银台隔离；`test:alipay-sandbox` 增加 APP 签名原文与百分号编码核对。`verify:mobile-alipay-android` 只回读 `.local/payments/sdk-manual-order.json` 指向的专用人工付款订单，检查安装包哈希、真实验签查单与原生已支付展示，不自动输入支付密码或执行买家付款。

2026-11-15 已通过 MuMu Android + 本地独立 APK 实际 SDK 调起沙箱钱包，买家人工支付 0.01 元后，服务端验签查单为 succeeded，数据库保存交易号，服务订单保持 awaiting_start。此次不是 Expo Go、真机、iOS 或真实资金付款；该支付增量未包含 RN 沙箱退款申请；后续退款交付见文末，异地支付网关未扩展。详细证据见 [QUOTES.md](QUOTES.md)。

依赖来源与许可：[支付宝 SDK POM](https://repo.maven.apache.org/maven2/com/alipay/sdk/alipaysdk-android/15.8.42/alipaysdk-android-15.8.42.pom)、[支付宝 SDK 接入说明](https://opendocs.alipay.com/common/02km9l)、[SDK 使用条款入口](https://opendocs.alipay.com/open/204)、[Expo 本地模块](https://docs.expo.dev/modules/get-started/)。该 SDK 为厂商分发组件，不作为本项目自有源码。缓存 AAR SHA-256：`a6c301708b59a3a7cda843cf02e7b3b0b44afd96819f0a18890322e9868abf28`。

SDK 安装包可在已打开模拟器后执行 `npm run open:mobile:apk:local`：校验本地构建哈希、覆盖安装同签名 APK、连接模拟器并转发 API，一条命令打开项目。此命令不启动 Metro；与 `dev:mobile:android` 的 Expo Go 调试入口分别使用。

原生截图：[SDK 收银台](screenshots/mobile-alipay-sdk-cashier.png)、[原生支付确认](screenshots/mobile-alipay-app-confirm.png)。已支付回看截图由 `verify:mobile-alipay-android` 保存。取消保护摘要通过既有原生只读 `/payments` 响应的 `blockCancellation` 返回，服务端按支付宝记录计算，受限网关无需增加支付路由；未知读取结果不开放取消。

本地 API 监听仅在 127.0.0.1，SDK 安装包经 ADB reverse 连接；沙箱钱包自身仍需能连接支付宝服务。当前没有定时对账任务；返回应用触发查单，读取失败保持待核实并由用户手动查询。新 APP 支付不沿用电脑收银台的 return_url，也不把 SDK 返回参数转为信任通知。首笔 APP 验收未包含公网通知；现已用新 APP 订单补验，见文末独立证据，之前电脑网站通知证据不作为替代。

Metro 保留 Expo 默认 monorepo 解析，仅排除项目 `.local` 工具缓存、生成的 Android 工程与本地模块构建产物，避免原生编译时扫描大量非 JS 文件；没有添加 React 别名或额外 watchFolders。

最终检查：全仓 build、check:mobile、build:mobile、verify:mobile-ui、verify:mobile-android、verify:mobile-alipay、test:alipay-sandbox、verify:api、verify:mobile-api、verify:connected-ui、verify:ui、原支付宝通知/关单/退款 API 与界面、订单开工/取消及原生模拟支付 API 已通过。受限网关 verify:remote-orders 通过，金融写路由仍关闭。Windows Ninja 的既有长路径缓存问题按项目构建脚本清理生成的依赖日志后重建成功；开发 Metro 初次核对超时，排除工具缓存目录并重启后复核通过。测试环境与实际付款证据分别记录，不把浏览器收银台拦截、注入结果或 JS bundle 当作原生付款。

最终本地签名 APK 已安装到 MuMu。`verify:mobile-alipay-android` 对人工付款订单通过：安装包哈希一致、APP 支付验签查询 succeeded/1 分、原生页面已支付回看、取消保护摘要为 true 且不显示取消/再次支付入口。截图：[付款后回看](screenshots/mobile-alipay-app-paid.png)。原生支付成功与服务订单待开工分别保留，未通过删除记录或改状态完成验收。

## 支付返回自动核验修正（2026-11-15）

修复 SDK 返回与 AppState 前台事件竞争：SDK 持有期间，前台事件不再刷新整份订单或卸载支付组件；SDK 结束后按当前服务端列表查询待核实支付，核验完成再更新支付区及取消保护摘要。首次新建支付不再依赖打开钱包前的空列表；重新进入订单页和普通前台恢复也读取最新记录。短暂 pending 最多查三次、间隔 0.8/1.6 秒，不自动重试创建支付或重新调起 SDK。失败保留待核实并提供刷新重试，不能把 SDK 返回当作付款事实。

支付更新不重新加载订单快照，核验期间隐藏取消入口、禁用支付动作。`test:mobile-alipay-return` 覆盖首次新记录、延迟渠道状态、取消未付款、终态、网络失败和离页取消；`verify:mobile-alipay-return-android` 使用专用本地订单，实际打开沙箱 SDK 收银台后退出，不点击付款按钮，检查未手动刷新的自动查单与原生回看。该未付款回归不等同于又完成一笔买家付款。

本轮原生兼容检查覆盖仅提供 `aborted` 的 AbortSignal，不调用浏览器专属 `throwIfAborted`。付款成功仍由服务端判定；取消 SDK 后只读核验，不能将待核实当作已付款。新安装包覆盖安装后，仍使用原 `open:mobile:apk:local` 命令。

最终原生回归通过：修复后的本地签名 APK 已覆盖安装，真实 SDK 收银台未付款退出后，应用自动完成渠道核验并显示最新核验时间，未点击刷新、未注入渠道响应、未执行付款。截图：[退出钱包后自动核验](screenshots/mobile-alipay-return-reconciled.png)。本轮没有改写人工支付事实；全仓构建、移动端检查/导出、返回查单五项测试及 RN Web 基础界面通过。

用户截图对应的已付款订单在新 APK 冷启动后直接显示“已支付 ¥0.01”，没有点击刷新或通过测试脚本先发查单请求，且没有再次支付和取消入口。截图：[已付款自动回看](screenshots/mobile-alipay-return-paid.png)。本轮未额外完成新的买家付款；新付后自动更新的控制流由 SDK 未付款退出实测与返回查单状态测试覆盖，原已付款事实用于回看核对。


## 新订单支付返回与 APP 公网通知验收（2026-11-15）

使用修复后的 Android 本地独立 APK，新建订单 SO-001185，确认快照金额 1 分、checkoutKind 为 app。原生 SDK 实际打开沙箱钱包，买家人工付款；用户确认返回订单页后自动显示“已支付”，没有点击刷新按钮。随后只通过原生页面回看与数据库只读查询核对：支付为 succeeded、金额 1 分、保存渠道交易号，订单仍为 awaiting_start；再次支付与直接取消入口均隐藏。

同笔 APP 签名使用本轮通知地址。四小时通知专用入口仅允许固定路径的表单 POST，其他业务路径不转发；公网根路径和登录路径返回 404，通知路径 GET 返回 405，无效签名 POST 返回 400。实际通知到达后，上游 API 完成验签和业务核对，2026-11-15 20:11:26（北京时间）返回 HTTP 200。忽略目录中的验收日志只保存支付编号 SHA-256 摘要、时间和状态，摘要与本笔支付匹配，不保存通知原文、签名、密钥或支付密码。

验收期间观察脚本只读数据库和通知回执，未主动发送支付查单、未写入成功状态、未注入渠道响应，也未重放旧通知。SDK 返回后的应用自身同步与实际渠道通知分别成立；此次已补齐此前“新付成功后自动刷新”和“APP 新一笔公网通知”的待验收项。

证据：[实际收银台](screenshots/mobile-alipay-live-cashier.png)、[付款返回自动同步](screenshots/mobile-alipay-live-paid.png)。完整关联记录位于忽略的 .local/payments/sdk-live-acceptance.json；模拟器已安装 APK 的哈希与验收安装包一致。通知网关边界测试与公网路径探测通过。本轮是既有代码的实际验收和文档更新，没有新增应用代码或数据库迁移，因此未重复执行整套构建。

范围限 Android 模拟器、独立 APK 和支付宝沙箱，未发生真实资金支付，不代表实体真机、iOS 或生产公网部署。该验收后的 RN 沙箱退款申请与结果查询已交付，见下文；门户申请与 Web 管理员执行路径继续保留。


## RN 沙箱退款申请与查询（2026-11-15）

RN 本人独立订单详情已支持未开工、已支付且尚无退款申请订单的全额退款申请。原因去首尾空白后 1～500 字符，金额从服务端支付/订单快照读取，不接收客户端金额。相同规范化原因重试保持 Expo UUID；修改原因才生成新意图。原生输入关闭系统 autofill，弹窗复用 MutationModal/useApiMutation，取消/重开清空输入，结果不明保留当前意图重试，取消请求不代表回滚。

原生 POST 路径为 /api/mobile/orders/:id/alipay-sandbox/:paymentId/refund，以及其 /query 子路径。NativeSessionGuard/NativeClient 保持 Bearer 与浏览器边界，只有当前报修本人可访问；复用 RequestAlipayRefundDto 和 AlipaySandboxRefundsService 的归属、金额、工单锁、幂等及事务。没有原生 submit/管理员执行路由，没有数据库迁移或异地网关扩展。canRequestAlipayRefund 与 REFUND_LIMITS 位于 contracts/payment-rules，界面判断不代替服务端检查。

状态区分退款待处理、退款处理中、退款成功。申请暂停开工，管理员仍在现有 Web 后台执行。APP 打开、恢复前台、手动查询和前台每 5 秒的待处理同步均读取服务端记录；processing 使用原退款查询用例核验渠道，requested 不被当作退款成功。离页/账号切换清理请求和定时器，原支付事实始终单独保留。退款核验成功后刷新订单快照和工单记录，终态为 cancelled；支付返回路径仍只刷新支付区，不在 SDK 持有期间卸载组件。

新增 verify:mobile-alipay-refunds 覆盖匿名、角色、本人/他人、Origin/Cookie/Sec-Fetch、DTO、金额、防重、请求重放、查询及开工保护，使用随机临时支付夹具，不作为实际付款证据。test:payment-rules 与 test:mobile-alipay-return 分别覆盖申请入口和支付/退款同步分支。原渠道退款与并发、未知结果、金额/编号校验继续由 verify:alipay-refunds 回归。

实际验收沿用专用 APP 支付订单 SO-001185（1 分）：RN 原生申请，验证空原因、取消清空及提交响应丢失后的同 UUID 重试，数据库仅一条 requested 申请；Web 管理员确认执行实际沙箱退款。浏览器读取提交响应体时出现取证错误，未重复提交退款；随后只读核对数据库，并独立调用渠道退款查询验签，返回 code=10000、refund_status=REFUND_SUCCESS、金额 0.01 元，原支付与退款编号匹配。订单/工单 cancelled、退款 succeeded、原支付仍为 succeeded，处理人为 Web 管理员。

RN 在未点击刷新、未注入退款渠道结果的情况下自动同步了退款完成及订单结束；随后冷启动回看退款成功，重复申请入口隐藏。verify:mobile-alipay-refunds-android 使用专用实际付款记录验证申请交互（只注入一次客户端响应丢失，不注入付款/退款渠道状态）；verify:mobile-alipay-refunds-readback-android 只回看已完成记录，不再次申请或执行退款。实际申请/退款记录保留，不按临时夹具清理。

截图：[原生退款申请](screenshots/mobile-alipay-refund-apply.png)、[申请待处理](screenshots/mobile-alipay-refund-requested.png)、[退款成功回看](screenshots/mobile-alipay-refund-success.png)、[Web 执行确认](screenshots/admin-rn-alipay-refund-confirm.png)。私有关联证据保存在 .local/payments/rn-refund-acceptance.json；新版本地签名 APK 已安装至 MuMu，产物仍为 .local/artifacts/android/device-service-hub-local-sdk.apk。

全仓构建、check:mobile、build:mobile、退款规则/同步规则、原生退款 API、原渠道退款 API/UI、通知/关单、原生支付与旧模拟退款、开工/取消、API/移动鉴权、Web 连接入口及基础页面回归通过。RN Web 与默认 Expo Go 验证分别记录，实际渠道退款证据来自模拟器独立 APK 与固定沙箱网关；不代表实体真机、iOS 或真实资金退款。当前不支持部分退款、已开工退款、原生管理员执行、异地金融入口或退款通知回调。

### 支付组件复用

本人订单详情和报价区读取支付记录时同时保留服务端 `blockCancellation`，取消入口通过 props 使用同一快照，不再自行重复请求。读取失败、加载中或缺少明确许可时保持禁止取消。

`features/payments/RefundRequestForm.tsx` 统一退款原因校验、相同原因的提交编号复用、提交状态与关闭清理；历史模拟退款和支付宝退款入口分别保留资格规则、接口适配和渠道说明。正常界面已退役的模拟支付创建组件及无引用客户端创建方法已删除，服务端历史接口和记录回看保留。

本次复用回归：`check:mobile`、`build:mobile`、根 `build`、`verify:mobile-ui`、`verify:mobile-android`、`verify:mobile-refunds-android`、`verify:mobile-alipay-refunds`、`verify:mobile-order-cancellations` 已通过；支付快照、支付返回与退款入口规则共 12 项测试通过。原生退款表单覆盖关闭清理、空原因、响应丢失后原编号重试和退款申请暂停开工，使用本地模拟记录；本轮没有新增实际渠道交易、重建独立 APK 或真机验收。

### 列表分页复用

本人报修、本人任务和本人订单共用 `shared/components/Pagination.tsx`。分页组件接收当前页、服务端总数/每页数量、加载状态及翻页回调，仅负责上一页/下一页和边界禁用；列表请求、业务摘要、筛选重置、订单 URL 页码及越界纠正继续由业务页面负责。不新增分页状态 Hook；上一页/下一页采用同一行等宽按钮，间距使用共享主题。

分页抽取验证：`check:mobile`、`build:mobile`、根 `build`、`verify:mobile-ui`、`verify:shared-ui`、`verify:mobile-android` 均通过。模拟器额外只读核对本人订单第 1 页→第 2 页→第 1 页、首页上一页禁用、末页下一页禁用及状态筛选回第 1 页，并查看分页截图；本轮未重建 APK 或进行真机验证。

订单列表返回同步：本人订单列表在重新获得导航焦点时读取当前筛选与页码，避免详情取消后保留旧状态。`scripts/verify-mobile-order-list-sync-android.mjs` 使用专用临时订单覆盖详情实际取消、Android 返回列表后自动显示已取消，不点击刷新按钮，并定向清理临时记录。本轮模拟器已通过该流程；独立 APK 尚未重打包。

列表复用整理：报修、任务、订单标题与刷新区域共用 `RecordListHeader`，返回重读共用 `useRefreshOnFocus`，首次展示仍由原读取 Hook 负责；返回保持业务筛选和页码。`useApiResource` 默认清空旧结果，仅三类只读列表显式启用 `keepPreviousData`，只在同一查询刷新期间保留内容；查询/账号变化或读取失败清理旧数据，详情和支付读取不启用该选项。

本轮检查通过：`check:mobile`、`build:mobile`、根 `build`、`verify:mobile-ui`、`verify:mobile-android`、`verify:mobile-confirmations-android`；另用专用临时记录验证报修完成/订单取消后 Android 返回列表自动同步，均未点击刷新，并核对报修返回截图。初次订单测试在登录辅助步骤超时，改为复用正常会话后重跑通过。未重新打包独立 APK，未进行真机验证。

## 模拟器性能基线（2026-11-17）

当前源码已重新构建本地独立 release APK 并覆盖安装，产物哈希前缀 `1f3cfa854061`；包含最近的列表状态同步与视觉复用，默认 Expo Go 配置不变。`measure:mobile:performance:android` 核对主机/安装包哈希及非 debug 状态，使用现有 ADB 配置与本地 API，采集三次进程启动、订单列表滚动窗口帧及十轮只读设备详情往返 meminfo。原始记录与截图留在忽略目录，方法和数据见 [PERFORMANCE.md](PERFORMANCE.md)。

本轮检查/导出、APK 构建安装和实际模拟器采样通过。活动启动统计不代表业务页面就绪，UIAutomator 内容观测有工具开销；窗口帧不代表 JS FPS，进程 PSS/RSS 不等于 Hermes 堆。十轮往返 PSS 仍有增长，后续需进一步归因，未判定泄漏或无泄漏。按用户安排暂跳过真机，未新增支付/退款渠道操作或验收。

内存延长观察：`measure:mobile:memory:android` 复用同一 release APK，增加前置 60 秒空闲、30 轮只读设备详情往返及后置 120 秒空闲，记录 PSS 分类和 View/Binder 数。实测对象计数能回到接近初始值，PSS 部分回落且最后 60 秒持平；仍有约 10MiB 驻留增量，主要为 Android Private Other，未获取保留路径，不能判定泄漏或无泄漏。代码检查未发现设备请求/监听的明确清理缺陷，本轮未修改业务代码。数据、方法和复测说明见 PERFORMANCE.md，真机继续跳过。

### 分批内存观察（2026-11-20）

measure:mobile:memory:plateau:android 对现有相同哈希 release APK 进行三批各 20 轮只读设备详情往返，每批空闲 60 秒、最后追加 120 秒观察，保持同一进程。离线分析脚本区分 Android PSS 分类与 malloc Heap Alloc/Free，并保留阶段差值；不把 Private Other 直接命名为 Hermes 堆或泄漏。协议及实际结果见 PERFORMANCE.md。本轮不改设备业务代码或升级依赖，不进行真实资金、真机或公网部署验收。

本次实际完成 60 轮同 PID 往返及分批空闲，View 每批回到 62，但 Private Other/Unknown/malloc Alloc 仍增长；末轮空闲 120 秒仍未恢复。独立内存压力事件后有部分回落，未捕获 JS VM GC 确认，也未获得保留路径，因此内存归因仍未闭环。详细阶段数据与下一步专用分析构建边界见 PERFORMANCE.md。

构建与检查记录：Android/Web bundle 导出、全仓构建通过；check:mobile 的类型检查通过，但 Expo 兼容检查提示 expo、expo-constants、expo-linking、expo-router 的补丁版本偏差而退出失败。本轮保留现有依赖和测试 APK，没有把该检查记为通过。

### 独立 native 内存分析构建（2026-11-20）

新增 build:mobile:apk:profile：复用本地工具链与签名，生成非 debuggable、带 profileable shell 标记的 release APK；包名 com.deviceservicehub.app.profile，协议 deviceservicehubprofile，与正常包并存并使用各自的会话存储。只有本地 loopback 构建可开启该选项，不扩展远程网关。普通/Expo Go 配置与正常内测包名、协议保持原值；配置隔离由 test:mobile-profile-config 校验。产物和元数据单独保存为 .local/artifacts/android/device-service-hub-memory-profile.apk、build-info-profile.json，不覆盖原 APK 或 build-info-local.json。

```powershell
.\scripts\npm-local.ps1 run build:mobile:apk:profile
.\scripts\npm-local.ps1 run profile:mobile:memory:android
.\scripts\npm-local.ps1 run analyze:mobile:native-memory
```

profile-mobile-memory-android.mjs 校验实际 APK manifest、安装哈希和非 debug 状态，仅对分析包启动系统 heapprofd；20 次只读设备详情往返后观察自然空闲 60 秒，再单列严重内存压力阶段，最后停止本次 trace。每步记录 Android boot-time 标记，保留连续分配快照并复核原 APK 哈希未变。不会停止其他 trace、清除应用数据或执行支付。

分析使用项目忽略目录中、按官方 SHA-256 清单校验的 Perfetto v59.1 Windows 工具，不安装全局工具。原始 trace、SQL、阶段 meminfo 与报告仅在 .local/performance/mobile-native-profile；分配采样的时间/PSS 不作为正常 release 的优化收益。heapprofd 主要追踪 malloc/free，无法直接提供 Hermes JS 对象保留图，也可能无法解释 mmap 驻留；缺失符号、丢包或空 trace 均须单独说明。实际数据与限制见 PERFORMANCE.md。技术依据：[Perfetto native heap profiler](https://perfetto.dev/docs/data-sources/native-heap-profiler)、[官方工具清单](https://get.perfetto.dev/trace_processor)。

本次实际重采获得 10985 条 native 分配记录和 18 个连续快照，通过 error/data_loss 检查；首次启动期溢出 trace 已被拒绝。Hermes 符号按 Build ID 匹配，解析 11 个地址/200 处帧引用。阶段估算和主要调用点见 PERFORMANCE.md；native 分配证据已取得，Unknown 映射与 JS 保留图仍未闭环。符号解析命令为 symbolize:mobile:native-memory，需使用忽略目录中的本机符号配置。

本轮 APK 分析、配置隔离测试、Android/Web 导出、全仓构建及默认 RN Web/Expo Go 基础界面回归通过，截图已核对。Expo 补丁版本兼容检查仍失败，类型检查通过，未擅自升级依赖。已用正常本地 prebuild 复核 profileable/独立协议可移除、applicationId 恢复原值；分析 APK 继续独立保留，正常安装包未替换。

### 自身映射分类采集（2026-11-21）

独立 profile 包新增 MemoryMapReceiver，仅在本地内存分析构建生成 Kotlin 源码及 manifest 入口，要求广播发送方持有 android.permission.DUMP。入口固定读取自身 /proc/self/smaps，流式归并映射名称和 Size/RSS/PSS/Private 指标；不接受进程/文件路径参数，不导出地址或内存内容，文件路径归并为叶名。结果经有序广播直接返回本机采样脚本，仅保存到项目 .local；不需要 root、调试模式或修改 SELinux。普通本地构建会移除入口与生成的 Kotlin 文件。权限语义参考 [Android receiver permission](https://developer.android.com/guide/topics/manifest/receiver-element)。

```powershell
.\scripts\npm-local.ps1 run build:mobile:apk:profile
.\scripts\npm-local.ps1 run measure:mobile:maps:android
.\scripts\npm-local.ps1 run analyze:mobile:maps
```

采样前验证实际 APK manifest 的 DUMP 限制、非 debug 状态、独立包名及安装哈希；先做无导航读取对照，再记录同 PID 设备详情往返、自然空闲及独立压力阶段。安装/鉴权/启动准备与上一轮 native profiler 复用 scripts/lib/mobile-profile.mjs。可选 measure:mobile:maps:long:android 仅在上一段分析进程仍存活且位于前台、APK 哈希一致时延长 60 轮，不重新安装或重启；报告显式记录前一段及压力历史，不能当成全新自然启动基线。数据和限制见 PERFORMANCE.md。

校准后的 20 轮结果：Unknown 增量 6680KiB，其中 Hades 命名映射 PSS 增量 6672KiB，压力后两者同降 720KiB。View 各阶段为 62；主要 Unknown 增量的映射归因已明确，但不是 JS 对象保留图或全局无泄漏证明。首版延长观察在第 55 样本后因 UIAutomator 超时中止，未计为 60 轮通过。采集器使用线性扫描，并记录读取前后 native 差量；细分数据和工具自身开销见 PERFORMANCE.md。

交付检查：实际映射入口、校准后 20 轮采样、普通包无入口及正常 prebuild 清理 Kotlin/manifest 的检查通过；移动导出、全仓构建、默认 Expo Go 和 RN Web 回归通过。RN Web 首次超时后恢复本项目 8082 预览并重跑通过。Expo 兼容检查仍有既有 4 项补丁版本偏差，类型检查通过，未升级依赖。结果限于映射归因，不替代 JS 对象保留验证或未完成的 60 轮终点验收。

### Hermes 堆数值采样（2026-11-21）

独立分析包通过 RN 现有 performance.memory 读取 Hermes 的 totalJSHeapSize/usedJSHeapSize，分别对应运行时堆容量和已分配字节；不引入原生 SDK、反射或跨线程 JSI 调用。shared/diagnostics/MemoryDiagnostics 仅在 Android 独立分析包名及 memoryDiagnostics 配置同时匹配时挂载，每 5 秒前台更新数值，卸载清理计时器。普通包和 RN Web 不挂载采集组件；配置隔离测试和 Web 回归检查普通入口不显示面板。

```powershell
.\scripts\npm-local.ps1 run build:mobile:apk:profile
.\scripts\npm-local.ps1 run measure:mobile:heap:android
.\scripts\npm-local.ps1 run analyze:mobile:maps
```

采样复用映射脚本，在每阶段读取面板数字并记录更新周期，之后读取自身 smaps 与 meminfo，三者不是原子快照。面板和采样工具有自身分配及 UI 开销，不与原正常 APK 的数值直接作为性能收益比较。usedJSHeapSize 不等于全量 GC 后的存活对象体积；本入口不触发显式 JS GC，也不导出对象、字符串内容或保留路径，不能仅凭这些数值宣称无泄漏。实际观察见 PERFORMANCE.md。

### 60 轮长循环补验（2026-11-21）

相同分析 APK 从新进程实际完成 60 次只读设备详情往返、自然空闲 60 秒及独立压力后 30 秒，同 PID，未复现之前第 55 样本后的工具超时。View 全程 64（含分析面板），三个端点 Activity/ViewRoot 均为 1；原正常 APK 哈希未变，最终截图已核对。JS 已分配从预热 7095032 字节升至空闲 18204384 字节，压力后降到 5009864 字节，与前轮 20 次循环压力后的约 4.78MiB 接近；本场景未观察到回收后 JS 已分配量随轮次持续累积。自然空闲未恢复基线，堆容量最高 20MiB、压力后 16MiB，驻留 PSS 仍有差额；不能将其描述为全部内存恢复或全局无泄漏证明。详细数据和方法见 PERFORMANCE.md；采样和分析通过，本轮仅更新文档，没有修改业务或采集代码。

```powershell
.\scripts\npm-local.ps1 -NpmArgs @('run', 'measure:mobile:heap:android', '--', '--cycles=60')
.\scripts\npm-local.ps1 run analyze:mobile:maps
```

此命令从新进程采样，与前述 maps:long 的同进程延续不同。当前长循环终点已补齐，后续收尾为 Expo 补丁兼容检查及更新后的集中回归；真机、真实资金和公网生产部署继续跳过。

### Expo 补丁兼容与集中回归（2026-11-21）

已按联网兼容检查将 expo 更新为 ~57.0.33、expo-constants 为 ~57.0.24、expo-linking 为 ~57.0.14、expo-router 为 ~57.0.31。仅修改移动应用直接依赖与根锁文件，并同步这些 Expo 包要求的内部补丁依赖；React/RN 及其他 workspace 清单保持原值。安装时非必需的间接依赖更新已收窄，保留原锁定版本。最终联网 check:mobile（含 TypeScript）及 test:mobile-profile-config 均通过，原四项版本偏差已消除。

build:mobile 的 Android/Web 导出、根 build、build:micro:unified、verify:mobile-ui 和 verify:mobile-android 通过，RN Web/Expo Go 截图已核对。首轮预览冷启动等待超时，原生编译结束后降低预览打包并发并串行复测通过，未修改业务逻辑或放宽断言。根构建曾被沙箱拒绝写入 Next.js 输出目录，切换执行权限后通过。

本地正常 release APK 已用 build:mobile:apk:local 重建并通过 open:mobile:apk:local 覆盖安装，哈希前缀为 3dcfc3e8e2e9，无 Metro 依赖；实际 manifest 不含分析 receiver、独立分析协议或 profileable。ADB 服务曾失去响应，仅重启已核实属于本项目的 5038 服务后恢复连接，未重启或清除模拟器数据。新 APK 完成三次冷进程启动、订单列表滚动及十轮只读详情往返；同进程补充回看确认 View 回到 62，Activity/ViewRoot 均为 1。具体数据及观察条件见 PERFORMANCE.md。

原正常基线 APK（1f3cfa854061 前缀）与报告已归档到忽略目录，独立分析 APK（04215f2b0d0e 前缀）及其 60 轮报告未覆盖。长循环结论继续对应原分析版本，不将本轮新 APK 的短回归记为重新完成 60 轮。当前约定范围内的补丁兼容和集中回归收尾完成；真机、真实资金、支付渠道重验及公网生产部署本轮未进行，未提交 Git。
