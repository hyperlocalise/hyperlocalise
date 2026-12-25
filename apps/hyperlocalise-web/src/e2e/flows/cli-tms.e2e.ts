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
 * `hl crowdin`, `hl phrase`, `hl lokalise`, `hl smartling` and `hl sync`: a person moves the files, glossaries,
 * memories and branches of their translation tool from the command line. Each test has an account of
 * its own at the tool's mock. No test here needs a browser or a Hyperlocalise account.
 */
import { describe, expect, it } from "vite-plus/test";

import {
  CONFIG,
  hlConfig,
  json,
  readJson,
  runHl,
  runHlRefused,
  useHlOnComputer,
} from "../helpers/hl-computer";
import {
  createCrowdinForHl,
  createLiltForHl,
  createLokaliseForHl,
  createPhraseForHl,
  createPoeditorForHl,
  createSmartlingForHl,
  createStringTmsForHl,
} from "../helpers/hl-tms-fixture";

const SOURCE = "lang/en.json";
const CROWDIN_CONFIG = "crowdin.yml";

/** A small app: two texts, one of them nested. */
const APP = { title: "Your cart", pay: { button: "Pay now" } };

const crowdinConfig = (projectId: number) =>
  json({
    project_id: String(projectId),
    api_token_env: "CROWDIN_API_TOKEN",
    preserve_hierarchy: true,
    files: [{ source: `/${SOURCE}`, translation: "/lang/%two_letters_code%.json" }],
  });

/** A glossary file with one term and its French translation. */
const tbx = (
  english: string,
  french: string,
  [source, target] = ["en", "fr"],
) => `<?xml version="1.0" encoding="UTF-8"?>
<martif type="TBX" xml:lang="${source}"><text><body><termEntry id="1">
<langSet xml:lang="${source}"><tig><term>${english}</term></tig></langSet>
<langSet xml:lang="${target}"><tig><term>${french}</term></tig></langSet>
</termEntry></body></text></martif>
`;

/** A memory file with one text and its French translation. */
const tmx = (
  english: string,
  french: string,
  [source, target] = ["en", "fr"],
) => `<?xml version="1.0" encoding="UTF-8"?>
<tmx version="1.4"><header srclang="${source}" datatype="plaintext" segtype="sentence"/><body><tu>
<tuv xml:lang="${source}"><seg>${english}</seg></tuv>
<tuv xml:lang="${target}"><seg>${french}</seg></tuv>
</tu></body></tmx>
`;

