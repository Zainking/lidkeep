#!/bin/bash
# lidkeep 安装脚本：把守护脚本与 LaunchDaemon 部署到系统目录
# 用法: sudo ./install.sh

set -eu
export PATH=/usr/bin:/bin:/usr/sbin:/sbin

SRC="$(cd "$(dirname "$0")" && pwd)"
BIN=/usr/local/bin/lidkeep
PLIST=/Library/LaunchDaemons/local.lidkeep.plist
LOG=/var/log/lidkeep.log
LABEL=local.lidkeep

if [ "$(id -u)" -ne 0 ]; then
    echo "需要管理员权限，请用: sudo ./install.sh" >&2
    exit 1
fi

echo "==> 部署 $BIN"
mkdir -p /usr/local/bin
install -m 755 -o root -g wheel "$SRC/bin/lidkeep" "$BIN"

echo "==> 准备日志 $LOG"
touch "$LOG"
chown root:wheel "$LOG"
chmod 644 "$LOG"

echo "==> 部署 $PLIST"
install -m 644 -o root -g wheel "$SRC/launchd/local.lidkeep.plist" "$PLIST"

# 旧版本先卸载，避免重复注册
launchctl bootout "system/$LABEL" 2>/dev/null || true

echo "==> 注册 LaunchDaemon"
launchctl bootstrap system "$PLIST"
launchctl enable "system/$LABEL"

sleep 1
echo
echo "==> 安装完成，当前状态："
"$BIN" status
echo
echo "日志: $LOG"
echo "卸载: sudo $SRC/uninstall.sh"
