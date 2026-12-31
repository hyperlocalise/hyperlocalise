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
import type { IntegrationCopyDescriptors } from "@/lib/integrations/integration-catalog.types";

export const integrationCatalogCopy = {
  github: {
    name: defineMessage({
      defaultMessage: "GitHub",
      id: "nfT8bjMy/y",
      description: "GitHub integration name",
    }),
    tagline: defineMessage({
      defaultMessage:
        "Scan string changes in pull requests, flag missing translations, and open a fix PR.",
      id: "rOaswWH78H",
      description: "GitHub integration short description",
    }),
    headline: defineMessage({
      defaultMessage: "Catch missing translations before the GitHub PR merges",
      id: "3OrBbXW9b+",
      description: "GitHub integration marketing page headline",
    }),
    overview: [
      defineMessage({
        defaultMessage:
          "Connect GitHub so Hyperlocalise can inspect localized strings in your repositories, review merge requests, and open localization fixes without leaving your workflow.",
        id: "ab92TVAPLu",
        description: "GitHub integration marketing overview paragraph",
      }),
      defineMessage({
        defaultMessage:
          "Agents can trace product context from code, propose translation updates, and keep launch work tied to the branches your team already ships from.",
        id: "AtKc65O9SO",
        description: "GitHub integration marketing overview paragraph",
      }),
    ],
    productName: defineMessage({
      defaultMessage: "GitHub",
      id: "jO+ClUkLw4",
      description: "GitHub integration product name on marketing detail page",
    }),
    productDescription: defineMessage({
      defaultMessage:
        "Repository sync, localization-aware reviews, and agent-driven fix proposals.",
      id: "ChlCneXgIb",
      description: "GitHub integration product description on marketing detail page",
    }),
    metadataTitle: defineMessage({
      defaultMessage:
        "GitHub localization: catch missing translations before merge | Hyperlocalise",
      id: "UiyJbg7UfB",
      description: "GitHub integration marketing page meta title",
    }),
    metadataDescription: defineMessage({
      defaultMessage:
        "Scan GitHub pull requests for string changes, flag missing translations, and open localisation fix PRs without leaving your repo.",
      id: "cy6gCHqR4B",
      description: "GitHub integration marketing page meta description",
    }),
  },
  gitlab: {
    name: defineMessage({
      defaultMessage: "GitLab",
      id: "ufjLSLmtEV",
      description: "GitLab integration name on the integrations page",
    }),
    tagline: defineMessage({
      defaultMessage:
        "Scan GitLab.com projects for string changes and keep locale files on the branch you merge.",
      id: "5HHNFAwA7G",
      description: "GitLab integration description on the integrations page",
    }),
    headline: defineMessage({
      defaultMessage: "Catch missing translations before the GitLab merge request lands",
      id: "vpjAyC8z6D",
      description: "GitLab integration marketing page headline",
    }),
    overview: [
      defineMessage({
        defaultMessage:
          "GitLab support lets Hyperlocalise inspect localized strings from GitLab.com projects in chat and automations.",
        id: "LFgGU3vsZp",
        description: "GitLab integration marketing overview paragraph",
      }),
      defineMessage({
        defaultMessage:
          "Connect GitLab.com so Hyperlocalise can list your projects and clone them.",
        id: "9fXiOLt6ec",
        description: "GitLab integration marketing overview paragraph",
      }),
    ],
    productName: defineMessage({
      defaultMessage: "GitLab",
      id: "dISZOvfUvu",
      description: "GitLab integration product name on marketing detail page",
    }),
    productDescription: defineMessage({
      defaultMessage: "Repository sync and localization-aware reviews for GitLab projects.",
      id: "I0nHQkXg1u",
      description: "GitLab integration product description on marketing detail page",
    }),
    metadataTitle: defineMessage({
      defaultMessage: "GitLab localization for merge requests | Hyperlocalise",
      id: "jauo0VBGr9",
      description: "GitLab integration marketing page meta title",
    }),
    metadataDescription: defineMessage({
      defaultMessage:
        "Inspect GitLab.com projects for string changes, flag missing translations, and keep locale files on the branch you merge.",
      id: "pbVX5Edffu",
      description: "GitLab integration marketing page meta description",
    }),
  },
  bitbucket: {
    name: defineMessage({
      defaultMessage: "Bitbucket",
      id: "b9zvtNGNC3",
      description: "Bitbucket integration name on the integrations page",
    }),
    tagline: defineMessage({
      defaultMessage:
        "Sync Bitbucket Cloud locale files with your projects and get translations back as a pull request.",
      id: "xmryfZ+pUp",
      description: "Bitbucket integration description on the integrations page",
    }),
    headline: defineMessage({
      defaultMessage: "Keep Bitbucket locale files in step with your translations",
      id: "GvU4sJZxm7",
      description: "Bitbucket integration marketing page headline",
    }),
    overview: [
      defineMessage({
        defaultMessage:
          "Connect Bitbucket Cloud once for your workspace, then choose a repository in any project's Sync settings. Hyperlocalise pulls the source language files from the branch you choose.",
        id: "7EePDoDufO",
        description: "Bitbucket integration marketing overview paragraph",
      }),
      defineMessage({
        defaultMessage:
          "Approved translations go back as one pull request per sync, written in the same file shapes and language codes your repository already uses.",
        id: "ATp7lNBIyI",
        description: "Bitbucket integration marketing overview paragraph",
      }),
    ],
    productName: defineMessage({
      defaultMessage: "Bitbucket",
      id: "+R6sND1nNA",
      description: "Bitbucket integration product name on marketing detail page",
    }),
    productDescription: defineMessage({
      defaultMessage: "Repository file sync and translation pull requests for Bitbucket Cloud.",
      id: "Sm9k2LX9zg",
      description: "Bitbucket integration product description on marketing detail page",
    }),
    metadataTitle: defineMessage({
      defaultMessage: "Bitbucket localization with translation pull requests | Hyperlocalise",
      id: "lpAkBuMmtm",
      description: "Bitbucket integration marketing page meta title",
    }),
    metadataDescription: defineMessage({
      defaultMessage:
        "Sync Bitbucket Cloud locale files with Hyperlocalise projects and send approved translations back as a pull request.",
      id: "f5OUBYCgDX",
      description: "Bitbucket integration marketing page meta description",
    }),
  },
  slack: {
    name: defineMessage({
      defaultMessage: "Slack",
      id: "+/1g3fl+RL",
      description: "Slack integration name",
    }),
    tagline: defineMessage({
      defaultMessage: "Send review requests and launch blockers to the channel that owns the work.",
      id: "BwkmZvxgCd",
      description: "Slack integration short description",
    }),
    headline: defineMessage({
      defaultMessage: "Review translations in the Slack thread that owns the launch",
      id: "9Du0XtBmrI",
      description: "Slack integration marketing page headline",
    }),
    overview: [
      defineMessage({
        defaultMessage:
          "Connect Slack so reviewers can respond to localization work where your team already collaborates.",
        id: "KSwsYEQDAU",
        description: "Slack integration marketing overview paragraph",
      }),
      defineMessage({
        defaultMessage:
          "Hyperlocalise can route review requests, status updates, and launch blockers into the channels that own the work.",
        id: "/XkEaAtkHL",
        description: "Slack integration marketing overview paragraph",
      }),
    ],
    productName: defineMessage({
      defaultMessage: "Slack",
      id: "aA2kB2OtiY",
      description: "Slack integration product name on marketing detail page",
    }),
    productDescription: defineMessage({
      defaultMessage: "Review notifications, thread-based coordination, and workspace alerts.",
      id: "rkFXYacQ39",
      description: "Slack integration product description on marketing detail page",
    }),
    metadataTitle: defineMessage({
      defaultMessage: "Slack localization reviews | Hyperlocalise",
      id: "wD/LnxBnNk",
      description: "Slack integration marketing page meta title",
    }),
    metadataDescription: defineMessage({
      defaultMessage:
        "Route localisation review requests, approvals, and launch blockers to the Slack channels that already own the work, without context switching.",
      id: "0MYqCSvf+O",
      description: "Slack integration marketing page meta description",
    }),
  },
  crowdin: {
    name: defineMessage({
      defaultMessage: "Crowdin",
      id: "b1aqjjuIqX",
      description: "Crowdin TMS integration name on the integrations page",
    }),
    tagline: defineMessage({
      defaultMessage:
        "Browse Crowdin projects live. Reviewers and agents work from the current TMS state.",
      id: "ML1dWj1JQA",
      description: "Crowdin TMS integration description on the integrations page",
    }),
    headline: defineMessage({
      defaultMessage: "Keep Crowdin as your TMS. Review and launch in Hyperlocalise.",
      id: "PfVfey3YZP",
      description: "Crowdin integration marketing page headline",
    }),
    overview: [
      defineMessage({
        defaultMessage:
          "Connect Crowdin to browse projects, jobs, and translation data alongside native Hyperlocalise work.",
        id: "giaMFUqx9S",
        description: "Crowdin integration marketing overview paragraph",
      }),
      defineMessage({
        defaultMessage:
          "Project and job data is read live from Crowdin when you open it, so agents and reviewers always work from the latest source of truth.",
        id: "E1Ya6QN7ef",
        description: "Crowdin integration marketing overview paragraph",
      }),
    ],
    productName: defineMessage({
      defaultMessage: "Crowdin",
      id: "XRNI4Dorum",
      description: "Crowdin integration product name on marketing detail page",
    }),
    productDescription: defineMessage({
      defaultMessage: "Live TMS project browsing, OAuth connections, and PAT-based setup.",
      id: "pdm1AlnHJA",
      description: "Crowdin integration product description on marketing detail page",
    }),
    metadataTitle: defineMessage({
      defaultMessage: "Crowdin integration for localization review | Hyperlocalise",
      id: "hpcyTZu9/Y",
      description: "Crowdin integration marketing page meta title",
    }),
    metadataDescription: defineMessage({
      defaultMessage:
        "Keep Crowdin as your TMS. Hyperlocalise reads projects live and adds review, context, and GitHub or Slack launch workflows.",
      id: "r3oSwbd71i",
      description: "Crowdin integration marketing page meta description",
    }),
  },
  lokalise: {
    name: defineMessage({
      defaultMessage: "Lokalise",
      id: "7bhDbepHzq",
      description: "Lokalise TMS integration name on the integrations page",
    }),
    tagline: defineMessage({
      defaultMessage:
        "Sign in to Lokalise so projects, tasks, glossaries, and memories stay in view.",
      id: "S9ny3Azbqm",
      description: "Lokalise TMS integration description on the integrations page",
    }),
    headline: defineMessage({
      defaultMessage: "Keep Lokalise. Add review, context, and launch tools on top.",
      id: "6sK66Lhx5K",
      description: "Lokalise integration marketing page headline",
    }),
    overview: [
      defineMessage({
        defaultMessage:
          "Each member signs in with their own Lokalise account to browse projects, tasks, glossaries, and translation memories from Hyperlocalise.",
        id: "zchApOQPYG",
        description: "Lokalise integration marketing overview paragraph",
      }),
      defineMessage({
        defaultMessage:
          "Keep external TMS context available to agents without forcing teams to abandon the tools they already use.",
        id: "9t0m9MvRHf",
        description: "Lokalise integration marketing overview paragraph",
      }),
    ],
    productName: defineMessage({
      defaultMessage: "Lokalise",
      id: "FG5D8mAHN2",
      description: "Lokalise integration product name on marketing detail page",
    }),
    productDescription: defineMessage({
      defaultMessage: "Live TMS browsing for projects, tasks, and linguistic assets.",
      id: "0zdGSBpHrd",
      description: "Lokalise integration product description on marketing detail page",
    }),
    metadataTitle: defineMessage({
      defaultMessage: "Lokalise integration for localization workflows | Hyperlocalise",
      id: "f74EauXx1y",
      description: "Lokalise integration marketing page meta title",
    }),
    metadataDescription: defineMessage({
      defaultMessage:
        "Keep Lokalise as your TMS. Members sign in with their own account to browse projects, glossaries, and memories while review happens in Hyperlocalise.",
      id: "gRXReDQITG",
      description: "Lokalise integration marketing page meta description",
    }),
  },
  phrase: {
    name: defineMessage({
      defaultMessage: "Phrase",
      id: "PNU13RfDla",
      description: "Phrase TMS integration name on the integrations page",
    }),
    tagline: defineMessage({
      defaultMessage:
        "Copy Phrase term bases and translation memories, and send files to Phrase from a workflow.",
      id: "YaKQ8LnD/0",
      description: "Phrase TMS integration description on the integrations page",
    }),
    headline: defineMessage({
      defaultMessage: "Keep Phrase. Bring its terms, memories and translations to Hyperlocalise.",
      id: "8ITP8M3w16",
      description: "Phrase integration marketing page headline",
    }),
    overview: [
      defineMessage({
        defaultMessage:
          "Each member signs in with their own Phrase TMS account to copy its term bases and translation memories into Hyperlocalise.",
        id: "PZXFR0VSDa",
        description: "Phrase integration marketing overview paragraph",
      }),
      defineMessage({
        defaultMessage:
          "Workflows can also send new files to Phrase as jobs, follow the jobs until they are done, and bring the translations back for review.",
        id: "BPigLfLedX",
        description: "Phrase integration marketing overview paragraph",
      }),
    ],
    productName: defineMessage({
      defaultMessage: "Phrase",
      id: "JuZuxsWpgz",
      description: "Phrase integration product name on marketing detail page",
    }),
    productDescription: defineMessage({
      defaultMessage: "Term bases, translation memories and workflow steps for Phrase TMS.",
      id: "DJBSlArqF8",
      description: "Phrase integration product description on marketing detail page",
    }),
    metadataTitle: defineMessage({
      defaultMessage: "Phrase TMS integration | Hyperlocalise",
      id: "PviOg+fneJ",
      description: "Phrase integration marketing page meta title",
    }),
    metadataDescription: defineMessage({
      defaultMessage:
        "Keep Phrase as your TMS. Copy its term bases and translation memories into Hyperlocalise, and send files to Phrase and back with workflows.",
      id: "CIFRdHfqkw",
      description: "Phrase integration marketing page meta description",
    }),
  },
  smartling: {
    name: defineMessage({
      defaultMessage: "Smartling",
      id: "7nMUUnudcv",
      description: "Smartling TMS integration name on the integrations page",
    }),
    tagline: defineMessage({
      defaultMessage: "Give launch owners visibility on Smartling work without replacing the TMS.",
      id: "eizudWzj+u",
      description: "Smartling TMS integration description on the integrations page",
    }),
    headline: defineMessage({
      defaultMessage: "Keep Smartling for enterprise translation. Run review here.",
      id: "8DbMAdoChr",
      description: "Smartling integration marketing page headline",
    }),
    overview: [
      defineMessage({
        defaultMessage:
          "Smartling support is designed for enterprise localization programs that need Hyperlocalise agents and review workflows on top of existing TMS infrastructure.",
        id: "lxbb8BpqGK",
        description: "Smartling integration marketing overview paragraph",
      }),
      defineMessage({
        defaultMessage:
          "Connect Smartling to keep large-scale translation operations visible inside the same workspace your launch team uses.",
        id: "8wCUwcIpZi",
        description: "Smartling integration marketing overview paragraph",
      }),
    ],
    productName: defineMessage({
      defaultMessage: "Smartling",
      id: "WfKqMVqayN",
      description: "Smartling integration product name on marketing detail page",
    }),
    productDescription: defineMessage({
      defaultMessage: "Enterprise TMS connectivity for programs managed in Smartling.",
      id: "5/1W4wa/pH",
      description: "Smartling integration product description on marketing detail page",
    }),
    metadataTitle: defineMessage({
      defaultMessage: "Smartling enterprise localization integration | Hyperlocalise",
      id: "WO8ri0gDT+",
      description: "Smartling integration marketing page meta title",
    }),
    metadataDescription: defineMessage({
      defaultMessage:
        "Keep Smartling as your enterprise TMS. Hyperlocalise adds AI review, product context, and launch visibility on top of the workflows you run.",
      id: "eXW1cHu3zH",
      description: "Smartling integration marketing page meta description",
    }),
  },
  contentful: {
    name: defineMessage({
      defaultMessage: "Contentful",
      id: "msm7HmNNfJ",
      description: "Contentful CMS integration name on the integrations page",
    }),
    tagline: defineMessage({
      defaultMessage:
        "Connect a space so article translation stays tied to the entries you publish.",
      id: "oYRnzf99bS",
      description: "Contentful CMS integration description on the integrations page",
    }),
    headline: defineMessage({
      defaultMessage: "Translate Contentful entries and write drafts back",
      id: "tx5sOiEB6m",
      description: "Contentful integration marketing page headline",
    }),
    overview: [
      defineMessage({
        defaultMessage:
          "The Contentful connector lets Hyperlocalise agents translate structured content and write drafts back into your space.",
        id: "8Ml1kiEFp7",
        description: "Contentful integration marketing overview paragraph",
      }),
      defineMessage({
        defaultMessage:
          "Connect a space and environment so localization work stays tied to the CMS entries your marketing and product teams publish.",
        id: "tM8WQRHyiR",
        description: "Contentful integration marketing overview paragraph",
      }),
    ],
    productName: defineMessage({
      defaultMessage: "Contentful",
      id: "td+Jox9whZ",
      description: "Contentful integration product name on marketing detail page",
    }),
    productDescription: defineMessage({
      defaultMessage: "Space connections, content-type targeting, and draft writeback.",
      id: "VP1/8+JnmY",
      description: "Contentful integration product description on marketing detail page",
    }),
    metadataTitle: defineMessage({
      defaultMessage: "Contentful localization connector | Hyperlocalise",
      id: "NK4veBOlNv",
      description: "Contentful integration marketing page meta title",
    }),
    metadataDescription: defineMessage({
      defaultMessage:
        "Translate Contentful entries with review in Hyperlocalise, then write drafts back to the space you publish from.",
      id: "eGynmzbOXu",
      description: "Contentful integration marketing page meta description",
    }),
  },
  canva: {
    name: defineMessage({
      defaultMessage: "Canva",
      id: "yRmb8C+2a8",
      description: "Canva integration name",
    }),
    tagline: defineMessage({
      defaultMessage: "Keep campaign visuals on the same review path as product copy.",
      id: "HSxDXLW4bX",
      description: "Canva integration short description",
    }),
    headline: defineMessage({
      defaultMessage: "Localise Canva creative without rebuilding the layout",
      id: "T9ANM0G41m",
      description: "Canva integration marketing page headline",
    }),
    overview: [
      defineMessage({
        defaultMessage:
          "Connect Canva so Hyperlocalise can help teams localize design assets and campaign creative without rebuilding layouts from scratch.",
        id: "EoPcCMifg0",
        description: "Canva integration marketing overview paragraph",
      }),
      defineMessage({
        defaultMessage:
          "Keep visual launch work inside the same localization operating system as your product copy and support content.",
        id: "4rG+4/riKC",
        description: "Canva integration marketing overview paragraph",
      }),
    ],
    productName: defineMessage({
      defaultMessage: "Canva",
      id: "fGiVrib2E/",
      description: "Canva integration product name on marketing detail page",
    }),
    productDescription: defineMessage({
      defaultMessage: "Design asset localization and creative workflow connections.",
      id: "+/p5lS8LQI",
      description: "Canva integration product description on marketing detail page",
    }),
    metadataTitle: defineMessage({
      defaultMessage: "Canva design localization | Hyperlocalise",
      id: "WELB0mveDz",
      description: "Canva integration marketing page meta title",
    }),
    metadataDescription: defineMessage({
      defaultMessage:
        "Localise Canva designs and campaign creative without rebuilding layouts, with the same review path as product copy.",
      id: "QX8ce9HG+M",
      description: "Canva integration marketing page meta description",
    }),
  },
  intercom: {
    name: defineMessage({
      defaultMessage: "Intercom",
      id: "P3fQ9FW/Lf",
      description: "Intercom integration name",
    }),
    tagline: defineMessage({
      defaultMessage:
        "Localise articles and in-product messaging with the same review process as product strings.",
      id: "u3MusTo8jZ",
      description: "Intercom integration short description",
    }),
    headline: defineMessage({
      defaultMessage: "Keep help content current in every Intercom locale",
      id: "I0I+NbN7mq",
      description: "Intercom integration marketing page headline",
    }),
    overview: [
      defineMessage({
        defaultMessage:
          "Connect Intercom so Hyperlocalise can help teams localize support articles, in-product messaging, and customer-facing content.",
        id: "knVizFpJwY",
        description: "Intercom integration marketing overview paragraph",
      }),
      defineMessage({
        defaultMessage:
          "Keep customer experience work aligned with the same review and launch process used for product strings.",
        id: "wVl/uQz8av",
        description: "Intercom integration marketing overview paragraph",
      }),
    ],
    productName: defineMessage({
      defaultMessage: "Intercom",
      id: "sGWljZDBrt",
      description: "Intercom integration product name on marketing detail page",
    }),
    productDescription: defineMessage({
      defaultMessage: "Support content localization and customer messaging workflows.",
      id: "JWMyOny/w6",
      description: "Intercom integration product description on marketing detail page",
    }),
    metadataTitle: defineMessage({
      defaultMessage: "Intercom help center localization | Hyperlocalise",
      id: "gv2+ZOPDv+",
      description: "Intercom integration marketing page meta title",
    }),
    metadataDescription: defineMessage({
      defaultMessage:
        "Localise Intercom help articles and in-product messages with the same glossary, review, and publishing workflow as your product strings.",
      id: "mQJwTeyUXY",
      description: "Intercom integration marketing page meta description",
    }),
  },
  ahrefs: {
    name: defineMessage({
      defaultMessage: "Ahrefs",
      id: "VK71rJ+LIG",
      description: "Ahrefs integration name",
    }),
    tagline: defineMessage({
      defaultMessage: "Feed keyword and ranking context into locale-aware content planning.",
      id: "V/C/cnwTIo",
      description: "Ahrefs integration short description",
    }),
    headline: defineMessage({
      defaultMessage: "Prioritise markets with Ahrefs search data, then localise",
      id: "SWxWCOHaDy",
      description: "Ahrefs integration marketing page headline",
    }),
    overview: [
      defineMessage({
        defaultMessage:
          "Connect Ahrefs to feed keyword research and ranking context into Hyperlocalise SEO workflows.",
        id: "vJ7bwLnPwB",
        description: "Ahrefs integration marketing overview paragraph",
      }),
      defineMessage({
        defaultMessage:
          "Help content and localization teams prioritize market-specific pages with real search data instead of guesswork.",
        id: "mrdExku23M",
        description: "Ahrefs integration marketing overview paragraph",
      }),
    ],
    productName: defineMessage({
      defaultMessage: "Ahrefs",
      id: "T4FOyHapvv",
      description: "Ahrefs integration product name on marketing detail page",
    }),
    productDescription: defineMessage({
      defaultMessage: "SEO research connections for locale-aware content planning.",
      id: "CCFeyBfVhL",
      description: "Ahrefs integration product description on marketing detail page",
    }),
    metadataTitle: defineMessage({
      defaultMessage: "Ahrefs SEO localization workflow | Hyperlocalise",
      id: "820HoYxyFv",
      description: "Ahrefs integration marketing page meta title",
    }),
    metadataDescription: defineMessage({
      defaultMessage:
        "Use Ahrefs keyword and ranking data to choose which pages to localise first, then translate and review them for each market in Hyperlocalise.",
      id: "hl/wFeZdQ2",
      description: "Ahrefs integration marketing page meta description",
    }),
  },
  semrush: {
    name: defineMessage({
      defaultMessage: "Semrush",
      id: "eKOzzKPAcM",
      description: "Semrush integration name",
    }),
    tagline: defineMessage({
      defaultMessage:
        "Use keyword and competitive research to choose markets before translation starts.",
      id: "rwIwJbZFBf",
      description: "Semrush integration short description",
    }),
    headline: defineMessage({
      defaultMessage: "Localise the pages Semrush shows you are worth winning",
      id: "NdI6By+WIp",
      description: "Semrush integration marketing page headline",
    }),
    overview: [
      defineMessage({
        defaultMessage:
          "Semrush connections bring keyword, ranking, and competitive research into Hyperlocalise so launch teams can localize with search intent in mind.",
        id: "nzcmXViOnc",
        description: "Semrush integration marketing overview paragraph",
      }),
      defineMessage({
        defaultMessage:
          "Use SEO signals to prioritize markets, pages, and content updates before translation work begins.",
        id: "ZJ+xKL9d83",
        description: "Semrush integration marketing overview paragraph",
      }),
    ],
    productName: defineMessage({
      defaultMessage: "Semrush",
      id: "WulLJunH0P",
      description: "Semrush integration product name on marketing detail page",
    }),
    productDescription: defineMessage({
      defaultMessage: "SEO intelligence for multilingual content planning and optimization.",
      id: "kvZcTnKeS0",
      description: "Semrush integration product description on marketing detail page",
    }),
    metadataTitle: defineMessage({
      defaultMessage: "Semrush SEO localization workflow | Hyperlocalise",
      id: "UHfy9Ji/Hm",
      description: "Semrush integration marketing page meta title",
    }),
    metadataDescription: defineMessage({
      defaultMessage:
        "Use Semrush keyword and competitive research to pick the markets and pages worth localising, then translate and review them in Hyperlocalise.",
      id: "CgfJ9tcZFO",
      description: "Semrush integration marketing page meta description",
    }),
  },
  zernio: {
    name: defineMessage({
      defaultMessage: "Zernio",
      id: "dhc916SFQ4",
      description: "Zernio integration name",
    }),
    tagline: defineMessage({
      defaultMessage:
        "After translation, create paid ads from one API instead of rebuilding campaigns per market.",
      id: "N8YEormwaj",
      description: "Zernio integration short description",
    }),
    headline: defineMessage({
      defaultMessage: "Turn localised copy into ads across Meta, Google, and TikTok",
      id: "ryICg/TPBf",
      description: "Zernio integration marketing page headline",
    }),
    overview: [
      defineMessage({
        defaultMessage:
          "Zernio connections let Hyperlocalise automations create paid ads after translation, using one API for Meta, Google Ads, TikTok, LinkedIn, Pinterest, X, and OpenAI Ads.",
        id: "nu5JclRlte",
        description: "Zernio integration marketing overview paragraph",
      }),
      defineMessage({
        defaultMessage:
          "Store an API key in Integrations, then add the Zernio tool on an automation.",
        id: "jLbzyrJHuJ",
        description: "Zernio integration marketing overview paragraph",
      }),
    ],
    productName: defineMessage({
      defaultMessage: "Zernio",
      id: "sar1sJNqd3",
      description: "Zernio integration product name on marketing detail page",
    }),
    productDescription: defineMessage({
      defaultMessage: "Cross-platform ads creation for localized campaigns.",
      id: "C2p8A96Oc/",
      description: "Zernio integration product description on marketing detail page",
    }),
    metadataTitle: defineMessage({
      defaultMessage: "Zernio ads localization | Hyperlocalise",
      id: "n12NHj6jUE",
      description: "Zernio integration marketing page meta title",
    }),
    metadataDescription: defineMessage({
      defaultMessage:
        "After localisation, publish paid ads for every market across Meta, Google Ads, TikTok, LinkedIn, and more from one Zernio API connection.",
      id: "sgrZDaWSkj",
      description: "Zernio integration marketing page meta description",
    }),
  },
  hyperlab: {
    name: defineMessage({
      defaultMessage: "Hyperlab",
      id: "dj/oJykkFj",
      description: "Built-in market experiments product name on the integrations page",
    }),
    tagline: defineMessage({
      defaultMessage:
        "Run copy and layout experiments per market without a separate feature-flag stack.",
      id: "vF0CCPd1o4",
      description: "Built-in experiments product description on the integrations page",
    }),
    headline: defineMessage({
      defaultMessage: "Test a locale change with some users before everyone sees it",
      id: "TRH8elK679",
      description: "Hyperlab integration marketing page headline",
    }),
    overview: [
      defineMessage({
        defaultMessage:
          "Hyperlab is Hyperlocalise's built-in experimentation layer for testing localized experiences before full rollout.",
        id: "0QAU1caM3w",
        description: "Hyperlab integration marketing overview paragraph",
      }),
      defineMessage({
        defaultMessage:
          "Run controlled experiments on copy, layout, or market-specific variants without bolting on a separate feature-flag stack.",
        id: "YtKkE0ibCf",
        description: "Hyperlab integration marketing overview paragraph",
      }),
    ],
    productName: defineMessage({
      defaultMessage: "Hyperlab",
      id: "vsjngx8JmF",
      description: "Hyperlab integration product name on marketing detail page",
    }),
    productDescription: defineMessage({
      defaultMessage: "Built-in experiments for localized product and content changes.",
      id: "4nMnuwdJpC",
      description: "Hyperlab integration product description on marketing detail page",
    }),
    metadataTitle: defineMessage({
      defaultMessage: "Hyperlab localization experiments | Hyperlocalise",
      id: "/ULZF9zmPr",
      description: "Hyperlab integration marketing page meta title",
    }),
    metadataDescription: defineMessage({
      defaultMessage:
        "Test a localised change with a share of users before everyone sees it, then roll out the winner with Hyperlab, built into Hyperlocalise.",
      id: "meLcsEUrD0",
      description: "Hyperlab integration marketing page meta description",
    }),
  },
  statsig: {
    name: defineMessage({
      defaultMessage: "Statsig",
      id: "Nn8RT2N7/e",
      description: "Statsig integration name on the integrations page",
    }),
    tagline: defineMessage({
      defaultMessage: "Run locale experiments and feature gates without leaving Hyperlocalise.",
      id: "pX9h9ckbAi",
      description: "Statsig integration description on the integrations page",
    }),
    headline: defineMessage({
      defaultMessage: "Ship localised copy behind Statsig flags",
      id: "yg2VtqjypI",
      description: "Statsig integration marketing page headline",
    }),
    overview: [
      defineMessage({
        defaultMessage:
          "Statsig support will let teams run localized experiments and ship copy behind feature flags without leaving Hyperlocalise.",
        id: "uyqM2ncba2",
        description: "Statsig integration marketing overview paragraph",
      }),
      defineMessage({
        defaultMessage:
          "This connector is planned for teams that use Statsig for feature gates and A/B tests.",
        id: "1W/e6zuJEa",
        description: "Statsig integration marketing overview paragraph",
      }),
    ],
    productName: defineMessage({
      defaultMessage: "Statsig",
      id: "JAOooIFSVb",
      description: "Statsig integration product name on marketing detail page",
    }),
    productDescription: defineMessage({
      defaultMessage: "Feature flags and experiment targeting for localized copy.",
      id: "Jwp8GnZ9g7",
      description: "Statsig integration product description on marketing detail page",
    }),
    metadataTitle: defineMessage({
      defaultMessage: "Statsig localization experiments | Hyperlocalise",
      id: "g7QVYg7sPN",
      description: "Statsig integration marketing page meta title",
    }),
    metadataDescription: defineMessage({
      defaultMessage:
        "Coming soon: ship localised copy behind Statsig feature flags and experiments from Hyperlocalise, and measure how each market responds.",
      id: "dBQYV6S9rF",
      description: "Statsig integration marketing page meta description",
    }),
  },
  jira: {
    name: defineMessage({
      defaultMessage: "Jira",
      id: "i8B+GP5gs5",
      description: "Jira integration name on the integrations page",
    }),
    tagline: defineMessage({
      defaultMessage:
        "Keep localisation work visible next to the engineering tickets that block release.",
      id: "sqp2//GGpD",
      description: "Jira integration description on the integrations page",
    }),
    headline: defineMessage({
      defaultMessage: "Turn translation blockers into Jira issues",
      id: "xPklzryTwd",
      description: "Jira integration marketing page headline",
    }),
    overview: [
      defineMessage({
        defaultMessage:
          "Turn the QA findings you select, and any query, into Jira issues in the project you choose, with the source, the translation and a link back.",
        id: "2zLa8Px9fz",
        description: "Jira integration marketing overview paragraph",
      }),
      defineMessage({
        defaultMessage:
          "Hyperlocalise shows the issue each finding and query has, so nothing is filed twice.",
        id: "OTKbhh9z/C",
        description: "Jira integration marketing overview paragraph",
      }),
    ],
    productName: defineMessage({
      defaultMessage: "Jira",
      id: "jVf2IOmznI",
      description: "Jira integration product name on marketing detail page",
    }),
    productDescription: defineMessage({
      defaultMessage: "Issue creation for localization blockers.",
      id: "bd3VTVcHOk",
      description: "Jira integration product description on marketing detail page",
    }),
    metadataTitle: defineMessage({
      defaultMessage: "Jira localization issue tracking | Hyperlocalise",
      id: "2SvRw0YeMm",
      description: "Jira integration marketing page meta title",
    }),
    metadataDescription: defineMessage({
      defaultMessage:
        "Create Jira issues from QA findings and queries so localisation work sits next to the tickets that block release.",
      id: "siBeoURJ4o",
      description: "Jira integration marketing page meta description",
    }),
  },
  linear: {
    name: defineMessage({
      defaultMessage: "Linear",
      id: "NJJU5P3v/j",
      description: "Linear integration name on the integrations page",
    }),
    tagline: defineMessage({
      defaultMessage: "Keep launch work beside the rest of your product pipeline.",
      id: "K/RE570kd/",
      description: "Linear integration description on the integrations page",
    }),
    headline: defineMessage({
      defaultMessage: "Turn translation blockers into Linear issues",
      id: "ElILpHhT9z",
      description: "Linear integration marketing page headline",
    }),
    overview: [
      defineMessage({
        defaultMessage:
          "Connect Linear so teams can turn translation blockers into tracked issues without losing product context.",
        id: "9/BGuE9sIG",
        description: "Linear integration marketing overview paragraph",
      }),
      defineMessage({
        defaultMessage:
          "Keep localization launch work visible beside the rest of your product delivery pipeline.",
        id: "77E4iyg5ow",
        description: "Linear integration marketing overview paragraph",
      }),
    ],
    productName: defineMessage({
      defaultMessage: "Linear",
      id: "tVGCUUFrcO",
      description: "Linear integration product name on marketing detail page",
    }),
    productDescription: defineMessage({
      defaultMessage: "Issue sync for localization blockers and launch coordination.",
      id: "gEfvCcgY+1",
      description: "Linear integration product description on marketing detail page",
    }),
    metadataTitle: defineMessage({
      defaultMessage: "Linear localization issue tracking | Hyperlocalise",
      id: "tjz9+wGrCO",
      description: "Linear integration marketing page meta title",
    }),
    metadataDescription: defineMessage({
      defaultMessage:
        "Turn translation blockers and review feedback into Linear issues so localisation work stays beside the rest of your product pipeline.",
      id: "yjH/kYkBqE",
      description: "Linear integration marketing page meta description",
    }),
  },
  notion: {
    name: defineMessage({
      defaultMessage: "Notion",
      id: "geRgaRor6g",
      description: "Notion integration name on the integrations page",
    }),
    tagline: defineMessage({
      defaultMessage:
        "Translate pages and databases, and use your style guides as guidelines that stay up to date.",
      id: "3X4Ml4bx/2",
      description: "Notion integration description on the integrations page",
    }),
    headline: defineMessage({
      defaultMessage: "Give agents your Notion style guides",
      id: "+SoSXgdk9p",
      description: "Notion integration marketing page headline",
    }),
    overview: [
      defineMessage({
        defaultMessage:
          "Link the Notion pages that hold your style guides and market guidance. Hyperlocalise uses each page as a guideline and follows every change to it.",
        id: "zVZgI6z1bs",
        description: "Notion integration marketing overview paragraph",
      }),
      defineMessage({
        defaultMessage:
          "Give agents the brand and market context they need without copying docs into yet another system.",
        id: "9+aQ0tQHVp",
        description: "Notion integration marketing overview paragraph",
      }),
      defineMessage({
        defaultMessage:
          "Translate your Notion pages and databases too. Approved translations go back to Notion as pages of their own, and your source pages are never changed.",
        id: "tYOMsXetbJ",
        description: "Notion integration marketing overview paragraph about translating pages",
      }),
    ],
    productName: defineMessage({
      defaultMessage: "Notion",
      id: "X9LUUmYqLK",
      description: "Notion integration product name on marketing detail page",
    }),
    productDescription: defineMessage({
      defaultMessage: "Guideline and knowledge imports for agent context.",
      id: "d5w0xpPvM7",
      description: "Notion integration product description on marketing detail page",
    }),
    metadataTitle: defineMessage({
      defaultMessage: "Notion style guide import for localization | Hyperlocalise",
      id: "Ml2QPuP0Ub",
      description: "Notion integration marketing page meta title",
    }),
    metadataDescription: defineMessage({
      defaultMessage:
        "Import Notion style guides, glossaries, and market notes so every localisation draft follows the documentation your team already keeps.",
      id: "0D9HzL56E9",
      description: "Notion integration marketing page meta description",
    }),
  },
  resend: {
    name: defineMessage({
      defaultMessage: "Resend",
      id: "mP2HNF+0n+",
      description: "Resend integration name on the integrations page",
    }),
    tagline: defineMessage({
      defaultMessage:
        "Keep transactional email on the translation memory and review history behind it.",
      id: "+6gcDbrgXi",
      description: "Resend integration description on the integrations page",
    }),
    headline: defineMessage({
      defaultMessage: "Send reviewed copy through Resend",
      id: "JQBMUvJ47N",
      description: "Resend integration marketing page headline",
    }),
    overview: [
      defineMessage({
        defaultMessage:
          "Resend support will let teams send localized transactional email from the same workspace where copy is reviewed and approved.",
        id: "L7RK+vOCAe",
        description: "Resend integration marketing overview paragraph",
      }),
      defineMessage({
        defaultMessage:
          "Keep email launch work connected to the translation memory and review history behind it.",
        id: "U/KCTSgTdo",
        description: "Resend integration marketing overview paragraph",
      }),
    ],
    productName: defineMessage({
      defaultMessage: "Resend",
      id: "yQmsspgIs4",
      description: "Resend integration product name on marketing detail page",
    }),
    productDescription: defineMessage({
      defaultMessage: "Localized transactional email delivery.",
      id: "k0SsILDpzM",
      description: "Resend integration product description on marketing detail page",
    }),
    metadataTitle: defineMessage({
      defaultMessage: "Resend transactional email localization | Hyperlocalise",
      id: "fyjdKMkcoc",
      description: "Resend integration marketing page meta title",
    }),
    metadataDescription: defineMessage({
      defaultMessage:
        "Send reviewed, localised transactional email through Resend from the same workspace that holds memory and glossary.",
      id: "ms8MEN2lBb",
      description: "Resend integration marketing page meta description",
    }),
  },
  "projects-files": {
    name: defineMessage({
      defaultMessage: "Projects & files",
      id: "sPnHTuWYkS",
      description: "Built-in translation workspace name on the integrations page",
    }),
    tagline: defineMessage({
      defaultMessage:
        "Manage translations, jobs, and memories in Hyperlocalise without an external TMS.",
      id: "M+1IVHnYL6",
      description: "Built-in translation workspace description on the integrations page",
    }),
  },
  "microsoft-teams": {
    name: defineMessage({
      defaultMessage: "Microsoft Teams",
      id: "Brot+npjjF",
      description: "Microsoft Teams integration name on the integrations page",
    }),
    tagline: defineMessage({
      defaultMessage: "Coordinate localization reviews from Microsoft Teams workspaces.",
      id: "hMoO98tftt",
      description: "Microsoft Teams integration description on the integrations page",
    }),
  },
  "google-drive": {
    name: defineMessage({
      defaultMessage: "Google Drive",
      id: "EQ48eGG7/X",
      description: "Google Drive integration name on the integrations page",
    }),
    tagline: defineMessage({
      defaultMessage: "Localise Docs, Sheets, Slides, and files from your Google Drive folders.",
      id: "9tw88uO3QW",
      description: "Google Drive integration description on the integrations page",
    }),
    headline: defineMessage({
      defaultMessage: "Translate Google Docs, Sheets, and Slides without leaving Drive",
      id: "AXJ3KHaJXV",
      description: "Google Drive integration marketing page headline",
    }),
    overview: [
      defineMessage({
        defaultMessage:
          "Connect the Google Drive folders your team already works in. Hyperlocalise imports Docs, Sheets, Slides, PDFs, and plain files on a schedule and opens translation jobs for each target locale.",
        id: "V6rWWbml/J",
        description: "Google Drive integration marketing overview paragraph",
      }),
      defineMessage({
        defaultMessage:
          "Reviewed translations are written back to Drive using the naming or folder pattern you choose, so every language sits next to its source.",
        id: "7r6G3nVk+4",
        description: "Google Drive integration marketing overview paragraph",
      }),
    ],
    productName: defineMessage({
      defaultMessage: "Google Drive",
      id: "+YL3K/h56N",
      description: "Google Drive integration product name on marketing detail page",
    }),
    productDescription: defineMessage({
      defaultMessage: "Localised Docs, Sheets, Slides, and files.",
      id: "fdCd5GDYtg",
      description: "Google Drive integration product description on marketing detail page",
    }),
    metadataTitle: defineMessage({
      defaultMessage: "Google Drive localisation for Docs, Sheets and Slides | Hyperlocalise",
      id: "HTUNtrbeok",
      description: "Google Drive integration marketing page meta title",
    }),
    metadataDescription: defineMessage({
      defaultMessage:
        "Translate Google Docs, Sheets, Slides, and files from Drive folders with glossary, memory, and review, then write approved versions back to Drive.",
      id: "qpXD3sVXHn",
      description: "Google Drive integration marketing page meta description",
    }),
  },
  sharepoint: {
    name: defineMessage({
      defaultMessage: "SharePoint",
      id: "LxzxKCrG8Q",
      description: "SharePoint integration name on the integrations page",
    }),
    tagline: defineMessage({
      defaultMessage: "Import localization guidance from SharePoint.",
      id: "YgXBEI+WDA",
      description: "SharePoint integration description on the integrations page",
    }),
  },
  braze: {
    name: defineMessage({
      defaultMessage: "Braze",
      id: "xbozAAPBGJ",
      description: "Braze integration name on the integrations page",
    }),
    tagline: defineMessage({
      defaultMessage:
        "Localise Braze email templates, Content Blocks, campaigns, and Canvas messages.",
      id: "PDdfIlLcNY",
      description: "Braze integration description on the integrations page",
    }),
    headline: defineMessage({
      defaultMessage: "Ship every Braze campaign and Canvas in every language",
      id: "pLnce01rVS",
      description: "Braze integration marketing page headline",
    }),
    overview: [
      defineMessage({
        defaultMessage:
          "Import Braze email templates, Content Blocks, campaign messages, and Canvas steps into Hyperlocalise, translate them with your glossary and memory, and review them before anything goes back.",
        id: "YPZtO7K5B/",
        description: "Braze integration marketing overview paragraph",
      }),
      defineMessage({
        defaultMessage:
          "Approved copy returns as locale copies of your templates or as Braze multi-language variants. Your source messages stay unchanged and nothing is published for you.",
        id: "qWqj/lxg6F",
        description: "Braze integration marketing overview paragraph",
      }),
    ],
    productName: defineMessage({
      defaultMessage: "Braze",
      id: "eiVYAXuC2v",
      description: "Braze integration product name on marketing detail page",
    }),
    productDescription: defineMessage({
      defaultMessage: "Localised email templates, Content Blocks, campaigns, and Canvas.",
      id: "tjM8tFZJC6",
      description: "Braze integration product description on marketing detail page",
    }),
    metadataTitle: defineMessage({
      defaultMessage: "Braze localisation for email, campaigns and Canvas | Hyperlocalise",
      id: "B48r3HhXye",
      description: "Braze integration marketing page meta title",
    }),
    metadataDescription: defineMessage({
      defaultMessage:
        "Translate Braze email templates, Content Blocks, campaigns, and Canvas steps with glossary, memory, and review, then push approved locales back to Braze.",
      id: "XjM11ye7Ar",
      description: "Braze integration marketing page meta description",
    }),
  },
  iterable: {
    name: defineMessage({
      defaultMessage: "Iterable",
      id: "RG2VP91ErR",
      description: "Iterable integration name on the integrations page",
    }),
    tagline: defineMessage({
      defaultMessage: "Localize Iterable email, in-app, push, and SMS templates plus snippets.",
      id: "mmB4B2qHuo",
      description: "Iterable integration description on the integrations page",
    }),
    headline: defineMessage({
      defaultMessage: "Translate Iterable templates across email, push, in-app, and SMS",
      id: "3W+8AldQ+5",
      description: "Iterable integration marketing page headline",
    }),
    overview: [
      defineMessage({
        defaultMessage:
          "Import Iterable email, in-app, push, and SMS templates plus snippets, translate them with your glossary and memory, and review every locale in one place.",
        id: "NJMkqYIu2S",
        description: "Iterable integration marketing overview paragraph",
      }),
      defineMessage({
        defaultMessage:
          "Approved translations go back as locales on the same template, so Iterable picks the right language for each user at send time.",
        id: "7HMfeNhFAX",
        description: "Iterable integration marketing overview paragraph",
      }),
    ],
    productName: defineMessage({
      defaultMessage: "Iterable",
      id: "spcRWH9QpA",
      description: "Iterable integration product name on marketing detail page",
    }),
    productDescription: defineMessage({
      defaultMessage: "Localised email, in-app, push, and SMS templates.",
      id: "nHrS/DBzXA",
      description: "Iterable integration product description on marketing detail page",
    }),
    metadataTitle: defineMessage({
      defaultMessage: "Iterable template localisation for every channel | Hyperlocalise",
      id: "ysUd/39U/x",
      description: "Iterable integration marketing page meta title",
    }),
    metadataDescription: defineMessage({
      defaultMessage:
        "Translate Iterable email, push, in-app, and SMS templates and snippets with review, then push approved locales back onto each template.",
      id: "9gXWXiPfyJ",
      description: "Iterable integration marketing page meta description",
    }),
  },
  "customer-io": {
    name: defineMessage({
      defaultMessage: "Customer.io",
      id: "UI13YDnUPd",
      description: "Customer.io integration name on the integrations page",
    }),
    tagline: defineMessage({
      defaultMessage:
        "Localise Customer.io campaigns, broadcasts, newsletters, and transactional messages.",
      id: "1ifC7I5AIV",
      description: "Customer.io integration description on the integrations page",
    }),
    headline: defineMessage({
      defaultMessage: "Localise Customer.io messages without rebuilding a single campaign",
      id: "SKV9Ui7cbY",
      description: "Customer.io integration marketing page headline",
    }),
    overview: [
      defineMessage({
        defaultMessage:
          "Import message actions from Customer.io campaigns, broadcasts, newsletters, and transactional messages, including email, in-app, push, SMS, and WhatsApp.",
        id: "Z8kvBzx6k9",
        description: "Customer.io integration marketing overview paragraph",
      }),
      defineMessage({
        defaultMessage:
          "Translate with your glossary and memory, review each locale, then push approved copy back to the language variants you already set up.",
        id: "d7AeTSxuNh",
        description: "Customer.io integration marketing overview paragraph",
      }),
    ],
    productName: defineMessage({
      defaultMessage: "Customer.io",
      id: "99xkLhfscY",
      description: "Customer.io integration product name on marketing detail page",
    }),
    productDescription: defineMessage({
      defaultMessage: "Localised campaigns, broadcasts, newsletters, and transactional messages.",
      id: "msfiQY717R",
      description: "Customer.io integration product description on marketing detail page",
    }),
    metadataTitle: defineMessage({
      defaultMessage: "Customer.io localisation for campaigns and messages | Hyperlocalise",
      id: "AiVg+fs7Co",
      description: "Customer.io integration marketing page meta title",
    }),
    metadataDescription: defineMessage({
      defaultMessage:
        "Translate Customer.io campaigns, broadcasts, newsletters, and transactional messages across email, push, SMS, and in-app, with review before push.",
      id: "D9QwUv0vL/",
      description: "Customer.io integration marketing page meta description",
    }),
  },
  hubspot: {
    name: defineMessage({
      defaultMessage: "HubSpot",
      id: "KxUwuBv/S/",
      description: "HubSpot integration name on the integrations page",
    }),
    tagline: defineMessage({
      defaultMessage: "Localise HubSpot marketing emails, blog posts, and forms.",
      id: "zUs8zoyxcZ",
      description: "HubSpot integration description on the integrations page",
    }),
    headline: defineMessage({
      defaultMessage: "Translate HubSpot emails, blog posts, and forms in one review flow",
      id: "vvm6j8Vl36",
      description: "HubSpot integration marketing page headline",
    }),
    overview: [
      defineMessage({
        defaultMessage:
          "Sign in to HubSpot, choose the marketing emails, blog posts, and forms you want in other languages, and translate them with your glossary and memory.",
        id: "bLq3e3Z82Y",
        description: "HubSpot integration marketing overview paragraph",
      }),
      defineMessage({
        defaultMessage:
          "Approved locales go back as unpublished copies and blog language variations. Your source content stays as it was, and you publish when you are ready.",
        id: "ARIB3gW8kA",
        description: "HubSpot integration marketing overview paragraph",
      }),
    ],
    productName: defineMessage({
      defaultMessage: "HubSpot",
      id: "CehWbTuc7w",
      description: "HubSpot integration product name on marketing detail page",
    }),
    productDescription: defineMessage({
      defaultMessage: "Localised marketing emails, blog posts, and forms.",
      id: "kAr/xvgRp/",
      description: "HubSpot integration product description on marketing detail page",
    }),
    metadataTitle: defineMessage({
      defaultMessage: "HubSpot localisation for emails, blogs and forms | Hyperlocalise",
      id: "lSvb4aYyXd",
      description: "HubSpot integration marketing page meta title",
    }),
    metadataDescription: defineMessage({
      defaultMessage:
        "Translate HubSpot marketing emails, blog posts, and forms with glossary, memory, and review, then push unpublished locale copies back to HubSpot.",
      id: "m9qmF6OBOO",
      description: "HubSpot integration marketing page meta description",
    }),
  },
  mailchimp: {
    name: defineMessage({
      defaultMessage: "Mailchimp",
      id: "VNOmqIMmQh",
      description: "Mailchimp integration name on the integrations page",
    }),
    tagline: defineMessage({
      defaultMessage: "Localize Mailchimp campaigns and code-your-own HTML templates.",
      id: "kRqXYaQzci",
      description: "Mailchimp integration description on the integrations page",
    }),
    headline: defineMessage({
      defaultMessage: "Send Mailchimp campaigns in every language your audience speaks",
      id: "5IGAZWv8ha",
      description: "Mailchimp integration marketing page headline",
    }),
    overview: [
      defineMessage({
        defaultMessage:
          "Sign in to Mailchimp, import regular campaigns and code-your-own HTML templates, and translate subject lines, preview text, and email body with your glossary and memory.",
        id: "Eube2rC+UT",
        description: "Mailchimp integration marketing overview paragraph",
      }),
      defineMessage({
        defaultMessage:
          "Approved locales go back as draft campaigns and templates. Your source stays unchanged, and you choose when to send.",
        id: "RUqBvxnz4y",
        description: "Mailchimp integration marketing overview paragraph",
      }),
    ],
    productName: defineMessage({
      defaultMessage: "Mailchimp",
      id: "fcGEKy0Pvg",
      description: "Mailchimp integration product name on marketing detail page",
    }),
    productDescription: defineMessage({
      defaultMessage: "Localised campaigns and HTML templates.",
      id: "yZX7ubkBdS",
      description: "Mailchimp integration product description on marketing detail page",
    }),
    metadataTitle: defineMessage({
      defaultMessage: "Mailchimp campaign localisation | Hyperlocalise",
      id: "gTGmuKlxmZ",
      description: "Mailchimp integration marketing page meta title",
    }),
    metadataDescription: defineMessage({
      defaultMessage:
        "Translate Mailchimp campaigns and HTML templates with glossary, memory, and review, then push approved locales back as draft copies.",
      id: "KYV89hEy6w",
      description: "Mailchimp integration marketing page meta description",
    }),
  },
  loops: {
    name: defineMessage({
      defaultMessage: "Loops",
      id: "YCRoGFQJBc",
      description: "Loops integration name on the integrations page",
    }),
    tagline: defineMessage({
      defaultMessage: "Localise Loops transactional, campaign, and workflow emails.",
      id: "i/j8ZFQK6F",
      description: "Loops integration description on the integrations page",
    }),
    headline: defineMessage({
      defaultMessage: "Localise every Loops email, from transactional to workflows",
      id: "iC3niqTWFP",
      description: "Loops integration marketing page headline",
    }),
    overview: [
      defineMessage({
        defaultMessage:
          "Import Loops transactional emails, campaigns, and workflow emails, then translate them with your glossary and memory in the same workspace as your product copy.",
        id: "ZqiAR/fZwQ",
        description: "Loops integration marketing overview paragraph",
      }),
      defineMessage({
        defaultMessage:
          "Approved locales go back as separate unpublished copies, so you can check them in Loops before they go live.",
        id: "4a6951lNsm",
        description: "Loops integration marketing overview paragraph",
      }),
    ],
    productName: defineMessage({
      defaultMessage: "Loops",
      id: "k3VvaR4n0d",
      description: "Loops integration product name on marketing detail page",
    }),
    productDescription: defineMessage({
      defaultMessage: "Localised transactional, campaign, and workflow emails.",
      id: "8XFw07X6S2",
      description: "Loops integration product description on marketing detail page",
    }),
    metadataTitle: defineMessage({
      defaultMessage: "Loops email localisation | Hyperlocalise",
      id: "ppDTyEXRAj",
      description: "Loops integration marketing page meta title",
    }),
    metadataDescription: defineMessage({
      defaultMessage:
        "Translate Loops transactional, campaign, and workflow emails with glossary, memory, and review, then push unpublished locale copies back to Loops.",
      id: "QDQ84JT7ay",
      description: "Loops integration marketing page meta description",
    }),
  },
  sendgrid: {
    name: defineMessage({
      defaultMessage: "SendGrid",
      id: "RrWEsf3aht",
      description: "SendGrid integration name on the integrations page",
    }),
    tagline: defineMessage({
      defaultMessage: "Send localized transactional email through SendGrid.",
      id: "YoR3hQqYL1",
      description: "SendGrid integration description on the integrations page",
    }),
  },
  atlassian: {
    name: defineMessage({
      defaultMessage: "Atlassian",
      id: "vE6lC1BxCX",
      description: "Atlassian integration name on the integrations page",
    }),
    tagline: defineMessage({
      defaultMessage: "Connect Confluence and other Atlassian Cloud APIs.",
      id: "gl+J2f+dHc",
      description: "Atlassian integration description on the integrations page",
    }),
  },
  webflow: {
    name: defineMessage({
      defaultMessage: "Webflow",
      id: "RAw6urbwKQ",
      description: "Webflow integration name on the integrations page",
    }),
    tagline: defineMessage({
      defaultMessage: "Localise Webflow CMS collection items into Webflow locales.",
      id: "L6LERsKeNV",
      description: "Webflow integration description on the integrations page",
    }),
    headline: defineMessage({
      defaultMessage: "Translate Webflow CMS items straight into your Webflow locales",
      id: "tuMO4WDsTf",
      description: "Webflow integration marketing page headline",
    }),
    overview: [
      defineMessage({
        defaultMessage:
          "Import items from the Webflow CMS collections you choose, translate them with your glossary and memory, and review every locale before it goes back.",
        id: "jw+saGq6Mr",
        description: "Webflow integration marketing overview paragraph",
      }),
      defineMessage({
        defaultMessage:
          "Approved translations are written to your Webflow locales. Import never publishes, so you stay in control of what goes live.",
        id: "zlt7GA3vp3",
        description: "Webflow integration marketing overview paragraph",
      }),
    ],
    productName: defineMessage({
      defaultMessage: "Webflow",
      id: "qFF5J2fnFc",
      description: "Webflow integration product name on marketing detail page",
    }),
    productDescription: defineMessage({
      defaultMessage: "Localised CMS collection items.",
      id: "sWRqU6dJS0",
      description: "Webflow integration product description on marketing detail page",
    }),
    metadataTitle: defineMessage({
      defaultMessage: "Webflow CMS localisation | Hyperlocalise",
      id: "qgNrvosK1+",
      description: "Webflow integration marketing page meta title",
    }),
    metadataDescription: defineMessage({
      defaultMessage:
        "Translate Webflow CMS collection items with glossary, memory, and review, then push approved translations to your Webflow locales.",
      id: "N8YnUfxXm6",
      description: "Webflow integration marketing page meta description",
    }),
  },
  storyblok: {
    name: defineMessage({
      defaultMessage: "Storyblok",
      id: "OcDYLLIJfK",
      description: "Storyblok integration name on the integrations page",
    }),
    tagline: defineMessage({
      defaultMessage: "Localize Storyblok stories with field-level translations.",
      id: "XZbfIiLtye",
      description: "Storyblok integration description on the integrations page",
    }),
    headline: defineMessage({
      defaultMessage: "Keep every Storyblok story translated, field by field",
      id: "dsP/Q9WKo4",
      description: "Storyblok integration marketing page headline",
    }),
    overview: [
      defineMessage({
        defaultMessage:
          "Import the translatable fields from your Storyblok stories, translate them with your glossary and memory, and review each locale in one place.",
        id: "apD2pP0y6o",
        description: "Storyblok integration marketing overview paragraph",
      }),
      defineMessage({
        defaultMessage:
          "Approved translations go back into the same stories as field-level translations. Import never changes your stories.",
        id: "rw6GWeUMxT",
        description: "Storyblok integration marketing overview paragraph",
      }),
    ],
    productName: defineMessage({
      defaultMessage: "Storyblok",
      id: "GsiYae4QhC",
      description: "Storyblok integration product name on marketing detail page",
    }),
    productDescription: defineMessage({
      defaultMessage: "Field-level translations for Storyblok stories.",
      id: "Jotji10PHV",
      description: "Storyblok integration product description on marketing detail page",
    }),
    metadataTitle: defineMessage({
      defaultMessage: "Storyblok localisation for stories | Hyperlocalise",
      id: "pcL2C4TRPa",
      description: "Storyblok integration marketing page meta title",
    }),
    metadataDescription: defineMessage({
      defaultMessage:
        "Translate Storyblok stories field by field with glossary, memory, and review, then push approved translations back into each story.",
      id: "U9ZI5ky3lv",
      description: "Storyblok integration marketing page meta description",
    }),
  },
  zendesk: {
    name: defineMessage({
      defaultMessage: "Zendesk",
      id: "iau4sOgBqc",
      description: "Zendesk integration name on the integrations page",
    }),
    tagline: defineMessage({
      defaultMessage: "Localise the articles, sections and categories of a Zendesk help center.",
      id: "Qe/5BQ7wBi",
      description: "Zendesk integration description on the integrations page",
    }),
  },
  sanity: {
    name: defineMessage({
      defaultMessage: "Sanity",
      id: "NIJzyoV/zv",
      description: "Sanity integration name on the integrations page",
    }),
    tagline: defineMessage({
      defaultMessage: "Localize Sanity documents, datasets, and content models.",
      id: "fw2eQs/lEU",
      description: "Sanity integration description on the integrations page",
    }),
    headline: defineMessage({
      defaultMessage: "Translate Sanity documents and write locale drafts back",
      id: "K8a10YRAPE",
      description: "Sanity integration marketing page headline",
    }),
    overview: [
      defineMessage({
        defaultMessage:
          "Editors translate the open document or a selection of documents from Sanity Studio with the Hyperlocalise plugin, then apply the locale drafts.",
        id: "IicWTqLNE2",
        description: "Sanity integration marketing overview paragraph",
      }),
      defineMessage({
        defaultMessage:
          "For bulk work, an automation imports the document types you choose from a dataset. Your team translates and reviews them in Hyperlocalise, then pushes approved translations back as drafts.",
        id: "oU+yqcVIo2",
        description: "Sanity integration marketing overview paragraph",
      }),
    ],
    productName: defineMessage({
      defaultMessage: "Sanity",
      id: "d58QPqwYPj",
      description: "Sanity integration product name on marketing detail page",
    }),
    productDescription: defineMessage({
      defaultMessage: "Studio plugin, dataset imports, and locale draft writeback.",
      id: "EvosppVkdU",
      description: "Sanity integration product description on marketing detail page",
    }),
    metadataTitle: defineMessage({
      defaultMessage: "Sanity localization plugin and connector | Hyperlocalise",
      id: "xLk1ibnRGY",
      description: "Sanity integration marketing page meta title",
    }),
    metadataDescription: defineMessage({
      defaultMessage:
        "Translate Sanity documents from Studio or in bulk with review in Hyperlocalise, then write locale drafts back to your dataset.",
      id: "uJVPf2x2Ze",
      description: "Sanity integration marketing page meta description",
    }),
  },
  similarweb: {
    name: defineMessage({
      defaultMessage: "Similarweb",
      id: "2Qgl4NGNg8",
      description: "Similarweb integration name on the integrations page",
    }),
    tagline: defineMessage({
      defaultMessage: "Bring market and traffic research into locale-aware SEO workflows.",
      id: "CDuRVKoSsA",
      description: "Similarweb integration description on the integrations page",
    }),
  },
  "google-search-console": {
    name: defineMessage({
      defaultMessage: "Google Search Console",
      id: "1SCGSV+4tg",
      description: "Google Search Console integration name on the integrations page",
    }),
    tagline: defineMessage({
      defaultMessage:
        "Connect Search Console to import clicks, impressions, and queries for claimed domains.",
      id: "iJafNKgVVz",
      description: "Google Search Console integration description on the integrations page",
    }),
    headline: defineMessage({
      defaultMessage: "Use real Google clicks to decide which pages to localise first",
      id: "DWmL7xtOO8",
      description: "Google Search Console integration marketing page headline",
    }),
    overview: [
      defineMessage({
        defaultMessage:
          "Connect Search Console to your verified domains in Hyperlocalise and see the clicks, impressions, CTR, and positions Google already recorded for each market.",
        id: "kgGg1AVGc6",
        description: "Google Search Console integration marketing overview paragraph",
      }),
      defineMessage({
        defaultMessage:
          "Combine that traffic with localisation audit findings and keyword research, so the pages people actually visit get fixed first.",
        id: "Ncqv834VIz",
        description: "Google Search Console integration marketing overview paragraph",
      }),
    ],
    productName: defineMessage({
      defaultMessage: "Google Search Console",
      id: "awsPxFvLXt",
      description: "Google Search Console integration product name on marketing detail page",
    }),
    productDescription: defineMessage({
      defaultMessage: "Search performance by market for localisation priorities.",
      id: "m/EAwlpmVA",
      description: "Google Search Console integration product description on marketing detail page",
    }),
    metadataTitle: defineMessage({
      defaultMessage: "Google Search Console for localisation priorities | Hyperlocalise",
      id: "nqfz5VMWxO",
      description: "Google Search Console integration marketing page meta title",
    }),
    metadataDescription: defineMessage({
      defaultMessage:
        "Bring Search Console clicks, impressions, and queries into Hyperlocalise Domains to see which localised pages matter most in each market.",
      id: "MOXf7DEIku",
      description: "Google Search Console integration marketing page meta description",
    }),
  },
  pages: {
    name: defineMessage({
      defaultMessage: "Pages",
      id: "WYPwI9kUrL",
      description: "Built-in pages integration name on the integrations page",
    }),
    tagline: defineMessage({
      defaultMessage: "Create, edit, and publish localized pages from Hyperlocalise.",
      id: "ZQP7LGFxPh",
      description: "Built-in content integration description on the integrations page",
    }),
  },
  hyperseo: {
    name: defineMessage({
      defaultMessage: "HyperSEO",
      id: "l2rdlltKQu",
      description: "Built-in SEO product name on the integrations page",
    }),
    tagline: defineMessage({
      defaultMessage:
        "Keyword research, rankings, technical SEO, content optimization, and locale-aware audits built into Hyperlocalise.",
      id: "1VHN7KiWQG",
      description: "Built-in SEO product description on the integrations page",
    }),
  },
} as const satisfies Record<string, IntegrationCopyDescriptors>;

export type IntegrationCatalogSlug = keyof typeof integrationCatalogCopy;

export function getIntegrationCopyDescriptors(slug: string): IntegrationCopyDescriptors | null {
  const descriptors = integrationCatalogCopy[slug as IntegrationCatalogSlug];
  return descriptors ?? null;
}
