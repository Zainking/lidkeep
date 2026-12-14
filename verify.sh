#!/bin/bash
# lidkeep verify — prove whether lid-closed stay-awake actually worked.
#
# Usage:
#   ./verify.sh          Show all sleep events since last boot
#   ./verify.sh 30       Show sleep events in the last 30 minutes
#
# Look for "Entering Sleep state due to 'Clamshell Sleep'" inside your
# closed-lid window. If it appears, the lid still slept.
#
# Exit codes: 0 = no sleep in window (good), 1 = sleep detected, 2 = usage error

set -u
export PATH=/usr/bin:/bin:/usr/sbin:/sbin

WINDOW="${1:-}"

if [ -n "$WINDOW" ] && ! printf '%s' "$WINDOW" | grep -qE '^[0-9]+$'; then
    echo "Usage: $0 [minutes]" >&2
    exit 2
fi

echo "== lidkeep verify =="
echo

printf 'Power:         %s\n' "$(pmset -g ps 2>/dev/null | grep -q 'AC Power' && echo AC || echo BATTERY)"
printf 'Battery:       %s%%\n' "$(pmset -g ps 2>/dev/null | sed -n 's/.*[[:space:]]\([0-9]\{1,3\}\)%;.*/\1/p' | head -1)"
printf 'SleepDisabled: %s\n' "$(pmset -g 2>/dev/null | grep -q 'SleepDisabled.*1' && echo 1 || echo 0)"
echo

if [ -n "$WINDOW" ]; then
    CUTOFF="$(date -v-"${WINDOW}"M '+%Y-%m-%d %H:%M:%S')"
    echo "Scanning sleep events since ${CUTOFF} (last ${WINDOW} min)..."
else
    CUTOFF=""
    echo "Scanning sleep events since last boot..."
fi

EVENTS="$(pmset -g log 2>/dev/null \
    | grep -E 'Entering Sleep state|Wake from' \
    | awk -v cutoff="$CUTOFF" '
        {
            ts = $1 " " $2
            if (cutoff == "" || ts >= cutoff) print
        }')"

if [ -z "$EVENTS" ]; then
    echo
    echo "No sleep events in this window."
    echo "RESULT: lid-closed stay-awake appears to be WORKING."
    exit 0
fi

echo
echo "Sleep / wake events in window:"
printf '%s\n' "$EVENTS"
echo

if printf '%s' "$EVENTS" | grep -q "Clamshell Sleep"; then
    echo "RESULT: FOUND 'Clamshell Sleep' — the lid still went to sleep."
    echo "        Check: is the Mac on AC power? Is the daemon running (lidkeep status)?"
    exit 1
fi

echo "RESULT: no 'Clamshell Sleep' found — lid-closed stay-awake appears to be WORKING."
echo "        (Idle/Maintenance sleeps are unrelated to the lid.)"
exit 0
