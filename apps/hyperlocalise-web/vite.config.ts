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
import path from "node:path";
import { fileURLToPath } from "node:url";

import { config as loadDotenv } from "dotenv";
import { defineConfig } from "vite-plus";
import type { DummyRuleMap } from "vite-plus/lint";

import packageImports from "./oxlint-plugin/package-imports.json" with { type: "json" };
import pageImports from "./oxlint-plugin/page-imports.json" with { type: "json" };
import { readRawHtmlCounts } from "./oxlint-plugin/raw-html-counts";

const rootDir = path.dirname(fileURLToPath(import.meta.url));

loadDotenv({ path: path.join(rootDir, ".env") });
if (process.env.CI === "true") {
  loadDotenv({ path: path.join(rootDir, "ci/vitest-defaults.env") });
}

// Keep in sync with eslint-plugin-formatjs `configs.strict`. Do not import the
// plugin here: Storybook loads this Vite config, and the plugin pulls
// `@unicode/unicode-17.0.0` (tens of thousands of files) that CI installs often
// omit. `jsPlugins` still loads it when `vp lint` runs.
const formatjsStrictRules: DummyRuleMap = {
  "formatjs/no-offset": "error",
  "formatjs/enforce-default-message": ["error", "literal"],
  "formatjs/enforce-description": ["error", "literal"],
  "formatjs/enforce-placeholders": "error",
  "formatjs/no-emoji": "error",
  "formatjs/no-multiple-whitespaces": "error",
  "formatjs/no-multiple-plurals": "error",
  "formatjs/no-complex-selectors": ["error", { limit: 20 }],
  "formatjs/no-useless-message": "error",
  "formatjs/prefer-pound-in-plural": "error",
  "formatjs/no-missing-icu-plural-one-placeholders": "error",
  "formatjs/enforce-id": ["error", { idInterpolationPattern: "[sha512:contenthash:base64:10]" }],
  "formatjs/enforce-plural-rules": ["error", { one: true, other: true }],
  "formatjs/no-literal-string-in-jsx": [
    "error",
    { props: { include: [["*", "{label,placeholder,title}"]] } },
  ],
  "formatjs/blocklist-elements": [
    "error",
    [
      "selectordinal",
      {
        type: "select",
        allow: { variable: "gender", options: ["male", "female", "other"] },
      },
    ],
  ],
  "formatjs/prefer-full-sentence": "error",
};

const formatjsRulesOff = Object.fromEntries(
  Object.keys(formatjsStrictRules).map((rule) => [rule, "off" as const]),
);

// Locale catalogs stay as committed. Do not list locales here — a new
// `_posts/<locale>` or `lang/<locale>.json` must not fail `vp check`.
const localeCatalogIgnorePatterns = ["_posts/**", "lang/*.json"] as const;

const isCi = process.env.CI === "true";

// Accessibility rules that fail the check.
const accessibilityRules: DummyRuleMap = {
  "jsx-a11y/alt-text": "error",
  "jsx-a11y/anchor-ambiguous-text": "error",
  "jsx-a11y/anchor-is-valid": "error",
  "jsx-a11y/aria-activedescendant-has-tabindex": "error",
  "jsx-a11y/aria-props": "error",
  "jsx-a11y/aria-proptypes": "error",
  // Our own components take a `role` prop that is not an ARIA role.
  "jsx-a11y/aria-role": ["error", { ignoreNonDOM: true }],
  "jsx-a11y/aria-unsupported-elements": "error",
  "jsx-a11y/autocomplete-valid": "error",
  "jsx-a11y/click-events-have-key-events": "error",
  "jsx-a11y/heading-has-content": "error",
  "jsx-a11y/html-has-lang": "error",
  "jsx-a11y/iframe-has-title": "error",
  "jsx-a11y/img-redundant-alt": "error",
  "jsx-a11y/lang": "error",
  "jsx-a11y/mouse-events-have-key-events": "error",
  "jsx-a11y/no-access-key": "error",
  "jsx-a11y/no-aria-hidden-on-focusable": "error",
  "jsx-a11y/no-distracting-elements": "error",
  "jsx-a11y/no-interactive-element-to-noninteractive-role": "error",
  "jsx-a11y/role-has-required-aria-props": "error",
  "jsx-a11y/scope": "error",
  "jsx-a11y/tabindex-no-positive": "error",
};

