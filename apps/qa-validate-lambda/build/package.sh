#!/usr/bin/env bash
# Builds the qa-validate Lambda and stages the files its ZIP holds next to it:
#
#   dist/qa-validate-lambda/bootstrap         the program, with Hunspell linked in
#   dist/qa-validate-lambda/assets/hunspell   the dictionaries
#   dist/qa-validate-lambda/assets/licenses   their licences
#
# Needs libhunspell-dev, pkg-config and a C++ compiler for linux/amd64. The program is fully
# static: provided.al2023 has no Hunspell, and an older glibc than the build machine may have.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
cd "$REPO_ROOT"
OUT=dist/qa-validate-lambda
mkdir -p "$OUT/assets"

CGO_ENABLED=1 GOOS=linux GOARCH=amd64 go build \
    -tags cgo_hunspell,netgo,osusergo -trimpath \
    -ldflags='-s -w -linkmode external -extldflags "-static -lstdc++ -lm"' \
    -o "$OUT/bootstrap" ./apps/qa-validate-lambda

if readelf --program-headers "$OUT/bootstrap" | grep -q INTERP; then
    echo "package: $OUT/bootstrap needs shared libraries, which the Lambda runtime does not have" >&2
    exit 1
fi

bash apps/go-svc/build/fetch-dictionaries.sh "$REPO_ROOT" "$REPO_ROOT/$OUT/assets/hunspell" "$REPO_ROOT/$OUT/assets/licenses"
# The fetch script leaves some dictionaries readable only by their owner, and Lambda runs the program
# as another user.
chmod -R a+rX "$OUT/assets"
