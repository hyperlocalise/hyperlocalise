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
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const sandboxMocks = vi.hoisted(() => ({
  create: vi.fn(),
  get: vi.fn(),
  getOrCreate: vi.fn(),
  runCommand: vi.fn(),
}));

const releaseSandboxVcrImageEnabledMock = vi.hoisted(() => vi.fn());
const hyperlocaliseSandboxVcrImageForScopeMock = vi.hoisted(() => vi.fn());

const envMock = vi.hoisted(() => ({
  VERCEL_SANDBOX_IMAGE: undefined as string | undefined,
}));

vi.mock("@vercel/sandbox", () => ({
  Sandbox: {
    create: sandboxMocks.create,
    get: sandboxMocks.get,
    getOrCreate: sandboxMocks.getOrCreate,
  },
}));

vi.mock("@/lib/flags/release-flags", () => ({
  isReleaseSandboxVcrImageEnabled: releaseSandboxVcrImageEnabledMock,
  isHyperlocaliseSandboxVcrImageEnabledForScope: hyperlocaliseSandboxVcrImageForScopeMock,
}));

vi.mock("@/lib/env", () => ({
  env: envMock,
}));

import {
  createConfiguredVercelSandbox,
  defaultVercelSandboxImage,
  installQaSpellingSandboxCommand,
  installRequiredSandboxToolsCommand,
  sandboxChromiumDnfPackages,
  sandboxPlaywrightVersion,
  sandboxRipgrepReleaseVersion,
  sandboxSnapshotExpirationMs,
  disposeVercelSandbox,
  getOrCreateEphemeralVercelSandbox,
  sandboxSnapshotRetentionCount,
} from "@/lib/vercel-sandbox-config";
import { sandboxHyperlocaliseReleaseVersion } from "@/lib/translation/sandbox-cli-version";

describe("installQaSpellingSandboxCommand", () => {
  it("stages dictionaries with root privileges into DICPATH", () => {
    expect(installQaSpellingSandboxCommand).toContain(
      'run_as_root bash "$REPO_ROOT/apps/go-svc/build/fetch-dictionaries.sh"',
    );
    expect(installQaSpellingSandboxCommand).not.toMatch(
      /^\s*bash "\$REPO_ROOT\/apps\/go-svc\/build\/fetch-dictionaries\.sh"/m,
    );
  });

  it("requires the full manifest dictionary set, not only en_US from the OS package", () => {
    expect(installQaSpellingSandboxCommand).toContain("hunspell_manifest_dictionaries_ready");
    expect(installQaSpellingSandboxCommand).not.toContain(
      '[ -f "$DICPATH/en_US.aff" ] && [ -f "$DICPATH/en_US.dic" ]; then',
    );
  });

  it("exits before package installs and GitHub downloads when baked dictionaries verify", () => {
    const bakedExit = installQaSpellingSandboxCommand.indexOf(
      "if hunspell_baked_dictionaries_ready; then",
    );
    const packageInstall = installQaSpellingSandboxCommand.indexOf(
      "install_hunspell_fetch_dependencies || exit 1",
    );
    const manifestDownload = installQaSpellingSandboxCommand.indexOf(
      'curl -fsSL "https://raw.githubusercontent.com/hyperlocalise/hyperlocalise/${HL_TAG}/internal/i18n/spellcheck/DICTIONARIES.md"',
    );
    expect(bakedExit).toBeGreaterThan(-1);
    expect(packageInstall).toBeGreaterThan(bakedExit);
    expect(manifestDownload).toBeGreaterThan(packageInstall);
    expect(installQaSpellingSandboxCommand).toContain("hunspell_baked_dictionaries_ready");
    expect(installQaSpellingSandboxCommand).toContain(
      'sha256sum -c --quiet "$HUNSPELL_DICTIONARY_SHA256SUMS"',
    );
  });
});

