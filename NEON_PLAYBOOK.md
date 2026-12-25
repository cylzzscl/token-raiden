# NEON_PLAYBOOK.md · Neon 零歧义开发执行蓝图

> **给 Neon 的一句话指令**：请严格按照本文件的 **12 文件目录树、依赖白名单、数据结构契约与 M1→M4 里程碑顺序** 完成跨平台桌面挂件实现，总业务代码控制在 `≤ 1,600 行`。

---

## 一、全仓目录树与行数预算（总计 ~1,460 LOC）

```text
token-raiden/
├── AGENTS.md                     # 工程铁律（已就绪）
├── README.md                     # 项目说明与独立迁移指南（已就绪）
├── SPEC.md                       # 产品与架构规格全案（已就绪）
├── NEON_PLAYBOOK.md              # 本执行手册（已就绪）
├── package.json                  # 零框架依赖（仅 @tauri-apps/api + vite + typescript）
├── index.html                    # 透明根容器 + 顶部弧形 HUD + 设置下拉卡（~110 LOC）
├── src/
│   ├── style.css                 # 透明穿透层、天顶弧形驾驶舱裁剪、滚轮数字样式（~140 LOC）
│   ├── main.ts                   # 状态同步、三态变形控制、目标倒计时与设置面板交互（~190 LOC）
│   ├── engine.ts                 # 3档自适应帧率主循环、TypedArray 对象池、避障AI、碰撞与Boss（~280 LOC）
│   ├── sprites.ts                # 6款Agent战机 16×16 程序化像素矩阵 + 弯曲紫电激光渲染器（~170 LOC）
│   └── sfx.ts                    # 零音频文件 WebAudio 8-bit 激光/爆炸/勋章合成器（~60 LOC，默认静音）
├── src-tauri/
│   ├── Cargo.toml                # 极简 Rust 依赖（见第二节白名单）
│   ├── tauri.conf.json           # 420×560 透明无边框置顶窗口 + macOSPrivateApi
│   └── src/
│       ├── main.rs               # 入口（~15 LOC）
│       ├── lib.rs                # 窗口初始化、托盘菜单、多屏锚点定位、macOS NSPanel 注入（~165 LOC）
│       ├── os_probe.rs           # 100ms 轻量探针：系统键鼠空闲秒数、光标穿透/幽灵隐身、Alt接管态（~120 LOC）
│       └── watchers.rs           # 多Agent增量字节Seek追踪器 + 去重账本 + 127.0.0.1:19420 微接收口（~210 LOC）
└── .github/workflows/
    └── release.yml               # Windows (.exe/.msi) + macOS Universal (.dmg) 自动矩阵打包（~55 LOC）
```

---

## 二、依赖洁癖白名单（严禁超标引入）

### 2.1 前端 `package.json`
- `dependencies`：**仅允许** `"@tauri-apps/api": "^2"`（零 React、零 PixiJS、零 Tailwind）。
- `devDependencies`：`"typescript": "^5"`, `"vite": "^6"`, `"@tauri-apps/cli": "^2"`。

### 2.2 后端 `src-tauri/Cargo.toml`
- 核心跨平台依赖：
  - `tauri = { version = "2", features = ["tray-icon", "macos-private-api"] }`
  - `serde = { version = "1", features = ["derive"] }`
  - `serde_json = "1"`
  - `notify = "6"`（使用 OS 原生 `ReadDirectoryChangesW` / `FSEvents`，禁止轮询扫盘）
  - `dirs = "5"`（跨平台解析 Home / AppData 路径）
- 平台按需条件编译依赖（零多余包）：
  - `[target.'cfg(windows)'.dependencies]`：`windows-sys = { version = "0.59", features = ["Win32_Foundation", "Win32_UI_Input_KeyboardAndMouse", "Win32_UI_WindowsAndMessaging"] }`
  - `[target.'cfg(target_os = "macos")'.dependencies]`：`objc = "0.2"`, `core-graphics = "0.24"`
- **注意**：本地 `127.0.0.1:19420` 通用脉冲接收口直接用标准库 `std::net::TcpListener` 编写（仅需 35 行），**禁止**为此引入 `tokio` + `axum` + `hyper` 全家桶！持久化配置直接读写 `<app_config_dir>/state.json`（`< 4 KB`），**禁止**引入重型 C 编译依赖 `rusqlite/bundled`。

---

## 三、窗口与平台原生层关键实现细节（避坑必读）

