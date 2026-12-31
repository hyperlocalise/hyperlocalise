#!/usr/bin/env bash
# Runs the browser e2e tests in one go: builds the images whose files changed, starts the stack,
# installs the Playwright browser and runs the tests. The stack keeps running, so that the next run
# starts sooner.
#
#   scripts/e2e.sh                                       # run every test, on a stack without old data
#   scripts/e2e.sh src/e2e/flows/public-api.e2e.ts       # run only the files you name, on the stack that is running
#   scripts/e2e.sh --fresh src/e2e/flows/...             # the same, on a stack without old data
#   scripts/e2e.sh --rm                                  # remove the stack afterwards
#   scripts/e2e.sh --no-build                            # use the images from the last build, whatever changed
#   scripts/e2e.sh --rebuild                             # build every image, from the newest public images
#   scripts/e2e.sh --base=public                         # build from the public Go and Node.js images
#   scripts/e2e.sh --base=ecr                            # build from our prebuilt images in ECR
#   scripts/e2e.sh down                                  # only remove the stack and its data
#
# Test paths are relative to apps/hyperlocalise-web. --base is ecr when
# E2E_BASE_IMAGE_REGISTRY is set, else public. When E2E_BILLING_REPO is a checkout of our private
# billing service, the stack includes that service, and a run of every test includes the billing tests.
# Guide: docs/contributing/e2e-testing.mdx.
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
web_dir="$repo_root/apps/hyperlocalise-web"
compose=(docker compose -f "$repo_root/docker-compose.e2e.yml")
# Can be replaced while the rest runs. Keep the list the same as REPLACEABLE in e2e-stack.mjs.
app_services=(web go-svc public-api harmonia)

build=1
rebuild=0
fresh=""
remove_after=0
only_remove=0
base=public
if [[ -n "${E2E_BASE_IMAGE_REGISTRY:-}" ]]; then
    base=ecr
fi
tests=()
for arg in "$@"; do
    case "$arg" in
        --no-build) build=0 ;;
        --rebuild) rebuild=1 ;;
        --fresh) fresh="--fresh" ;;
        --rm) remove_after=1 ;;
        --keep) ;; # What it did is now the default.
        --base=public | --base=ecr) base="${arg#--base=}" ;;
        -h | --help)
            sed -n '2,19p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
            exit 0
            ;;
        -*)
            echo "Unknown option: $arg" >&2
            exit 2
            ;;
        down) only_remove=1 ;;
        *) tests+=("$arg") ;;
    esac
done

# A wrong path stops here, not after the browser tests.
billing_repo=
if [[ $only_remove -eq 0 && -n "${E2E_BILLING_REPO:-}" ]]; then
    if ! billing_repo="$(cd "$E2E_BILLING_REPO" && pwd)"; then
        echo "E2E_BILLING_REPO is not a directory: $E2E_BILLING_REPO" >&2
        exit 2
    fi
    export E2E_BILLING_REPO="$billing_repo"
    # Keep the files the same as COMPOSE_FILES in e2e-stack.mjs.
    if [[ -f "$billing_repo/docker-compose.e2e.yml" ]]; then
        compose+=(-f "$billing_repo/docker-compose.e2e.yml")
    else
        echo "==> The stack has no billing service: $billing_repo has no docker-compose.e2e.yml" >&2
    fi
fi

if [[ $build -eq 0 && $rebuild -eq 1 ]]; then
    echo "--no-build and --rebuild cannot be used together" >&2
    exit 2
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

if [[ $only_remove -eq 1 ]]; then
    echo "==> Removing the e2e stack and its data"
    remove_stack
    exit 0
fi

# Every step, with the seconds it took, for the table at the end.
times=""
step=""
step_start=0

finish_step() {
    if [[ -n $step ]]; then
        times+="$(printf '%6ds  %s' "$((SECONDS - step_start))" "$step")"$'\n'
    fi
    step=""
}

start_step() {
    finish_step
    step="$1"
    step_start=$SECONDS
    echo "==> $1"
}

finish() {
    local status=$?
    if [[ $remove_after -eq 1 ]]; then
        start_step "Removing the e2e stack and its data"
        remove_stack
    fi
    finish_step
    printf '==> Time of each step\n%s' "$times"
    if [[ $remove_after -eq 0 ]]; then
        echo "==> The stack keeps running. Remove it with: make e2e-down"
    fi
    exit "$status"
}
trap finish EXIT

show_logs() {
    echo "==> The stack did not become healthy. Recent logs:" >&2
    "${compose[@]}" logs --tail 50 >&2 || true
}

# go-svc, public-api and harmonia have no health check of their own: the one of web asks them, but a
# web container that was already healthy says nothing about a new go-svc.
wait_for_services() {
    local port tries
    for port in 8080 8081 8082; do
        tries=0
        until curl --silent --fail --max-time 5 --output /dev/null "http://127.0.0.1:$port/health"; do
            tries=$((tries + 1))
            if [[ $tries -ge 60 ]]; then
                return 1
            fi
            sleep 1
        done
    done
}

start_step "Looking for changes"
to_build=()
to_update=()
# plan can also bring back an image from before, so --no-build does without it.
if [[ $build -eq 1 ]]; then
    plan="$(node "$repo_root/scripts/e2e-stack.mjs" plan)"
    while read -r action detail; do
        case "$action" in
            build) to_build+=("$detail") ;;
            update) to_update+=("$detail") ;;
            fresh) fresh="${fresh:-$detail}" ;;
        esac
    done <<<"$plan"
    if [[ $rebuild -eq 1 ]]; then
        fresh="${fresh:---rebuild}"
        to_build=()
        while read -r service; do
            to_build+=("$service")
        done < <(node "$repo_root/scripts/e2e-stack.mjs" services)
    fi
