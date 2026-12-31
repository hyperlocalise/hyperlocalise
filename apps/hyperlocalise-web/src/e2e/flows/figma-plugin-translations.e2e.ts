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

import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";

import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  provisionWorkspaceMember,
  useE2eBrowser,
} from "../fixtures/browser";
import { aiRequestsWithText } from "../helpers/ai-provider-fixture";
import {
  approveTranslation,
  editorRow,
  openContentEditor,
  openRow,
  pluralField,
  SAVED,
  saveDraft,
  typeTranslation,
} from "../helpers/content-editor-fixture";
import { figmaPlugin, signInPlugin } from "../helpers/design-plugins";
import { openFigmaPlugin } from "../helpers/figma-plugin";
import { readFileStrings, readVisibleSourceTexts } from "../helpers/file-settings";
import {
  type NativeProjectFixture,
  provisionNativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { createTeam, localIds, moveToTeam, setProjectTeam } from "../helpers/library-fixture";
import { changeMemberRole, openMembersPage } from "../helpers/members";
import { waitForImport } from "../helpers/project-files";
import { BACKGROUND_WORK } from "../helpers/public-api";
import {
  askFigma,
  CHARACTER_WIDTH,
  FigmaFile,
  type FigmaPage,
  figmaPage,
  FigmaVariable,
  FigmaVariableCollection,
} from "../plugins/figma-app";

type Plugin = ReturnType<typeof openFigmaPlugin>;

const TEST_TIMEOUT_MS = 240_000;

/** An admin signed in to the plugin, with a project. */
async function provisionPlugin(targetLocales = ["fr-FR"]) {
  const page = getE2ePage();
  await page.context().clearCookies();
  const admin = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(admin, "Figma E2E", { targetLocales });
  const { accessToken } = await signInPlugin(page, figmaPlugin);
  return { page, admin, project, accessToken };
}

/** Uploads a page of the design and waits for its strings. Returns the file's path. */
async function uploadPage(
  plugin: Plugin,
  project: NativeProjectFixture,
  page: FigmaPage,
  options?: Parameters<Plugin["upload"]>[1],
) {
  const { sourcePath } = await plugin.upload(page, options);
  await vi.waitFor(async () => {
    expect((await readVisibleSourceTexts(project.projectId, sourcePath)).length).toBeGreaterThan(0);
  }, BACKGROUND_WORK);
  return sourcePath;
}

/** Translates an uploaded page with AI and waits for the result. */
async function translatePage(plugin: Plugin, page: Pick<FigmaPage, "id">, locales = ["fr-FR"]) {
  const jobId = await plugin.translate(page, locales);
  await vi.waitFor(async () => {
    expect((await plugin.readJob(jobId)).status).not.toMatch(/^(queued|running)$/);
  }, BACKGROUND_WORK);
  return plugin.readJob(jobId);
}

/** A file's strings by their source text. */
async function readStrings(projectId: string, sourcePath: string, locale?: string) {
  const strings = Object.values(await readFileStrings(projectId, sourcePath, locale));
  return Object.fromEntries(
    strings.map(({ sourceText, context, text, status }) => [sourceText, { context, text, status }]),
  );
}

/** The translation of each source text of a file. */
async function readTexts(projectId: string, sourcePath: string, locale?: string) {
  const strings = await readStrings(projectId, sourcePath, locale);
  return Object.fromEntries(
    Object.entries(strings).map(([source, { text, status }]) => [source, { text, status }]),
  );
}

describe("Translating designs with the Figma plugin", () => {
  useE2eBrowser();

  // @journey connect.figma
  it(
    "sends two pages, and brings approved translations back onto the design",
    async () => {
      const { page, project, accessToken } = await provisionPlugin();
      const checkout = figmaPage("Checkout", {
        Cart: { Title: "Your cart", "Pay button": "Pay now", Price: "$12.00" },
      });
      const profile = figmaPage("Profile", { Header: { Name: "Your profile" } });
      const file = new FigmaFile("Mobile app", [checkout, profile]);
      const plugin = openFigmaPlugin(file, { accessToken }, project.projectId);

      const checkoutPath = await uploadPage(plugin, project, checkout);
      const profilePath = await uploadPage(plugin, project, profile);
      expect(checkoutPath).toMatch(/^figma\/files\/mobile-app-\w{8}\/checkout-.+\.json$/);
      expect(profilePath).not.toBe(checkoutPath);
      expect(await readStrings(project.projectId, checkoutPath)).toEqual({
        "Your cart": { context: "Checkout › Cart › Title", text: null, status: null },
        "Pay now": { context: "Checkout › Cart › Pay button", text: null, status: null },
      });
      expect(await readStrings(project.projectId, profilePath)).toEqual({
        "Your profile": { context: "Profile › Header › Name", text: null, status: null },
      });
      expect(await plugin.statuses([checkout, profile], "fr-FR")).toEqual(["missing", "missing"]);

      const job = await translatePage(plugin, checkout);
      expect(job.lastError).toBeNull();
      const [checkoutStatus, profileStatus] = await plugin.statuses([checkout, profile], "fr-FR");
      expect(checkoutStatus).toBe("waiting_for_review");
      expect(profileStatus).toBe("missing");

      await openContentEditor(page, project, checkoutPath);
      await approveTranslation(editorRow(page, "Pay now"));
      await vi.waitFor(async () => {
        const strings = await readStrings(project.projectId, checkoutPath);
        expect(strings["Pay now"]).toMatchObject({ text: "[fr-FR] Pay now", status: "approved" });
      }, SAVED);

      // Onto a copy first: the original stays as it was.
      const copy = await plugin.apply(checkout, "fr-FR", "copy");
      expect(copy.name).toBe("Checkout — fr-FR");
      expect(copy.texts()).toEqual(["[fr-FR] Your cart", "[fr-FR] Pay now", "$12.00"]);
      expect(checkout.texts()).toEqual(["Your cart", "Pay now", "$12.00"]);
      expect(await plugin.canUpload(checkout)).toBe(true);

      // Then onto the page itself. Anyone who opens the file now must not upload it as English.
      await plugin.apply(checkout, "fr-FR");
      expect(checkout.texts()).toEqual(["[fr-FR] Your cart", "[fr-FR] Pay now", "$12.00"]);
      expect(await plugin.canUpload(checkout)).toBe(false);
      expect(await plugin.canUpload(profile)).toBe(true);

      await plugin.apply(checkout, "en-US");
      expect(checkout.texts()).toEqual(["Your cart", "Pay now", "$12.00"]);
      expect(await plugin.canUpload(checkout)).toBe(true);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.figma
  it(
    "translates only what an upload added, and keeps a changed text for a reviewer",
    async () => {
      const { page, project, accessToken } = await provisionPlugin();
      const home = figmaPage("Home", { Hero: { Title: "Welcome back", Button: "Sign out" } });
      const file = new FigmaFile("Website", [home]);
      const plugin = openFigmaPlugin(file, { accessToken }, project.projectId);
      const sourcePath = await uploadPage(plugin, project, home);
      await translatePage(plugin, home);

      // A copied layer has the first one's key. With a text of its own, it is a string of its own.
      const button = home.layer("Sign out");
      const copied = button.clone();
      copied.characters = "Sign in";
      button.parent!.appendChild(copied);
      home.layer("Welcome back").characters = "Good morning";
      await waitForImport(project.projectId, sourcePath, undefined, async () => {
        await plugin.upload(home);
      });
      expect(await readTexts(project.projectId, sourcePath)).toEqual({
        "Good morning": { text: "[fr-FR] Welcome back", status: "needs_review" },
        "Sign out": { text: "[fr-FR] Sign out", status: "needs_review" },
        "Sign in": { text: null, status: null },
      });

      const before = (await aiRequestsWithText("Sign in")).length;
      const { lastError } = await translatePage(plugin, home);
      expect(lastError).toBeNull();
      expect((await aiRequestsWithText("Sign in")).length).toBeGreaterThan(before);
      expect(await readTexts(project.projectId, sourcePath)).toEqual({
        "Good morning": { text: "[fr-FR] Welcome back", status: "needs_review" },
        "Sign out": { text: "[fr-FR] Sign out", status: "needs_review" },
        "Sign in": { text: "[fr-FR] Sign in", status: "needs_review" },
      });

      await openContentEditor(page, project, sourcePath);
      const changed = editorRow(page, "Good morning");
      await typeTranslation(page, changed, "Bonjour");
      await approveTranslation(changed);
      await vi.waitFor(async () => {
        const texts = await readTexts(project.projectId, sourcePath);
        expect(texts["Good morning"]).toEqual({ text: "Bonjour", status: "approved" });
      }, SAVED);
      const copy = await plugin.apply(home, "fr-FR", "copy");
      expect(copy.texts()).toEqual(["Bonjour", "[fr-FR] Sign out", "[fr-FR] Sign in"]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.figma
  it(
    "goes on after the file and the page get new names",
    async () => {
      const { page, project, accessToken } = await provisionPlugin();
      const home = figmaPage("Home", { Hero: { Title: "Welcome back", Button: "Sign out" } });
      const file = new FigmaFile("Website", [home]);
      const plugin = openFigmaPlugin(file, { accessToken }, project.projectId);
      const firstPath = await uploadPage(plugin, project, home);
      await translatePage(plugin, home);

      home.name = "Start";
      file.root.name = "Website 2027";
      home.layer("Sign out").characters = "Sign out";
      const secondPath = await uploadPage(plugin, project, home);
      expect(secondPath).toMatch(/^figma\/files\/website-2027-\w{8}\/start-.+\.json$/);
      expect(secondPath).not.toBe(firstPath);

      // The unchanged text keeps its translation. The changed one has none yet.
      const early = await plugin.apply(home, "fr-FR", "copy");
      expect(early.texts()).toEqual(["[fr-FR] Welcome back", "Sign out"]);

      // A person translates the new file, without a job from the plugin.
      await openContentEditor(page, project, secondPath);
      const row = editorRow(page, "Sign out");
      await typeTranslation(page, row, "Se déconnecter");
      await approveTranslation(row);
      await vi.waitFor(async () => {
        const texts = await readTexts(project.projectId, secondPath);
        expect(texts["Sign out"]).toEqual({ text: "Se déconnecter", status: "approved" });
      }, SAVED);
      const copy = await plugin.apply(home, "fr-FR", "copy");
      expect(copy.name).toBe("Start — fr-FR");
      expect(copy.texts()).toEqual(["[fr-FR] Welcome back", "Se déconnecter"]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.figma
  it(
    "stores identical texts once when asked, and fills every layer with the translation",
    async () => {
      const { project, accessToken } = await provisionPlugin();
      const forms = figmaPage("Forms", {
        Login: { Title: "Log in", Send: "Submit" },
        Contact: { Title: "Contact us", Send: "Submit" },
      });
      const plugin = openFigmaPlugin(
        new FigmaFile("Forms", [forms]),
        { accessToken },
        project.projectId,
      );
      const sourcePath = await uploadPage(plugin, project, forms);
      const texts = async () =>
        (await readVisibleSourceTexts(project.projectId, sourcePath)).sort();
      expect(await texts()).toEqual(["Contact us", "Log in", "Submit", "Submit"]);
      await translatePage(plugin, forms);

      await waitForImport(project.projectId, sourcePath, undefined, async () => {
        const { segmentCount } = await plugin.upload(forms, {
          mergeDuplicates: true,
          labels: ["forms"],
          maxLengthPercent: 150,
        });
        expect(segmentCount).toBe(3);
      });
      expect(await texts()).toEqual(["Contact us", "Log in", "Submit"]);
      const submit = Object.values(await readFileStrings(project.projectId, sourcePath)).find(
        (string) => string.sourceText === "Submit" && !string.isHidden,
      );
      // The string that stays keeps its translation. Nine characters are 150 percent of six.
      expect(submit).toMatchObject({ text: "[fr-FR] Submit", maxLength: 9 });

      const copy = await plugin.apply(forms, "fr-FR", "copy");
      expect(copy.texts()).toEqual([
        "[fr-FR] Log in",
        "[fr-FR] Submit",
        "[fr-FR] Contact us",
        "[fr-FR] Submit",
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.figma
  it(
    "gives translators every plural form, and keeps emoji and right-to-left text whole",
    async () => {
      const { page, project, accessToken } = await provisionPlugin(["pl-PL"]);
      const cart = figmaPage("Cart", {
        Bag: {
          Count: "3 items",
          Greeting: "Hi 👋🏽",
          Arabic: "مرحبا بكم",
          Address: "Line 1\nLine 2",
        },
      });
      const file = new FigmaFile("Shop", [cart]);
      await askFigma(
        file,
        {
          type: "plural-set",
          nodeId: cart.layer("3 items").id,
          forms: { variable: "count", one: "# item", other: "# items" },
        },
        "plural-saved",
      );
      const plugin = openFigmaPlugin(file, { accessToken }, project.projectId);
      const sourcePath = await uploadPage(plugin, project, cart);
      const plural = "{count, plural, one {# item} other {# items}}";
      expect((await readVisibleSourceTexts(project.projectId, sourcePath)).sort()).toEqual(
        // Apply finds a text again without its line breaks, so they are stored as spaces.
        [plural, "Hi 👋🏽", "مرحبا بكم", "Line 1 Line 2"].sort(),
      );

      await openContentEditor(page, project, sourcePath, undefined, "pl-PL");
      const polish = {
        one: "# element",
        few: "# elementy",
        many: "# elementów",
        other: "# elementu",
      };
      const row = editorRow(page, "items");
      await openRow(row);
      for (const [form, text] of Object.entries(polish)) {
        await pluralField(row, form).fill(text);
      }
      await approveTranslation(row);
      await vi.waitFor(async () => {
        const texts = await readTexts(project.projectId, sourcePath, "pl-PL");
        expect(texts[plural]).toEqual({
          text: "{count, plural, one {# element} few {# elementy} many {# elementów} other {# elementu}}",
          status: "approved",
        });
      }, SAVED);
      for (const [source, target] of [
        ["Hi", "Cześć 👋🏽"],
        ["مرحبا", "‏مرحبا‎ Witamy"],
      ] as const) {
        const other = editorRow(page, source);
        await typeTranslation(page, other, target);
        await approveTranslation(other);
        await vi.waitFor(async () => {
          const texts = Object.values(await readTexts(project.projectId, sourcePath, "pl-PL"));
          expect(texts).toContainEqual({ text: target, status: "approved" });
        }, SAVED);
      }

      // The design shows the form for a sample number. A text without a translation stays.
      const copy = await plugin.apply(cart, "pl-PL", "copy", { count: "3" });
      expect(copy.texts()).toEqual(["3 elementy", "Cześć 👋🏽", "‏مرحبا‎ Witamy", "Line 1 Line 2"]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.figma
  it(
    "refuses a deleted project, and source text from someone who is now a translator",
    async () => {
      const { page, admin, project } = await provisionPlugin();
      const manager = await provisionWorkspaceMember(admin, "localization_manager");
      await page.context().clearCookies();
      const { accessToken } = await signInPlugin(page, figmaPlugin, manager);
      const home = figmaPage("Home", { Hero: { Title: "Welcome back" } });
      const plugin = openFigmaPlugin(
        new FigmaFile("Website", [home]),
        { accessToken },
        project.projectId,
      );
      const sourcePath = await uploadPage(plugin, project, home);
      await translatePage(plugin, home);

      await page.context().clearCookies();
      await loginAsIdentity(page, admin);
      await openMembersPage(page, admin);
      await changeMemberRole(page, manager.email, "translator");
      // A translator opens only the projects of their own teams.
      const teamId = await createTeam(project.organizationId, "Design");
      await setProjectTeam(project.projectId, teamId);
      await moveToTeam((await localIds(manager)).userId, teamId);
      home.layer("Welcome back").characters = "Good morning";
      await expect(plugin.upload(home)).rejects.toMatchObject({ code: "source_upload_forbidden" });
      await expect(plugin.uploadAndTranslate(home, ["fr-FR"])).rejects.toMatchObject({
        code: "source_upload_forbidden",
      });
      expect(await readVisibleSourceTexts(project.projectId, sourcePath)).toEqual(["Welcome back"]);
      // A translator can still bring translations into the design.
      home.layer("Good morning").characters = "Welcome back";
      const copy = await plugin.apply(home, "fr-FR", "copy");
      expect(copy.texts()).toEqual(["[fr-FR] Welcome back"]);

      // A project of a team the translator is not in is as good as gone, and so is a deleted one.
      await setProjectTeam(project.projectId, await createTeam(project.organizationId, "Closed"));
      await expect(plugin.apply(home, "fr-FR")).rejects.toMatchObject({
        code: "figma_project_not_found",
      });
      await db.delete(schema.projects).where(eq(schema.projects.id, project.projectId));
      await expect(plugin.upload(home)).rejects.toMatchObject({ code: "source_upload_forbidden" });
      await expect(plugin.statuses([home], "fr-FR")).rejects.toMatchObject({
        code: "figma_project_not_found",
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.figma.variables
  it(
    "translates a collection of variables, and writes each language into a mode of its own",
    async () => {
      const locales = ["fr-FR", "de-DE"];
      const { page, project, accessToken } = await provisionPlugin(locales);
      const title = new FigmaVariable("cart/title", "Your cart", "Above the list of items");
      const pay = new FigmaVariable("cart/pay", "Pay now");
      const copy = new FigmaVariableCollection("Copy", "English", [
        title,
        pay,
        // Nothing to translate: a number, an empty text, and one that repeats another variable.
        new FigmaVariable("cart/columns", 2),
        new FigmaVariable("cart/note", ""),
        new FigmaVariable("cart/heading", { type: "VARIABLE_ALIAS", id: title.id }),
      ]);
      // A designer has made a mode for French, and writes the language in another way.
      copy.addMode("fr_FR");
      copy.modeLimit = 2;
      const file = new FigmaFile("Mobile app", [figmaPage("Checkout", {})]);
      file.variableCollections.push(
        copy,
        new FigmaVariableCollection("Spacing", "Default", [new FigmaVariable("small", 4)]),
        new FigmaVariableCollection("Library", "Default", [new FigmaVariable("ok", "OK")], true),
      );
      const english = copy.valuesIn("English");
      const plugin = openFigmaPlugin(file, { accessToken }, project.projectId);
      expect(await plugin.listVariables()).toEqual([
        {
          id: copy.id,
          name: "Copy",
          defaultModeName: "English",
          modeNames: ["fr_FR"],
          stringCount: 2,
        },
      ]);

      const { sourcePath } = await plugin.sendVariables(copy);
      const untranslated = { text: null, status: null };
      await vi.waitFor(async () => {
        expect(await readStrings(project.projectId, sourcePath)).toEqual({
          "Your cart": {
            context: "Variable Copy / cart/title — Above the list of items",
            ...untranslated,
          },
          "Pay now": { context: "Variable Copy / cart/pay", ...untranslated },
        });
      }, BACKGROUND_WORK);

      // Without translations, no mode is added and none is changed.
      expect(await plugin.syncVariables(copy, locales)).toEqual({
        modesCreated: [],
        modesUpdated: [],
        valuesWritten: 0,
        skippedLocales: locales.map((locale) => ({ locale, reason: "no_translations" })),
      });
      expect(copy.valuesIn("fr_FR")).toEqual(english);

      expect((await translatePage(plugin, copy, locales)).lastError).toBeNull();
      await openContentEditor(page, project, sourcePath);
      const row = editorRow(page, "Pay now");
      await typeTranslation(page, row, "Payer");
      await approveTranslation(row);
      await vi.waitFor(async () => {
        expect(await readTexts(project.projectId, sourcePath)).toMatchObject({
          "Pay now": { text: "Payer", status: "approved" },
        });
      }, SAVED);

      // The plan has no room for a third mode, so German has to wait.
      expect(await plugin.syncVariables(copy, locales)).toEqual({
        modesCreated: [],
        modesUpdated: ["fr-FR"],
        valuesWritten: 2,
        skippedLocales: [{ locale: "de-DE", reason: "mode_limit" }],
      });
      const french = { ...english, "cart/title": "[fr-FR] Your cart", "cart/pay": "Payer" };
      expect(copy.valuesIn("fr_FR")).toEqual(french);

      copy.modeLimit = 4;
      expect(await plugin.syncVariables(copy, locales)).toEqual({
        modesCreated: ["de-DE"],
        modesUpdated: ["fr-FR"],
        valuesWritten: 4,
        skippedLocales: [],
      });
      expect(copy.modes.map(({ name }) => name)).toEqual(["English", "fr_FR", "de-DE"]);
      expect(copy.valuesIn("de-DE")).toEqual({
        ...english,
        "cart/title": "[de-DE] Your cart",
        "cart/pay": "[de-DE] Pay now",
      });
      // The translations never touch the source text.
      expect(copy.valuesIn("fr_FR")).toEqual(french);
      expect(copy.valuesIn("English")).toEqual(english);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.figma > connect.figma.check
  it(
    "says for each language how far the chosen pages are",
    async () => {
      const { page, project, accessToken } = await provisionPlugin(["fr-FR", "de-DE"]);
      const checkout = figmaPage("Checkout", { Cart: { "Pay button": "Pay now" } });
      const profile = figmaPage("Profile", { Header: { Name: "Your profile" } });
      const pages = [checkout, profile];
      const plugin = openFigmaPlugin(
        new FigmaFile("Mobile app", pages),
        { accessToken },
        project.projectId,
      );
      const notStarted = { "fr-FR": "Not started", "de-DE": "Not started" };
      expect(await plugin.languages(pages)).toEqual({ "en-US": "Not uploaded", ...notStarted });

      const checkoutPath = await uploadPage(plugin, project, checkout);
      expect(await plugin.languages(pages)).toEqual({
        "en-US": "Uploaded on 1 of 2 pages",
        ...notStarted,
      });
      expect((await translatePage(plugin, checkout)).lastError).toBeNull();
      const profilePath = await uploadPage(plugin, project, profile);
      expect(await plugin.languages(pages)).toEqual({
        ...notStarted,
        "en-US": "Uploaded",
        "fr-FR": "Ready on 1 of 2 pages",
      });

      // A person translates the other page in the editor, without a job from the plugin.
      await openContentEditor(page, project, profilePath);
      const name = editorRow(page, "Your profile");
      await saveDraft(page, name, "Votre profil");
      const french = async (chosen: FigmaPage[]) => (await plugin.languages(chosen))["fr-FR"];
      await vi.waitFor(async () => {
        expect(await plugin.languages(pages)).toEqual({
          "en-US": "Uploaded",
          "fr-FR": "Ready · not reviewed",
          "de-DE": "Not started",
        });
      }, SAVED);

      // Only an approval makes a page ready, whether AI or a person wrote its text.
      await approveTranslation(name);
      await vi.waitFor(async () => expect(await french([profile])).toBe("Ready"), SAVED);
      expect(await french([checkout])).toBe("Ready · not reviewed");
      await openContentEditor(page, project, checkoutPath);
      await approveTranslation(editorRow(page, "Pay now"));
      await vi.waitFor(async () => expect(await french(pages)).toBe("Ready"), SAVED);

      // A string the next upload adds has no translation yet.
      const added = checkout.layer("Pay now").clone();
      added.characters = "Cancel";
      checkout.layer("Pay now").parent!.appendChild(added);
      await waitForImport(project.projectId, checkoutPath, undefined, async () => {
        await plugin.upload(checkout);
      });
      expect(await french([checkout])).toBe("Partly translated");
      expect(await plugin.languages([checkout])).toMatchObject({ "de-DE": "Not started" });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.figma > connect.figma.check
  it("tries longer text on a copy of a page, and names the layers it no longer fits", async () => {
    const checkout = figmaPage("Checkout", {
      Cart: { Title: "Your cart", Pay: "Pay now", Cancel: "Cancel", Total: "$12.00" },
    });
    const texts = checkout.texts();
    // The title grows with its text. The two buttons do not: 9 letters fit in one, 12 in the other.
    checkout.layer("Pay now").width = 9 * CHARACTER_WIDTH;
    checkout.layer("Cancel").width = 12 * CHARACTER_WIDTH;
    const file = new FigmaFile("Mobile app", [checkout]);
    // It is all done in Figma, so it needs no project and no translation.
    const plugin = openFigmaPlugin(file, { accessToken: "none" }, "none");

    const longer = await plugin.pseudoLocalize(checkout);
    expect(longer.copy.name).toBe("Checkout — Pseudo");
    // A third longer, accented and in brackets, so that cut or untranslated text shows.
    expect(longer.copy.texts().slice(0, 3)).toEqual([
      "[Ýóóúúŕ çááŕţ]",
      "[Þáááý ñóóŵ]",
      "[Çáááñçééļ]",
    ]);
    expect(longer.tooLong).toEqual(["Pay"]);
    expect(checkout.texts()).toEqual(texts);

    // Trying again with other settings writes onto the same copy.
    const longest = await plugin.pseudoLocalize(checkout, {
      expansionPercent: 100,
      accents: false,
      brackets: false,
    });
    expect(longest.copy.id).toBe(longer.copy.id);
    expect(longest.copy.layers()[2]!.characters).toHaveLength(12);
    expect(longest.tooLong).toEqual(["Pay"]);
    const twice = await plugin.pseudoLocalize(checkout, { expansionPercent: 100 });
    expect(twice.tooLong).toEqual(["Pay", "Cancel"]);
    expect(file.pages()).toHaveLength(2);
    expect(checkout.texts()).toEqual(texts);
  });
});
