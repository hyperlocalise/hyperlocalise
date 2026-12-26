---
name: sync-service-env
description: Sync ECS service environment from Go code to OpenTofu infra so go-svc, public-api and harmonia never miss an env var defined in code or infra.
metadata:
  internal: true
---

# Sync service env (code -> infra)

Use this skill when adding, renaming, or removing an `os.Getenv` / `LookupEnv` in `apps/go-svc`, `apps/public-api`, `apps/harmonia`, or `internal/*` used by them.

You are in the code repo. Infra lives in a separate checkout — ask the caller for its path and export it as `INFRA_REPO` (no default, never assume a layout).

## 1. Inventory code envs

Run the analyzer from this repo root. It parses `apps/go-svc` and
`apps/public-api` (plus the shared readers both services call:
`internal/objectstore/vercelblob`, `internal/objectstore/s3compat`,
`internal/publicauth/agent.go` for go-svc, `internal/publicauth/membership.go`
for both) and reports each env as required or fallback-backed:

```sh
go run ./tools/envcheck --service go-svc
go run ./tools/envcheck --service go-svc --format json
```

Rule: CI fails only when an env is missing from the live task definition
**and** has no fallback in code. A fallback is a concrete default used when
the env is empty: an `if holder == ""` default assignment or default return,
an `irisFirstNonEmpty`-style helper with other arguments, or a fallback to
another env (`HYPERLOCALISE_WEB_INTERNAL_URL` → `HYPERLOCALISE_PUBLIC_APP_URL`).
Gated setup with no default (`if key != ""` then configure, else skip) is
**not** a fallback — silent disable is exactly what the check must catch.

Deliberately not detected (kept in the script's residual list so the check
stays green without weakening it): provider base-URL overrides with SDK
defaults (`ELEVENLABS_BASE_URL`, `FAL_QUEUE_URL`, `AI_GATEWAY_EVALUATE_BASE_URL`,
`AUTUMN_API_URL`, `VERCEL_BLOB_API_URL`, `VERCEL_BLOB_STORE_URL`), local-only toggles without code defaults
(`GO_SVC_CORS_ORIGINS`, `GUIDELINE_IMAGE_UPLOADS_ENABLED`,
`IRIS_BRAND_VOICE_LIMIT`, `LOCAL_AUTUMN_FEATURES_ENABLED`,
`WORKOS_COOKIE_DOMAIN`, `WORKOS_API_HTTPS`, `WORKOS_API_PORT`,
`VALKEY_ADDR`). If you remove one of these reads from code, drop it from the
residual list — the tool warns about stale entries.

## 2. Inventory infra envs

```sh
: "${INFRA_REPO:?set INFRA_REPO to the hyperlocalise/infra checkout path}"
grep -n "runtime_secret_keys" "$INFRA_REPO/stacks/prod/compute.tf" "$INFRA_REPO/stacks/prod/public-api.tf" "$INFRA_REPO/stacks/prod/harmonia.tf"
grep -n "additional_environment" "$INFRA_REPO/stacks/prod/compute.tf" "$INFRA_REPO/stacks/prod/public-api.tf" "$INFRA_REPO/modules/ecs-fargate-service/main.tf"
```

Reference:

* `stacks/prod/compute.tf`: `local.go_svc_runtime_secret_keys` + `additional_environment`.
* `stacks/prod/public-api.tf`: `local.public_api_runtime_secret_keys` + `local.public_api_additional_environment`.
* `modules/ecs-fargate-service/main.tf`: `container_secrets` (from `runtime_secret_keys`), `valkey_container_secrets` (`VALKEY_USERNAME/PASSWORD`), `datadog_application_secrets` (`DD_API_KEY/DD_APP_KEY/DD_API_KEY_VERSION`), `container_environment_base` (`PORT`, `VALKEY_ENDPOINT/PORT/TLS`, `DD_*`), `s3_environment` (`S3_BUCKET`, `AWS_REGION`, `OBJECT_STORAGE_*`), queue locals (`ACTIVITY_LOG_QUEUE_URL`, `GLOSSARY_INTERCHANGE_QUEUE_URL`, `MEMORY_INTERCHANGE_QUEUE_URL`, `GUIDELINE_INGEST_SQS_QUEUE_URL`, `VISUAL_CONTEXT_MATCH_QUEUE_URL`), plus `additional_environment`.

`DD_*` sidecar vars never need code reads. `S3_BUCKET` is infra-only; code reads the derived `OBJECT_STORAGE_*` vars.

## 3. Classify the new var

1. Secret (token, key, password, `DATABASE_URL`) -> must be added to the service's `*_runtime_secret_keys` set in `compute.tf` or `public-api.tf`. The value lives in the manually-managed `prod/hyperlocalise` JSON secret — never commit it. The infra owner must document it in infra `README.md`.
2. Plain non-secret app config (`HYPERLOCALISE_*`, `TURBOPUFFER_*`, `WORKOS_AUTHKIT_DOMAIN`, `FILE_STORAGE_ACCESS`, `STORED_FILES_DEFAULT_LOCATION`) -> must be added to that service's `additional_environment` in infra.
3. Plumbing (new queue URL, new Valkey/S3 field) -> infra needs a dedicated variable in `modules/ecs-fargate-service/variables.tf` + `main.tf` local, wired in `compute.tf` and/or `public-api.tf`, plus IAM and SSM handoff. Hand the infra owner the queue ARN, required IAM (`sqs:SendMessage/GetQueueAttributes`), and whether go-svc, public-api, or both produce it.
4. Service scope matters: go-svc and public-api have different sets. `VALKEY_*`, `MEMORY_*`, `GUIDELINE_INGEST_*`, `VISUAL_*`, `ACTIVITY_LOG_*`, `TURBOPUFFER_*`, `WORKOS_AUTHKIT_DOMAIN/CLIENT_ID`, `AI_*/DATAFORSEO/ELEVENLABS/FAL/OPENAI/GA_*` are go-svc-only today. Do not ask infra to copy them to public-api unless code actually reads them there.

## 4. Hand off to infra

Every code PR that adds an env must include:

* var name, go-svc and/or public-api, secret or plain;
* infra files to change (`compute.tf` and/or `public-api.tf`, plus module files for plumbing);
* Secrets Manager action (`prod/hyperlocalise` JSON key to add — value set out of band);
* local fallback behavior when the var is empty (warn + disable vs hard fail).

## 5. Validate

```sh
make fmt
make lint
make test
git diff --check
```
