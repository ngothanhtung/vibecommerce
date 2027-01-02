#!/usr/bin/env bash
# Starts the VibeCommerce apps for local development in one terminal. Ctrl+C stops all of them.
#
#   ./scripts/dev.sh                  # api + web (everything except the POS desktop app)
#   ./scripts/dev.sh api              # the four .NET hosts
#   ./scripts/dev.sh web              # shop + admin frontend + Next.js and Nuxt storefronts (and the APIs they need)
#   ./scripts/dev.sh store admin      # pick apps by name (list below)
#   ./scripts/dev.sh all pos          # also the POS desktop app (Tauri, needs Rust)
#   ./scripts/dev.sh --migrate        # apply database migrations first
#   ./scripts/dev.sh --no-build       # skip `dotnet build` (hosts already built)
#
# Apps:  store      FrontStoreWeb       https://localhost:7100
#        admin-api  BackOfficeApi       https://localhost:7200/docs
#        store-api  FrontStoreApi       https://localhost:7300/docs
#        pos-api    FrontStorePosApi    https://localhost:7400/docs
#        admin      BackOfficeWeb       http://localhost:5173   (needs admin-api)
#        next       FrontStoreWebNextjs http://localhost:3000   (needs store-api)
#        nuxt       FrontStoreWebNuxtjs http://localhost:3001   (needs store-api)
#        pos        FrontStorePos       Tauri window            (needs pos-api)
# Groups: api = admin-api store-api pos-api; web = store admin next nuxt; all = api + web.
#
# Before the .NET hosts start, the database of ConnectionStrings:DefaultConnection (environment variable, else
# the shared user secrets `vibecommerce-dev`) must answer; when it is on this machine and down, the stopped
# Docker container publishing its port is started. An app whose port is already taken is left alone (it is
# probably running already). Output goes to this terminal with the app name in front and to
# .data/logs/<app>.log. Written for the bash 3.2 of macOS.

set -uo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
LOG_DIR="$ROOT/.data/logs"
MIGRATE=0
BUILD=1
WANTED=""

usage() { sed -n '2,27p' "$0" | sed 's/^# \{0,1\}//'; }

add() { case " $WANTED " in *" $1 "*) ;; *) WANTED="$WANTED $1" ;; esac; }

for arg in "$@"; do
  case "$arg" in
    --migrate) MIGRATE=1 ;;
    --no-build) BUILD=0 ;;
    -h|--help) usage; exit 0 ;;
    all) for a in admin-api store-api pos-api store admin next nuxt; do add "$a"; done ;;
    api) for a in admin-api store-api pos-api; do add "$a"; done ;;
    web) for a in store admin next nuxt; do add "$a"; done ;;
    store|admin-api|store-api|pos-api|admin|next|nuxt|pos) add "$arg" ;;
    *) echo "Không biết app '$arg'." >&2; usage >&2; exit 2 ;;
  esac
done
[ -z "$WANTED" ] && for a in admin-api store-api pos-api store admin next nuxt; do add "$a"; done

# A frontend brings the API it talks to.
case " $WANTED " in *" admin "*) add admin-api ;; esac
case " $WANTED " in *" next "*|*" nuxt "*) add store-api ;; esac
case " $WANTED " in *" pos "*) add pos-api ;; esac

# name -> kind | directory | port | url | label | color
app_info() {
  case "$1" in
    store)     echo "dotnet|src/FrontStoreWeb/VibeCommerce.FrontStoreWeb|7100|https://localhost:7100|Cửa hàng (FrontStoreWeb)|32" ;;
    admin-api) echo "dotnet|src/BackOfficeApi/VibeCommerce.BackOfficeApi|7200|https://localhost:7200/docs|API quản trị (BackOfficeApi)|35" ;;
    store-api) echo "dotnet|src/FrontStoreApi/VibeCommerce.FrontStoreApi|7300|https://localhost:7300/docs|Store API (FrontStoreApi)|36" ;;
    pos-api)   echo "dotnet|src/FrontStorePosApi/VibeCommerce.FrontStorePosApi|7400|https://localhost:7400/docs|POS API (FrontStorePosApi)|33" ;;
    admin)     echo "npm|src/BackOfficeWeb|5173|http://localhost:5173|Trang quản trị (BackOfficeWeb)|95" ;;
    next)      echo "npm|src/HeadlessWebClients/FrontStoreWebNextjs|3000|http://localhost:3000|Cửa hàng Next.js|96" ;;
    nuxt)      echo "npm|src/HeadlessWebClients/FrontStoreWebNuxtjs|3001|http://localhost:3001|Cửa hàng Nuxt|92" ;;
    pos)       echo "tauri|src/FrontStorePos|1420|cửa sổ app|Máy bán hàng (Tauri)|93" ;;
  esac
}
field() { app_info "$1" | cut -d'|' -f"$2"; }

