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
import { defineMessage, type MessageDescriptor } from "@formatjs/intl";

import type {
  CompareCategory,
  ComparePillarKey,
  CompareSlug,
} from "@/components/marketing/compare/compare-page-content.copy";
import {
  compareVideoCategoryDiscussion,
  compareVideoCompetitorDiscussion,
} from "@/components/marketing/compare/compare-video-dubbing.copy";

/**
 * Long-form discussion on the /compare pages: how each product handles language,
 * culture and regulation, where the other product is stronger, what's good to know
 * about Hyperlocalise, and our take. The aim is a page a reader would call fair.
 */

export type CompareTitledItem = { title: MessageDescriptor; description: MessageDescriptor };

export type ComparePillarDiscussion = {
  competitor: MessageDescriptor;
  hyperlocalise: MessageDescriptor;
  takeaway: MessageDescriptor;
};

export type CompareCompetitorDiscussion = {
  bestFor: MessageDescriptor;
  pillars: Record<ComparePillarKey, ComparePillarDiscussion>;
  strengths: readonly CompareTitledItem[];
  verdict: readonly MessageDescriptor[];
};

export const compareCompetitorDiscussion: Record<CompareSlug, CompareCompetitorDiscussion> = {
  ...compareVideoCompetitorDiscussion,
  crowdin: {
    bestFor: defineMessage({
      defaultMessage:
        "Product and open-source teams that want a mature TMS with a large integration ecosystem and community translation.",
      id: "Xt6yJ82jLR",
      description: "Compare page 'best for' line describing who Crowdin suits",
    }),
    pillars: {
      language: {
        competitor: defineMessage({
          defaultMessage:
            "Crowdin is strong on language. Translators get a capable editor with translation memory, glossaries, branches, 50+ automated QA checks and AI translation through many model providers. It supports 50 file formats and mobile OTA SDKs. Some depth sits behind Enterprise or the marketplace: multi-step workflows, vendors and custom QA need Enterprise, and MQM scoring comes from a marketplace app.",
          id: "CwVV+5M1if",
          description: "Compare page discussion of how Crowdin handles language work",
        }),
        hyperlocalise: defineMessage({
          defaultMessage:
            "Hyperlocalise is a complete TMS too: projects, an editor, translation memory, glossaries, branches, spellcheck and templates. Every segment is scored with MQM: AI marks each error by type and severity, and reviewers can add or reclassify errors. Translate, proofread and post-edit tasks run in order, and vendors only see their own languages. When a string is unclear, translators ask the AI, which reads your GitHub, GitLab or Bitbucket repository to explain how the string is used. Rate cards can pay vendors by how much they edited, and a web OTA SDK can publish to your own S3 bucket. Already on Crowdin? Connect it and keep working there.",
          id: "L+EF93kisd",
          description:
            "Compare page discussion of how Hyperlocalise handles language, on the Crowdin page",
        }),
        takeaway: defineMessage({
          defaultMessage:
            "Both are full TMSs. Hyperlocalise includes AI quality scoring, review workflows and vendor access on every plan, plus an AI that knows your code.",
          id: "3ZgOHszGWN",
          description: "Compare page takeaway for the language section on the Crowdin page",
        }),
      },
      culture: {
        competitor: defineMessage({
          defaultMessage:
            "Crowdin gives translators context through screenshots, comments, in-context editing and style guides. Transcreation and dubbing are available as marketplace apps. Market research, live-site audits and market experiments aren't listed.",
          id: "cJ5qVD9Wq2",
          description: "Compare page discussion of how Crowdin handles cultural adaptation",
        }),
        hyperlocalise: defineMessage({
          defaultMessage:
            "Hyperlocalise treats culture as something to research and check. Domains shows the words each market searches for, where you rank, and how AI assistants describe you there. The audit flags right-to-left, CJK, overflow and cultural misses on your live site. Guidelines from Drive, Notion or SharePoint shape every draft. Hyperlab tests a feature in one market before you roll it out, and Iris adapts images and dubs video natively.",
          id: "pdgsQMYtxg",
          description:
            "Compare page discussion of how Hyperlocalise handles culture, on the Crowdin page",
        }),
        takeaway: defineMessage({
          defaultMessage:
            "Crowdin helps translators understand the string. Hyperlocalise shows the team what each market needs, then checks the result.",
          id: "FeU+u9Hk19",
          description: "Compare page takeaway for the culture section on the Crowdin page",
        }),
      },
      regulation: {
        competitor: defineMessage({
          defaultMessage:
            "Crowdin's QA checks catch technical issues such as broken placeholders, length limits and inconsistent terms. On Enterprise, AI can flag harmful content, and a marketplace app can detect personal data. Checks against your own legal documents and presets for regulated content aren't listed.",
          id: "vr8B8+a4/h",
          description: "Compare page discussion of how Crowdin handles regulation and compliance",
        }),
        hyperlocalise: defineMessage({
          defaultMessage:
            "Hyperlocalise has presets for medical, legal and financial content. A changed dose, defined term or amount counts as severe, the score bar rises, and results go to a human. Every draft is checked against the policy documents legal already keeps, with the passage cited. Automations re-audit your product and site on a schedule, and publishing waits until an owner resolves critical findings.",
          id: "57XefZ3h4U",
          description:
            "Compare page discussion of how Hyperlocalise handles regulation, on the Crowdin page",
        }),
        takeaway: defineMessage({
          defaultMessage:
            "If you work in a regulated industry, this is the biggest gap Hyperlocalise fills.",
          id: "7HjGbb11tO",
          description: "Compare page takeaway for the regulation section on the Crowdin page",
        }),
      },
    },
    strengths: [
      {
        title: defineMessage({
          defaultMessage: "Mature, broad integrations",
          id: "r9yr/SwsQq",
          description: "Compare page title of a Crowdin strength",
        }),
        description: defineMessage({
          defaultMessage:
            "Crowdin's marketplace lists 700+ apps and integrations, from repositories and CMSs to model providers.",
          id: "swtPSt+Psk",
          description: "Compare page description of a Crowdin strength",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Community translation",
          id: "JvRuA+a7Gp",
          description: "Compare page title of a Crowdin strength",
        }),
        description: defineMessage({
          defaultMessage:
            "Built-in support for volunteer translators makes it a natural fit for open-source and community-driven products.",
          id: "xCRktHgUaa",
          description: "Compare page description of a Crowdin strength",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Broad QA and mobile delivery",
          id: "EJcvzBEuJ+",
          description: "Compare page title of a Crowdin strength",
        }),
        description: defineMessage({
          defaultMessage:
            "50+ automated QA checks out of the box, plus OTA SDKs for iOS and Android.",
          id: "Z/7Vqyo67D",
          description: "Compare page description of a Crowdin strength",
        }),
      },
    ],
    verdict: [
      defineMessage({
        defaultMessage:
          "Crowdin is a solid choice for translating product strings, especially with a volunteer community. But translation is only the first step of entering a market.",
        id: "r+3AMnmO7l",
        description: "Compare page verdict paragraph on the Crowdin page",
      }),
      defineMessage({
        defaultMessage:
          "Hyperlocalise gives you a full TMS with an AI that reads your code, plus market research, live-site audits, compliance checks and creative localisation, without marketplace add-ons. Starting fresh, run it all in Hyperlocalise. Already invested in Crowdin, connect it and add the rest on top, with no migration.",
        id: "WBCZib1G4g",
        description: "Compare page verdict paragraph on the Crowdin page",
      }),
    ],
  },
  lokalise: {
    bestFor: defineMessage({
      defaultMessage:
        "Product and marketing teams that want a polished TMS with strong developer and design tool workflows.",
      id: "ULYh6esBe1",
      description: "Compare page 'best for' line describing who Lokalise suits",
    }),
    pillars: {
      language: {
        competitor: defineMessage({
          defaultMessage:
            "Lokalise covers language work well for software teams. It manages keys across web and mobile, offers AI translation with translation memory and glossaries, and fits developer workflows through a CLI, repository integrations and mobile SDKs, with design tool plugins for designers and marketers.",
          id: "cytIyHHB00",
          description: "Compare page discussion of how Lokalise handles language work",
        }),
        hyperlocalise: defineMessage({
          defaultMessage:
            "Hyperlocalise is a complete TMS as well: projects, an editor, translation memory, glossaries, branches and spellcheck. Every segment is scored with MQM, with errors marked by AI and reviewers, and rate cards can pay vendors by edit distance. Translators can ask an AI that reads your repository what a string does. It checks pull requests for missing translations, and its OTA SDK covers web frameworks and can publish to your own S3. If your strings already live in Lokalise, connect it instead of migrating.",
          id: "fYLIlUXdTG",
          description:
            "Compare page discussion of how Hyperlocalise handles language, on the Lokalise page",
        }),
        takeaway: defineMessage({
          defaultMessage:
            "Both manage strings well. Hyperlocalise adds AI quality scoring and an assistant that knows your code.",
          id: "8/N5MIvq9w",
          description: "Compare page takeaway for the language section on the Lokalise page",
        }),
      },
      culture: {
        competitor: defineMessage({
          defaultMessage:
            "Lokalise gives translators screenshots, design context and comments so strings fit the interface. Whether the message itself works in a market is left to reviewers and local teams.",
          id: "oEDZ2TZegF",
          description: "Compare page discussion of how Lokalise handles cultural adaptation",
        }),
        hyperlocalise: defineMessage({
          defaultMessage:
            "Hyperlocalise brings each market's context into the work. Domains researches search terms, rankings and AI visibility for each market. The audit checks your live site for layout and cultural misses. Guidelines from Drive, Notion or SharePoint shape every draft, Iris adapts ads and dubs video, and Hyperlab tests a feature in one market first.",
          id: "uRi7n3pQPc",
          description:
            "Compare page discussion of how Hyperlocalise handles culture, on the Lokalise page",
        }),
        takeaway: defineMessage({
          defaultMessage:
            "Lokalise makes strings fit the screen. Hyperlocalise makes the message fit the market.",
          id: "2ompT/rz4/",
          description: "Compare page takeaway for the culture section on the Lokalise page",
        }),
      },
      regulation: {
        competitor: defineMessage({
          defaultMessage:
            "Lokalise's QA checks look for issues such as placeholders, spelling and length, and review tasks add a human step before content ships. Checking copy against your own legal or compliance documents isn't a core feature.",
          id: "0XhdI7n7Fe",
          description: "Compare page discussion of how Lokalise handles regulation and compliance",
        }),
        hyperlocalise: defineMessage({
          defaultMessage:
            "Hyperlocalise has medical, legal and financial presets that send work to human review. It checks drafts against the compliance files your team keeps in Google Drive, Notion or SharePoint, cites the source for every finding, re-audits on a schedule, and blocks publishing until critical findings are resolved.",
          id: "HCf9e2zjMd",
          description:
            "Compare page discussion of how Hyperlocalise handles regulation, on the Lokalise page",
        }),
        takeaway: defineMessage({
          defaultMessage:
            "Teams with disclaimers, product claims or market-specific legal copy get the most from Hyperlocalise here.",
          id: "MRNEYwyPh9",
          description: "Compare page takeaway for the regulation section on the Lokalise page",
        }),
      },
    },
    strengths: [
      {
        title: defineMessage({
          defaultMessage: "Developer experience",
          id: "y2FTyanpnN",
          description: "Compare page title of a Lokalise strength",
        }),
        description: defineMessage({
          defaultMessage:
            "A CLI, repository integrations and mobile SDKs make Lokalise easy to wire into engineering workflows.",
          id: "sQTcKk3uNb",
          description: "Compare page description of a Lokalise strength",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Design tool workflows",
          id: "uImjczNJRu",
          description: "Compare page title of a Lokalise strength",
        }),
        description: defineMessage({
          defaultMessage:
            "Designers and marketers can work from design tool plugins, so copy fits layouts early.",
          id: "BwFeyGC6BN",
          description: "Compare page description of a Lokalise strength",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Approachable interface",
          id: "FRmjqBDneD",
          description: "Compare page title of a Lokalise strength",
        }),
        description: defineMessage({
          defaultMessage:
            "Lokalise is known for an interface that non-specialists pick up quickly.",
          id: "k3cdHmMqKB",
          description: "Compare page description of a Lokalise strength",
        }),
      },
    ],
    verdict: [
      defineMessage({
        defaultMessage:
          "Lokalise is a strong tool for keeping app and web strings translated. Market launches need more than that.",
        id: "dEYIhD9lqe",
        description: "Compare page verdict paragraph on the Lokalise page",
      }),
      defineMessage({
        defaultMessage:
          "Hyperlocalise gives you a full TMS plus market research, creative localisation and legal review for every market, so product and marketing launch together. Use it as your TMS, or connect Lokalise and add the market layer on top.",
        id: "B3H9IjjePO",
        description: "Compare page verdict paragraph on the Lokalise page",
      }),
    ],
  },
  phrase: {
    bestFor: defineMessage({
      defaultMessage:
        "Enterprises running large translation programmes across software and documents, often with several vendors.",
      id: "VT+KGbONiJ",
      description: "Compare page 'best for' line describing who Phrase suits",
    }),
    pillars: {
      language: {
        competitor: defineMessage({
          defaultMessage:
            "Phrase is one of the most complete language platforms, sold as a suite. Phrase Strings covers software, Phrase TMS covers documents with a full CAT editor, and Orchestrator automates workflows. QPS scores each segment against MQM, and 30+ MT engines are available with automatic selection. Some pieces have their own limits or add-ons: branching is in Strings on Business and above, and Studio for dubbing and Phrase Data are paid extras.",
          id: "szsmmWAdEC",
          description: "Compare page discussion of how Phrase handles language work",
        }),
        hyperlocalise: defineMessage({
          defaultMessage:
            "Hyperlocalise is one product. Projects, editor, translation memory, glossaries, native branches, MQM quality scoring, vendor access, reports with rate cards and visual workflows all come in one plan. Translators can ask an AI that reads your repository, and pull request checks catch gaps before release. Teams with years of work in Phrase can connect it and keep it running underneath.",
          id: "kfFa2w5AUa",
          description:
            "Compare page discussion of how Hyperlocalise handles language, on the Phrase page",
        }),
        takeaway: defineMessage({
          defaultMessage:
            "Both run serious translation programmes. Hyperlocalise does it in one product, with code-aware AI.",
          id: "ZY/UZS43S3",
          description: "Compare page takeaway for the language section on the Phrase page",
        }),
      },
      culture: {
        competitor: defineMessage({
          defaultMessage:
            "Phrase supports translators with style guides, quality profiles and screenshots, and Auto Adapt adjusts tone for an audience. Market research, live-site audits and market experiments aren't listed.",
          id: "DtvlXhon9N",
          description: "Compare page discussion of how Phrase handles cultural adaptation",
        }),
        hyperlocalise: defineMessage({
          defaultMessage:
            "Hyperlocalise researches each market before you write. Domains shows search terms, rankings and AI visibility per market, and the audit checks your live site for cultural and layout misses. Guidelines from Drive, Notion or SharePoint shape every draft, Iris rewrites image copy and dubs video without an add-on, and Hyperlab tests a feature in one market first.",
          id: "7e0W7WcbvZ",
          description:
            "Compare page discussion of how Hyperlocalise handles culture, on the Phrase page",
        }),
        takeaway: defineMessage({
          defaultMessage:
            "Phrase adapts tone. Hyperlocalise tells you what the market searches for and checks what you ship.",
          id: "4ykqO/QTAM",
          description: "Compare page takeaway for the culture section on the Phrase page",
        }),
      },
      regulation: {
        competitor: defineMessage({
          defaultMessage:
            "Phrase offers automated quality checks, QPS scoring, role-based access and audit logs. Its platform page mentions market compliance rules, but doesn't name them or describe checks against your own policies.",
          id: "6G8buDpVq3",
          description: "Compare page discussion of how Phrase handles regulation and compliance",
        }),
        hyperlocalise: defineMessage({
          defaultMessage:
            "Hyperlocalise names its rules. Medical, legal and financial presets treat changed doses, terms and amounts as severe and send results to human review. Drafts are checked against your own legal documents with citations, automations re-audit on a schedule, and publishing waits for an owner.",
          id: "JyowdqgABo",
          description:
            "Compare page discussion of how Hyperlocalise handles regulation, on the Phrase page",
        }),
        takeaway: defineMessage({
          defaultMessage:
            "Quality scoring tells you a translation is good. Compliance checks tell you it's allowed.",
          id: "f2wBesWbDD",
          description: "Compare page takeaway for the regulation section on the Phrase page",
        }),
      },
    },
    strengths: [
      {
        title: defineMessage({
          defaultMessage: "Depth for large programmes",
          id: "wEjXUQ2PST",
          description: "Compare page title of a Phrase strength",
        }),
        description: defineMessage({
          defaultMessage:
            "Strings and documents, a full CAT editor, vendor bidding, custom MT training and deep analytics.",
          id: "Lz8HpsrX1z",
          description: "Compare page description of a Phrase strength",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Enterprise workflow controls",
          id: "n9Xv9nOY9L",
          description: "Compare page title of a Phrase strength",
        }),
        description: defineMessage({
          defaultMessage:
            "Highly configurable workflows suit organisations with many teams, vendors and approval rules.",
          id: "RJykm1PLMQ",
          description: "Compare page description of a Phrase strength",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Translation quality tooling",
          id: "iEmEfUHzVe",
          description: "Compare page title of a Phrase strength",
        }),
        description: defineMessage({
          defaultMessage:
            "QPS scores every segment against MQM, and 30+ MT engines are available with automatic selection.",
          id: "QK+L1X00eN",
          description: "Compare page description of a Phrase strength",
        }),
      },
    ],
    verdict: [
      defineMessage({
        defaultMessage:
          "Phrase is a capable enterprise suite for translation. But a market launch also has to fit the culture and pass legal review.",
        id: "XECOGv5EiW",
        description: "Compare page verdict paragraph on the Phrase page",
      }),
      defineMessage({
        defaultMessage:
          "Hyperlocalise covers all of it in one product: a full TMS, market research, compliance checks with citations, and creative localisation with no Studio add-on. Run everything in Hyperlocalise, or connect Phrase and add the market layer without a migration project.",
        id: "6BRIA8dBnx",
        description: "Compare page verdict paragraph on the Phrase page",
      }),
    ],
  },
  smartling: {
    bestFor: defineMessage({
      defaultMessage:
        "Enterprises that want translation software and human translation services from one provider.",
      id: "3ZVJKuIDLG",
      description: "Compare page 'best for' line describing who Smartling suits",
    }),
    pillars: {
      language: {
        competitor: defineMessage({
          defaultMessage:
            "Smartling pairs a translation platform with human translation services. It offers a CAT tool with visual context, an AI hub with 20+ engines, an AI quality agent that scores against MQM, signed webhooks, and a website proxy. Version branches and OTA delivery aren't listed, and memory is kept for 180 days on the Core plan.",
          id: "DroQUSZWx9",
          description: "Compare page discussion of how Smartling handles language work",
        }),
        hyperlocalise: defineMessage({
          defaultMessage:
            "Hyperlocalise is a complete TMS with projects, an editor, translation memory, glossaries, branches and MQM quality scoring. Your own agencies and reviewers work in it directly, limited to their languages. Developers get signed webhooks, pull request checks and a web OTA SDK, and translators can ask an AI that reads your repository. It connects to Smartling if you already use it.",
          id: "2mQtp6qhAf",
          description:
            "Compare page discussion of how Hyperlocalise handles language, on the Smartling page",
        }),
        takeaway: defineMessage({
          defaultMessage:
            "Smartling can supply translators. Hyperlocalise gives the translators you choose a full TMS with a better developer workflow.",
          id: "ZaJNHlo0t0",
          description: "Compare page takeaway for the language section on the Smartling page",
        }),
      },
      culture: {
        competitor: defineMessage({
          defaultMessage:
            "Smartling handles culture through style rules, regional adaptation and services: transcreation, multilingual SEO, subtitling and voice-over are sold as human services.",
          id: "4vqHpt6Y1U",
          description: "Compare page discussion of how Smartling handles cultural adaptation",
        }),
        hyperlocalise: defineMessage({
          defaultMessage:
            "Hyperlocalise makes the same work self-serve. Domains researches search terms, rankings and AI visibility per market, the audit checks your live site, guidelines carry market notes into every draft, Iris adapts images and dubs video, and Hyperlab tests features one market at a time.",
          id: "U6XSr0QOWz",
          description:
            "Compare page discussion of how Hyperlocalise handles culture, on the Smartling page",
        }),
        takeaway: defineMessage({
          defaultMessage:
            "Smartling sells market work as a service. Hyperlocalise gives your team the tools to do it.",
          id: "1leEwwgjQ2",
          description: "Compare page takeaway for the culture section on the Smartling page",
        }),
      },
      regulation: {
        competitor: defineMessage({
          defaultMessage:
            "Smartling has quality checks, review steps and a long list of security certifications, and suggests its human services for regulated content. Checks against your own legal documents aren't listed.",
          id: "4oleNytQRb",
          description: "Compare page discussion of how Smartling handles regulation and compliance",
        }),
        hyperlocalise: defineMessage({
          defaultMessage:
            "Hyperlocalise builds it into the product. Medical, legal and financial presets raise the score bar and force human review. Every draft is checked against the policy files legal maintains, automations re-audit on a schedule, and publishing waits until critical issues are fixed or approved.",
          id: "aSbWUydH7e",
          description:
            "Compare page discussion of how Hyperlocalise handles regulation, on the Smartling page",
        }),
        takeaway: defineMessage({
          defaultMessage:
            "For regulated copy, Hyperlocalise adds a check that doesn't depend on a reviewer remembering every rule.",
          id: "WY0vP4PNPe",
          description: "Compare page takeaway for the regulation section on the Smartling page",
        }),
      },
    },
    strengths: [
      {
        title: defineMessage({
          defaultMessage: "Translators included",
          id: "2XigVr1raz",
          description: "Compare page title of a Smartling strength",
        }),
        description: defineMessage({
          defaultMessage: "You can buy human translation from the same provider as the software.",
          id: "Ujb+fPEeFF",
          description: "Compare page description of a Smartling strength",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Website delivery",
          id: "8rJ8AmY9E9",
          description: "Compare page title of a Smartling strength",
        }),
        description: defineMessage({
          defaultMessage:
            "Its website proxy publishes translated sites with little engineering work.",
          id: "SKL7KHCO5T",
          description: "Compare page description of a Smartling strength",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Certifications",
          id: "Cor2JeZEG7",
          description: "Compare page title of a Smartling strength",
        }),
        description: defineMessage({
          defaultMessage:
            "SOC 2, ISO 27001, HITRUST and medical-device ISO certifications suit heavily regulated buyers.",
          id: "c2NagBKRZD",
          description: "Compare page description of a Smartling strength",
        }),
      },
    ],
    verdict: [
      defineMessage({
        defaultMessage:
          "Smartling suits teams that want software and translators from one provider. Getting a market right takes more than translation, though.",
        id: "QY5XGw6GQT",
        description: "Compare page verdict paragraph on the Smartling page",
      }),
      defineMessage({
        defaultMessage:
          "Hyperlocalise gives you a full TMS with branches, webhooks and OTA, plus self-serve market research and compliance checks, with the translators you choose. Use it on its own, or connect Smartling and add the market layer on top.",
        id: "EB1JpdZ6ap",
        description: "Compare page verdict paragraph on the Smartling page",
      }),
    ],
  },
  deepl: {
    bestFor: defineMessage({
      defaultMessage: "Anyone who needs fast, high-quality translation of text and documents.",
      id: "UUxI2oIUnZ",
      description: "Compare page 'best for' line describing who DeepL suits",
    }),
    pillars: {
      language: {
        competitor: defineMessage({
          defaultMessage:
            "DeepL is known for natural, accurate machine translation. It translates text and whole documents while keeping their formatting, supports glossaries and formal or informal tone in many languages, and offers an API for developers.",
          id: "loHovTkbGX",
          description: "Compare page discussion of how DeepL handles language work",
        }),
        hyperlocalise: defineMessage({
          defaultMessage:
            "Hyperlocalise handles language as part of a full TMS. Drafts follow your glossary, translation memory and brand voice, get an MQM quality score from AI-marked errors, and go through review. Translators can ask an AI that reads your repository, and delivery runs through pull requests, webhooks and OTA. DeepL can be one of the engines.",
          id: "fvRjv17RlA",
          description:
            "Compare page discussion of how Hyperlocalise handles language, on the DeepL page",
        }),
        takeaway: defineMessage({
          defaultMessage:
            "DeepL gives you a translation. Hyperlocalise gives you one that is ready to launch: on-brand, checked and approved.",
          id: "rTGqnQxehS",
          description: "Compare page takeaway for the language section on the DeepL page",
        }),
      },
      culture: {
        competitor: defineMessage({
          defaultMessage:
            "DeepL focuses on carrying meaning across well, and its formality and glossary settings help with tone and terminology. Whether a message, image or offer suits a market is outside what it does.",
          id: "ylmYk7K/tn",
          description: "Compare page discussion of how DeepL handles cultural adaptation",
        }),
        hyperlocalise: defineMessage({
          defaultMessage:
            "Hyperlocalise brings market knowledge in. Domains researches search terms and AI visibility per market, the audit checks your live site, guidelines shape every draft, Iris adapts creative, and Hyperlab tests a feature in one market first.",
          id: "sGNWu5zADO",
          description:
            "Compare page discussion of how Hyperlocalise handles culture, on the DeepL page",
        }),
        takeaway: defineMessage({
          defaultMessage:
            "DeepL translates the message. Hyperlocalise checks it's the right message for the market.",
          id: "gx65UMRoHU",
          description: "Compare page takeaway for the culture section on the DeepL page",
        }),
      },
      regulation: {
        competitor: defineMessage({
          defaultMessage:
            "DeepL's paid plans come with data protection commitments, which matter for confidential text. Checking translated copy against market regulations isn't in scope.",
          id: "K2xseVsi9t",
          description: "Compare page discussion of how DeepL handles regulation and compliance",
        }),
        hyperlocalise: defineMessage({
          defaultMessage:
            "Hyperlocalise has medical, legal and financial presets, checks drafts against your legal and compliance documents with citations, routes regulated copy to reviewers, and blocks publishing until issues are resolved.",
          id: "J5S2vClPuD",
          description:
            "Compare page discussion of how Hyperlocalise handles regulation, on the DeepL page",
        }),
        takeaway: defineMessage({
          defaultMessage:
            "Use DeepL for the translation. Use Hyperlocalise when someone has to sign off that it's compliant.",
          id: "R7bhRj02Qo",
          description: "Compare page takeaway for the regulation section on the DeepL page",
        }),
      },
    },
    strengths: [
      {
        title: defineMessage({
          defaultMessage: "Translation quality",
          id: "/d+wPdnt+s",
          description: "Compare page title of a DeepL strength",
        }),
        description: defineMessage({
          defaultMessage:
            "DeepL's output is widely praised for reading naturally in many language pairs.",
          id: "PbhrN7MqdW",
          description: "Compare page description of a DeepL strength",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Instant to use",
          id: "sMZGg7EwNn",
          description: "Compare page title of a DeepL strength",
        }),
        description: defineMessage({
          defaultMessage:
            "Paste text or upload a document and get a translation in seconds, with no set-up.",
          id: "V3sP8rCI51",
          description: "Compare page description of a DeepL strength",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Simple API",
          id: "990m1OXu8v",
          description: "Compare page title of a DeepL strength",
        }),
        description: defineMessage({
          defaultMessage:
            "Developers can add translation to their own products with little effort.",
          id: "qQEmuYAkZB",
          description: "Compare page description of a DeepL strength",
        }),
      },
    ],
    verdict: [
      defineMessage({
        defaultMessage: "DeepL is great for translating the occasional document quickly.",
        id: "LFImsWuB3z",
        description: "Compare page verdict paragraph on the DeepL page",
      }),
      defineMessage({
        defaultMessage:
          "Teams launching in new markets need every step covered, from on-brand drafts to cultural fit and legal sign-off. Hyperlocalise runs all of them, with a full TMS underneath.",
        id: "PFiENGChiI",
        description: "Compare page verdict paragraph on the DeepL page",
      }),
    ],
  },
};

