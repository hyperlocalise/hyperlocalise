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
import type {
  MatrixFeatureId,
  MatrixGroupId,
  MatrixPlatformId,
  MatrixSupport,
  MatrixVoiceRole,
  PlatformCell,
} from "./compare-matrix-data";

/**
 * Every other step of a localisation team's work that we compared, in the order of the work. Steps
 * that others do better are in here too, with `us` set: a comparison without them isn't one.
 */
export const journeyFeatures = [
  {
    id: "regex",
    group: "filters",
    docsPath: "platform/cat#filter-the-queue",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/20889691339164",
      },
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/regular-expressions.html",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-studio-2022-980998/applying-the-advanced-display-filter-521182",
      },
    },
  },
  {
    id: "wordsleft",
    group: "filters",
    docsPath: "platform/cat#filter-the-queue",
    cells: { crowdin: { support: "yes", sourceUrl: "https://support.crowdin.com/online-editor/" } },
  },
  {
    id: "repeats",
    group: "filters",
    docsPath: "platform/cat#filter-the-queue",
    cells: {
      phrase: {
        support: "partial",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709720416796",
      },
      crowdin: { support: "yes", sourceUrl: "https://support.crowdin.com/online-editor/" },
      memoq: {
        support: "yes",
        sourceUrl:
          "https://docs.memoq.com/current/en/Workspace/create-view-filtering-and-sorting.html",
      },
    },
  },
  {
    id: "matchfilter",
    group: "filters",
    docsPath: "platform/cat#filter-the-queue",
    cells: {
      phrase: {
        support: "partial",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709720416796",
      },
      memoq: {
        support: "yes",
        sourceUrl:
          "https://docs.memoq.com/current/en/Workspace/create-view-filtering-and-sorting.html",
      },
    },
  },
  {
    id: "writerfilter",
    group: "filters",
    docsPath: "platform/cat#who-wrote-a-translation",
    cells: {
      crowdin: {
        support: "partial",
        sourceUrl: "https://support.crowdin.com/enterprise/online-editor/",
      },
    },
  },
  {
    id: "commentfilter",
    group: "filters",
    docsPath: "platform/cat#filter-the-queue",
    cells: {
      crowdin: { support: "partial", sourceUrl: "https://support.crowdin.com/online-editor/" },
      memoq: {
        support: "yes",
        sourceUrl:
          "https://docs.memoq.com/current/en/webNext-help/memoQeditor-advanced-filters.html",
      },
    },
  },
  {
    id: "tagfilter",
    group: "filters",
    docsPath: "platform/cat#filter-the-queue",
    cells: {
      memoq: {
        support: "yes",
        sourceUrl:
          "https://docs.memoq.com/current/en/Workspace/create-view-filtering-and-sorting.html",
      },
    },
  },
  { id: "numberfilter", group: "filters", docsPath: "platform/cat#filter-the-queue", cells: {} },
  {
    id: "wholeword",
    group: "filters",
    docsPath: "platform/cat#filter-the-queue",
    cells: {
      crowdin: { support: "yes", sourceUrl: "https://support.crowdin.com/online-editor/" },
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/the-grid.html",
      },
    },
  },
  {
    id: "nearby",
    group: "filters",
    docsPath: "platform/cat#see-nearby-strings-while-a-filter-is-on",
    cells: { crowdin: { support: "yes", sourceUrl: "https://support.crowdin.com/online-editor/" } },
  },
  {
    id: "sorttext",
    group: "filters",
    docsPath: "platform/cat#sort-the-list",
    cells: {
      crowdin: { support: "partial", sourceUrl: "https://support.crowdin.com/online-editor/" },
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/the-grid.html",
      },
    },
  },
  { id: "saveview", group: "filters", docsPath: "platform/cat#filter-the-queue", cells: {} },
  {
    id: "filterexport",
    group: "filters",
    docsPath: "platform/cat#download-filtered-view",
    cells: {
      phrase: {
        support: "no",
        sourceUrl: "https://support.phrase.com/hc/en-us/community/posts/5744115686556",
        note: "requested",
      },
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/enterprise/online-editor/",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/16966488",
      },
    },
  },
  {
    id: "table",
    group: "editor",
    docsPath: "platform/translation/editor-layout",
    cells: {
      phrase: {
        support: "partial",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709677966108",
      },
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/enterprise/online-editor/",
      },
      lokalise: {
        support: "yes",
        sourceUrl:
          "https://docs.lokalise.com/en/articles/2107440-multilingual-view-and-bilingual-view",
      },
    },
  },
  {
    id: "layout",
    group: "editor",
    docsPath: "platform/translation/editor-layout",
    cells: {
      phrase: {
        support: "no",
        sourceUrl: "https://support.phrase.com/hc/en-us/community/posts/5744157590940",
        note: "requested",
      },
      crowdin: {
        support: "partial",
        sourceUrl: "https://support.crowdin.com/enterprise/online-editor/",
      },
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/translation-editor.html",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-studio-cloud-capabilities-812699/modifying-the-layout-of-the-workspace-505315",
      },
    },
  },
  {
    id: "predictive",
    group: "editor",
    docsPath: "platform/cat",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709700246940",
      },
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/enterprise/online-editor/",
      },
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/predictive-typing.html",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-studio-2024-1145319/editing-with-autosuggest-354131",
      },
    },
  },
  {
    id: "aihelp",
    group: "editor",
    docsPath: "platform/cat",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/29488451849628",
      },
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/enterprise/online-editor/",
      },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/7187498-ai-suggestions",
      },
      smartling: {
        support: "partial",
        sourceUrl: "https://help.smartling.com/en-us/articles/16966350",
      },
      memoq: {
        support: "partial",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/pre-translate-with-agt.html",
      },
      trados: {
        support: "yes",
        sourceUrl: "https://www.trados.com/product/features/AI-Assistant/",
      },
    },
  },
  {
    id: "partmatch",
    group: "editor",
    docsPath: "platform/knowledge/translation-memory",
    cells: {
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/translation-editor.html",
      },
      trados: {
        support: "yes",
        sourceUrl: "https://docs.rws.com/en-US/sdl-trados-studio-783545/uplift-422215",
      },
    },
  },
  {
    id: "differs",
    group: "editor",
    docsPath: "platform/knowledge/translation-memory#when-a-translation-differs-from-the-memory",
    cells: {
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/edit-qa-settings.html",
      },
    },
  },
  {
    id: "changes",
    group: "editor",
    docsPath: "platform/cat#see-what-changed-in-a-translation",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709684292764",
      },
      crowdin: {
        support: "partial",
        sourceUrl: "https://store.crowdin.com/proofreading-diff",
        note: "storeApp",
      },
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/translation-editor.html",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-team-859832/reviewing-content-with-track-changes-505285",
      },
    },
  },
  {
    id: "clash",
    group: "editor",
    docsPath: "platform/cat#when-someone-else-saved-first",
    cells: {
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/enterprise/online-editor/",
      },
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/resolve-conflicts.html",
      },
      trados: {
        support: "partial",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-groupshare-2020-sr1-797358/introducing-segment-locking-in-trados-groupshare-1142466",
      },
    },
  },
  {
    id: "hiddenchars",
    group: "editor",
    docsPath: "platform/cat#see-hidden-characters",
    cells: {
      phrase: {
        support: "partial",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709700557468",
      },
      crowdin: { support: "yes", sourceUrl: "https://support.crowdin.com/online-editor/" },
      smartling: {
        support: "partial",
        sourceUrl: "https://help.smartling.com/hc/en-us/articles/115003085554",
      },
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/the-grid.html",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-studio-2022-980998/whitespace-characters-352640",
      },
    },
  },
  {
    id: "letters",
    group: "editor",
    docsPath: "platform/translation/keyboard-shortcuts",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709700557468",
      },
      crowdin: { support: "yes", sourceUrl: "https://support.crowdin.com/online-editor/" },
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/the-grid.html",
      },
    },
  },
  {
    id: "tagkeys",
    group: "editor",
    docsPath: "platform/translation/keyboard-shortcuts",
    cells: {
      phrase: {
        support: "partial",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709700557468",
      },
      memoq: {
        support: "partial",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/the-grid.html",
      },
    },
  },
  {
    id: "splitjoin",
    group: "editor",
    docsPath: "platform/cat",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709678012828",
      },
      lokalise: {
        support: "partial",
        sourceUrl: "https://docs.lokalise.com/en/articles/5637802-segmentation",
      },
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/translation-editor.html",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-groupshare-2020-sr1-797358/splitting-segments-505257",
      },
    },
  },
  {
    id: "once",
    group: "editor",
    docsPath: "platform/translation/merge-strings",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709708706460",
      },
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/enterprise/project-settings/import/",
      },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/1400533-duplicate-translations",
      },
      memoq: { support: "yes", sourceUrl: "https://www.memoq.com/memoq-features-you-missed/" },
      trados: {
        support: "yes",
        sourceUrl: "https://docs.rws.com/en-US/trados-studio-2024-1145319/auto-propagation-353178",
      },
    },
  },
  {
    id: "allfiles",
    group: "editor",
    docsPath: "platform/cat",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709695273372",
      },
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/create-view-simple-options.html",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-team-859832/opening-multiple-files-in-a-single-tab-in-trados-online-editor-1189264",
      },
    },
  },
  {
    id: "bulk",
    group: "editor",
    docsPath: "platform/cat#filter-the-queue",
    cells: {
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/enterprise/string-management/",
      },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/2074190-bulk-actions",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/16966280",
      },
      memoq: { support: "yes", sourceUrl: "https://www.memoq.com/memoq-features-you-missed/" },
    },
  },
  {
    id: "plurals",
    group: "editor",
    docsPath: "platform/cat",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5819838743964",
      },
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/enterprise/online-editor/",
      },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/1400503-plurals",
      },
    },
  },
  {
    id: "preview",
    group: "editor",
    docsPath: "platform/cat",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709664002076",
      },
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/enterprise/online-editor/",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/16965779",
      },
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/translation-editor.html",
      },
      trados: { support: "yes", sourceUrl: "https://trados.com/product/features" },
    },
  },
  {
    id: "inplace",
    group: "editor",
    docsPath: "platform/cat",
    cells: {
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-team-795494/working-with-in-layout-editing-1235134",
      },
    },
  },
  {
    id: "darkmode",
    group: "editor",
    docsPath: "platform/workspace/notifications",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709683847964",
      },
      memoq: { support: "partial", sourceUrl: "https://www.memoq.com/memoq-features-you-missed/" },
    },
  },
  {
    id: "queries",
    group: "context",
    docsPath: "platform/cat#queries",
    cells: {
      crowdin: { support: "yes", sourceUrl: "https://support.crowdin.com/enterprise/issues/" },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/16965810",
      },
      memoq: {
        support: "partial",
        sourceUrl:
          "https://docs.memoq.com/current/en/Workspace/memoq-online-project-s-communi.html",
      },
      trados: {
        support: "partial",
        sourceUrl: "https://www.trados.com/product/features/project-conversations/",
      },
    },
  },
  {
    id: "shotrow",
    group: "context",
    docsPath: "platform/cat#see-a-screenshot-on-every-row",
    cells: {
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/2967175-onboarding-guide-for-translators",
      },
    },
  },
  {
    id: "shotkeep",
    group: "context",
    docsPath: "platform/developers/strings-and-key-jobs",
    cells: {
      crowdin: { support: "yes", sourceUrl: "https://support.crowdin.com/screenshots/" },
      lokalise: {
        support: "partial",
        sourceUrl: "https://docs.lokalise.com/en/articles/2045882-screenshots",
        note: "shotSize",
      },
    },
  },
  {
    id: "realscreen",
    group: "context",
    docsPath: "platform/developers/html-preview-bundles",
    cells: {
      crowdin: {
        support: "partial",
        sourceUrl: "https://store.crowdin.com/screenshots-preview",
        note: "storeApp",
      },
      smartling: {
        support: "partial",
        sourceUrl: "https://help.smartling.com/en-us/articles/16966253",
      },
    },
  },
  {
    id: "recording",
    group: "context",
    docsPath: "platform/cat#check-strings-in-a-recording",
    cells: {
      smartling: {
        support: "partial",
        sourceUrl: "https://help.smartling.com/hc/en-us/articles/360051643874",
      },
    },
  },
  {
    id: "levels",
    group: "quality",
    docsPath: "platform/translation/qa-checks",
    cells: {
      phrase: {
        support: "partial",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709703799324",
      },
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/enterprise/project-settings/qa-checks/",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/16965903",
      },
      memoq: { support: "yes", sourceUrl: "https://www.memoq.com/memoq-features-you-missed/" },
    },
  },
  {
    id: "scan",
    group: "quality",
    docsPath: "platform/translation/qa-checks",
    cells: {
      phrase: {
        support: "partial",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709703799324",
      },
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/run-qa.html",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-studio-2024-sr1-1187677/generating-verification-results-with-batch-tasks-359757",
      },
    },
  },
  {
    id: "oneclick",
    group: "quality",
    docsPath: "platform/translation/qa-checks",
    cells: {
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/enterprise/online-editor/",
      },
    },
  },
  {
    id: "unedited",
    group: "quality",
    docsPath: "platform/translation/qa-checks",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709703799324",
      },
      crowdin: {
        support: "no",
        sourceUrl:
          "https://community.crowdin.com/t/feature-request-qa-criterion-for-unedited-fuzzy-matches/15613",
        note: "requested",
      },
    },
  },
  {
    id: "tagspace",
    group: "quality",
    docsPath: "platform/translation/qa-checks",
    cells: {
      phrase: {
        support: "no",
        sourceUrl: "https://support.phrase.com/hc/en-us/community/posts/9614892117148",
        note: "requested",
      },
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/edit-qa-settings.html",
      },
    },
  },
  { id: "stray", group: "quality", docsPath: "platform/translation/qa-checks", cells: {} },
  {
    id: "names",
    group: "quality",
    docsPath: "platform/knowledge/dictionaries",
    cells: {
      phrase: {
        support: "partial",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709684271516",
      },
      crowdin: {
        support: "partial",
        sourceUrl: "https://support.crowdin.com/project-settings/qa-checks/",
      },
      lokalise: {
        support: "partial",
        sourceUrl: "https://docs.lokalise.com/en/articles/1478623-spelling-and-grammar-check",
      },
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/spell-checking.html",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-studio-2024-1145319/editing-with-spell-check-354121",
      },
    },
  },
  {
    id: "scorecard",
    group: "quality",
    docsPath: "platform/help/quality",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709599557020",
      },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/7945761-ai-lqa",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/16966088",
      },
      memoq: {
        support: "yes",
        sourceUrl:
          "https://docs.memoq.com/current/en/Workspace/project-home-settings-lqa-models.html",
      },
      trados: { support: "yes", sourceUrl: "https://trados.com/product/features" },
    },
  },
  {
    id: "sample",
    group: "quality",
    docsPath: "platform/translation/jobs#check-a-random-sample",
    cells: {
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/16966325",
      },
    },
  },
  {
    id: "canvas",
    group: "agents",
    docsPath: "platform/visual-workflows",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/7681638101532",
      },
      crowdin: { support: "yes", sourceUrl: "https://support.crowdin.com/enterprise/workflows/" },
      lokalise: {
        support: "partial",
        sourceUrl: "https://docs.lokalise.com/en/articles/9582608-workflows",
      },
      smartling: {
        support: "partial",
        sourceUrl: "https://help.smartling.com/en-us/articles/16966361",
      },
      memoq: {
        support: "partial",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/edit-project-template.html",
      },
      trados: { support: "yes", sourceUrl: "https://trados.com/product/features" },
    },
  },
  {
    id: "paths",
    group: "agents",
    docsPath: "platform/visual-workflows#loops-and-branching",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/7681638082716",
      },
      crowdin: { support: "yes", sourceUrl: "https://support.crowdin.com/enterprise/workflows/" },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/hc/en-us/articles/360024450813",
      },
      memoq: {
        support: "partial",
        sourceUrl:
          "https://docs.memoq.com/current/en/webNext-help/mqw-nxt-pm-pr-sett-autoactions.html",
      },
      trados: {
        support: "partial",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-enterprise-accelerate-791595/custom-workflow-templates-783516",
      },
    },
  },
  { id: "aijudge", group: "agents", docsPath: "platform/automation/decide", cells: {} },
  {
    id: "timer",
    group: "agents",
    docsPath: "platform/automations",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/10496108530716",
      },
      crowdin: {
        support: "partial",
        sourceUrl: "https://store.crowdin.com/crowdin-assistant",
        note: "storeApp",
      },
      lokalise: {
        support: "partial",
        sourceUrl: "https://docs.lokalise.com/en/articles/6240547-automated-import-export",
      },
    },
  },
  {
    id: "recover",
    group: "agents",
    docsPath: "platform/visual-workflows#inspect-and-recover-runs",
    cells: {
      phrase: {
        support: "partial",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/11593221068572",
      },
      lokalise: {
        support: "partial",
        sourceUrl: "https://docs.lokalise.com/en/articles/9582608-workflows",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-enterprise-accelerate-791601/handling-error-tasks-741466",
      },
    },
  },
  {
    id: "skills",
    group: "agents",
    docsPath: "platform/mcp",
    cells: {
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/developer/crowdin-skills/",
      },
    },
  },
  {
    id: "teams",
    group: "people",
    docsPath: "platform/workspace/teams",
    cells: {
      crowdin: { support: "yes", sourceUrl: "https://support.crowdin.com/enterprise/teams/" },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/2384683-user-groups",
      },
      memoq: {
        support: "yes",
        sourceUrl:
          "https://docs.memoq.com/current/en/Concepts/concepts-server-users-and-groups.html",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-enterprise-accelerate-791595/users-and-groups-722885",
      },
    },
  },
  {
    id: "agency",
    group: "people",
    docsPath: "platform/guides/work-with-agencies",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709703948444",
      },
      crowdin: { support: "yes", sourceUrl: "https://support.crowdin.com/enterprise/vendors/" },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/16966342",
      },
      memoq: {
        support: "yes",
        sourceUrl:
          "https://docs.memoq.com/current/en/Workspace/memoq-online-project-subvendor.html",
      },
      trados: {
        support: "yes",
        sourceUrl: "https://docs.rws.com/en-US/trados-enterprise-accelerate-791595/vendors-708386",
      },
    },
  },
  {
    id: "directory",
    group: "people",
    docsPath: "platform/getting-started/admins#single-sign-on-and-user-sync",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5784117127580",
      },
    },
  },
  {
    id: "log",
    group: "people",
    docsPath: "platform/workspace/activity-logs",
    cells: {
      phrase: { support: "yes", sourceUrl: "https://phrase.com/security/" },
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/enterprise/organization-settings/",
      },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/5249821-team-settings",
      },
    },
  },
  { id: "aioff", group: "people", docsPath: "platform/workspace/turn-off-ai", cells: {} },
  {
    id: "notify",
    group: "people",
    docsPath: "platform/workspace/notifications",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709702543260",
        note: "alwaysInApp",
      },
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/enterprise/account-settings/",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/16966175",
      },
      memoq: {
        support: "yes",
        sourceUrl:
          "https://docs.memoq.com/current/en/Workspace/memoq-online-project-s-communi.html",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-team-859828/email-notification-messages-785600",
      },
    },
  },
  {
    id: "slackdm",
    group: "people",
    docsPath: "platform/workspace/notifications",
    cells: {
      crowdin: { support: "yes", sourceUrl: "https://support.crowdin.com/account-notifications/" },
    },
  },
  {
    id: "version",
    group: "files",
    docsPath: "platform/guides/update-source-content",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709711922972",
      },
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/enterprise/file-management/",
      },
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/x-translate.html",
      },
      trados: { support: "yes", sourceUrl: "https://trados.com/product/features" },
    },
  },
  {
    id: "importrules",
    group: "files",
    docsPath: "platform/projects/files#import-filters-and-placeholders",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/sections/5709618056604",
      },
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/enterprise/project-settings/parser-configuration/",
      },
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/document-import-settings.html",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-studio-cloud-capabilities-812699/supported-file-types-and-their-settings-748820",
      },
    },
  },
  {
    id: "segmentation",
    group: "files",
    docsPath: "platform/projects/files#import-filters-and-placeholders",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709712126876",
      },
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/enterprise/custom-segmentation/",
      },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/5637802-segmentation",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/16965863",
      },
      trados: {
        support: "yes",
        sourceUrl: "https://docs.rws.com/en-US/trados-studio-2022-980998/segmentation-378248",
      },
    },
  },
  {
    id: "ownplaceholders",
    group: "files",
    docsPath: "platform/projects/files#import-filters-and-placeholders",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5822510498332",
      },
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/enterprise/custom-placeholders/",
      },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/5781985-custom-placeholders",
      },
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/translation-editor.html",
      },
    },
  },
  {
    id: "sourcereview",
    group: "files",
    docsPath: "platform/projects/settings#review-the-source-text-first",
    cells: {
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/enterprise/source-text-review/",
      },
    },
  },
  {
    id: "sourceedit",
    group: "files",
    docsPath: "platform/cat#edit-source-text",
    cells: {
      phrase: {
        support: "partial",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709678012828",
      },
      crowdin: {
        support: "partial",
        sourceUrl: "https://support.crowdin.com/enterprise/string-management/",
      },
    },
  },
  {
    id: "pdf",
    group: "files",
    docsPath: "platform/file-formats",
    cells: {
      crowdin: {
        support: "partial",
        sourceUrl: "https://store.crowdin.com/abbyy-vantage-ocr",
        note: "storeApp",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-studio-2024-1145319/preparing-pdf-files-with-the-iris-ocr-plug-in-686117",
      },
    },
  },
  {
    id: "bilingual",
    group: "files",
    docsPath: "platform/file-formats",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709623207836",
      },
      crowdin: {
        support: "partial",
        sourceUrl: "https://store.crowdin.com/sdlxliff",
        note: "storeApp",
      },
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/import-sdl-studio-package.html",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-studio-2024-sr1-1187677/supported-package-formats-490682",
      },
    },
  },
  {
    id: "drive",
    group: "files",
    docsPath: "platform/integrations#google-drive",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709642759708",
      },
      crowdin: {
        support: "yes",
        sourceUrl: "https://store.crowdin.com/products/crowdin_integration_app",
        note: "storeApp",
      },
      lokalise: {
        support: "partial",
        sourceUrl:
          "https://docs.lokalise.com/en/articles/14123206-lokalise-vantage-google-docs-integration",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/collections/19751285-google-drive-connector",
      },
    },
  },
  {
    id: "pivot",
    group: "files",
    docsPath: "platform/projects/files#translate-through-another-language-first",
    cells: {
      crowdin: {
        support: "partial",
        sourceUrl: "https://support.crowdin.com/enterprise/workflows/",
      },
    },
  },
  {
    id: "jobtemplate",
    group: "jobs",
    docsPath: "platform/translation/job-templates",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/7629216795036",
      },
      crowdin: { support: "yes", sourceUrl: "https://support.crowdin.com/enterprise/workflows/" },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/9582608-workflows",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/16966126",
      },
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/edit-project-template.html",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-enterprise-accelerate-791595/default-workflow-templates-743215",
      },
    },
  },
  {
    id: "projecttemplate",
    group: "jobs",
    docsPath: "platform/projects/templates",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709647439772",
      },
      crowdin: {
        support: "partial",
        sourceUrl: "https://support.crowdin.com/enterprise/creating-project/",
      },
      lokalise: {
        support: "no",
        sourceUrl: "https://docs.lokalise.com/en/articles/1400460-projects",
      },
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/edit-project-template.html",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-enterprise-accelerate-791595/project-templates-708390",
      },
    },
  },
  {
    id: "autoassign",
    group: "jobs",
    docsPath: "platform/translation/job-templates",
    cells: {
      phrase: {
        support: "partial",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709647439772",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/16966345",
      },
      memoq: {
        support: "yes",
        sourceUrl:
          "https://docs.memoq.com/current/en/Workspace/auto-assign-users-to-documents.html",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-enterprise-accelerate-791595/assigning-users-and-groups-to-workflow-tasks-743481",
      },
    },
  },
  {
    id: "away",
    group: "jobs",
    docsPath: "platform/translation/jobs#say-when-you-are-away-or-have-time",
    cells: {
      phrase: {
        support: "no",
        sourceUrl: "https://support.phrase.com/hc/en-us/community/posts/5744010886812",
        note: "requested",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/17700042",
      },
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/ja/places/availability-calendar.html",
      },
    },
  },
  {
    id: "claim",
    group: "jobs",
    docsPath: "platform/translation/jobs#jobs-anyone-in-a-group-can-claim",
    cells: {
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/16965893",
      },
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/webNext-help/mqw-nxt-pm-pr-adv-assign.html",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-enterprise-accelerate-791595/accepting-tasks-from-trados-online-editor-983988",
      },
    },
  },
  {
    id: "accept",
    group: "jobs",
    docsPath: "platform/translation/jobs#accept-or-decline-a-job",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/10825557816092",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/hc/en-us/articles/115003172493",
      },
      memoq: {
        support: "partial",
        sourceUrl: "https://docs.memoq.com/current/en/webNext-help/mqw-nxt-tr-my-tasks-online.html",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-enterprise-accelerate-791595/accepting-tasks-from-trados-online-editor-983988",
      },
    },
  },
  {
    id: "share",
    group: "jobs",
    docsPath: "platform/translation/jobs#share-files-between-translators",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/10825557848220",
      },
      crowdin: { support: "yes", sourceUrl: "https://support.crowdin.com/enterprise/tasks/" },
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/slice-document.html",
      },
      trados: {
        support: "partial",
        sourceUrl:
          "https://www-origin.trados.com/blog/2021-03-17-discover-studioviews-the-new-way-to-split-or-merge-files-in-trados-studio-2021.html",
      },
    },
  },
  {
    id: "urgent",
    group: "jobs",
    docsPath: "platform/translation/jobs#mark-a-job-or-a-file-as-urgent",
    cells: {
      crowdin: { support: "partial", sourceUrl: "https://support.crowdin.com/file-management/" },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/hc/en-us/articles/360058497334",
      },
    },
  },
  {
    id: "reference",
    group: "jobs",
    docsPath: "platform/translation/jobs#attach-reference-files-to-a-job",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709683847964",
      },
      crowdin: {
        support: "partial",
        sourceUrl: "https://store.crowdin.com/references",
        note: "storeApp",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/16966373",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-enterprise-accelerate-791595/adding-reference-files-to-started-projects-783430",
      },
    },
  },
  {
    id: "sendback",
    group: "jobs",
    docsPath: "platform/translation/jobs",
    cells: {
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/16966482",
      },
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/deliver-or-return-document.html",
      },
    },
  },
  {
    id: "undojob",
    group: "jobs",
    docsPath: "platform/translation/jobs#undo-a-jobs-translations",
    cells: {},
  },
  {
    id: "progress",
    group: "jobs",
    docsPath: "platform/projects/create-project",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/10825091188252",
      },
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/enterprise/project-reports/",
      },
      lokalise: {
        support: "yes",
        sourceUrl:
          "https://docs.lokalise.com/en/articles/16580408-lokalise-analytics-tasks-dashboard",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/16965908",
      },
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/memoq-online-project-overview.html",
      },
      trados: { support: "yes", sourceUrl: "https://trados.com/product/features" },
    },
  },
  {
    id: "ownfields",
    group: "jobs",
    docsPath: "platform/developers/custom-fields",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/10825060868380",
      },
      crowdin: { support: "yes", sourceUrl: "https://support.crowdin.com/enterprise/fields/" },
    },
  },
  {
    id: "examples",
    group: "translate",
    docsPath: "platform/workspace/ai-engine",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/20660272640284",
      },
      crowdin: { support: "yes", sourceUrl: "https://support.crowdin.com/crowdin-ai/" },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/8011393-ai-translations",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/16966074",
      },
    },
  },
  {
    id: "permodel",
    group: "translate",
    docsPath: "platform/workspace/ai-engine",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709660879516",
      },
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/project-settings/auto-translate/",
      },
      lokalise: {
        support: "partial",
        sourceUrl: "https://docs.lokalise.com/en/articles/12292275-ai-frequently-asked-questions",
      },
      smartling: {
        support: "partial",
        sourceUrl: "https://help.smartling.com/en-us/articles/16966058",
      },
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/memoq-online-project-s-mt-s.html",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-studio-2021-sr2-813470/using-mt-providers-for-individual-language-pairs-302671",
      },
    },
  },
  { id: "why", group: "translate", docsPath: "platform/cat", cells: {} },
  {
    id: "numbers",
    group: "translate",
    docsPath: "platform/knowledge/translation-memory#matches-that-differ-only-in-numbers-or-tags",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/community/posts/6511750231964",
      },
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/enterprise/project-settings/translation-memories/",
      },
      smartling: {
        support: "partial",
        sourceUrl: "https://help.smartling.com/en-us/articles/16966000",
      },
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/populate-number-only-segments.html",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/sdl-trados-studio-783545/translation-memory-and-automated-translation-auto-substitution-345525",
      },
    },
  },
  {
    id: "guide",
    group: "knowledge",
    docsPath: "platform/knowledge/guidelines",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/25124298060060",
      },
      crowdin: { support: "yes", sourceUrl: "https://support.crowdin.com/enterprise/style-guide/" },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/8217808-style-guide",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/16966483",
      },
      memoq: {
        support: "partial",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/pre-translate-with-agt.html",
      },
      trados: {
        support: "partial",
        sourceUrl:
          "https://www.trados.com/blog/generative-translation-correcting-undesirable-behavior/",
      },
    },
  },
  {
    id: "termstatus",
    group: "knowledge",
    docsPath: "platform/knowledge/glossaries",
    cells: {
      phrase: {
        support: "partial",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709703799324",
      },
      crowdin: { support: "yes", sourceUrl: "https://support.crowdin.com/enterprise/glossary/" },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/16966520",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-studio-2024-1145319/terminology-verifier-verification-settings-345996",
      },
    },
  },
  {
    id: "termfind",
    group: "knowledge",
    docsPath: "platform/knowledge/glossaries#find-terms-in-your-files",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/10825557848220",
      },
      crowdin: {
        support: "partial",
        sourceUrl: "https://support.crowdin.com/enterprise/ai-alignment/",
      },
      memoq: { support: "yes", sourceUrl: "https://www.memoq.com/memoq-features-you-missed/" },
      trados: {
        support: "yes",
        sourceUrl: "https://www.trados.com/product/features/ai-terminology-extraction/",
      },
    },
  },
  {
    id: "termpropose",
    group: "knowledge",
    docsPath: "platform/knowledge/glossaries#propose-and-review-terms",
    cells: {
      crowdin: { support: "yes", sourceUrl: "https://support.crowdin.com/enterprise/glossary/" },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/16966162",
      },
      memoq: { support: "yes", sourceUrl: "https://www.memoq.com/memoq-features-you-missed/" },
    },
  },
  {
    id: "termedit",
    group: "knowledge",
    docsPath: "platform/knowledge/glossaries#change-a-term-while-you-translate",
    cells: { crowdin: { support: "yes", sourceUrl: "https://support.crowdin.com/online-editor/" } },
  },
  {
    id: "termpicture",
    group: "knowledge",
    docsPath: "platform/knowledge/glossaries#add-a-picture-to-a-concept",
    cells: {
      phrase: {
        support: "no",
        sourceUrl: "https://support.phrase.com/hc/en-us/community/posts/5743990167452",
        note: "requested",
      },
      crowdin: {
        support: "partial",
        sourceUrl: "https://support.crowdin.com/enterprise/glossary/",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/hc/en-us/articles/12026027210139",
      },
      memoq: {
        support: "yes",
        sourceUrl:
          "https://docs.memoq.com/current/en/Concepts/concepts-term-bases-inside-an-entry.html",
      },
    },
  },
  {
    id: "termhistory",
    group: "knowledge",
    docsPath: "platform/knowledge/glossaries#see-and-undo-changes",
    cells: {
      trados: {
        support: "yes",
        sourceUrl: "https://docs.rws.com/en-US/trados-team-795494/viewing-change-history-1033126",
      },
    },
  },
  {
    id: "termout",
    group: "knowledge",
    docsPath: "platform/glossary-import-export",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/10112323818908",
      },
      crowdin: { support: "yes", sourceUrl: "https://support.crowdin.com/glossary/" },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/1400629-glossary",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/hc/en-us/articles/115003189014",
      },
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/memoQWeb-help/mqw-export-term-base.html",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-studio-2024-1145319/exporting-termbase-entries-633638",
      },
    },
  },
  {
    id: "memoryroles",
    group: "knowledge",
    docsPath: "platform/knowledge/translation-memory#working-master-and-reference-memories",
    cells: {
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Things/things-translation-memories.html",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-studio-2022-1076802/running-batch-tasks--update-main-project-translation-memories-359281",
      },
    },
  },
  {
    id: "penalty",
    group: "knowledge",
    docsPath: "platform/knowledge/translation-memory#lower-the-score-of-a-memory-you-trust-less",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709647439772",
      },
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/enterprise/project-settings/translation-memories/",
      },
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/edit-tm-settings.html",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-team-795494/translation-memory-penalties-1159224",
      },
    },
  },
  {
    id: "memoryreplace",
    group: "knowledge",
    docsPath: "platform/knowledge/translation-memory#find-and-replace-in-a-memory",
    cells: {
      phrase: {
        support: "partial",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/9386895286428",
      },
      crowdin: {
        support: "partial",
        sourceUrl: "https://store.crowdin.com/tm-quick-fix",
        note: "storeApp",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/hc/en-us/articles/13946209646107",
      },
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/edit-translation-memory.html",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-team-795494/batch-find-and-replace-in-tm-maintenance-editor-914552",
      },
    },
  },
  {
    id: "align",
    group: "knowledge",
    docsPath: "platform/translation/import",
    cells: {
      crowdin: {
        support: "partial",
        sourceUrl: "https://store.crowdin.com/aligner",
        note: "storeApp",
      },
      lokalise: {
        support: "yes",
        sourceUrl:
          "https://docs.lokalise.com/en/articles/8671891-create-a-translation-memory-for-existing-translations-translation-alignment",
      },
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/alignment-editor.html",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-studio-2024-1145319/importing-alignments-into-tms-564693",
      },
    },
  },
  {
    id: "related",
    group: "knowledge",
    docsPath: "platform/knowledge/translation-memory",
    cells: {},
  },
  {
    id: "subtitles",
    group: "creative",
    docsPath: "desktop/localise/subtitles-and-dubbing",
    cells: {
      phrase: { support: "yes", sourceUrl: "https://phrase.com/solutions/ai-subtitles/" },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/18302292",
      },
      memoq: {
        support: "partial",
        sourceUrl:
          "https://docs.memoq.com/current/en/memoQ-video-preview-tool/memoq-video-preview-tool.html",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-enterprise-accelerate-791601/generative-subtitling-feature-1170660",
      },
    },
  },
  {
    id: "brandvoice",
    group: "creative",
    docsPath: "desktop/localise/subtitles-and-dubbing",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/25452519326876",
      },
    },
  },
  { id: "fits", group: "creative", docsPath: "desktop/creatives/editor", cells: {} },
  {
    id: "gitlab",
    group: "connect",
    docsPath: "platform/integrations#gitlab",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709668128796",
      },
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/enterprise/gitlab-integration/",
      },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/1789855-gitlab",
      },
      smartling: {
        support: "partial",
        sourceUrl: "https://help.smartling.com/en-us/collections/19751294-repository-connector",
      },
    },
  },
  {
    id: "bitbucket",
    group: "connect",
    docsPath: "platform/connections/bitbucket",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709653950492",
      },
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/enterprise/bitbucket-integration/",
      },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/2152127-bitbucket",
      },
    },
  },
  {
    id: "contentful",
    group: "connect",
    docsPath: "platform/connections/contentful",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709656617628",
      },
      crowdin: {
        support: "partial",
        sourceUrl: "https://store.crowdin.com/contentful",
        note: "storeApp",
      },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/3132867-contentful",
      },
      smartling: {
        support: "yes",
        sourceUrl:
          "https://help.smartling.com/en-us/collections/19751277-contentful-entries-connector",
      },
      memoq: {
        support: "yes",
        sourceUrl: "https://www.memoq.com/integrations/content-management/",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-connectors-1168968/contentful-service-connector-for-trados-976196",
      },
    },
  },
  {
    id: "webflow",
    group: "connect",
    docsPath: "platform/connections/webflow",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/13034165981980",
      },
      crowdin: {
        support: "partial",
        sourceUrl: "https://store.crowdin.com/webflow",
        note: "storeApp",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/16965729",
        note: "overwritesEdits",
      },
    },
  },
  {
    id: "wordpress",
    group: "connect",
    docsPath: "platform/integrations",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/28087164777372",
      },
      crowdin: {
        support: "partial",
        sourceUrl: "https://store.crowdin.com/wpml-app",
        note: "storeApp",
      },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/4131716-wordpress",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/collections/19751308-wordpress-connector",
      },
      memoq: {
        support: "yes",
        sourceUrl: "https://www.memoq.com/integrations/content-management/",
      },
    },
  },
  {
    id: "storyblok",
    group: "connect",
    docsPath: "platform/connections/storyblok",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/22849452572700",
      },
      crowdin: {
        support: "partial",
        sourceUrl: "https://store.crowdin.com/storyblok",
        note: "storeApp",
      },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/4911164-storyblok",
      },
    },
  },
  {
    id: "sanity",
    group: "connect",
    docsPath: "platform/connections/sanity",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/18339118196380",
      },
      crowdin: {
        support: "partial",
        sourceUrl: "https://store.crowdin.com/sanity-tinloof",
        note: "storeApp",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/16965835",
      },
    },
  },
  {
    id: "zendesk",
    group: "connect",
    docsPath: "platform/connections/zendesk",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709654717980",
      },
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/zendesk-guide-integration/",
      },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/1525939-zendesk-guide",
      },
      smartling: {
        support: "yes",
        sourceUrl:
          "https://help.smartling.com/en-us/collections/19751310-zendesk-connector-guide-support",
      },
      trados: { support: "yes", sourceUrl: "https://www.trados.com/integrations/zendesk/" },
    },
  },
  {
    id: "intercom",
    group: "connect",
    docsPath: "platform/connections/intercom",
    cells: {
      crowdin: {
        support: "partial",
        sourceUrl: "https://store.crowdin.com/intercom-app",
        note: "storeApp",
      },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/4179839-intercom-articles",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/hc/en-us/articles/41820365807899",
      },
    },
  },
  {
    id: "notion",
    group: "connect",
    docsPath: "platform/connections/notion-pages",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/28041980217372",
      },
      crowdin: {
        support: "partial",
        sourceUrl: "https://store.crowdin.com/notion",
        note: "storeApp",
      },
    },
  },
  {
    id: "hubspot",
    group: "connect",
    docsPath: "platform/connections/hubspot",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709638230428",
      },
      crowdin: {
        support: "partial",
        sourceUrl: "https://store.crowdin.com/hubspot-app",
        note: "storeApp",
      },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/5426307-hubspot",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/collections/19751286-hubspot-connector",
        note: "overwritesEdits",
      },
      trados: { support: "yes", sourceUrl: "https://www.trados.com/integrations/HubSpot/" },
    },
  },
  {
    id: "braze",
    group: "connect",
    docsPath: "platform/connections/braze",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/7765050212380",
      },
      crowdin: {
        support: "partial",
        sourceUrl: "https://store.crowdin.com/braze-app",
        note: "storeApp",
      },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/6025231-braze",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/collections/19751275-braze-connector",
      },
    },
  },
  {
    id: "iterable",
    group: "connect",
    docsPath: "platform/connections/iterable",
    cells: {
      crowdin: {
        support: "partial",
        sourceUrl: "https://store.crowdin.com/iterable-app",
        note: "storeApp",
      },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/6544822-iterable",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/collections/19751288-iterable-connector",
      },
    },
  },
  {
    id: "customerio",
    group: "connect",
    docsPath: "platform/connections/customer-io",
    cells: {
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/12890902-customer-io",
      },
    },
  },
  {
    id: "mailchimp",
    group: "connect",
    docsPath: "platform/connections/mailchimp",
    cells: {
      crowdin: {
        support: "partial",
        sourceUrl: "https://store.crowdin.com/mailchimp-app",
        note: "storeApp",
      },
    },
  },
  {
    id: "canva",
    group: "connect",
    docsPath: "platform/connections/canva",
    cells: {
      crowdin: {
        support: "partial",
        sourceUrl: "https://store.crowdin.com/canva",
        note: "storeApp",
      },
      smartling: { support: "yes", sourceUrl: "https://www.smartling.com/integrations/canva" },
    },
  },
  {
    id: "figmavars",
    group: "connect",
    docsPath: "platform/connections/figma",
    cells: {
      phrase: {
        support: "partial",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5819515701916",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/hc/en-us/articles/360047993254",
      },
    },
  },
  {
    id: "tracker",
    group: "connect",
    docsPath: "platform/translation/issues",
    cells: {
      crowdin: {
        support: "partial",
        sourceUrl: "https://store.crowdin.com/crowdin-assistant",
        note: "storeApp",
      },
    },
  },
  {
    id: "ota",
    group: "deliver",
    docsPath: "platform/developers/cdn-distributions",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5804059067804",
      },
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/enterprise/cdn-distributions/",
      },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/7471468-over-the-air",
      },
    },
  },
  {
    id: "ownbucket",
    group: "deliver",
    docsPath: "platform/developers/cdn-distributions",
    cells: {},
  },
  {
    id: "branches",
    group: "deliver",
    docsPath: "platform/projects/branches",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5856411356316",
        note: "branchJobsLost",
      },
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/version-management/",
        note: "stringProjectsOnly",
      },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/3391861-project-branching",
      },
    },
  },
  {
    id: "branchtree",
    group: "deliver",
    docsPath: "platform/projects/branches",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5856411356316",
      },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/3391861-project-branching",
      },
    },
  },
  {
    id: "cli",
    group: "deliver",
    docsPath: "platform/cli",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5808300599068",
      },
      crowdin: { support: "yes", sourceUrl: "https://crowdin.github.io/crowdin-cli/" },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/3401683-lokalise-cli-v2",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/16965740",
      },
    },
  },
  {
    id: "cicheck",
    group: "deliver",
    docsPath: "platform/cli#ci",
    cells: {
      crowdin: {
        support: "partial",
        sourceUrl: "https://crowdin.github.io/crowdin-cli/commands/crowdin-status-translation",
      },
    },
  },
  { id: "localrun", group: "deliver", docsPath: "platform/cli", cells: {} },
  {
    id: "pseudo",
    group: "deliver",
    docsPath: "platform/translation/download",
    cells: {
      crowdin: {
        support: "partial",
        sourceUrl: "https://store.crowdin.com/pseudolocalization",
        note: "storeApp",
      },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/2348943-pseudolocalization",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/hc/en-us/articles/360008144673",
      },
      memoq: {
        support: "yes",
        sourceUrl:
          "https://docs.memoq.com/current/en/Workspace/pseudo-translation-plugin-sett.html",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-studio-2022-sr2-1107960/running-batch-tasks--pseudo-translate-548264",
      },
    },
  },
  {
    id: "approvedonly",
    group: "deliver",
    docsPath: "platform/projects/settings#choose-when-translations-are-delivered",
    cells: {
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/enterprise/project-settings/export/",
      },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/3150682-downloading-translation-files",
      },
    },
  },
  {
    id: "unity",
    group: "deliver",
    docsPath: "platform/developers/unity-plugin",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/15979838858140",
      },
      crowdin: {
        support: "partial",
        sourceUrl: "https://store.crowdin.com/unity",
        note: "storeApp",
      },
    },
  },
  {
    id: "quote",
    group: "cost",
    docsPath: "platform/workspace/cost-estimates",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709635877020",
      },
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/enterprise/project-reports/",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/16966261",
      },
      memoq: {
        support: "yes",
        sourceUrl:
          "https://docs.memoq.com/current/en/Customer-portal-for-customers/mqw-translation-quotes.html",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-enterprise-accelerate-791595/handling-project-quotes-and-costs-882631",
      },
    },
  },
  {
    id: "rates",
    group: "cost",
    docsPath: "platform/workspace/reports#rate-cards-and-budgets",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709625473436",
      },
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/enterprise/project-reports/",
      },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/4145472-vendor-rate-profiles",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/16966371",
      },
      trados: { support: "yes", sourceUrl: "https://trados.com/product/features" },
    },
  },
  {
    id: "time",
    group: "cost",
    docsPath: "platform/workspace/reports",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/18931688168476",
      },
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/enterprise/project-reports/",
      },
      lokalise: {
        support: "partial",
        sourceUrl: "https://docs.lokalise.com/en/articles/1525926-timecamp",
      },
    },
  },
  {
    id: "ontime",
    group: "cost",
    docsPath: "platform/workspace/reports",
    cells: {
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/enterprise/project-reports/",
      },
    },
  },
  {
    id: "mailreport",
    group: "cost",
    docsPath: "platform/workspace/reports#get-a-report-by-email",
    cells: {
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/hc/en-us/articles/18497852631579",
      },
    },
  },
  {
    id: "addlang",
    group: "files",
    docsPath: "platform/projects/languages",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5818281650204",
      },
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/enterprise/project-settings/languages/",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/16966292",
      },
    },
  },
  {
    id: "managernote",
    group: "jobs",
    docsPath: "platform/translation/jobs#leave-a-note-that-only-managers-see",
    cells: {},
  },
  {
    id: "follow",
    group: "context",
    docsPath: "platform/cat#comments",
    cells: {
      crowdin: {
        support: "no",
        sourceUrl:
          "https://community.crowdin.com/t/feature-being-able-to-subscribe-follow-comments-issue-solution-without-commenting/3783",
        note: "requested",
      },
    },
  },
  {
    id: "commentpicture",
    group: "context",
    docsPath: "platform/cat#comments",
    cells: { crowdin: { support: "yes", sourceUrl: "https://support.crowdin.com/online-editor/" } },
  },
  {
    id: "termnote",
    group: "knowledge",
    docsPath: "platform/cat",
    cells: { crowdin: { support: "yes", sourceUrl: "https://support.crowdin.com/glossary/" } },
  },
  {
    id: "mailwords",
    group: "people",
    docsPath: "platform/workspace/notifications",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709617392540",
      },
      trados: {
        support: "no",
        sourceUrl:
          "https://community.rws.com/ideas/trados-portfolio-ideas/i/trados-cloud/enable-the-ability-to-customize-email-notifications",
        note: "requested",
      },
    },
  },
  {
    id: "alttext",
    group: "files",
    docsPath: "platform/file-formats",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709618524828",
      },
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/project-settings/parser-configuration/",
      },
      memoq: {
        support: "yes",
        sourceUrl:
          "https://docs.memoq.com/current/en/Workspace/microsoft-powerpoint-2007-pptx.html",
      },
    },
  },
  {
    id: "order",
    group: "jobs",
    us: "no",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5821933165596",
      },
      crowdin: {
        support: "yes",
        sourceUrl:
          "https://support.crowdin.com/enterprise/comparing-crowdin-and-crowdin-enterprise/",
      },
      lokalise: {
        support: "yes",
        sourceUrl:
          "https://docs.lokalise.com/en/articles/2141000-professional-translation-services",
      },
      smartling: {
        support: "yes",
        sourceUrl:
          "https://help.smartling.com/en-us/collections/19754233-smartling-language-services",
      },
    },
  },
  {
    id: "dataRegion",
    group: "people",
    us: "no",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5748008399388",
      },
      crowdin: { support: "yes", sourceUrl: "https://support.crowdin.com/data-residency/" },
      lokalise: { support: "no", sourceUrl: "https://lokalise.com/product/security/" },
      trados: {
        support: "yes",
        sourceUrl:
          "https://www.trados.com/blog/o-canada-introducing-the-canadian-region-of-trados/",
      },
    },
  },
  {
    id: "liveWebsite",
    group: "context",
    us: "no",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5784095916188",
      },
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/developer/in-context-localization/",
      },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/1592525-livejs-web-in-context-editor",
      },
      smartling: {
        support: "partial",
        sourceUrl: "https://help.smartling.com/en-us/articles/16966396",
      },
    },
  },
  {
    id: "mobileKits",
    group: "deliver",
    us: "partial",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5804059067804",
      },
      crowdin: { support: "yes", sourceUrl: "https://crowdin.com/features/ota-content-delivery" },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/7471468-over-the-air",
      },
      smartling: {
        support: "partial",
        sourceUrl:
          "https://www.smartling.com/resources/today/new-smartling-mobile-delivery-network-solves-android-and-ios-mobile-app/",
      },
    },
  },
  {
    id: "ownServers",
    group: "people",
    us: "no",
    cells: {
      lokalise: { support: "no", sourceUrl: "https://lokalise.com/product/security/" },
      memoq: {
        support: "yes",
        sourceUrl:
          "https://docs.memoq.com/current/en/memoQ-server-deployment-tool/deptool-install-memoq-server.html",
      },
      trados: { support: "yes", sourceUrl: "https://www.trados.com/product/edge/" },
    },
  },
  {
    id: "clientPortal",
    group: "jobs",
    us: "no",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709602111132",
      },
      crowdin: {
        support: "partial",
        sourceUrl: "https://store.crowdin.com/client-portal",
        note: "storeApp",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/16965912",
      },
      memoq: {
        support: "yes",
        sourceUrl:
          "https://docs.memoq.com/current/en/Customer-portal-for-customers/mqw-translation-quotes.html",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-team-795494/viewing-project-details-in-trados-customer-portal-717140",
      },
    },
  },
  {
    id: "appStore",
    group: "deliver",
    us: "no",
    cells: {
      phrase: {
        support: "partial",
        sourceUrl: "https://developers.phrase.com/en/guides/build-a-tms-plugin",
      },
      crowdin: { support: "yes", sourceUrl: "https://store.crowdin.com/" },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/1536201-introduction-to-apps",
      },
      memoq: { support: "partial", sourceUrl: "https://www.memoq.com/integrations/apis/" },
      trados: { support: "yes", sourceUrl: "https://appstore.rws.com" },
    },
  },
  {
    id: "ownShortcuts",
    group: "editor",
    us: "no",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709700557468",
      },
      crowdin: { support: "yes", sourceUrl: "https://support.crowdin.com/online-editor/" },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/hc/en-us/articles/115003085554",
      },
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/customize-memoq-shortcuts.html",
      },
    },
  },
  {
    id: "customroles",
    group: "people",
    us: "no",
    cells: {
      phrase: {
        support: "partial",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709756503196",
      },
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/enterprise/permissions-granularity-mode/",
      },
      smartling: {
        support: "partial",
        sourceUrl: "https://help.smartling.com/en-us/articles/16966002",
      },
      memoq: {
        support: "yes",
        sourceUrl:
          "https://docs.memoq.com/current/en/Workspace/server-administrator-group-management.html",
      },
      trados: { support: "yes", sourceUrl: "https://trados.com/product/features" },
    },
  },
  {
    id: "network",
    group: "people",
    us: "no",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709585565980",
      },
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/enterprise/organization-settings/",
      },
      smartling: {
        support: "partial",
        sourceUrl: "https://help.smartling.com/en-us/articles/16966195",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-studio-2024-sr1-1187677/support-for-cloud-ip-restrictions-1249166",
      },
    },
  },
  {
    id: "twofactor",
    group: "people",
    us: "partial",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/6999456070556",
      },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/5249821-team-settings",
      },
    },
  },
  {
    id: "volunteers",
    group: "people",
    us: "no",
    cells: {
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/enterprise/crowdsourcing/",
      },
    },
  },
  {
    id: "indesign",
    group: "files",
    us: "no",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709612714140",
      },
      crowdin: { support: "yes", sourceUrl: "https://store.crowdin.com/idml", note: "storeApp" },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/hc/en-us/articles/360008144433",
      },
      memoq: {
        support: "yes",
        sourceUrl:
          "https://docs.memoq.com/current/en/Concepts/concepts-supported-source-document-form.html",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-studio-2026-release-1279521/configuring-adobe-indesign-cs4-cc-idml-file-types-553733",
      },
    },
  },
  {
    id: "manuals",
    group: "files",
    us: "no",
    cells: {
      memoq: {
        support: "yes",
        sourceUrl:
          "https://docs.memoq.com/current/en/Concepts/concepts-supported-source-document-form.html",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-studio-2024-1145319/adobe-framemaker-8-2022-mif-553791",
      },
    },
  },
  {
    id: "speakernotes",
    group: "files",
    us: "no",
    cells: {
      phrase: {
        support: "partial",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709618524828",
      },
      crowdin: {
        support: "partial",
        sourceUrl: "https://support.crowdin.com/project-settings/parser-configuration/",
      },
      memoq: {
        support: "partial",
        sourceUrl:
          "https://docs.memoq.com/current/en/Workspace/microsoft-powerpoint-2007-pptx.html",
      },
    },
  },
  {
    id: "ownstatus",
    group: "jobs",
    us: "no",
    cells: {
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/3098575-custom-translation-statuses",
      },
    },
  },
  {
    id: "trash",
    group: "jobs",
    us: "no",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709704092572",
      },
      crowdin: { support: "no", sourceUrl: "https://support.crowdin.com/project-settings/" },
    },
  },
  {
    id: "autoengine",
    group: "translate",
    us: "partial",
    cells: {
      phrase: {
        support: "partial",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709660879516",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/16966274",
      },
      memoq: {
        support: "partial",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/intento-plugin-settings.html",
      },
    },
  },
  {
    id: "training",
    group: "translate",
    us: "partial",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/10414428567708",
      },
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/_llms-txt/crowdin-enterprise.txt",
      },
      lokalise: {
        support: "partial",
        sourceUrl: "https://docs.lokalise.com/en/articles/11894216-ai-profiles",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/16966462",
      },
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Globalese/Training_an_engine.html",
      },
      trados: {
        support: "partial",
        sourceUrl:
          "https://docs.rws.com/en-US/language-weaver-791593/adaptable-language-pairs-900589",
      },
    },
  },
  {
    id: "variants",
    group: "editor",
    us: "partial",
    cells: {
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/16965783",
      },
    },
  },
  {
    id: "autocorrect",
    group: "editor",
    us: "no",
    cells: {
      smartling: {
        support: "partial",
        sourceUrl: "https://help.smartling.com/hc/en-us/articles/115003085554",
      },
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/autocorrect-settings.html",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-studio-2022-980998/setting-up-autocorrect-353039",
      },
    },
  },
  {
    id: "window",
    group: "editor",
    us: "no",
    cells: {
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/translation-editor.html",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-studio-cloud-capabilities-812699/detaching-the-side-panel-979844",
      },
    },
  },
  {
    id: "everywhere",
    group: "filters",
    us: "partial",
    cells: {
      phrase: {
        support: "partial",
        sourceUrl: "https://support.phrase.com/hc/en-us/community/posts/6938531352732",
      },
      crowdin: {
        support: "partial",
        sourceUrl: "https://store.crowdin.com/cross-project-search/contents",
        note: "storeApp",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/hc/en-us/articles/1260802089870",
      },
    },
  },
  {
    id: "sortmatch",
    group: "filters",
    us: "no",
    cells: {
      memoq: {
        support: "yes",
        sourceUrl:
          "https://docs.memoq.com/current/en/Workspace/create-view-filtering-and-sorting.html",
      },
    },
  },
  {
    id: "wordforms",
    group: "knowledge",
    us: "partial",
    cells: {
      memoq: {
        support: "yes",
        sourceUrl:
          "https://docs.memoq.com/current/en/Concepts/concepts-term-bases-inside-an-entry.html",
      },
    },
  },
  {
    id: "websiteproxy",
    group: "deliver",
    us: "no",
    cells: {
      crowdin: {
        support: "partial",
        sourceUrl: "https://store.crowdin.com/website-translator",
        note: "storeApp",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/collections/19751254-gdn",
      },
    },
  },
  {
    id: "capture",
    group: "context",
    us: "partial",
    cells: {
      crowdin: {
        support: "partial",
        sourceUrl: "https://store.crowdin.com/screen-capture",
        note: "storeApp",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/16966334",
      },
    },
  },
  {
    id: "subtitlespeed",
    group: "quality",
    us: "no",
    cells: {
      phrase: {
        support: "no",
        sourceUrl: "https://support.phrase.com/hc/en-us/community/posts/5744023063068",
        note: "requested",
      },
      crowdin: {
        support: "yes",
        sourceUrl: "https://store.crowdin.com/characters-per-second-check",
        note: "storeApp",
      },
      memoq: {
        support: "partial",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/srt-subtitles.html",
      },
    },
  },
  {
    id: "aem",
    group: "connect",
    us: "no",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/32152228318236",
      },
      crowdin: { support: "partial", sourceUrl: "https://store.crowdin.com/aem", note: "storeApp" },
      smartling: {
        support: "yes",
        sourceUrl:
          "https://help.smartling.com/en-us/collections/19751272-aem-cloud-aem-touch-connector",
      },
      memoq: {
        support: "yes",
        sourceUrl: "https://www.memoq.com/integrations/content-management/",
      },
      trados: {
        support: "yes",
        sourceUrl: "https://www.trados.com/integrations/adobe-experience-manager/",
      },
    },
  },
  {
    id: "drupal",
    group: "connect",
    us: "no",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709656680220",
      },
      crowdin: {
        support: "partial",
        sourceUrl: "https://store.crowdin.com/drupal",
        note: "storeApp",
      },
      smartling: {
        support: "yes",
        sourceUrl:
          "https://help.smartling.com/en-us/collections/19751281-drupal-8-9-10-11-connector",
      },
      memoq: {
        support: "yes",
        sourceUrl: "https://www.memoq.com/integrations/content-management/",
      },
      trados: { support: "yes", sourceUrl: "https://www.trados.com/integrations/drupal/" },
    },
  },
  {
    id: "salesforce",
    group: "connect",
    us: "no",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709627852956",
      },
      crowdin: {
        support: "partial",
        sourceUrl: "https://store.crowdin.com/salesforce-knowledge/details",
        note: "storeApp",
      },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/4493404-salesforce-crm",
      },
      smartling: {
        support: "yes",
        sourceUrl:
          "https://help.smartling.com/en-us/collections/19751296-salesforce-knowledge-connector",
      },
    },
  },
  {
    id: "shopify",
    group: "connect",
    us: "no",
    cells: {
      crowdin: {
        support: "partial",
        sourceUrl: "https://store.crowdin.com/shopify-store-localization",
        note: "storeApp",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/collections/19751303-shopify-connector",
      },
      trados: { support: "yes", sourceUrl: "https://www.trados.com/integrations/shopify/" },
    },
  },
  {
    id: "marketo",
    group: "connect",
    us: "no",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709654422812",
      },
      crowdin: {
        support: "partial",
        sourceUrl: "https://store.crowdin.com/marketo-app",
        note: "storeApp",
      },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/6544832-marketo",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/collections/19751289-marketo-connector",
      },
      trados: { support: "yes", sourceUrl: "https://www.trados.com/integrations/marketo/" },
    },
  },
  {
    id: "sharepoint",
    group: "connect",
    us: "no",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709638401820",
      },
      crowdin: {
        support: "partial",
        sourceUrl: "https://store.crowdin.com/sharepoint_integration_app",
        note: "storeApp",
      },
      memoq: {
        support: "yes",
        sourceUrl: "https://www.memoq.com/integrations/repositories/sharepoint/",
      },
      trados: { support: "yes", sourceUrl: "https://www.trados.com/integrations/SharePoint_365/" },
    },
  },
  {
    id: "servicenow",
    group: "connect",
    us: "no",
    cells: {
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/collections/19751302-servicenow-connector",
      },
      trados: { support: "yes", sourceUrl: "https://www.trados.com/integrations/ServiceNow/" },
    },
  },
  {
    id: "s3",
    group: "connect",
    us: "no",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709642462364",
      },
      crowdin: {
        support: "partial",
        sourceUrl: "https://store.crowdin.com/s3_integration_app",
        note: "storeApp",
      },
      lokalise: {
        support: "no",
        sourceUrl: "https://docs.lokalise.com/en/articles/1570589-amazon-s3",
      },
      memoq: {
        support: "no",
        sourceUrl:
          "https://docs.memoq.com/current/en/Content-connector-client/cc-new-connection.html",
      },
      trados: { support: "yes", sourceUrl: "https://www.trados.com/integrations/amazon-s3/" },
    },
  },
  {
    id: "azure",
    group: "connect",
    us: "no",
    cells: {
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/enterprise/azure-repos-integration/",
      },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/5075937-azure-devops-repos",
      },
      memoq: {
        support: "partial",
        sourceUrl:
          "https://docs.memoq.com/current/en/Content-connector-client/cc-new-connection.html",
      },
      trados: { support: "yes", sourceUrl: "https://www.trados.com/integrations/azure-devops/" },
    },
  },
  {
    id: "jira",
    group: "connect",
    us: "partial",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5784104988828",
      },
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/enterprise/jira-integration/",
      },
      lokalise: { support: "yes", sourceUrl: "https://docs.lokalise.com/en/articles/5106913-jira" },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/16965996",
      },
      memoq: { support: "yes", sourceUrl: "https://www.memoq.com/memoq-features-you-missed/" },
    },
  },
  {
    id: "sketch",
    group: "connect",
    us: "no",
    cells: {
      phrase: {
        support: "no",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5784096009116",
      },
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/enterprise/sketch-plugin/",
      },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/4669773-sketch",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/collections/19751306-sketch-plugin",
      },
    },
  },
  {
    id: "zapier",
    group: "connect",
    us: "no",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5819890138396",
      },
      crowdin: {
        support: "partial",
        sourceUrl: "https://store.crowdin.com/asana",
        note: "storeApp",
      },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/4775282-zapier",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/16965904",
      },
    },
  },
  {
    id: "plugins",
    group: "connect",
    us: "no",
    cells: {
      crowdin: {
        support: "partial",
        sourceUrl: "https://support.crowdin.com/enterprise/adobe-xd-plugin/",
        note: "adobeXd",
      },
      lokalise: {
        support: "partial",
        sourceUrl: "https://docs.lokalise.com/en/articles/4243445-adobe-xd",
        note: "adobeXd",
      },
      smartling: {
        support: "yes",
        sourceUrl:
          "https://help.smartling.com/en-us/collections/19751268-adobe-indesign-indd-plugin",
      },
    },
  },
  {
    id: "productdata",
    group: "connect",
    us: "no",
    cells: {
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/18483378-salsify-connector",
      },
    },
  },
  {
    id: "trackerclose",
    group: "connect",
    us: "no",
    cells: {
      crowdin: { support: "yes", sourceUrl: "https://support.crowdin.com/jira-integration/" },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/16965996",
      },
    },
  },
  {
    id: "trackerfields",
    group: "connect",
    us: "partial",
    cells: {
      crowdin: { support: "yes", sourceUrl: "https://support.crowdin.com/jira-integration/" },
    },
  },
  {
    id: "stores",
    group: "connect",
    us: "partial",
    cells: {
      phrase: {
        support: "partial",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5819664809884",
      },
      crowdin: {
        support: "partial",
        sourceUrl: "https://support.crowdin.com/enterprise/google-play-integration/",
      },
    },
  },
  {
    id: "websitevoice",
    group: "deliver",
    us: "no",
    cells: {
      crowdin: {
        support: "partial",
        sourceUrl: "https://store.crowdin.com/website-proofreader",
        note: "storeApp",
      },
    },
  },
  {
    id: "websitelanguages",
    group: "grow",
    us: "no",
    cells: {
      smartling: {
        support: "partial",
        sourceUrl: "https://help.smartling.com/hc/en-us/articles/115004260994-Site-Traffic-Report",
      },
    },
  },
  {
    id: "websiteseo",
    group: "deliver",
    us: "no",
    cells: {
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/hc/en-us/articles/360000322074",
      },
    },
  },
  {
    id: "featurebranch",
    group: "deliver",
    us: "partial",
    cells: {
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/16966082",
      },
    },
  },
  {
    id: "unusedkeys",
    group: "deliver",
    us: "partial",
    cells: {
      phrase: {
        support: "partial",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5808300599068",
      },
    },
  },
  {
    id: "filename",
    group: "deliver",
    us: "partial",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709608269980",
      },
      crowdin: { support: "yes", sourceUrl: "https://support.crowdin.com/file-management/" },
    },
  },
  {
    id: "publicstatus",
    group: "deliver",
    us: "no",
    cells: {
      crowdin: { support: "partial", sourceUrl: "https://support.crowdin.com/project-settings/" },
    },
  },
  {
    id: "courses",
    group: "files",
    us: "partial",
    cells: {
      crowdin: {
        support: "partial",
        sourceUrl: "https://store.crowdin.com/articulate-rise-360",
        note: "storeApp",
      },
    },
  },
  {
    id: "visio",
    group: "files",
    us: "no",
    cells: {
      phrase: {
        support: "no",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709621471516",
      },
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/project-settings/parser-configuration/",
      },
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/microsoft-visio-2013-vsdx.html",
      },
    },
  },
  {
    id: "officelinks",
    group: "files",
    us: "no",
    cells: {
      phrase: {
        support: "partial",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709618524828",
      },
      crowdin: {
        support: "partial",
        sourceUrl: "https://support.crowdin.com/project-settings/parser-configuration/",
      },
    },
  },
  {
    id: "hiddentext",
    group: "files",
    us: "no",
    cells: {
      phrase: {
        support: "partial",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709633922460",
      },
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/project-settings/parser-configuration/",
      },
      memoq: {
        support: "partial",
        sourceUrl:
          "https://docs.memoq.com/current/en/Workspace/microsoft-word-2007-and-higher.html",
      },
    },
  },
  {
    id: "excelcolor",
    group: "files",
    us: "no",
    cells: {
      memoq: {
        support: "yes",
        sourceUrl:
          "https://docs.memoq.com/current/en/Workspace/multilingual-excel-and-delimit.html",
      },
    },
  },
  {
    id: "importforall",
    group: "files",
    us: "no",
    cells: {
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/project-settings/parser-configuration/",
      },
    },
  },
  {
    id: "duplicates",
    group: "files",
    us: "no",
    cells: {
      phrase: {
        support: "partial",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5819515701916",
      },
    },
  },
  {
    id: "capacity",
    group: "jobs",
    us: "partial",
    cells: {
      memoq: {
        support: "yes",
        sourceUrl:
          "https://docs.memoq.com/current/en/Workspace/auto-assign-users-to-documents.html",
      },
    },
  },
  {
    id: "messages",
    group: "people",
    us: "no",
    cells: { crowdin: { support: "yes", sourceUrl: "https://support.crowdin.com/conversations/" } },
  },
  {
    id: "orders",
    group: "cost",
    us: "no",
    cells: {
      trados: {
        support: "partial",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-enterprise-accelerate-791595/vendor-order-template-strategies-and-their-behavior-1170239",
      },
    },
  },
  {
    id: "font",
    group: "editor",
    us: "no",
    cells: {
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/options-appearance.html",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/hc/en-us/articles/115003085554",
      },
    },
  },
  {
    id: "highlight",
    group: "editor",
    us: "no",
    cells: {
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/the-grid.html",
      },
    },
  },
  {
    id: "copysource",
    group: "editor",
    us: "partial",
    cells: {
      crowdin: { support: "yes", sourceUrl: "https://support.crowdin.com/online-editor/" },
      memoq: {
        support: "yes",
        sourceUrl:
          "https://docs.memoq.com/current/en/Workspace/copy-source-to-target-where-empty.html",
      },
    },
  },
  {
    id: "numberformat",
    group: "translate",
    us: "partial",
    cells: {
      memoq: {
        support: "partial",
        sourceUrl:
          "https://docs.memoq.com/current/en/Concepts/concepts-auto-translation-rules.html",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-studio-2022-sr2-1107960/auto-localization-353155",
      },
    },
  },
  {
    id: "widthlimit",
    group: "quality",
    us: "no",
    cells: {
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/edit-qa-settings.html",
      },
    },
  },
  {
    id: "memoryscan",
    group: "quality",
    us: "partial",
    cells: {
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/edit-qa-settings.html",
      },
    },
  },
  {
    id: "termfields",
    group: "knowledge",
    us: "partial",
    cells: {
      phrase: {
        support: "partial",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/10112307362332",
      },
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/create-term-base-entry.html",
      },
    },
  },
  {
    id: "mergememories",
    group: "knowledge",
    us: "partial",
    cells: {
      phrase: {
        support: "no",
        sourceUrl: "https://support.phrase.com/hc/en-us/community/posts/5744017753372",
        note: "requested",
      },
      crowdin: {
        support: "yes",
        sourceUrl: "https://store.crowdin.com/merge-tm-gloss",
        note: "storeApp",
      },
    },
  },
  {
    id: "commentexport",
    group: "jobs",
    us: "no",
    cells: {
      memoq: {
        support: "partial",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/bilingual-export-wizard.html",
      },
      lokalise: {
        support: "partial",
        sourceUrl: "https://docs.lokalise.com/en/articles/1400760-excel-xls-xlsx",
      },
    },
  },
  {
    id: "audiocontext",
    group: "context",
    us: "no",
    cells: {
      crowdin: { support: "partial", sourceUrl: "https://support.crowdin.com/online-editor/" },
    },
  },
  {
    id: "ownreport",
    group: "cost",
    us: "partial",
    cells: {
      crowdin: {
        support: "partial",
        sourceUrl: "https://store.crowdin.com/bi-connector",
        note: "storeApp",
      },
    },
  },
  {
    id: "quotestatus",
    group: "cost",
    us: "no",
    cells: {
      phrase: {
        support: "partial",
        sourceUrl: "https://support.phrase.com/hc/en-us/community/posts/5744142941596",
      },
    },
  },
] as const satisfies readonly {
  id: string;
  group: MatrixGroupId;
  /** Left out when we have it. */
  us?: Exclude<MatrixSupport, "yes" | "unknown">;
  docsPath?: string;
  cells: Partial<Record<MatrixPlatformId, PlatformCell>>;
}[];

