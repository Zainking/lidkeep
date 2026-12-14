#!/bin/bash
# lidkeep 卸载脚本：停止守护、恢复系统休眠、删除文件
# 用法: sudo ./uninstall.sh

set -eu
export PATH=/usr/bin:/bin:/usr/sbin:/sbin

BIN=/usr/local/bin/lidkeep
PLIST=/Library/LaunchDaemons/local.lidkeep.plist
LOG=/var/log/lidkeep.log
LABEL=local.lidkeep

if [ "$(id -u)" -ne 0 ]; then
    echo "需要管理员权限，请用: sudo ./uninstall.sh" >&2
    exit 1
fi

echo "==> 停止守护进程"
launchctl bootout "system/$LABEL" 2>/dev/null || true

echo "==> 强制恢复休眠开关 (disablesleep 0)"
pmset -a disablesleep 0

echo "==> 删除文件"
rm -f "$PLIST" "$BIN" "$LOG"

echo
echo "==> 已卸载。当前状态："
pmset -g | grep -i "SleepDisabled" && echo "(若显示 0 即已恢复正常休眠)" || echo "SleepDisabled 已归零（未出现在输出中）"
