#!/bin/sh
# Generates only local demo credentials; never replace an existing file.
set -eu
umask 077
base=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
target="$base/.env.demo"
if [ -e "$target" ]; then
  echo "$target already exists; refusing to overwrite" >&2
  exit 1
fi
python3 - "$target" <<'PY'
from pathlib import Path
import secrets
import sys

target = Path(sys.argv[1])
values = {
    "MYSQL_ROOT_PASSWORD": secrets.token_hex(32),
    "DB_PASSWORD": secrets.token_hex(32),
    "JWT_ACCESS_SECRET": secrets.token_hex(48),
    "JWT_REFRESH_SECRET": secrets.token_hex(48),
    "DEMO_PASSWORD": secrets.token_hex(24),
    "DEMO_WEB_PORT": "5173",
    "DEMO_QUEUE_REDIS_PASSWORD": secrets.token_hex(32),
}
with target.open("x", encoding="utf-8") as handle:
    handle.write("# Local synthetic demo only; retain privately.\n")
    for key, value in values.items():
        handle.write(f"{key}={value}\n")
print("Created private local demo env file (credentials not printed).")
PY