// On by default with the react plugin, which we only use for its two hook rules. These would only warn.
const reactRulesOff: DummyRuleMap = {
  "react/globals": "off",
  "react/immutability": "off",
  "react/incompatible-library": "off",
  "react/jsx-key": "off",
  "react/preserve-manual-memoization": "off",
  "react/purity": "off",
  "react/refs": "off",
  "react/set-state-in-effect": "off",
  "react/static-components": "off",
  "react/use-memo": "off",
};

// On by default with the jsx-a11y plugin. We don't follow these yet, so they would only warn.
const accessibilityRulesOff: DummyRuleMap = {
  "jsx-a11y/anchor-has-content": "off",
  "jsx-a11y/control-has-associated-label": "off",
  "jsx-a11y/interactive-supports-focus": "off",
  "jsx-a11y/label-has-associated-control": "off",
  "jsx-a11y/media-has-caption": "off",
  "jsx-a11y/no-autofocus": "off",
  "jsx-a11y/no-noninteractive-element-interactions": "off",
  "jsx-a11y/no-noninteractive-element-to-interactive-role": "off",
  "jsx-a11y/no-noninteractive-tabindex": "off",
  "jsx-a11y/no-redundant-roles": "off",
  "jsx-a11y/no-static-element-interactions": "off",
  "jsx-a11y/prefer-tag-over-role": "off",
  "jsx-a11y/role-supports-aria-props": "off",
};

