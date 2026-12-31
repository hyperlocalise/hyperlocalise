#!/usr/bin/env bash
set -euo pipefail

REGION="${AWS_REGION:-us-east-1}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

RESIDUAL_GO="AI_GATEWAY_EVALUATE_BASE_URL AUTUMN_API_URL AWS_LAMBDA_RUNTIME_API ELEVENLABS_BASE_URL FAL_QUEUE_URL GO_SVC_CORS_ORIGINS GUIDELINE_IMAGE_UPLOADS_ENABLED IRIS_BRAND_VOICE_LIMIT LOCAL_AUTUMN_FEATURES_ENABLED VALKEY_ADDR VERCEL_BLOB_API_URL VERCEL_BLOB_STORE_URL WORKOS_API_HTTPS WORKOS_API_PORT WORKOS_COOKIE_DOMAIN"
RESIDUAL_API="AUTUMN_API_URL VERCEL_BLOB_API_URL VERCEL_BLOB_STORE_URL WORKOS_API_HTTPS WORKOS_API_PORT"
RESIDUAL_HARMONIA="AUTUMN_API_URL GO_SVC_CORS_ORIGINS HARMONIA_ALLOW_JSON LOCAL_AUTUMN_FEATURES_ENABLED VALKEY_ADDR WORKOS_API_HTTPS WORKOS_API_PORT"

live_envs() {
    local svc="$1"
    local param="/hyperlocalise/prod/ecs/$svc/task_definition_arn"
    local td
    td=$(aws ssm get-parameter \
        --name "$param" --region "$REGION" \
        --query 'Parameter.Value' --output text)
    echo "task definition: $td" >&2
    aws ecs describe-task-definition \
        --task-definition "$td" --region "$REGION" \
        --query "taskDefinition.containerDefinitions[?name==\`$svc\`].[environment,secrets]" \
        --output json |
        jq -r '.[0][0][].name, .[0][1][].name' | sort -u
}

open_group() {
    if [ -n "${GITHUB_ACTIONS:-}" ]; then
        echo "::group::$1"
    else
        echo "== $1 =="
    fi
}

close_group() {
    if [ -n "${GITHUB_ACTIONS:-}" ]; then
        echo "::endgroup::"
    fi
}

fail=0
for svc in go-svc public-api harmonia; do
    open_group "$svc"
    case "$svc" in
        go-svc) residual="$RESIDUAL_GO" ;;
        public-api) residual="$RESIDUAL_API" ;;
        harmonia) residual="$RESIDUAL_HARMONIA" ;;
    esac
    warnfile=$(mktemp)
    if ! out=$(go run ./tools/envcheck --root "$ROOT" --service "$svc" --ignore "$residual" --format json 2>"$warnfile"); then
        echo "envcheck failed for $svc"
        cat "$warnfile"
        rm -f "$warnfile"
        fail=1
        close_group
        continue
    fi
    if [ -s "$warnfile" ]; then
        echo "tool warnings:"
        sed 's/^/  /' "$warnfile"
    fi
    rm -f "$warnfile"
    required=$(printf '%s' "$out" | jq -r --arg svc "$svc" '.[$svc].required[]')
    fallback_count=$(printf '%s' "$out" | jq -r --arg svc "$svc" '.[$svc].fallback | length')
    live=$(live_envs "$svc")
    live_count=$(printf '%s\n' "$live" | grep -c . || true)
    required_count=$(printf '%s\n' "$required" | grep -c . || true)
    echo "required: $required_count code envs, $fallback_count with fallbacks, $live_count live envs"
    missing=$(comm -23 <(printf '%s\n' "$required") <(printf '%s\n' "$live"))
    if [ -n "$missing" ]; then
        echo "MISSING from live task definition (add via infra):"
        printf '%s\n' "$missing" | sed 's/^/  /'
        if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
            {
                echo "### \`$svc\` envs missing from live task definition"
                echo ""
                printf '%s\n' "$missing" | sed 's/^/- `/' | sed 's/$/`/'
                echo ""
            } >> "$GITHUB_STEP_SUMMARY"
        fi
        fail=1
    else
        echo "OK: all $required_count required code envs present in live task definition"
    fi
    close_group
done

exit "$fail"
