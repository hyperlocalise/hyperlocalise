#!/usr/bin/env bash
# Rebuilds the local Postgres from scratch: removes the compose container and its data volume,
# starts it again, applies every Drizzle migration and seeds a workspace.
#
#   scripts/local-db-refresh.sh            # reset, migrate, seed
#   scripts/local-db-refresh.sh --no-seed  # reset and migrate only
#
# Reads DATABASE_URL from apps/hyperlocalise-web/.env and refuses anything but a local host.
# Valkey is left running. Set COMPOSE_PROJECT_NAME when your compose project is not
# "hyperlocalise" (for example, when running from a worktree with another folder name).
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
web_dir="$repo_root/apps/hyperlocalise-web"
project="${COMPOSE_PROJECT_NAME:-hyperlocalise}"
compose=(docker compose -p "$project" -f "$repo_root/docker-compose.yml")

seed=1
for arg in "$@"; do
  case "$arg" in
    --no-seed) seed=0 ;;
    -h | --help)
      sed -n '2,11p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *)
      echo "Unknown option: $arg" >&2
      exit 2
      ;;
  esac
done

if [[ -z "${DATABASE_URL:-}" && -f "$web_dir/.env" ]]; then
  DATABASE_URL="$(grep -E '^DATABASE_URL=' "$web_dir/.env" | tail -1 | cut -d= -f2- | tr -d '"'"'"'')"
fi
if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "DATABASE_URL is not set and $web_dir/.env has none." >&2
  exit 1
fi
db_host="$(node -e 'console.log(new URL(process.argv[1]).hostname)' "$DATABASE_URL")"
case "$db_host" in
  localhost | 127.0.0.1 | ::1 | "[::1]") ;;
  *)
    echo "Refusing to reset $db_host: DATABASE_URL must point at a local database." >&2
    exit 1
    ;;
esac
export DATABASE_URL

echo "→ Removing the postgres container and its data volume (compose project: $project)"
"${compose[@]}" rm --stop --force -v postgres >/dev/null
docker volume rm "${project}_postgres18-data" >/dev/null 2>&1 || true

echo "→ Starting postgres"
"${compose[@]}" up --detach --wait postgres

echo "→ Applying migrations"
(cd "$web_dir" && vp run db:migrate)

if [[ "$seed" == 1 ]]; then
  echo "→ Seeding"
  (cd "$web_dir" && bun scripts/seed-local-db.ts)
fi

echo "✓ Local database is fresh"
