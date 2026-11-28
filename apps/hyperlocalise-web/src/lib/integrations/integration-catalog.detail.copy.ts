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
import type { IntegrationDetailCopyDescriptors } from "@/lib/integrations/integration-catalog.types";

export const integrationDetailCopy = {
  github: {
    capabilities: [
      {
        title: defineMessage({
          defaultMessage: "Repository sync",
          id: "G3lA/DnI4l",
          description: "GitHub capability title for repository sync",
        }),
        description: defineMessage({
          defaultMessage:
            "Connect repositories and branches so Hyperlocalise always works from the code your team is shipping.",
          id: "2QJlZI/R3w",
          description: "GitHub capability description for repository sync",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Localisation-aware PR review",
          id: "2qDlUVWkjL",
          description: "GitHub capability title for PR review",
        }),
        description: defineMessage({
          defaultMessage:
            "Inspect string changes in pull requests and flag missing translations before code merges.",
          id: "Y2JcN2A3je",
          description: "GitHub capability description for PR review",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Agent fix proposals",
          id: "vEkHJ8imQe",
          description: "GitHub capability title for agent fixes",
        }),
        description: defineMessage({
          defaultMessage:
            "Let agents propose localisation fixes and open pull requests directly from review findings.",
          id: "4Te2BC2r84",
          description: "GitHub capability description for agent fixes",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Automation triggers",
          id: "0Wn1HN8sQL",
          description: "GitHub capability title for automation triggers",
        }),
        description: defineMessage({
          defaultMessage:
            "Kick off translation workflows when branches are pushed or pull requests are opened.",
          id: "GuHsO2NJOe",
          description: "GitHub capability description for automation triggers",
        }),
      },
    ],
    workflows: [
      {
        title: defineMessage({
          defaultMessage: "Catch missing translations before merge",
          id: "IJ9QVzobC7",
          description: "GitHub workflow example title",
        }),
        steps: [
          {
            label: defineMessage({
              defaultMessage: "PR opened on GitHub",
              id: "gGwf7w6rV9",
              description: "GitHub workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Hyperlocalise scans strings",
              id: "4hZBCnQwiW",
              description: "GitHub workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Reviewer notified in Slack",
              id: "jHhVeO4xHc",
              description: "GitHub workflow step label",
            }),
          },
        ],
      },
      {
        title: defineMessage({
          defaultMessage: "Ship localization fixes from review findings",
          id: "RuC0kQ52+W",
          description: "GitHub workflow example title",
        }),
        steps: [
          {
            label: defineMessage({
              defaultMessage: "Agent flags untranslated keys",
              id: "tL99mlte21",
              description: "GitHub workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Translations drafted in Hyperlocalise",
              id: "CuJ5FsFA43",
              description: "GitHub workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Fix PR opened on GitHub",
              id: "EVpUqBSq1H",
              description: "GitHub workflow step label",
            }),
          },
        ],
      },
      {
        title: defineMessage({
          defaultMessage: "Sync release branches to your TMS",
          id: "fAhBavqqLy",
          description: "GitHub workflow example title",
        }),
        steps: [
          {
            label: defineMessage({
              defaultMessage: "Release branch pushed",
              id: "BsKeaWPUHv",
              description: "GitHub workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Strings exported to Crowdin",
              id: "KZCWeMu0L9",
              description: "GitHub workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Locale files updated via PR",
              id: "D+OwGS2mkH",
              description: "GitHub workflow step label",
            }),
          },
        ],
      },
    ],
    setupSteps: [
      {
        title: defineMessage({
          defaultMessage: "Install the GitHub App",
          id: "JzG+vsPhMT",
          description: "GitHub setup step title",
        }),
        description: defineMessage({
          defaultMessage:
            "After a demo or sign-in, install the Hyperlocalise GitHub App on the organization that owns your repos.",
          id: "73h+d+jnss",
          description: "GitHub setup step description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Select repositories and branches",
          id: "tYF4CBzUcj",
          description: "GitHub setup step title",
        }),
        description: defineMessage({
          defaultMessage:
            "Choose which repositories Hyperlocalise can access and set the default branch for each repo.",
          id: "A2I7EiMmB2",
          description: "GitHub setup step description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Enable automation triggers",
          id: "lc2CIEBjD2",
          description: "GitHub setup step title",
        }),
        description: defineMessage({
          defaultMessage:
            "Turn on pull request and push triggers so missing translations surface before merge.",
          id: "MS+pVDT76W",
          description: "GitHub setup step description",
        }),
      },
    ],
    products: [
      {
        name: defineMessage({
          defaultMessage: "Repository connections",
          id: "Ooo7Q2qO2x",
          description: "GitHub product name",
        }),
        description: defineMessage({
          defaultMessage: "Sync repos, branches, and file context for agent-native localization.",
          id: "9s8GrjKI0b",
          description: "GitHub product description",
        }),
      },
      {
        name: defineMessage({
          defaultMessage: "PR review",
          id: "CnJaADpNtP",
          description: "GitHub product name",
        }),
        description: defineMessage({
          defaultMessage:
            "Surface string changes and translation gaps inside merge request workflows.",
          id: "kAB5fkkN71",
          description: "GitHub product description",
        }),
      },
      {
        name: defineMessage({
          defaultMessage: "Agent fix PRs",
          id: "ypEsH3f1GM",
          description: "GitHub product name",
        }),
        description: defineMessage({
          defaultMessage: "Open pull requests with proposed localization fixes from agent review.",
          id: "kiAZNPJ+ce",
          description: "GitHub product description",
        }),
      },
    ],
  },
  gitlab: {
    capabilities: [
      {
        title: defineMessage({
          defaultMessage: "Merge request review",
          id: "EwE+Ttm/U2",
          description: "GitLab capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Review localized strings inside GitLab merge requests without switching tools.",
          id: "VxDneDVNZJ",
          description: "GitLab capability description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Repository context",
          id: "1Ybz8OXsZ7",
          description: "GitLab capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Give agents product context from GitLab repos so translation work stays tied to code.",
          id: "y0+ycqfUcj",
          description: "GitLab capability description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Localization fix proposals",
          id: "EvE7Yhctum",
          description: "GitLab capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Propose and open merge requests with localization fixes from Hyperlocalise reviews.",
          id: "B9/Tn/LHWw",
          description: "GitLab capability description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "CI/CD integration",
          id: "PPi2II2k5w",
          description: "GitLab capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Trigger localization checks and translation workflows from GitLab pipeline events.",
          id: "Yod6BB7mRJ",
          description: "GitLab capability description",
        }),
      },
    ],
    workflows: [
      {
        title: defineMessage({
          defaultMessage: "Block releases with missing translations",
          id: "C9yN8cW5Ez",
          description: "GitLab workflow example title",
        }),
        steps: [
          {
            label: defineMessage({
              defaultMessage: "MR updated on GitLab",
              id: "oZo0feDFoo",
              description: "GitLab workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Hyperlocalise checks locales",
              id: "EXSlkKgpb6",
              description: "GitLab workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Blocker posted to MR",
              id: "kUn9NuBfs7",
              description: "GitLab workflow step label",
            }),
          },
        ],
      },
      {
        title: defineMessage({
          defaultMessage: "Route review blockers to Jira",
          id: "0bTGyKD+wv",
          description: "GitLab workflow example title",
        }),
        steps: [
          {
            label: defineMessage({
              defaultMessage: "Translation gap found",
              id: "hMz80z6YLe",
              description: "GitLab workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Jira issue created",
              id: "rY5eNDhubr",
              description: "GitLab workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Fix MR linked to issue",
              id: "wBbpkSsdpW",
              description: "GitLab workflow step label",
            }),
          },
        ],
      },
    ],
    setupSteps: [
      {
        title: defineMessage({
          defaultMessage: "Connect your GitLab group",
          id: "fwJ3raum+E",
          description: "GitLab setup step title",
        }),
        description: defineMessage({
          defaultMessage:
            "Authorize Hyperlocalise to access your GitLab group or namespace from workspace Integrations.",
          id: "1pSPEgUxyQ",
          description: "GitLab setup step description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Select projects",
          id: "L0PjH1mfUd",
          description: "GitLab setup step title",
        }),
        description: defineMessage({
          defaultMessage:
            "Choose which projects to sync and set the default branch for localization context.",
          id: "EnCRI8W5Qd",
          description: "GitLab setup step description",
        }),
      },
    ],
    products: [
      {
        name: defineMessage({
          defaultMessage: "Project sync",
          id: "RIXeMDU5jk",
          description: "GitLab product name",
        }),
        description: defineMessage({
          defaultMessage:
            "Connect GitLab projects and branches for localization-aware development.",
          id: "NNI3hIZTus",
          description: "GitLab product description",
        }),
      },
      {
        name: defineMessage({
          defaultMessage: "MR review",
          id: "ZA66x9W2rL",
          description: "GitLab product name",
        }),
        description: defineMessage({
          defaultMessage: "Inspect string changes and flag translation gaps in merge requests.",
          id: "kXOxxb9nWH",
          description: "GitLab product description",
        }),
      },
    ],
  },
  bitbucket: {
    capabilities: [
      {
        title: defineMessage({
          defaultMessage: "Repository file sync",
          id: "lBmxekac7K",
          description: "Bitbucket capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Pull source language files from a Bitbucket branch into a project, on demand or on a schedule.",
          id: "2P5g9GAZ4b",
          description: "Bitbucket capability description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Translation pull requests",
          id: "Gjx6IQuX8l",
          description: "Bitbucket capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Send approved translations back as one pull request per sync, in the repository's own file shapes.",
          id: "WnZEKKcbBf",
          description: "Bitbucket capability description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "One workspace connection",
          id: "Q5K0waga7c",
          description: "Bitbucket capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "An admin connects Bitbucket once, and scheduled syncs keep running without anyone signed in.",
          id: "nzL3quSARW",
          description: "Bitbucket capability description",
        }),
      },
    ],
    workflows: [
      {
        title: defineMessage({
          defaultMessage: "Keep locale files current",
          id: "ycz2VCFPdo",
          description: "Bitbucket workflow example title",
        }),
        steps: [
          {
            label: defineMessage({
              defaultMessage: "Source file changes on Bitbucket",
              id: "OFZoTGQLF5",
              description: "Bitbucket workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Hyperlocalise syncs the project",
              id: "4W+Vh6QLxc",
              description: "Bitbucket workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Translations open a pull request",
              id: "Ys9rNHOLpW",
              description: "Bitbucket workflow step label",
            }),
          },
        ],
      },
    ],
    setupSteps: [
      {
        title: defineMessage({
          defaultMessage: "Connect Bitbucket",
          id: "0N4BLJfDH1",
          description: "Bitbucket setup step title",
        }),
        description: defineMessage({
          defaultMessage: "An admin signs in to Bitbucket once from workspace Integrations.",
          id: "CPY+xYgijd",
          description: "Bitbucket setup step description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Choose a repository",
          id: "K39ESVKzE4",
          description: "Bitbucket setup step title",
        }),
        description: defineMessage({
          defaultMessage:
            "In a project's Sync settings, pick the repository, branch and where each language's files live.",
          id: "5WsOMY7E7b",
          description: "Bitbucket setup step description",
        }),
      },
    ],
    products: [
      {
        name: defineMessage({
          defaultMessage: "Project sync",
          id: "tLZxhOicPB",
          description: "Bitbucket product name",
        }),
        description: defineMessage({
          defaultMessage:
            "Sync Bitbucket locale files with Hyperlocalise projects and review translations before they merge.",
          id: "0GDDgXxeT0",
          description: "Bitbucket product description",
        }),
      },
    ],
  },
  slack: {
    capabilities: [
      {
        title: defineMessage({
          defaultMessage: "Review notifications",
          id: "COOnyA0jv2",
          description: "Slack capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Route translation review requests and status updates to the channels that own the work.",
          id: "5Fov4V323r",
          description: "Slack capability description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Thread-based coordination",
          id: "fyIjUnvFG3",
          description: "Slack capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Discuss string changes, approve translations, and resolve blockers without leaving Slack.",
          id: "h3IqmYAkzV",
          description: "Slack capability description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Launch alerts",
          id: "ZmUwCfLkel",
          description: "Slack capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Get notified when locales are ready, blockers appear, or launch deadlines approach.",
          id: "bqz1xLE6qh",
          description: "Slack capability description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Agent mentions",
          id: "ltlusSHh9X",
          description: "Slack capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Mention the localisation bot to ask about project status, string context, or review queues.",
          id: "oX6io5JYh2",
          description: "Slack capability description",
        }),
      },
    ],
    workflows: [
      {
        title: defineMessage({
          defaultMessage: "Notify reviewers when strings change",
          id: "Iy5KYlRHEK",
          description: "Slack workflow example title",
        }),
        steps: [
          {
            label: defineMessage({
              defaultMessage: "New strings submitted",
              id: "lYestEu9h1",
              description: "Slack workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Review posted to #localization",
              id: "skfQm7mGop",
              description: "Slack workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Reviewer approves in thread",
              id: "yqmhYScgFk",
              description: "Slack workflow step label",
            }),
          },
        ],
      },
      {
        title: defineMessage({
          defaultMessage: "Escalate launch blockers",
          id: "ZlP+04K0El",
          description: "Slack workflow example title",
        }),
        steps: [
          {
            label: defineMessage({
              defaultMessage: "Locale fails QA check",
              id: "QEYs+4IKQU",
              description: "Slack workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Alert sent to #launch",
              id: "67EFGqA+/q",
              description: "Slack workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Owner assigned in thread",
              id: "tGPiw75ViN",
              description: "Slack workflow step label",
            }),
          },
        ],
      },
      {
        title: defineMessage({
          defaultMessage: "Celebrate locale launches",
          id: "ZtjeJYQKeY",
          description: "Slack workflow example title",
        }),
        steps: [
          {
            label: defineMessage({
              defaultMessage: "All locales approved",
              id: "VwFatfCrVo",
              description: "Slack workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Launch summary posted",
              id: "kETV5gBJ4s",
              description: "Slack workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Team notified in channel",
              id: "q18lx9lmpv",
              description: "Slack workflow step label",
            }),
          },
        ],
      },
    ],
    setupSteps: [
      {
        title: defineMessage({
          defaultMessage: "Install the Slack app",
          id: "8LoLPmBDES",
          description: "Slack setup step title",
        }),
        description: defineMessage({
          defaultMessage:
            "After a demo or sign-in, connect Slack and authorize the workspace that should receive review requests.",
          id: "JaRpAwGuh2",
          description: "Slack setup step description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Choose notification channels",
          id: "x4Y7AfweaV",
          description: "Slack setup step title",
        }),
        description: defineMessage({
          defaultMessage:
            "Select which channels receive review requests, launch alerts, and agent notifications.",
          id: "YbdxmGfWg5",
          description: "Slack setup step description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Configure automations",
          id: "bamw0yrkEa",
          description: "Slack setup step title",
        }),
        description: defineMessage({
          defaultMessage:
            "Set up Automations to post to Slack when translation events occur in your projects.",
          id: "PnyRRl2p0i",
          description: "Slack setup step description",
        }),
      },
    ],
    products: [
      {
        name: defineMessage({
          defaultMessage: "Channel notifications",
          id: "4Jugy83x5L",
          description: "Slack product name",
        }),
        description: defineMessage({
          defaultMessage: "Post review requests and status updates to team channels.",
          id: "k5fuw2NuvQ",
          description: "Slack product description",
        }),
      },
      {
        name: defineMessage({
          defaultMessage: "Thread reviews",
          id: "OX4sS3L/nn",
          description: "Slack product name",
        }),
        description: defineMessage({
          defaultMessage: "Approve translations and resolve blockers directly in Slack threads.",
          id: "ZdNu7JT6mP",
          description: "Slack product description",
        }),
      },
      {
        name: defineMessage({
          defaultMessage: "Localization bot",
          id: "/VfInx9nmv",
          description: "Slack product name",
        }),
        description: defineMessage({
          defaultMessage: "Ask the bot about project status, string context, and review queues.",
          id: "p/jL8CDwdo",
          description: "Slack product description",
        }),
      },
    ],
  },
  crowdin: {
    capabilities: [
      {
        title: defineMessage({
          defaultMessage: "Live project browsing",
          id: "XUIEL2srGi",
          description: "Crowdin capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Browse Crowdin projects, jobs, and translation data alongside native Hyperlocalise work.",
          id: "UQDNb+a2jz",
          description: "Crowdin capability description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "OAuth and PAT setup",
          id: "Wqf1WOuwWI",
          description: "Crowdin capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Connect with user OAuth or personal access tokens depending on your team's security policy.",
          id: "gO4FHs1nJJ",
          description: "Crowdin capability description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Agent TMS context",
          id: "azwKo9V4eD",
          description: "Crowdin capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Give agents access to Crowdin project structure, strings, and job status for smarter workflows.",
          id: "Wzrc6vJs55",
          description: "Crowdin capability description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Bidirectional sync",
          id: "UpGnf003vw",
          description: "Crowdin capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Keep Hyperlocalise and Crowdin aligned so translation work does not drift between systems.",
          id: "CLLUeCSlP1",
          description: "Crowdin capability description",
        }),
      },
    ],
    workflows: [
      {
        title: defineMessage({
          defaultMessage: "Pull latest strings from Crowdin",
          id: "UErdTCK1X8",
          description: "Crowdin workflow example title",
        }),
        steps: [
          {
            label: defineMessage({
              defaultMessage: "Crowdin job completed",
              id: "C0UMYSb3f1",
              description: "Crowdin workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Strings synced to Hyperlocalise",
              id: "tipgfW4tCH",
              description: "Crowdin workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Review queue updated",
              id: "Me6E3oC1/j",
              description: "Crowdin workflow step label",
            }),
          },
        ],
      },
      {
        title: defineMessage({
          defaultMessage: "Push approved translations back",
          id: "pf5FGP9vS5",
          description: "Crowdin workflow example title",
        }),
        steps: [
          {
            label: defineMessage({
              defaultMessage: "Translations approved",
              id: "ztp6SALphZ",
              description: "Crowdin workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Strings pushed to Crowdin",
              id: "upuBNzn91D",
              description: "Crowdin workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "GitHub PR opened with locale files",
              id: "gFGTS6Ys58",
              description: "Crowdin workflow step label",
            }),
          },
        ],
      },
    ],
    setupSteps: [
      {
        title: defineMessage({
          defaultMessage: "Connect Crowdin",
          id: "ZEIofoQQY6",
          description: "Crowdin setup step title",
        }),
        description: defineMessage({
          defaultMessage:
            "Open Integrations, find Crowdin, and connect with OAuth or a personal access token.",
          id: "AmKReBYfVz",
          description: "Crowdin setup step description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Select projects",
          id: "jrmCNhxLBE",
          description: "Crowdin setup step title",
        }),
        description: defineMessage({
          defaultMessage:
            "Choose which Crowdin projects to link so agents and reviewers can browse live TMS data.",
          id: "2F8kvUcqNv",
          description: "Crowdin setup step description",
        }),
      },
    ],
    products: [
      {
        name: defineMessage({
          defaultMessage: "Project browser",
          id: "S7bDomKEVL",
          description: "Crowdin product name",
        }),
        description: defineMessage({
          defaultMessage: "Browse Crowdin projects, files, and jobs from Hyperlocalise.",
          id: "ZVG+nC6O+B",
          description: "Crowdin product description",
        }),
      },
      {
        name: defineMessage({
          defaultMessage: "String sync",
          id: "gCRpfMoylb",
          description: "Crowdin product name",
        }),
        description: defineMessage({
          defaultMessage: "Import and export translation data between Crowdin and your workspace.",
          id: "LMxFa0p+Ae",
          description: "Crowdin product description",
        }),
      },
      {
        name: defineMessage({
          defaultMessage: "Agent context",
          id: "tEfsLBCXzx",
          description: "Crowdin product name",
        }),
        description: defineMessage({
          defaultMessage: "Give localization agents live TMS context for smarter translation work.",
          id: "3VicCSPAQQ",
          description: "Crowdin product description",
        }),
      },
    ],
  },
  lokalise: {
    capabilities: [
      {
        title: defineMessage({
          defaultMessage: "OAuth project access",
          id: "/zwD2H/kbB",
          description: "Lokalise capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Connect with user OAuth to browse Lokalise projects, tasks, and linguistic assets securely.",
          id: "P51am+znDh",
          description: "Lokalise capability description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Glossary and TM access",
          id: "gdIk2cmO33",
          description: "Lokalise capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Surface glossaries and translation memories so agents apply consistent terminology.",
          id: "Hk9S/IjIPU",
          description: "Lokalise capability description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Task visibility",
          id: "pvrTg8Za7G",
          description: "Lokalise capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "See Lokalise tasks and assignment status alongside Hyperlocalise review workflows.",
          id: "q1zyF3ol9z",
          description: "Lokalise capability description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Hybrid TMS workflows",
          id: "PxK0hf78Nu",
          description: "Lokalise capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Run agent-native localization on top of Lokalise without forcing teams to switch tools.",
          id: "j6gowDXQLA",
          description: "Lokalise capability description",
        }),
      },
    ],
    workflows: [
      {
        title: defineMessage({
          defaultMessage: "Assign Lokalise tasks from agent review",
          id: "B/62vmOdpq",
          description: "Lokalise workflow example title",
        }),
        steps: [
          {
            label: defineMessage({
              defaultMessage: "Agent flags terminology issue",
              id: "twZq+24b4L",
              description: "Lokalise workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Lokalise task created",
              id: "wWSoY3cEcI",
              description: "Lokalise workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Translator notified",
              id: "y/f8CytnaL",
              description: "Lokalise workflow step label",
            }),
          },
        ],
      },
      {
        title: defineMessage({
          defaultMessage: "Import glossary for agent context",
          id: "4BBq6zfXKu",
          description: "Lokalise workflow example title",
        }),
        steps: [
          {
            label: defineMessage({
              defaultMessage: "Glossary updated in Lokalise",
              id: "t3CMFBUcJv",
              description: "Lokalise workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Terms synced to Hyperlocalise",
              id: "z4kTCke007",
              description: "Lokalise workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Agents apply brand terms",
              id: "p+2NjvdufM",
              description: "Lokalise workflow step label",
            }),
          },
        ],
      },
    ],
    setupSteps: [
      {
        title: defineMessage({
          defaultMessage: "Authorize with OAuth",
          id: "H9VFcbnk9E",
          description: "Lokalise setup step title",
        }),
        description: defineMessage({
          defaultMessage:
            "Connect Lokalise from workspace Integrations using your Lokalise account OAuth flow.",
          id: "5bL/PKm6pZ",
          description: "Lokalise setup step description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Link projects",
          id: "fDCPSvfLDw",
          description: "Lokalise setup step title",
        }),
        description: defineMessage({
          defaultMessage:
            "Select Lokalise projects to expose in Hyperlocalise for browsing and agent workflows.",
          id: "pW124gxXs3",
          description: "Lokalise setup step description",
        }),
      },
    ],
    products: [
      {
        name: defineMessage({
          defaultMessage: "Project browser",
          id: "Jincdzl9Pd",
          description: "Lokalise product name",
        }),
        description: defineMessage({
          defaultMessage: "Browse Lokalise projects, keys, and tasks from your workspace.",
          id: "FaCn6ane76",
          description: "Lokalise product description",
        }),
      },
      {
        name: defineMessage({
          defaultMessage: "Linguistic assets",
          id: "MZMsqqVuVH",
          description: "Lokalise product name",
        }),
        description: defineMessage({
          defaultMessage: "Access glossaries and translation memories for consistent agent output.",
          id: "HtRybHiamP",
          description: "Lokalise product description",
        }),
      },
    ],
  },
  phrase: {
    capabilities: [
      {
        title: defineMessage({
          defaultMessage: "Enterprise project access",
          id: "CqF4RX3i1k",
          description: "Phrase capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Browse Phrase projects and jobs with OAuth-backed access for enterprise TMS programs.",
          id: "sPdpUzyqJ+",
          description: "Phrase capability description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Job status visibility",
          id: "rg9QPT5CYV",
          description: "Phrase capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "See translation job progress and assignment status inside Hyperlocalise launch workflows.",
          id: "7l/eubskv6",
          description: "Phrase capability description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Agent TMS context",
          id: "GheMNRzjsa",
          description: "Phrase capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Give agents Phrase project structure and string data for context-aware translation.",
          id: "AATk+OKtWM",
          description: "Phrase capability description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Launch coordination",
          id: "E/tbzQlD1j",
          description: "Phrase capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Coordinate enterprise localization launches with Phrase jobs visible to your whole team.",
          id: "RlRUjspMMP",
          description: "Phrase capability description",
        }),
      },
    ],
    workflows: [
      {
        title: defineMessage({
          defaultMessage: "Track Phrase job completion",
          id: "4yb/mciSk3",
          description: "Phrase workflow example title",
        }),
        steps: [
          {
            label: defineMessage({
              defaultMessage: "Phrase job assigned",
              id: "AzDXA6znnV",
              description: "Phrase workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Progress synced to Hyperlocalise",
              id: "lZ+z6sgo3b",
              description: "Phrase workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Launch owner notified",
              id: "voBHSa+uS1",
              description: "Phrase workflow step label",
            }),
          },
        ],
      },
      {
        title: defineMessage({
          defaultMessage: "Route blockers to Slack",
          id: "OuNwp8+AiL",
          description: "Phrase workflow example title",
        }),
        steps: [
          {
            label: defineMessage({
              defaultMessage: "Phrase job overdue",
              id: "OReg6GVERD",
              description: "Phrase workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Alert posted to Slack",
              id: "xda+du+vNI",
              description: "Phrase workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "PM escalates in thread",
              id: "4vdE74QUB5",
              description: "Phrase workflow step label",
            }),
          },
        ],
      },
    ],
    setupSteps: [
      {
        title: defineMessage({
          defaultMessage: "Connect with OAuth",
          id: "ma1QLjr5wA",
          description: "Phrase setup step title",
        }),
        description: defineMessage({
          defaultMessage:
            "Authorize Hyperlocalise to access your Phrase account from workspace Integrations.",
          id: "PT1CByVjlf",
          description: "Phrase setup step description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Select projects and jobs",
          id: "kaephEvFdS",
          description: "Phrase setup step title",
        }),
        description: defineMessage({
          defaultMessage:
            "Link Phrase projects so job status and string data appear in your localization workspace.",
          id: "iEOLi+OKaR",
          description: "Phrase setup step description",
        }),
      },
    ],
    products: [
      {
        name: defineMessage({
          defaultMessage: "Project browser",
          id: "M18NmWoW3V",
          description: "Phrase product name",
        }),
        description: defineMessage({
          defaultMessage: "Browse Phrase projects and localization jobs from Hyperlocalise.",
          id: "++q8fdWczb",
          description: "Phrase product description",
        }),
      },
      {
        name: defineMessage({
          defaultMessage: "Job tracking",
          id: "5PHDLVSeAW",
          description: "Phrase product name",
        }),
        description: defineMessage({
          defaultMessage: "Monitor translation job progress alongside launch workflows.",
          id: "bjvQkKOYG8",
          description: "Phrase product description",
        }),
      },
    ],
  },
  smartling: {
    capabilities: [
      {
        title: defineMessage({
          defaultMessage: "Enterprise program visibility",
          id: "tKCDv3SbkJ",
          description: "Smartling capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Bring large-scale Smartling programs into the same workspace your launch team uses.",
          id: "/1BJUFsWtx",
          description: "Smartling capability description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Agent workflows on TMS data",
          id: "w0AX3KINzB",
          description: "Smartling capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Run agent-native localization reviews on top of existing Smartling infrastructure.",
          id: "pDuEiMmy7N",
          description: "Smartling capability description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Launch coordination",
          id: "21oD2GxvVz",
          description: "Smartling capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Coordinate multi-locale launches with Smartling job status visible to stakeholders.",
          id: "rIl7LS4CEv",
          description: "Smartling capability description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Review layer",
          id: "C/AC7psi/V",
          description: "Smartling capability title",
        }),
        description: defineMessage({
          defaultMessage: "Add Hyperlocalise review and QA on top of Smartling translation output.",
          id: "u54Vr4WKCY",
          description: "Smartling capability description",
        }),
      },
    ],
    workflows: [
      {
        title: defineMessage({
          defaultMessage: "QA Smartling output before launch",
          id: "HUjnNVC1+f",
          description: "Smartling workflow example title",
        }),
        steps: [
          {
            label: defineMessage({
              defaultMessage: "Smartling job completed",
              id: "Nph1y9sEjz",
              description: "Smartling workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Strings imported for review",
              id: "a1XHV6psrV",
              description: "Smartling workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "QA findings routed to reviewers",
              id: "jbCgBOb+TM",
              description: "Smartling workflow step label",
            }),
          },
        ],
      },
    ],
    setupSteps: [
      {
        title: defineMessage({
          defaultMessage: "Connect Smartling",
          id: "8qB9rXoVnh",
          description: "Smartling setup step title",
        }),
        description: defineMessage({
          defaultMessage:
            "Link your Smartling account from workspace Integrations to enable program visibility.",
          id: "EUtd4wTlOK",
          description: "Smartling setup step description",
        }),
      },
    ],
    products: [
      {
        name: defineMessage({
          defaultMessage: "Program browser",
          id: "GvO8amhaNi",
          description: "Smartling product name",
        }),
        description: defineMessage({
          defaultMessage: "Browse Smartling projects and jobs from your Hyperlocalise workspace.",
          id: "1JVV5jsn7X",
          description: "Smartling product description",
        }),
      },
      {
        name: defineMessage({
          defaultMessage: "Review layer",
          id: "uTvnPE4eRG",
          description: "Smartling product name",
        }),
        description: defineMessage({
          defaultMessage: "Add agent-native QA and review on top of Smartling translations.",
          id: "A1e35JfKUW",
          description: "Smartling product description",
        }),
      },
    ],
  },
  contentful: {
    capabilities: [
      {
        title: defineMessage({
          defaultMessage: "Space and environment targeting",
          id: "X1TT1B3IZK",
          description: "Contentful capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Connect specific Contentful spaces and environments for precise content localization.",
          id: "YLeO9LmkzC",
          description: "Contentful capability description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Agentic article translation",
          id: "eW1vhViWgD",
          description: "Contentful capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Let agents translate structured content entries while preserving field types and relationships.",
          id: "YxWn1g8jNy",
          description: "Contentful capability description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Draft writeback",
          id: "jO26J8UIQX",
          description: "Contentful capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Write localized drafts back to Contentful so editors can review before publishing.",
          id: "GSS6cu1YtT",
          description: "Contentful capability description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Content-type aware",
          id: "HPwF3Yy9mH",
          description: "Contentful capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Target specific content types so agents only translate the fields that need localization.",
          id: "CVlvtRXv6E",
          description: "Contentful capability description",
        }),
      },
    ],
    workflows: [
      {
        title: defineMessage({
          defaultMessage: "Translate blog posts to new locales",
          id: "N2We5fPLw6",
          description: "Contentful workflow example title",
        }),
        steps: [
          {
            label: defineMessage({
              defaultMessage: "Article published in English",
              id: "yTZquu5m0A",
              description: "Contentful workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Agent drafts German version",
              id: "04ptXjx0R3",
              description: "Contentful workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Draft saved to Contentful",
              id: "OkcrE6wYa8",
              description: "Contentful workflow step label",
            }),
          },
        ],
      },
      {
        title: defineMessage({
          defaultMessage: "Localize product pages for launch",
          id: "1W+na9JAlr",
          description: "Contentful workflow example title",
        }),
        steps: [
          {
            label: defineMessage({
              defaultMessage: "New product entry created",
              id: "lZ3usILQyF",
              description: "Contentful workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Translations drafted for 5 locales",
              id: "uwYFgFtfpi",
              description: "Contentful workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Editor reviews drafts in Contentful",
              id: "8Vlggrf/fY",
              description: "Contentful workflow step label",
            }),
          },
        ],
      },
      {
        title: defineMessage({
          defaultMessage: "Keep SEO metadata localized",
          id: "9lQXJPWyFS",
          description: "Contentful workflow example title",
        }),
        steps: [
          {
            label: defineMessage({
              defaultMessage: "SEO fields updated",
              id: "bSkCRyyvwP",
              description: "Contentful workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Ahrefs keywords applied per locale",
              id: "D/p8AApnX8",
              description: "Contentful workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Localized meta written back",
              id: "vJoU96aFiv",
              description: "Contentful workflow step label",
            }),
          },
        ],
      },
    ],
    setupSteps: [
      {
        title: defineMessage({
          defaultMessage: "Connect your space",
          id: "8XypIR1YYV",
          description: "Contentful setup step title",
        }),
        description: defineMessage({
          defaultMessage:
            "Authorize Hyperlocalise to access your Contentful space from workspace Integrations.",
          id: "x/8ycEH29R",
          description: "Contentful setup step description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Select environment and content types",
          id: "0RHJsOjFjO",
          description: "Contentful setup step title",
        }),
        description: defineMessage({
          defaultMessage:
            "Choose the environment and content types agents should translate and write back to.",
          id: "LW5Ho15iv6",
          description: "Contentful setup step description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Configure writeback",
          id: "eC0By87m3W",
          description: "Contentful setup step title",
        }),
        description: defineMessage({
          defaultMessage:
            "Set whether agents write drafts or published entries, and which locales to target.",
          id: "7VkylDg0PN",
          description: "Contentful setup step description",
        }),
      },
    ],
    products: [
      {
        name: defineMessage({
          defaultMessage: "Space connections",
          id: "jlmGDWpFbk",
          description: "Contentful product name",
        }),
        description: defineMessage({
          defaultMessage: "Link Contentful spaces and environments for targeted localization.",
          id: "0A+sIkrjkw",
          description: "Contentful product description",
        }),
      },
      {
        name: defineMessage({
          defaultMessage: "Entry translation",
          id: "YycS8o5r8f",
          description: "Contentful product name",
        }),
        description: defineMessage({
          defaultMessage: "Translate structured entries while preserving field types and links.",
          id: "Ye72MgSgGI",
          description: "Contentful product description",
        }),
      },
      {
        name: defineMessage({
          defaultMessage: "Draft writeback",
          id: "IMvEGkX565",
          description: "Contentful product name",
        }),
        description: defineMessage({
          defaultMessage: "Write localized drafts back for editor review before publishing.",
          id: "dX6wqb7l3p",
          description: "Contentful product description",
        }),
      },
    ],
  },
  canva: {
    capabilities: [
      {
        title: defineMessage({
          defaultMessage: "Design asset localization",
          id: "jAq8Tw1YKc",
          description: "Canva capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Localize text layers and campaign creative in Canva designs without rebuilding layouts.",
          id: "wBTqrGxknl",
          description: "Canva capability description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Campaign creative workflows",
          id: "nuYixNm0aI",
          description: "Canva capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Adapt marketing campaigns for new markets while keeping brand visuals consistent.",
          id: "GCkeFH+bCY",
          description: "Canva capability description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Brand consistency",
          id: "8xvVUtIIt9",
          description: "Canva capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Apply glossary and style guide terms to design copy for on-brand localized creative.",
          id: "oIdKCidGc3",
          description: "Canva capability description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Visual launch coordination",
          id: "8JXDeVgoeu",
          description: "Canva capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Keep visual launch assets in the same localization operating system as product copy.",
          id: "aeAMRxuQHx",
          description: "Canva capability description",
        }),
      },
    ],
    workflows: [
      {
        title: defineMessage({
          defaultMessage: "Localize campaign banners for new markets",
          id: "Mp0UAG+wyt",
          description: "Canva workflow example title",
        }),
        steps: [
          {
            label: defineMessage({
              defaultMessage: "Campaign design approved",
              id: "eYPOholm3K",
              description: "Canva workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Text layers translated per locale",
              id: "0QtZn7X/AE",
              description: "Canva workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Localized versions saved in Canva",
              id: "WNLdK2aoHq",
              description: "Canva workflow step label",
            }),
          },
        ],
      },
      {
        title: defineMessage({
          defaultMessage: "Adapt social posts for regional launch",
          id: "lbM5jauvyK",
          description: "Canva workflow example title",
        }),
        steps: [
          {
            label: defineMessage({
              defaultMessage: "Social template selected",
              id: "uE8A4ckrD3",
              description: "Canva workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Copy localized with brand glossary",
              id: "3XuC0y19/o",
              description: "Canva workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Regional variants ready to publish",
              id: "91r386WS8S",
              description: "Canva workflow step label",
            }),
          },
        ],
      },
    ],
    setupSteps: [
      {
        title: defineMessage({
          defaultMessage: "Connect Canva",
          id: "r8kGyHmuDX",
          description: "Canva setup step title",
        }),
        description: defineMessage({
          defaultMessage:
            "Authorize Hyperlocalise to access your Canva account from workspace Integrations.",
          id: "bjw9gGDYhX",
          description: "Canva setup step description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Select brand kits and folders",
          id: "1KW/2bdU4U",
          description: "Canva setup step title",
        }),
        description: defineMessage({
          defaultMessage:
            "Choose which Canva brand kits and design folders to include in localization workflows.",
          id: "i76Ht6whS5",
          description: "Canva setup step description",
        }),
      },
    ],
    products: [
      {
        name: defineMessage({
          defaultMessage: "Design localization",
          id: "20BVg5axLf",
          description: "Canva product name",
        }),
        description: defineMessage({
          defaultMessage: "Translate text layers in Canva designs for market-specific creative.",
          id: "dgG/p5JM7R",
          description: "Canva product description",
        }),
      },
      {
        name: defineMessage({
          defaultMessage: "Campaign adaptation",
          id: "Q+/EcMeZ7c",
          description: "Canva product name",
        }),
        description: defineMessage({
          defaultMessage:
            "Adapt marketing campaigns for new locales while preserving brand visuals.",
          id: "AT8j6PY7rC",
          description: "Canva product description",
        }),
      },
    ],
  },
  intercom: {
    capabilities: [
      {
        title: defineMessage({
          defaultMessage: "Help center localization",
          id: "NPcYucT1Y8",
          description: "Intercom capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Translate support articles and help center content for global customer bases.",
          id: "Ns/D790J4F",
          description: "Intercom capability description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "In-product messaging",
          id: "bj+UD0u/G/",
          description: "Intercom capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Localize tours, banners, and in-app messages so onboarding feels native in every market.",
          id: "3NIljhCmVy",
          description: "Intercom capability description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Consistent review process",
          id: "SxrwNdB+r9",
          description: "Intercom capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Run support content through the same review workflow as product strings.",
          id: "2zsptsyKJp",
          description: "Intercom capability description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Launch alignment",
          id: "F79rt1uW41",
          description: "Intercom capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Ship localized support content alongside product launches in new markets.",
          id: "gjN5gUW9xj",
          description: "Intercom capability description",
        }),
      },
    ],
    workflows: [
      {
        title: defineMessage({
          defaultMessage: "Localize help articles for market launch",
          id: "7DIJT6B2aM",
          description: "Intercom workflow example title",
        }),
        steps: [
          {
            label: defineMessage({
              defaultMessage: "New feature ships",
              id: "bkYCHr5JDl",
              description: "Intercom workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Help articles drafted in 4 locales",
              id: "zCrPVra9V8",
              description: "Intercom workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Articles published in Intercom",
              id: "n6sXcwuCiu",
              description: "Intercom workflow step label",
            }),
          },
        ],
      },
      {
        title: defineMessage({
          defaultMessage: "Translate onboarding tours",
          id: "aO2fDDXBVP",
          description: "Intercom workflow example title",
        }),
        steps: [
          {
            label: defineMessage({
              defaultMessage: "Tour copy updated in English",
              id: "TAPePxputA",
              description: "Intercom workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Translations reviewed in Hyperlocalise",
              id: "ziOhKfv0vI",
              description: "Intercom workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Localized tour pushed to Intercom",
              id: "C0kY4H+TkG",
              description: "Intercom workflow step label",
            }),
          },
        ],
      },
    ],
    setupSteps: [
      {
        title: defineMessage({
          defaultMessage: "Connect Intercom",
          id: "wBokkssfh4",
          description: "Intercom setup step title",
        }),
        description: defineMessage({
          defaultMessage:
            "Authorize Hyperlocalise to access your Intercom workspace from Integrations.",
          id: "dvocfMDNqE",
          description: "Intercom setup step description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Select content types",
          id: "AN4bIgReLo",
          description: "Intercom setup step title",
        }),
        description: defineMessage({
          defaultMessage:
            "Choose which Intercom content types to localize: articles, messages, or tours.",
          id: "bI/iRi65Ys",
          description: "Intercom setup step description",
        }),
      },
    ],
    products: [
      {
        name: defineMessage({
          defaultMessage: "Help center",
          id: "JR1gSnxn+S",
          description: "Intercom product name",
        }),
        description: defineMessage({
          defaultMessage: "Translate support articles and documentation for global customers.",
          id: "P34LWKNYe+",
          description: "Intercom product description",
        }),
      },
      {
        name: defineMessage({
          defaultMessage: "In-product messaging",
          id: "ChFRfTR60m",
          description: "Intercom product name",
        }),
        description: defineMessage({
          defaultMessage: "Localize tours, banners, and onboarding messages per market.",
          id: "tnfvMZ5m7h",
          description: "Intercom product description",
        }),
      },
    ],
  },
  ahrefs: {
    capabilities: [
      {
        title: defineMessage({
          defaultMessage: "Keyword research per locale",
          id: "jdmF7x0/Tk",
          description: "Ahrefs capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Feed locale-specific keyword data into content planning and translation prioritization.",
          id: "e2qtcwab5D",
          description: "Ahrefs capability description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Ranking context",
          id: "ScPgzxG6kk",
          description: "Ahrefs capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "See how pages rank in target markets to prioritize which content to localize first.",
          id: "KfQFl1PqGw",
          description: "Ahrefs capability description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Content planning",
          id: "U8thnxbwvJ",
          description: "Ahrefs capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Use search data to decide which pages and topics deserve localization investment.",
          id: "FKvNhUFjk6",
          description: "Ahrefs capability description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "SEO-informed translation",
          id: "FfxemNl+kd",
          description: "Ahrefs capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Give agents keyword context so localized content targets real search intent.",
          id: "o1rWCe/fUL",
          description: "Ahrefs capability description",
        }),
      },
    ],
    workflows: [
      {
        title: defineMessage({
          defaultMessage: "Prioritize pages for localization",
          id: "oeGzK91BcZ",
          description: "Ahrefs workflow example title",
        }),
        steps: [
          {
            label: defineMessage({
              defaultMessage: "Ahrefs ranking data imported",
              id: "QsuaNo2jF/",
              description: "Ahrefs workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "High-traffic pages flagged",
              id: "4F1BRzNN6T",
              description: "Ahrefs workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Localization queue prioritized",
              id: "XmU4CaA6mz",
              description: "Ahrefs workflow step label",
            }),
          },
        ],
      },
      {
        title: defineMessage({
          defaultMessage: "Optimize localized meta descriptions",
          id: "4bKD/HqDOQ",
          description: "Ahrefs workflow example title",
        }),
        steps: [
          {
            label: defineMessage({
              defaultMessage: "Target keywords identified",
              id: "iYqSESVg/T",
              description: "Ahrefs workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Agent drafts SEO-aware copy",
              id: "szGV7PpoUz",
              description: "Ahrefs workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Meta written to Contentful",
              id: "8zC+xyTY6B",
              description: "Ahrefs workflow step label",
            }),
          },
        ],
      },
    ],
    setupSteps: [
      {
        title: defineMessage({
          defaultMessage: "Connect Ahrefs",
          id: "hRakD+W9XO",
          description: "Ahrefs setup step title",
        }),
        description: defineMessage({
          defaultMessage:
            "Link your Ahrefs account from workspace Integrations to import keyword and ranking data.",
          id: "0wm6q6N7XX",
          description: "Ahrefs setup step description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Select target markets",
          id: "uxsMsRqQek",
          description: "Ahrefs setup step title",
        }),
        description: defineMessage({
          defaultMessage: "Choose which country and language combinations to pull search data for.",
          id: "ygtQsxXpHP",
          description: "Ahrefs setup step description",
        }),
      },
    ],
    products: [
      {
        name: defineMessage({
          defaultMessage: "Keyword research",
          id: "E3qpyKes/O",
          description: "Ahrefs product name",
        }),
        description: defineMessage({
          defaultMessage: "Import locale-specific keyword data for content planning.",
          id: "gd+I6fsu/z",
          description: "Ahrefs product description",
        }),
      },
      {
        name: defineMessage({
          defaultMessage: "Ranking insights",
          id: "1BxZtCqull",
          description: "Ahrefs product name",
        }),
        description: defineMessage({
          defaultMessage: "See page rankings per market to prioritize localization work.",
          id: "lIo3+2Dl2D",
          description: "Ahrefs product description",
        }),
      },
    ],
  },
  semrush: {
    capabilities: [
      {
        title: defineMessage({
          defaultMessage: "Competitive research",
          id: "f4qLxqGRc7",
          description: "Semrush capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Understand competitor content strategies in target markets before localizing.",
          id: "HKmpvVvZa9",
          description: "Semrush capability description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Keyword intelligence",
          id: "JAUGLMtQHg",
          description: "Semrush capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Pull keyword and ranking data into Hyperlocalise for search-informed translation.",
          id: "FvzjIqLNGL",
          description: "Semrush capability description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Market prioritization",
          id: "x3IuYM1sci",
          description: "Semrush capability title",
        }),
        description: defineMessage({
          defaultMessage: "Use SEO signals to decide which markets and pages to localize first.",
          id: "E1yU2j34T9",
          description: "Semrush capability description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Content optimization",
          id: "0TFTfvn3s3",
          description: "Semrush capability title",
        }),
        description: defineMessage({
          defaultMessage: "Optimize localized content for search intent in each target language.",
          id: "aymg70TtHh",
          description: "Semrush capability description",
        }),
      },
    ],
    workflows: [
      {
        title: defineMessage({
          defaultMessage: "Plan multilingual content calendar",
          id: "M3x98PSb20",
          description: "Semrush workflow example title",
        }),
        steps: [
          {
            label: defineMessage({
              defaultMessage: "Semrush keyword gaps identified",
              id: "Iwa4rseRZg",
              description: "Semrush workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Content briefs created per locale",
              id: "pOSkzAzaOW",
              description: "Semrush workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Translation queue populated",
              id: "6JSWzJZRzD",
              description: "Semrush workflow step label",
            }),
          },
        ],
      },
      {
        title: defineMessage({
          defaultMessage: "Benchmark competitor localization",
          id: "MHkMRufC6G",
          description: "Semrush workflow example title",
        }),
        steps: [
          {
            label: defineMessage({
              defaultMessage: "Competitor pages analyzed",
              id: "5WyP7WWhWk",
              description: "Semrush workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Gap report generated",
              id: "YCdeU2iTLF",
              description: "Semrush workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Priority pages added to queue",
              id: "xBscGGDXuO",
              description: "Semrush workflow step label",
            }),
          },
        ],
      },
    ],
    setupSteps: [
      {
        title: defineMessage({
          defaultMessage: "Connect Semrush",
          id: "CI+r83b03E",
          description: "Semrush setup step title",
        }),
        description: defineMessage({
          defaultMessage:
            "Link your Semrush account from workspace Integrations to import SEO intelligence.",
          id: "bGUc/hDnqo",
          description: "Semrush setup step description",
        }),
      },
    ],
    products: [
      {
        name: defineMessage({
          defaultMessage: "Keyword intelligence",
          id: "6bj15dVKaJ",
          description: "Semrush product name",
        }),
        description: defineMessage({
          defaultMessage: "Import keyword and ranking data for locale-aware content planning.",
          id: "1lofHH4j7R",
          description: "Semrush product description",
        }),
      },
      {
        name: defineMessage({
          defaultMessage: "Competitive analysis",
          id: "D+51MTRm9W",
          description: "Semrush product name",
        }),
        description: defineMessage({
          defaultMessage: "Benchmark competitor content strategies in target markets.",
          id: "wHz891eEpW",
          description: "Semrush product description",
        }),
      },
    ],
  },
  zernio: {
    capabilities: [
      {
        title: defineMessage({
          defaultMessage: "Cross-platform ads",
          id: "GBKBJKkpNl",
          description: "Zernio capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Create campaigns on Meta, Google Ads, TikTok, LinkedIn, Pinterest, X, and OpenAI Ads from one API key.",
          id: "8OSyPgsGW+",
          description: "Zernio capability description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Localized creative",
          id: "MzTgbgvzaj",
          description: "Zernio capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Push translated headlines, bodies, and landing URLs into live ads after a Hyperlocalise job finishes.",
          id: "zHQ3YHahAW",
          description: "Zernio capability description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Agent tools",
          id: "zHalvSOJDk",
          description: "Zernio capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Automations and inbound MCP agents can list accounts, inspect the ads tree, and create ads or campaigns.",
          id: "ZLzz9IvUdj",
          description: "Zernio capability description",
        }),
      },
    ],
    workflows: [
      {
        title: defineMessage({
          defaultMessage: "Localize then launch ads",
          id: "PvAPdfzcyw",
          description: "Zernio workflow example title",
        }),
        steps: [
          {
            label: defineMessage({
              defaultMessage: "Translate ad copy in Hyperlocalise",
              id: "hqAN5tPFwJ",
              description: "Zernio workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Automation calls Zernio with account and creative",
              id: "RbbnuPTEE8",
              description: "Zernio workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Campaign created paused on the target platform",
              id: "8y6WWEQ2Cb",
              description: "Zernio workflow step label",
            }),
          },
        ],
      },
    ],
    setupSteps: [
      {
        title: defineMessage({
          defaultMessage: "Create a Zernio API key",
          id: "E7n+51EVQM",
          description: "Zernio setup step title",
        }),
        description: defineMessage({
          defaultMessage: "Sign in to Zernio, open API keys, and copy a new sk_ key.",
          id: "ofh3pXADO3",
          description: "Zernio setup step description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Connect the key",
          id: "QTycGRDsjb",
          description: "Zernio setup step title",
        }),
        description: defineMessage({
          defaultMessage:
            "Paste the key under Integrations → Zernio. Hyperlocalise validates it against GET /v1/accounts.",
          id: "tQKKK0k51o",
          description: "Zernio setup step description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Add the ads tool",
          id: "oN0rWnaGHv",
          description: "Zernio setup step title",
        }),
        description: defineMessage({
          defaultMessage:
            "Enable Zernio on an automation, or call zernio_* tools from the hosted MCP server.",
          id: "0UofvDO5st",
          description: "Zernio setup step description",
        }),
      },
    ],
    products: [
      {
        name: defineMessage({
          defaultMessage: "Standalone ads",
          id: "H5OJPiUIvL",
          description: "Zernio product name",
        }),
        description: defineMessage({
          defaultMessage: "Create campaign, ad set, and creative in one POST /v1/ads/create call.",
          id: "qU3YRIeOVE",
          description: "Zernio product description",
        }),
      },
      {
        name: defineMessage({
          defaultMessage: "Campaign shells",
          id: "vU8MUZlPYN",
          description: "Zernio product name",
        }),
        description: defineMessage({
          defaultMessage:
            "Provision an empty campaign, then attach later ads with existingCampaignId.",
          id: "9GuDGtzRP1",
          description: "Zernio product description",
        }),
      },
    ],
  },
  hyperlab: {
    capabilities: [
      {
        title: defineMessage({
          defaultMessage: "Controlled experiments",
          id: "JaN3TPFGsU",
          description: "Hyperlab capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Test localized copy, layouts, or market-specific variants with a subset of users first.",
          id: "Ws7DRLg9Bm",
          description: "Hyperlab capability description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "No separate feature flags",
          id: "/udcP/eaiB",
          description: "Hyperlab capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Run experiments inside Hyperlocalise without bolting on a separate feature-flag stack.",
          id: "+gSR5+JdwO",
          description: "Hyperlab capability description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Locale-aware variants",
          id: "sK5lAi2Rxm",
          description: "Hyperlab capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Test different translations or market-specific messaging before global rollout.",
          id: "E03pcB7RV3",
          description: "Hyperlab capability description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Launch confidence",
          id: "gHDx/fkK1l",
          description: "Hyperlab capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Validate localized experiences with real users before committing to a full market launch.",
          id: "3TPu69i52J",
          description: "Hyperlab capability description",
        }),
      },
    ],
    workflows: [
      {
        title: defineMessage({
          defaultMessage: "A/B test translated headlines",
          id: "A8Qk8KhovH",
          description: "Hyperlab workflow example title",
        }),
        steps: [
          {
            label: defineMessage({
              defaultMessage: "Two headline variants created",
              id: "BqOC/IyewM",
              description: "Hyperlab workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Experiment shown to 10% of users",
              id: "4Wm3wxxZGl",
              description: "Hyperlab workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Winning variant rolled out",
              id: "3rHgtpwBWE",
              description: "Hyperlab workflow step label",
            }),
          },
        ],
      },
      {
        title: defineMessage({
          defaultMessage: "Validate new market copy before launch",
          id: "QhlNVfjFkP",
          description: "Hyperlab workflow example title",
        }),
        steps: [
          {
            label: defineMessage({
              defaultMessage: "German copy drafted",
              id: "QUUqKJJH5G",
              description: "Hyperlab workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Shown to German beta users",
              id: "6eEPm/8A08",
              description: "Hyperlab workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Full DE launch approved",
              id: "1z+LB/h5Og",
              description: "Hyperlab workflow step label",
            }),
          },
        ],
      },
    ],
    setupSteps: [
      {
        title: defineMessage({
          defaultMessage: "Enable Hyperlab",
          id: "OPGah8Ams9",
          description: "Hyperlab setup step title",
        }),
        description: defineMessage({
          defaultMessage:
            "Hyperlab is included with Hyperlocalise. Enable it from your workspace Experiments settings.",
          id: "cxZSS1cTQ6",
          description: "Hyperlab setup step description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Create your first experiment",
          id: "aCSx1DToA1",
          description: "Hyperlab setup step title",
        }),
        description: defineMessage({
          defaultMessage:
            "Define variants, set audience targeting, and choose which localized content to test.",
          id: "FH1NcO8iE4",
          description: "Hyperlab setup step description",
        }),
      },
    ],
    products: [
      {
        name: defineMessage({
          defaultMessage: "A/B experiments",
          id: "Z7xqmIPvM2",
          description: "Hyperlab product name",
        }),
        description: defineMessage({
          defaultMessage: "Test localized copy and layouts with a subset of users before rollout.",
          id: "kXgBgJici1",
          description: "Hyperlab product description",
        }),
      },
      {
        name: defineMessage({
          defaultMessage: "Market validation",
          id: "5lrKKN5F2r",
          description: "Hyperlab product name",
        }),
        description: defineMessage({
          defaultMessage: "Validate new market experiences with real users before full launch.",
          id: "89WeUgQB3c",
          description: "Hyperlab product description",
        }),
      },
    ],
  },
  jira: {
    capabilities: [
      {
        title: defineMessage({
          defaultMessage: "Issue creation from blockers",
          id: "U1RWEKGF8z",
          description: "Jira capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Turn translation blockers into Jira issues so engineering can track and resolve them.",
          id: "yyXFzQXMPL",
          description: "Jira capability description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Workflow sync",
          id: "Hwhw6CkHL9",
          description: "Jira capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Keep localization tasks synchronized with your existing Jira boards and sprints.",
          id: "fYSMRQdEKp",
          description: "Jira capability description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Launch tracking",
          id: "ks6DCDIClD",
          description: "Jira capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Track locale launch milestones alongside engineering deliverables in Jira.",
          id: "Fk1asq9DJx",
          description: "Jira capability description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Cross-team visibility",
          id: "slCQW1u3w1",
          description: "Jira capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Give product and engineering teams visibility into localization blockers.",
          id: "XAe8CMjY7Y",
          description: "Jira capability description",
        }),
      },
    ],
    workflows: [
      {
        title: defineMessage({
          defaultMessage: "Create Jira ticket from translation blocker",
          id: "cwJOm3WhFY",
          description: "Jira workflow example title",
        }),
        steps: [
          {
            label: defineMessage({
              defaultMessage: "Missing string flagged",
              id: "m1E2413TtH",
              description: "Jira workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Jira issue auto-created",
              id: "rVspYOvHCe",
              description: "Jira workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Engineer assigned and notified",
              id: "2NHiZh4kBu",
              description: "Jira workflow step label",
            }),
          },
        ],
      },
      {
        title: defineMessage({
          defaultMessage: "Track locale launch in sprint",
          id: "mSHMoHI6r2",
          description: "Jira workflow example title",
        }),
        steps: [
          {
            label: defineMessage({
              defaultMessage: "Launch epic created",
              id: "Tp0v9xHiwu",
              description: "Jira workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Locale tasks added to sprint",
              id: "x0aS1sST/D",
              description: "Jira workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Progress synced to Hyperlocalise",
              id: "82Md+49TbG",
              description: "Jira workflow step label",
            }),
          },
        ],
      },
    ],
    setupSteps: [
      {
        title: defineMessage({
          defaultMessage: "Connect Jira",
          id: "OpRhHu5DFo",
          description: "Jira setup step title",
        }),
        description: defineMessage({
          defaultMessage:
            "Authorize Hyperlocalise to access your Jira workspace from Integrations.",
          id: "L9kAPKbMeV",
          description: "Jira setup step description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Map projects and issue types",
          id: "VKIEqiYYWr",
          description: "Jira setup step title",
        }),
        description: defineMessage({
          defaultMessage:
            "Select which Jira projects and issue types to use for localization blockers.",
          id: "5QM3qrZuAE",
          description: "Jira setup step description",
        }),
      },
    ],
    products: [
      {
        name: defineMessage({
          defaultMessage: "Issue creation",
          id: "KzPJ87tMTo",
          description: "Jira product name",
        }),
        description: defineMessage({
          defaultMessage: "Create Jira issues automatically from translation blockers.",
          id: "96uDPR9JEm",
          description: "Jira product description",
        }),
      },
      {
        name: defineMessage({
          defaultMessage: "Workflow sync",
          id: "d0XtdX5QLK",
          description: "Jira product name",
        }),
        description: defineMessage({
          defaultMessage: "Keep localization tasks synchronized with Jira boards and sprints.",
          id: "DaJTZzDi8i",
          description: "Jira product description",
        }),
      },
    ],
  },
  linear: {
    capabilities: [
      {
        title: defineMessage({
          defaultMessage: "Issue sync",
          id: "XPv9ct1FRK",
          description: "Linear capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Turn translation blockers into Linear issues without losing product context.",
          id: "yzS0Qhm6cY",
          description: "Linear capability description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Launch coordination",
          id: "+QWHgPwrdz",
          description: "Linear capability title",
        }),
        description: defineMessage({
          defaultMessage: "Track localization launch tasks alongside product delivery in Linear.",
          id: "VErEd/QwZE",
          description: "Linear capability description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Team visibility",
          id: "Ys2w+nUszx",
          description: "Linear capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Give product teams visibility into localization blockers in their existing workflow.",
          id: "nPCvrd6gLU",
          description: "Linear capability description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Fast issue creation",
          id: "o117lbuqdp",
          description: "Linear capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Create Linear issues from review findings with one click from Hyperlocalise.",
          id: "B92LRZ4nlj",
          description: "Linear capability description",
        }),
      },
    ],
    workflows: [
      {
        title: defineMessage({
          defaultMessage: "File Linear issue from review finding",
          id: "QgEk8TF/Fr",
          description: "Linear workflow example title",
        }),
        steps: [
          {
            label: defineMessage({
              defaultMessage: "QA issue found in review",
              id: "P87rDiKn/W",
              description: "Linear workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Linear issue created",
              id: "jckUF1wthf",
              description: "Linear workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Owner notified in Linear",
              id: "1XtIVO0iWw",
              description: "Linear workflow step label",
            }),
          },
        ],
      },
    ],
    setupSteps: [
      {
        title: defineMessage({
          defaultMessage: "Connect Linear",
          id: "pEDTIy/DS3",
          description: "Linear setup step title",
        }),
        description: defineMessage({
          defaultMessage:
            "Authorize Hyperlocalise to access your Linear workspace from Integrations.",
          id: "u+M/t8h593",
          description: "Linear setup step description",
        }),
      },
    ],
    products: [
      {
        name: defineMessage({
          defaultMessage: "Issue creation",
          id: "P1UyLogVit",
          description: "Linear product name",
        }),
        description: defineMessage({
          defaultMessage: "Create Linear issues from translation blockers and review findings.",
          id: "IWNqAnwqRY",
          description: "Linear product description",
        }),
      },
      {
        name: defineMessage({
          defaultMessage: "Launch tracking",
          id: "f+7hW6044t",
          description: "Linear product name",
        }),
        description: defineMessage({
          defaultMessage: "Track localization launch tasks in your product delivery pipeline.",
          id: "1DLOCpSAwA",
          description: "Linear product description",
        }),
      },
    ],
  },
  notion: {
    capabilities: [
      {
        title: defineMessage({
          defaultMessage: "Style guide import",
          id: "/YY5ryoPke",
          description: "Notion capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Import brand style guides and writing rules from Notion for agent context.",
          id: "Nf3mKbeWj1",
          description: "Notion capability description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Glossary sync",
          id: "xDq7YhVRbo",
          description: "Notion capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Pull glossary terms and market notes from Notion so agents apply consistent terminology.",
          id: "E67QfSoBAt",
          description: "Notion capability description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Market guidance",
          id: "MWO5GekfcF",
          description: "Notion capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Give agents locale-specific market notes and cultural guidance from your knowledge base.",
          id: "EmcCJwsnGY",
          description: "Notion capability description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Living documentation",
          id: "LaePE4Nuvs",
          description: "Notion capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Keep agent context in sync with your team's living docs without manual copy-paste.",
          id: "Ohl6zxCQzQ",
          description: "Notion capability description",
        }),
      },
    ],
    workflows: [
      {
        title: defineMessage({
          defaultMessage: "Sync brand glossary to agents",
          id: "iJYkjvkm92",
          description: "Notion workflow example title",
        }),
        steps: [
          {
            label: defineMessage({
              defaultMessage: "Glossary updated in Notion",
              id: "90eNrIziHG",
              description: "Notion workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Terms synced to Hyperlocalise",
              id: "oHF0jK8yhn",
              description: "Notion workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Agents apply brand terms",
              id: "DcupKNsvs8",
              description: "Notion workflow step label",
            }),
          },
        ],
      },
      {
        title: defineMessage({
          defaultMessage: "Import market launch briefs",
          id: "XTuyqcZ1QK",
          description: "Notion workflow example title",
        }),
        steps: [
          {
            label: defineMessage({
              defaultMessage: "Launch brief published in Notion",
              id: "mBdTI9DGj+",
              description: "Notion workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Context imported for agents",
              id: "0nbGYp98XL",
              description: "Notion workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Translations follow market guidance",
              id: "ZqLFJCctnx",
              description: "Notion workflow step label",
            }),
          },
        ],
      },
    ],
    setupSteps: [
      {
        title: defineMessage({
          defaultMessage: "Connect Notion",
          id: "XeHolCho6S",
          description: "Notion setup step title",
        }),
        description: defineMessage({
          defaultMessage:
            "Authorize Hyperlocalise to access your Notion workspace from Integrations.",
          id: "JQxwujv5Mq",
          description: "Notion setup step description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Select pages to import",
          id: "dwKAHTiZKp",
          description: "Notion setup step title",
        }),
        description: defineMessage({
          defaultMessage:
            "Choose which Notion pages contain style guides, glossaries, or market notes.",
          id: "iwCtwmxMzR",
          description: "Notion setup step description",
        }),
      },
    ],
    products: [
      {
        name: defineMessage({
          defaultMessage: "Style guide import",
          id: "FKvWfHYP0t",
          description: "Notion product name",
        }),
        description: defineMessage({
          defaultMessage: "Import brand and writing guidelines from Notion for agent context.",
          id: "HewFE+/xUY",
          description: "Notion product description",
        }),
      },
      {
        name: defineMessage({
          defaultMessage: "Glossary sync",
          id: "duXieChdUP",
          description: "Notion product name",
        }),
        description: defineMessage({
          defaultMessage: "Keep glossary terms in sync between Notion and Hyperlocalise.",
          id: "A1e6xhjoKj",
          description: "Notion product description",
        }),
      },
    ],
  },
  resend: {
    capabilities: [
      {
        title: defineMessage({
          defaultMessage: "Transactional email localization",
          id: "LVFXa0t2ia",
          description: "Resend capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Send localized transactional emails from the same workspace where copy is reviewed.",
          id: "HYdf10Ge1q",
          description: "Resend capability description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Template management",
          id: "z9yEZpMmE4",
          description: "Resend capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Manage email templates per locale with translation memory and review history behind them.",
          id: "7ggMSZS4Zd",
          description: "Resend capability description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Launch-ready emails",
          id: "63l+kt3nIv",
          description: "Resend capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Ship localized welcome, reset, and notification emails alongside product launches.",
          id: "Edan1BsO4x",
          description: "Resend capability description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Review before send",
          id: "heyZSY50+R",
          description: "Resend capability title",
        }),
        description: defineMessage({
          defaultMessage:
            "Run email copy through the same review process as product strings before sending.",
          id: "ZZsEHOX9ix",
          description: "Resend capability description",
        }),
      },
    ],
    workflows: [
      {
        title: defineMessage({
          defaultMessage: "Localize welcome email for new market",
          id: "kZ08c9e5CX",
          description: "Resend workflow example title",
        }),
        steps: [
          {
            label: defineMessage({
              defaultMessage: "Welcome template drafted",
              id: "Hm+hwgqeN+",
              description: "Resend workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Translated and reviewed",
              id: "HnQQbU5/6u",
              description: "Resend workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Sent via Resend per locale",
              id: "/1Fds8EZ+j",
              description: "Resend workflow step label",
            }),
          },
        ],
      },
      {
        title: defineMessage({
          defaultMessage: "Update password reset copy globally",
          id: "uK8coQTxVH",
          description: "Resend workflow example title",
        }),
        steps: [
          {
            label: defineMessage({
              defaultMessage: "Reset email copy updated",
              id: "WjtqOy6eYb",
              description: "Resend workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "All locale variants synced",
              id: "HZGQbjb7wh",
              description: "Resend workflow step label",
            }),
          },
          {
            label: defineMessage({
              defaultMessage: "Templates pushed to Resend",
              id: "s0GRT0+u1o",
              description: "Resend workflow step label",
            }),
          },
        ],
      },
    ],
    setupSteps: [
      {
        title: defineMessage({
          defaultMessage: "Connect Resend",
          id: "oBEJkgj8Fc",
          description: "Resend setup step title",
        }),
        description: defineMessage({
          defaultMessage:
            "Add your Resend API key from workspace Integrations to enable email delivery.",
          id: "lCN2dCQ7Ti",
          description: "Resend setup step description",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Configure email templates",
          id: "xFCz5NJq0a",
          description: "Resend setup step title",
        }),
        description: defineMessage({
          defaultMessage:
            "Set up email templates per locale and link them to your localization projects.",
          id: "Iz6UPTEe6+",
          description: "Resend setup step description",
        }),
      },
    ],
    products: [
      {
        name: defineMessage({
          defaultMessage: "Transactional email",
          id: "pPNpY2b/IH",
          description: "Resend product name",
        }),
        description: defineMessage({
          defaultMessage: "Send localized transactional emails through Resend.",
          id: "pwa6ejiKvl",
          description: "Resend product description",
        }),
      },
      {
        name: defineMessage({
          defaultMessage: "Template localization",
          id: "SzvmQ3dkMa",
          description: "Resend product name",
        }),
        description: defineMessage({
          defaultMessage: "Manage and review email templates per locale before sending.",
          id: "UOVH4xm1Xi",
          description: "Resend product description",
        }),
      },
    ],
  },
} as const satisfies Partial<Record<IntegrationCatalogSlug, IntegrationDetailCopyDescriptors>>;

export function getIntegrationDetailCopyDescriptors(
  slug: string,
): IntegrationDetailCopyDescriptors | null {
  if (!(slug in integrationDetailCopy)) {
    return null;
  }

  return integrationDetailCopy[slug as keyof typeof integrationDetailCopy];
}