export type JourneyFeatureId = (typeof journeyFeatures)[number]["id"];

/** Word for word and never translated, like `matrixVoices`. */
export const journeyVoices = [
  {
    feature: "wordsleft",
    platform: "phrase",
    quote: "Show how many words are in filtered segments",
    role: "featureRequest",
    month: "2023-09",
    url: "https://support.phrase.com/hc/en-us/community/posts/10278743820188",
  },
  {
    feature: "nearby",
    platform: "phrase",
    quote: "Show contextual segments when filtering",
    role: "featureRequest",
    month: "2022-08",
    url: "https://support.phrase.com/hc/en-us/community/posts/5744152036124",
  },
  {
    feature: "wholeword",
    platform: "phrase",
    quote: "Add option to filter for whole words only in Editors",
    role: "featureRequest",
    month: "2024-03",
    url: "https://support.phrase.com/hc/en-us/community/posts/13039090011548",
  },
  {
    feature: "commentfilter",
    platform: "phrase",
    quote: "Comments/Conversations - run the Text Search for words/phrases inside the Comments",
    role: "featureRequest",
    month: "2022-11",
    url: "https://support.phrase.com/hc/en-us/community/posts/6695994366876",
  },
  {
    feature: "layout",
    platform: "phrase",
    quote: "It’s not possible to customize the layout of panes in the Editor for Web",
    role: "featureRequest",
    month: "2021-03",
    url: "https://support.phrase.com/hc/en-us/community/posts/5744157590940",
  },
  {
    feature: "layout",
    platform: "smartling",
    quote: "You have to CHOOSE between looking at the glossary OR the TM",
    role: "translator",
    month: "2022-03",
    url: "https://www.proz.com/software-comparison-tool/tool/smartling_translation_solution/127?reviews=1&start=5",
  },
  {
    feature: "once",
    platform: "lokalise",
    quote: "The lack of automatic segment propagation across keys",
    role: "reviewer",
    month: "2026-11",
    url: "https://www.g2.com/products/Lokalise/reviews",
  },
  {
    feature: "bulk",
    platform: "smartling",
    quote: "I wish I could confirm multiple segments at once",
    role: "reviewer",
    month: "2026-11",
    url: "https://www.capterra.com/p/151866/Smartling/reviews/",
  },
  {
    feature: "hiddenchars",
    platform: "phrase",
    quote: "Add different symbol in the Editor for Line Separator",
    role: "featureRequest",
    month: "2022-08",
    url: "https://support.phrase.com/hc/en-us/community/posts/5744104174108",
  },
  {
    feature: "darkmode",
    platform: "memoq",
    quote: "Lack of dark mode",
    role: "translator",
    month: "2024-08",
    url: "https://www.capterra.com/p/162762/memoQ/reviews/",
  },
  {
    feature: "history",
    platform: "crowdin",
    quote: "Not having proper version history to change back",
    role: "designLead",
    month: "2026-08",
    url: "https://g2.com/products/crowdin/reviews_and_filters?page=3",
  },
  {
    feature: "textsize",
    platform: "memoq",
    quote: "I never found how to enlarge the text I was seeing",
    role: "projectManager",
    month: "2023-10",
    url: "https://www.capterra.com/p/162762/memoQ/reviews/?page=2",
  },
  {
    feature: "shotrow",
    platform: "crowdin",
    quote:
      "Context screenshots for strings are only visible after clicking into them, rather than being shown inline",
    role: "localizer",
    month: "2026-09",
    url: "https://www.capterra.com/p/163509/Crowdin/reviews/",
  },
  {
    feature: "follow",
    platform: "crowdin",
    quote: "I would like to be able to first follow/subscribe to such comment/issue",
    role: "featureRequest",
    month: "2023-03",
    url: "https://community.crowdin.com/t/feature-being-able-to-subscribe-follow-comments-issue-solution-without-commenting/3783",
  },
  {
    feature: "managernote",
    platform: "phrase",
    quote: "Add the option for project managers to add an internal note on a job level",
    role: "featureRequest",
    month: "2023-05",
    url: "https://support.phrase.com/hc/en-us/community/posts/8719882199452",
  },
  {
    feature: "sample",
    platform: "phrase",
    quote: "LQA segment sampling",
    role: "featureRequest",
    month: "2023-01",
    url: "https://support.phrase.com/hc/en-us/community/posts/7182588606236",
  },
  {
    feature: "names",
    platform: "crowdin",
    quote: "The system has been overly aggressive in flagging words as not matching the dictionary",
    role: "programmer",
    month: "2026-09",
    url: "https://www.capterra.com/p/163509/Crowdin/reviews/",
  },
  {
    feature: "mailwords",
    platform: "trados",
    quote: "Enable the ability to customize email notifications",
    role: "featureRequest",
    month: "2024-01",
    url: "https://community.rws.com/ideas/trados-portfolio-ideas/i/trados-cloud/enable-the-ability-to-customize-email-notifications",
  },
  {
    feature: "notify",
    platform: "phrase",
    quote: "Make different types of email notification settings optional on a user-specific level",
    role: "featureRequest",
    month: "2024-03",
    url: "https://support.phrase.com/hc/en-us/community/posts/12886198721948",
  },
  {
    feature: "addlang",
    platform: "trados",
    quote: "Add new languages to existing projects",
    role: "featureRequest",
    month: "2023-02",
    url: "https://community.rws.com/ideas/trados-portfolio-ideas/i/trados-cloud/add-new-languages-to-existing-projects",
  },
  {
    feature: "memoryreplace",
    platform: "phrase",
    quote:
      "Batch-editing a TM has to be done in Excel, which becomes almost impossible once the TM reaches a certain size",
    role: "publishingLead",
    month: "2026-12",
    url: "https://capterra.com/p/276186/Phrase/",
  },
  {
    feature: "termpropose",
    platform: "phrase",
    quote: "Add approval process for terms edited/deleted by linguists",
    role: "featureRequest",
    month: "2023-07",
    url: "https://support.phrase.com/hc/en-us/community/posts/9680298217628",
  },
  {
    feature: "termnote",
    platform: "phrase",
    quote: "Allow to display source term Note in Editors",
    role: "featureRequest",
    month: "2023-02",
    url: "https://support.phrase.com/hc/en-us/community/posts/7703410954652",
  },
  {
    feature: "pdf",
    platform: "memoq",
    quote: "The fact that memoQ cannot translate texts from PDF files and drawings",
    role: "projectManager",
    month: "2025-12",
    url: "https://www.capterra.com/p/162762/memoQ/reviews/",
  },
  {
    feature: "webflow",
    platform: "crowdin",
    quote: "The connection with webflow can be difficult to use",
    role: "marketingDirector",
    month: "2026-11",
    url: "https://www.capterra.com/p/163509/Crowdin/reviews/",
  },
  {
    feature: "customroles",
    platform: "phrase",
    quote: "Self-defined user roles and notifications",
    role: "featureRequest",
    month: "2023-06",
    url: "https://support.phrase.com/hc/en-us/community/posts/9381589073948",
  },
  {
    feature: "ownShortcuts",
    platform: "phrase",
    quote: "I’d really like more options for customizing the workspace and keyboard shortcuts",
    role: "reviewer",
    month: "2026-09",
    url: "https://www.g2.com/products/phrase-localization-platform/reviews_and_filters?page=6",
  },
  {
    feature: "duplicates",
    platform: "lokalise",
    quote: "Some kind of notification or warning for duplicated copy when adding keys",
    role: "reviewer",
    month: "2026-11",
    url: "https://www.g2.com/products/Lokalise/reviews",
  },
  {
    feature: "commentexport",
    platform: "memoq",
    quote: "The inability for MemoQ to export comments back onto Excel is mindboggling.",
    role: "gamesCompany",
    month: "2025-09",
    url: "https://www.g2.com/products/memoq/reviews_and_filters?page=2",
  },
  {
    feature: "commentexport",
    platform: "phrase",
    quote: "Export comments on the final translated files",
    role: "featureRequest",
    month: "2021-04",
    url: "https://support.phrase.com/hc/en-us/community/posts/5744055770268",
  },
  {
    feature: "excelcolor",
    platform: "phrase",
    quote: "MS Excel: import only cells with a specific color fill",
    role: "featureRequest",
    month: "2021-05",
    url: "https://support.phrase.com/hc/en-us/community/posts/5744100178204",
  },
] as const satisfies readonly {
  feature: MatrixFeatureId | JourneyFeatureId;
  platform: MatrixPlatformId;
  quote: string;
  role: MatrixVoiceRole;
  month: string;
  url: string;
}[];

