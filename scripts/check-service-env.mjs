#!/usr/bin/env node
/**
 * Fail CI when go-svc/public-api reads an env var the infra contract does not provide.
 *
 * Usage:
 *   node scripts/check-service-env.mjs [--contract scripts/service-env-contract.json]
 *
 * Contract mirrors hyperlocalise/infra origin/main
 * (stacks/prod/compute.tf, stacks/prod/public-api.tf, modules/ecs-fargate-service).
 * Update the contract in the same PR that changes infra.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const DIRECT = /os\.(?:Getenv|LookupEnv)\(\s*"([A-Z][A-Z0-9_]+)"\s*\)/g;
const CONST_ENV = /[A-Za-z0-9_]+Env\w*\s*=\s*"([A-Z][A-Z0-9_]+)"/g;

// Code envs that are allowed to be missing from infra (local dev, tuning
// defaults, test doubles, SDK chains). Everything else must be provided.
export const OPTIONAL_GO = new Set([
    // local / test
    "VALKEY_URL",
    "VALKEY_ADDR",
    "DATABASE_URL_TEST",
    "WORKOS_API_HOSTNAME",
    "WORKOS_API_HTTPS",
    "WORKOS_API_PORT",
    "HUNSPELL_DICT_DIR",
    "DICPATH",
    "PATH",
    // optional provider tuning (code has defaults)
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
]);

export const OPTIONAL_API = new Set([
    "WORKOS_API_HOSTNAME",
    "WORKOS_API_HTTPS",
    "WORKOS_API_PORT",
    "VERCEL_BLOB_API_URL",
    // code defaults to /hyperlocalise/prod/ecs/public-api/nat_public_ip_addresses
    "NAT_EGRESS_PARAMETER_NAME",
]);

// Shared internal contracts attributed to both services.
export const SHARED_INTERNAL = [
    "BLOB_READ_WRITE_TOKEN",
    "FILE_STORAGE_ACCESS",
    "VERCEL_BLOB_API_URL",
    "OBJECT_STORAGE_LOCATIONS",
    "OBJECT_STORAGE_DEFAULT_LOCATION",
    "OBJECT_STORAGE_S3_FILES_PROVIDER",
    "OBJECT_STORAGE_S3_FILES_BUCKET",
    "OBJECT_STORAGE_S3_FILES_REGION",
];

function walkGoFiles(dir) {
    const out = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            out.push(...walkGoFiles(full));
        } else if (entry.isFile() && full.endsWith(".go") && !full.endsWith("_test.go")) {
            out.push(full);
        }
    }
    return out;
}

export function collectServiceEnvs(repoRoot, service) {
    const envs = new Set();
    const root = path.join(repoRoot, "apps", service);
    if (!fs.existsSync(root)) return envs;
    for (const file of walkGoFiles(root)) {
        const text = fs.readFileSync(file, "utf8");
        for (const re of [DIRECT, CONST_ENV]) {
            re.lastIndex = 0;
            let m;
            while ((m = re.exec(text)) !== null) envs.add(m[1]);
        }
    }
    return envs;
}

export function findMissing(codeEnvs, provided, optional) {
    return [...codeEnvs].filter((e) => !provided.has(e) && !optional.has(e)).sort();
}

function contractPathFromArgs(argv) {
    const idx = argv.indexOf("--contract");
    if (idx !== -1 && argv[idx + 1]) return path.resolve(argv[idx + 1]);
    return path.join(ROOT, "scripts", "service-env-contract.json");
}

export function check(repoRoot = ROOT, contractPath = path.join(ROOT, "scripts", "service-env-contract.json")) {
    const contract = JSON.parse(fs.readFileSync(contractPath, "utf8"));
    const failures = [];
    for (const [service, optional] of [
        ["go-svc", OPTIONAL_GO],
        ["public-api", OPTIONAL_API],
    ]) {
        const codeEnvs = collectServiceEnvs(repoRoot, service);
        for (const e of SHARED_INTERNAL) codeEnvs.add(e);
        const provided = new Set([...contract[service].secrets, ...contract[service].plain]);
        const missing = findMissing(codeEnvs, provided, optional);
        if (missing.length > 0) {
            failures.push(
                `${service} reads env(s) missing from scripts/service-env-contract.json ` +
                    `(update contract + infra stacks/prod/compute.tf/public-api.tf): ${missing.join(", ")}`,
            );
        }
    }
    return failures;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
    const failures = check(ROOT, contractPathFromArgs(process.argv.slice(2)));
    if (failures.length > 0) {
        for (const line of failures) console.error(`service-env-check: ${line}`);
        process.exit(1);
    }
    console.log("service-env-check: ok");
}