### 3.1 `tauri.conf.json` 核心窗口配置
- 固定逻辑尺寸 `width: 420, height: 560`，`resizable: false`, `transparent: true`, `decorations: false`, `alwaysOnTop: true`, `skipTaskbar: true`, `shadow: false`。
- **关键禁令**：工作微缩态（天顶弧形 `300×54` 或边角 `190×110`）与挂机剧场态（`420×560`）切换时，**绝对不要调用 `window.set_size()`**！只改变前端 Canvas 有效绘制高度与顶部容器 `clip-path` / `opacity`。因为窗口开启了 `set_ignore_cursor_events(true)`，所有 `alpha == 0` 的透明像素在 Win32 与 macOS 下天然 100% 穿透且无任何阴影边框。
- 仅在用户切换三种停靠预设（`CockpitArc` / `TopRight` / `BottomRight`）或切换显示器时，在 Rust 侧读取 `monitor.work_area()` 计算一次 `PhysicalPosition` 并调用 `window.set_position()`：
  - `CockpitArc`（默认）：`x = work_area.x + (work_area.width - win_w) / 2`, `y = work_area.y`（在 MacBook 上 `work_area.y` 自动等于菜单栏/刘海下沿高度，天然完美贴合刘海屏！）。
  - `TopRight`：`x = work_area.x + work_area.width - win_w - 12`, `y = work_area.y + 12`。
  - `BottomRight`：`x = work_area.x + work_area.width - win_w - 12`, `y = work_area.y + work_area.height - win_h - 12`。

### 3.2 Windows 与 macOS 原生窗口无焦点与跨桌面增强（`lib.rs`）
- **macOS**：
  1. `app.set_activation_policy(tauri::ActivationPolicy::Accessory)` —— 隐藏下方 Dock 图标，仅保留顶部菜单栏图标与悬浮层。
  2. 通过 `objc::msg_send!` 设置 `NSWindow`：
     - `setLevel: 25`（`NSStatusWindowLevel`，高于普通全屏/普通窗口且不抢输入法）
     - `setCollectionBehavior:` 置位 `CanJoinAllSpaces (1 << 0) | Stationary (1 << 4) | IgnoresCycle (1 << 6) | FullScreenAuxiliary (1 << 8)`，确保切换桌面 Space 时不闪烁不跳屏。
- **Windows**：
  - `skipTaskbar: true` 隐藏任务栏图标 + `WS_EX_NOACTIVATE`（确保即便临时解锁点击顶部胶囊按钮，也不会把用户正在打字的终端/IDE 挤掉焦点）。

### 3.3 `100ms` 极轻量系统探针（`os_probe.rs`）
单后台线程每 `100ms` 执行一次（单次耗时 `< 0.01ms`），完成三件事并在状态变化时才向前端 `emit("sys_state", ...)`（**无变化不发 IPC，省 CPU**）：

1. **计算用户键鼠空闲时长 `idle_secs`**：
   - **Windows**：调用 `GetLastInputInfo` 与 `GetTickCount` 算差值（零权限、零全局 Hook）。
   - **macOS**：
     - 零权限保底：读取 `[NSEvent mouseLocation]`，若与上次坐标距离 `> 2.0pt` 则重置空闲计时器；同时当 `watchers.rs` 捕获到任何 Agent 的用户输入事件时也辅助标记任务已下发。
     - 高精度增强：检测 `AXIsProcessTrusted()`，若用户已授权辅助功能，则直接调用 `CGEventSourceSecondsSinceLastEventType(kCGEventSourceStateHIDSystemState, kCGAnyInputEventType)` 精确覆盖纯键盘打字空闲时间（未授权时静默回退到鼠标位移检测，**绝不在启动时弹窗强索权限**）。
2. **智能鼠标穿透与幽灵隐身判定**：
   - 读取全局鼠标坐标 `(mx, my)` 与当前活动可见视口矩形 `active_rect`（注意：微缩态按 `300×54` 区域算，不按 `420×560` 全透明底框算！）：
     - **顶部胶囊解锁**：若 `(mx, my)` 落入顶部 Token 数字胶囊热区（中央顶部 `220×28 px`）持续 `≥ 300ms`（或当前设置抽屉已展开），设 `window.set_ignore_cursor_events(false)`；一旦移出热区/抽屉区，立即设回 `window.set_ignore_cursor_events(true)`。
     - **幽灵淡化（Ghost Fade）**：在工作微缩态下，若 `(mx, my)` 进入可见框但不在胶囊悬停解锁态，通知前端 `ghost_fade: true`（透明度降至 `0.18`），移出恢复 `0.68`。
