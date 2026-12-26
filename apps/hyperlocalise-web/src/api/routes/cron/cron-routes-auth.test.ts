/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import "dotenv/config";

import { afterEach, describe, expect, it, vi } from "vite-plus/test";

// Pass through to the real verifier, with a switch to simulate a missing CRON_SECRET.
const cronAuthState = vi.hoisted(() => ({ misconfigured: false }));

vi.mock("@/api/routes/cron/cron-auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./cron-auth")>();
  return {
    ...actual,
    verifyCronRequest: (request: Request) =>
      cronAuthState.misconfigured
        ? { ok: false as const, reason: "misconfigured" as const }
        : actual.verifyCronRequest(request),
  };
});

import { createApp } from "@/api/app";

const CRON_ROUTES = [
  ["/api/cron/github-repository-automation-dispatch", "github_repository_automation_dispatch"],
  ["/api/cron/sandbox-cleanup", "sandbox_cleanup"],
  ["/api/cron/snapshot-cleanup", "snapshot_cleanup"],
  ["/api/cron/sync-changes-retention", "sync_changes_retention"],
  ["/api/cron/work-ledger-partitions", "work_ledger_partitions"],
  ["/api/cron/localisation-audit-schedule", "localisation_audit_schedule"],
  ["/api/cron/issue-notification-digest", "issue_notification_digest"],
  ["/api/cron/reporting-capture", "reporting_capture"],
  ["/api/cron/report-emails", "report_emails"],
  ["/api/cron/ux-audit-schedule", "ux_audit_schedule"],
  ["/api/cron/guideline-ingest-sweep", "guideline_ingest_sweep"],
  ["/api/cron/source-ingest-sweep", "source_ingest_sweep"],
  ["/api/cron/job-change-events", "job_change_events"],
  ["/api/cron/translation-qa-scan", "translation_qa_scan"],
  ["/api/cron/project-content-sync", "project_content_sync"],
] as const;

const app = createApp();

describe("cron routes auth", () => {
  afterEach(() => {
    cronAuthState.misconfigured = false;
  });

  it("covers every cron route mounted on the app", () => {
    const mounted = new Set(
      app.routes.map((route) => route.path).filter((path) => path.startsWith("/api/cron/")),
    );

    expect([...mounted].sort()).toEqual(CRON_ROUTES.map(([path]) => path).sort());
  });

  it.each(CRON_ROUTES)("rejects %s without the cron secret", async (path) => {
    const response = await app.request(path);

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({ error: "unauthorized" });
  });

  it.each(CRON_ROUTES)("rejects %s with a wrong cron secret", async (path) => {
    const response = await app.request(path, {
      headers: { authorization: "Bearer wrong-cron-secret" },
    });

    expect(response.status).toBe(401);
  });

  it.each(CRON_ROUTES)(
    "answers %s with 503 when CRON_SECRET is not configured",
    async (path, errorPrefix) => {
      cronAuthState.misconfigured = true;

      const response = await app.request(path);

      expect(response.status).toBe(503);
      await expect(response.json()).resolves.toEqual({ error: `${errorPrefix}_misconfigured` });
    },
  );
});
