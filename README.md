<p align="center"><img src="Assets/AppIcon.png" width="136" alt="黑猫伸爪推着一团金色毛线"></p>
<h1 align="center">猫猫光标 · Windows 纯 Win32 版</h1>

<p align="center">住在 Windows 系统托盘里的极轻量桌面小猫。追着红点跑，点击挥爪，拖动推毛线球，停下来就坐下睡觉。</p>
<p align="center"><a href="#从源码构建">从源码构建</a> · <a href="#与上游及旧版对比">性能对比</a> · <a href="https://github.com/SpaceX-Vision/CatCursor">上游仓库</a> · <a href="LICENSE">MIT 许可</a></p>

> **隐私声明**
>
> 本程序为纯本地光标动画工具，离线运行，不包含任何网络请求。程序仅在本机处理鼠标移动、点击与滚轮事件用于驱动动画和标记点击位置，不保存或上传鼠标轨迹，也不修改系统注册表中的指针方案。只有手动勾选「开机自动启动」时，才会在当前用户注册表 `HKCU\Software\Microsoft\Windows\CurrentVersion\Run` 下添加或删除 `CatCursorNative` 启动项。

本分支为基于上游 [SpaceX-Vision/CatCursor](https://github.com/SpaceX-Vision/CatCursor) v1.2.0 离线烘焙思路重写的 Windows 原生版，采用 **C++20 + 纯 Win32 + WIC + `UpdateLayeredWindow` + `WM_INPUT`**，零 .NET、WPF、WebView2 及 D3D11/Direct2D 依赖，使用 **Zig 0.17+** 即可完成编译，无需安装 Visual Studio 2022。

> **平台说明**：本分支仅支持 Windows 10 2004 及更新版本 / Windows 11（x64），不支持 macOS。如需使用 macOS 版，请切换至 `main` 分支或前往 [SpaceX-Vision/CatCursor](https://github.com/SpaceX-Vision/CatCursor)。

## 功能与互动

| 操作 | 效果 |
| --- | --- |
| 移动鼠标 | 小猫追着红点走，距离较远时切换奔跑；红点中心即实际点击位置 |
| 静止停留 | 依次进入坐下（1.1 秒）、趴下（2.3 秒）和睡觉（4.4 秒）状态，并自动降帧 |
| 单击左键、右键或中键 | 小猫用对应爪子拍击 |
| 按住左键拖动 | 临时隐藏红点，小猫推起金色毛线球；松开后红点恢复，毛线球滚动淡出 |
| 滚动滚轮 | 触发翻滚动作 |
| 慢速左右轻抚 | 触发呼噜转圈（`purr360`） |
| 快速左右晃动 | 触发转晕摔倒（`spinFall`） |
| 双击托盘图标 | 暂停或恢复猫猫光标 |
| 悬停托盘图标 | 查看当前动画帧率（`猫猫光标 · XX.X FPS`）或暂停状态 |

### 托盘菜单选项

右键单击任务栏通知区域的猫咪图标，可切换以下设置（保存在 `%LOCALAPPDATA%\CatCursorNative\preferences.txt`）：

- **外观与尺寸**：`黑猫` / `橘猫`，以及 `小`（55%）/ `中`（78%）/ `大`（116%）。
- **省电模式（30 帧上限）**：默认关闭（活跃上限 60 FPS，待机 15 FPS，坐下 12 FPS，躺下 20 FPS，睡眠 10 FPS）。开启后活跃上限 30 FPS，待机 12 FPS，坐下 10 FPS，躺下 15 FPS，睡眠 8 FPS。
- **始终保留系统指针**：开启后不替换系统指针，适合搭配远程桌面软件或需要精确选字的场景。
- **开机自动启动**：默认关闭。勾选后仅写入当前用户的 `HKCU\Software\Microsoft\Windows\CurrentVersion\Run\CatCursorNative`，取消勾选即删除；若曾在任务管理器中禁用过，重新勾选会自动清除禁用标记。
- **暂停并恢复系统指针 / 恢复猫猫光标**：暂停时完全停止定时器，CPU 与 GPU 占用归零。
- **退出**：关闭程序并自动恢复系统指针。

## 与上游及旧版对比

以下数据在 Windows 11（16 逻辑核心，125% DPI）同机实测取得，内存口径为任务管理器「内存」列对应的专用工作集（`Working Set - Private`）。

| 指标 | 旧版 v1.1（.NET 8 + WPF + WebView2） | 上游 v1.2.0（MSVC 原生烘焙） | 本分支 `native-zig`（Zig 原生烘焙） |
| --- | :---: | :---: | :---: |
| **GPU 占用** | 14.7% | 0.00% | **0.00%** |
| **活跃 CPU（`--benchmark` 58.7 FPS）** | 6.1%（32.3 FPS） | 0.227% | **0.227%** |
| **睡眠稳态 CPU（预热 10 秒后 5 秒采样）** | 6.1% | 0.117% | **0.000% ~ 0.293%** *(守护 0.000%)* |
| **双进程专用工作集（主 + 守护）** | 185.5 MB+ *(不含 WebView2 进程组)* | 3.38 MB（2.54 + 0.84 MB） | **3.77 MB（2.92 + 0.84 MB）** |
| **双进程总工作集** | — | 24.25 MB | **23.94 MB** |
| **线程数（主 + 守护）** | 多进程大量线程 | 4 + 4 | **4 + 4** |
| **构建工具链** | .NET 8 SDK | Visual Studio 2022 + Node.js | **Zig 0.17+ + Node.js** |

> 说明：程序体积约 42.14 MB，其中约 41.76 MB 为内嵌的压缩 PNG 动画帧合集（`frames.bin`），实际代码段仅约 182.5 KB。本分支使用 64 槽 LRU `HBITMAP` 缓存（上游为 40 槽 FIFO 环），在行走、推球和拉伸动画之间切换时可减少重复解码；睡眠采样为预热 10 秒后连续 5 秒的结果，CPU 波动取决于缓存命中与系统调度。

### 相比上游 v1.2.0 的差异

- **64 槽 LRU 帧缓存**：可同时常驻睡眠 36 帧、行走 24 帧等热点组合。
- **补全轻抚互动**：保留上游未在运行逻辑中触发的呼噜转圈（`purr360`），与快速晃动转晕摔倒（`spinFall`）双触发并存。
- **新增托盘开关**：增加「省电模式（30 帧上限）」、「始终保留系统指针」与「开机自动启动」。
- **轻量构建与产物**：改用 Zig 0.17+ 编译，Release 构建开启 `-O2 -fno-exceptions -fno-rtti -s` 并自动清理 `.pdb` 符号文件。
- **自动自测**：内置 `--self-test` 参数验证帧解码与透明窗口点击穿透。

> 本程序使用离散预烘焙帧（行走、奔跑、拉伸 16 方向，拍爪 8 方向），相比 macOS 实时骨骼版在转身和动作切换处会有轻微离散感。

## 恢复系统指针

程序运行期间会临时替换当前会话中的 14 种常用系统指针（拖动毛线球时隐藏红点）。退出或暂停时会自动恢复，且第二个极轻量的 `CatCursorNative.exe --guard` 进程（专用工作集约 0.84 MB，CPU 0.000%）负责在主进程意外终止时恢复原指针。

如果两个进程同时被强制结束，可采用以下任一方式恢复：

1. 在程序所在目录运行以下命令：

```powershell
.\CatCursorNative.exe --restore
```

2. 按 `Win + R` 输入 `main.cpl`，在「指针」选项卡重新应用原有指针方案。

## 从源码构建

### 环境要求

- Windows 10 2004 或更新版本 / Windows 11（x64）
- [Zig](https://ziglang.org/) 0.17 或更新版本（已加入 `PATH`）
- [Node.js](https://nodejs.org/) 与 npm（仅首次构建或重新烘焙帧数据时需要）

### 构建步骤

```powershell
# 首次运行会自动在 tools/ 中安装 @napi-rs/canvas、烘焙帧数据并编译输出 dist\CatCursorNative.exe
.\build.ps1

# 强制重新从 Resources\ 烘焙帧数据并构建
.\build.ps1 -Bake

# 调试构建（保留符号）
.\build.ps1 -Debug
```

### 命令行参数

```powershell
# 手动恢复当前会话的系统指针
.\dist\CatCursorNative.exe --restore

# 自动化自测（不替换系统指针，日志位于 %LOCALAPPDATA%\CatCursorNative\test.log）
.\dist\CatCursorNative.exe --self-test

# 5 秒模拟交互基准测试（日志位于 %LOCALAPPDATA%\CatCursorNative\benchmark.log）
.\dist\CatCursorNative.exe --benchmark
```

## 目录结构

```text
.
├── Assets/
│   ├── AppIcon.ico         # Windows 应用图标
│   └── AppIcon.png         # README 展示图
├── Resources/
│   ├── app.manifest        # PerMonitorV2 DPI 感知清单
│   ├── app.rc              # 图标、清单与 RCDATA 资源脚本
│   ├── cat.js              # 上游程序化猫咪模型与动作定义
│   └── yarn.js             # 上游毛线球模型与物理定义
├── src/
│   ├── com_ptr.h           # 极简 RAII ComPtr
│   ├── graphics.h          # WIC PNG 解码、64 槽 LRU 缓存与 UpdateLayeredWindow 图层
│   ├── laser.h             # 激光红点光标替换与句柄继承 --guard 守护
│   ├── settings.h/.cpp     # 偏好设置读写
│   ├── tray.h/.cpp         # Win32 系统托盘图标与菜单
│   └── main.cpp            # WM_INPUT 异步监听、状态机、自适应降频与主循环
├── tools/
│   ├── bake.cjs            # Node.js + @napi-rs/canvas 离线烘焙脚本
│   └── package.json        # 烘焙依赖声明
├── build.ps1               # 一键烘焙与 Zig 编译脚本
├── .gitignore
├── LICENSE
└── README.md
```

## 致谢与许可

动画模型、毛线球模拟与原始设计来自 [SpaceX-Vision/CatCursor](https://github.com/SpaceX-Vision/CatCursor)。本项目基于 [MIT 许可证](LICENSE) 开源。
