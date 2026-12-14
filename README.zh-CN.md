# lidkeep

**合盖不休眠，但只在插电时。** 让 Claude Code、Codex、Cursor Agent、CI 构建、模型训练在你合上 MacBook 盖子后继续跑，拔掉电源立刻恢复正常休眠。

[![Platform](https://img.shields.io/badge/platform-macOS%2014%2B-black)](https://www.apple.com/macos/)
[![Chip](https://img.shields.io/badge/Apple%20Silicon-arm64-blue)](https://support.apple.com/en-us/HT211814)
[![License](https://img.shields.io/badge/license-MIT-green)](LICENSE)
[![Dependencies](https://img.shields.io/badge/dependencies-none-brightgreen)](#兼容性)
[![Website](https://img.shields.io/badge/website-lidkeep.wangziyi.site-3fb950)](https://lidkeep.wangziyi.site)

**Languages:** **[English →](README.md)** · 简体中文 · **[官网 →](https://lidkeep.wangziyi.site)**

---

## 为什么需要它

你在跑一个 AI Agent，它要写 40 分钟代码。你合上盖子去吃饭，回来发现任务死了 —— 因为合盖会强制休眠，Agent 进程被挂起。

网上的答案分成两派，**两派都是错的**：

| 常见建议 | 问题 |
|---|---|
| `caffeinate -s` / `caffeinate -i` | **合盖时完全无效**。caffeinate 只能阻止「空闲休眠」，合盖是另一条强制路径，软件断言覆盖不了。 |
| `sudo pmset -a disablesleep 1` | **确实有效，但很危险**。它是全局开关、跨重启持久、不分电源类型，还会一并关掉低电量强制休眠保护。你忘了关，它就一直开着。 |

`lidkeep` 用第三种做法：**保留 `disablesleep` 的唯一有效机制，但把它收窄成「仅插电时生效」，并且永不遗留。**

---

## 它做了什么

一个 LaunchDaemon 守护进程，每 20 秒对齐一次电源状态：

| 场景 | SleepDisabled | 结果 |
|---|---|---|
| 插电，电量 > 20% | `1` | 合盖继续跑 ✅ |
| 拔掉电源 | `0` | 立即恢复正常休眠 ✅ |
| 电量 ≤ 20%（阈值可调） | `0` | 保留断电保护，不会电量耗尽直接黑屏 ✅ |
| 重启 / 开机 | 按当时电源状态自动判定 | 不需要任何手动操作 ✅ |
| 卸载 | 强制归零 | 不会留下悬空开关 ✅ |

核心是这句话：**`disablesleep` 是 macOS 上唯一能让合盖不休眠的开关，而 `lidkeep` 负责在你不该用它的时候把它关掉。**

---

## 安装

```bash
git clone https://github.com/Zainking/lidkeep.git
cd lidkeep
sudo ./install.sh
```

安装完立即生效。

### 会开机自动启动吗？

**会，不需要额外操作。** plist 里带了 `RunAtLoad` + `KeepAlive`，所以 `launchd` 每次开机都会在登录之前就把守护进程拉起来；万一进程意外退出，10 秒内会被自动重启。

确认它已注册：

```bash
sudo launchctl print system/local.lidkeep | grep -E "state|program"
```

应该看到 `state = running` 和 `program = /usr/local/bin/lidkeep`。如果发现被禁用或已卸载，重新注册：

```bash
sudo launchctl enable system/local.lidkeep
sudo launchctl bootstrap system /Library/LaunchDaemons/local.lidkeep.plist
```

因为它是 **LaunchDaemon**（不是 LaunchAgent），以 root 身份在系统级运行，**不需要你登录桌面**就已经在工作。

## 查看状态

```bash
lidkeep status
```

```
Power:         AC
Battery:       100%
SleepDisabled: 1  (lid closed = keeps running)
Daemon:        running
```

## 卸载

```bash
sudo ./uninstall.sh
```

会先停守护进程，再**强制**把 `disablesleep` 归零，最后删文件。即使守护已经挂了，这个开关也不会留下。

---

## 验证它真的生效了

直接跑内置的验证脚本，它会去系统日志里找 `Clamshell Sleep` 记录：

```bash
./verify.sh        # 查开机以来全部
./verify.sh 30     # 只查最近 30 分钟
```

典型输出（**未启用 lidkeep 时的真实日志**）：

```
Sleep / wake events in window:
2026-12-14 08:59:00 Wake   Wake from Deep Idle ... due to ... lid ... Using AC (Charge:100%)
2026-12-14 09:04:31 Sleep  Entering Sleep state due to 'Clamshell Sleep' ... Using AC (Charge:100%) 25 secs
2026-12-14 09:04:56 Wake   Wake from Deep Idle ... due to ... lid ... Using AC (Charge:100%)

RESULT: FOUND 'Clamshell Sleep' — the lid still went to sleep.
```

看到 `due to 'Clamshell Sleep'` 就说明合盖确实睡了。启用 lidkeep 后再跑一次，这一行应该消失。

也可以手工查：

```bash
pmset -g log | grep -E "Clamshell Sleep|Wake from" | tail -20
```

---

## 重要限制（请务必读）

**1. 散热。** MacBook Air 没有风扇，靠机身和键盘面被动散热。合盖会封住主要散热面。合盖跑长任务时**请敞开放在桌面上**，不要塞进包里，否则会迅速降频，长期对电池也不好。

**2. 不要和手动开关混用。** 守护运行期间不要自己执行 `sudo pmset -a disablesleep 1` —— 守护会在 20 秒内按电源状态改回去，你会以为是 bug。

**3. 它不分电源类型是 `pmset` 的固有限制。** `disablesleep` 是单一全局标志，`pmset -c disablesleep 1`（仅充电时生效）是**流传很广的错误做法**，实际不生效。这正是需要守护进程轮询的原因。

**4. 需要外接显示器的场景不需要它。** 如果你本来就接着显示器 + 电源 + 外接键鼠，那是官方支持的 clamshell mode，合盖自动保持唤醒，什么都不用装。

**5. 系统更新后可能失效。** macOS 大版本升级后 `pmset` 行为若有变化，重跑一次 `sudo ./install.sh`。

---

## 什么时候你其实不需要它

- **只跑一小时以内、人还在桌边** → `caffeinate -i -w <pid>` 就够了，零风险，别动系统设置。
- **有外接显示器** → 官方 clamshell mode，什么都不用装。
- **只是不想屏幕黑掉** → `caffeinate -d`。

`lidkeep` 是为「真的要走开，且任务必须跑完」这个场景做的。

---

## 工作原理

```
launchd (local.lidkeep.plist, RunAtLoad + KeepAlive)
   └── /usr/local/bin/lidkeep watch
          └── 每 20 秒:
                pmset -g ps        → AC / BATTERY
                pmset -g ps        → 电量百分比
                pmset -g           → SleepDisabled 当前值
                pmset -a disablesleep {0|1}   ← 仅在需要变更时调用
```

日志：`/var/log/lidkeep.log`，每次开关切换都有记录。怀疑没生效时先看这里有没有 `reconcile:` 行。

调整电量阈值：编辑 `/usr/local/bin/lidkeep` 里的 `BATT_FLOOR`（默认 20），然后 `sudo launchctl kickstart -k system/local.lidkeep`。

---

## 兼容性

- macOS 14 (Sonoma) 及以上
- Apple Silicon (M1/M2/M3/M4) 与 Intel Mac 笔记本
- 无第三方依赖，纯 bash + 系统自带 `pmset` / `launchctl`
- 需要管理员权限（`sudo`）安装，因为要写入 `/Library/LaunchDaemons`

---

## 相关搜索

合盖不休眠 · 合盖继续运行 · MacBook 合盖不睡眠 · caffeinate 合盖无效 · pmset disablesleep · SleepDisabled · Claude Code 合盖运行 · Codex 后台运行 · AI Agent 保持唤醒 · macOS keep awake lid closed · prevent sleep clamshell · LaunchDaemon sleep

---

## License

MIT
