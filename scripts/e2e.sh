#!/usr/bin/env bash
# Runs the browser e2e tests in one go: builds the e2e images, starts the stack, installs the
# Playwright browser, runs the tests and removes the stack and its data, whether the tests pass or not.
#
#   scripts/e2e.sh                                       # build, start, run every test, tear down
#   scripts/e2e.sh src/e2e/flows/public-api.e2e.ts       # run only the files you name
#   scripts/e2e.sh --no-build                            # reuse the images from the last build
#   scripts/e2e.sh --keep                                # leave the stack running afterwards
#   scripts/e2e.sh --base=public                         # build from the public Go and Node.js images
#   scripts/e2e.sh --base=ecr                            # build from our prebuilt images in ECR
#
# Test paths are relative to apps/hyperlocalise-web. --base is ecr when
# E2E_BASE_IMAGE_REGISTRY is set, else public. A run of every test includes the billing tests when
# E2E_BILLING_REPO is a checkout of the billing service. Guide: docs/contributing/e2e-testing.mdx.
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
web_dir="$repo_root/apps/hyperlocalise-web"
compose=(docker compose -f "$repo_root/docker-compose.e2e.yml")
# The mocks and the Go images are small, so they are built together. web is built after them, on its
# own, because its next build needs most of the memory Docker has.
parallel_images=(workos-emulator ai-mock autumn-mock bitbucket-mock blob-mock botid-mock braze-mock contentful-mock crowdin-mock customer-io-mock dataforseo-mock deepl-google-mock github-mock gitlab-mock google-drive-mock hubspot-mock intercom-mock jira-mock iterable-mock lara-mock linear-mock lokalise-mock loops-mock mailchimp-mock phrase-mock resend-mock sanity-mock slack-mock smartling-mock storyblok-mock turbopuffer-mock webflow-mock webhook-receiver website-mock zendesk-mock mock-gateway pgbouncer go-svc public-api harmonia workers)

build=1
keep=0
base=public
if [[ -n "${E2E_BASE_IMAGE_REGISTRY:-}" ]]; then
    base=ecr
fi
tests=()
for arg in "$@"; do
    case "$arg" in
        --no-build) build=0 ;;
        --keep) keep=1 ;;
        --base=public | --base=ecr) base="${arg#--base=}" ;;
        -h | --help)
            sed -n '2,14p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
            exit 0
            ;;
        -*)
            echo "Unknown option: $arg" >&2
            exit 2
            ;;
        *) tests+=("$arg") ;;
    esac
done

# A wrong path stops here, not after the browser tests.
billing_repo=
if [[ -n "${E2E_BILLING_REPO:-}" ]]; then
    if ! billing_repo="$(cd "$E2E_BILLING_REPO" && pwd)"; then
        echo "E2E_BILLING_REPO is not a directory: $E2E_BILLING_REPO" >&2
        exit 2
    fi
fi

if [[ $build -eq 1 && $base == ecr && -z "${E2E_BASE_IMAGE_REGISTRY:-}" ]]; then
    echo "--base=ecr needs E2E_BASE_IMAGE_REGISTRY, such as <account>.dkr.ecr.<region>.amazonaws.com" >&2
    exit 2
fi

# Floci starts each Lambda in its own container, with the function's code in its own volume. Docker
# Compose did not create them, so `down --volumes` leaves them: three volumes a run. Only this stack
# runs Floci, and it is down when this runs.
floci_label=floci_emulator=floci-aws

remove_stack() {
    "${compose[@]}" down --volumes --remove-orphans >/dev/null 2>&1 || true
    local containers volumes
    containers="$(docker ps --all --quiet --filter "label=$floci_label")"
    if [[ -n $containers ]]; then
        # shellcheck disable=SC2086 # one id per word
        docker rm --force $containers >/dev/null 2>&1 || true
    fi
    volumes="$(docker volume ls --quiet --filter "label=$floci_label")"
    if [[ -n $volumes ]]; then
        # shellcheck disable=SC2086 # one name per word
        docker volume rm $volumes >/dev/null 2>&1 || true
    fi
}

teardown() {
    local status=$?
    if [[ $keep -eq 1 ]]; then
        echo "==> Stack left running. Remove it with: docker compose -p hyperlocalise-e2e down --volumes"
    else
        echo "==> Removing the e2e stack and its data"
        remove_stack
    fi
    exit "$status"
}

echo "==> Removing any earlier e2e stack"
remove_stack

if [[ $build -eq 1 ]]; then
    build_go=("${compose[@]}")
    build_web=("${compose[@]}")
    if [[ $base == ecr ]]; then
        # An image that cannot be pulled is not an error: that part builds from the public image.
        base_compose=("${compose[@]}" -f "$repo_root/docker-compose.e2e-base.yml")
        if E2E_GO_BASE_IMAGE="$("$repo_root/scripts/e2e-base-images.sh" pull go)"; then
            export E2E_GO_BASE_IMAGE
            build_go=("${base_compose[@]}")
        else
            echo "==> Building the Go images from the public image instead" >&2
        fi
        if E2E_WEB_BASE_IMAGE="$("$repo_root/scripts/e2e-base-images.sh" pull web)"; then
            export E2E_WEB_BASE_IMAGE
            build_web=("${base_compose[@]}")
        else
            echo "==> Building web from the public image instead" >&2
        fi
    fi
    echo "==> Building ${parallel_images[*]}"
    "${build_go[@]}" build "${parallel_images[@]}"
    echo "==> Building web"
    "${build_web[@]}" build web
    # A build moves each image's tag to the new image and leaves the old one untagged: several GB for
    # web. Only this project's untagged images go. The build cache stays.
    docker image prune --force --filter "label=com.docker.compose.project=hyperlocalise-e2e" >/dev/null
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
# Another browser than Chromium is installed next to it.
vp run e2e:install ${E2E_BROWSER:+"$E2E_BROWSER"}

echo "==> Running the e2e tests"
status=0
vp run test:e2e "${tests[@]+"${tests[@]}"}" || status=$?

# The billing tests start the billing service and a go-svc of their own, and use only the stack's
# Postgres and Valkey. They also run when a browser test failed.
if [[ ${#tests[@]} -eq 0 ]]; then
    if [[ -n $billing_repo ]]; then
        echo "==> Running the billing tests"
        DATABASE_URL="postgres://hyperlocalise:hyperlocalise@127.0.0.1:55432/hyperlocalise?sslmode=disable" \
            VALKEY_URL="redis://127.0.0.1:56379" \
            make -C "$billing_repo" e2e open="$repo_root" || status=$?
    else
        echo "==> Skipping the billing tests: E2E_BILLING_REPO is not set"
    fi
fi
exit "$status"