export default defineConfig({
  cacheDir: ".cache/vite",
  fmt: {
    ignorePatterns: [
      "drizzle/**",
      "pnpm-*.yaml",
      "public/mockServiceWorker.js",
      // Generated by `make proto` from proto/; CI checks it matches the schema.
      "src/lib/billing/gen/**",
      "src/lib/harmonia/gen/**",
      // Recorded from released clients, and never changed.
      "src/lib/harmonia/recorded-queues/**",
      // Written by scripts/generate-pipes-widget-css.ts; a test checks it is up to date.
      "src/components/pipes-widget/pipes-widget.generated.css",
      ...localeCatalogIgnorePatterns,
    ],
  },
  lint: {
    // Match tsconfig exclude: browser e2e is local-only (vite.e2e.config.ts).
    ignorePatterns: [
      "drizzle/**",
      "pnpm-*.yaml",
      "public/mockServiceWorker.js",
      // Generated by `make proto` from proto/; CI checks it matches the schema.
      "src/lib/billing/gen/**",
      "src/lib/harmonia/gen/**",
      "src/e2e/**",
      ...localeCatalogIgnorePatterns,
    ],
    options: { typeAware: true, typeCheck: true, reportUnusedDisableDirectives: "error" },
    // Setting `plugins` replaces the defaults, so unicorn, typescript and oxc are listed again.
    plugins: ["unicorn", "typescript", "oxc", "jsx-a11y", "react", "import"],
    jsPlugins: ["eslint-plugin-formatjs", "./oxlint-plugin/index.ts"],
    rules: {
      ...formatjsStrictRules,
      ...accessibilityRules,
      ...accessibilityRulesOff,
      ...reactRulesOff,
      "eslint/no-alert": "error",
      "import/no-cycle": "error",
      "react/exhaustive-deps": "error",
      "react/rules-of-hooks": "error",
      "typescript/ban-ts-comment": "error",
      "typescript/no-explicit-any": "error",
      // `hyperlocalise/no-hard-coded-text` does this without flagging separators such as " · ".
      "formatjs/no-literal-string-in-jsx": "off",
      "hyperlocalise/no-hard-coded-text": [
        "error",
        // The same in every language. "Acme" is the brand in the visual editor's sample page,
        // and "octocat" and "hubot" are example GitHub names.
        { allow: ["Acme", "HTTPS", "TXT", "UTC", "hubot", "main", "octocat"] },
      ],
      // Pages use shared code, never the other way round. Older files keep the imports they had.
      "hyperlocalise/no-page-imports": ["error", { allowed: pageImports, root: rootDir }],
      // A feature in src/packages gets its data from the app, and keeps its folders to itself.
      "hyperlocalise/package-boundaries": ["error", { allowed: packageImports, root: rootDir }],
      // Older files keep the raw tags they had. scripts/lower-raw-html-counts.ts sets the variable
      // to have every one of them reported.
      "hyperlocalise/no-raw-html": [
        "error",
        {
          counts: process.env.RAW_HTML_REPORT_ALL ? {} : readRawHtmlCounts(rootDir),
          root: rootDir,
        },
      ],
      "hyperlocalise/failure-message-opening": "error",
      "hyperlocalise/one-name": "error",
      "hyperlocalise/no-em-dash-copy": "error",
      "hyperlocalise/no-name-without-role": "error",
      "hyperlocalise/no-native-title-tooltip": "error",
      "hyperlocalise/no-outset-state-indicators": "error",
      "hyperlocalise/no-sparkles-icon": "error",
      "hyperlocalise/no-success-toast": "error",
      "hyperlocalise/dialog-shape": "error",
      "hyperlocalise/file-kind-icon": "error",
      "hyperlocalise/own-pages-same-tab": "error",
      "hyperlocalise/person-avatar": "error",
      "hyperlocalise/view-only-fields": "error",
      "hyperlocalise/one-choice-control": "error",
      "hyperlocalise/icon-size": "error",
      "hyperlocalise/one-icon-per-meaning": "error",
      "hyperlocalise/require-centered-scroll-gutter": "error",
      "hyperlocalise/require-field-name": "error",
      "hyperlocalise/require-format-locale": "error",
      "hyperlocalise/require-icon-button-name": "error",
      "hyperlocalise/message-text-chips": "error",
      "hyperlocalise/require-language-cue": "error",
      "hyperlocalise/require-plural": "error",
      "hyperlocalise/require-text-language": "error",
      "hyperlocalise/require-title-role": "error",
      "hyperlocalise/title-pairs": "error",
      "hyperlocalise/spacing-steps": "error",
      "hyperlocalise/group-spacing": "error",
      "hyperlocalise/no-nested-cards": "error",
      "hyperlocalise/no-hand-made-history": "error",
      "hyperlocalise/no-hand-made-list-table": "error",
      "hyperlocalise/no-loading-words": "error",
      "hyperlocalise/no-hand-made-reorder": "error",
      "hyperlocalise/no-hand-made-scroll-list": "error",
      "hyperlocalise/no-hand-made-selection-bar": "error",
      "hyperlocalise/no-hand-made-side-panel": "error",
      "hyperlocalise/no-hover-only": "error",
      "hyperlocalise/no-wide-fixed-width": "error",
      "hyperlocalise/start-end-classes": "error",
      "hyperlocalise/table-phone-layout": "error",
      "hyperlocalise/no-hand-typed-dash": "error",
      "hyperlocalise/one-changed-text": "error",
      "hyperlocalise/ai-button-cost": "error",
      "hyperlocalise/one-chart-look": "error",
      "hyperlocalise/one-date-look": "error",
      "hyperlocalise/one-nothing-found": "error",
      "hyperlocalise/one-optional-mark": "error",
      "hyperlocalise/one-search-mark": "error",
      "hyperlocalise/one-unicorn": "error",
      "hyperlocalise/status-badge": "error",
      "hyperlocalise/motion-tokens": "error",
      "hyperlocalise/no-break-all": "error",
      "hyperlocalise/no-faded-content": "error",
      "hyperlocalise/semantic-colors": "error",
      "hyperlocalise/small-text": "error",
      // Two people on one string: nobody's work is replaced without them knowing.
      "hyperlocalise/save-states-its-base": "error",
      "hyperlocalise/translation-field-presence": "error",
    },
    overrides: [
      {
        // Marks with a meaning of their own: a glossary term, a word that a check names, and how a
        // TM match differs.
        files: [
          "src/components/ui/search-match.tsx",
          "src/packages/content-editor/explaining-translations/how-translated.tsx",
          "src/packages/content-editor/reusing-translations/tm-differences.tsx",
          "src/packages/qa/**",
          "src/packages/strings/showing-messages/message-preview.tsx",
          "src/packages/strings/showing-messages/over-limit-mark.tsx",
          "**/*.{stories,test,browser}.{ts,tsx}",
        ],
        rules: { "hyperlocalise/one-search-mark": "off" },
      },
      {
        // The shared sentences.
        files: ["src/components/ui/nothing-found.messages.ts"],
        rules: { "hyperlocalise/one-nothing-found": "off" },
      },
      {
        // The shared word.
        files: ["src/components/ui/optional-mark.messages.ts"],
        rules: { "hyperlocalise/one-optional-mark": "off" },
      },
      {
        // The shared functions, and pages, emails and checks that write dates their own way.
        files: [
          "src/lib/time-zone/**",
          "**/*.{stories,test,browser,fixture}.{ts,tsx}",
          "**/(marketing)/**",
          "src/components/marketing/**",
          "src/components/emails/**",
          "src/e2e/**",
        ],
        rules: { "hyperlocalise/one-date-look": "off" },
      },
      {
        files: ["**/*.test.{ts,tsx}"],
        rules: { "hyperlocalise/start-end-classes": "off" },
      },
      {
        // Sample uploads, and the drawings laid side by side.
        files: ["**/*.{stories,test,fixture}.{ts,tsx}"],
        rules: { "hyperlocalise/one-unicorn": "off" },
      },
      {
        files: [
          "**/*.{stories,test,browser,fixture}.{ts,tsx}",
          ".storybook/**",
          "oxlint-plugin/**",
          // Pages with their own look.
          "**/(marketing)/**",
          "src/components/marketing/**",
          // Emails have a fixed width, because mail apps don't know breakpoints.
          "src/components/emails/**",
        ],
        rules: {
          "hyperlocalise/no-hand-made-side-panel": "off",
          "hyperlocalise/no-hover-only": "off",
          "hyperlocalise/own-pages-same-tab": "off",
          "hyperlocalise/no-wide-fixed-width": "off",
          "hyperlocalise/no-hand-made-list-table": "off",
          "hyperlocalise/table-phone-layout": "off",
        },
      },
      {
        files: [
          // These slide over the page by themselves, at a width of their own.
          "src/packages/automations/asking-the-assistant/assistant-layout.tsx",
          "src/packages/content-editor/editing-text-files/document-editor-pane.tsx",
          "src/packages/workflows/editing-workflows/editor-panel.tsx",
          // It isn't shown on small screens.
          "src/components/content-editor/visual-editor/content-editor-visual-editor-detail-panel.tsx",
          // A section of the page, a card in the corner, and pages that are loading.
          "src/packages/dictionaries/editing-dictionaries/dictionary-projects-panel.tsx",
          "src/components/app-shell/update-announcer/update-announcer.tsx",
          "src/packages/queries/answering-queries/issue-detail-skeleton.tsx",
          "src/app/**/inbox/_components/inbox-page-view.tsx",
        ],
        rules: { "hyperlocalise/no-hand-made-side-panel": "off" },
      },
      {
        files: [
          // Small tables in dialogs and on settings pages.
          "src/packages/ai/setting-default-models/language-models.tsx",
          "src/packages/glossaries/tracking-glossary-changes/glossary-compare-versions-dialog.tsx",
          "src/packages/projects/sharing-projects/project-access-people-section.tsx",
          "src/packages/releases/delivering-languages/*.tsx",
          "src/packages/reports/pricing-work/manage-rates-sheet.tsx",
          // Steps of an import or a check, where every row waits for an answer.
          "src/packages/glossaries/exchanging-terms/**",
          "src/packages/memories/aligning-files/correcting-pairs/aligned-pairs.tsx",
          "src/packages/memories/reviewing-imports/**",
          "src/packages/qa/checking-samples/sample-strings.tsx",
          // Reports, to read from top to bottom.
          "src/packages/reports/reporting-on-tasks/task-report.tsx",
          "src/packages/ux-audits/checking-markets/reading-results/report-problems.tsx",
          // Hyperlab's own lists.
          "src/packages/hyperlab/showing-pages/table.tsx",
        ],
        rules: { "hyperlocalise/no-hand-made-list-table": "off" },
      },
      {
        // The parts that know their own way to fit a phone.
        files: ["src/components/ui/**", "**/*-story-decorators.tsx"],
        rules: {
          "hyperlocalise/no-hand-made-side-panel": "off",
          "hyperlocalise/no-hover-only": "off",
          "hyperlocalise/no-wide-fixed-width": "off",
          "hyperlocalise/no-hand-made-list-table": "off",
          "hyperlocalise/table-phone-layout": "off",
        },
      },
      {
        files: [
          // Tests and stories raise a toast to look at the toast.
          "**/*.{stories,test,browser}.{ts,tsx}",
        ],
        rules: { "hyperlocalise/no-success-toast": "off" },
      },
      {
        files: [
          "src/components/ui/selection-bar.messages.ts",
          // Selecting is a mode of the editor's own toolbar.
          "src/packages/content-editor/changing-selected-strings/**",
          "src/components/content-editor/shared/content-editor.messages.ts",
          // Counts inside pickers, where there are no rows to act on.
          "**/automations/_components/**",
          "src/packages/automations/choosing-content/**",
          "src/packages/workflows/choosing-source-files/**",
        ],
        rules: { "hyperlocalise/no-hand-made-selection-bar": "off" },
      },
      {
        files: ["src/components/ui/sortable-list*"],
        rules: { "hyperlocalise/no-hand-made-reorder": "off" },
      },
      {
        files: ["**/*.stories.ts", "**/*.stories.tsx", "**/*.test.ts", "**/*.test.tsx"],
        rules: {
          ...formatjsRulesOff,
          "hyperlocalise/save-states-its-base": "off",
          "hyperlocalise/translation-field-presence": "off",
        },
      },
      {
        files: [
          "**/*.{stories,test,browser,fixture}.{ts,tsx}",
          // The component itself, and the dash between two date fields.
          "src/components/ui/no-value.tsx",
          "src/components/ui/date-input.tsx",
          // Dashes by their HTML name, and the rules about dashes.
          "src/lib/projects/files/html-copy-source.ts",
          "oxlint-plugin/**",
          "src/e2e/**",
          "**/evals/**",
          // Pages with their own look.
          "**/(marketing)/**",
          "src/components/marketing/**",
        ],
        rules: { "hyperlocalise/no-hand-typed-dash": "off" },
      },
      {
        files: [
          "**/*.{stories,test,browser,fixture}.{ts,tsx}",
          // The charts themselves.
          "src/components/ui/**",
          // A picture's zoom, and a drawing of a customer's own page.
          "src/packages/content-editor/editing-images/image-canvas.tsx",
          "src/components/content-editor/visual-editor/content-editor-visual-editor-preview.tsx",
          // Pages with their own look, and emails and share images, which can't use the components.
          "**/(marketing)/**",
          "src/components/marketing/**",
          "src/emails/**",
          "src/lib/og/**",
        ],
        rules: { "hyperlocalise/one-chart-look": "off" },
      },
      {
        // Nobody reads these in the app, and tests need text as people write it.
        files: ["**/*.{stories,test,browser,fixture}.{ts,tsx}", "**/evals/**"],
        rules: { "hyperlocalise/no-em-dash-copy": "off" },
      },
      {
        // The end-to-end tests look for text by its message.
        files: ["src/e2e/**"],
        rules: { "hyperlocalise/package-boundaries": "off" },
      },
      {
        // `next/link` waits for the click before it loads a page and its data.
        files: ["src/app/*/(authenticated)/org/**/*.tsx"],
        rules: {
          "no-restricted-imports": [
            "error",
            {
              paths: [
                {
                  name: "next/link",
                  message:
                    "Use OrgNavLink from @/components/app-shell/org-nav-link. It loads the page and its data once someone points at the link.",
                },
              ],
            },
          ],
        },
      },
      {
        files: ["src/app/*/(authenticated)/org/**/*.{stories,test,fixture}.tsx"],
        rules: { "no-restricted-imports": "off" },
      },
      {
        // Tests, stories and sample data may borrow a page's sample data.
        files: ["**/*.{stories,test,fixture}.{ts,tsx}", "**/*-msw-handlers.ts", "src/test/**"],
        rules: { "hyperlocalise/no-page-imports": "off" },
      },
      {
        files: [
          "**/*.{stories,test,browser,fixture}.{ts,tsx}",
          ".storybook/**",
          // The components' focus ring sits outside them by design.
          "src/components/ui/**",
          // Pages with their own look.
          "**/(marketing)/**",
          "src/components/marketing/**",
        ],
        rules: { "hyperlocalise/no-outset-state-indicators": "off" },
      },
      {
        files: [
          "**/*.{stories,test,fixture}.{ts,tsx}",
          // The shared parts themselves.
          "src/components/ui/**",
          // Pages with their own look.
          "**/(marketing)/**",
          "src/components/marketing/**",
        ],
        rules: { "hyperlocalise/dialog-shape": "off", "hyperlocalise/person-avatar": "off" },
      },
      {
        files: [
          // Icons people pick for themselves, saved by name.
          "src/packages/projects/choosing-project-icons/**",
          "src/packages/queries/customizing-columns/**",
          // Pages with their own look.
          "**/(marketing)/**",
          "src/components/marketing/**",
        ],
        rules: {
          "hyperlocalise/file-kind-icon": "off",
          "hyperlocalise/icon-size": "off",
          "hyperlocalise/one-icon-per-meaning": "off",
        },
      },
      {
        files: [
          "**/*.{stories,test,browser,fixture}.{ts,tsx}",
          // The component itself, and the helpers behind it.
          "src/components/ui/language.tsx",
          // Text for agents, APIs and logs, which has no flags.
          "src/agents/**",
          "src/api/**",
          "src/lib/**",
          "src/e2e/**",
          "**/evals/**",
          // Pages with their own look, and emails.
          "**/(marketing)/**",
          "src/components/marketing/**",
          "src/emails/**",
        ],
        rules: {
          "hyperlocalise/require-language-cue": "off",
          "hyperlocalise/require-text-language": "off",
        },
      },
      {
        files: [
          "**/*.{stories,test,browser,fixture}.{ts,tsx}",
          // Passages of a Markdown document, whose syntax has a look of its own.
          "src/packages/documents/editing-documents/**",
          // Pages with their own look.
          "**/(marketing)/**",
          "src/components/marketing/**",
        ],
        rules: { "hyperlocalise/message-text-chips": "off" },
      },
      {
        files: [
          // Not classes: code that reads a customer's site, and the rules themselves.
          "src/lib/localisation-audit/**",
          "oxlint-plugin/**",
          "**/*.test.ts",
        ],
        rules: {
          "hyperlocalise/motion-tokens": "off",
          "hyperlocalise/no-break-all": "off",
          "hyperlocalise/no-faded-content": "off",
          "hyperlocalise/semantic-colors": "off",
          "hyperlocalise/small-text": "off",
        },
      },
      {
        files: [
          // Small drawings of a layout or a chart, not parts of the page.
          "src/components/app-shell/update-announcer/**",
          "src/packages/content-editor/arranging-panels/{docking-compass,layout-thumbnail}.tsx",
          "src/packages/content-editor/choosing-row-size/compact-rows-prompt.tsx",
          "src/packages/hyperlab/splitting-traffic/allocation-bar.tsx",
        ],
        rules: { "hyperlocalise/semantic-colors": "off" },
      },
      {
        files: [
          // A made-up customer's page, with colors of its own.
          "src/components/content-editor/visual-editor/content-editor-visual-editor-preview.tsx",
        ],
        rules: {
          "hyperlocalise/semantic-colors": "off",
          "hyperlocalise/small-text": "off",
        },
      },
      {
        // Tables point at each other's columns, inside functions that run later.
        files: ["src/lib/database/schema/**"],
        rules: { "import/no-cycle": "off" },
      },
      {
        // Stories use hooks in `render`, and tests and scripts have helpers named like hooks.
        files: ["**/*.stories.tsx", "**/*.test.ts", "**/*.test.tsx", "scripts/**"],
        rules: { "react/rules-of-hooks": "off" },
      },
      {
        // Stories keep the rule, because the accessibility check runs on them.
        files: ["**/*.{test,browser}.tsx"],
        rules: { "hyperlocalise/require-field-name": "off" },
      },
      {
        files: [
          "**/*.{stories,test,browser,fixture}.tsx",
          ".storybook/**",
          // English on purpose: marketing and legal pages, emails and share images.
          "**/(marketing)/**",
          "src/components/marketing/**",
          "src/emails/**",
          "src/lib/og/**",
          // Replaces the root layout, so there are no translations to read.
          "src/app/global-error.tsx",
        ],
        rules: { "hyperlocalise/no-hard-coded-text": "off" },
      },
      {
        files: [
          "**/*.{stories,test,browser,fixture}.tsx",
          ".storybook/**",
          // The components themselves.
          "src/components/ui/**",
          // Pages with their own look, and emails and share images, which can't use the components.
          "**/(marketing)/**",
          "src/components/marketing/**",
          "src/emails/**",
          "src/lib/og/**",
          // Replaces the root layout, so it can't rely on the app's styles.
          "src/app/global-error.tsx",
        ],
        rules: {
          "hyperlocalise/no-raw-html": "off",
          "hyperlocalise/require-title-role": "off",
          "hyperlocalise/title-pairs": "off",
          "hyperlocalise/spacing-steps": "off",
          "hyperlocalise/group-spacing": "off",
          "hyperlocalise/no-nested-cards": "off",
          "hyperlocalise/no-hand-made-scroll-list": "off",
          "hyperlocalise/one-changed-text": "off",
          "hyperlocalise/motion-tokens": "off",
          "hyperlocalise/no-break-all": "off",
          "hyperlocalise/no-faded-content": "off",
          "hyperlocalise/semantic-colors": "off",
          "hyperlocalise/small-text": "off",
          "hyperlocalise/status-badge": "off",
        },
      },
    ],
  },
  test: {
    environment: "node",
    silent: "passed-only",
    pool: "threads",
    reporters: isCi ? ["dot", "github-actions"] : ["default"],
    // Files in a worker share one module graph. setup-module-mocks resets
    // modules that depend on vi.mock targets so mocks do not leak between files.
    // https://vitest.dev/guide/improving-performance#test-isolation
    isolate: false,
    setupFiles: ["./src/test/setup-module-mocks.ts", "./src/test/setup-dom.ts"],
    // Every test file loads src/test, so a change there must run the whole suite,
    // including on PRs (`vp test --changed`). The first three are Vitest's defaults.
    forceRerunTriggers: [
      "**/package.json/**",
      "**/vitest.config.*/**",
      "**/vite.config.*/**",
      "**/src/test/**",
    ],
    include: ["src/**/*.test.{ts,tsx}", "scripts/**/*.test.ts", "oxlint-plugin/**/*.test.ts"],
    exclude: ["src/e2e/**"],
    deps: {
      optimizer: {
        ssr: {
          enabled: true,
          include: [
            "drizzle-orm",
            "drizzle-orm/node-postgres",
            // The schema mixes `sql` from the package root with builders from
            // `drizzle-orm/pg-core`. Every drizzle specifier must resolve to
            // the same bundled copy: two instances break drizzle's `is()`
            // identity checks and crash schema evaluation with
            // `SyntaxError: "undefined" is not valid JSON`.
            "drizzle-orm/pg-core",
            "hono",
            // `hono/route` reads the matched routes through a symbol from Hono's internals. Bundle
            // it with `hono` so both share one copy of that symbol.
            "hono/route",
            "pg",
            "react",
            "react-dom",
            "react-intl",
            "zod",
          ],
        },
        client: {
          enabled: true,
          include: [
            "@testing-library/jest-dom",
            "@testing-library/react",
            "react",
            "react-dom",
            "react-intl",
          ],
        },
      },
    },
    environmentOptions: {
      happyDOM: {
        settings: {
          disableCSSFileLoading: true,
          disableJavaScriptFileLoading: true,
          navigation: {
            disableChildFrameNavigation: true,
            disableChildPageNavigation: true,
          },
        },
      },
    },
    server: {
      deps: {
        inline: ["@workos-inc/authkit-nextjs"],
      },
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(rootDir, "src"),
      // Every catalog, in node and jsdom tests alike (see `imports` in package.json).
      "#app-i18n/catalogs": path.resolve(rootDir, "src/lib/app-i18n/catalogs.server.ts"),
      "next/cache": path.resolve(rootDir, "node_modules/next/cache.js"),
      "next/headers": path.resolve(rootDir, "node_modules/next/headers.js"),
      "next/navigation": path.resolve(rootDir, "node_modules/next/navigation.js"),
      // AuthKit 4.3+ imports `server-only` at module scope; stub it for Vitest.
      "server-only": path.resolve(rootDir, "src/test/mocks/server-only.ts"),
    },
  },
});
