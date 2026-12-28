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

import { relative, sep } from "node:path";

import { defineRule } from "@oxlint/plugins";

import { importVisitor } from "../imports.ts";

const SOURCE = "src/";
const PACKAGES = "src/packages/";

/** Starts with an "-ing" verb, such as `editing-markdown` or `linking`. */
const FEATURE_NAME = /^[a-z]+ing(-[a-z0-9]+)*$/;

/** App code that a package may use: the design system and small helpers, which import no app code. */
const FOUNDATION = [
  /^src\/components\/ui\//,
  /^src\/components\/unicorn-icon\//,
  /^src\/components\/workspace-list-header(\.messages)?$/,
  // Logos of the products we connect to.
  /^src\/components\/(integration-logo\/(integration-logo|simple-brand-icon)|issue-tracker\/issue-tracker-icon)$/,
  // Which regions and clusters the products we connect to have.
  /^src\/lib\/(braze|customer-io|iterable|storyblok)\/constants$/,
  /^src\/lib\/sanity\/auth-mode$/,
  /^src\/components\/settings\/(settings-(item|menu|section)|(use-)?text-setting)$/,
  // A command to copy, which uses only the design system.
  /^src\/components\/ai-elements\/snippet$/,
  /^src\/components\/role-icons\/role-icons$/,
  /^src\/components\/locale-menu\//,
  /^src\/components\/projects-menu\//,
  /^src\/components\/people-menu\//,
  /^src\/hooks\/use-(action|after-reload|bulk-run|changes-in-turn|edited-value|file-progress|hotkeys|is-mac|mobile|range-selection|removed-row|stable-set)$/,
  /^src\/lib\/primitives\//,
  // The `lang` of a text, and which languages need it larger.
  /^src\/lib\/i18n\/content-language$/,
  /^src\/lib\/markdown\/strip-markdown$/,
  // Reads and writes the rows of a CSV file.
  /^src\/lib\/csv\/(parse|serialize)-csv-rows$/,
  // What the cells of a file for a spreadsheet can be.
  /^src\/lib\/spreadsheet\/spreadsheet-file$/,
  // The agent's name in comments, and the icons that a field of a query can have.
  /^src\/lib\/projects\/issue-sheet\/(issue-comment-agent|issue-sheet-column-icons)$/,
  // Which columns of a query people can delete, by the same rules as the server.
  /^src\/lib\/projects\/issue-sheet\/issue-sheet-column-guards$/,
  // How a job fills strings before people translate, shared with the server.
  /^src\/lib\/projects\/pretranslation-policy$/,
  // Which folders and language file paths a content sync takes, by the same rules as the server.
  /^src\/lib\/agents\/content-sync\/content-sync-(paths|types)$/,
  // Which emoji the agent may put on a message, shared with the tool that offers them.
  /^src\/lib\/agent-contracts\/agent-reaction$/,
  // Which addresses from outside are safe to link to.
  /^src\/lib\/security\/safe-external-url$/,
  // The text of a message, also where there is no page around it.
  /^src\/lib\/app-i18n\/resolve-message$/,
  // What each role can do, by the same rules as the server.
  /^src\/lib\/members\/role-permission-matrix$/,
  // How a team's name becomes its short name.
  /^src\/lib\/teams\/team-slug$/,
  // Which events the activity log has, as the server sends them.
  /^src\/lib\/activity-log\/activity-log-contract$/,
  // What the steps of a job template consist of, by the same rules as the server.
  /^src\/lib\/projects\/job-templates\/job-template-(assignment-draft|types)$/,
  // Which changes a webhook can hear about, by the same rules as the server.
  /^src\/lib\/(outbound-webhooks\/webhook-event-types|(job|content)-change-events\/(job|content)-change-events-contract)$/,
  // What an automation consists of: its form, skills, suggestions and models, by the same rules as
  // the server.
  /^src\/lib\/agents\/workspace-automation-(skill-form|skills|suggestions|types|view-model)$/,
  // Which TMS a project id comes from.
  /^src\/lib\/providers\/jobs\/tms-provider-resource-id$/,
  // Readable names of AI models and time zones.
  /^src\/lib\/(models\/format-model-name|agents\/automation-time-zones)$/,
  // How a repository's translations can run by themselves, by the same rules as the server.
  /^src\/lib\/agents\/github\/github-repository-automation-settings$/,
  /^src\/components\/automation\/automation-time-zone-select$/,
  // The kinds of files Google Drive has.
  /^src\/lib\/google-drive\/constants$/,
  // The names of the light and dark theme.
  /^src\/components\/theme-toggle\/theme-toggle\.messages$/,
  // Whether the text of an uploaded file has been read, which imports no app code.
  /^src\/lib\/projects\/files\/source-file-ingest-state$/,
  // What the short code of a project, such as WEB in WEB-12, can be.
  /^src\/lib\/projects\/issue-identifier\/project-issue-identifier$/,
  // What the settings of a file can be: import filters and the rules that split strings.
  /^src\/lib\/projects\/files\/source-file-import-settings-schema$/,
  /^src\/lib\/i18n\/srx\/srx-(document|template-samples)$/,
  // What a file with translations says about itself, read in the browser.
  /^src\/lib\/projects\/files\/bilingual-file-inspection$/,
  // What a translation import may replace, and how it went.
  /^src\/lib\/projects\/files\/translation-file-import-state-schema$/,
  // The locales of a pseudo-translation, which import no app code.
  /^src\/lib\/projects\/files\/pseudo-translation$/,
  // Which locales there are, and their names.
  /^src\/lib\/i18n\/locales$/,
  // What counts as a dictionary word, by the same rules as go-svc.
  /^src\/lib\/spellcheck-dictionary\/(accepted-words|normalize-word)$/,
  // What a glossary term can be: its status, part of speech, gender and type.
  /^src\/lib\/glossary\/glossary-term-properties$/,
  // Which placeholders two texts of an entry share, and what changed between two texts.
  /^src\/lib\/translation\/(adapt-memory-translation|compare-memory-placeholders)$/,
  // The files a translation memory can be imported from or made from, and the name a file suggests.
  /^src\/lib\/memory\/(interchange-formats|decode-import-file|align-files)$/,
  // The name of the team every workspace starts with.
  /^src\/lib\/teams\/default-workspace-team-constants$/,
  // Which term names a glossary concept, by the same rules as the server.
  /^src\/lib\/glossary\/glossary-primary-term$/,
  // Names of languages, days and how long ago something was, which the design system uses too.
  /^src\/lib\/i18n\/(locale-display-names\.messages|unicorn-words)$/,
  // The placeholder syntax of a file and how to find placeholders, which import no app code.
  /^src\/lib\/i18n\/(message-format|interpolation-placeholders|placeholder-patterns)$/,
  // The states of reading an uploaded file.
  /^src\/lib\/projects\/files\/source-file-ingest-state$/,
  // What an edit of an image, its text and a video consists of, shared with the server.
  /^src\/lib\/projects\/files\/(image-edit|image-text-layers|video-refinements)$/,
  // The extra parts of an assistant's message, such as a question with options, as the server sends them.
  /^src\/lib\/agent-contracts\/inbox-chat-message$/,
  // The path that stands for every file in the content editor, which the server knows too.
  /^src\/lib\/projects\/content-editor-all-files$/,
  // Which format a file has, by its name.
  /^src\/lib\/translation\/file-formats$/,
  // How close a memory match is, by the same rules as the server.
  /^src\/lib\/translation\/memory-match-score$/,
  // What a string's preview shows: a captured page, a video's captions or an animation.
  /^src\/lib\/visual-context\/(html-preview-(bundle|captures|document|layout|text)|preview-bundle-manifest|video-captions)$/,
  /^src\/lib\/translation\/lottie\/lottie-document$/,
  // What the string list can be filtered, sorted and downloaded by, shared with the server.
  /^src\/lib\/projects\/content-editor\/(content-editor-advanced-queue-filter|content-editor-filtered-export|queue-filter-schema)$/,
  /^src\/lib\/projects\/translations\/(translated-by-qualifier|translation-origin-rule)$/,
  // How long a text is, which tags are allowed and which links are safe, by the same rules as go-svc.
  /^src\/lib\/(qa\/count-runes|projects\/content-editor\/label-id|security\/safe-external-url)$/,
  // Which locale an app gets from a release, by the same rules as our SDKs, and where our CDN is.
  /^src\/lib\/ota\/(default-base-url|export-path|locale-delivery)$/,
  // What a workflow consists of, which steps there are and how a graph is changed and checked, by
  // the same rules as the server.
  /^src\/lib\/visual-workflows\/(schema|catalog|editor|validation|fixtures|preview)\//,
  /^src\/lib\/visual-workflows\/(visual-workflow-(run-)?types|dispatch\/source-path-filter|runtime\/(bindings|limits|snapshots|mock-executor|node-options))$/,
  // Who may not review a task and the models of each provider, by the
  // same rules as the server.
  /^src\/lib\/projects\/jobs\/different-reviewer$/,
  /^src\/lib\/providers\/shared\/(catalog|model-preferences)$/,
  /^src\/components\/model-picker\/engine-note$/,
  // The drawing surface of a canvas, which uses only the design system.
  /^src\/components\/ai-elements\/(canvas|controls|panel|toolbar)$/,
  // What a history of changes consists of.
  /^src\/lib\/undo-stack\/(undo-stack|use-undo-(stack|shortcuts))$/,
  /^src\/lib\/time-zone\/(calendar-day|due-urgency|format-timestamp)$/,
];