3. **无焦点 `Alt / Option` 体感接管检测**：
   - Windows 用 `GetAsyncKeyState(VK_MENU) < 0`；macOS 若有权限读 `CGEventSourceFlagsState` 的 `MaskAlternate`（或胶囊上的「体感试驾」开关）。当检测到按住 `Alt/Option` 时，把归一化后的光标在战区内的相对坐标 `(norm_x, norm_y)` 传给前端，战机无缝跟随鼠标微操闪避！

---

## 四、多 Agent 增量采集与 IPC 数据契约

### 4.1 后端 → 前端 IPC 事件协议（仅 2 个事件 + 2 个命令）

```typescript
// 事件 1: "token_pulse" —— 任意 Agent 发生磁盘流写入或精确 Token 结算时触发
export interface TokenPulseEvent {
  agent: "claude" | "agy" | "codex" | "wb" | "gemini" | "cursor" | "cline" | "custom";
  kind: "preheat" | "usage";   // preheat=字节流实时唤醒开火; usage=精确账单结算
  input_delta: number;         // 本次新增未缓存 input tokens (preheat 时为 0)
  output_delta: number;        // 本次新增生成/思考 output tokens (preheat 时为 0)
  cache_delta: number;         // 本次新增 cache_read tokens (preheat 时为 0)
  byte_energy: number;         // 仅影响武器电容视觉预热 (0~100)，绝不计入顶部 Token 数字！
  today_total: number;         // 后端权威持久化累加的今日总 Token
}

// 事件 2: "sys_state" —— 仅在状态跳变或 Alt 接管移动时触发
export interface SysStateEvent {
  theater_open: boolean;       // idle_secs >= config.idle_threshold_secs && !fullscreen_blocked
  ghost_fade: boolean;         // 工作态鼠标穿过挂件区域时淡化至 18%
  interactive: boolean;        // 顶部胶囊已解锁可点
  manual_pilot?: [number, number]; // 按住 Alt/Option 时的归一化目标坐标 [0..1, 0..1]
}
```

- 前端调用命令：
  - `invoke("get_initial_state") -> { config, today_total, per_agent_totals }`
  - `invoke("update_config", { patch })`（修改停靠位置、目标 Token 额度 `target_tokens`、倒计时开关、空闲阈值秒数、音效开关、重置今日计数、触发 5 秒全编队试飞演习）

### 4.2 防重复记账与大文件秒开铁律（`watchers.rs`）

1. **启动今日基线 + 末尾锚定**：
   - 遍历各 Agent 目录时，**跳过修改时间早于今日零点的全部历史文件**（彻底免疫 `1.4 GB` 历史会话库）。
   - 对所有被监听文件记录 `offsets: HashMap<PathBuf, u64>`，文件变更时 `seek(SeekFrom::Start(last_offset))` 只读新增行；若文件被截断重写（`len < last_offset`），重置 `last_offset = 0`。
2. **两类精确去重账本（避免流式刷新或累计值导致 10 倍虚增）**：
   - **按步骤 ID 差值型（Claude Code / Antigravity / WorkBuddy）**：维护 `256` 槽位定长环形表 `StepLedger: Map<String, (u64, u64, u64)>`（Key 为 `message.id` 或 `conv_id:step_index`），同一 ID 多次写入只发射 `max(0, new - old)` 差值。
   - **按会话高水位差值型（Codex `total_token_usage` / Gemini CLI `session-*.json` / Cline `ui_messages.json`）**：维护 `SessionHighWater: Map<PathBuf, (u64, u64, u64)>`，每次只发射超出历史最高水位的正增量。
3. **无精确字段兜底（如 Cursor `-wal` 或纯文本日志变动）**：
   - 发射 `kind: "preheat", byte_energy: clamp(delta_bytes / 120, 8, 60)`，让对应战机立刻出场开火清障，同时不污染顶部精确账单数字。

---

## 五、Canvas2D《雷电》渲染引擎极简高质感配方（`engine.ts` + `sprites.ts`）

1. **零 GC 内存池（Struct-of-Arrays）**：
   - 预分配定长 `Float32Array`：子弹池 `128`、障碍池 `48`、爆炸粒子池 `160`、勋章/水晶掉落池 `32`。用 `active` 游标位复用，全年常驻内存恒定不涨。
