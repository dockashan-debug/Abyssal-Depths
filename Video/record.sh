#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p takes
prefix=/tmp/av/usr
if [[ -d $prefix ]]; then
 export PATH="$prefix/bin:$PATH" LD_LIBRARY_PATH="$(dirname "$(find "$prefix/lib" -name libprotocol-native.so -print -quit)"):$prefix/lib/x86_64-linux-gnu:$prefix/lib/x86_64-linux-gnu/pulseaudio:${LD_LIBRARY_PATH:-}"
else prefix=/usr; fi
dir=$(mktemp -d)
export DISPLAY=:${SCREEN_ID:-93} XAUTHORITY="$dir/auth" PULSE_SERVER="unix:$dir/native" PULSE_RUNTIME_PATH="$dir" XDG_CACHE_HOME="$dir/cache" XDG_CONFIG_HOME="$dir/config" HOME="$dir"
touch "$XAUTHORITY"
xauth add "$DISPLAY" . "$(openssl rand -hex 16)"
Xvfb "$DISPLAY" -screen 0 2080x1240x24 -nolisten tcp -auth "$XAUTHORITY" &
x=$!
trap 'kill "$x" ${a:-} 2>/dev/null || true; wait || true; python3 -c "import shutil,sys; shutil.rmtree(sys.argv[1])" "$dir"' EXIT
pulseaudio --daemonize=no --use-pid-file=no --exit-idle-time=-1 --disable-shm=yes -n -p "$(dirname "$(find "$prefix/lib" -name module-null-sink.so -print -quit)")" -L "module-native-protocol-unix socket=$dir/native" -L "module-null-sink sink_name=depths rate=48000 channels=2" >"$dir/pulse.log" 2>&1 &
a=$!
for i in {1..40};do
 if pactl info >/dev/null 2>&1 && xdpyinfo >/dev/null 2>&1;then break;fi
 sleep .15
done
pactl list short sources
xdpyinfo | grep dimensions
for role in "$@"; do node capture.cjs "$role"; done
