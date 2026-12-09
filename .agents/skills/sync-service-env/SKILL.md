---
name: sync-service-env
description: Sync ECS service environment from Go code to OpenTofu infra so go-svc and public-api never miss an env var defined in code or infra.
---

# Sync service env (code -> infra)

Use this skill when adding, renaming, or removing an `os.Getenv` / `LookupEnv` in `apps/go-svc`, `apps/public-api`, or `internal/*` used by them.

You are in the code repo. Infra lives in a separate checkout — ask the caller for its path and export it as `INFRA_REPO` (no default, never assume a layout).

## 1. Inventory code envs

Run from this repo root:

```sh
# direct reads
grep -RhoE 'os\.Getenv\("[A-Z][A-Z0-9_]+"\)|os\.LookupEnv\("[A-Z][A-Z0-9_]+"\)' \
  apps/go-svc apps/public-api internal \
  --include="*.go" | grep -v _test | sort -u
# const-indirected reads: FOO_ENV = "BAR"
grep -RnoE '[A-Za-z0-9_]+Env\w*\s*=\s*"[A-Z][A-Z0-9_]+"' \
  apps/go-svc apps/public-api --include="*.go" | grep -v _test
# call-site indirection
grep -Rn "Getenv([A-Za-z_]" apps/go-svc apps/public-api --include="*.go" | grep -v _test
```

Do not forget indirect contracts shared by both services:

* `internal/objectstore/vercelblob/env.go: FromEnv()` reads `BLOB_READ_WRITE_TOKEN`, `FILE_STORAGE_ACCESS`, `VERCEL_BLOB_API_URL` (last is optional).
* `internal/objectstore/s3compat/env.go: RegistryFromEnv()` reads `OBJECT_STORAGE_LOCATIONS`, `OBJECT_STORAGE_DEFAULT_LOCATION`, plus per-location `OBJECT_STORAGE_<ID>_PROVIDER/BUCKET/REGION/ENDPOINT/ACCESS_KEY_ID/SECRET_ACCESS_KEY/SESSION_TOKEN/USE_PATH_STYLE`.
* `internal/publicauth/agent.go: NewAgentVerifierFromEnv()` reads `WORKOS_AUTHKIT_DOMAIN`, `WORKOS_CLIENT_ID`, `HYPERLOCALISE_PUBLIC_APP_URL`.
* `internal/publicauth/membership.go: WorkOSAPIBaseURL()` reads `WORKOS_API_HOSTNAME`, `WORKOS_API_HTTPS`, `WORKOS_API_PORT` (local emulator only, never inject in prod).
* `apps/go-svc/valkey.go` reads `VALKEY_URL` (local), `VALKEY_ADDR` (local), `VALKEY_USERNAME`, `VALKEY_PASSWORD`, `VALKEY_ENDPOINT`, `VALKEY_PORT`, `VALKEY_TLS`.
* `apps/go-svc/internal/tmsauth`, `apps/public-api/webhook-mint.go`, `platform.go` read `HYPERLOCALISE_WEB_INTERNAL_URL` with fallback to `HYPERLOCALISE_PUBLIC_APP_URL` + `WORKOS_COOKIE_PASSWORD`.

Ignore test-only / local-only vars: `*_TEST`, `DICPATH`, `PATH`, `HUNSPELL_DICT_DIR`, `GO_SVC_CORS_ORIGINS` (unless prod needs it), `VALKEY_URL/VALKEY_ADDR`, `WORKOS_API_HOSTNAME/HTTPS/PORT`, `AISDK_*`, `LOKALISE_*`, `AWS_ACCESS_KEY_ID/SECRET_ACCESS_KEY/SESSION_TOKEN/AWS_DEFAULT_REGION` (SDK chain only).

## 2. Inventory infra envs

```sh
: "${INFRA_REPO:?set INFRA_REPO to the hyperlocalise/infra checkout path}"
grep -n "runtime_secret_keys" "$INFRA_REPO/stacks/prod/compute.tf" "$INFRA_REPO/stacks/prod/public-api.tf"
grep -n "additional_environment" "$INFRA_REPO/stacks/prod/compute.tf" "$INFRA_REPO/stacks/prod/public-api.tf" "$INFRA_REPO/modules/ecs-fargate-service/main.tf"
```