2. **标志性《雷电 2》弯曲紫电激光（仅需 ~30 行代码）**：
   - 当 `agy`（或吃到紫水晶 `[L]` 的战机）处于 `Gear 2+` 时，从机头 `(sx, sy)` 锁定前方最近障碍 `(tx, ty)`，绘制二次贝塞尔曲线 `quadraticCurveTo(sx, (sy + ty) * 0.5, tx, ty)`：
     - 外层描边：`lineWidth = 7 + overdrive * 4`，`strokeStyle = "rgba(155, 107, 255, 0.45)"`
     - 内芯高光：`lineWidth = 2.5`，`strokeStyle = "#F0ABFC"`，叠加 `Math.sin(t * 0.04) * 4` 高频正弦微颤，视觉还原度爆表且零贴图开销！
3. **20 行斥力势场自动驾驶 + 擦弹（Graze）**：
   - 当无 `manual_pilot` 时，对前方 `y < jet.y && y > jet.y - 180` 的每个障碍计算横向斥力 `fx += sign(jet.x - obs.x) * (obs.r + 28) / max(12, dist_sq)`，叠加上边界回中弹簧力，战机自然做出行云流水的左倾/右倾钻缝动作；当 `0 < edge_dist < 7px` 时，在切点喷射 3 颗金白色火花粒子并累加 `grazeCount++`。
4. **自适应帧率节流器**：
   - `requestAnimationFrame` 循环内判断：若有战机能量电容 `E > 0.1` 或 `theater_open == true` 或正在播放爆炸动画 → 满帧 `60 FPS`；若处于工作微缩态且 `0 TPS` 纯巡航 → 时间戳累积节流至 `15 FPS`；若 `document.hidden` → 暂停循环（`0 FPS`）。

---

## 六、分阶段开发与自检里程碑（M1 → M4）

Neon 开发时请按以下 4 步顺序推进，每步均可独立编译验证：

- **M1 · 透明穿透骨架与三态变形（预计 ~350 LOC）**
  - 跑通 Tauri v2 透明无边框置顶窗口、系统托盘菜单、`os_probe.rs`（空闲秒数、胶囊 `300ms` 悬停解锁、鼠标靠近 `18%` 幽灵淡化）、顶部「弧形天顶驾驶舱 / 右上 / 右下」三种锚点切换与「微缩 ↔ 剧场」丝滑裁剪动画。
  - **验收**：底下的编辑器打字与点击 100% 不受阻挡；静置阈值到达后顺滑展开，一动鼠标 `< 180ms` 缩回。
- **M2 ·《雷电》Canvas2D 引擎、编队与目标倒计时 HUD（预计 +650 LOC）**
  - 实现 6 款程序化像素战机、0 TPS 自动避障擦弹、4 档流速火力（火神散弹 + 弯曲紫电激光 + 贯通主炮 + 追踪导弹 + 蓝盾）、多机 V 字编队与共振电弧、里程碑母舰 Boss、顶部滚轮数字与目标倒计时归零核爆、`[🚀 试飞演习 5s]` 按钮。
  - **验收**：点击「试飞演习」能完整观赏 4 机编队全火力轰炸 Boss 并爆出满屏勋章，内存占用稳定不涨。
- **M3 · 多 Agent 增量日志追踪器与本地脉冲口（预计 +350 LOC）**
  - 接入 `watchers.rs`（Claude Code / Antigravity / Codex / WorkBuddy / Gemini CLI / Cursor / Cline + `127.0.0.1:19420/pulse`），实测双模脉冲（写入预热 + 结算电容）与 `state.json` 今日持久化。
  - **验收**：在当前 Agent 对话里发一条消息，战机 `< 100ms` 唤醒点射，步骤结算时火力暴涨且顶部 Token 计数精确跳动、零重复累加。
- **M4 · 无焦点微操、复古合成音效与双端打包工作流（预计 +115 LOC）**
  - 接入按住 `Alt/Option` 鼠标体感接管、`[B]` 手动清屏核弹、WebAudio 合成音效（默认静音）、今日战报小票复制，以及 `.github/workflows/release.yml` Win+Mac 双端构建脚本。
  - **验收**：`cargo check` / `npm run build` 零警告通过，检查全仓源码总行数 `≤ 1,600 行`。
