#!/usr/bin/env bash
# Diff live ECS task-definition env against env vars read by Go code.
# Requires: aws cli, jq.
#
# Auth follows the deploy workflows: credentials come from the environment.
# In CI, ./.github/actions/aws-auth (OIDC) provides them. Locally, export
# AWS_PROFILE (e.g. after `aws sso login --profile HL`):
#   AWS_PROFILE=HL bash scripts/check-service-env-live.sh
set -euo pipefail

REGION="${AWS_REGION:-us-east-1}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

# Code envs that never need to be in prod (local dev, tuning defaults, emulator).
OPTIONAL_GO="VALKEY_URL VALKEY_ADDR DATABASE_URL_TEST WORKOS_API_HOSTNAME WORKOS_API_HTTPS WORKOS_API_PORT HUNSPELL_DICT_DIR DICPATH PATH AI_GATEWAY_BASE_URL AI_GATEWAY_EVALUATE_BASE_URL ELEVENLABS_BASE_URL FAL_QUEUE_URL GO_SVC_CORS_ORIGINS GUIDELINE_CHECK_CLASSIFIER_MODEL GUIDELINE_CHECK_MODEL GUIDELINE_CHECK_REASONING_MODEL GUIDELINE_IMAGE_UPLOADS_ENABLED IRIS_BRAND_VOICE_LIMIT IRIS_VISION_MODEL AI_CREDIT_FAL_IMAGE_MODEL_ID AI_CREDIT_FAL_VIDEO_MODEL_ID AI_CREDIT_FAL_AUDIO_MODEL_ID AI_CREDIT_ELEVENLABS_SECOND_MODEL_ID AI_CREDIT_ELEVENLABS_MINUTE_MODEL_ID AI_CREDIT_ELEVENLABS_DUBBING_MODEL_ID AI_CREDIT_USD_MODEL_ID LOCAL_AUTUMN_FEATURES_ENABLED WORKOS_COOKIE_DOMAIN VERCEL_BLOB_API_URL"
OPTIONAL_API="WORKOS_API_HOSTNAME WORKOS_API_HTTPS WORKOS_API_PORT VERCEL_BLOB_API_URL NAT_EGRESS_PARAMETER_NAME"

# Shared internal contracts wired by both services.
SHARED="BLOB_READ_WRITE_TOKEN FILE_STORAGE_ACCESS OBJECT_STORAGE_LOCATIONS OBJECT_STORAGE_DEFAULT_LOCATION OBJECT_STORAGE_S3_FILES_PROVIDER OBJECT_STORAGE_S3_FILES_BUCKET OBJECT_STORAGE_S3_FILES_REGION"

code_envs() {
    local svc="$1"
    {
        grep -RhEo 'os\.(Getenv|LookupEnv)\([[:space:]]*"[A-Z][A-Z0-9_]+"' "$ROOT/apps/$svc" --include='*.go' --exclude='*_test.go' 2>/dev/null | grep -Eo '"[A-Z][A-Z0-9_]+"' | tr -d '"' || true
        grep -RhEo '([A-Za-z0-9_]*Env[A-Za-z0-9_]*|[A-Z][A-Z0-9_]*_ENV)[[:space:]]*=[[:space:]]*"[A-Z][A-Z0-9_]+"' "$ROOT/apps/$svc" --include='*.go' --exclude='*_test.go' 2>/dev/null | grep -Eo '"[A-Z][A-Z0-9_]+"' | tr -d '"' || true
        # shellcheck disable=SC2086
        printf '%s\n' $SHARED
    } | sort -u
}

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
    code=$(code_envs "$svc")
    live=$(live_envs "$svc")
    case "$svc" in
        go-svc) optional="$OPTIONAL_GO" ;;
        public-api) optional="$OPTIONAL_API" ;;
    esac
    # shellcheck disable=SC2086
    required=$(comm -23 <(printf '%s\n' "$code") <(printf '%s\n' $optional | sort -u))
    echo "--- code envs missing from live task definition ---"
    missing=$(comm -23 <(printf '%s\n' "$required") <(printf '%s\n' "$live"))
    if [ -n "$missing" ]; then
        printf '%s\n' "$missing"
        fail=1
    else
        echo "(none)"
    fi
    echo "--- live envs not read by code (informational) ---"
    extra=$(comm -13 <(printf '%s\n' "$code") <(printf '%s\n' "$live"))
    if [ -n "$extra" ]; then
        printf '%s\n' "$extra"
    else
        echo "(none)"
    fi
done

exit "$fail"