else
    fresh="${fresh:---no-build does not look at what the running one was made from}"
fi
# Some tests count what a job does for every workspace, so a full run starts without old data.
if [[ ${#tests[@]} -eq 0 ]]; then
    fresh="${fresh:-every test runs}"
fi

if [[ -n $fresh ]]; then
    start_step "Clearing the way for an empty stack ($fresh)"
    remove_stack
fi

if [[ ${#to_build[@]} -gt 0 ]]; then
    small_images=()
    build_web=0
    build_go=0
    for service in "${to_build[@]}"; do
        case "$service" in
            web) build_web=1 ;;
            go-svc | public-api | harmonia | workers)
                build_go=1
                small_images+=("$service")
                ;;
            *) small_images+=("$service") ;;
        esac
    done
    compose_go=("${compose[@]}")
    compose_web=("${compose[@]}")
    build_options=()
    if [[ $rebuild -eq 1 && $base == public ]]; then
        # The hash of an image does not cover the public image it starts from.
        build_options=(--pull)
    fi
    if [[ $base == ecr ]]; then
        # An image that cannot be pulled is not an error: that part builds from the public image.
        base_compose=("${compose[@]}" -f "$repo_root/docker-compose.e2e-base.yml")
        if [[ $build_go -eq 1 ]]; then
            if E2E_GO_BASE_IMAGE="$("$repo_root/scripts/e2e-base-images.sh" pull go)"; then
                export E2E_GO_BASE_IMAGE
                compose_go=("${base_compose[@]}")
            else
                echo "==> Building the Go images from the public image instead" >&2
            fi
        fi
        if [[ $build_web -eq 1 ]]; then
            if E2E_WEB_BASE_IMAGE="$("$repo_root/scripts/e2e-base-images.sh" pull web)"; then
                export E2E_WEB_BASE_IMAGE
                compose_web=("${base_compose[@]}")
            else
                echo "==> Building web from the public image instead" >&2
            fi
        fi
    fi
    # The mocks and the Go images are small, so they are built together. web is built after them, on
    # its own, because its next build needs most of the memory Docker has.
    if [[ ${#small_images[@]} -gt 0 ]]; then
        start_step "Building ${small_images[*]}"
        "${compose_go[@]}" build "${build_options[@]+"${build_options[@]}"}" "${small_images[@]}"
        node "$repo_root/scripts/e2e-stack.mjs" tag "${small_images[@]}"
    fi
    if [[ $build_web -eq 1 ]]; then
        start_step "Building web"
        # Gives its memory to the build. Its container is replaced anyway.
        "${compose[@]}" stop web >/dev/null 2>&1 || true
        "${compose_web[@]}" build "${build_options[@]+"${build_options[@]}"}" web
        node "$repo_root/scripts/e2e-stack.mjs" tag web
    fi
    # A build moves each image's name to the new image, and the oldest one can lose its last name:
    # several GB for web. Only this project's untagged images go. The build cache stays.
    docker image prune --force --filter "label=com.docker.compose.project=hyperlocalise-e2e" >/dev/null
fi

if [[ -n $fresh ]]; then
    start_step "Starting the e2e stack"
    if ! "${compose[@]}" up --detach --wait; then
        show_logs
        exit 1
    fi
elif [[ ${#to_update[@]} -gt 0 ]]; then
    start_step "Updating ${to_update[*]} in the running stack"
    for service in "${to_update[@]}"; do
        # The billing service's repository names its own services.
        if [[ " ${app_services[*]} " != *" $service "* ]]; then
            app_services+=("$service")
        fi
    done
    # Without their dependencies: `up` would run the one-off services again too.
    if ! "${compose[@]}" run --rm --no-deps migrate ||
        ! "${compose[@]}" up --detach --wait --no-deps "${app_services[@]}" ||
        ! wait_for_services; then
        show_logs
        exit 1
    fi
fi
if [[ $build -eq 1 ]]; then
    node "$repo_root/scripts/e2e-stack.mjs" save
fi

cd "$web_dir"
start_step "Installing the Playwright browser"
# Another browser than Chromium is installed next to it.
vp run e2e:install ${E2E_BROWSER:+"$E2E_BROWSER"}

start_step "Running the e2e tests"
status=0
vp run test:e2e "${tests[@]+"${tests[@]}"}" || status=$?

# The billing tests start the billing service and a go-svc of their own, and use only the stack's
# Postgres and Valkey. They have their own database in each: the stack's go-svc would send their usage
# first. They also run when a browser test failed.
if [[ ${#tests[@]} -eq 0 ]]; then
    if [[ -n $billing_repo ]]; then
        start_step "Running the billing tests"
        billing_database=hyperlocalise_billing_tests
        if "${compose[@]}" exec -T postgres dropdb --username=hyperlocalise --if-exists "$billing_database" &&
            "${compose[@]}" exec -T postgres createdb --username=hyperlocalise "$billing_database" &&
            "${compose[@]}" run --rm --no-deps \
                --env DATABASE_URL="postgresql://hyperlocalise:hyperlocalise@postgres:5432/$billing_database" migrate; then
            DATABASE_URL="postgres://hyperlocalise:hyperlocalise@127.0.0.1:55432/$billing_database?sslmode=disable" \
                VALKEY_URL="redis://127.0.0.1:56379/1" \
                make -C "$billing_repo" e2e open="$repo_root" || status=$?
        else
            echo "==> Could not make the database of the billing tests" >&2
            status=1
        fi
    else
        echo "==> Skipping the billing tests: E2E_BILLING_REPO is not set"
    fi
fi
exit "$status"
