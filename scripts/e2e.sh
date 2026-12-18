#!/usr/bin/env bash
# Runs the browser e2e tests in one go: builds the e2e images, starts the stack, installs the
# Playwright browser, runs the tests and removes the stack and its data, whether the tests pass or not.
#
#   scripts/e2e.sh                                       # build, start, run every test, tear down
#   scripts/e2e.sh src/e2e/flows/public-api.e2e.ts       # run only the files you name
#   scripts/e2e.sh --no-build                            # reuse the images from the last build
#   scripts/e2e.sh --keep                                # leave the stack running afterwards
#
# Test paths are relative to apps/hyperlocalise-web. Builds start from the base images of
# scripts/e2e-base-images.sh. Guide: docs/contributing/e2e-testing.mdx.
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
web_dir="$repo_root/apps/hyperlocalise-web"
compose=(docker compose -f "$repo_root/docker-compose.e2e.yml")
# The mocks and the Go images are small, so they are built together. web is built after them, on its
# own, because its next build needs most of the memory Docker has.
parallel_images=(ai-mock autumn-mock blob-mock go-svc public-api workers)

build=1
keep=0
tests=()
for arg in "$@"; do
    case "$arg" in
        --no-build) build=0 ;;
        --keep) keep=1 ;;
        -h | --help)
            sed -n '2,11p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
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
    echo "==> Getting the base images"
    E2E_GO_BASE_IMAGE="$("$repo_root/scripts/e2e-base-images.sh" ensure go)"
    E2E_WEB_BASE_IMAGE="$("$repo_root/scripts/e2e-base-images.sh" ensure web)"
    export E2E_GO_BASE_IMAGE E2E_WEB_BASE_IMAGE
    compose_build=("${compose[@]}" -f "$repo_root/docker-compose.e2e-base.yml" build)
    echo "==> Building ${parallel_images[*]}"
    "${compose_build[@]}" "${parallel_images[@]}"
    echo "==> Building web"
    "${compose_build[@]}" web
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