describe("installRequiredSandboxToolsCommand", () => {
  it("installs ripgrep via apt on Debian-based sandboxes", () => {
    expect(installRequiredSandboxToolsCommand).toContain(
      "apt-get update && apt-get install -y ripgrep",
    );
  });

  it("installs Chromium system libraries when libnspr4 is missing", () => {
    expect(installRequiredSandboxToolsCommand).toContain(
      "install_chromium_system_dependencies || true",
    );
    expect(installRequiredSandboxToolsCommand).toContain(
      `run_as_root dnf install -y ${sandboxChromiumDnfPackages.join(" ")}`,
    );
    expect(installRequiredSandboxToolsCommand).toContain(
      `PW_VERSION="${sandboxPlaywrightVersion}"`,
    );
    expect(installRequiredSandboxToolsCommand).toContain(
      'run_as_root npx --yes "playwright@${PW_VERSION}" install-deps chromium',
    );
    expect(installRequiredSandboxToolsCommand).toContain(
      "run_as_root apt-get update && run_as_root apt-get install -y libnspr4 libnss3",
    );
    expect(installRequiredSandboxToolsCommand).toContain(
      "if command -v ldconfig >/dev/null 2>&1 && ! ldconfig -p 2>/dev/null | grep -q 'libnspr4\\.so'; then",
    );
    // dnf must be preferred: Vercel Sandbox is Amazon Linux and has npm, but no apt-get.
    expect(installRequiredSandboxToolsCommand.indexOf("run_as_root dnf install -y")).toBeLessThan(
      installRequiredSandboxToolsCommand.indexOf(
        'run_as_root npx --yes "playwright@${PW_VERSION}" install-deps chromium',
      ),
    );
  });

  it("falls back to GitHub releases when dnf cannot install ripgrep", () => {
    expect(installRequiredSandboxToolsCommand).toContain(
      "dnf install -y ripgrep || install_ripgrep_from_github_release",
    );
    expect(installRequiredSandboxToolsCommand).toContain(
      `RG_VERSION="${sandboxRipgrepReleaseVersion}"`,
    );
    expect(installRequiredSandboxToolsCommand).toContain("x86_64-unknown-linux-musl");
    expect(installRequiredSandboxToolsCommand).toContain("aarch64-unknown-linux-gnu");
    expect(installRequiredSandboxToolsCommand).toContain(
      "https://github.com/BurntSushi/ripgrep/releases/download/${RG_VERSION}/ripgrep-${RG_VERSION}-${RG_ARCH}.tar.gz",
    );
    expect(installRequiredSandboxToolsCommand).toContain('RG_TMP_DIR="$(mktemp -d)"');
    expect(installRequiredSandboxToolsCommand).toContain("trap 'rm -rf \"$RG_TMP_DIR\"' EXIT");
  });

  it("installs hyperlocalise from pinned GitHub releases", () => {
    expect(installRequiredSandboxToolsCommand).toContain(
      `HL_VERSION="${sandboxHyperlocaliseReleaseVersion}"`,
    );
    expect(installRequiredSandboxToolsCommand).toContain(
      "install_hyperlocalise_from_github_release",
    );
    expect(installRequiredSandboxToolsCommand).toContain(
      "hyperlocalise_${HL_VERSION}_linux_${HL_ARCH}.tar.gz",
    );
    expect(installRequiredSandboxToolsCommand).toContain(
      "ln -sfn /usr/local/bin/hyperlocalise /usr/local/bin/hl",
    );
    expect(installRequiredSandboxToolsCommand).toContain('HL_TMP_DIR="$(mktemp -d)"');
    expect(installRequiredSandboxToolsCommand).toContain("trap 'rm -rf \"$HL_TMP_DIR\"' EXIT");
    expect(installRequiredSandboxToolsCommand).toContain(
      'https://github.com/hyperlocalise/hyperlocalise/releases/download/${HL_VERSION}/${ARCHIVE}" || return 1',
    );
    expect(installRequiredSandboxToolsCommand).toContain("command -v hl >/dev/null 2>&1");
  });

  it("keeps the sandbox image CLI ARG on the same pin", () => {
    const dockerfile = readFileSync(join(process.cwd(), "../sandbox-image/Dockerfile"), "utf8");
    expect(dockerfile).toContain(`ARG HYPERLOCALISE_VERSION=${sandboxHyperlocaliseReleaseVersion}`);
  });

  it("installs curl before GitHub release downloaders on Ubuntu images", () => {
    expect(installRequiredSandboxToolsCommand).toContain(
      "apt-get update && apt-get install -y curl ca-certificates",
    );
    expect(installRequiredSandboxToolsCommand).toContain("dnf install -y curl");
    const curlAptIndex = installRequiredSandboxToolsCommand.indexOf(
      "apt-get update && apt-get install -y curl ca-certificates",
    );
    // curl must land before the ripgrep/hl install blocks that call the release helpers.
    expect(curlAptIndex).toBeLessThan(
      installRequiredSandboxToolsCommand.indexOf("if ! command -v rg >/dev/null 2>&1; then"),
    );
    expect(curlAptIndex).toBeLessThan(
      installRequiredSandboxToolsCommand.indexOf("if ! command -v hl >/dev/null 2>&1; then"),
    );
  });
});