export type CompareCategoryDiscussion = {
  hyperlocaliseBestFor: MessageDescriptor;
  hyperlocaliseStrengths: readonly CompareTitledItem[];
  goodToKnow: readonly CompareTitledItem[];
  considerations: readonly CompareTitledItem[];
  pricingFaq: { question: MessageDescriptor; answer: MessageDescriptor };
};

/** Discussion shared by every page in a category. `{competitor}` is the other product's name. */
export const compareCategoryDiscussion: Record<CompareCategory, CompareCategoryDiscussion> = {
  "video-dubbing": compareVideoCategoryDiscussion,
  tms: {
    hyperlocaliseBestFor: defineMessage({
      defaultMessage:
        "Teams entering new markets that want one TMS for language, culture and regulation, or a market layer on top of the TMS they already use.",
      id: "4ffwYbx0f5",
      description: "Compare page 'best for' line describing who Hyperlocalise suits, on TMS pages",
    }),
    hyperlocaliseStrengths: [
      {
        title: defineMessage({
          defaultMessage: "A complete TMS",
          id: "bHeAfTWx/e",
          description: "Compare page title of a Hyperlocalise strength on TMS pages",
        }),
        description: defineMessage({
          defaultMessage:
            "Projects, an editor, translation memory, glossaries, branches, MQM quality scoring, review tasks, vendor access and rate cards.",
          id: "cqX4+FFwAl",
          description: "Compare page description of the complete TMS strength on TMS pages",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "An AI that knows your code",
          id: "RuI5g1dhbW",
          description: "Compare page title of a Hyperlocalise strength on TMS pages",
        }),
        description: defineMessage({
          defaultMessage:
            "Translators ask what a string means, and the AI reads your GitHub, GitLab or Bitbucket repository to explain where and how it's used.",
          id: "BGPNfgj46o",
          description: "Compare page description of the code-aware AI strength on TMS pages",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Culture and regulation built in",
          id: "bGKZH2d5Vc",
          description: "Compare page title of a Hyperlocalise strength on TMS pages",
        }),
        description: defineMessage({
          defaultMessage:
            "Search and AI-visibility research per market, live-site audits, regulated-content presets and checks against your own policies.",
          id: "xvAdba/xmd",
          description: "Compare page description of a Hyperlocalise strength on TMS pages",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Beyond text",
          id: "2+C4oLShpz",
          description: "Compare page title of a Hyperlocalise strength on TMS pages",
        }),
        description: defineMessage({
          defaultMessage:
            "Iris rewrites image copy, subtitles and dubs video, and makes market creative, so campaigns don't need an add-on.",
          id: "g5les1dFC8",
          description: "Compare page description of a Hyperlocalise strength on TMS pages",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Works with {competitor}",
          id: "aPMGeoHLo1",
          description:
            "Compare page title of a Hyperlocalise strength on TMS pages. {competitor} is the TMS",
        }),
        description: defineMessage({
          defaultMessage:
            "Already on {competitor}? Connect it and add everything else on top, without moving translators or translation memory.",
          id: "AL3KIfu3cI",
          description:
            "Compare page description of a Hyperlocalise strength on TMS pages. {competitor} is the TMS",
        }),
      },
    ],
    goodToKnow: [
      {
        title: defineMessage({
          defaultMessage: "A growing integration catalogue",
          id: "KCFzf3nP0n",
          description:
            "Compare page title of a Hyperlocalise good-to-know note on TMS pages. {competitor} is the TMS",
        }),
        description: defineMessage({
          defaultMessage:
            "We add new connectors regularly, and Hyperlocalise already works with {competitor}, so you can start with the tools you have today.",
          id: "0MqRxRKze7",
          description:
            "Compare page description of a Hyperlocalise good-to-know note on TMS pages. {competitor} is the TMS",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "The desktop app starts on Mac",
          id: "qtwhcXl1Un",
          description: "Compare page title of a Hyperlocalise good-to-know note on TMS pages",
        }),
        description: defineMessage({
          defaultMessage:
            "Hyperlocalise for Mac came first so we could get it right, and more platforms are on the way. The web app already works in any browser.",
          id: "a+v5hYzWAk",
          description: "Compare page description of a Hyperlocalise good-to-know note on TMS pages",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Bring your own translators",
          id: "sYHrDQ3QDx",
          description: "Compare page title of a Hyperlocalise good-to-know note on TMS pages",
        }),
        description: defineMessage({
          defaultMessage:
            "Hyperlocalise doesn't lock you into a translation vendor. Keep your agencies and in-house reviewers, and route work to whoever fits each market.",
          id: "uWYhTEYPHg",
          description: "Compare page description of a Hyperlocalise good-to-know note on TMS pages",
        }),
      },
    ],
    considerations: [
      {
        title: defineMessage({
          defaultMessage: "Switch, or start on top",
          id: "UU6j1+KroM",
          description: "Compare page title of a decision consideration on TMS pages",
        }),
        description: defineMessage({
          defaultMessage:
            "Move translation into Hyperlocalise's built-in TMS, or connect {competitor} first and get culture and regulation checks without moving translators. You can consolidate whenever you're ready.",
          id: "/qdY8Zvd8E",
          description:
            "Compare page description of a decision consideration on TMS pages. {competitor} is the TMS",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Bring the knowledge you already have",
          id: "/iQayDHVL8",
          description: "Compare page title of a decision consideration on TMS pages",
        }),
        description: defineMessage({
          defaultMessage:
            "Style guides, market notes and legal files stay where they are in Google Drive, Notion or SharePoint. If you connect {competitor}, strings and jobs stay there too.",
          id: "1p9uyaJHJT",
          description:
            "Compare page description of a decision consideration on TMS pages. {competitor} is the TMS",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Count the whole launch, not the seat price",
          id: "ApA01RVL24",
          description: "Compare page title of a decision consideration on TMS pages",
        }),
        description: defineMessage({
          defaultMessage:
            "Include the agency rounds, legal reviews and creative rework that happen after translation. That's where Hyperlocalise saves the most time.",
          id: "AVmUu2nyDh",
          description: "Compare page description of a decision consideration on TMS pages",
        }),
      },
    ],
    pricingFaq: {
      question: defineMessage({
        defaultMessage: "How does pricing compare with {competitor}?",
        id: "CsmgbE3M0p",
        description:
          "Compare page FAQ question about pricing on TMS pages. {competitor} is the TMS",
      }),
      answer: defineMessage({
        defaultMessage:
          "Hyperlocalise plans include the TMS, AI credit and agent runs, listed on our pricing page. {competitor} publishes its own plans. Because Hyperlocalise replaces both the TMS and the review rounds and rework after translation, compare it with the whole launch cost, not one tool.",
        id: "hwVCjSdcIZ",
        description: "Compare page FAQ answer about pricing on TMS pages. {competitor} is the TMS",
      }),
    },
  },
  "machine-translation": {
    hyperlocaliseBestFor: defineMessage({
      defaultMessage:
        "Teams launching in new markets that need translated content checked for cultural and legal fit before it ships.",
      id: "yKr/sjcFdS",
      description:
        "Compare page 'best for' line describing who Hyperlocalise suits, on machine translation pages",
    }),
    hyperlocaliseStrengths: [
      {
        title: defineMessage({
          defaultMessage: "Culture and regulation built in",
          id: "le3PRUDoAE",
          description:
            "Compare page title of a Hyperlocalise strength on machine translation pages",
        }),
        description: defineMessage({
          defaultMessage:
            "Market research, live-site audits, regulated-content presets and checks against your own policies, in one workspace.",
          id: "7WdI4K6lLx",
          description:
            "Compare page description of a Hyperlocalise strength on machine translation pages",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "A workflow, not just output",
          id: "t93iutMHjs",
          description:
            "Compare page title of a Hyperlocalise strength on machine translation pages",
        }),
        description: defineMessage({
          defaultMessage:
            "A full TMS around the translation: memory, glossary, QA scoring, review tasks and delivery.",
          id: "0JeXu7apa4",
          description:
            "Compare page description of a Hyperlocalise strength on machine translation pages",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Images, video and voice",
          id: "Sb5vHQ927D",
          description:
            "Compare page title of a Hyperlocalise strength on machine translation pages",
        }),
        description: defineMessage({
          defaultMessage:
            "Iris adapts the copy inside creative, subtitles video and dubs voiceovers for each market.",
          id: "m/ZGvnPBmi",
          description:
            "Compare page description of a Hyperlocalise strength on machine translation pages",
        }),
      },
    ],
    goodToKnow: [
      {
        title: defineMessage({
          defaultMessage: "Gets better as you connect more",
          id: "SCpuKZZU0a",
          description:
            "Compare page title of a Hyperlocalise good-to-know note on machine translation pages",
        }),
        description: defineMessage({
          defaultMessage:
            "{competitor} works the moment you paste text. Hyperlocalise learns from every glossary, guideline and tool you connect, so each launch is easier than the last.",
          id: "+U15VimYLv",
          description:
            "Compare page description of a Hyperlocalise good-to-know note on machine translation pages. {competitor} is the other product",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "The desktop app is coming to more platforms",
          id: "g0sQ+A4Zq7",
          description:
            "Compare page title of a Hyperlocalise good-to-know note on machine translation pages",
        }),
        description: defineMessage({
          defaultMessage:
            "The desktop app is available on Mac today, with more platforms on the way. Everything else runs in the browser.",
          id: "Lf9R2GBD7p",
          description:
            "Compare page description of a Hyperlocalise good-to-know note on machine translation pages",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Built for ongoing launches",
          id: "ig8RaqRv+V",
          description:
            "Compare page title of a Hyperlocalise good-to-know note on machine translation pages",
        }),
        description: defineMessage({
          defaultMessage:
            "Hyperlocalise is designed for teams that launch in new markets regularly. For the occasional document, a translation tool is quicker.",
          id: "a4ePHWuDbW",
          description:
            "Compare page description of a Hyperlocalise good-to-know note on machine translation pages",
        }),
      },
    ],
    considerations: [
      {
        title: defineMessage({
          defaultMessage: "Try it on one market first",
          id: "RYKbbcSRwX",
          description:
            "Compare page title of a decision consideration on machine translation pages",
        }),
        description: defineMessage({
          defaultMessage:
            "Run one launch through Hyperlocalise and compare review rounds and legal fixes with your current process.",
          id: "xWyGwSJv2Y",
          description:
            "Compare page description of a decision consideration on machine translation pages",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Bring the knowledge you already have",
          id: "XUoJ5U7t3P",
          description:
            "Compare page title of a decision consideration on machine translation pages",
        }),
        description: defineMessage({
          defaultMessage:
            "Glossaries, style guides, market notes and legal files stay where they are in Google Drive, Notion or SharePoint. Hyperlocalise reads them.",
          id: "2TpzMmCUpP",
          description:
            "Compare page description of a decision consideration on machine translation pages",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Count the work after translation",
          id: "dkNjEAneHw",
          description:
            "Compare page title of a decision consideration on machine translation pages",
        }),
        description: defineMessage({
          defaultMessage:
            "{competitor} costs less per word. The real comparison is the cultural review, legal checks and creative rework your team does after it.",
          id: "KE5cZcOSRW",
          description:
            "Compare page description of a decision consideration on machine translation pages. {competitor} is the other product",
        }),
      },
    ],
    pricingFaq: {
      question: defineMessage({
        defaultMessage: "Is Hyperlocalise more expensive than {competitor}?",
        id: "eS0AxLvf9R",
        description:
          "Compare page FAQ question about pricing on machine translation pages. {competitor} is the other product",
      }),
      answer: defineMessage({
        defaultMessage:
          "For translation alone, usually yes, because it does more. Hyperlocalise plans include AI credit and agent runs, listed on our pricing page. Weigh it against the time your team spends on cultural review, legal checks and creative rework after translation.",
        id: "pTmgy2ktXp",
        description: "Compare page FAQ answer about pricing on machine translation pages",
      }),
    },
  },
};
