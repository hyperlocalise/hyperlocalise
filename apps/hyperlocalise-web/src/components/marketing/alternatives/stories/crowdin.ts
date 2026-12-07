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
import { defineMessages } from "@formatjs/intl";

import type { AlternativeStory } from "../alternative-types";

const m = defineMessages({
  heroHeadline: {
    defaultMessage: "The Crowdin alternative for teams entering new markets",
    id: "kudsudcZ0N",
    description: "Crowdin alternative page: hero headline",
  },
  heroBody: {
    defaultMessage:
      "Keep your translation memory, glossaries and file formats. Add guideline checks, market research, creative localisation and review workflows without waiting for an Enterprise contract or a marketplace app.",
    id: "365hv53lyE",
    description: "Crowdin alternative page: hero body",
  },
  assetTm: {
    defaultMessage: "Translation memory",
    id: "08QVyVFR23",
    description: "Crowdin alternative page: hero animation asset, translation memory",
  },
  assetGlossary: {
    defaultMessage: "Glossary terms",
    id: "RaZtAAyHWz",
    description: "Crowdin alternative page: hero animation asset, glossary",
  },
  assetProjects: {
    defaultMessage: "Projects and branches",
    id: "s2JDyokaGb",
    description: "Crowdin alternative page: hero animation asset, projects",
  },
  assetLocales: {
    defaultMessage: "Target locales",
    id: "lXLRDeNfTb",
    description: "Crowdin alternative page: hero animation asset, locales",
  },
  reasonsTitle: {
    defaultMessage: "Why teams look beyond Crowdin",
    id: "TBJOxmjAZX",
    description: "Crowdin alternative page: reasons section title",
  },
  reason0Title: {
    defaultMessage: "The workflow you need sits behind Enterprise",
    id: "7+FbvDtwch",
    description: "Crowdin alternative page: reason 1 title",
  },
  reason0Body: {
    defaultMessage:
      "Multi-step workflows, vendor management, custom QA checks and SAML single sign-on are Crowdin Enterprise features. Teams outgrow the self-serve plans before they're ready for an Enterprise contract.",
    id: "UKUgo6qU5S",
    description: "Crowdin alternative page: reason 1 body",
  },
  reason1Title: {
    defaultMessage: "Key features arrive as marketplace apps",
    id: "p3NRJkPuuD",
    description: "Crowdin alternative page: reason 2 title",
  },
  reason1Body: {
    defaultMessage:
      "MQM quality scoring, transcreation and dubbing come from third-party apps, each with its own setup, billing and support. The stack gets harder to reason about with every app you add.",
    id: "BCuaDk0zyn",
    description: "Crowdin alternative page: reason 2 body",
  },
  reason2Title: {
    defaultMessage: "Brand rules live in a style guide field",
    id: "xzGvRnTOQh",
    description: "Crowdin alternative page: reason 3 title",
  },
  reason2Body: {
    defaultMessage:
      "Your real guidelines are in Google Drive, Notion or SharePoint, and legal keeps its own policy documents. Copying them into a text box means they drift, and nothing checks drafts against them before they ship.",
    id: "C+YYgl17Y/",
    description: "Crowdin alternative page: reason 3 body",
  },
  reason3Title: {
    defaultMessage: "Translation stops at the file",
    id: "j80S1qrEqe",
    description: "Crowdin alternative page: reason 4 title",
  },
  reason3Body: {
    defaultMessage:
      "Crowdin gets strings translated. Whether a market searches for those words, whether the page renders right-to-left, and whether the ad works in Japan are questions for other tools.",
    id: "a+FeXjmUxu",
    description: "Crowdin alternative page: reason 4 body",
  },
  shiftTitle: {
    defaultMessage: "From translated strings to market-ready launches",
    id: "jGriXdhCDF",
    description: "Crowdin alternative page: before and after section title",
  },
  shiftBefore0: {
    defaultMessage: "Workflows, vendors and custom QA wait for an Enterprise upgrade.",
    id: "0jTM0VKz7f",
    description: "Crowdin alternative page: before list item 1",
  },
  shiftBefore1: {
    defaultMessage: "Dubbing, transcreation and quality scoring each need a separate app.",
    id: "lzq5fR9ED/",
    description: "Crowdin alternative page: before list item 2",
  },
  shiftBefore2: {
    defaultMessage: "Guidelines are copied into a style guide and checked by eye.",
    id: "3QomDzibYp",
    description: "Crowdin alternative page: before list item 3",
  },
  shiftBefore3: {
    defaultMessage: "Market research and site audits happen in other tools, if at all.",
    id: "tHDa/R3wYm",
    description: "Crowdin alternative page: before list item 4",
  },
  shiftAfter0: {
    defaultMessage: "Chained tasks, vendor roles and review gates without an Enterprise contract.",
    id: "Z8MJWvTP6Q",
    description: "Crowdin alternative page: after list item 1",
  },
  shiftAfter1: {
    defaultMessage: "MQM scoring, subtitles, dubbing and image copy built in.",
    id: "z8CLQ6iAHO",
    description: "Crowdin alternative page: after list item 2",
  },
  shiftAfter2: {
    defaultMessage:
      "Guidelines read from Drive, Notion and SharePoint, and checked before publish.",
    id: "Shj70GhkTz",
    description: "Crowdin alternative page: after list item 3",
  },
  shiftAfter3: {
    defaultMessage: "Keyword research, AI visibility and a live-site audit for each market.",
    id: "1Vsz+kUrDn",
    description: "Crowdin alternative page: after list item 4",
  },
  rowTmsLabel: {
    defaultMessage: "Editor, translation memory and glossary",
    id: "uI7CvrQJCU",
    description: "Crowdin alternative page: comparison row label",
  },
  rowTmsCompetitor: {
    defaultMessage: "Mature editor, TM, glossaries and branches",
    id: "wtFH2KWfvN",
    description: "Crowdin alternative page: comparison cell for Crowdin, TMS basics",
  },
  rowTmsHyperlocalise: {
    defaultMessage: "Full editor, TM, glossaries, branches and templates",
    id: "+NtW88s1qc",
    description: "Crowdin alternative page: comparison cell for Hyperlocalise, TMS basics",
  },
  rowWorkflowLabel: {
    defaultMessage: "Review workflows and vendor access",
    id: "l6jZlxYcEB",
    description: "Crowdin alternative page: comparison row label",
  },
  rowWorkflowCompetitor: {
    defaultMessage: "Enterprise plan",
    id: "ED0QWjYF3I",
    description: "Crowdin alternative page: comparison cell for Crowdin, workflows",
  },
  rowWorkflowHyperlocalise: {
    defaultMessage: "Included, no Enterprise contract",
    id: "xhhMwyWDKN",
    description: "Crowdin alternative page: comparison cell for Hyperlocalise, workflows",
  },
  rowQualityLabel: {
    defaultMessage: "MQM quality scoring",
    id: "mbpGKElpwM",
    description: "Crowdin alternative page: comparison row label",
  },
  rowQualityCompetitor: {
    defaultMessage: "Through a marketplace app",
    id: "uRY8jcrwwH",
    description: "Crowdin alternative page: comparison cell for Crowdin, quality scoring",
  },
  rowQualityHyperlocalise: {
    defaultMessage: "Built in, on every segment",
    id: "4P2z211k3w",
    description: "Crowdin alternative page: comparison cell for Hyperlocalise, quality scoring",
  },
  rowGuidelinesLabel: {
    defaultMessage: "Checks against your own guidelines",
    id: "RrK9NoQOOB",
    description: "Crowdin alternative page: comparison row label",
  },
  rowGuidelinesCompetitor: {
    defaultMessage: "Style guide field",
    id: "oNR80CvfKB",
    description: "Crowdin alternative page: comparison cell for Crowdin, guidelines",
  },
  rowGuidelinesHyperlocalise: {
    defaultMessage: "Reads Drive, Notion and SharePoint",
    id: "+qseYUAjLp",
    description: "Crowdin alternative page: comparison cell for Hyperlocalise, guidelines",
  },
  rowCreativeLabel: {
    defaultMessage: "Images, subtitles and dubbing",
    id: "hN42TZ1Qxz",
    description: "Crowdin alternative page: comparison row label",
  },
  rowCreativeCompetitor: {
    defaultMessage: "Third-party apps",
    id: "bJ+g2MYG7/",
    description: "Crowdin alternative page: comparison cell for Crowdin, creative",
  },
  rowCreativeHyperlocalise: {
    defaultMessage: "Native in the Mac app",
    id: "qw/CXdUQ2R",
    description: "Crowdin alternative page: comparison cell for Hyperlocalise, creative",
  },
  rowResearchLabel: {
    defaultMessage: "Market research and site audits",
    id: "mBbTdeFnPb",
    description: "Crowdin alternative page: comparison row label",
  },
  rowResearchCompetitor: {
    defaultMessage: "Not listed",
    id: "CejE1jIpIp",
    description: "Crowdin alternative page: comparison cell for Crowdin, market research",
  },
  rowResearchHyperlocalise: {
    defaultMessage: "Keywords, AI visibility, live audit",
    id: "dLM0vpjoVn",
    description: "Crowdin alternative page: comparison cell for Hyperlocalise, market research",
  },
  rowCommunityLabel: {
    defaultMessage: "Community and crowdsourced translation",
    id: "e6SDyBXl5P",
    description: "Crowdin alternative page: comparison row label",
  },
  rowCommunityCompetitor: {
    defaultMessage: "A core strength",
    id: "caL3iwPs1X",
    description: "Crowdin alternative page: comparison cell for Crowdin, community translation",
  },
  rowCommunityHyperlocalise: {
    defaultMessage: "Not a focus",
    id: "PPbFi/vOk+",
    description:
      "Crowdin alternative page: comparison cell for Hyperlocalise, community translation",
  },
  migrationTitle: {
    defaultMessage: "Switch from Crowdin without a big-bang migration",
    id: "MUxh+1U36P",
    description: "Crowdin alternative page: migration section title",
  },
  migrationBody: {
    defaultMessage:
      "Hyperlocalise connects to Crowdin directly. Start on top of it, prove the value on one project, then move at your own pace.",
    id: "Hi7suAzESN",
    description: "Crowdin alternative page: migration section body",
  },
  step0Title: {
    defaultMessage: "Connect your Crowdin workspace",
    id: "ljNGkgup5P",
    description: "Crowdin alternative page: migration step 1 title",
  },
  step0Body: {
    defaultMessage:
      "Sign in to Crowdin and pick the projects to bring in. They open in the Hyperlocalise editor, automations and QA straight away.",
    id: "RTxrfnjK+h",
    description: "Crowdin alternative page: migration step 1 body",
  },
  step0Duration: {
    defaultMessage: "Day 1",
    id: "obPRJzPie2",
    description: "Crowdin alternative page: migration step 1 duration",
  },
  step0VisualTitle: {
    defaultMessage: "Connected Crowdin projects",
    id: "OoBTMYwxH1",
    description: "Crowdin alternative page: migration step 1 visual title",
  },
  step0VisualItem0: {
    defaultMessage: "Mobile app",
    id: "tb/4ObHop1",
    description: "Crowdin alternative page: migration step 1 visual, sample project name",
  },
  step0VisualItem0Meta: {
    defaultMessage: "14 locales · 3 branches",
    id: "ebEQpyBobz",
    description: "Crowdin alternative page: migration step 1 visual, sample project meta",
  },
  step0VisualItem1: {
    defaultMessage: "Marketing site",
    id: "jvaTbay1Lo",
    description: "Crowdin alternative page: migration step 1 visual, sample project name",
  },
  step0VisualItem1Meta: {
    defaultMessage: "9 locales",
    id: "WUBaMMV+aJ",
    description: "Crowdin alternative page: migration step 1 visual, sample project meta",
  },
  step0VisualItem2: {
    defaultMessage: "Help centre",
    id: "cQVPLrb9wy",
    description: "Crowdin alternative page: migration step 1 visual, sample project name",
  },
  step0VisualItem2Meta: {
    defaultMessage: "Syncing 6 locales",
    id: "AgsudtzCDe",
    description: "Crowdin alternative page: migration step 1 visual, sample project meta",
  },
  step1Title: {
    defaultMessage: "Copy your memory and glossaries",
    id: "PfnNhcTe1z",
    description: "Crowdin alternative page: migration step 2 title",
  },
  step1Body: {
    defaultMessage:
      "Pick a Crowdin glossary or translation memory and copy it into Hyperlocalise. No manual exports: it arrives as TBX or TMX and merges into your workspace resources.",
    id: "6yrUGB9rZ7",
    description: "Crowdin alternative page: migration step 2 body",
  },
  step1Duration: {
    defaultMessage: "Day 1 to 2",
    id: "W0Vp+rbNpE",
    description: "Crowdin alternative page: migration step 2 duration",
  },
  step1VisualTitle: {
    defaultMessage: "Imported from Crowdin",
    id: "jQVNn8tOcq",
    description: "Crowdin alternative page: migration step 2 visual title",
  },
  step1VisualSubtitle: {
    defaultMessage: "Merged into workspace resources",
    id: "VdgwLfegQr",
    description: "Crowdin alternative page: migration step 2 visual subtitle",
  },
  step1VisualMetricTm: {
    defaultMessage: "TM segments",
    id: "TLwiRcRw9F",
    description: "Crowdin alternative page: migration step 2 visual metric label",
  },
  step1VisualMetricTerms: {
    defaultMessage: "Glossary terms",
    id: "JX+/yIC/G8",
    description: "Crowdin alternative page: migration step 2 visual metric label",
  },
  step1VisualMetricLocales: {
    defaultMessage: "Locales",
    id: "uLZ8oxnX9v",
    description: "Crowdin alternative page: migration step 2 visual metric label",
  },
  step2Title: {
    defaultMessage: "Run both side by side",
    id: "m8l1OODdv7",
    description: "Crowdin alternative page: migration step 3 title",
  },
  step2Body: {
    defaultMessage:
      "Translators can stay in Crowdin while you add guideline checks, market research and Hyperlocalise for Mac. The CLI reads your existing crowdin.yml, so release scripts keep working.",
    id: "ZsIdA+0z0c",
    description: "Crowdin alternative page: migration step 3 body",
  },
  step2Duration: {
    defaultMessage: "Weeks 1 to 3",
    id: "K545jHT+U2",
    description: "Crowdin alternative page: migration step 3 duration",
  },
  step3Title: {
    defaultMessage: "Move projects when you're ready",
    id: "IzIAGKEoSa",
    description: "Crowdin alternative page: migration step 4 title",
  },
  step3Body: {
    defaultMessage:
      "Create native projects from a template, one at a time, with the memory and glossaries you already copied. Or keep Crowdin as your system of record for good. Both work.",
    id: "Lc8hoen0bz",
    description: "Crowdin alternative page: migration step 4 body",
  },
  step3Duration: {
    defaultMessage: "Week 4 onwards",
    id: "8Oa89ZFRTk",
    description: "Crowdin alternative page: migration step 4 duration",
  },
  step3VisualTitle: {
    defaultMessage: "Native project · Mobile app",
    id: "sLZn/UVD/4",
    description: "Crowdin alternative page: migration step 4 visual title",
  },
  step3VisualSubtitle: {
    defaultMessage: "Created from your Crowdin template",
    id: "+y+OaVdv5w",
    description: "Crowdin alternative page: migration step 4 visual subtitle",
  },
  keepTitle: {
    defaultMessage: "Everything you built in Crowdin comes with you",
    id: "dAGpfWYo9q",
    description: "Crowdin alternative page: keep section title",
  },
  keep0: {
    defaultMessage: "Translation memory, as TMX",
    id: "25OYO97ZyC",
    description: "Crowdin alternative page: keep list item",
  },
  keep1: {
    defaultMessage: "Glossaries and forbidden terms, as TBX",
    id: "HKrqrzz0gh",
    description: "Crowdin alternative page: keep list item",
  },
  keep2: {
    defaultMessage: "Your crowdin.yml and release scripts",
    id: "HS+0CL8h9t",
    description: "Crowdin alternative page: keep list item",
  },
  keep3: {
    defaultMessage: "Your GitHub, GitLab or Bitbucket setup",
    id: "MzuYxtytPl",
    description: "Crowdin alternative page: keep list item",
  },
  keep4: {
    defaultMessage: "File formats from ICU to XLIFF",
    id: "FMbeuPK0Fl",
    description: "Crowdin alternative page: keep list item",
  },
  keep5: {
    defaultMessage: "Translators, reviewers and vendors",
    id: "ojkPJ+dgLU",
    description: "Crowdin alternative page: keep list item",
  },
  gainsTitle: {
    defaultMessage: "What you get that Crowdin doesn't include",
    id: "WP3ZdTEI3l",
    description: "Crowdin alternative page: gains section title",
  },
  gain0Title: {
    defaultMessage: "Workflows without Enterprise",
    id: "ZGU7pSco4Z",
    description: "Crowdin alternative page: gain card title",
  },
  gain0Body: {
    defaultMessage:
      "Translate, proofread and post-edit run in order. Vendors only see their own languages, and a workflow can pause until the right reviewer signs off.",
    id: "E9Cpeoek2F",
    description: "Crowdin alternative page: gain card body",
  },
  gain1Title: {
    defaultMessage: "Quality scoring, built in",
    id: "j4c9DFdKal",
    description: "Crowdin alternative page: gain card title",
  },
  gain1Body: {
    defaultMessage:
      "Every segment gets an MQM score with errors marked by type and severity. Reviewers can add or reclassify errors, and findings become tracked issues.",
    id: "L+vD7ZZ/2J",
    description: "Crowdin alternative page: gain card body",
  },
  gain2Title: {
    defaultMessage: "Guidelines that check themselves",
    id: "oTcmV3Ouno",
    description: "Crowdin alternative page: gain card title",
  },
  gain2Body: {
    defaultMessage:
      "Point Hyperlocalise at the brand guide in Notion or the policy PDF in SharePoint. Drafts are checked against them before anything ships.",
    id: "MRG03TvvBc",
    description: "Crowdin alternative page: gain card body",
  },
  gain3Title: {
    defaultMessage: "Creative without extra apps",
    id: "zmMP72DD0Y",
    description: "Crowdin alternative page: gain card title",
  },
  gain3Body: {
    defaultMessage:
      "Iris rewrites the copy in images, adds subtitles, dubs video with saved voices and checks each locale's layout.",
    id: "lJ7p04/Ll3",
    description: "Crowdin alternative page: gain card body",
  },
  gain4Title: {
    defaultMessage: "Research for every market",
    id: "bGvk1cUGSs",
    description: "Crowdin alternative page: gain card title",
  },
  gain4Body: {
    defaultMessage:
      "See what each market searches for, where you rank, and how AI assistants answer about you, then feed those terms into your glossary.",
    id: "OfMapgDkzn",
    description: "Crowdin alternative page: gain card body",
  },
  gain5Title: {
    defaultMessage: "Web OTA on your own storage",
    id: "/tWuXH6f0V",
    description: "Crowdin alternative page: gain card title",
  },
  gain5Body: {
    defaultMessage:
      "Ship translations over the air to react-intl, next-intl, i18next, vue-i18n and svelte-i18n apps, from our CDN or your own S3 bucket.",
    id: "ChhFX6/2cI",
    description: "Crowdin alternative page: gain card body",
  },
  pricingCompetitor: {
    defaultMessage:
      "Crowdin's self-serve plans cover the editor, memory and AI translation. Workflows, vendors, custom QA and SAML are on Enterprise, and many add-ons are marketplace apps billed by their makers.",
    id: "WufPVFzFvu",
    description: "Crowdin alternative page: how Crowdin pricing works",
  },
  pricingMeter0: {
    defaultMessage: "Enterprise for workflows and vendors",
    id: "HJ/RkaKQmT",
    description: "Crowdin alternative page: Crowdin pricing chip",
  },
  pricingMeter1: {
    defaultMessage: "Marketplace apps billed separately",
    id: "fWB22TEBwc",
    description: "Crowdin alternative page: Crowdin pricing chip",
  },
  pricingMeter2: {
    defaultMessage: "SAML on Enterprise",
    id: "yB9sKPW8k2",
    description: "Crowdin alternative page: Crowdin pricing chip",
  },
  pricingHyperlocalise: {
    defaultMessage:
      "Hyperlocalise plans include the TMS, review workflows, quality scoring and guidelines, with no marketplace to shop. AI usage draws down a monthly credit at model rates, so you see exactly what each translation cost.",
    id: "dMTgAl7QQ9",
    description: "Crowdin alternative page: how Hyperlocalise pricing works",
  },
  timelineTitle: {
    defaultMessage: "Your first month after leaving Crowdin",
    id: "4lg7lpSWe/",
    description: "Crowdin alternative page: timeline section title",
  },
  timelineBody: {
    defaultMessage:
      "A typical switch for a product team with one app, a marketing site and a help centre.",
    id: "61xdo4iQjz",
    description: "Crowdin alternative page: timeline section body",
  },
  event0Time: {
    defaultMessage: "Day 1",
    id: "Htd1LXhaTg",
    description: "Crowdin alternative page: timeline event 1 time",
  },
  event0Title: {
    defaultMessage: "Crowdin connected, nothing changed for translators",
    id: "feBFsSx5jk",
    description: "Crowdin alternative page: timeline event 1 title",
  },
  event0Body: {
    defaultMessage:
      "Projects show up in Hyperlocalise. Translators keep working in Crowdin while you look around.",
    id: "t17cy9yiaD",
    description: "Crowdin alternative page: timeline event 1 body",
  },
  event1Time: {
    defaultMessage: "Week 1",
    id: "EjHA5wXXER",
    description: "Crowdin alternative page: timeline event 2 time",
  },
  event1Title: {
    defaultMessage: "Guidelines and glossary in place",
    id: "IZ0c7rfoqT",
    description: "Crowdin alternative page: timeline event 2 title",
  },
  event1Body: {
    defaultMessage:
      "Memory and glossaries copied over. Your brand guide in Notion is linked, and the first guideline check flags three off-brand headlines.",
    id: "vs9fLvUm44",
    description: "Crowdin alternative page: timeline event 2 body",
  },
  event2Time: {
    defaultMessage: "Week 2",
    id: "0foEsE0TWN",
    description: "Crowdin alternative page: timeline event 3 time",
  },
  event2Title: {
    defaultMessage: "First workflow live",
    id: "w7Rx+VgiE9",
    description: "Crowdin alternative page: timeline event 3 title",
  },
  event2Body: {
    defaultMessage:
      "New strings from GitHub are translated, scored and routed to a vendor reviewer automatically, no Enterprise upgrade needed.",
    id: "+vo4SLCr4M",
    description: "Crowdin alternative page: timeline event 3 body",
  },
  event3Time: {
    defaultMessage: "Week 4",
    id: "6+iwQP/ReP",
    description: "Crowdin alternative page: timeline event 4 time",
  },
  event3Title: {
    defaultMessage: "First project moved, or not",
    id: "xmGNMdvP3A",
    description: "Crowdin alternative page: timeline event 4 title",
  },
  event3Body: {
    defaultMessage:
      "Move the help centre to a native project, or keep everything in Crowdin and run Hyperlocalise on top. You decide with a month of evidence.",
    id: "gdw3C6cdCL",
    description: "Crowdin alternative page: timeline event 4 body",
  },
  stay0: {
    defaultMessage: "You run an open-source project and rely on community volunteers to translate.",
    id: "1meQlAIOqo",
    description: "Crowdin alternative page: reason to stay on Crowdin",
  },
  stay1: {
    defaultMessage: "Your workflow depends on specific apps from Crowdin's 700+ app marketplace.",
    id: "HStr2ZPdAr",
    description: "Crowdin alternative page: reason to stay on Crowdin",
  },
  stay2: {
    defaultMessage:
      "You mainly ship mobile apps and want Crowdin's iOS and Android over-the-air SDKs.",
    id: "e4bIR6FzzS",
    description: "Crowdin alternative page: reason to stay on Crowdin",
  },
  faq0Question: {
    defaultMessage: "Can I try Hyperlocalise without leaving Crowdin?",
    id: "Q2Lu1NzytC",
    description: "Crowdin alternative page: FAQ question",
  },
  faq0Answer: {
    defaultMessage:
      "Yes. Connect your Crowdin workspace and your projects open in the Hyperlocalise editor, automations and QA. Translators can keep working in Crowdin, and you can stay that way as long as you like.",
    id: "6FylM73m1D",
    description: "Crowdin alternative page: FAQ answer",
  },
  faq1Question: {
    defaultMessage: "How do I move my translation memory and glossaries from Crowdin?",
    id: "4unE4dcLxy",
    description: "Crowdin alternative page: FAQ question",
  },
  faq1Answer: {
    defaultMessage:
      "Pick a Crowdin glossary or memory from the connected workspace and copy it into Hyperlocalise. It's exported as TBX or TMX and imported for you, with glossaries merged into what you already have. You can also import TBX, CSV, XLSX or TMX files by hand.",
    id: "bma1M9tQD1",
    description: "Crowdin alternative page: FAQ answer",
  },
  faq2Question: {
    defaultMessage: "Will my crowdin.yml and CI scripts still work?",
    id: "sigUjpPU3X",
    description: "Crowdin alternative page: FAQ question",
  },
  faq2Answer: {
    defaultMessage:
      "The Hyperlocalise CLI has a Crowdin-compatible file mode that reads crowdin.yml and runs the same upload, download and status commands. When you move a project to Hyperlocalise, switch to i18n.yml and sync push and pull.",
    id: "sKDNkYlDUr",
    description: "Crowdin alternative page: FAQ answer",
  },
  faq3Question: {
    defaultMessage: "Do I need Enterprise for review workflows and vendors?",
    id: "m/81cXWzfR",
    description: "Crowdin alternative page: FAQ question",
  },
  faq3Answer: {
    defaultMessage:
      "No. Chained tasks, vendor roles limited to their own languages, review gates and quality scoring come without an Enterprise contract, and Growth adds visual automation workflows. Enterprise adds SSO, an SLA, custom limits and help with security reviews.",
    id: "qmkJwdfBRQ",
    description: "Crowdin alternative page: FAQ answer",
  },
  faq4Question: {
    defaultMessage: "Is Hyperlocalise good for open-source community translation?",
    id: "N/n1vFFzkn",
    description: "Crowdin alternative page: FAQ question",
  },
  faq4Answer: {
    defaultMessage:
      "It isn't our focus. If volunteers translate your project, Crowdin's community features are a strong fit. Hyperlocalise is built for companies launching products and campaigns in new markets.",
    id: "UgbUeArtAi",
    description: "Crowdin alternative page: FAQ answer",
  },
  ctaHeadline: {
    defaultMessage: "See your Crowdin projects in Hyperlocalise",
    id: "prenwNe39H",
    description: "Crowdin alternative page: closing CTA headline",
  },
  ctaBody: {
    defaultMessage:
      "Book a demo and we'll connect a Crowdin project live, copy over your memory, and show what changes for your next launch.",
    id: "m3zTxmlMEX",
    description: "Crowdin alternative page: closing CTA body",
  },
  cardSummary: {
    defaultMessage:
      "Keep your memory and crowdin.yml. Get workflows, quality scoring and creative without Enterprise or marketplace apps.",
    id: "FTRTxHTbxP",
    description: "Crowdin alternative card summary on the alternatives index",
  },
  metaTitle: {
    defaultMessage: "Crowdin Alternative: Workflows Without Enterprise | Hyperlocalise",
    id: "C8EQKZcuek",
    description: "Crowdin alternative page: meta title",
  },
  metaDescription: {
    defaultMessage:
      "Looking for a Crowdin alternative? Keep your TM, glossaries and crowdin.yml, run on top of Crowdin first, and get workflows, MQM scoring and creative localisation without an Enterprise contract.",
    id: "JOStvdU4AC",
    description: "Crowdin alternative page: meta description",
  },
  shortAnswer: {
    defaultMessage:
      "Crowdin is a mature TMS with a huge app marketplace and strong community translation. Hyperlocalise is the better fit when you need review workflows, quality scoring, creative and guideline checks without an Enterprise contract or a stack of apps. You can start on top of Crowdin before moving anything.",
    id: "6xK5TAQHSq",
    description: "Crowdin alternative page: short answer under the hero",
  },
  pricingExample: {
    defaultMessage:
      "By Crowdin's own worked example, a project this size fits its Pro plan at about $900 a year. Multi-step workflows, vendors and custom QA checks need Crowdin Enterprise, and dubbing or MQM scoring come from marketplace apps billed separately.",
    id: "oA4zI8Nfve",
    description: "Crowdin alternative page: Crowdin cost in the shared pricing worked example",
  },
});