describe("createConfiguredVercelSandbox", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    envMock.VERCEL_SANDBOX_IMAGE = undefined;
    releaseSandboxVcrImageEnabledMock.mockResolvedValue(false);
    hyperlocaliseSandboxVcrImageForScopeMock.mockImplementation(async (scope: string) =>
      scope === "qa" ? false : (await releaseSandboxVcrImageEnabledMock()) === true,
    );
    sandboxMocks.runCommand.mockResolvedValue({ exitCode: 0, output: vi.fn() });
    sandboxMocks.create.mockResolvedValue({
      name: "sandbox_123",
      runCommand: sandboxMocks.runCommand,
    });
  });

  it("bounds snapshot growth with an expiration and retention policy", async () => {
    await createConfiguredVercelSandbox();

    expect(sandboxMocks.create).toHaveBeenCalledWith(
      expect.objectContaining({
        image: defaultVercelSandboxImage,
        snapshotExpiration: sandboxSnapshotExpirationMs,
        keepLastSnapshots: {
          count: sandboxSnapshotRetentionCount,
          deleteEvicted: true,
          expiration: sandboxSnapshotExpirationMs,
        },
      }),
    );
  });

  it("expires snapshots after one day", () => {
    expect(sandboxSnapshotExpirationMs).toBe(24 * 60 * 60 * 1000);
  });

  it("keeps caller-supplied retention but never lets snapshots live forever", async () => {
    await createConfiguredVercelSandbox({
      snapshotExpiration: 0,
      keepLastSnapshots: { count: 1, expiration: 0 },
    });

    expect(sandboxMocks.create).toHaveBeenCalledWith(
      expect.objectContaining({
        snapshotExpiration: sandboxSnapshotExpirationMs,
        keepLastSnapshots: { count: 1, expiration: sandboxSnapshotExpirationMs },
      }),
    );
  });

  it("sends no snapshot settings for a sandbox that keeps no filesystem", async () => {
    await createConfiguredVercelSandbox({ persistent: false });

    const options = sandboxMocks.create.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(options).toMatchObject({ persistent: false });
    expect(options).not.toHaveProperty("snapshotExpiration");
    expect(options).not.toHaveProperty("keepLastSnapshots");
  });

  it("starts a named ephemeral sandbox once and installs its tools", async () => {
    sandboxMocks.getOrCreate.mockImplementation(
      async (params: { onCreate: (sandbox: unknown) => Promise<void> }) => {
        const sandbox = {
          name: "qa-scan-run_1",
          status: "running",
          runCommand: sandboxMocks.runCommand,
        };
        await params.onCreate(sandbox);
        return sandbox;
      },
    );

    const result = await getOrCreateEphemeralVercelSandbox({
      name: "qa-scan-run_1",
      timeout: 600_000,
      imageScope: "qa",
    });

    expect(result.created).toBe(true);
    const options = sandboxMocks.getOrCreate.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(options).toMatchObject({ name: "qa-scan-run_1", persistent: false, timeout: 600_000 });
    expect(options).not.toHaveProperty("keepLastSnapshots");
    expect(sandboxMocks.runCommand).toHaveBeenCalledOnce();
  });

  it("reuses a running ephemeral sandbox and extends its timeout", async () => {
    const extendTimeout = vi.fn(async () => undefined);
    sandboxMocks.getOrCreate.mockResolvedValue({
      name: "qa-scan-run_1",
      status: "running",
      extendTimeout,
    });

    const result = await getOrCreateEphemeralVercelSandbox({
      name: "qa-scan-run_1",
      timeout: 600_000,
    });

    expect(result.created).toBe(false);
    expect(extendTimeout).toHaveBeenCalledWith(600_000);
    expect(sandboxMocks.get).not.toHaveBeenCalled();
    expect(sandboxMocks.runCommand).not.toHaveBeenCalled();
  });

  it("starts a new session for an ephemeral sandbox whose session ended", async () => {
    sandboxMocks.getOrCreate.mockResolvedValue({ name: "qa-scan-run_1", status: "stopped" });
    const resumed = {
      name: "qa-scan-run_1",
      status: "running",
      runCommand: sandboxMocks.runCommand,
    };
    sandboxMocks.get.mockResolvedValue(resumed);

    const result = await getOrCreateEphemeralVercelSandbox({
      name: "qa-scan-run_1",
      timeout: 600_000,
    });

    expect(sandboxMocks.get).toHaveBeenCalledWith({ name: "qa-scan-run_1", resume: true });
    expect(result.sandbox).toBe(resumed);
    expect(sandboxMocks.runCommand).toHaveBeenCalledOnce();
  });

  it("disposes a sandbox by deleting it with its orphan snapshots", async () => {
    const deleteSandbox = vi.fn(async () => undefined);
    sandboxMocks.get.mockResolvedValue({ delete: deleteSandbox });

    await disposeVercelSandbox("sandbox_123");

    expect(sandboxMocks.get).toHaveBeenCalledWith({
      name: "sandbox_123",
      resume: false,
      signal: undefined,
    });
    expect(deleteSandbox).toHaveBeenCalledWith({ deleteOrphanSnapshots: true, signal: undefined });
  });

  it("keeps a caller-supplied positive snapshot expiration", async () => {
    await createConfiguredVercelSandbox({ snapshotExpiration: 60 * 60 * 1000 });

    expect(sandboxMocks.create).toHaveBeenCalledWith(
      expect.objectContaining({
        snapshotExpiration: 60 * 60 * 1000,
        keepLastSnapshots: {
          count: sandboxSnapshotRetentionCount,
          deleteEvicted: true,
          expiration: 60 * 60 * 1000,
        },
      }),
    );
  });

  it("creates from the VCR image when the release flag is on and the image env is set", async () => {
    const image = "vcr.vercel.com/team/project/hyperlocalise-sandbox:latest";
    envMock.VERCEL_SANDBOX_IMAGE = image;
    releaseSandboxVcrImageEnabledMock.mockResolvedValue(true);
    hyperlocaliseSandboxVcrImageForScopeMock.mockResolvedValue(true);

    await createConfiguredVercelSandbox();

    expect(sandboxMocks.create).toHaveBeenCalledWith(
      expect.objectContaining({
        image,
      }),
    );
    expect(sandboxMocks.create.mock.calls[0]?.[0]).not.toHaveProperty("runtime");
  });

  it("creates from the VCR image for QA scope when only the QA release gate is on", async () => {
    const image = "vcr.vercel.com/team/project/hyperlocalise-sandbox:latest";
    envMock.VERCEL_SANDBOX_IMAGE = image;
    hyperlocaliseSandboxVcrImageForScopeMock.mockResolvedValue(true);

    await createConfiguredVercelSandbox({ imageScope: "qa" });

    expect(hyperlocaliseSandboxVcrImageForScopeMock).toHaveBeenCalledWith("qa");
    expect(sandboxMocks.create).toHaveBeenCalledWith(expect.objectContaining({ image }));
  });

  it("keeps the managed Node image when the flag is on but the image env is unset", async () => {
    releaseSandboxVcrImageEnabledMock.mockResolvedValue(true);

    await createConfiguredVercelSandbox();

    expect(sandboxMocks.create).toHaveBeenCalledWith(
      expect.objectContaining({
        image: defaultVercelSandboxImage,
      }),
    );
    expect(sandboxMocks.create.mock.calls[0]?.[0]).not.toHaveProperty("runtime");
  });

  it("keeps caller-supplied image over the release-flag default", async () => {
    envMock.VERCEL_SANDBOX_IMAGE = "vcr.vercel.com/team/project/hyperlocalise-sandbox:latest";
    releaseSandboxVcrImageEnabledMock.mockResolvedValue(true);

    await createConfiguredVercelSandbox({
      image: "vcr.vercel.com/team/project/hyperlocalise-sandbox:custom",
    });

    expect(sandboxMocks.create).toHaveBeenCalledWith(
      expect.objectContaining({
        image: "vcr.vercel.com/team/project/hyperlocalise-sandbox:custom",
      }),
    );
  });
});
