# CatCursorNative（猫猫光标 · 纯 Win32 离线烘焙版）

基于上游 `v1.2.0` 的离线烘焙思路重写：**C++20 + 纯 Win32 + WIC + `UpdateLayeredWindow` + `WM_INPUT`**，零 D3D11 / Direct2D / DirectComposition / WebView2 / .NET 依赖，追求极限低 CPU、**0.00% GPU** 与极小内存占用。

> 使用本机 **Zig 0.17.0**（`zig rc` + `zig c++ -target x86_64-windows-gnu -std=c++20 -O2 -fno-exceptions -fno-rtti`）编译，全程未修改原项目 `D:\Projects\CatCursor`。

## 三代方案实测对比（Windows 11，16 逻辑核心，125% DPI）

| 指标 | 原版 v1.1（.NET 8 + WPF + WebView2） | GPU SDF v1（D3D11 + D2D + DComp） | **当前 v2（纯 Win32 离线烘焙）** |
| :--- | :---: | :---: | :---: |
| **GPU 占用** | **14.7%** | 未单采（存在 D3D11/DComp 合成） | **0.00%** |
| **主进程内存（任务管理器专用工作集）** | **139.3 MB** *(不含 WebView2 进程组)* | 8.91 ~ 9.22 MB *(总 WS 36~39 MB)* | **3.31 ~ 3.57 MB** *(总 WS 18~22 MB)* |
| **守护进程 `--guard` 内存（专用工作集）** | **46.2 MB** | 提交 1.78 MB *(总 WS 9.28 MB)* | **0.84 MB** *(总 WS 7.41 MB)* |
| **双进程合计内存（专用工作集）** | **185.5 MB+** *(含 WebView2 达 300~450 MB)* | ~10~11 MB | **4.14 ~ 4.41 MB** |
| **CPU 占用（静止 / 睡眠）** | **6.1%**（32.3 FPS） | 0.68% / 0.59% | **0.331% / 0.293%** *(守护 0.000%)* |
| **线程数（主 + 守护）** | 多进程大量线程 | 34 + 4 | **4 + 4** |
| **程序体积** | ~70 MB | 827.5 KB | **42.36 MB** *(含 41.76 MB 内嵌 PNG 帧)* |

> 注：以上“内存”口径为任务管理器“内存”列对应的 `Working Set - Private`。v2 首次播放某个动画片段（如躺下/睡觉）时需用 WIC 解码 PNG 进入 64 槽 LRU 缓存，全部命中缓存后 CPU 占用还会进一步下降。

## 相比上游 v1.2.0 的补充

- 使用 **64 槽 LRU `HBITMAP` 缓存**（同时容纳 36 帧睡眠 + 24 帧行走 + 毛线球，避免切换抖动）。
- 保留**轻抚触发呼噜转圈（`purr360`）**与快速晃动转晕摔倒（`spinFall`）双触发。
- 新增托盘开关：**「省电模式（30 帧上限）」**与**「始终保留系统指针」**（兼容远程桌面）。
- 句柄继承守护进程使用 `CREATE_NO_WINDOW` 且不导入任何图形 DLL，常驻专用工作集仅 **0.84 MB**。

## 托盘菜单与交互

- 右键系统托盘猫咪图标：
  - **黑猫** / **橘猫**
  - **小**（55%）/ **中**（78%）/ **大**（116%）
  - **省电模式（30 帧上限）**（开启后活跃 30 FPS、待机 12 FPS、坐下 10 FPS、躺下 15 FPS、睡眠 8 FPS）
  - **始终保留系统指针**
  - **暂停并恢复系统指针** / **恢复猫猫光标**（双击托盘图标也可快速切换）
  - **退出**
- 悬停托盘图标显示当前帧率（`猫猫光标 · XX.X FPS`）。
- 配置文件保存在 `%LOCALAPPDATA%\CatCursorNative\preferences.txt`。

## 构建与命令行参数

环境要求：**Zig 0.17+**；首次构建（或使用 `-Bake` 重新烘焙帧数据）还需要 **Node.js / npm**（脚本会自动在 `tools/` 中安装 `@napi-rs/canvas` 并生成 `build\frames.bin` 与 `build\clips.h`）。

```powershell
# 首次构建会自动安装依赖、烘焙帧数据并编译；后续复用 build\frames.bin 快速构建
.\build.ps1

# 强制重新从 resources\ 离线烘焙帧数据并构建
.\build.ps1 -Bake

# 手动恢复当前会话的系统指针
.\dist\CatCursorNative.exe --restore

# 自动化端到端自测（日志：%LOCALAPPDATA%\CatCursorNative\test.log）
.\dist\CatCursorNative.exe --self-test

# 5 秒模拟交互基准测试（日志：%LOCALAPPDATA%\CatCursorNative\benchmark.log）
.\dist\CatCursorNative.exe --benchmark
```

## 目录结构

```text
CatCursorNative/
├── assets/AppIcon.ico
├── resources/
│   ├── app.manifest        # PerMonitorV2 DPI 感知清单
│   ├── app.rc              # 图标、清单与 RCDATA 资源脚本
│   ├── cat.js              # 原版程序化猫咪模型与动作定义
│   └── yarn.js             # 原版毛线球模型与物理定义
├── src/
│   ├── com_ptr.h           # 极简 RAII ComPtr
│   ├── graphics.h          # WIC PNG 解码、64 槽 LRU 缓存与 UpdateLayeredWindow 图层
│   ├── laser.h             # 激光红点光标替换与句柄继承超轻量 --guard 守护
│   ├── settings.h/.cpp     # 偏好设置读写
│   ├── tray.h/.cpp         # Win32 系统托盘图标与菜单
│   └── main.cpp            # WM_INPUT 异步监听、状态机、自适应降频与主循环
├── tools/
│   ├── bake.cjs            # Node.js + @napi-rs/canvas 离线烘焙脚本
│   └── package.json        # 烘焙依赖声明
├── build.ps1
├── .gitignore
└── LICENSE
```