describe("hl with another translation tool", () => {
  const inFolder = useHlOnComputer();

  // @journey dev.tms
  it("sends files to Crowdin and gets their translations", async () => {
    const crowdin = await createCrowdinForHl();
    await inFolder(
      {
        [CROWDIN_CONFIG]: crowdinConfig(crowdin.projectId),
        [SOURCE]: json(APP),
        "lang/de.json": json({ title: "Ihr Warenkorb" }),
      },
      crowdin.env,
      async (folder) => {
        await runHl(folder, ["crowdin", "upload", "sources"]);
        // German was translated before, so it goes along.
        await runHl(folder, ["crowdin", "upload", "translations", "-l", "de"]);
        await crowdin.translate(`/${SOURCE}`, "fr", { title: "Votre panier" }, { approved: true });
        await crowdin.translate(`/${SOURCE}`, "fr", { "pay.button": "Payer" });

        await runHl(folder, ["crowdin", "download", "translations"]);
        expect(await readJson(folder, "lang/fr.json")).toEqual({
          title: "Votre panier",
          pay: { button: "Payer" },
        });
        // A text without a translation stays in English.
        expect(await readJson(folder, "lang/de.json")).toEqual({
          title: "Ihr Warenkorb",
          pay: { button: "Pay now" },
        });

        await runHl(folder, [
          ...["crowdin", "download", "translations", "-l", "fr"],
          ...["--export-only-approved", "--skip-untranslated-strings"],
        ]);
        expect(await readJson(folder, "lang/fr.json")).toEqual({ title: "Votre panier", pay: {} });

        // A new version of the file keeps the translations of the texts that stay.
        await folder.write(SOURCE, json({ ...APP, help: "Help" }));
        await runHl(folder, ["crowdin", "upload", "sources"]);
        const status = ["crowdin", "status", "--fail-if-incomplete"];
        const { stdout } = await runHlRefused(folder, status, "not fully translated");
        expect(stdout).toBe(
          "language=fr translation=80 approval=40\nlanguage=de translation=40 approval=0\n",
        );
      },
    );
  });

  // @journey dev.tms.libraries
  it("moves branches, glossaries and memories of Crowdin", async () => {
    const crowdin = await createCrowdinForHl();
    await inFolder(
      {
        [CROWDIN_CONFIG]: crowdinConfig(crowdin.projectId),
        [SOURCE]: json(APP),
        "terms.tbx": tbx("cart", "panier"),
        "memory.tmx": tmx("Pay now", "Payer"),
      },
      crowdin.env,
      async (folder) => {
        const id = (output: string) => output.match(/id=(\d+)/)![1]!;

        await runHl(folder, ["crowdin", "branch", "add", "--name", "holiday"]);
        await runHl(folder, ["crowdin", "upload", "sources", "--branch", "holiday"]);
        await crowdin.translate(`/holiday/${SOURCE}`, "fr", { title: "Panier de Noël" });
        const download = ["crowdin", "download", "translations", "-l", "fr"];
        await runHl(folder, [...download, "--branch", "holiday"]);
        expect(await readJson(folder, "lang/fr.json")).toMatchObject({ title: "Panier de Noël" });
        // The file went to the branch, not to the project itself.
        await runHlRefused(folder, download, "not found");
        await runHl(folder, ["crowdin", "branch", "delete", "--name", "holiday"]);
        expect(await runHl(folder, ["crowdin", "branch", "list"])).not.toContain("holiday");

        const newLibrary = ["create", "--name", "Shop", "--language", "en"];
        const glossary = id(await runHl(folder, ["crowdin", "glossary", ...newLibrary]));
        await runHl(folder, [
          ...["crowdin", "glossary", "upload", "--glossary-id", glossary],
          ...["--input", "terms.tbx"],
        ]);
        await runHl(folder, [
          ...["crowdin", "glossary", "download", "--glossary-id", glossary],
          ...["--output", "terms.csv"],
        ]);
        expect((await folder.read("terms.csv")).toString()).toMatch(/cart[^]*panier/);

        const memory = id(await runHl(folder, ["crowdin", "tm", ...newLibrary]));
        await runHl(folder, [
          ...["crowdin", "tm", "upload", "--tm-id", memory],
          ...["--input", "memory.tmx"],
        ]);
        await runHl(folder, [
          ...["crowdin", "tm", "download", "--tm-id", memory, "--source-language", "en"],
          ...["-l", "fr", "--output", "memory.csv"],
        ]);
        expect((await folder.read("memory.csv")).toString()).toContain("Pay now,Payer");
      },
    );
  });

  // @journey dev.tms
  it("sends files to Smartling and gets their translations", async () => {
    const smartling = await createSmartlingForHl();
    const file = ["--project-id", smartling.projectId, "--file-uri", SOURCE, ...smartling.signIn];
    await inFolder(
      { [SOURCE]: json(APP), "lang/fr.json": json({ title: "Votre panier" }) },
      smartling.env,
      async (folder) => {
        await runHl(folder, ["smartling", "upload", "sources", ...file, "--file", SOURCE]);
        await runHl(folder, ["smartling", "download", "sources", ...file, "-o", "source.json"]);
        expect(await readJson(folder, "source.json")).toEqual(APP);

        // The translations the team already had go along, and come back.
        await runHl(folder, [
          ...["smartling", "upload", "translations", ...file, "-l", "fr-FR", "--published"],
          ...["--file", "lang/fr.json"],
        ]);
        const download = ["smartling", "download", "translations", ...file, "-l", "fr-FR"];
        await runHl(folder, [...download, "-o", "before.json"]);
        expect(await readJson(folder, "before.json")).toEqual({ title: "Votre panier" });

        await smartling.publish(
          SOURCE,
          "fr-FR",
          json({ title: "Panier", pay: { button: "Payer" } }),
        );
        // A file that is there stays as it is, unless the person says otherwise.
        await runHlRefused(folder, [...download, "-o", "lang/fr.json"], "already exists");
        await runHl(folder, [...download, "-o", "lang/fr.json", "--force"]);
        expect(await readJson(folder, "lang/fr.json")).toEqual({
          title: "Panier",
          pay: { button: "Payer" },
        });
      },
    );
  });

  // @journey dev.tms.libraries
  it("moves glossaries and memories of Smartling", async () => {
    const smartling = await createSmartlingForHl();
    const account = ["--account-uid", smartling.accountUid, ...smartling.signIn];
    const languages: [string, string] = ["en-US", "fr-FR"];
    await inFolder(
      {
        "terms.tbx": tbx("cart", "panier", languages),
        "memory.tmx": tmx("Pay now", "Payer", languages),
      },
      smartling.env,
      async (folder) => {
        const create = async (kind: string, args: string[]) =>
          JSON.parse(
            await runHl(folder, [
              ...["smartling", kind, "create", ...account, "--name", "Shop"],
              ...[...args, "--output", "json"],
            ]),
          );

        const { glossaryUid } = await create("glossary", ["-l", languages.join(",")]);
        const glossary = [...account, "--glossary-uid", glossaryUid];
        await runHl(folder, [
          "smartling",
          "glossary",
          "import",
          ...glossary,
          "--file",
          "terms.tbx",
        ]);
        await runHl(folder, [
          ...["smartling", "glossary", "download", ...glossary, "-o", "shop.tbx"],
          ...["--official", "--format", "tbx"],
        ]);
        expect((await folder.read("shop.tbx")).toString()).toMatch(/cart[^]*panier/);
        await runHl(folder, [
          ...["smartling", "glossary", "download", ...glossary, "-l", "fr-FR"],
          ...["-o", "shop.csv"],
        ]);
        expect((await folder.read("shop.csv")).toString()).toMatch(/cart.*panier/);

        const memory = await create("tm", ["--source-locale", "en-US"]);
        const tm = [...account, "--tm-uid", memory.translationMemoryUid];
        await runHl(folder, ["smartling", "tm", "import", ...tm, "--file", "memory.tmx"]);
        await runHl(folder, [
          ...["smartling", "tm", "download", ...tm, "--source-language", "en-US", "-l", "fr-FR"],
          ...["-o", "memory.csv"],
        ]);
        expect((await folder.read("memory.csv")).toString()).toContain("Pay now,Payer");
        expect(await runHl(folder, ["smartling", "tm", "list", ...account])).toContain("Shop");
      },
    );
  });

  // @journey dev.tms
  it("sends files to Phrase and gets their translations", async () => {
    const phrase = await createPhraseForHl();
    const params = { file_format: "nested_json" };
    const config = json({
      phrase: {
        project_id: phrase.projectId,
        ...params,
        push: { sources: [{ file: SOURCE, params: { ...params, locale_id: "en" } }] },
        pull: { targets: [{ file: "lang/<locale_code>.json", params }] },
      },
    });
    await inFolder({ ".phrase.yml": config, [SOURCE]: json(APP) }, phrase.env, async (folder) => {
      await runHl(folder, ["phrase", "push", "--wait"]);
      await phrase.translate("fr", { title: "Votre panier", "pay.button": "Payer" });
      await runHl(folder, ["phrase", "pull", "-l", "fr"]);
      expect(await readJson(folder, "lang/fr.json")).toEqual({
        title: "Votre panier",
        pay: { button: "Payer" },
      });

      // A text that people changed in Phrase stays, until the person sends theirs on purpose.
      await phrase.translate("en", { title: "Your basket" });
      const pullEnglish = ["phrase", "pull", "-l", "en", "--force"];
      await runHl(folder, ["phrase", "push", "--wait"]);
      await runHl(folder, pullEnglish);
      expect(await readJson(folder, SOURCE)).toMatchObject({ title: "Your basket" });
      await folder.write(SOURCE, json(APP));
      await runHl(folder, ["phrase", "push", "--wait", "--update-translations"]);
      await runHl(folder, pullEnglish);
      expect(await readJson(folder, SOURCE)).toEqual(APP);
    });
  });

  // @journey dev.tms.libraries
  it("moves branches, glossaries and memories of Phrase", async () => {
    const phrase = await createPhraseForHl();
    const project = ["--project-id", phrase.projectId];
    const branch = "feature/holiday";
    await inFolder(
      {
        [SOURCE]: json(APP),
        "terms.csv": "source_term,translation_locale,translated_term\ncart,fr,panier\n",
        "memory.tmx": tmx("Pay now", "Payer"),
      },
      phrase.env,
      async (folder) => {
        const push = [
          ...["phrase", "push", ...project, "--file", SOURCE, "--source-locale", "en"],
          ...["--format", "nested_json", "--wait"],
        ];
        const pull = ["phrase", "pull", ...project, "--format", "nested_json", "-l", "en,fr"];
        await runHl(folder, push);
        await runHl(folder, ["phrase", "branches", "create", ...project, "--name", branch]);
        await folder.write(SOURCE, json({ ...APP, holiday: "Happy holidays" }));
        await runHl(folder, [...push, "--branch", branch]);
        await phrase.translate("fr", { holiday: "Joyeuses fêtes" }, branch);
        await runHl(folder, [...pull, "--branch", branch, "-o", "branch/%locale%.json"]);
        expect(await readJson(folder, "branch/fr.json")).toEqual({ holiday: "Joyeuses fêtes" });
        // The project itself doesn't change.
        await runHl(folder, [...pull, "-o", "main/%locale%.json"]);
        expect(await readJson(folder, "main/en.json")).toEqual(APP);
        await runHl(folder, ["phrase", "branches", "delete", ...project, "--name", branch]);
        expect(await runHl(folder, ["phrase", "branches", "list", ...project])).not.toContain(
          branch,
        );

        const account = ["--account-id", phrase.accountId];
        const newGlossary = ["phrase", "glossary", "create", ...account, "--name", "Shop"];
        const [, glossaryId] = (await runHl(folder, newGlossary)).match(/id=(\S+)/)!;
        const glossary = [...account, "--glossary-id", glossaryId!];
        const upload = ["phrase", "glossary", "upload", ...glossary, "--input", "terms.csv"];
        await runHl(folder, upload);
        // Terms that are there are not added twice.
        await runHl(folder, upload);
        await runHl(folder, ["phrase", "glossary", "download", ...glossary, "-o", "shop.csv"]);
        const terms = (await folder.read("shop.csv")).toString().trim().split("\n");
        expect(terms).toHaveLength(2);
        expect(terms[1]).toMatch(/,cart,.*,fr,panier,/);

        const [, memoryId] = (
          await runHl(folder, [
            ...["phrase", "tm", "create", "--name", "Shop", "--source-language", "en"],
            ...["-l", "fr"],
          ])
        ).match(/id=(\S+)/)!;
        const tm = ["--tm-id", memoryId!];
        await runHl(folder, ["phrase", "tm", "upload", ...tm, "--input", "memory.tmx", "--wait"]);
        await runHl(folder, [
          ...["phrase", "tm", "download", ...tm, "--source-language", "en", "-l", "fr"],
          ...["-o", "shop-memory.csv"],
        ]);
        expect((await folder.read("shop-memory.csv")).toString()).toContain("Pay now,Payer");
      },
    );
  });

  // @journey dev.tms
  it("sends files to Lokalise and gets their translations", async () => {
    const lokalise = await createLokaliseForHl();
    const project = ["--project-id", lokalise.projectId];
    const texts = { title: "Your cart", pay: "Pay now" };
    await inFolder(
      { [SOURCE]: json(texts), "lang/de.json": json({ title: "Ihr Warenkorb" }) },
      lokalise.env,
      async (folder) => {
        await runHl(folder, [
          ...["lokalise", "upload", "sources", ...project, "--file", SOURCE],
          ...["--source-locale", "en", "--poll"],
        ]);
        await runHl(folder, [
          ...["lokalise", "upload", "translations", ...project, "--file", "lang/de.json"],
          ...["--target-locale", "de", "--poll"],
        ]);
        await lokalise.translate("en.json", "title", "Votre panier");
        await runHl(folder, [
          ...["lokalise", "download", "translations", ...project, "-l", "fr,de"],
          ...["--format", "json", "-o", "out/%locale%.json"],
        ]);
        expect(await readJson(folder, "out/fr.json")).toEqual({ title: "Votre panier" });
        expect(await readJson(folder, "out/de.json")).toEqual({ title: "Ihr Warenkorb" });
      },
    );
  });

  // @journey dev.tms.libraries
  it("moves branches and glossaries of Lokalise", async () => {
    const lokalise = await createLokaliseForHl();
    const project = ["--project-id", lokalise.projectId];
    const branch = "feature/holiday";
    await inFolder(
      {
        [SOURCE]: json({ title: "Your cart" }),
        "lang/fr.json": json({ title: "Panier de Noël" }),
        "terms.csv": "term,fr\ncart,panier\n",
      },
      lokalise.env,
      async (folder) => {
        const inBranch = [...project, "--branch", branch];
        const download = ["lokalise", "download", "translations", "-l", "fr", "--format", "json"];
        await runHl(folder, ["lokalise", "branches", "create", ...project, "--name", branch]);
        await runHl(folder, [
          ...["lokalise", "upload", "sources", ...inBranch, "--file", SOURCE],
          ...["--source-locale", "en", "--poll"],
        ]);
        await runHl(folder, [
          ...["lokalise", "upload", "translations", ...inBranch, "--file", "lang/fr.json"],
          ...["--target-locale", "fr", "--poll"],
        ]);
        await runHl(folder, [...download, ...inBranch, "-o", "branch.json"]);
        expect(await readJson(folder, "branch.json")).toEqual({ title: "Panier de Noël" });
        // The project itself doesn't change.
        expect(await runHl(folder, ["lokalise", "keys", "list", ...project])).not.toContain(
          "title",
        );
        await runHl(folder, ["lokalise", "branches", "delete", ...project, "--name", branch]);
        const branches = ["lokalise", "branches", "list", ...project];
        expect(await runHl(folder, branches)).not.toContain(branch);

        await runHl(folder, ["lokalise", "glossary", "upload", ...project, "--input", "terms.csv"]);
        await runHl(folder, ["lokalise", "glossary", "download", ...project, "-o", "shop.csv"]);
        expect((await folder.read("shop.csv")).toString()).toMatch(/cart.*panier/);
      },
    );
  });

  // @journey dev.tms.sync
  it("syncs strings with Lokalise and leaves the rest of each key alone", async () => {
    const items = { one: "{count} item", other: "{count} items" };
    const lokalise = await createLokaliseForHl([
      { name: "title", platform: "ios", plural: false, description: "The page's title" },
      { name: "items", platform: "ios", plural: true, translations: { en: { text: items } } },
    ]);
    const config = hlConfig({
      targets: ["fr"],
      files: [{ from: "lang/en-US.json", to: "lang/{{target}}.json" }],
      storage: { adapter: "lokalise", config: { projectID: lokalise.projectId } },
    });
    // The forms of a plural are one text here, as a pull writes them.
    const articles = { one: "{count} article", other: "{count} articles" };
    const french = JSON.stringify(articles);
    const local = {
      [CONFIG]: config,
      "lang/en-US.json": json({ title: "Your cart", pay: "Pay now", items: JSON.stringify(items) }),
      "lang/fr.json": json({ title: "Panier", pay: "Payer", items: french }),
    };
    await inFolder(local, lokalise.env, async (folder) => {
      await runHl(folder, ["sync", "push"]);
      const key = async (name: string) =>
        (await lokalise.keys()).find((candidate) => candidate.name === name);
      expect(await key("title")).toMatchObject({
        platform: "ios",
        translations: { fr: { text: "Panier" } },
      });
      // Lokalise keeps each form of a plural on its own.
      expect(await key("items")).toMatchObject({
        platform: "ios",
        translations: { fr: { text: articles } },
      });
      expect(await key("pay")).toMatchObject({ translations: { fr: { text: "Payer" } } });

      await lokalise.translate("", "title", "Votre panier");
      expect(await runHl(folder, ["sync", "pull"])).toContain("updates=1");
      expect(await readJson(folder, "lang/fr.json")).toEqual({
        title: "Votre panier",
        pay: "Payer",
        items: french,
      });
    });
  });

  // @journey dev.tms.others
  it("pushes strings to POEditor and pulls the translations", async () => {
    const poeditor = await createPoeditorForHl([
      { term: "help", translations: { fr: "Aide" } },
      { term: "title", translations: { fr: "Votre panier" } },
    ]);
    const config = hlConfig({
      targets: ["fr"],
      files: [{ from: "lang/en-US.json", to: "lang/{{target}}.json" }],
      storage: { adapter: "poeditor", config: { projectID: poeditor.projectId } },
    });
    const files = {
      [CONFIG]: config,
      "lang/en-US.json": json({ title: "Your cart", pay: "Pay now", help: "Help" }),
      "lang/fr.json": json({ title: "Panier", pay: "Payer" }),
    };
    const french = async () =>
      Object.fromEntries(
        (await poeditor.terms()).map(({ term, translations }) => [term, translations?.fr]),
      );
    await inFolder(files, poeditor.env, async (folder) => {
      const push = ["sync", "push"];
      expect(await runHl(folder, [...push, "--dry-run"])).toContain("creates=1");
      expect(await french()).toEqual({ help: "Aide", title: "Votre panier" });

      // The translation of the team at POEditor stays, unless the person says otherwise.
      await runHlRefused(folder, [...push, "--fail-on-conflict"], "conflicts detected: 1");
      await runHl(folder, push);
      expect(await french()).toEqual({ help: "Aide", title: "Votre panier", pay: "Payer" });

      // Pulling brings what the person doesn't have, and changes nothing that they do.
      expect(await runHl(folder, ["sync", "pull"])).toContain("creates=1 updates=0");
      expect(await readJson(folder, "lang/fr.json")).toEqual({
        title: "Panier",
        pay: "Payer",
        help: "Aide",
      });

      await runHl(folder, [...push, "--force-conflicts"]);
      expect(await french()).toEqual({ help: "Aide", title: "Panier", pay: "Payer" });
    });
  });

  // @journey dev.tms.others
  it("brings the changes of the team at POEditor back, and keeps the person's own", async () => {
    const poeditor = await createPoeditorForHl();
    const files = {
      [CONFIG]: hlConfig({
        targets: ["fr"],
        files: [{ from: "lang/en-US.json", to: "lang/{{target}}.json" }],
        storage: { adapter: "poeditor", config: { projectID: poeditor.projectId } },
      }),
      "lang/en-US.json": json({ title: "Your cart", pay: "Pay now" }),
      "lang/fr.json": json({ title: "Panier", pay: "Payer" }),
    };
    await inFolder(files, poeditor.env, async (folder) => {
      const pull = ["sync", "pull"];
      const french = () => readJson(folder, "lang/fr.json");
      await runHl(folder, ["sync", "push"]);

      await poeditor.translate("title", "Votre panier");
      expect(await runHl(folder, pull)).toContain("updates=1");
      expect(await french()).toEqual({ title: "Votre panier", pay: "Payer" });

      // The same string again, after a pull. An old text here doesn't replace the new one there.
      await poeditor.translate("title", "Mon panier");
      await runHlRefused(folder, ["sync", "push", "--fail-on-conflict"], "conflicts detected: 1");
      expect(await runHl(folder, pull)).toContain("updates=1");
      expect(await french()).toEqual({ title: "Mon panier", pay: "Payer" });

      // Both sides changed the string, so the person has to decide.
      await folder.write("lang/fr.json", json({ title: "Mon panier", pay: "Régler" }));
      await poeditor.translate("pay", "Payer maintenant");
      expect(await runHl(folder, pull)).toContain("updates=0");
      expect(await french()).toEqual({ title: "Mon panier", pay: "Régler" });
      await runHlRefused(folder, [...pull, "--fail-on-conflict"], "conflicts detected: 1");
    });
  });

  // @journey dev.tms.others
  it("sends strings to LILT and brings the work of its linguists back", async () => {
    const lilt = await createLiltForHl(["fr-FR", "de-DE"]);
    const files = {
      [CONFIG]: hlConfig({
        targets: ["fr", "de"],
        files: [{ from: "lang/{{source}}.json", to: "lang/{{target}}.json" }],
        storage: {
          adapter: "lilt",
          config: { projectIDs: lilt.projectIds, pollIntervalMs: 50 },
        },
      }),
      "lang/en-US.json": json({ help: "Need help? Write to {email}.", pay: "Pay <b>now</b> & go" }),
      "lang/fr.json": json({ help: "Besoin d'aide ? Écrivez à {email}.", pay: "Payer <b>ici</b>" }),
      "lang/de.json": json({ pay: "Jetzt <b>zahlen</b>" }),
    };
    await inFolder(files, lilt.env, async (folder) => {
      const push = ["sync", "push"];
      const pull = ["sync", "pull"];
      const french = () => readJson(folder, "lang/fr.json");
      expect(await runHl(folder, push)).toContain("creates=3");
      // The linguists see the source text, and nobody has confirmed the draft yet.
      const pay = {
        key: "pay",
        source: "Pay <b>now</b> & go",
        target: "Payer <b>ici</b>",
        confirmed: false,
      };
      expect(await lilt.documents("fr-FR")).toEqual([
        [expect.objectContaining({ key: "help" }), pay],
      ]);
      expect(await lilt.documents("de-DE")).toEqual([[{ ...pay, target: "Jetzt <b>zahlen</b>" }]]);

      await lilt.translate("fr-FR", { pay: "Payez <b>maintenant</b>" });
      expect(await runHl(folder, pull)).toContain("updates=1");
      expect(await french()).toEqual({
        help: "Besoin d'aide ? Écrivez à {email}.",
        pay: "Payez <b>maintenant</b>",
      });

      // A correction here changes the same string there, and a new string is a new document.
      await folder.write(
        "lang/en-US.json",
        json({ help: "Need help? Write to {email}.", pay: "Pay <b>now</b> & go", bye: "Bye" }),
      );
      await folder.write(
        "lang/fr.json",
        json({ ...(await french()), pay: "Réglez", bye: "Salut" }),
      );
      expect(await runHl(folder, push)).toContain("creates=1 updates=1");
      expect(await lilt.documents("fr-FR")).toEqual([
        [expect.objectContaining({ key: "help" }), { ...pay, target: "Réglez", confirmed: true }],
        [{ key: "bye", source: "Bye", target: "Salut", confirmed: false }],
      ]);
      expect(await runHl(folder, pull)).toContain("updates=0");
    });
  });

  // @journey dev.tms.others
  it.each([
    { name: "Weblate", tms: "weblate" },
    { name: "Tolgee", tms: "tolgee" },
    { name: "Transifex", tms: "transifex" },
    // The strings of these come from a source file, so sync can't add any.
    { name: "a JSON file at Transifex", tms: "transifex-file", hasAllStrings: true },
    { name: "a JSON file at Pontoon", tms: "pontoon", hasAllStrings: true },
  ] as const)("syncs the strings of $name", async ({ tms, ...rest }) => {
    const source = {
      "cart.title": "Your cart",
      items: "{count, plural, one {# item} other {# items}} left",
      help: "Help",
    };
    const helpOnly = [{ key: "help", source: "Help", translations: { fr: "Aide" } }];
    const all = Object.entries(source).map(([key, text]) => ({
      key,
      source: text,
      translations: (key === "help" ? { fr: "Aide" } : {}) as Record<string, string>,
    }));
    // The project writes Brazilian Portuguese in its own way.
    const project = await createStringTmsForHl(
      tms,
      ["fr", "pt_BR"],
      "hasAllStrings" in rest ? all : helpOnly,
    );
    const french = {
      "cart.title": "Panier",
      items: "Encore {count, plural, one {# article} other {# articles}}",
    };
    const files = {
      [CONFIG]: hlConfig({
        targets: ["fr", "pt-BR"],
        files: [{ from: "lang/{{source}}.json", to: "lang/{{target}}.json" }],
        storage: project.storage,
      }),
      "lang/en-US.json": json(source),
      "lang/fr.json": json(french),
      "lang/pt-BR.json": json({ "cart.title": "Carrinho" }),
    };
    await inFolder(files, project.env, async (folder) => {
      const push = ["sync", "push"];
      const pull = ["sync", "pull"];
      expect(await runHl(folder, push)).toContain("creates=3");
      expect(await project.strings()).toContainEqual({
        key: "cart.title",
        source: "Your cart",
        translations: { fr: "Panier", pt_BR: "Carrinho" },
      });

      // A pull brings what the person doesn't have, and leaves their way to write a plural.
      expect(await runHl(folder, pull)).toContain("creates=1 updates=0");
      expect(await readJson(folder, "lang/fr.json")).toEqual({ ...french, help: "Aide" });

      await project.translate("fr", { "cart.title": "Votre panier" });
      await runHlRefused(folder, [...push, "--fail-on-conflict"], "conflicts detected: 1");
      expect(await runHl(folder, pull)).toContain("creates=0 updates=1");
      expect(await readJson(folder, "lang/fr.json")).toEqual({
        ...french,
        help: "Aide",
        "cart.title": "Votre panier",
      });

      // A correction here reaches the TMS, and the other translations there stay.
      await folder.write(
        "lang/fr.json",
        json({ ...french, help: "Aide", "cart.title": "Mon panier" }),
      );
      expect(await runHl(folder, push)).toContain("creates=0 updates=1");
      const strings = await project.strings();
      expect(
        Object.fromEntries(strings.map(({ key, translations }) => [key, translations])),
      ).toMatchObject({
        "cart.title": { fr: "Mon panier", pt_BR: "Carrinho" },
        help: { fr: "Aide" },
      });
    });
  });
});
