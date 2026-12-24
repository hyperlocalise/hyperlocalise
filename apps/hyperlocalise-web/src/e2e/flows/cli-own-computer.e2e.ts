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
 * `hl` for someone without a project on Hyperlocalise: it translates and checks the files in their
 * repository with their own AI key, or with a model on their computer. No test here needs a browser
 * or an account. `cli.e2e.ts` covers `hl sync`.
 */
import { randomUUID } from "node:crypto";

import { describe, expect, it } from "vite-plus/test";

import {
  aiRequestsWithKey,
  aiRequestsWithText,
  revokeKeyAtProvider,
} from "../helpers/ai-provider-fixture";
import type { HlFolder } from "../helpers/hl-cli";
import {
  CONFIG,
  hlConfig,
  json,
  LOCAL_MODEL_URL,
  readJson,
  runHl,
  runHlRefused,
  useHlOnComputer,
} from "../helpers/hl-computer";

const OPENAI = "api.openai.com";
const LOCKFILE = ".hyperlocalise.lock.json";
const SOURCE = "lang/en-US.json";
const FRENCH = "lang/fr-FR.json";
const GERMAN = "lang/de-DE.json";
const APP_FILES = [{ from: SOURCE, to: "lang/{{target}}.json" }];
const RUN = ["run", "--progress", "off"];
const CHECK = ["check", "--format", "json"];

/** Every test has a key of its own, so it can count its own requests to the provider. */
const newKey = () => `sk-e2e-${randomUUID()}`;

type Finding = {
  type: string;
  severity: string;
  locale: string;
  key?: string;
  probability?: number;
  score?: number;
};
type CheckReport = { findings: Finding[]; ai?: Record<string, unknown> };

/** What a check found, as "locale key type", in order. */
const found = ({ findings }: CheckReport) =>
  findings.map(({ locale, key, type }) => [locale, key, type].filter(Boolean).join(" ")).toSorted();

/** Checks the folder's files, which must have mistakes, and returns the report. */
async function checkWithFindings(folder: HlFolder, args: string[] = []) {
  const { stdout } = await runHlRefused(folder, [...CHECK, ...args], "check found issues");
  return JSON.parse(stdout) as CheckReport;
}

/** Runs an evaluation, which says on stderr how far it is. */
async function runEval(folder: HlFolder, args: string[]) {
  const { exitCode, stderr } = await folder.run(args);
  expect(exitCode, stderr).toBe(0);
}

