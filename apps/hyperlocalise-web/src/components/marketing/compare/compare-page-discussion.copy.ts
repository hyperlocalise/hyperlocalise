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
            "Crowdin is strong on language. Translators get a capable editor with translation memory, glossaries, and machine and AI translation, and Crowdin connects to a wide range of repositories, CMSs and design tools. Its community features also make it a popular choice for open-source projects that translate with volunteers.",
          id: "/0W4wSwqfY",
          description: "Compare page discussion of how Crowdin handles language work",
        }),
        hyperlocalise: defineMessage({
          defaultMessage:
            "Hyperlocalise is a complete TMS too: projects, a translation editor, translation memory, glossaries, branches and QA, with AI drafting that follows your terminology. It adds pull request checks that catch missing strings before release, and Iris carries the same quality into images, subtitles and voiceovers. Already on Crowdin? Connect it and keep working there.",
          id: "38JQbstUB1",
          description:
            "Compare page discussion of how Hyperlocalise handles language, on the Crowdin page",
        }),
        takeaway: defineMessage({
          defaultMessage:
            "Both manage translation well. Hyperlocalise covers more of the launch, from release checks to creative, with or without Crowdin.",
          id: "AJvjYmO7bi",
          description: "Compare page takeaway for the language section on the Crowdin page",
        }),
      },
      culture: {
        competitor: defineMessage({
          defaultMessage:
            "Crowdin gives translators context through screenshots, comments and in-context editing, which helps them choose the right words. Deciding whether a message, image or offer suits a market is left to your translators and reviewers.",
          id: "e3Y0nAJEpS",
          description: "Compare page discussion of how Crowdin handles cultural adaptation",
        }),
        hyperlocalise: defineMessage({
          defaultMessage:
            "Hyperlocalise treats culture as something to check, not only something translators remember. Agents read the market notes and cultural guidance your team keeps before they draft, Iris adapts creative for each market, and you can test messaging in a market before a full launch.",
          id: "vw+CX+G71n",
          description:
            "Compare page discussion of how Hyperlocalise handles culture, on the Crowdin page",
        }),
        takeaway: defineMessage({
          defaultMessage:
            "Crowdin helps translators understand the string. Hyperlocalise helps the team adapt the message.",
          id: "mSxNqxkXOi",
          description: "Compare page takeaway for the culture section on the Crowdin page",
        }),
      },
      regulation: {
        competitor: defineMessage({
          defaultMessage:
            "Crowdin's QA checks catch technical issues such as broken placeholders, length limits and inconsistent terms, and workflow steps let you add proofreading or approval. Checking copy against your own legal or regulatory documents isn't something it's built for.",
          id: "CC//SRPK8P",
          description: "Compare page discussion of how Crowdin handles regulation and compliance",
        }),
        hyperlocalise: defineMessage({
          defaultMessage:
            "Hyperlocalise checks every draft against the policy documents legal already maintains, cites the passage behind each finding, and holds publishing until an owner resolves critical issues. Regulated copy can go to in-house reviewers by market.",
          id: "yoy48q+CVp",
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
            "Crowdin has been around for years and connects to a long list of repositories, CMSs and design tools.",
          id: "lfbO4UFaOG",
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
          defaultMessage: "A full translator workspace",
          id: "QyIVeiv4Os",
          description: "Compare page title of a Crowdin strength",
        }),
        description: defineMessage({
          defaultMessage:
            "Translators and vendors get a dedicated editor, so it works well as the everyday tool for linguists.",
          id: "LvxJVdUSQ1",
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
          "Hyperlocalise gives you a full TMS plus the culture and regulation work Crowdin leaves to people, so every market gets copy that is translated, adapted and compliant. Starting fresh, run it all in Hyperlocalise. Already invested in Crowdin, connect it and add the rest on top, with no migration.",
        id: "JrzoY8pUNT",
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
            "Hyperlocalise is a complete TMS as well, with projects, a translation editor, translation memory, glossaries, branches and QA, and AI drafting built in. It checks pull requests for missing translations before release, and Iris handles the copy inside images, video subtitles and voiceovers. If your strings already live in Lokalise, connect it instead of migrating.",
          id: "vpUWjnY37T",
          description:
            "Compare page discussion of how Hyperlocalise handles language, on the Lokalise page",
        }),
        takeaway: defineMessage({
          defaultMessage:
            "Both manage strings well. Hyperlocalise also covers creative formats and release checks, in one place.",
          id: "1NIg2+aRQW",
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
            "Hyperlocalise brings each market's context into the draft. Agents read the market notes and cultural guidance your team maintains, Iris adapts ads and visuals so they look made for the market, and market experiments let you test before you commit.",
          id: "FrkTlQvKjt",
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
            "Hyperlocalise checks drafts against the compliance files your team keeps in Google Drive, Notion or SharePoint, cites the source for every finding, and blocks publishing until critical findings are resolved.",
          id: "dby+Yaw+ME",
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
          "Hyperlocalise gives you a full TMS plus campaigns, creative and legal review for every market, so product and marketing launch together. Use it as your TMS, or connect Lokalise and add the market layer on top.",
        id: "+76TIS7XeF",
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
            "Phrase is one of the most complete language platforms. Phrase Strings covers software localisation, Phrase TMS covers documents with a full CAT editor, and both share translation memory, termbases and machine translation. Vendor management and reporting suit large programmes.",
          id: "yTmzczSCPi",
          description: "Compare page discussion of how Phrase handles language work",
        }),
        hyperlocalise: defineMessage({
          defaultMessage:
            "Hyperlocalise is a complete TMS with projects, a translation editor, translation memory, glossaries, branches, vendor tracking and QA, and AI drafting built in rather than bolted on. It adds pull request checks before release and Iris for images, video and voice. Teams with years of work in Phrase can connect it and keep it running underneath.",
          id: "vdiTREMHq/",
          description:
            "Compare page discussion of how Hyperlocalise handles language, on the Phrase page",
        }),
        takeaway: defineMessage({
          defaultMessage:
            "Both run serious translation programmes. Hyperlocalise adds AI-first drafting, creative formats and release checks.",
          id: "jW9q+a/R6G",
          description: "Compare page takeaway for the language section on the Phrase page",
        }),
      },
      culture: {
        competitor: defineMessage({
          defaultMessage:
            "Phrase supports translators with style guides, context and comments, and its workflows can include review by local linguists. Cultural adaptation depends on those people and the guidance you give them.",
          id: "2QYm98vUMF",
          description: "Compare page discussion of how Phrase handles cultural adaptation",
        }),
        hyperlocalise: defineMessage({
          defaultMessage:
            "Hyperlocalise puts market guidance into every draft. Agents read the market notes your teams maintain and flag copy that doesn't fit, Iris adapts creative, and you can test messages in a market before launch.",
          id: "Cv2XS7uAL6",
          description:
            "Compare page discussion of how Hyperlocalise handles culture, on the Phrase page",
        }),
        takeaway: defineMessage({
          defaultMessage:
            "Phrase organises the people who adapt content. Hyperlocalise gives them, and the AI, the market context.",
          id: "w+TAux6/zN",
          description: "Compare page takeaway for the culture section on the Phrase page",
        }),
      },
      regulation: {
        competitor: defineMessage({
          defaultMessage:
            "Phrase offers automated quality checks and quality scoring, and configurable workflows can add review and approval steps. Checking copy against your own legal library isn't a core feature.",
          id: "PJVHr/EIQ7",
          description: "Compare page discussion of how Phrase handles regulation and compliance",
        }),
        hyperlocalise: defineMessage({
          defaultMessage:
            "Hyperlocalise checks drafts against your legal and compliance documents with citations, blocks publishing until owners resolve critical findings, and routes regulated copy to the right reviewers by market.",
          id: "++HhsPw6xA",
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
            "Strings and documents, a full CAT editor, vendor management and reporting in one suite.",
          id: "zN6+137t1w",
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
            "Automated quality checks and scoring help large teams keep translation quality consistent.",
          id: "/vk4oZ1rpZ",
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
          "Hyperlocalise covers all of it: a full TMS, market context in every draft, compliance checks with citations, and creative localisation. Run everything in Hyperlocalise, or connect Phrase and add the market layer without a migration project.",
        id: "tMSi5ewvsx",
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
            "Smartling pairs a translation platform with optional human translation services. It offers translation memory, glossaries and AI translation, connectors for websites, apps and CMSs, and can deliver translated websites without heavy engineering work.",
          id: "GrRtTQLUJk",
          description: "Compare page discussion of how Smartling handles language work",
        }),
        hyperlocalise: defineMessage({
          defaultMessage:
            "Hyperlocalise is a complete TMS with projects, a translation editor, translation memory, glossaries and QA, and AI drafting that follows your terminology. Your own agencies and reviewers work in it directly. It adds release checks in pull requests and Iris for images, video subtitles and voiceovers, and connects to Smartling if you already use it.",
          id: "mi2+4HxqxV",
          description:
            "Compare page discussion of how Hyperlocalise handles language, on the Smartling page",
        }),
        takeaway: defineMessage({
          defaultMessage:
            "Smartling can supply translators. Hyperlocalise gives the translators you choose a full TMS, plus creative formats and release checks.",
          id: "2p4NAC7r4e",
          description: "Compare page takeaway for the language section on the Smartling page",
        }),
      },
      culture: {
        competitor: defineMessage({
          defaultMessage:
            "Smartling's linguists work with style guides and visual context, so cultural judgement comes from the people doing the translation and from your reviewers.",
          id: "+1DJwb9wqf",
          description: "Compare page discussion of how Smartling handles cultural adaptation",
        }),
        hyperlocalise: defineMessage({
          defaultMessage:
            "Hyperlocalise makes cultural guidance part of the workflow. Agents read your market notes before drafting, Iris adapts creative for each market, and you can test messaging before a full launch.",
          id: "GiAEXvKW0G",
          description:
            "Compare page discussion of how Hyperlocalise handles culture, on the Smartling page",
        }),
        takeaway: defineMessage({
          defaultMessage:
            "Smartling relies on skilled linguists. Hyperlocalise gives every draft the same market context, whoever writes it.",
          id: "WTnbeVzgo2",
          description: "Compare page takeaway for the culture section on the Smartling page",
        }),
      },
      regulation: {
        competitor: defineMessage({
          defaultMessage:
            "Smartling has quality checks and configurable workflow steps for review and approval. Checking copy against your own legal or regulatory documents isn't a core feature.",
          id: "KKUDC12Q6g",
          description: "Compare page discussion of how Smartling handles regulation and compliance",
        }),
        hyperlocalise: defineMessage({
          defaultMessage:
            "Hyperlocalise checks every draft against the policy files legal maintains, cites the source behind each finding, and holds publishing until critical issues are fixed or approved.",
          id: "vTzAsQn/vB",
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
          defaultMessage: "Smartling can publish translated websites with little engineering work.",
          id: "QsIxxQPCEe",
          description: "Compare page description of a Smartling strength",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Enterprise workflows",
          id: "xDwqGsKabQ",
          description: "Compare page title of a Smartling strength",
        }),
        description: defineMessage({
          defaultMessage:
            "Configurable workflows and connectors suit large organisations with many teams.",
          id: "gxWwIwuY0/",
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
          "Hyperlocalise gives you a full TMS plus culture and regulation handled the same way in every market, with the translators you choose. Use it on its own, or connect Smartling and add the market layer on top.",
        id: "j2aOeJ8bnU",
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
            "Hyperlocalise handles language as part of a workflow. Drafts follow your glossary, translation memory and brand voice, sync with your TMS or Hyperlocalise projects, get checked in pull requests, and extend to images, video and voice through Iris.",
          id: "uSrnU9jTsC",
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
            "Hyperlocalise brings market knowledge in. Agents read the cultural guidance your team keeps before drafting, Iris adapts creative, and you can test messages in a market before you launch.",
          id: "QyaP87H2HY",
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
            "Hyperlocalise checks drafts against your legal and compliance documents, cites the source for each finding, routes regulated copy to reviewers and blocks publishing until issues are resolved.",
          id: "+OGYfEDRjr",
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
            "Projects, a translation editor, translation memory, glossaries, branches and QA, with AI drafting built in.",
          id: "et9CeAGcXA",
          description: "Compare page description of the complete TMS strength on TMS pages",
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
            "Market notes and legal documents are checked on every draft, not left to reviewers' memory.",
          id: "F7GfydJsgl",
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
            "Iris localises images, video and voice, so campaigns don't need a separate tool.",
          id: "I9G1LN7/rO",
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
          defaultMessage: "Iris starts on Mac",
          id: "64odD8gbX0",
          description: "Compare page title of a Hyperlocalise good-to-know note on TMS pages",
        }),
        description: defineMessage({
          defaultMessage:
            "Iris launched on Mac first so we could get it right, and more platforms are on the way. The web app already works in any browser.",
          id: "NjD/VLauG6",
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
            "Every draft is checked against your market notes and legal documents before anyone approves it.",
          id: "tkGQUPdFpA",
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
            "Drafts go through your glossary, review routing and publish gates before they ship.",
          id: "IKfzbpQWUl",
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
          defaultMessage: "Iris is coming to more platforms",
          id: "/pI1EhKEvM",
          description:
            "Compare page title of a Hyperlocalise good-to-know note on machine translation pages",
        }),
        description: defineMessage({
          defaultMessage:
            "Iris is available on Mac today, with more platforms on the way. Everything else runs in the browser.",
          id: "jV2yEY1iOx",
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