# The API an app waits for before it starts (Next.js and Nuxt read the Store API's dev certificate at start).
needs_port() {
  case "$1" in
    next|nuxt) echo 7300 ;;
    pos) echo 7400 ;;
    *) echo "" ;;
  esac
}

port_busy() {
  if command -v lsof >/dev/null 2>&1; then
    lsof -nP -iTCP:"$1" -sTCP:LISTEN -t >/dev/null 2>&1
  else
    (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null
  fi
}

wait_port() { # port seconds
  local i=0
  while [ "$i" -lt "$2" ]; do
    port_busy "$1" && return 0
    sleep 1
    i=$((i + 1))
  done
  return 1
}

say() { printf '\033[1m%s\033[0m\n' "$*"; }

# Host and port of the database, read from the connection string without printing it (it holds the password).
db_endpoint() {
  local cs="${ConnectionStrings__DefaultConnection:-}" file host port
  if [ -z "$cs" ]; then
    for file in "$HOME/.microsoft/usersecrets/vibecommerce-dev/secrets.json" "${APPDATA:-/nonexistent}/Microsoft/UserSecrets/vibecommerce-dev/secrets.json"; do
      [ -f "$file" ] || continue
      cs="$(grep -o '"ConnectionStrings:DefaultConnection"[[:space:]]*:[[:space:]]*"[^"]*"' "$file" | sed 's/.*:[[:space:]]*"\(.*\)"/\1/')"
      break
    done
  fi
  [ -n "$cs" ] || return 1
  host="$(printf '%s' "$cs" | tr ';' '\n' | grep -i '^[[:space:]]*\(host\|server\)[[:space:]]*=' | head -1 | cut -d= -f2 | tr -d ' ' | cut -d, -f1)"
  port="$(printf '%s' "$cs" | tr ';' '\n' | grep -i '^[[:space:]]*port[[:space:]]*=' | head -1 | cut -d= -f2 | tr -d ' ')"
  echo "${host:-localhost} ${port:-5432}"
}

# The database must answer before a .NET host starts, otherwise it dies at startup.
ensure_db() {
  local endpoint host port container names
  endpoint="$(db_endpoint)" || { echo "• Không đọc được ConnectionStrings:DefaultConnection: bỏ qua bước kiểm tra database."; return 0; }
  host="${endpoint% *}"; port="${endpoint#* }"
  case "$host" in localhost|127.0.0.1|::1) ;; *) return 0 ;; esac
  port_busy "$port" && return 0
  if command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then
    names=""
    for container in $(docker ps -aq 2>/dev/null); do
      if docker inspect -f '{{range $p, $conf := .HostConfig.PortBindings}}{{range $conf}} {{.HostPort}}{{end}}{{end}} ' "$container" | grep -q " $port "; then
        names="$names $(docker inspect -f '{{.Name}}' "$container" | sed 's#^/##')"
      fi
    done
    set -- $names
    if [ "$#" = 1 ]; then
      say "▶ Bật container database $1 (cổng $port)"
      docker start "$1" >/dev/null || return 1
      wait_port "$port" 60 || return 1
      # The port opens a moment before PostgreSQL accepts connections.
      local i=0
      until docker exec "$1" pg_isready -q >/dev/null 2>&1 || [ "$i" -ge 30 ]; do sleep 1; i=$((i + 1)); done
      return 0
    elif [ "$#" -gt 1 ]; then
      echo "Có nhiều container dùng cổng $port:$names. Hãy bật đúng container rồi chạy lại." >&2
      return 1
    fi
  fi
  echo "Database $host:$port không trả lời. Hãy bật PostgreSQL rồi chạy lại." >&2
  return 1
}