/** What a visitor may type when they look for the row, besides the words of its name. */
export const journeyAskWords: Record<JourneyFeatureId, string> = {
  order: "order buy human translators linguists agency freelancers",
  dataRegion: "data region residency eu europe gdpr hosted stored",
  liveWebsite: "live website edit on page in-context overlay",
  mobileKits: "ios android mobile sdk app kit swift kotlin",
  ownServers: "on-premise premise own servers self-host self-hosted server",
  clientPortal: "client clients portal customer",
  appStore: "app store marketplace plugins apps",
  ownShortcuts: "shortcuts shortcut keys customise customize remap",
  regex: "regex regexp pattern expression search",
  wordsleft: "count remaining words left filter filtered",
  repeats: "repeated repetition repetitions duplicate duplicates filter",
  matchfilter: "score fuzzy match filter percent percentage",
  writerfilter: "who wrote written author origin ai human filter",
  commentfilter: "comments comment words discussion filter search",
  tagfilter: "inline tags bold links markup filter sort",
  numberfilter: "numbers only digits filter",
  wholeword: "whole word exact search",
  nearby: "nearby neighbours surrounding before after filter",
  sorttext: "sort order ordering alphabetical longest shortest length",
  saveview: "save saved view views share link filters",
  filterexport: "export download filtered excel csv",
  table: "multilingual side by side table grid all languages",
  layout: "layout panels panel dock arrange customise customize move",
  predictive: "predictive autocomplete autosuggest complete completion type",
  aihelp: "ai suggestion suggestions chat rephrase wording",
  partmatch: "partial subsegment fragment fragments part match",
  differs: "differ differs different consistency inconsistent memory",
  changes: "track tracked changes diff compare redline",
  clash: "conflict conflicts overwrite overwritten clash lost",
  hiddenchars: "hidden invisible whitespace non-breaking nbsp characters",
  letters: "case uppercase lowercase capital capitals",
  tagkeys: "insert tag tags placeholder number keyboard",
  splitjoin: "split join merge segment segments",
  once: "propagate propagation repeated same everywhere once",
  allfiles: "all files together multiple files one list join",
  bulk: "bulk many select multiple batch lock label",
  plurals: "plural plurals icu forms",
  preview: "preview document word layout see wysiwyg",
  inplace: "inside document edit in-layout place directly",
  darkmode: "dark mode theme night",
  queries: "query queries issue issues raise open",
  shotrow: "screenshot thumbnail row list picture",
  shotkeep: "replace screenshot update new version",
  realscreen: "html preview fit fits cut truncated screen storybook",
  recording: "recording video screen record second moment",
  levels: "severity level strict block warn configure settings checks",
  scan: "scan project report whole release",
  oneclick: "fix one click correct automatically",
  unedited: "unedited fuzzy untouched match warning",
  tagspace: "space spaces spacing tags",
  stray: "stray hallucination leftover script letters ai notes",
  names: "dictionary dictionaries names spelling ignore word",
  scorecard: "lqa scorecard mqm score rating assessment",
  sample: "sample random sampling spot check",
  canvas: "workflow canvas builder visual steps process",
  paths: "branch path condition conditional route routing if",
  aijudge: "decide decision judge judgement ai",
  timer: "schedule scheduled time daily weekly cron",
  recover: "failed error retry recover rerun",
  skills: "skill skills coding agent",
  teams: "team teams group groups private separate",
  agency: "agency agencies vendor vendors freelancer freelancers lsp",
  directory: "scim directory provisioning deprovision sync users",
  log: "audit activity log history trail compliance",
  aioff: "disable turn off ai without no stop",
  notify: "notification notifications email digest quiet",
  slackdm: "slack direct message notifications",
  version: "update updated new version changed delta only",
  importrules: "parser import filter exclude include keys sheets columns",
  segmentation: "segmentation segment srx sentence sentences paragraph",
  ownplaceholders: "placeholder placeholders variable variables pattern custom",
  sourcereview: "source review english before original",
  sourceedit: "edit source original typo",
  pdf: "scan scanned pdf ocr",
  bilingual: "sdlxliff mqxliff trados memoq file package",
  drive: "google drive docs",
  pivot: "pivot relay intermediate through english",
  jobtemplate: "template templates tep mtpe steps",
  projecttemplate: "project template new setup",
  autoassign: "automatic assign least busy workload capacity",
  away: "away holiday vacation availability available calendar",
  claim: "claim group offer pool",
  accept: "accept decline reject confirm",
  share: "split share large file between translators",
  urgent: "urgent priority rush first prioritise",
  reference: "reference brief attachment attach files",
  sendback: "send back return reject rework",
  undojob: "undo revert ai job rollback",
  progress: "progress dashboard overview status percent",
  ownfields: "custom field fields client po metadata",
  examples: "examples similar rag learn adapt style",
  permodel: "model per language each choose models",
  why: "why ai explain reason transparent trust black box",
  numbers: "number numbers match substitute",
  guide: "style guide guideline guidelines tone voice brand",
  termstatus: "forbidden preferred deprecated term terms banned",
  termfind: "extract extraction find new terms terminology",
  termpropose: "propose suggest term approve",
  termedit: "edit change term beside string",
  termpicture: "picture image term glossary",
  termhistory: "history term undo who changed",
  termout: "export glossary tbx csv excel terms",
  memoryroles: "master working reference memory roles",
  penalty: "penalty penalties trust lower score",
  memoryreplace: "find replace memory rename tm",
  align: "align alignment old legacy pair",
  related: "related regional variant dialect language match",
  subtitles: "subtitle subtitles captions srt video",
  brandvoice: "voice clone cloning voiceover brand audio",
  fits: "overflow fit fits too long picture text",
  gitlab: "gitlab merge request sync",
  bitbucket: "bitbucket atlassian sync",
  contentful: "contentful cms content headless",
  webflow: "webflow website cms",
  wordpress: "wordpress blog plugin wpml cms",
  storyblok: "storyblok cms headless",
  sanity: "sanity cms studio headless",
  zendesk: "zendesk help center support articles",
  intercom: "intercom help articles support",
  notion: "notion pages wiki database",
  hubspot: "hubspot email crm marketing",
  braze: "braze email push campaign crm",
  iterable: "iterable email push sms",
  customerio: "customer.io customerio email push",
  mailchimp: "mailchimp email newsletter",
  canva: "canva design",
  figmavars: "figma pseudo test long design",
  tracker: "linear tracker issue issues ticket",
  ota: "ota over the air cdn release publish update",
  ownbucket: "bucket s3 storage own host",
  branches: "branch branches branching merge version",
  branchtree: "update sync branch main rebase",
  cli: "cli command line terminal ci build",
  cicheck: "ci check missing block pipeline release gate",
  localrun: "local open source own key computer offline cli",
  pseudo: "pseudo pseudolocalization pseudo-translation test layout",
  approvedonly: "approved only deliver reviewed unreviewed export",
  unity: "unity game games plugin",
  quote: "quote estimate price client offer",
  rates: "rate rates card price word discount",
  time: "time hours log timesheet tracking",
  ontime: "late on time deadline punctual overdue report",
  mailreport: "report email weekly monthly schedule",
  addlang: "add new language languages existing project",
  managernote: "internal private note manager job",
  follow: "follow subscribe thread comment notify",
  commentpicture: "picture image comment paste attach",
  termnote: "term note definition beside",
  mailwords: "email template customise wording notification",
  alttext: "alt text accessibility picture description word powerpoint",
  customroles: "custom role roles permissions own define",
  network: "ip allowlist whitelist network restrict vpn",
  twofactor: "2fa mfa two-factor second step authentication",
  volunteers: "community crowdsourcing volunteers vote voting fans",
  indesign: "indesign idml adobe print brochure",
  manuals: "dita framemaker manual manuals technical documentation opendocument",
  speakernotes: "speaker notes charts diagrams slides",
  ownstatus: "custom status statuses own",
  trash: "restore deleted recover trash bin project",
  autoengine: "automatic best engine routing choose",
  training: "train training fine-tune custom model engine",
  variants: "alternatives variants options several versions",
  autocorrect: "autocorrect auto-correct typo quotes correct",
  window: "second screen monitor detach window panel",
  everywhere: "search across all projects global everywhere",
  sortmatch: "sort match score order",
  wordforms: "inflection forms endings morphology stem term",
  websiteproxy: "website proxy script snippet javascript translate site",
  capture: "browser extension capture screenshots chrome",
  subtitlespeed: "subtitle reading speed cps characters second",
  aem: "aem adobe experience manager cms",
  drupal: "drupal cms",
  salesforce: "salesforce crm knowledge",
  shopify: "shopify shop store ecommerce commerce products",
  marketo: "marketo email adobe marketing",
  sharepoint: "sharepoint onedrive box microsoft files",
  servicenow: "servicenow it support",
  s3: "s3 ftp sftp amazon server bucket import",
  azure: "azure devops repos microsoft git",
  jira: "jira atlassian ticket issue tracker",
  sketch: "sketch design plugin",
  zapier: "zapier automation apps connect",
  plugins: "adobe indesign illustrator photoshop plugin",
  productdata: "pim akeneo salsify inriver product data catalog",
  trackerclose: "close issue tracker jira linear two-way",
  trackerfields: "assignee labels tracker issue",
  stores: "app store google play listing listings aso",
  websitevoice: "visitor feedback website suggest",
  websitelanguages: "visitors traffic languages analytics",
  websiteseo: "hreflang slug url urls tags international website",
  featurebranch: "feature branch pull request same branch",
  unusedkeys: "unused keys dead strings cleanup",
  filename: "file name naming download language",
  publicstatus: "public status page progress without account",
  courses: "elearning e-learning scorm storyline articulate course",
  visio: "visio vsdx drawing diagram",
  officelinks: "hyperlink embedded office links",
  hiddentext: "hidden highlighted word style exclude",
  excelcolor: "excel color colour cells fill",
  importforall: "import settings default every file",
  duplicates: "duplicate copy warning already exists new string",
  capacity: "capacity daily words per day limit person",
  messages: "private message messages chat direct",
  orders: "purchase order po vendor invoice",
  font: "font typeface",
  highlight: "highlight color colour marker",
  copysource: "copy source empty all",
  numberformat: "number date format formats units measures convert",
  widthlimit: "pixel pixels width limit",
  memoryscan: "scan differs memory report",
  termfields: "term details fields editor add",
  mergememories: "merge combine memories tm",
  commentexport: "comments export file download",
  audiocontext: "audio sound recording context hear",
  ownreport: "custom report own build bi",
  quotestatus: "quote status approved invoiced paid",
};