Reference:

* `stacks/prod/compute.tf`: `local.go_svc_runtime_secret_keys` + `additional_environment`.
* `stacks/prod/public-api.tf`: `local.public_api_runtime_secret_keys` + `local.public_api_additional_environment`.
* `modules/ecs-fargate-service/main.tf`: `container_secrets` (from `runtime_secret_keys`), `valkey_container_secrets` (`VALKEY_USERNAME/PASSWORD`), `datadog_application_secrets` (`DD_API_KEY/DD_APP_KEY/DD_API_KEY_VERSION`), `container_environment_base` (`PORT`, `VALKEY_ENDPOINT/PORT/TLS`, `DD_*`), `s3_environment` (`S3_BUCKET`, `AWS_REGION`, `OBJECT_STORAGE_*`), queue locals (`ACTIVITY_LOG_QUEUE_URL`, `GLOSSARY_INTERCHANGE_QUEUE_URL`, `MEMORY_INTERCHANGE_QUEUE_URL`, `GUIDELINE_INGEST_SQS_QUEUE_URL`, `VISUAL_CONTEXT_MATCH_QUEUE_URL`), plus `additional_environment`.

`DD_*` sidecar vars never need code reads. `S3_BUCKET` is infra-only; code reads the derived `OBJECT_STORAGE_*` vars.

## 3. Classify the new var

1. Secret (token, key, password, `DATABASE_URL`) -> must be added to the service's `*_runtime_secret_keys` set in `compute.tf` or `public-api.tf`. The value lives in the manually-managed `prod/hyperlocalise` JSON secret — never commit it. The infra owner must document it in infra `README.md`.
2. Plain non-secret app config (`HYPERLOCALISE_*`, `TURBOPUFFER_*`, `WORKOS_AUTHKIT_DOMAIN`, `FILE_STORAGE_ACCESS`) -> must be added to that service's `additional_environment` in infra.
3. Plumbing (new queue URL, new Valkey/S3 field) -> infra needs a dedicated variable in `modules/ecs-fargate-service/variables.tf` + `main.tf` local, wired in `compute.tf` and/or `public-api.tf`, plus IAM and SSM handoff. Hand the infra owner the queue ARN, required IAM (`sqs:SendMessage/GetQueueAttributes`), and whether go-svc, public-api, or both produce it.
4. Service scope matters: go-svc and public-api have different sets. `VALKEY_*`, `MEMORY_*`, `GUIDELINE_INGEST_*`, `VISUAL_*`, `ACTIVITY_LOG_*`, `TURBOPUFFER_*`, `WORKOS_AUTHKIT_DOMAIN/CLIENT_ID`, `AI_*/DATAFORSEO/ELEVENLABS/FAL/OPENAI/GA_*` are go-svc-only today. Do not ask infra to copy them to public-api unless code actually reads them there.

## 4. Hand off to infra

Every code PR that adds an env must include:

* var name, go-svc and/or public-api, secret or plain;
* infra files to change (`compute.tf` and/or `public-api.tf`, plus module files for plumbing);
* Secrets Manager action (`prod/hyperlocalise` JSON key to add — value set out of band);
* local fallback behavior when the var is empty (warn + disable vs hard fail).

## 5. Verify against live prod

CI (`.github/workflows/service-env-check.yml`) diffs the envs read by Go code
against the real ECS task definitions and fails on any code env missing from
the live task definition. It authenticates exactly like the deploy workflows
(`./.github/actions/aws-auth` with `AWS_DEPLOY_ROLE_ARN` via OIDC). Run the
same check locally (export `AWS_PROFILE`, e.g. after
`aws sso login --profile HL`):

```sh
AWS_PROFILE=HL bash scripts/check-service-env-live.sh
```

Then validate code side:

```sh
make fmt
make lint
make test
git diff --check
```

After infra applies, cross-check prod:

```sh
curl -i https://public-api.hyperlocalise.com/v1/me \
  -H "x-api-key: hl_dummy_invalid_token_00000000000000000000"
# want 401 Invalid or revoked API key, not 503 authentication_unavailable
```
