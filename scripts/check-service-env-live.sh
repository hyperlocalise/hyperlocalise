#!/usr/bin/env bash
set -euo pipefail

REGION="${AWS_REGION:-us-east-1}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

RESIDUAL_GO="AI_GATEWAY_EVALUATE_BASE_URL ELEVENLABS_BASE_URL FAL_QUEUE_URL GO_SVC_CORS_ORIGINS GUIDELINE_IMAGE_UPLOADS_ENABLED IRIS_BRAND_VOICE_LIMIT LOCAL_AUTUMN_FEATURES_ENABLED VALKEY_ADDR VERCEL_BLOB_API_URL WORKOS_API_HTTPS WORKOS_API_PORT WORKOS_COOKIE_DOMAIN"
RESIDUAL_API="VERCEL_BLOB_API_URL WORKOS_API_HTTPS WORKOS_API_PORT"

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

fail=0
for svc in go-svc public-api; do
    echo "== $svc =="
    case "$svc" in
        go-svc) residual="$RESIDUAL_GO" ;;
        public-api) residual="$RESIDUAL_API" ;;
    esac
    if ! required=$(go run ./tools/envcheck --root "$ROOT" --service "$svc" --ignore "$residual"); then
        echo "envcheck failed for $svc"
        fail=1
        continue
    fi
    live=$(live_envs "$svc")
    missing=$(comm -23 <(printf '%s\n' "$required") <(printf '%s\n' "$live"))
    if [ -n "$missing" ]; then
        echo "MISSING from live task definition (add via infra):"
        printf '%s\n' "$missing" | sed 's/^/  /'
        fail=1
    else
        count=$(printf '%s\n' "$required" | grep -c . || true)
        echo "OK: all $count code envs present in live task definition"
    fi
done

exit "$fail"
