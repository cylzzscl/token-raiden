# Token Raiden · 算力雷电

> **把每一次 Agent 烧掉的 Token，变成桌面上看得见的《雷电》弹幕风暴。**
> 跨平台（Windows + macOS）超轻量透明悬浮街机挂件 · 零配置读取本机多 Agent 算力流 · 代码量 `< 1,600 行` · 内存 `< 35 MB` · 空闲 CPU `< 0.15%`

---

## 一、项目定位

这是一个孵化于 `CY_AI` 下的高完成度桌面小软件（桌面插件 / HUD 挂件）：
- **零侵入采集**：不挂系统代理、不装抓包证书、不填 API Key，直接基于操作系统内核级文件事件（`ReadDirectoryChangesW` / `FSEvents`）增量追踪本机各主流 Agent（Claude Code、Codex、Antigravity/Neon、WorkBuddy、Gemini CLI、Cursor、Cline/Roo 等）实时落盘的会话流，同时预留 `127.0.0.1:19420` 极简 Webhook/OTel 接收口支持任意自定义 Agent。
- **算力即火力**：
  - **0 Token 消耗**：战机熄火巡航，启用势场避障 AI 灵巧穿梭陨石阵，擦肩而过触发 `GRAZE!` 擦弹火花。
  - **Token 消耗启动**：按实时流速（TPS）四档变速，从火神点射 → 《雷电 2》招牌**弯曲紫电激光** → 追踪导弹齐射 → 全屏核弹清障；`Output / Input / Cache Read` 分别映射**主炮火力 / 导弹波次 / 蓝光护盾僚机**，一眼看穿 Agent 真实算力结构。
- **多 Agent 专属战机与并行编队**：单 Agent 独立专属机体，切换 Agent 时侧滚退场 + 加力冲刺换机；多个 Agent 并行跑时自动组成 **V 字联合编队**同屏协同作战，双机同步高吞吐触发电弧合体切割。
- **智能退避与弧形天顶驾驶舱**：
  - **操作电脑时（工作避让态）**：缩为屏幕顶部正中的纤薄**弧形战术眉弓**（默认，完美贴合 MacBook 刘海/菜单栏下沿）或**右上/右下微缩舷窗**；**100% 鼠标点击穿透 + 鼠标靠近自动幽灵淡化（18% 透明度）**，绝对零遮挡。
  - **下发任务离开键鼠后（挂机剧场态）**：静置满 `25s`（可调）后，从弧形舱盖丝滑向下展开 `420 × 560` 全息纵版《雷电》街机战区；手指一碰键鼠，`< 180ms` 瞬时收拢退避。
- **目标倒计时与无焦点微操**：顶部常驻高对比度总消耗 / **额度目标倒计时**（专为「烧不完的 Token 目标」设计，清零召唤关底母舰 Boss）；按住 `Alt / Option` 晃动鼠标即可**不切焦点临时接管战机微操 15 秒**或双击投掷攒下的 `[B] 清屏核弹`。

---

## 二、文档导航

| 文件 | 用途 | 读者 |
|---|---|---|
| [`SPEC.md`](./SPEC.md) | 产品交互、视觉形态、多 Agent 采集原理、游戏物理与资源红线全案 | 产品决策 / 架构评审 / Neon |
| [`NEON_PLAYBOOK.md`](./NEON_PLAYBOOK.md) | 零歧义开发执行手册：12 文件目录树、Rust FFI 原生代码骨架、JSONL 解析契约、M1–M4 验收标准 | **Neon 开发者必读** |
| [`AGENTS.md`](./AGENTS.md) | 子项目工程铁律、依赖禁令与代码行数预算 | 所有进入本目录的 Agent |

---

## 三、毕业移植为独立项目指南

本目录采用 **100% 自包含零外部相对路径引用** 设计。后续若决定升级为独立一级项目或开源发布仓库，仅需两步：

```powershell
# 1. 整体移出至一级目录（或任意独立 Git 仓库位置）
Move-Item "F:\AgentHistory\CY_AI\token-raiden" "F:\AgentHistory\WB_Token_Raiden"

# 2. 初始化独立仓库
Set-Location "F:\AgentHistory\WB_Token_Raiden"
git init
```

Windows（`.msi` / `.exe`）与 macOS（Universal `.dmg` / `.app`，同时支持 Apple Silicon 与 Intel）跨平台自动打包由项目内规划的 `.github/workflows/release.yml`（GitHub Actions 双端矩阵构建）一键产出，无需在本地同时拥有两台电脑也能发布双端安装包。
