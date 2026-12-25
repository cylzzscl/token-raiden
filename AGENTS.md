# AGENTS.md · Token Raiden 开发铁律

> 本文件是 Neon 及任何后续 Agent 在 `token-raiden/` 目录开发前必读的工程约束。

## 一、核心设计哲学

1. **极致克制、拒绝臃肿**：
   - 技术栈锁定 **Tauri v2（Rust 后端 + 系统原生 WebView + 零框架 Vanilla TypeScript & Canvas2D & WebAudio）**。
   - **严禁引入** React / Vue / Svelte / Tailwind / PixiJS / Phaser / Three.js / Howler.js 等任何前端运行时依赖（`package.json` 的 `dependencies` 仅允许 `@tauri-apps/api`）。
   - **严禁引入** 外部大型图片与音频资源包；所有战机、陨石、弯曲激光、爆炸粒子与复古音效均采用 **程序化像素矩阵（Procedural Pixel Matrix）+ Canvas2D 矢量发光 + WebAudio 8-bit 合成器** 生成，确保安装包 `< 6 MB`，Retina/4K 无限清晰。
2. **源码总预算**：全仓业务代码严格控制在 **`≤ 1,600 行`**（Rust `~550 行` + 前端 TS/HTML/CSS `~950 行`），结构扁平，见 `NEON_PLAYBOOK.md`。
3. **系统资源红线**：
   - 严禁在动画过程中高频调用 OS 窗口 `set_size`（会导致 Win11 WebView2 闪烁与 DWM 卡顿）；必须在固定 `420 × 560` 透明点击穿透画布内通过 Canvas/CSS 裁剪完成「工作微缩态 ↔ 挂机剧场态」丝滑形变。
   - 必须实现**三档自适应帧率**（战斗/剧场 `60 FPS` → 零消耗微缩巡航 `15 FPS` → 锁屏/隐藏 `0 FPS`）与 **TypedArray 固定对象池**（渲染循环零 `new` 对象分配、零 GC 抖动）。
   - 日志读取必须采用 **字节偏移增量 Seek (`last_offset`)**，严禁全量重读大体积 `.jsonl` 会话文件（实测单会话可达 `117 MB+`）。
4. **绝不抢夺焦点、绝不阻挡点击**：
   - 窗口默认全程 `set_ignore_cursor_events(true)` + 不抢焦点（macOS `NSPanel` Non-activating，Windows `WS_EX_TRANSPARENT | WS_EX_NOACTIVATE`）。
   - 仅当鼠标悬停顶部 HUD 胶囊热区满 `300ms`（或按住修饰键交互）时才临时解锁点击，移出立即恢复穿透。

## 二、目录职责边界

- `SPEC.md`：产品规格与交互契约，改动核心机制需同步更新。
- `NEON_PLAYBOOK.md`：实现蓝图与 M1–M4 里程碑验收单。
- `src-tauri/`（待开发）：Rust 核心（增量日志追踪器、OS 空闲与光标坐标检测、透明穿透置顶窗口与托盘管理）。
- `src/`（待开发）：单页透明 HUD 与 Canvas2D《雷电》引擎。
- 本目录保持 100% 自包含，禁止引用上级目录 `../` 的任何脚本或数据，确保随时可整目录迁移为独立项目。