# Keep the apps in the order of the table, whatever order they were asked in.
ORDERED=""
for a in admin-api store-api pos-api store admin next nuxt pos; do
  case " $WANTED " in *" $a "*) ORDERED="$ORDERED $a" ;; esac
done

START=""
for a in $ORDERED; do
  port="$(field "$a" 3)"
  if port_busy "$port"; then
    printf '\033[33m• %-10s cổng %s đang có tiến trình khác: bỏ qua (chắc đã chạy sẵn)\033[0m\n' "$a" "$port"
  else
    START="$START $a"
  fi
done
if [ -z "$START" ]; then
  say "Không còn app nào cần bật."
  exit 0
fi

mkdir -p "$LOG_DIR"
cd "$ROOT" || exit 1

case " $START " in
  *" store "*|*" admin-api "*|*" store-api "*|*" pos-api "*) ensure_db || exit 1 ;;
  *) [ "$MIGRATE" = 1 ] && { ensure_db || exit 1; } ;;
esac

if [ "$MIGRATE" = 1 ]; then
  say "▶ Áp migration"
  dotnet run --project src/Core/VibeCommerce.Migrations || { echo "Migration lỗi, dừng." >&2; exit 1; }
fi

# Build the .NET hosts one after the other: several `dotnet run` building the shared modules at once
# fight over the same obj/ files.
if [ "$BUILD" = 1 ]; then
  for a in $START; do
    [ "$(field "$a" 1)" = dotnet ] || continue
    say "▶ Build $(field "$a" 5)"
    dotnet build "$(field "$a" 2)" --nologo -v quiet "-clp:ErrorsOnly;NoSummary" || { echo "Build $a lỗi, dừng." >&2; exit 1; }
  done
fi

for a in $START; do
  [ "$(field "$a" 1)" = dotnet ] && continue
  dir="$(field "$a" 2)"
  if [ ! -d "$dir/node_modules" ]; then
    say "▶ npm install ($dir)"
    (cd "$dir" && npm install) || { echo "npm install $dir lỗi, dừng." >&2; exit 1; }
  fi
done

run_app() {
  local name="$1" kind dir port url label color need log prefix code
  kind="$(field "$name" 1)"; dir="$(field "$name" 2)"; port="$(field "$name" 3)"
  url="$(field "$name" 4)"; label="$(field "$name" 5)"; color="$(field "$name" 6)"
  need="$(needs_port "$name")"
  log="$LOG_DIR/$name.log"
  prefix="$(printf '\033[%sm%-10s|\033[0m ' "$color" "$name")"
  : > "$log"

  if [ -n "$need" ] && ! port_busy "$need"; then
    printf '%schờ cổng %s...\n' "$prefix" "$need"
    wait_port "$need" 300 || printf '%scổng %s vẫn chưa mở, vẫn bật tiếp\n' "$prefix" "$need"
  fi

  (
    if wait_port "$port" 600; then
      printf '\033[1;32m✓ %-10s %-28s %s\033[0m\n' "$name" "$url" "$label"
    fi
  ) &
  local watcher=$!

  case "$kind" in
    dotnet) (cd "$dir" && exec dotnet run --no-build) ;;
    npm) (cd "$dir" && exec npm run dev) ;;
    tauri) (cd "$dir" && exec npm run tauri dev) ;;
  esac 2>&1 | tee -a "$log" | awk -v p="$prefix" '{ print p $0; fflush() }'
  code="${PIPESTATUS[0]}"
  kill "$watcher" 2>/dev/null
  printf '\033[31m✗ %s đã dừng (mã %s). Log: %s\033[0m\n' "$name" "$code" "${log#"$ROOT"/}"
}

stop_all() {
  trap - INT TERM EXIT
  echo
  say "■ Đang tắt các app..."
  local pgs
  pgs="$(jobs -p)"
  exec 2>/dev/null # no "Terminated" job notices
  for pg in $pgs; do kill -TERM -- "-$pg" 2>/dev/null; done
  sleep 3
  for pg in $pgs; do kill -KILL -- "-$pg" 2>/dev/null; done
  exit 0
}

# Each app runs as its own job (own process group), so stopping kills dotnet run + the host, npm + vite...
set -m
trap stop_all INT TERM EXIT

say "▶ Bật:$START   (Ctrl+C để tắt hết; log ở .data/logs/)"
for a in $START; do
  run_app "$a" &
done

wait
