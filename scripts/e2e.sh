#!/usr/bin/env bash
# Runs the browser e2e tests in one go: builds the e2e images, starts the stack, installs the
# Playwright browser, runs the tests and removes the stack and its data, whether the tests pass or not.
#
#   scripts/e2e.sh                                       # build, start, run every test, tear down
#   scripts/e2e.sh src/e2e/flows/public-api.e2e.ts       # run only the files you name
#   scripts/e2e.sh --no-build                            # reuse the images from the last build
#   scripts/e2e.sh --keep                                # leave the stack running afterwards
#
# Test paths are relative to apps/hyperlocalise-web. Guide: docs/contributing/e2e-testing.mdx.
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
web_dir="$repo_root/apps/hyperlocalise-web"
compose=(docker compose -f "$repo_root/docker-compose.e2e.yml")
# Built one at a time, as docker-compose.e2e.yml asks.
images=(ai-mock autumn-mock blob-mock go-svc public-api workers web)

build=1
keep=0
tests=()
for arg in "$@"; do
    case "$arg" in
        --no-build) build=0 ;;
        --keep) keep=1 ;;
        -h | --help)
            sed -n '2,10p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
            exit 0
            ;;
        -*)
            echo "Unknown option: $arg" >&2
            exit 2
            ;;
        *) tests+=("$arg") ;;
    esac
done

teardown() {
    local status=$?
    if [[ $keep -eq 1 ]]; then
        echo "==> Stack left running. Remove it with: docker compose -p hyperlocalise-e2e down --volumes"
    else
        echo "==> Removing the e2e stack and its data"
        "${compose[@]}" down --volumes --remove-orphans >/dev/null 2>&1 || true
    fi
    exit "$status"
}

echo "==> Removing any earlier e2e stack"
"${compose[@]}" down --volumes --remove-orphans >/dev/null 2>&1 || true

if [[ $build -eq 1 ]]; then
    for image in "${images[@]}"; do
        echo "==> Building $image"
        "${compose[@]}" build "$image"
    done
fi

trap teardown EXIT

echo "==> Starting the e2e stack"
if ! "${compose[@]}" up --detach --wait; then
    echo "==> The stack did not become healthy. Recent logs:" >&2
    "${compose[@]}" logs --tail 50 >&2 || true
    exit 1
fi

cd "$web_dir"
echo "==> Installing the Playwright browser"
vp run e2e:install

echo "==> Running the e2e tests"
vp run test:e2e "${tests[@]+"${tests[@]}"}"
