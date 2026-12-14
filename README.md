# lidkeep

**Keep your MacBook awake with the lid closed — but only on AC power.** Let Claude Code, Codex, Cursor Agent, long builds, and model training keep running after you shut the lid. Unplug, and normal sleep returns instantly.

[![Platform](https://img.shields.io/badge/platform-macOS%2014%2B-black)](https://www.apple.com/macos/)
[![Chip](https://img.shields.io/badge/Apple%20Silicon-arm64-blue)](https://support.apple.com/en-us/HT211814)
[![License](https://img.shields.io/badge/license-MIT-green)](LICENSE)
[![Dependencies](https://img.shields.io/badge/dependencies-none-brightgreen)](#compatibility)
[![Website](https://img.shields.io/badge/website-lidkeep.wangziyi.site-3fb950)](https://lidkeep.wangziyi.site)

**Languages:** English · **[简体中文 →](README.zh-CN.md)** · **[Website →](https://lidkeep.wangziyi.site)**

---

## The problem

You start an AI coding agent. It needs 40 minutes. You close the lid and go eat. You come back and the task is dead — closing the lid forces the machine to sleep, and the agent process gets suspended.

The internet gives you two answers. **Both are wrong.**

| Common advice | What's wrong |
|---|---|
| `caffeinate -s` / `caffeinate -i` | **Does nothing when the lid is closed.** caffeinate only blocks *idle* sleep. Lid-close is a separate forced path that power assertions cannot override. |
| `sudo pmset -a disablesleep 1` | **Works, but dangerous.** A global flag, persists across reboots, ignores power source, and silently disables the low-battery forced-sleep protection. Forget to undo it and it stays on forever. |

`lidkeep` takes a third path: **keep the only mechanism that actually works, but scope it to AC power — and never leave it dangling.**

---

## What it does

A LaunchDaemon reconciles power state every 20 seconds:

| Situation | SleepDisabled | Result |
|---|---|---|
| On AC, battery > 20% | `1` | Lid closed, keeps running ✅ |
| Unplugged | `0` | Normal sleep restored instantly ✅ |
| Battery ≤ 20% (configurable) | `0` | Low-battery protection preserved ✅ |
| Reboot | Auto-detected | No manual step needed ✅ |
| Uninstall | Forced to `0` | No dangling flag ✅ |

The one-liner: **`disablesleep` is the only switch on macOS that survives a closed lid, and `lidkeep` is the thing that turns it back off when you shouldn't have it on.**

---

## Install

```bash
git clone https://github.com/Zainking/lidkeep.git
cd lidkeep
sudo ./install.sh
```

Takes effect immediately.

### Does it start at boot?

**Yes, automatically — no extra step.** The plist ships with `RunAtLoad` + `KeepAlive`, so `launchd` starts the daemon at every boot before you log in, and restarts it within 10 seconds if it ever dies.

Check that it's registered:

```bash
sudo launchctl print system/local.lidkeep | grep -E "state|program"
```

You should see `state = running` and `program = /usr/local/bin/lidkeep`. If the daemon is disabled or was unloaded, re-register it:

```bash
sudo launchctl enable system/local.lidkeep
sudo launchctl bootstrap system /Library/LaunchDaemons/local.lidkeep.plist
```

Because it's a **LaunchDaemon** (not a LaunchAgent), it runs as root at system level and does not require you to be logged in.

## Status

```bash
lidkeep status
```

```
Power:         AC
Battery:       100%
SleepDisabled: 1  (lid closed = keeps running)
Daemon:        running
```

## Uninstall

```bash
sudo ./uninstall.sh
```

Stops the daemon, **forces** `disablesleep` back to `0`, then removes files. The flag will not be left behind even if the daemon already died.

---

## Verify it actually works

Run the bundled verifier — it greps the system log for `Clamshell Sleep`:

```bash
./verify.sh        # since last boot
./verify.sh 30     # last 30 minutes only
```

Typical output (**real log, with lidkeep NOT installed**):

```
Sleep / wake events in window:
2026-12-14 08:59:00 Wake   Wake from Deep Idle ... due to ... lid ... Using AC (Charge:100%)
2026-12-14 09:04:31 Sleep  Entering Sleep state due to 'Clamshell Sleep' ... Using AC (Charge:100%) 25 secs
2026-12-14 09:04:56 Wake   Wake from Deep Idle ... due to ... lid ... Using AC (Charge:100%)

RESULT: FOUND 'Clamshell Sleep' — the lid still went to sleep.
```

Seeing `due to 'Clamshell Sleep'` means the lid really did sleep. Run it again after enabling lidkeep — that line should be gone.

Or check manually:

```bash
pmset -g log | grep -E "Clamshell Sleep|Wake from" | tail -20
```

---

## Important limitations

**1. Heat.** MacBook Air has no fan and dumps heat through the chassis and keyboard deck. A closed lid blocks most of that surface. Keep the machine **open on a desk** while running long closed-lid jobs — do not put it in a bag. Sustained thermal throttling and battery wear are real.

**2. Don't mix with manual toggles.** While the daemon runs, do not execute `sudo pmset -a disablesleep 1` yourself. The daemon will revert it within 20 seconds based on power state, and you'll think it's a bug.

**3. Power-source scoping is a `pmset` limitation, not a design choice.** `disablesleep` is a single global flag; `pmset -c disablesleep 1` (AC-only) is a **widely repeated myth** that does not work. That's exactly why a polling daemon is required.

**4. If you have an external display, you don't need this.** Display + power + external keyboard/mouse is Apple's supported clamshell mode — the Mac stays awake with the lid closed and you install nothing.

**5. Major OS upgrades may reset behavior.** Re-run `sudo ./install.sh` after a macOS major version bump.

---

## When you don't need it

- **Under an hour, you're nearby** → `caffeinate -i -w <pid>` is enough. Zero risk, don't touch system settings.
- **External display attached** → official clamshell mode.
- **You just don't want the screen to dim** → `caffeinate -d`.

`lidkeep` is for the case where you genuinely walk away and the job must finish.

---

## How it works

```
launchd (local.lidkeep.plist, RunAtLoad + KeepAlive)
   └── /usr/local/bin/lidkeep watch
          └── every 20s:
                pmset -g ps        → AC / BATTERY
                pmset -g ps        → battery percentage
                pmset -g           → current SleepDisabled
                pmset -a disablesleep {0|1}   ← only when a change is needed
```

Log: `/var/log/lidkeep.log`. Every toggle is recorded. If you suspect it isn't working, look for `reconcile:` lines first.

Change the battery threshold: edit `BATT_FLOOR` in `/usr/local/bin/lidkeep` (default 20), then `sudo launchctl kickstart -k system/local.lidkeep`.

---

## Compatibility

- macOS 14 (Sonoma) or later
- Apple Silicon (M1–M4) and Intel Mac laptops
- No third-party dependencies — pure bash plus the built-in `pmset` / `launchctl`
- Requires admin rights (`sudo`) to install, since it writes to `/Library/LaunchDaemons`

---

## Keywords

keep macbook awake lid closed · prevent sleep clamshell mode · caffeinate not working lid closed · pmset disablesleep · SleepDisabled · run claude code with lid closed · codex background agent mac · AI agent keep mac awake · macbook headless closed lid · LaunchDaemon sleep assertion

---

## License

MIT
