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
/**
 * The GitHub Action of `action.yml`, which checks translations in a pull request. Its steps run
 * here, with the `hl` of this checkout. No test here needs GitHub, a browser or an account.
 */
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

import { describe, expect, it } from "vite-plus/test";

import { type PullRequest, runGitHubAction } from "../helpers/github-action";
import { CONFIG, hlConfig, json, runHl, useHlOnComputer } from "../helpers/hl-computer";

const SOURCE = "lang/en-US.json";
const FRENCH = "lang/fr-FR.json";
const CHECK_CONFIG = hlConfig({
  targets: ["fr-FR"],
  files: [{ from: SOURCE, to: "lang/{{target}}.json" }],
});

/** Answers for GitHub's API with the changes of one pull request, while `test` runs. */
async function withPullRequest(diff: string, test: (pullRequest: PullRequest) => Promise<void>) {
  const number = 42;
  const token = "ghs_e2e";
  const server = createServer((request, response) => {
    const isAllowed =
      request.url === `/repos/acme/shop/pulls/${number}` &&
      request.headers.authorization === `Bearer ${token}` &&
      request.headers.accept === "application/vnd.github.v3.diff";
    response.writeHead(isAllowed ? 200 : 404).end(isAllowed ? diff : "");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  try {
    await test({ number, token, apiUrl: `http://127.0.0.1:${port}` });
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}

describe("the GitHub Action", () => {
  const inFolder = useHlOnComputer();

  // @journey dev.ci
  it("stops a pull request with a missing translation, and lets it pass once it is there", async () => {
    const files = {
      [CONFIG]: CHECK_CONFIG,
      [SOURCE]: json({ cart: "Your cart", pay: "Pay now" }),
      [FRENCH]: json({ cart: "Votre panier" }),
    };
    await inFolder(files, {}, async (folder) => {
      const stopped = await runGitHubAction(folder, { check: "check" });
      expect(stopped, stopped.log).toMatchObject({
        failedStep: "Fail on findings",
        outputs: {
          "findings-detected": "true",
          "findings-total": "1",
          "error-count": "1",
          "cli-exit-code": "0",
        },
      });
      // GitHub shows this next to the line of the file.
      expect(stopped.log).toContain(`::error file=${folder.path}/${SOURCE},line=3,endLine=3,`);
      expect(stopped.summary).toContain("- Errors: 1");
      expect(stopped.summary).toContain("key=pay");

      // A team can also be told without being stopped.
      const reported = await runGitHubAction(folder, {
        check: "check",
        "fail-on-findings": "false",
      });
      expect(reported).toMatchObject({
        failedStep: null,
        outputs: { "findings-detected": "true" },
      });

      await folder.write(FRENCH, json({ cart: "Votre panier", pay: "Payer" }));
      const passed = await runGitHubAction(folder, { check: "check" });
      expect(passed, passed.log).toMatchObject({
        failedStep: null,
        outputs: { "findings-detected": "false", "findings-total": "0" },
      });
      expect(passed.log).not.toContain("::error");
    });
  });

  // @journey dev.ci
  it("looks only at the texts that the pull request changes", async () => {
    const files = {
      [CONFIG]: CHECK_CONFIG,
      [SOURCE]: json({ old: "An old text", cart: "Your cart", pay: "Pay now" }),
      // "old" was already missing before the pull request.
      [FRENCH]: json({ cart: "Votre panier" }),
    };
    const diff = [
      `diff --git a/${SOURCE} b/${SOURCE}`,
      `--- a/${SOURCE}`,
      `+++ b/${SOURCE}`,
      "@@ -1,4 +1,5 @@",
      " {",
      '   "old": "An old text",',
      '-  "cart": "Your cart"',
      '+  "cart": "Your cart",',
      '+  "pay": "Pay now"',
      " }",
      "",
    ].join("\n");
    await inFolder(files, {}, async (folder) => {
      await withPullRequest(diff, async (pullRequest) => {
        const inputs = { check: "check", "github-diff": "true" };
        const stopped = await runGitHubAction(folder, inputs, pullRequest);
        expect(stopped, stopped.log).toMatchObject({
          failedStep: "Fail on findings",
          outputs: { "findings-total": "1" },
        });
        expect(stopped.summary).toContain("key=pay");
        expect(stopped.summary).not.toContain("key=old");

        await folder.write(FRENCH, json({ cart: "Votre panier", pay: "Payer" }));
        const passed = await runGitHubAction(folder, inputs, pullRequest);
        expect(passed, passed.log).toMatchObject({ failedStep: null });
      });

      const push = await runGitHubAction(folder, { check: "check", "github-diff": "true" });
      expect(push.failedStep).toBe("Validate inputs");
      expect(push.log).toContain("github-diff requires a pull_request event.");
    });
  });

  // @journey dev.ci
  it("stops a pull request with new texts that nobody ran the translation for", async () => {
    const files = {
      [CONFIG]: CHECK_CONFIG,
      [SOURCE]: json({ cart: "Your cart", pay: "Pay now" }),
    };
    await inFolder(files, { OPENAI_API_KEY: "sk-e2e-github-action" }, async (folder) => {
      const inputs = { check: "drift", "summary-format": "detailed" };
      const stopped = await runGitHubAction(folder, inputs);
      expect(stopped, stopped.log).toMatchObject({
        failedStep: "Fail on drift",
        outputs: { "drift-detected": "true" },
      });
      expect(stopped.summary).toContain("- Drift detected: yes");
      expect(stopped.summary).toContain("- `fr-FR`");
      expect(stopped.summary).toContain("- `pay`");

      await runHl(folder, ["run", "--progress", "off"]);
      const passed = await runGitHubAction(folder, inputs);
      expect(passed, passed.log).toMatchObject({
        failedStep: null,
        outputs: { "drift-detected": "false" },
      });
    });
  });
});