/** npm packages that fetch or navigate, which is the app's job. */
const APP_LIBRARIES = /^(next|@tanstack\/react-query|hono)(\/|$)/;

/** Names that say nothing about what is inside. */
const VAGUE_AREAS = new Set([
  "common",
  "components",
  "features",
  "helpers",
  "misc",
  "shared",
  "utils",
]);

/**
 * Splits a path in src/packages into its area, such as `jobs`, the package's name with the area in
 * front, such as `jobs/tracking-jobs`, and the path inside the package.
 */
function packagePath(path: string) {
  if (!path.startsWith(PACKAGES)) return null;
  const [area = "", feature = "", ...inside] = path.slice(PACKAGES.length).split("/");
  return { area, feature, name: `${area}/${feature}`, inside };
}

export default defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "Keep the features in src/packages separate from the app and from each other.",
    },
    schema: [
      {
        type: "object",
        properties: {
          // The private files that each older file may keep importing, by its path from `root`.
          allowed: {
            type: "object",
            additionalProperties: { type: "array", items: { type: "string" } },
          },
          root: { type: "string" },
        },
        additionalProperties: false,
      },
    ],
    defaultOptions: [{}],
  },
  create(context) {
    const options = context.options[0] as
      | { allowed?: Record<string, string[]>; root?: string }
      | undefined;
    const root = options?.root ?? context.cwd;
    const path = relative(root, context.filename).split(sep).join("/");
    if (!path.startsWith(SOURCE)) return {};

    const own = packagePath(path);
    const allowed = new Set(options?.allowed?.[path]);
    const unused = new Set(allowed);

    /** What is wrong with importing this file or npm package here, or null. */
    function problem(imported: string) {
      const target = packagePath(imported);
      if (target) {
        if (target.name === own?.name || target.inside.length < 2) return null;
        return `${target.inside[0]} is private to ${target.name}. Import a file at the top of ${PACKAGES}${target.name} instead.`;
      }
      if (!own) return null;
      if (imported.startsWith(SOURCE)) {
        if (FOUNDATION.some((pattern) => pattern.test(imported))) return null;
        return "A package can only use its own files, other packages, the design system and src/lib/primitives. Let the app pass this in as a prop.";
      }
      if (!APP_LIBRARIES.test(imported)) return null;
      return "A package doesn't fetch or navigate. Let the app pass this in as a prop.";
    }

    return {
      Program(node) {
        // A file straight in src/packages belongs to no package.
        if (!own || !own.feature) return;
        if (own.inside.length === 0 || FEATURE_NAME.test(own.area) || VAGUE_AREAS.has(own.area)) {
          context.report({
            node,
            message: `Put a package in the folder of its area, named after what it is about, such as ${PACKAGES}jobs/tracking-jobs.`,
          });
          return;
        }
        const folders = own.inside.slice(0, -1);
        const badName = [own.feature, ...folders.filter((name) => name !== "store")].find(
          (name) => !FEATURE_NAME.test(name),
        );
        if (badName) {
          context.report({
            node,
            message: `Name the folder ${badName} after what people do in it, starting with an "-ing" verb, such as linking.`,
          });
        }
        if (folders.length > 1) {
          context.report({
            node,
            message: `${folders.join("/")} is too deep. A package has one level of folders. Move this up, or make it a package.`,
          });
        }
      },
      ...importVisitor(context.filename, root, (imported, node) => {
        const message = problem(imported);
        if (!message) return;
        unused.delete(imported);
        if (!allowed.has(imported)) context.report({ node, message });
      }),
      "Program:exit"() {
        for (const imported of unused) {
          context.report({
            loc: { line: 1, column: 0 },
            message: `This file no longer needs ${imported}. Remove it from oxlint-plugin/package-imports.json.`,
          });
        }
      },
    };
  },
});
