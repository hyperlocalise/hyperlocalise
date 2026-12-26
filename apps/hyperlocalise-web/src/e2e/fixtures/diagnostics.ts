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
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import type { BrowserContext, ConsoleMessage, Page, Response } from "playwright";

const WEB_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const ARTIFACTS_ROOT = path.join(WEB_ROOT, "test-results", "e2e");
const MAX_SLUG_LENGTH = 96;
const MAX_LOG_ENTRIES = 200;

export function isTracingEnabled(): boolean {
  return process.env.E2E_TRACE !== "0";
}

function sanitizeSegment(value: string): string {
  const cleaned = value
    .replaceAll(/[^a-zA-Z0-9._-]+/g, "-")
    .replaceAll(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return (cleaned || "test").slice(0, MAX_SLUG_LENGTH);
}

type TestFailure = { message: string; stack?: string };

/** The message, then where in our tests it was thrown. The runner prints it only after the last file. */
function describeFailure({ message, stack = "" }: TestFailure): string {
  const lines = stack.split("\n").filter((line) => line.includes("/src/e2e/"));
  return [message, ...lines].join("\n");
}

export type TestDiagnosticsSession = {
  /** Captures a screenshot and error summary while the page is still at the failure state. */
  captureFailure(errors?: TestFailure[]): Promise<void>;
  /** Stops the active trace chunk, writing trace.zip only if the test failed. */
  finish(failed: boolean, errors?: TestFailure[]): Promise<void>;
};

export function createTestDiagnosticsSession(input: {
  browserContext: BrowserContext;
  page: Page;
  fileName: string;
  testName: string;
  tracingActive: boolean;
}): TestDiagnosticsSession {
  const { browserContext, page, fileName, testName, tracingActive } = input;
  const baseFileName = path.basename(fileName, ".e2e.ts");
  const artifactDir = path.join(
    ARTIFACTS_ROOT,
    `${sanitizeSegment(baseFileName)}--${sanitizeSegment(testName)}`,
  );

  const entries: string[] = [];
  const pushEntry = (line: string) => {
    if (entries.length < MAX_LOG_ENTRIES) {
      entries.push(`[${new Date().toISOString()}] ${line}`);
    }
  };

  const onConsole = (message: ConsoleMessage) => {
    if (message.type() === "error") {
      pushEntry(`console.error: ${message.text()}`);
    }
  };
  const onPageError = (error: Error) => {
    pushEntry(`pageerror: ${error.stack ?? error.message}`);
  };
  const onResponse = (response: Response) => {
    if (response.status() >= 500) {
      pushEntry(`http ${response.status()}: ${response.request().method()} ${response.url()}`);
    }
  };

  page.on("console", onConsole);
  page.on("pageerror", onPageError);
  page.on("response", onResponse);

  let captured = false;
  let finished = false;

  const ensureArtifactDir = async () => {
    await mkdir(artifactDir, { recursive: true });
  };

  return {
    async captureFailure(errors = []) {
      if (captured) {
        return;
      }
      captured = true;

      try {
        await ensureArtifactDir();
        if (!page.isClosed()) {
          await page
            .screenshot({ path: path.join(artifactDir, "failure.png"), fullPage: true })
            .catch(() => {});
        }
        const summaryLines = [
          `File: ${fileName}`,
          `Test: ${testName}`,
          `URL: ${page.isClosed() ? "<page closed>" : page.url()}`,
          "",
          ...errors.flatMap((error) => [describeFailure(error), ""]),
          ...(entries.length > 0 ? entries : ["No console errors, page errors, or 5xx responses."]),
        ];
        await writeFile(path.join(artifactDir, "diagnostics.txt"), `${summaryLines.join("\n")}\n`);
      } catch {
        // Best-effort diagnostics; never mask the underlying test failure.
      }
    },

    async finish(failed, errors) {
      if (finished) {
        return;
      }
      finished = true;

      page.off("console", onConsole);
      page.off("pageerror", onPageError);
      page.off("response", onResponse);

      if (failed) {
        await this.captureFailure(errors);
      }

      if (tracingActive) {
        try {
          if (failed) {
            await ensureArtifactDir();
            const tracePath = path.join(artifactDir, "trace.zip");
            await browserContext.tracing.stopChunk({ path: tracePath });
            console.error(
              `[e2e] Saved failure artifacts in ${artifactDir} (view trace: pnpm exec playwright show-trace ${tracePath})`,
            );
          } else {
            await browserContext.tracing.stopChunk();
          }
        } catch {
          // Context may already be closed after a crash or timeout.
        }
      } else if (failed) {
        console.error(`[e2e] Saved failure artifacts in ${artifactDir}`);
      }
    },
  };
}
