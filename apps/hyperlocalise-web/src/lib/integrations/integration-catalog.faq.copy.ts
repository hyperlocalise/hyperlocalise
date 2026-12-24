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
import { defineMessage } from "@formatjs/intl";
import type { IntegrationCatalogSlug } from "@/lib/integrations/integration-catalog.copy";
import type { IntegrationFaqDescriptor } from "@/lib/integrations/integration-catalog.types";

export const integrationFaqCopy = {
  github: [
    {
      question: defineMessage({
        defaultMessage: "Does Hyperlocalise comment on GitHub pull requests?",
        id: "tBoQNx/Wts",
        description: "GitHub integration FAQ about pull request checks",
      }),
      answer: defineMessage({
        defaultMessage:
          "Yes. Hyperlocalise can scan string changes in a pull request, flag missing translations, and report locale status before you merge.",
        id: "F9fGn6Yfft",
        description: "GitHub integration FAQ answer about pull request checks",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "Do we have to replace Crowdin, Lokalise, or Phrase?",
        id: "nBmnvw182I",
        description: "GitHub integration FAQ about TMS replacement",
      }),
      answer: defineMessage({
        defaultMessage:
          "No. GitHub stays where code ships. Your TMS can stay the system of record. Hyperlocalise sits in between: it reads the diff, runs review, and can open a fix PR.",
        id: "UT1zuwl9ZT",
        description: "GitHub integration FAQ answer about TMS replacement",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "What does the GitHub App need access to?",
        id: "PszfH6QugZ",
        description: "GitHub integration FAQ about app permissions",
      }),
      answer: defineMessage({
        defaultMessage:
          "The app needs access to the repositories you select, plus pull requests so it can comment and open fix PRs. You choose which repos and default branches after install.",
        id: "kBS/yaSo+E",
        description: "GitHub integration FAQ answer about app permissions",
      }),
    },
  ],
  gitlab: [
    {
      question: defineMessage({
        defaultMessage: "Does this work with GitLab.com merge requests?",
        id: "18BkWLFsxb",
        description: "GitLab integration FAQ about merge requests",
      }),
      answer: defineMessage({
        defaultMessage:
          "Yes. Hyperlocalise can inspect GitLab.com projects, scan string changes, and keep locale files tied to the branch you merge.",
        id: "ugzPaJDv5S",
        description: "GitLab integration FAQ answer about merge requests",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "Is GitLab self-managed supported?",
        id: "ZzNlI0tosq",
        description: "GitLab integration FAQ about self-managed",
      }),
      answer: defineMessage({
        defaultMessage:
          "The public connector is for GitLab.com. Self-managed GitLab is a separate workspace connection. Ask during a demo if you need that path.",
        id: "JhI3ooHHDe",
        description: "GitLab integration FAQ answer about self-managed",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "Do we replace our TMS to use GitLab?",
        id: "TM3Ygs57Y2",
        description: "GitLab integration FAQ about TMS",
      }),
      answer: defineMessage({
        defaultMessage:
          "No. GitLab stays the source of code. Hyperlocalise can still send strings to Crowdin, Lokalise, or Phrase and bring translations back as a merge request.",
        id: "vvv8zEJjGY",
        description: "GitLab integration FAQ answer about TMS",
      }),
    },
  ],
  bitbucket: [
    {
      question: defineMessage({
        defaultMessage: "Which Bitbucket does this work with?",
        id: "GQ3FfBxpE4",
        description: "Bitbucket integration FAQ about which Bitbucket is supported",
      }),
      answer: defineMessage({
        defaultMessage:
          "Bitbucket Cloud. An admin connects it once for the whole workspace, and every project sync uses that connection.",
        id: "fLU0HNibnz",
        description: "Bitbucket integration FAQ answer about which Bitbucket is supported",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "How do translations get back into the repository?",
        id: "WifQobi3o9",
        description: "Bitbucket integration FAQ about delivery",
      }),
      answer: defineMessage({
        defaultMessage:
          "Each sync sends approved translations as one pull request from its own branch. Only text that changed goes, and your reviewers merge it as usual.",
        id: "RR6D5oHng2",
        description: "Bitbucket integration FAQ answer about delivery",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "What can the sync reach?",
        id: "ct3XgukB0A",
        description: "Bitbucket integration FAQ about access",
      }),
      answer: defineMessage({
        defaultMessage:
          "The repositories the connected Bitbucket account can see. Connect with an account that belongs only to the repositories you want to sync.",
        id: "Vz4eI3u7dP",
        description: "Bitbucket integration FAQ answer about access",
      }),
    },
  ],
  slack: [
    {
      question: defineMessage({
        defaultMessage: "Where do review requests land in Slack?",
        id: "QCPDVZnz3I",
        description: "Slack integration FAQ about channels",
      }),
      answer: defineMessage({
        defaultMessage:
          "You choose the channel or thread that owns the launch. Hyperlocalise can post review requests, status updates, and blockers there instead of a separate inbox.",
        id: "GfTIKGl45Q",
        description: "Slack integration FAQ answer about channels",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "Can reviewers reply in Slack?",
        id: "WxEYvrQZrJ",
        description: "Slack integration FAQ about replies",
      }),
      answer: defineMessage({
        defaultMessage:
          "Reviewers can respond in the thread that received the request. The workspace still keeps the full review record, glossary, and job history.",
        id: "WQLrMq2SIj",
        description: "Slack integration FAQ answer about replies",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "Does Slack replace the CAT workspace?",
        id: "vML2tci6Bz",
        description: "Slack integration FAQ about CAT",
      }),
      answer: defineMessage({
        defaultMessage:
          "No. Slack is for coordination. Detailed review, memory, and glossary checks still happen in Hyperlocalise.",
        id: "ZXCbBTPPd5",
        description: "Slack integration FAQ answer about CAT",
      }),
    },
  ],
  jira: [
    {
      question: defineMessage({
        defaultMessage: "What does the Jira connector do?",
        id: "24banmuLkg",
        description: "Jira integration FAQ about what it does",
      }),
      answer: defineMessage({
        defaultMessage:
          "It turns the QA findings you select, and any query, into Jira issues in the project you choose. Each issue has the text it is about and a link back to Hyperlocalise.",
        id: "KoaHqeDxMu",
        description: "Jira integration FAQ answer about what it does",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "Is Jira available now?",
        id: "0TcJqBNCM4",
        description: "Jira integration FAQ about availability",
      }),
      answer: defineMessage({
        defaultMessage:
          "Yes, for Jira Cloud. Reviewers, localization managers and admins each connect their own Jira account, and issues are created in their name.",
        id: "UkhrYKJymK",
        description: "Jira integration FAQ answer about availability",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "Will this replace our Jira workflow?",
        id: "+Lspr0iNZp",
        description: "Jira integration FAQ about replacement",
      }),
      answer: defineMessage({
        defaultMessage:
          "No. Jira stays the issue tracker. Hyperlocalise creates the issues you choose and links to them, and never changes or closes one.",
        id: "Qj6COTIni5",
        description: "Jira integration FAQ answer about replacement",
      }),
    },
  ],
  linear: [
    {
      question: defineMessage({
        defaultMessage: "What does the Linear connector do?",
        id: "P9zuoNd7yJ",
        description: "Linear integration FAQ about what it does",
      }),
      answer: defineMessage({
        defaultMessage:
          "It turns the QA findings you select, and any query, into Linear issues in the team you choose. Each issue has the text it is about and a link back to Hyperlocalise.",
        id: "E9ofvynFxq",
        description: "Linear integration FAQ answer about what it does",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "Is Linear available now?",
        id: "Jr9reqEn+0",
        description: "Linear integration FAQ about availability",
      }),
      answer: defineMessage({
        defaultMessage:
          "Yes. Reviewers, localization managers and admins each connect their own Linear account, and issues are created in their name.",
        id: "AWK2XSX4Gu",
        description: "Linear integration FAQ answer about availability",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "Will agents create Linear issues on their own?",
        id: "bAn3HDAigz",
        description: "Linear integration FAQ about agents",
      }),
      answer: defineMessage({
        defaultMessage:
          "Not unless you set that up. With the connector, a person picks the findings that become issues.",
        id: "kRAbW37Jjj",
        description: "Linear integration FAQ answer about agents",
      }),
    },
  ],
  crowdin: [
    {
      question: defineMessage({
        defaultMessage: "Do we have to move off Crowdin?",
        id: "4qAUz042YG",
        description: "Crowdin integration FAQ about replacement",
      }),
      answer: defineMessage({
        defaultMessage:
          "No. Crowdin can stay the TMS. Hyperlocalise reads projects live, adds review and agent context, and can still send work back to Crowdin.",
        id: "tK4DBa7U94",
        description: "Crowdin integration FAQ answer about replacement",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "Is project data copied into Hyperlocalise?",
        id: "j1/l7ypsEW",
        description: "Crowdin integration FAQ about data",
      }),
      answer: defineMessage({
        defaultMessage:
          "Project and job data is read from Crowdin when you open it, so reviewers and agents work from the current TMS state.",
        id: "NCjyt8kRik",
        description: "Crowdin integration FAQ answer about data",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "Can GitHub PRs still export strings to Crowdin?",
        id: "0xhVtxIvgx",
        description: "Crowdin integration FAQ about GitHub",
      }),
      answer: defineMessage({
        defaultMessage:
          "Yes. A typical loop is: branch push or PR, strings exported to Crowdin, translations reviewed, locale files returned as a PR.",
        id: "Js/YC1WiM0",
        description: "Crowdin integration FAQ answer about GitHub",
      }),
    },
  ],
  lokalise: [
    {
      question: defineMessage({
        defaultMessage: "Do we replace Lokalise?",
        id: "EFUbxG7Mh5",
        description: "Lokalise integration FAQ about replacement",
      }),
      answer: defineMessage({
        defaultMessage:
          "No. Connect with OAuth and keep Lokalise for projects, tasks, glossaries, and translation memories. Hyperlocalise adds review, context, and launch tooling.",
        id: "4tfzzwK5dh",
        description: "Lokalise integration FAQ answer about replacement",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "What does OAuth access?",
        id: "3qGETVz8gE",
        description: "Lokalise integration FAQ about OAuth",
      }),
      answer: defineMessage({
        defaultMessage:
          "The connection browses the Lokalise projects and linguistic assets the signed-in user can already see. You revoke access from Lokalise at any time.",
        id: "njpqi3eLxU",
        description: "Lokalise integration FAQ answer about OAuth",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "Can agents use our Lokalise glossary?",
        id: "wcIfg0QreP",
        description: "Lokalise integration FAQ about glossary",
      }),
      answer: defineMessage({
        defaultMessage:
          "Yes. Glossary and memory context from Lokalise can inform drafts so agents do not invent a second terminology source.",
        id: "ahMTO6XKdL",
        description: "Lokalise integration FAQ answer about glossary",
      }),
    },
  ],
  phrase: [
    {
      question: defineMessage({
        defaultMessage: "Do we replace Phrase?",
        id: "8k1IYoBEhf",
        description: "Phrase integration FAQ about replacement",
      }),
      answer: defineMessage({
        defaultMessage:
          "No. Phrase stays the TMS. Hyperlocalise copies its term bases and translation memories, and workflows can send files to Phrase and bring the translations back.",
        id: "w6mQAYgSVq",
        description: "Phrase integration FAQ answer about replacement",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "Can we open Phrase projects in Hyperlocalise?",
        id: "FuoqZUDdL2",
        description: "Phrase integration FAQ about projects",
      }),
      answer: defineMessage({
        defaultMessage:
          "No. Phrase projects and jobs stay in Phrase. A workflow works with a Phrase project by its ID, with the access of the Phrase account you connect.",
        id: "52G/yzn1UX",
        description: "Phrase integration FAQ answer about projects",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "Does this work with GitHub?",
        id: "gplX2lSpkK",
        description: "Phrase integration FAQ about GitHub",
      }),
      answer: defineMessage({
        defaultMessage:
          "Yes. Hyperlocalise syncs your files with GitHub, and a workflow can send them to Phrase and bring the translations back.",
        id: "nJJO83infg",
        description: "Phrase integration FAQ answer about GitHub",
      }),
    },
  ],
  smartling: [
    {
      question: defineMessage({
        defaultMessage: "Is this a Smartling replacement?",
        id: "pBi/oAU4GO",
        description: "Smartling integration FAQ about replacement",
      }),
      answer: defineMessage({
        defaultMessage:
          "No. Smartling stays the enterprise TMS. Hyperlocalise gives launch owners and reviewers a single place to see status, context, and blockers.",
        id: "Mu4qRVwhlc",
        description: "Smartling integration FAQ answer about replacement",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "Who is this for?",
        id: "pcKbjEYb0P",
        description: "Smartling integration FAQ about audience",
      }),
      answer: defineMessage({
        defaultMessage:
          "Teams that already run large programmes in Smartling and need agent drafts, review, and GitHub or Slack coordination on top.",
        id: "vyKIIKoPLJ",
        description: "Smartling integration FAQ answer about audience",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "Does Hyperlocalise write back to Smartling?",
        id: "8KJ24cvaS2",
        description: "Smartling integration FAQ about writeback",
      }),
      answer: defineMessage({
        defaultMessage:
          "The connector is for visibility and workflow. How jobs sync back is configured per workspace so Smartling can remain the source of truth for approved translations.",
        id: "BSUN7CXAO7",
        description: "Smartling integration FAQ answer about writeback",
      }),
    },
  ],
  contentful: [
    {
      question: defineMessage({
        defaultMessage: "Does Hyperlocalise write drafts back to Contentful?",
        id: "zZKc9Son+C",
        description: "Contentful integration FAQ about writeback",
      }),
      answer: defineMessage({
        defaultMessage:
          "Yes. Agents can translate structured entries and write drafts back to the space and environment you connect.",
        id: "RYsuz7D4Sh",
        description: "Contentful integration FAQ answer about writeback",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "Which content types can we localise?",
        id: "w4jIAuiQrF",
        description: "Contentful integration FAQ about content types",
      }),
      answer: defineMessage({
        defaultMessage:
          "You target the content types that need localisation. The rest of the space stays untouched.",
        id: "KxBxzMbBct",
        description: "Contentful integration FAQ answer about content types",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "Do editors still publish in Contentful?",
        id: "0Z6nkpeE3q",
        description: "Contentful integration FAQ about publishing",
      }),
      answer: defineMessage({
        defaultMessage:
          "Yes. Hyperlocalise writes drafts. Your team still reviews and publishes in Contentful.",
        id: "YcNnM6vhj1",
        description: "Contentful integration FAQ answer about publishing",
      }),
    },
  ],
  sanity: [
    {
      question: defineMessage({
        defaultMessage: "How do editors translate from Sanity Studio?",
        id: "SU6PrFNZy4",
        description: "Sanity integration FAQ about the Studio plugin",
      }),
      answer: defineMessage({
        defaultMessage:
          "Install the Hyperlocalise Studio plugin. Editors translate the open document or a selection of documents from the editor view or bulk tool, then apply the locale drafts.",
        id: "hlMPLbJOwo",
        description: "Sanity integration FAQ answer about the Studio plugin",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "Can we localise Sanity content in bulk?",
        id: "FvOroZQbO+",
        description: "Sanity integration FAQ about bulk localisation",
      }),
      answer: defineMessage({
        defaultMessage:
          "Yes. An automation imports the document types you choose from a dataset on a schedule. Your team translates and reviews them, then pushes approved translations back.",
        id: "teqMc2TUFt",
        description: "Sanity integration FAQ answer about bulk localisation",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "Do editors still publish in Sanity?",
        id: "h0+dBP4mKd",
        description: "Sanity integration FAQ about publishing",
      }),
      answer: defineMessage({
        defaultMessage:
          "Yes. Hyperlocalise writes translations to Sanity as drafts. Your team reviews and publishes them in Sanity.",
        id: "hoWrTXiLFz",
        description: "Sanity integration FAQ answer about publishing",
      }),
    },
  ],
  canva: [
    {
      question: defineMessage({
        defaultMessage: "Can we localise Canva designs without rebuilding layouts?",
        id: "ZaGIQ3cs1k",
        description: "Canva integration FAQ about layouts",
      }),
      answer: defineMessage({
        defaultMessage:
          "That is the point. Hyperlocalise helps adapt copy and creative in the existing design instead of starting from a blank page per market.",
        id: "aivAwqtsRn",
        description: "Canva integration FAQ answer about layouts",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "Does this cover campaign images as well as copy?",
        id: "p9AD+VhLDs",
        description: "Canva integration FAQ about images",
      }),
      answer: defineMessage({
        defaultMessage:
          "Yes. Visual launch work can follow the same review path as product strings, including market checks before you export.",
        id: "z6+sAHMATn",
        description: "Canva integration FAQ answer about images",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "Who approves the localised design?",
        id: "GmDFa7NE2Q",
        description: "Canva integration FAQ about approval",
      }),
      answer: defineMessage({
        defaultMessage:
          "Your reviewers. Agents draft. Nothing publishes from Canva until a human signs off in Hyperlocalise.",
        id: "P9hbn5Taav",
        description: "Canva integration FAQ answer about approval",
      }),
    },
  ],
  notion: [
    {
      question: defineMessage({
        defaultMessage: "What do we import from Notion?",
        id: "XMevPxXzhK",
        description: "Notion integration FAQ about imports",
      }),
      answer: defineMessage({
        defaultMessage:
          "Style guides, glossary notes, and market guidance your team already keeps in Notion, so agents draft against those docs.",
        id: "HSlhLrUYzy",
        description: "Notion integration FAQ answer about imports",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "Do we copy pages into Hyperlocalise by hand?",
        id: "HVcqHeq/qX",
        description: "Notion integration FAQ about copying",
      }),
      answer: defineMessage({
        defaultMessage:
          "No. Connect Notion and point at the pages that should become guideline context. You are not maintaining a second wiki.",
        id: "cL0yU9LVLv",
        description: "Notion integration FAQ answer about copying",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "Can agents change the Notion source?",
        id: "ZVBGOLi4Gf",
        description: "Notion integration FAQ about write access",
      }),
      answer: defineMessage({
        defaultMessage:
          "Guideline imports are for context. Agents do not rewrite your Notion docs unless you set up an explicit sync.",
        id: "Fv+0a2Y+xJ",
        description: "Notion integration FAQ answer about write access",
      }),
    },
  ],
  intercom: [
    {
      question: defineMessage({
        defaultMessage: "Can we localise Intercom help articles?",
        id: "yUQmMY1d8b",
        description: "Intercom integration FAQ about articles",
      }),
      answer: defineMessage({
        defaultMessage:
          "Yes. Support articles and in-product messaging can follow the same review process as product strings.",
        id: "8SVB60Die5",
        description: "Intercom integration FAQ answer about articles",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "Does this replace Intercom's own multilingual tools?",
        id: "FH012xvwA6",
        description: "Intercom integration FAQ about replacement",
      }),
      answer: defineMessage({
        defaultMessage:
          "No. Intercom stays where customers read the help center. Hyperlocalise is where copy is translated, checked, and approved.",
        id: "K9UI7j8gyt",
        description: "Intercom integration FAQ answer about replacement",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "How do we keep articles from drifting out of date?",
        id: "9EoxtaYiyq",
        description: "Intercom integration FAQ about freshness",
      }),
      answer: defineMessage({
        defaultMessage:
          "Connect Intercom so new or changed source articles enter the same localisation workflow instead of a spreadsheet handoff.",
        id: "243KiajcVk",
        description: "Intercom integration FAQ answer about freshness",
      }),
    },
  ],
  resend: [
    {
      question: defineMessage({
        defaultMessage: "Can we send transactional email after review?",
        id: "mofwfHEw+w",
        description: "Resend integration FAQ about sending",
      }),
      answer: defineMessage({
        defaultMessage:
          "Yes. Localised templates can go out through Resend from the same workspace that holds translation memory and review history.",
        id: "R8ceQ8PH/p",
        description: "Resend integration FAQ answer about sending",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "Do we keep our Resend domain and templates?",
        id: "LXZnL1gke9",
        description: "Resend integration FAQ about templates",
      }),
      answer: defineMessage({
        defaultMessage:
          "Yes. Resend stays the delivery layer. Hyperlocalise is where copy is localised and approved before send.",
        id: "ZsdiX4HgBy",
        description: "Resend integration FAQ answer about templates",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "Are glossary terms applied to email?",
        id: "cmL82sewKJ",
        description: "Resend integration FAQ about glossary",
      }),
      answer: defineMessage({
        defaultMessage:
          "Reviewed copy carries the same memory and glossary as the rest of the workspace, so transactional email does not invent a second voice.",
        id: "bfBkn4ykfa",
        description: "Resend integration FAQ answer about glossary",
      }),
    },
  ],
  zernio: [
    {
      question: defineMessage({
        defaultMessage: "Which ad platforms does Zernio cover?",
        id: "WHkJFFvatX",
        description: "Zernio integration FAQ about platforms",
      }),
      answer: defineMessage({
        defaultMessage:
          "Meta, Google Ads, TikTok, LinkedIn, Pinterest, X, and OpenAI Ads through one API, after copy is localised.",
        id: "2SvxpTgzKw",
        description: "Zernio integration FAQ answer about platforms",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "When are ads created?",
        id: "87jYUOxjPe",
        description: "Zernio integration FAQ about timing",
      }),
      answer: defineMessage({
        defaultMessage:
          "After translation and review. Automations can call Zernio so you are not rebuilding campaigns by hand per market.",
        id: "xnHZExO65i",
        description: "Zernio integration FAQ answer about timing",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "Where do we store the API key?",
        id: "w/ZI2DE6qn",
        description: "Zernio integration FAQ about API keys",
      }),
      answer: defineMessage({
        defaultMessage: "In Integrations. Then attach the Zernio tool to an automation.",
        id: "PbLPwOTjOq",
        description: "Zernio integration FAQ answer about API keys",
      }),
    },
  ],
  hyperlab: [
    {
      question: defineMessage({
        defaultMessage: "What is Hyperlab?",
        id: "GgIKcZSdpj",
        description: "Hyperlab integration FAQ about definition",
      }),
      answer: defineMessage({
        defaultMessage:
          "Hyperlab is Hyperlocalise's built-in experiment layer. Test a locale change with some users before everyone sees it.",
        id: "XGGC0fWZCi",
        description: "Hyperlab integration FAQ answer about definition",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "Do we need Statsig or another flag product?",
        id: "j//nasB+EA",
        description: "Hyperlab integration FAQ about flags",
      }),
      answer: defineMessage({
        defaultMessage:
          "Not for Hyperlab experiments. If you already run Statsig, that connector is planned as a complement, not a requirement.",
        id: "4Iwit/tVe0",
        description: "Hyperlab integration FAQ answer about flags",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "What can we experiment on?",
        id: "LAlthU0wZ3",
        description: "Hyperlab integration FAQ about variants",
      }),
      answer: defineMessage({
        defaultMessage:
          "Copy, layout, or market-specific variants, with the same review trail as the rest of your localisation work.",
        id: "MjzcI80ec4",
        description: "Hyperlab integration FAQ answer about variants",
      }),
    },
  ],
  statsig: [
    {
      question: defineMessage({
        defaultMessage: "Is the Statsig connector available?",
        id: "npZ0SJKA7k",
        description: "Statsig integration FAQ about availability",
      }),
      answer: defineMessage({
        defaultMessage:
          "Not yet. Request a demo if you already ship copy behind Statsig flags. Hyperlab is available today for in-product experiments.",
        id: "W4nOQd42DV",
        description: "Statsig integration FAQ answer about availability",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "What will it do?",
        id: "OTLJo7MGLP",
        description: "Statsig integration FAQ about behaviour",
      }),
      answer: defineMessage({
        defaultMessage:
          "Connect Statsig so localised copy can ship behind feature flags and experiments without leaving Hyperlocalise.",
        id: "7TV391WOoN",
        description: "Statsig integration FAQ answer about behaviour",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "Will this replace Hyperlab?",
        id: "wJbfHhOMyE",
        description: "Statsig integration FAQ about Hyperlab",
      }),
      answer: defineMessage({
        defaultMessage:
          "No. Hyperlab is built in. Statsig is for teams that already run flags there and want localisation in that loop.",
        id: "hwVPENeUSz",
        description: "Statsig integration FAQ answer about Hyperlab",
      }),
    },
  ],
  ahrefs: [
    {
      question: defineMessage({
        defaultMessage: "How does Ahrefs help localisation?",
        id: "JqZLIsM3+H",
        description: "Ahrefs integration FAQ about value",
      }),
      answer: defineMessage({
        defaultMessage:
          "Keyword and ranking data feeds locale-aware planning so you localise pages that already have search demand.",
        id: "dU5KmzjPY2",
        description: "Ahrefs integration FAQ answer about value",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "Do we replace Ahrefs?",
        id: "4QE8I78wCs",
        description: "Ahrefs integration FAQ about replacement",
      }),
      answer: defineMessage({
        defaultMessage:
          "No. Ahrefs stays the SEO research tool. Hyperlocalise uses that research when it chooses what to translate.",
        id: "YypWLKFFnb",
        description: "Ahrefs integration FAQ answer about replacement",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "Can this pair with Contentful?",
        id: "lMAlStTUHn",
        description: "Ahrefs integration FAQ about Contentful",
      }),
      answer: defineMessage({
        defaultMessage:
          "Yes. Research in Ahrefs, write in Contentful, review in Hyperlocalise is a typical marketing loop.",
        id: "jyn3aiqbMx",
        description: "Ahrefs integration FAQ answer about Contentful",
      }),
    },
  ],
  semrush: [
    {
      question: defineMessage({
        defaultMessage: "How does Semrush help localisation?",
        id: "xEt5n9lgzi",
        description: "Semrush integration FAQ about value",
      }),
      answer: defineMessage({
        defaultMessage:
          "Keyword, ranking, and competitive research help you pick markets and pages before translation starts.",
        id: "4Et/2899JL",
        description: "Semrush integration FAQ answer about value",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "Do we replace Semrush?",
        id: "3OiHsyvr2W",
        description: "Semrush integration FAQ about replacement",
      }),
      answer: defineMessage({
        defaultMessage:
          "No. Semrush stays the SEO suite. Hyperlocalise consumes those signals in the localisation workflow.",
        id: "NUahm0mE6V",
        description: "Semrush integration FAQ answer about replacement",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "Is this useful without a CMS connector?",
        id: "2riNag/VFm",
        description: "Semrush integration FAQ about CMS",
      }),
      answer: defineMessage({
        defaultMessage:
          "Yes. You can still prioritise markets from Semrush data, then localise files from GitHub or a TMS.",
        id: "D8gLfvrW2N",
        description: "Semrush integration FAQ answer about CMS",
      }),
    },
  ],
  braze: [
    {
      question: defineMessage({
        defaultMessage: "Does Hyperlocalise change our live Braze messages?",
        id: "Lc7QTwd2r+",
        description: "Braze integration FAQ question",
      }),
      answer: defineMessage({
        defaultMessage:
          "No. Import only reads from Braze. Push writes locale copies or language variants, leaves the source untouched, and never publishes or launches anything.",
        id: "c203k/1tDB",
        description: "Braze integration FAQ answer",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "Can we localise campaigns and Canvas, not just templates?",
        id: "re1Nm6+JSg",
        description: "Braze integration FAQ question",
      }),
      answer: defineMessage({
        defaultMessage:
          "Yes. One Braze connection covers both workflows: email templates with Content Blocks, and campaigns with Canvas steps. Run them as separate automations.",
        id: "hZljpXITVU",
        description: "Braze integration FAQ answer",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "What happens to Liquid and personalisation?",
        id: "Zm/ighP6it",
        description: "Braze integration FAQ question",
      }),
      answer: defineMessage({
        defaultMessage:
          "Liquid tags, links, and layout are locked during translation, so reviewers only edit customer-facing text and the message still renders correctly.",
        id: "ofa6/MR7XN",
        description: "Braze integration FAQ answer",
      }),
    },
  ],
  iterable: [
    {
      question: defineMessage({
        defaultMessage: "Which Iterable content can we translate?",
        id: "rWJHcTMyoJ",
        description: "Iterable integration FAQ question",
      }),
      answer: defineMessage({
        defaultMessage:
          "Email, in-app, push, and SMS templates, plus snippets. Campaign and journey definitions stay in Iterable and keep using the templates you localise.",
        id: "jy9DxP9Gg4",
        description: "Iterable integration FAQ answer",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "How does Iterable pick the right language?",
        id: "mmbxF2J1jG",
        description: "Iterable integration FAQ question",
      }),
      answer: defineMessage({
        defaultMessage:
          "Each translation is stored as a locale on the same template. Iterable matches it to the locale field on the user profile at send time.",
        id: "GUoCXF9pTj",
        description: "Iterable integration FAQ answer",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "Does import change anything in Iterable?",
        id: "ECTKGQ/kYf",
        description: "Iterable integration FAQ question",
      }),
      answer: defineMessage({
        defaultMessage:
          "No. Import only reads templates. Push is a separate action you run after review.",
        id: "3NieJm1I6r",
        description: "Iterable integration FAQ answer",
      }),
    },
  ],
  "customer-io": [
    {
      question: defineMessage({
        defaultMessage: "Which Customer.io messages are supported?",
        id: "OaDAoLkgef",
        description: "Customer.io integration FAQ question",
      }),
      answer: defineMessage({
        defaultMessage:
          "Campaigns, newsletters, broadcasts, and transactional messages, across email, in-app, push, SMS, WhatsApp, and Slack actions.",
        id: "Nrw+QXbfD8",
        description: "Customer.io integration FAQ answer",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "Do we need to set up languages in Customer.io first?",
        id: "EAm8tchUnF",
        description: "Customer.io integration FAQ question",
      }),
      answer: defineMessage({
        defaultMessage:
          "Yes for most messages. Add each language to the message before pushing. Design Studio emails are the exception: push adds a missing language for you.",
        id: "McGz1jG2L2",
        description: "Customer.io integration FAQ answer",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "Will this publish our emails?",
        id: "i/5jJBCJzW",
        description: "Customer.io integration FAQ question",
      }),
      answer: defineMessage({
        defaultMessage:
          "No. Translations go back as drafts or language variants. You publish and send from Customer.io as usual.",
        id: "B1ehD7h/nB",
        description: "Customer.io integration FAQ answer",
      }),
    },
  ],
  hubspot: [
    {
      question: defineMessage({
        defaultMessage: "Which HubSpot content is supported?",
        id: "C6rxiBc9RY",
        description: "HubSpot integration FAQ question",
      }),
      answer: defineMessage({
        defaultMessage:
          "Marketing emails, blog posts, and forms. Landing pages and website pages are not supported yet.",
        id: "3fU6O7MCUr",
        description: "HubSpot integration FAQ answer",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "Does Hyperlocalise publish to HubSpot?",
        id: "kIv+W3wSid",
        description: "HubSpot integration FAQ question",
      }),
      answer: defineMessage({
        defaultMessage:
          "No. Push writes unpublished copies and blog language variations. You review and publish them in HubSpot.",
        id: "4lA7irZY2Q",
        description: "HubSpot integration FAQ answer",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "Can we reuse translations already in HubSpot?",
        id: "Pd+YF6Pa8S",
        description: "HubSpot integration FAQ question",
      }),
      answer: defineMessage({
        defaultMessage:
          "Yes. When a locale copy already exists, import can bring it in as an approved translation so your team does not translate it twice.",
        id: "dM2DT1g73B",
        description: "HubSpot integration FAQ answer",
      }),
    },
  ],
  mailchimp: [
    {
      question: defineMessage({
        defaultMessage: "Which Mailchimp content can we translate?",
        id: "AcJ0GnfGPD",
        description: "Mailchimp integration FAQ question",
      }),
      answer: defineMessage({
        defaultMessage:
          "Regular campaigns and code-your-own HTML templates. Subject line, preview text, and from name are included.",
        id: "PK9hlgWE/q",
        description: "Mailchimp integration FAQ answer",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "Will Hyperlocalise send our campaigns?",
        id: "hNgYkVGPEe",
        description: "Mailchimp integration FAQ question",
      }),
      answer: defineMessage({
        defaultMessage:
          "No. Push creates draft copies only. You review audiences and send from Mailchimp.",
        id: "+sQRq/qwAO",
        description: "Mailchimp integration FAQ answer",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "Which audience do translated campaigns use?",
        id: "afkDtMtYXQ",
        description: "Mailchimp integration FAQ question",
      }),
      answer: defineMessage({
        defaultMessage:
          "The source campaign's audience when it has one, otherwise your account's first audience and its campaign defaults. You can change it in Mailchimp before sending.",
        id: "/q82Kf2sp+",
        description: "Mailchimp integration FAQ answer",
      }),
    },
  ],
  loops: [
    {
      question: defineMessage({
        defaultMessage: "Which Loops emails are supported?",
        id: "SxRnDLyExq",
        description: "Loops integration FAQ question",
      }),
      answer: defineMessage({
        defaultMessage: "Transactional emails, campaigns, and workflow emails.",
        id: "6Q+CdP+Iak",
        description: "Loops integration FAQ answer",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "Does push change our live emails?",
        id: "3XgYCE19u/",
        description: "Loops integration FAQ question",
      }),
      answer: defineMessage({
        defaultMessage:
          "No. Each locale is pushed as a separate unpublished copy. Publish it in Loops when you are happy with it.",
        id: "3jDjrtCqpc",
        description: "Loops integration FAQ answer",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "How are regional locales handled?",
        id: "w5ZS9IzcLd",
        description: "Loops integration FAQ question",
      }),
      answer: defineMessage({
        defaultMessage:
          "Loops stores a two-letter language code, so fr-FR is sent as fr. The copy keeps the full locale tag in its name so regional versions stay easy to tell apart.",
        id: "QzKITwce9X",
        description: "Loops integration FAQ answer",
      }),
    },
  ],
  webflow: [
    {
      question: defineMessage({
        defaultMessage: "Which Webflow content is supported?",
        id: "LGHm5c7KRm",
        description: "Webflow integration FAQ question",
      }),
      answer: defineMessage({
        defaultMessage:
          "CMS collection items. Pick the collections you want, and changed items are imported on each run.",
        id: "nBfN/mFwkj",
        description: "Webflow integration FAQ answer",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "Does Hyperlocalise publish our site?",
        id: "f1oQhaBj1Z",
        description: "Webflow integration FAQ question",
      }),
      answer: defineMessage({
        defaultMessage:
          "No. Import never publishes. Push writes approved translations to your Webflow locales, and you publish from Webflow.",
        id: "dhcxcZeC2N",
        description: "Webflow integration FAQ answer",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "Do we need Webflow Localization?",
        id: "J6IXvneAhk",
        description: "Webflow integration FAQ question",
      }),
      answer: defineMessage({
        defaultMessage:
          "Yes. Translations are written to Webflow locales, so add the locales you need to your site first.",
        id: "4B0pmJrYuA",
        description: "Webflow integration FAQ answer",
      }),
    },
  ],
  storyblok: [
    {
      question: defineMessage({
        defaultMessage: "Which Storyblok setup do we need?",
        id: "VdSAAY3I9w",
        description: "Storyblok integration FAQ question",
      }),
      answer: defineMessage({
        defaultMessage:
          "Field-level translation, with the languages added to your space. Your plan must include Storyblok's translatable field export and import.",
        id: "kQ7n8dLkWt",
        description: "Storyblok integration FAQ answer",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "Which fields get translated?",
        id: "LXCRPDn0Pv",
        description: "Storyblok integration FAQ question",
      }),
      answer: defineMessage({
        defaultMessage:
          "Only fields marked Translatable in each block schema. Other fields are not imported.",
        id: "LD3DLCY7IR",
        description: "Storyblok integration FAQ answer",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "Does import change our stories?",
        id: "61i/WmbBsj",
        description: "Storyblok integration FAQ question",
      }),
      answer: defineMessage({
        defaultMessage:
          "No. Import only reads. Push writes approved translations back to the stories when you run it.",
        id: "XoHGUdHRsc",
        description: "Storyblok integration FAQ answer",
      }),
    },
  ],
  "google-drive": [
    {
      question: defineMessage({
        defaultMessage: "Which file types are supported?",
        id: "Up7E4zFuE+",
        description: "Google Drive integration FAQ question",
      }),
      answer: defineMessage({
        defaultMessage:
          "Google Docs, Sheets, and Slides, plus PDFs and plain files stored in the folders you connect.",
        id: "fbtgAQKINt",
        description: "Google Drive integration FAQ answer",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "Do translations overwrite our source files?",
        id: "UyvApNTsNj",
        description: "Google Drive integration FAQ question",
      }),
      answer: defineMessage({
        defaultMessage:
          "No. Approved translations are written as separate files using the naming or folder pattern you choose.",
        id: "gfM1eNIq4l",
        description: "Google Drive integration FAQ answer",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "How often are files checked?",
        id: "011HCPjh14",
        description: "Google Drive integration FAQ question",
      }),
      answer: defineMessage({
        defaultMessage:
          "The automation runs on a schedule, daily by default, or whenever you choose Run now.",
        id: "W2X99q810D",
        description: "Google Drive integration FAQ answer",
      }),
    },
  ],
  "google-search-console": [
    {
      question: defineMessage({
        defaultMessage: "Do we need Search Console set up already?",
        id: "NN0bvlbxNJ",
        description: "Google Search Console integration FAQ question",
      }),
      answer: defineMessage({
        defaultMessage:
          "Yes. The domain must be a verified property in Google Search Console, and you sign in with a Google account that can access it.",
        id: "aYO/NYNLMU",
        description: "Google Search Console integration FAQ answer",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "Does Hyperlocalise change our site or Search Console?",
        id: "spEk7yCuIY",
        description: "Google Search Console integration FAQ question",
      }),
      answer: defineMessage({
        defaultMessage:
          "No. It only reads search performance and inspection results. Fixes go through your normal translation and publishing workflow.",
        id: "cIENUdYALr",
        description: "Google Search Console integration FAQ answer",
      }),
    },
    {
      question: defineMessage({
        defaultMessage: "How is this different from Ahrefs or Semrush data?",
        id: "fo730mIuMB",
        description: "Google Search Console integration FAQ question",
      }),
      answer: defineMessage({
        defaultMessage:
          "Search Console shows the clicks Google actually recorded for your site. Ahrefs and Semrush add estimates and competitor research on top.",
        id: "wlTmM4FVks",
        description: "Google Search Console integration FAQ answer",
      }),
    },
  ],
} as const satisfies Partial<Record<IntegrationCatalogSlug, readonly IntegrationFaqDescriptor[]>>;

export function getIntegrationFaqDescriptors(slug: string): readonly IntegrationFaqDescriptor[] {
  if (slug in integrationFaqCopy) {
    return integrationFaqCopy[slug as keyof typeof integrationFaqCopy];
  }

  return [];
}
