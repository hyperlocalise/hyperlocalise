import assert from "node:assert/strict";
import test from "node:test";

import { findMissing } from "./check-service-env.mjs";

test("passes when every code env is provided or optional", () => {
    const missing = findMissing(
        new Set(["DATABASE_URL", "PORT", "VALKEY_URL"]),
        new Set(["DATABASE_URL", "PORT"]),
        new Set(["VALKEY_URL"]),
    );
    assert.equal(missing.length, 0);
});

test("reports code envs missing from the contract", () => {
    const missing = findMissing(new Set(["WORKOS_API_KEY", "PORT"]), new Set(["PORT"]), new Set());
    assert.deepEqual(missing, ["WORKOS_API_KEY"]);
});