export const crowdinAlternativeStory: AlternativeStory = {
  slug: "crowdin",
  hero: { headline: m.heroHeadline, body: m.heroBody },
  switchAssets: [
    { label: m.assetTm, value: "182,400" },
    { label: m.assetGlossary, value: "1,240" },
    { label: m.assetProjects, value: "3 · 7" },
    { label: m.assetLocales, value: "14" },
  ],
  reasons: {
    title: m.reasonsTitle,
    items: [
      { title: m.reason0Title, body: m.reason0Body },
      { title: m.reason1Title, body: m.reason1Body },
      { title: m.reason2Title, body: m.reason2Body },
      { title: m.reason3Title, body: m.reason3Body },
    ],
  },
  shift: {
    title: m.shiftTitle,
    before: [m.shiftBefore0, m.shiftBefore1, m.shiftBefore2, m.shiftBefore3],
    after: [m.shiftAfter0, m.shiftAfter1, m.shiftAfter2, m.shiftAfter3],
  },
  comparison: {
    rows: [
      {
        label: m.rowTmsLabel,
        competitor: m.rowTmsCompetitor,
        competitorSupport: "yes",
        hyperlocalise: m.rowTmsHyperlocalise,
      },
      {
        label: m.rowWorkflowLabel,
        competitor: m.rowWorkflowCompetitor,
        competitorSupport: "partial",
        hyperlocalise: m.rowWorkflowHyperlocalise,
      },
      {
        label: m.rowQualityLabel,
        competitor: m.rowQualityCompetitor,
        competitorSupport: "partial",
        hyperlocalise: m.rowQualityHyperlocalise,
      },
      {
        label: m.rowGuidelinesLabel,
        competitor: m.rowGuidelinesCompetitor,
        competitorSupport: "partial",
        hyperlocalise: m.rowGuidelinesHyperlocalise,
      },
      {
        label: m.rowCreativeLabel,
        competitor: m.rowCreativeCompetitor,
        competitorSupport: "partial",
        hyperlocalise: m.rowCreativeHyperlocalise,
      },
      {
        label: m.rowResearchLabel,
        competitor: m.rowResearchCompetitor,
        competitorSupport: "no",
        hyperlocalise: m.rowResearchHyperlocalise,
      },
      {
        label: m.rowCommunityLabel,
        competitor: m.rowCommunityCompetitor,
        competitorSupport: "yes",
        hyperlocalise: m.rowCommunityHyperlocalise,
        hyperlocaliseSupport: "no",
      },
    ],
  },
  migration: {
    title: m.migrationTitle,
    body: m.migrationBody,
    steps: [
      {
        title: m.step0Title,
        body: m.step0Body,
        duration: m.step0Duration,
        visual: {
          kind: "checklist",
          title: m.step0VisualTitle,
          items: [
            { label: m.step0VisualItem0, meta: m.step0VisualItem0Meta, status: "done" },
            { label: m.step0VisualItem1, meta: m.step0VisualItem1Meta, status: "done" },
            { label: m.step0VisualItem2, meta: m.step0VisualItem2Meta, status: "running" },
          ],
        },
      },
      {
        title: m.step1Title,
        body: m.step1Body,
        duration: m.step1Duration,
        visual: {
          kind: "metrics",
          title: m.step1VisualTitle,
          subtitle: m.step1VisualSubtitle,
          metrics: [
            { label: m.step1VisualMetricTm, value: "182,400", tone: "good" },
            { label: m.step1VisualMetricTerms, value: "1,240", tone: "good" },
            { label: m.step1VisualMetricLocales, value: "14", tone: "neutral" },
          ],
          bars: [
            { label: "de", value: 96 },
            { label: "fr", value: 92 },
            { label: "ja", value: 88 },
            { label: "es", value: 94 },
            { label: "pt-BR", value: 81 },
            { label: "ko", value: 76 },
          ],
        },
      },
      {
        title: m.step2Title,
        body: m.step2Body,
        duration: m.step2Duration,
        visual: {
          kind: "terminal",
          title: "~/app",
          lines: [
            { kind: "cmd", text: "hyperlocalise crowdin config validate" },
            { kind: "ok", text: "crowdin.yml is valid · 3 file groups" },
            { kind: "cmd", text: "hyperlocalise crowdin status --branch release-4.2" },
            { kind: "out", text: "de  100%   fr  100%   ja  97%   es  100%" },
            {
              kind: "cmd",
              text: "hyperlocalise crowdin download translations --language ja --export-only-approved",
            },
            { kind: "ok", text: "Wrote 12 files to src/locales/ja" },
          ],
        },
      },
      {
        title: m.step3Title,
        body: m.step3Body,
        duration: m.step3Duration,
        visual: {
          kind: "locales",
          title: m.step3VisualTitle,
          subtitle: m.step3VisualSubtitle,
          locales: [
            { code: "de-DE", progress: 100, status: "done" },
            { code: "fr-FR", progress: 100, status: "done" },
            { code: "ja-JP", progress: 92, status: "running" },
            { code: "es-ES", progress: 100, status: "done" },
            { code: "pt-BR", progress: 74, status: "running" },
          ],
        },
      },
    ],
  },
  keep: {
    title: m.keepTitle,
    items: [m.keep0, m.keep1, m.keep2, m.keep3, m.keep4, m.keep5],
  },
  gains: {
    title: m.gainsTitle,
    items: [
      { title: m.gain0Title, body: m.gain0Body, icon: "workflows" },
      { title: m.gain1Title, body: m.gain1Body, icon: "quality" },
      { title: m.gain2Title, body: m.gain2Body, icon: "guidelines" },
      { title: m.gain3Title, body: m.gain3Body, icon: "creative" },
      { title: m.gain4Title, body: m.gain4Body, icon: "research" },
      { title: m.gain5Title, body: m.gain5Body, icon: "developer" },
    ],
  },
  pricing: {
    competitor: m.pricingCompetitor,
    competitorMeters: [m.pricingMeter0, m.pricingMeter1, m.pricingMeter2],
    hyperlocalise: m.pricingHyperlocalise,
    example: m.pricingExample,
  },
  timeline: {
    title: m.timelineTitle,
    body: m.timelineBody,
    events: [
      { time: m.event0Time, title: m.event0Title, body: m.event0Body },
      { time: m.event1Time, title: m.event1Title, body: m.event1Body },
      { time: m.event2Time, title: m.event2Title, body: m.event2Body },
      { time: m.event3Time, title: m.event3Title, body: m.event3Body },
    ],
  },
  stayIf: [m.stay0, m.stay1, m.stay2],
  faqs: [
    { question: m.faq0Question, answer: m.faq0Answer },
    { question: m.faq1Question, answer: m.faq1Answer },
    { question: m.faq2Question, answer: m.faq2Answer },
    { question: m.faq3Question, answer: m.faq3Answer },
    { question: m.faq4Question, answer: m.faq4Answer },
  ],
  cta: { headline: m.ctaHeadline, body: m.ctaBody },
  shortAnswer: m.shortAnswer,
  cardSummary: m.cardSummary,
  metadata: { title: m.metaTitle, description: m.metaDescription },
};
