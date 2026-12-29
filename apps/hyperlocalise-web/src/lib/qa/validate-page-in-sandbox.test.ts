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
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const { createWorkspace, disposeWorkspace } = vi.hoisted(() => ({
  createWorkspace: vi.fn(),
  disposeWorkspace: vi.fn(),
}));

vi.mock("@/lib/agent-runtime/workspaces/vercel-sandbox-runtime", () => ({
  getOrCreateEphemeralVercelSandboxWorkspace: createWorkspace,
  disposeWorkspace,
}));

import { DEFAULT_QA_POLICY } from "@/packages/qa/setting-checks/qa-policy";
import {
  QaCliUnavailableError,
  qaScanSandboxName,
  releaseQaScanSandbox,
  validateQaPageInSandbox,
} from "./validate-page-in-sandbox";

const CALL_DIR_FILE = (file: string) =>
  new RegExp(`^\\.hyperlocalise-qa/page-[0-9a-f-]{36}/${file.replace(".", "\\.")}$`);

describe("validateQaPageInSandbox", () => {
  const writeFile = vi.fn();
  const runCommand = vi.fn();
  const readFile = vi.fn();
  const stop = vi.fn();
  const input = {
    policy: DEFAULT_QA_POLICY,
    glossaryTerms: [],
    acceptedWordsByLocale: {},
    sandboxName: qaScanSandboxName("run_1"),
    segments: [
      {
        id: "0",
        sourceText: "Hello",
        targetText: "Bonjour",
        sourcePath: "en.json",
        targetLocale: "fr-FR",
        maxLength: 0,
      },
    ],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    createWorkspace.mockResolvedValue({
      id: "sbx_test",
      writeFile,
      runCommand,
      readFile,
      stop,
    });
    runCommand.mockResolvedValue({ exitCode: 0, output: "" });
    readFile.mockResolvedValue(JSON.stringify({ results: [{ id: "0", checks: [] }] }));
  });

  it("writes the captured policy and segments, then keeps the sandbox for the next page", async () => {
    await expect(validateQaPageInSandbox(input)).resolves.toEqual([{ id: "0", checks: [] }]);
    expect(createWorkspace).toHaveBeenCalledWith({
      name: "qa-scan-run_1",
      timeoutMs: 10 * 60 * 1000,
      imageScope: "qa",
    });
    expect(runCommand).toHaveBeenCalledWith("bash", [
      "-lc",
      expect.stringMatching(/fetch-dictionaries\.sh/),
    ]);
    expect(writeFile).toHaveBeenCalledWith(
      expect.stringMatching(CALL_DIR_FILE("policy.json")),
      expect.stringContaining('"version":1'),
    );
    expect(writeFile).toHaveBeenCalledWith(
      expect.stringMatching(CALL_DIR_FILE("segments.json")),
      expect.stringContaining('"sourceText":"Hello"'),
    );
    expect(readFile).toHaveBeenCalledWith(expect.stringMatching(CALL_DIR_FILE("results.json")));
    expect(runCommand).toHaveBeenCalledWith("bash", [
      "-lc",
      expect.stringMatching(/^rm -rf -- \.hyperlocalise-qa\/page-[0-9a-f-]{36}$/),
    ]);
    expect(stop).not.toHaveBeenCalled();
    expect(disposeWorkspace).not.toHaveBeenCalled();
  });

  it("gives each call its own directory, so a leftover command cannot touch another page", async () => {
    await validateQaPageInSandbox({ ...input, logContext: { runId: "run_1", page: 3 } });
    await validateQaPageInSandbox({ ...input, logContext: { runId: "run_1", page: 3 } });
    const validateCommands = runCommand.mock.calls
      .map((call) => String(call[1]?.[1] ?? ""))
      .filter((command) => command.includes("hl validate --input-file"));
    expect(validateCommands).toHaveLength(2);
    const dirs = validateCommands.map(
      (command) => /--input-file (\S+)\/segments\.json/.exec(command)?.[1],
    );
    expect(dirs[0]).toMatch(/^\.hyperlocalise-qa\/page-3-[0-9a-f-]{36}$/);
    expect(dirs[1]).toMatch(/^\.hyperlocalise-qa\/page-3-[0-9a-f-]{36}$/);
    expect(dirs[0]).not.toBe(dirs[1]);
    expect(validateCommands[0]).toContain(`> ${dirs[0]}/results.json`);
    const cleanups = runCommand.mock.calls
      .map((call) => String(call[1]?.[1] ?? ""))
      .filter((command) => command.startsWith("rm -rf"));
    expect(cleanups).toEqual([`rm -rf -- ${dirs[0]}`, `rm -rf -- ${dirs[1]}`]);
  });

  it("sends guideline severity as a warning so an older CLI accepts the policy", async () => {
    await validateQaPageInSandbox({
      ...input,
      policy: {
        ...DEFAULT_QA_POLICY,
        guideline: { enabled: true, severity: "error" },
      },
    });
    const policyCall = writeFile.mock.calls.find((call) =>
      String(call[0]).endsWith("/policy.json"),
    );
    const policy = JSON.parse(String(policyCall?.[1])) as {
      checks: { guideline: { enabled: boolean; severity: string } };
    };
    expect(policy.checks.guideline).toEqual({ enabled: true, severity: "warning" });
    expect(policy.checks).not.toHaveProperty("stray_text");
    expect(policy.checks).not.toHaveProperty("tag_spaces");
  });

  it("sends case-sensitive words only when used, so an older CLI accepts the policy", async () => {
    await validateQaPageInSandbox({
      ...input,
      acceptedWordsByLocale: { "fr-fr": { words: ["AuthKit"], caseSensitiveWords: [] } },
    });
    await validateQaPageInSandbox({
      ...input,
      acceptedWordsByLocale: {
        "fr-fr": { words: ["AuthKit", "iPhone"], caseSensitiveWords: ["iPhone"] },
      },
    });
    const policies = writeFile.mock.calls
      .filter((call) => String(call[0]).endsWith("/policy.json"))
      .map((call) => JSON.parse(String(call[1])) as Record<string, unknown>);
    expect(policies[0]?.acceptedWordsByLocale).toEqual({ "fr-fr": ["AuthKit"] });
    expect(policies[0]).not.toHaveProperty("caseSensitiveWordsByLocale");
    expect(policies[1]).toMatchObject({
      acceptedWordsByLocale: { "fr-fr": ["AuthKit", "iPhone"] },
      caseSensitiveWordsByLocale: { "fr-fr": ["iPhone"] },
    });
  });

  it("keeps a policy error from the CLI and drops segment text", async () => {
    runCommand
      .mockResolvedValueOnce({ exitCode: 0, output: "" })
      .mockResolvedValueOnce({ exitCode: 0, output: "" })
      .mockResolvedValueOnce({
        exitCode: 1,
        output: "Error: load QA policy: guideline severity must be warning\nWelcome to Acme",
      });
    await expect(validateQaPageInSandbox(input)).rejects.toThrow(
      "QA CLI validation failed (exit 1): load QA policy: guideline severity must be warning",
    );
  });

  it("omits CLI output that is not a policy error", async () => {
    runCommand
      .mockResolvedValueOnce({ exitCode: 0, output: "" })
      .mockResolvedValueOnce({ exitCode: 0, output: "" })
      .mockResolvedValueOnce({ exitCode: 2, output: "panic: Welcome to Acme" });
    await expect(validateQaPageInSandbox(input)).rejects.toThrow(
      /^QA CLI validation failed \(exit 2\)$/,
    );
  });

  it("classifies an old CLI and still stops the sandbox", async () => {
    runCommand.mockResolvedValueOnce({ exitCode: 1, output: "unknown command" });
    await expect(validateQaPageInSandbox(input)).rejects.toBeInstanceOf(QaCliUnavailableError);
    expect(stop).toHaveBeenCalledOnce();
  });

  it("still stops the sandbox when a write fails", async () => {
    const error = Object.assign(new Error("Vercel sandbox command failed: bash"), {
      name: "VercelSandboxCommandError",
    });
    writeFile.mockRejectedValueOnce(error);
    await expect(validateQaPageInSandbox(input)).rejects.toBe(error);
    expect(stop).toHaveBeenCalledOnce();
  });

  it("deletes the scan's sandbox on release, and tolerates one that is already gone", async () => {
    await releaseQaScanSandbox("run_1");
    expect(disposeWorkspace).toHaveBeenCalledWith("qa-scan-run_1");

    disposeWorkspace.mockRejectedValueOnce(new Error("not found"));
    await expect(releaseQaScanSandbox("run_1")).resolves.toBeUndefined();
  });

  it("keeps the validation error when stop also fails", async () => {
    const writeError = new Error("write failed");
    writeFile.mockRejectedValueOnce(writeError);
    stop.mockRejectedValueOnce(new Error("sandbox stop failed"));
    await expect(validateQaPageInSandbox(input)).rejects.toBe(writeError);
    expect(stop).toHaveBeenCalledOnce();
  });
});
