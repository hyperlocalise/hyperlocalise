#!/usr/bin/env bash
# Base images of the e2e stack, with the dependencies already downloaded:
#   go   modules, Orchestrion and the Hunspell dictionaries (docker/e2e-base/go.Dockerfile)
#   web  Node.js packages and the hl CLI (the deps stage of apps/hyperlocalise-web/Dockerfile.e2e)
#
#   scripts/e2e-base-images.sh tag <go|web>                     # print the tag for this checkout
#   scripts/e2e-base-images.sh ensure <go|web>                  # get the image, print its name
#   scripts/e2e-base-images.sh missing <registry>               # JSON list of images to publish
#   scripts/e2e-base-images.sh push <go|web> <registry> <arch>  # build and push for one architecture
#   scripts/e2e-base-images.sh merge <go|web> <registry>        # publish the tag for both
#
# A tag is a hash of every file that decides what is in the image, so a tag never changes meaning
# and a dependency change gives a new one. scripts/e2e.sh runs `ensure`: it uses the local image,
# else pulls it when E2E_BASE_IMAGE_REGISTRY is set, else builds it. The other commands are for
# .github/workflows/e2e-base-images.yml. Guide: docs/contributing/e2e-testing.mdx.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

ARCHITECTURES=(amd64 arm64)
WEB_DIR=apps/hyperlocalise-web

log() {
    echo "$*" >&2
}

fail() {
    log "e2e-base-images: $*"
    exit 1
}

checkImage() {
    case "${1:-}" in
        go | web) ;;
        *) fail "expected go or web, got '${1:-}'" ;;
    esac
}

# The Go version comes from the go-svc image, so it is written down once.
goImage() {
    local image
    image="$(sed -n 's/^ARG GO_IMAGE=//p' apps/go-svc/Dockerfile.ecs)"
    [[ -n "$image" ]] || fail "no 'ARG GO_IMAGE=' line in apps/go-svc/Dockerfile.ecs"
    echo "$image"
}

# Prints everything that decides what is in the image. Bash ignores `set -e` inside $(...), so this
# and the functions below pass failures on themselves: a wrong tag would pick a wrong image.
inputs() {
    local paths
    if [[ "$1" == go ]]; then
        goImage || return 1
        paths=(go.mod go.sum orchestrion.tool.go third_party
            internal/i18n/spellcheck/DICTIONARIES.md
            apps/go-svc/build/fetch-dictionaries.sh
            docker/e2e-base/go.Dockerfile)
    else
        # Only the deps stage: the steps after it are not in the base image.
        sed '/^FROM deps/,$d' "$WEB_DIR/Dockerfile.e2e"
        paths=("$WEB_DIR/package.json" "$WEB_DIR/pnpm-lock.yaml" "$WEB_DIR/pnpm-workspace.yaml"
            "$WEB_DIR/src/lib/translation/sandbox-cli-version.ts")
    fi
    # Hashes the files as they are on disk, so uncommitted changes count.
    git -c core.quotePath=off ls-files --cached --others --exclude-standard --error-unmatch -- "${paths[@]}" \
        | LC_ALL=C sort -u \
        | while IFS= read -r path; do
            if [[ -f "$path" ]]; then
                echo "$(git hash-object -- "$path") $path"
            fi
        done
}

tag() {
    inputs "$1" | git hash-object --stdin | cut -c1-20
}

imageName() {
    local hash
    hash="$(tag "$1")" || return 1
    echo "hyperlocalise-e2e-$1-base:$hash"
}

build() {
    local image="$1" goVersion
    shift
    if [[ "$image" == go ]]; then
        goVersion="$(goImage)"
        docker buildx build --file docker/e2e-base/go.Dockerfile \
            --build-arg "GO_IMAGE=$goVersion" "$@" .
    else
        docker buildx build --file "$WEB_DIR/Dockerfile.e2e" --target deps "$@" "$WEB_DIR"
    fi
}

# Pulls the image and gives it its local name. Any failure means "build it here instead".
pull() {
    local name="$1" registry="${E2E_BASE_IMAGE_REGISTRY:-}"
    [[ -n "$registry" ]] || return 1

    if [[ "$registry" =~ ^[0-9]{12}\.dkr\.ecr\.([a-z0-9-]+)\.amazonaws\.com$ ]]; then
        if ! aws ecr get-login-password --region "${BASH_REMATCH[1]}" \
            | docker login --username AWS --password-stdin "$registry" >/dev/null; then
            log "==> Could not sign in to ECR. Check AWS_PROFILE and run: aws sso login"
            return 1
        fi
    fi
    log "==> Pulling $name"
    if ! docker pull "$registry/$name" >&2; then
        log "==> $name is not published. To publish it, run the \"E2E Base Images\" workflow on main."
        return 1
    fi
    docker tag "$registry/$name" "$name" || return 1
    docker image rm "$registry/$name" >/dev/null || true
}

ensure() {
    local name
    name="$(imageName "$1")"
    if docker image inspect "$name" >/dev/null 2>&1; then
        log "==> Using $name"
    elif ! pull "$name"; then
        log "==> Building $name. This happens once for each change of dependencies."
        build "$1" --load --tag "$name" >&2
    fi
    echo "$name"
}

# Succeeds when the registry has the image. An error other than "not found" stops the script, so a
# failed sign-in is never mistaken for a missing image.
isPublished() {
    local output
    if output="$(docker buildx imagetools inspect "$1" 2>&1)"; then
        return 0
    fi
    [[ "$output" == *"not found"* ]] || fail "could not look up $1: $output"
    return 1
}

missing() {
    local image name separator=""
    printf '['
    for image in go web; do
        name="$(imageName "$image")"
        if isPublished "$1/$name"; then
            log "$name is already published."
        else
            log "$name is missing."
            printf '%s"%s"' "$separator" "$image"
            separator=","
        fi
    done
    printf ']\n'
}

push() {
    local name ref
    name="$(imageName "$1")"
    ref="$2/$name-$3"
    if isPublished "$ref"; then
        log "$ref is already published."
        return
    fi
    # Provenance would add an extra manifest for each image and use up the registry's image limit.
    build "$1" --platform "linux/$3" --provenance=false --push --tag "$ref"
}

merge() {
    local name ref arch sources=()
    name="$(imageName "$1")"
    ref="$2/$name"
    if isPublished "$ref"; then
        log "$ref is already published."
        return
    fi
    for arch in "${ARCHITECTURES[@]}"; do
        sources+=("$ref-$arch")
    done
    docker buildx imagetools create --tag "$ref" "${sources[@]}"
}

command="${1:-}"
case "$command" in
    tag | ensure)
        checkImage "${2:-}"
        "$command" "$2"
        ;;
    missing)
        missing "${2:?registry required}"
        ;;
    push)
        checkImage "${2:-}"
        push "$2" "${3:?registry required}" "${4:?architecture required}"
        ;;
    merge)
        checkImage "${2:-}"
        merge "$2" "${3:?registry required}"
        ;;
    *)
        sed -n '2,15p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//' >&2
        exit 2
        ;;
esac
