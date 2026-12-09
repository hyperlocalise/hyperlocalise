#!/usr/bin/env python3
"""Fail CI when go-svc/public-api reads an env var the infra contract does not provide.

Usage:
    python3 scripts/check-service-env.py [--contract scripts/service-env-contract.json]

Contract mirrors hyperlocalise/infra origin/main
(stacks/prod/compute.tf, stacks/prod/public-api.tf, modules/ecs-fargate-service).
Update the contract in the same PR that changes infra.
"""

from __future__ import annotations

import argparse
import json
import pathlib
import re
import sys

REPO = pathlib.Path(__file__).resolve().parent.parent

DIRECT = re.compile(r'os\.(?:Getenv|LookupEnv)\(\s*"([A-Z][A-Z0-9_]+)"\s*\)')
CONST_ENV = re.compile(r'[A-Za-z0-9_]+Env\w*\s*=\s*"([A-Z][A-Z0-9_]+)"')
DYNAMIC = re.compile(r'os\.(?:Getenv|LookupEnv)\(\s*[A-Za-z_][A-Za-z0-9_.]*\s*\)')

# Code envs that are allowed to be missing from infra (local dev, tuning
# defaults, test doubles, SDK chains). Everything else must be provided.
OPTIONAL_GO = frozenset(
    {
        # local / test
        "VALKEY_URL",
        "VALKEY_ADDR",
        "DATABASE_URL_TEST",
        "WORKOS_API_HOSTNAME",
        "WORKOS_API_HTTPS",
        "WORKOS_API_PORT",
        "HUNSPELL_DICT_DIR",
        "DICPATH",
        "PATH",
        # optional provider tuning (code has defaults)
        "AI_GATEWAY_BASE_URL",
        "AI_GATEWAY_EVALUATE_BASE_URL",
        "ELEVENLABS_BASE_URL",
        "FAL_QUEUE_URL",
        "GO_SVC_CORS_ORIGINS",
        "GUIDELINE_CHECK_CLASSIFIER_MODEL",
        "GUIDELINE_CHECK_MODEL",
        "GUIDELINE_CHECK_REASONING_MODEL",
        "GUIDELINE_IMAGE_UPLOADS_ENABLED",
        "IRIS_BRAND_VOICE_LIMIT",
        "IRIS_VISION_MODEL",
        "AI_CREDIT_FAL_IMAGE_MODEL_ID",
        "AI_CREDIT_FAL_VIDEO_MODEL_ID",
        "AI_CREDIT_FAL_AUDIO_MODEL_ID",
        "AI_CREDIT_ELEVENLABS_SECOND_MODEL_ID",
        "AI_CREDIT_ELEVENLABS_MINUTE_MODEL_ID",
        "AI_CREDIT_ELEVENLABS_DUBBING_MODEL_ID",
        "AI_CREDIT_USD_MODEL_ID",
        "LOCAL_AUTUMN_FEATURES_ENABLED",
        "WORKOS_COOKIE_DOMAIN",
        "VERCEL_BLOB_API_URL",
    }
)

OPTIONAL_API = frozenset(
    {
        "WORKOS_API_HOSTNAME",
        "WORKOS_API_HTTPS",
        "WORKOS_API_PORT",
        "VERCEL_BLOB_API_URL",
        # code defaults to /hyperlocalise/prod/ecs/public-api/nat_public_ip_addresses
        "NAT_EGRESS_PARAMETER_NAME",
    }
)

# Shared internal contracts attributed to both services when used.
SHARED_INTERNAL = {
    "internal/objectstore/vercelblob": frozenset(
        {"BLOB_READ_WRITE_TOKEN", "FILE_STORAGE_ACCESS", "VERCEL_BLOB_API_URL"}
    ),
    "internal/objectstore/s3compat": frozenset(
        {
            "OBJECT_STORAGE_LOCATIONS",
            "OBJECT_STORAGE_DEFAULT_LOCATION",
            "OBJECT_STORAGE_S3_FILES_PROVIDER",
            "OBJECT_STORAGE_S3_FILES_BUCKET",
            "OBJECT_STORAGE_S3_FILES_REGION",
        }
    ),
}


def collect_service_envs(service: str) -> set[str]:
    root = REPO / "apps" / service
    envs: set[str] = set()
    for path in root.rglob("*.go"):
        if path.name.endswith("_test.go"):
            continue
        try:
            text = path.read_text()
        except OSError:
            continue
        envs.update(DIRECT.findall(text))
        envs.update(CONST_ENV.findall(text))
    return envs


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--contract",
        default=str(REPO / "scripts" / "service-env-contract.json"),
    )
    args = parser.parse_args()

    contract = json.loads(pathlib.Path(args.contract).read_text())
    failures: list[str] = []

    for service, optional in (("go-svc", OPTIONAL_GO), ("public-api", OPTIONAL_API)):
        code_envs = collect_service_envs(service)
        # Attribute shared internal contracts only when the service wires them.
        if service in ("go-svc", "public-api"):
            code_envs |= SHARED_INTERNAL["internal/objectstore/vercelblob"]
            code_envs |= SHARED_INTERNAL["internal/objectstore/s3compat"]
        provided = set(contract[service]["secrets"]) | set(contract[service]["plain"])
        missing = sorted(e for e in code_envs if e not in provided and e not in optional)
        if missing:
            failures.append(
                f"{service} reads env(s) missing from scripts/service-env-contract.json "
                f"(update contract + infra stacks/prod/compute.tf/public-api.tf): "
                + ", ".join(missing)
            )

    if failures:
        for line in failures:
            print(f"service-env-check: {line}", file=sys.stderr)
        return 1
    print("service-env-check: ok")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