describe("hl on a person's computer", () => {
  const inFolder = useHlOnComputer();

  // @journey dev.init
  it("writes a starter config that works, and replaces it only with --force", async () => {
    // Where the starter config looks for the source text and puts Spanish.
    const source = "packages/ui/lang/en-US.json";
    const spanish = "apps/web/lang/es-ES.json";
    await inFolder({ [source]: json({ title: "Your cart" }) }, {}, async (folder) => {
      expect(await runHl(folder, ["init"])).toContain("wrote i18n.yml");
      const starter = (await folder.read(CONFIG)).toString("utf8");

      // A preview needs no key and writes nothing.
      const preview = await runHl(folder, [...RUN, "--dry-run"]);
      expect(preview).toContain("planned_total=1 ");
      expect(preview).toContain(spanish);
      expect(Object.keys(await folder.readAll())).toEqual([source]);

      const edited = starter.replace("- es-ES", "- pt-BR");
      expect(edited).not.toBe(starter);
      await folder.write(CONFIG, edited);
      await runHlRefused(folder, ["init"], "i18n.yml already exists; use --force to overwrite");
      expect((await folder.read(CONFIG)).toString("utf8")).toBe(edited);

      await runHl(folder, ["init", "--force"]);
      expect((await folder.read(CONFIG)).toString("utf8")).toBe(starter);
    });
  });

  // @journey dev.run
  it("translates files with the person's own AI key, and writes nothing when the key is refused", async () => {
    const key = newKey();
    const source = json({
      welcome: "Welcome back, {name}",
      cart: { terms: "Terms & <b>conditions</b>", pickup: "Collect it at the café" },
    });
    const files = {
      [CONFIG]: hlConfig({ targets: ["fr-FR", "de-DE"], files: APP_FILES }),
      [SOURCE]: source,
    };
    await inFolder(files, {}, async (folder) => {
      const withoutKey = await runHlRefused(folder, RUN, "run completed with failures: 6");
      expect(withoutKey.stdout).toContain("API key is required (OPENAI_API_KEY)");

      const refusedKey = newKey();
      await revokeKeyAtProvider(refusedKey);
      const refused = await folder.run(RUN, { env: { OPENAI_API_KEY: refusedKey } });
      expect(refused.exitCode).toBe(1);
      expect(refused.stdout).toContain("401 Unauthorized: Incorrect API key provided.");
      expect(refused.stdout).not.toContain(refusedKey);
      const { [LOCKFILE]: _lockfile, ...written } = await folder.readAll();
      expect(written).toEqual({ [SOURCE]: source });

      const run = await folder.run(RUN, { env: { OPENAI_API_KEY: key } });
      expect(run).toMatchObject({ exitCode: 0, stderr: "" });
      expect(run.stdout).toContain("succeeded=6 failed=0 persisted_to_lock=6");
      const translated = (locale: string) =>
        json({
          welcome: `[${locale}] Welcome back, {name}`,
          cart: {
            terms: `[${locale}] Terms & <b>conditions</b>`,
            pickup: `[${locale}] Collect it at the café`,
          },
        });
      expect(await folder.readAll()).toMatchObject({
        [SOURCE]: source,
        [FRENCH]: translated("fr-FR"),
        [GERMAN]: translated("de-DE"),
      });
      await runHl(folder, ["check"]);
    });

    const requests = await aiRequestsWithKey(key);
    expect(requests).toHaveLength(6);
    for (const request of requests) {
      expect(request).toEqual({ service: OPENAI, key, model: "gpt-5.2", status: 200 });
    }
  });

  // @journey dev.run.local
  it("translates with a model on the computer, and says so when that is not running", async () => {
    const text = `Sign out ${randomUUID().slice(0, 8)}`;
    const files = {
      [CONFIG]: hlConfig({
        targets: ["fr-FR"],
        files: APP_FILES,
        profile: { provider: "ollama", model: "qwen2.5:7b" },
      }),
      [SOURCE]: json({ signOut: text }),
    };
    await inFolder(files, {}, async (folder) => {
      // Nothing listens on port 9.
      const stopped = await folder.run(RUN, { env: { OLLAMA_BASE_URL: "http://127.0.0.1:9/v1" } });
      expect(stopped.exitCode).toBe(1);
      expect(stopped.stdout).toContain("connection refused");
      expect(await folder.readAll()).not.toHaveProperty(FRENCH);

      const run = await folder.run(RUN, { env: { OLLAMA_BASE_URL: LOCAL_MODEL_URL } });
      expect(run).toMatchObject({ exitCode: 0, stderr: "" });
      expect(await readJson(folder, FRENCH)).toEqual({ signOut: `[fr-FR] ${text}` });
    });
    // The only request went to the local address, with the key that Ollama ignores.
    expect(await aiRequestsWithText(text)).toEqual([
      { service: "gateway", key: "ollama", model: "qwen2.5:7b", status: 200 },
    ]);
  });

  // @journey dev.run.changed
  it("translates only new and changed texts, and keeps a person's corrections", async () => {
    const key = newKey();
    const files = {
      [CONFIG]: hlConfig({ targets: ["fr-FR"], files: APP_FILES }),
      [SOURCE]: json({ title: "Your cart", pay: "Pay now", help: "Need a hand?" }),
    };
    await inFolder(files, { OPENAI_API_KEY: key }, async (folder) => {
      await runHl(folder, RUN);
      expect(await aiRequestsWithKey(key)).toHaveLength(3);

      expect(await runHl(folder, RUN)).toContain("skipped_by_lock=3 executable_total=0");
      expect(await aiRequestsWithKey(key)).toHaveLength(3);

      await folder.write(
        FRENCH,
        json({ title: "[fr-FR] Your cart", pay: "Payer", help: "[fr-FR] Need a hand?" }),
      );
      await folder.write(
        SOURCE,
        json({ title: "Your basket", pay: "Pay now", help: "Need a hand?", terms: "Terms" }),
      );
      const preview = await runHl(folder, [...RUN, "--dry-run"]);
      expect(preview).toContain("skipped_by_lock=2 executable_total=2");
      expect(await aiRequestsWithKey(key)).toHaveLength(3);

      expect(await runHl(folder, RUN)).toContain("succeeded=2 failed=0");
      expect(await aiRequestsWithKey(key)).toHaveLength(5);
      expect(await readJson(folder, FRENCH)).toEqual({
        title: "[fr-FR] Your basket",
        pay: "Payer",
        help: "[fr-FR] Need a hand?",
        terms: "[fr-FR] Terms",
      });

      // --force also translates the texts that did not change.
      await runHl(folder, [...RUN, "--force"]);
      expect(await aiRequestsWithKey(key)).toHaveLength(9);
      expect(await readJson(folder, FRENCH)).toMatchObject({ pay: "[fr-FR] Pay now" });
    });
  });

  // @journey dev.run.prune
  it("removes the translations of deleted texts when asked, up to a limit", async () => {
    const key = newKey();
    const source = { title: "Your cart", pay: "Pay now", help: "Need a hand?", terms: "Terms" };
    const french = Object.fromEntries(
      Object.entries(source).map(([name, text]) => [name, `[fr-FR] ${text}`]),
    );
    const files = {
      [CONFIG]: hlConfig({ targets: ["fr-FR"], files: APP_FILES }),
      [SOURCE]: json(source),
    };
    await inFolder(files, { OPENAI_API_KEY: key }, async (folder) => {
      await runHl(folder, RUN);
      await folder.write(SOURCE, json({ title: source.title, pay: source.pay }));

      // A plain run leaves them, and so does a preview, which names them.
      await runHl(folder, RUN);
      const preview = await runHl(folder, [...RUN, "--prune", "--dry-run"]);
      expect(preview).toContain("prune_candidates=2");
      expect(preview).toContain("key=help");
      expect(preview).toContain("key=terms");
      const prune = [...RUN, "--prune", "--prune-max-deletions", "1"];
      await runHlRefused(folder, prune, "2 keys scheduled for deletion (limit 1)");
      expect(await readJson(folder, FRENCH)).toEqual(french);

      expect(await runHl(folder, [...RUN, "--prune"])).toContain("prune_applied=2");
      expect(await readJson(folder, FRENCH)).toEqual({ title: french.title, pay: french.pay });
      expect((await folder.read(LOCKFILE)).toString("utf8")).not.toContain('"terms"');

      // A text that comes back is translated again.
      await folder.write(SOURCE, json(source));
      expect(await runHl(folder, RUN)).toContain("skipped_by_lock=2 executable_total=2");
      expect(await readJson(folder, FRENCH)).toEqual(french);
    });
    expect(await aiRequestsWithKey(key)).toHaveLength(6);
  });

  // @journey dev.status
  it("shows which texts of each language are translated", async () => {
    const files = {
      [CONFIG]: hlConfig({ targets: ["fr-FR", "de-DE", "ja-JP"], files: APP_FILES }),
      [SOURCE]: json({ title: "Your cart", pay: "Pay now", help: "Need a hand?" }),
      [FRENCH]: json({ title: "Votre panier", pay: "Payer", help: "Besoin d'aide ?" }),
      // One is empty, and one is missing.
      [GERMAN]: json({ title: "Ihr Warenkorb", pay: "" }),
    };
    await inFolder(files, {}, async (folder) => {
      const readStatus = async (args: string[] = []) => {
        const [header, ...rows] = (await runHl(folder, ["status", ...args])).trim().split("\n");
        expect(header).toBe("key,namespace,locale,status,origin,state");
        return rows.map((row) => {
          const [key, , locale, status] = row.split(",");
          return `${locale} ${key} ${status}`;
        });
      };
      const german = [
        "de-DE help untranslated",
        "de-DE pay untranslated",
        "de-DE title translated",
      ];
      expect((await readStatus()).toSorted()).toEqual([
        ...german,
        "fr-FR help translated",
        "fr-FR pay translated",
        "fr-FR title translated",
        "ja-JP help untranslated",
        "ja-JP pay untranslated",
        "ja-JP title untranslated",
      ]);
      expect(await readStatus(["--locale", "de-DE"])).toEqual(german);
    });
  });

  // @journey dev.check
  it("finds the mistakes in translation files, and fails only for the ones that matter", async () => {
    const files = {
      [CONFIG]: hlConfig({ targets: ["fr-FR", "de-DE", "ja-JP"], files: APP_FILES }),
      [SOURCE]: json({
        title: "Your cart",
        pay: "Pay {amount} now",
        help: "Need <b>help</b>?",
        items: "{count, plural, one {# item} other {# items}}",
      }),
      [FRENCH]: json({
        title: "Votre panier",
        pay: "Payer maintenant",
        help: "Besoin d'aide ?",
        items: "{count, plural, one {# article} other {# articles}",
      }),
      [GERMAN]: json({
        title: "Your cart",
        pay: "Jetzt {amount} zahlen",
        help: "Brauchen Sie <b>Hilfe</b>?",
        items: "{count, plural, one {# Artikel} other {# Artikel}}",
        old: "Alt",
      }),
    };
    await inFolder(files, {}, async (folder) => {
      const report = await checkWithFindings(folder);
      expect(found(report)).toEqual([
        "de-DE old orphaned_key",
        "de-DE title same_as_source",
        "fr-FR help html_tag_mismatch",
        "fr-FR help placeholder_mismatch",
        "fr-FR items icu_shape_mismatch",
        "fr-FR pay placeholder_mismatch",
        "ja-JP missing_target_file",
      ]);
      const { stdout } = await runHlRefused(folder, ["check"], "check found issues");
      expect(stdout).toContain("7 problems (5 errors, 2 warnings)");

      // German has only warnings, which --quiet leaves out.
      await runHlRefused(folder, ["check", "--locale", "de-DE"], "check found issues");
      expect(await runHl(folder, ["check", "--locale", "de-DE", "--quiet"])).toContain(
        "No problems",
      );
      const reported = await runHl(folder, ["check", "--no-fail", "--json-report", "report.json"]);
      expect(reported).toContain("7 problems");
      expect(found(await readJson<CheckReport>(folder, "report.json"))).toEqual(found(report));
    });
  });

  // @journey dev.check.fix
  it("has AI translate the wrong ones again, and leaves the others alone", async () => {
    const key = newKey();
    const french = { title: "Votre panier", pay: "Payer maintenant", help: "", old: "Ancien" };
    const files = {
      [CONFIG]: hlConfig({ targets: ["fr-FR"], files: APP_FILES }),
      [SOURCE]: json({ title: "Your cart", pay: "Pay {amount} now", help: "Need a hand?" }),
      [FRENCH]: json(french),
    };
    await inFolder(files, { OPENAI_API_KEY: key }, async (folder) => {
      await runHlRefused(folder, ["check", "--fix", "--fix-dry-run"], "check found issues");
      expect(await readJson(folder, FRENCH)).toEqual(french);
      expect(await aiRequestsWithKey(key)).toHaveLength(0);

      // A text that is no longer in the source is for `hl run --prune`, so the check still fails.
      await runHlRefused(folder, ["check", "--fix"], "check found issues");
      expect(await readJson(folder, FRENCH)).toEqual({
        ...french,
        pay: "[fr-FR] Pay {amount} now",
        help: "[fr-FR] Need a hand?",
      });
      expect(await aiRequestsWithKey(key)).toHaveLength(2);
      expect(found(await checkWithFindings(folder))).toEqual(["fr-FR old orphaned_key"]);
    });
  });

  // @journey dev.check.ai
  it("has AI look for a wrong meaning, which the other checks can't see", async () => {
    const key = newKey();
    const files = {
      [CONFIG]: hlConfig({ targets: ["fr-FR"], files: APP_FILES }),
      [SOURCE]: json({ empty: "Your cart is empty", pay: "Pay now", help: "Need a hand?" }),
      // The marker makes the AI mock say that the meaning is wrong.
      [FRENCH]: json({
        empty: "Votre panier est plein MOCK_AI_MQM_major",
        pay: "Payer",
        help: "Besoin d'aide ?",
      }),
    };
    const env = { AI_GATEWAY_API_KEY: key, AI_GATEWAY_EVALUATE_BASE_URL: LOCAL_MODEL_URL };
    await inFolder(files, env, async (folder) => {
      await runHl(folder, ["check"]);
      expect(await aiRequestsWithKey(key)).toHaveLength(0);

      const report = await checkWithFindings(folder, ["--ai"]);
      expect(report.findings).toMatchObject([
        { type: "ai_mistranslation", severity: "warning", key: "empty", probability: 1 },
        { type: "ai_quality", severity: "warning", key: "empty", score: 0.25 },
      ]);
      expect(report.ai).toMatchObject({ provider: "gateway", keys: 3, calls: 1 });
      expect(await aiRequestsWithKey(key)).toEqual([
        { service: "gateway", key, model: "google/gemini-decision-2", status: 200 },
      ]);

      const omissions = [...CHECK, "--ai", "--ai-check", "omission"];
      expect(JSON.parse(await runHl(folder, omissions))).toMatchObject({ findings: [] });
      const withoutKey = await folder.run([...CHECK, "--ai"], { env: { AI_GATEWAY_API_KEY: "" } });
      expect(withoutKey.exitCode).toBe(1);
      expect(withoutKey.stderr).toContain("needs GEMINI_API_KEY or AI_GATEWAY_API_KEY");
    });
  });

  // @journey dev.extract > dev.run
  it("collects the texts of React code into a file, and translates that file", async () => {
    const cart = `import { defineMessages, FormattedMessage, useIntl } from "react-intl";

const messages = defineMessages({
  title: { id: "cart.title", defaultMessage: "Your cart", description: "Heading of the cart" },
});

export function Cart({ count }: { count: number }) {
  const intl = useIntl();
  return (
    <main title={intl.formatMessage(messages.title)}>
      <FormattedMessage
        id="cart.items"
        defaultMessage="You have {count, plural, one {# item} other {# items}}"
        values={{ count }}
      />
    </main>
  );
}
`;
    const files = {
      [CONFIG]: hlConfig({ targets: ["fr-FR"], files: APP_FILES }),
      "src/cart.tsx": cart,
      "src/cart.test.tsx": cart.replaceAll("cart.", "test."),
      "src/plain.ts": 'export const name = "Not a message";\n',
    };
    const heading = "Heading of the cart";
    await inFolder(files, { OPENAI_API_KEY: newKey() }, async (folder) => {
      const everything = JSON.parse(await runHl(folder, ["extract", "src"]));
      expect(Object.keys(everything)).toEqual([
        "cart.items",
        "cart.title",
        "test.items",
        "test.title",
      ]);

      const withoutTests = ["extract", "src", "--ignore", "**/*.test.{ts,tsx}", "--flatten"];
      await runHl(folder, [...withoutTests, "--out-file", SOURCE]);
      expect(await readJson(folder, SOURCE)).toEqual({
        "cart.items": {
          defaultMessage: "{count,plural,one{You have # item}other{You have # items}}",
        },
        "cart.title": { defaultMessage: "Your cart", description: heading },
      });

      await runHl(folder, RUN);
      expect(await readJson(folder, FRENCH)).toMatchObject({
        "cart.title": { defaultMessage: "[fr-FR] Your cart", description: heading },
      });
    });
  });

  // @journey dev.eval
  it("scores models on the person's own test set, and stops when a model gets worse", async () => {
    const key = newKey();
    const testSet = {
      experiments: [
        { id: "today", provider: "openai", model: "gpt-5.2" },
        // The AI mock leaves out the placeholders for a model with this word in its name.
        { id: "cheaper", provider: "openai", model: "gpt-careless" },
      ],
      tests: [
        {
          id: "greeting",
          vars: { source: "Welcome back, {name}" },
          locales: [{ locale: "fr-FR" }, { locale: "de-DE" }],
        },
        { id: "pay", vars: { source: "Pay {amount} now" }, locales: [{ locale: "fr-FR" }] },
      ],
    };
    type EvalReport = {
      experimentSummaries: { experimentId: string }[];
      runs: { experimentId: string; caseId: string; translated: string; decision: string }[];
    };
    const evalRun = ["eval", "run", "--eval-set", "tests.yaml"];
    const compare = (candidate: string, ...limits: string[]) => [
      ...["eval", "compare", "--baseline", "today.json", "--candidate", candidate],
      ...limits,
    ];
    await inFolder({ "tests.yaml": json(testSet) }, { OPENAI_API_KEY: key }, async (folder) => {
      await runEval(folder, [...evalRun, "--output", "both.json"]);
      const report = await readJson<EvalReport>(folder, "both.json");
      expect(report.experimentSummaries).toMatchObject([
        {
          experimentId: "cheaper",
          runCount: 3,
          hardFailCounts: { placeholder_integrity_failed: 3 },
          decisionCounts: { fail: 3 },
        },
        { experimentId: "today", runCount: 3, weightedScore: 1, decisionCounts: { pass: 3 } },
      ]);
      expect(report.runs.find((run) => run.experimentId === "cheaper")).toMatchObject({
        caseId: "greeting::de-DE",
        translated: "[de-DE] Welcome back,",
        decision: "fail",
      });
      expect(await aiRequestsWithKey(key)).toHaveLength(6);

      const only = (model: string, output: string) => [
        ...[...evalRun, "--provider", "openai", "--model", model],
        ...["--output", output],
      ];
      await runEval(folder, only("gpt-5.2", "today.json"));
      await runEval(folder, only("gpt-careless", "cheaper.json"));
      const limits = ["--min-score", "0.9", "--max-regression", "0.02"];
      expect(await runHl(folder, compare("today.json", ...limits))).toContain("regression=0.000");
      await runHlRefused(folder, compare("cheaper.json", ...limits), "score");
      // Without limits it only shows the difference.
      expect(await runHl(folder, compare("cheaper.json"))).toContain("candidate_score=0.000");

      // A model can judge as well. It gets a request for each translation.
      const judged = [...only("gpt-5.2", "judged.json"), "--eval-provider", "openai"];
      await runEval(folder, [...judged, "--eval-model", "gpt-judge"]);
      expect(await readJson<EvalReport>(folder, "judged.json")).toMatchObject({
        llmEvaluation: { model: "gpt-judge", aggregateScore: 1, successfulJudges: 3 },
      });
      const judge = (await aiRequestsWithKey(key)).filter(({ model }) => model === "gpt-judge");
      expect(judge).toHaveLength(3);
    });
  });
});
