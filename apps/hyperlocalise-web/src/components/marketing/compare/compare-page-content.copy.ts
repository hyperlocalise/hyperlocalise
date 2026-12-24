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

import {
  compareVideoCategoryCopy,
  compareVideoCompetitorCopy,
} from "@/components/marketing/compare/compare-video-dubbing.copy";

/**
 * Copy for the /compare pages.
 *
 * Every comparison is grouped into the three things a team needs to get right to
 * enter a market: language, culture and regulation. Claims about other products
 * stay at the level of their public positioning, and the page carries a
 * "reviewed on" note so readers know when it was last checked.
 */

export type ComparePillarKey = "language" | "culture" | "regulation";

export const COMPARE_PILLAR_ORDER: readonly ComparePillarKey[] = [
  "language",
  "culture",
  "regulation",
];

export const comparePillarCopy: Record<
  ComparePillarKey,
  { title: MessageDescriptor; summary: MessageDescriptor }
> = {
  language: {
    title: defineMessage({
      defaultMessage: "Language",
      id: "OTrjcMyKoC",
      description: "Compare page pillar title for language work (translation of words)",
    }),
    summary: defineMessage({
      defaultMessage:
        "Getting the words right in every locale, across strings, documents, images, video and voice.",
      id: "4gwaU+9Gys",
      description: "Compare page summary under the Language pillar title",
    }),
  },
  culture: {
    title: defineMessage({
      defaultMessage: "Culture",
      id: "L56glOY7AR",
      description: "Compare page pillar title for cultural adaptation work",
    }),
    summary: defineMessage({
      defaultMessage: "Making content feel made for the market, not translated for it.",
      id: "31mNcAqD/l",
      description: "Compare page summary under the Culture pillar title",
    }),
  },
  regulation: {
    title: defineMessage({
      defaultMessage: "Regulation",
      id: "+QRqLJwFRT",
      description: "Compare page pillar title for legal and compliance work",
    }),
    summary: defineMessage({
      defaultMessage: "Meeting each market's legal and compliance rules before anything ships.",
      id: "B7YgrWQWaD",
      description: "Compare page summary under the Regulation pillar title",
    }),
  },
};

export type CompareCategory = "tms" | "machine-translation" | "video-dubbing";

export type CompareCategoryCopy = {
  label: MessageDescriptor;
  subhead: MessageDescriptor;
  metadataTitle: MessageDescriptor;
  metadataDescription: MessageDescriptor;
  chooseHyperlocalise: readonly MessageDescriptor[];
};

/** Copy shared by every page in a category. `{competitor}` is the other product's name. */
export const compareCategoryCopy: Record<CompareCategory, CompareCategoryCopy> = {
  "video-dubbing": compareVideoCategoryCopy,
  tms: {
    label: defineMessage({
      defaultMessage: "Translation management systems",
      id: "Le0Pjdwc+B",
      description: "Compare index group heading for translation management systems",
    }),
    subhead: defineMessage({
      defaultMessage:
        "{competitor} manages translation. Hyperlocalise is a complete TMS with AI that reads your code, plus market research, cultural checks and compliance built in. Switch to it, or run it on top of {competitor}.",
      id: "XitB5CV12a",
      description:
        "Compare page subheading for a translation management system competitor. {competitor} is its name",
    }),
    metadataTitle: defineMessage({
      defaultMessage:
        "Hyperlocalise vs {competitor}: Language, Culture and Regulation | Hyperlocalise",
      id: "wqyL+3tud3",
      description:
        "Meta title for a compare page against a translation management system. {competitor} is its name",
    }),
    metadataDescription: defineMessage({
      defaultMessage:
        "Compare Hyperlocalise and {competitor} on language, culture and regulation. Hyperlocalise is a full TMS with market checks built in, and it can run on top of {competitor}.",
      id: "ANz6lU7f0W",
      description:
        "Meta description for a compare page against a translation management system. {competitor} is its name",
    }),
    chooseHyperlocalise: [
      defineMessage({
        defaultMessage:
          "You're entering new markets and need cultural and legal fit checked, not only translated words.",
        id: "uy+g3Djr//",
        description: "Compare page bullet: when to choose Hyperlocalise over a TMS",
      }),
      defineMessage({
        defaultMessage: "Your launches include ads, video and voice as well as product strings.",
        id: "eL6tF0+mE9",
        description: "Compare page bullet: when to choose Hyperlocalise over a TMS",
      }),
      defineMessage({
        defaultMessage:
          "You want a TMS with AI built in, or you'd rather keep {competitor} and add the rest on top.",
        id: "mA/58hOUIy",
        description:
          "Compare page bullet: when to choose Hyperlocalise over a TMS. {competitor} is the TMS name",
      }),
    ],
  },
  "machine-translation": {
    label: defineMessage({
      defaultMessage: "Machine translation",
      id: "kDTyjLWaB+",
      description: "Compare index group heading for machine translation engines",
    }),
    subhead: defineMessage({
      defaultMessage:
        "{competitor} translates text. Hyperlocalise runs everything else a market launch needs: cultural fit, legal checks, creative localisation and review.",
      id: "3el8qGHeQ/",
      description:
        "Compare page subheading for a machine translation competitor. {competitor} is its name",
    }),
    metadataTitle: defineMessage({
      defaultMessage: "{competitor} alternative for market launches | Hyperlocalise",
      id: "ME+dL59svz",
      description:
        "Meta title for a compare page against a machine translation engine. {competitor} is its name",
    }),
    metadataDescription: defineMessage({
      defaultMessage:
        "Compare Hyperlocalise and {competitor} on language, culture and regulation. See what it takes to go from translated text to a compliant launch in a new market.",
      id: "8neSxOp54R",
      description:
        "Meta description for a compare page against a machine translation engine. {competitor} is its name",
    }),
    chooseHyperlocalise: [
      defineMessage({
        defaultMessage:
          "Translated text is only the start, and you need cultural and legal fit checked before launch.",
        id: "8A2COHLrSi",
        description:
          "Compare page bullet: when to choose Hyperlocalise over a machine translation engine",
      }),
      defineMessage({
        defaultMessage: "Your glossary, brand voice and market notes should shape every draft.",
        id: "VqCXrQaHR7",
        description:
          "Compare page bullet: when to choose Hyperlocalise over a machine translation engine",
      }),
      defineMessage({
        defaultMessage: "Reviewers and legal need to sign off before anything ships.",
        id: "lIcljGoKba",
        description:
          "Compare page bullet: when to choose Hyperlocalise over a machine translation engine",
      }),
    ],
  },
};

/** Steps on how Hyperlocalise runs on top of a TMS. `{competitor}` is the TMS name. */
export const compareTogetherSteps: readonly {
  title: MessageDescriptor;
  description: MessageDescriptor;
}[] = [
  {
    title: defineMessage({
      defaultMessage: "Connect {competitor}",
      id: "4je60e5o4Y",
      description: "Compare page step title for using Hyperlocalise on top of a TMS",
    }),
    description: defineMessage({
      defaultMessage:
        "Sign in to {competitor} from Hyperlocalise. Projects, strings and job status show up next to the rest of your launch work.",
      id: "XpcWGdYRFo",
      description: "Compare page step description for using Hyperlocalise on top of a TMS",
    }),
  },
  {
    title: defineMessage({
      defaultMessage: "Keep {competitor} as the system of record",
      id: "O8QpBLhNQX",
      description: "Compare page step title for using Hyperlocalise on top of a TMS",
    }),
    description: defineMessage({
      defaultMessage:
        "Translators keep working in {competitor}. Hyperlocalise syncs in both directions, so nothing drifts between the two.",
      id: "VdyjqZv8jF",
      description: "Compare page step description for using Hyperlocalise on top of a TMS",
    }),
  },
  {
    title: defineMessage({
      defaultMessage: "Add culture and regulation checks",
      id: "i2PE5QJvjK",
      description: "Compare page step title for using Hyperlocalise on top of a TMS",
    }),
    description: defineMessage({
      defaultMessage:
        "Agents check drafts against your market notes and legal documents before they're approved, and Iris handles the images, video and voice.",
      id: "EvWiYXo1fn",
      description: "Compare page step description for using Hyperlocalise on top of a TMS",
    }),
  },
];

export type CompareCompetitorCopy = {
  cardSummary: MessageDescriptor;
  shortAnswer: readonly MessageDescriptor[];
  chooseCompetitor: readonly MessageDescriptor[];
  faqs: readonly { question: MessageDescriptor; answer: MessageDescriptor }[];
};

export type CompareTextSlug = "crowdin" | "lokalise" | "phrase" | "smartling" | "deepl";

/** Video translation and AI dubbing tools. Their copy lives in compare-video-dubbing.copy.ts. */
export type CompareVideoSlug = "heygen" | "rask" | "elevenlabs" | "papercup";

export type CompareSlug = CompareTextSlug | CompareVideoSlug;

export const compareCompetitorCopy: Record<CompareSlug, CompareCompetitorCopy> = {
  ...compareVideoCompetitorCopy,
  crowdin: {
    cardSummary: defineMessage({
      defaultMessage:
        "A full TMS like Crowdin, plus repo-aware AI, market research, compliance checks and native creative localisation.",
      id: "DoWb078iPW",
      description: "Compare index card summary for Hyperlocalise vs Crowdin",
    }),
    shortAnswer: [
      defineMessage({
        defaultMessage:
          "Crowdin is a translation management system. It stores your source strings, gives translators an editor with translation memory and glossaries, and syncs files back to your repositories.",
        id: "dCrzOHngfF",
        description: "Compare page short answer paragraph for Hyperlocalise vs Crowdin",
      }),
      defineMessage({
        defaultMessage:
          "Hyperlocalise is a full TMS too, with branches, QA scoring, vendor rate cards and web OTA. Its AI reads your repository to answer translator questions. It also covers what Crowdin leaves to marketplace apps or doesn't list: keyword and AI-visibility research per market, live-site audits, market experiments, checks against your own policy documents, and image, subtitle and dubbing work in Hyperlocalise for Mac. Already on Crowdin? Connect it instead of migrating.",
        id: "YaVmFv2BWn",
        description: "Compare page short answer paragraph for Hyperlocalise vs Crowdin",
      }),
    ],
    chooseCompetitor: [
      defineMessage({
        defaultMessage:
          "You mainly need a place for translators, including a community, to translate product strings.",
        id: "R0sPeH0dcu",
        description: "Compare page bullet: when Crowdin on its own is the better fit",
      }),
      defineMessage({
        defaultMessage:
          "Cultural and legal review already happens outside your translation tool, and that works for you.",
        id: "yBoeyycUx9",
        description: "Compare page bullet: when Crowdin on its own is the better fit",
      }),
    ],
    faqs: [
      {
        question: defineMessage({
          defaultMessage: "Do I have to leave Crowdin to use Hyperlocalise?",
          id: "zMxgz1mnmS",
          description: "Compare page FAQ question for Hyperlocalise vs Crowdin",
        }),
        answer: defineMessage({
          defaultMessage:
            "No. Hyperlocalise connects to Crowdin and keeps it as your system of record. Translators keep working in Crowdin, and Hyperlocalise adds culture and regulation checks, creative localisation and release checks around it.",
          id: "xFAmqICi/P",
          description: "Compare page FAQ answer for Hyperlocalise vs Crowdin",
        }),
      },
      {
        question: defineMessage({
          defaultMessage: "What does Hyperlocalise do that Crowdin doesn't?",
          id: "lwZ+7q5hPk",
          description: "Compare page FAQ question for Hyperlocalise vs Crowdin",
        }),
        answer: defineMessage({
          defaultMessage:
            "Translators can ask AI that reads your repository what a string means. You get search and AI-visibility research for each market, a live-site localisation audit, market experiments, regulated-content presets, and checks against your own policy documents. Vendors can be paid by post-edit distance, and Iris handles images, subtitles and dubbing natively.",
          id: "G4WJ0yYBEM",
          description: "Compare page FAQ answer for Hyperlocalise vs Crowdin",
        }),
      },
      {
        question: defineMessage({
          defaultMessage: "Can Hyperlocalise replace Crowdin?",
          id: "QDCAd6KNuD",
          description: "Compare page FAQ question for Hyperlocalise vs Crowdin",
        }),
        answer: defineMessage({
          defaultMessage:
            "Yes. Hyperlocalise is a full TMS with projects, an editor, translation memory, glossaries, branches, QA scoring, review tasks, vendor access and OTA delivery. Copy your glossaries and memories across in one go, or connect Crowdin first and switch when you're ready.",
          id: "qkSHe1NL5k",
          description: "Compare page FAQ answer for Hyperlocalise vs Crowdin",
        }),
      },
    ],
  },
  lokalise: {
    cardSummary: defineMessage({
      defaultMessage:
        "A full TMS like Lokalise, plus repo-aware AI, market research, compliance checks and native creative localisation.",
      id: "/LCgit067k",
      description: "Compare index card summary for Hyperlocalise vs Lokalise",
    }),
    shortAnswer: [
      defineMessage({
        defaultMessage:
          "Lokalise is a translation management system for product and marketing teams. It manages strings and documents, offers AI translation, and connects to design tools and repositories.",
        id: "hReZXyDZOO",
        description: "Compare page short answer paragraph for Hyperlocalise vs Lokalise",
      }),
      defineMessage({
        defaultMessage:
          "Hyperlocalise is a full TMS too, with branches, QA scoring and OTA delivery. Its AI reads your repository to answer translator questions. On top of that it researches each market's search terms and AI visibility, audits your live site, checks copy against your own policies, and localises images, subtitles and voiceovers in Hyperlocalise for Mac. Run everything in Hyperlocalise, or connect Lokalise and keep working there.",
        id: "WKYV41r11W",
        description: "Compare page short answer paragraph for Hyperlocalise vs Lokalise",
      }),
    ],
    chooseCompetitor: [
      defineMessage({
        defaultMessage: "You mainly need to keep app and web strings translated as you ship.",
        id: "BbRUjLhFui",
        description: "Compare page bullet: when Lokalise on its own is the better fit",
      }),
      defineMessage({
        defaultMessage:
          "You aren't in a regulated industry, and cultural review is handled by local teams.",
        id: "UwBSj11ZAX",
        description: "Compare page bullet: when Lokalise on its own is the better fit",
      }),
    ],
    faqs: [
      {
        question: defineMessage({
          defaultMessage: "Can I use Hyperlocalise with Lokalise?",
          id: "9tb8FRkFzx",
          description: "Compare page FAQ question for Hyperlocalise vs Lokalise",
        }),
        answer: defineMessage({
          defaultMessage:
            "Yes. Connect Lokalise and it stays your system of record. Hyperlocalise adds market context, legal checks and creative localisation, and approved work syncs back to Lokalise.",
          id: "KPhpR53Ic9",
          description: "Compare page FAQ answer for Hyperlocalise vs Lokalise",
        }),
      },
      {
        question: defineMessage({
          defaultMessage: "How is Hyperlocalise different from Lokalise AI translation?",
          id: "ak/TvhJDYr",
          description: "Compare page FAQ question for Hyperlocalise vs Lokalise",
        }),
        answer: defineMessage({
          defaultMessage:
            "Both draft translations with AI. Hyperlocalise also reads your repository to answer translator questions, reads market notes and legal documents from Drive, Notion or SharePoint before it drafts, and flags anything that conflicts with them, citing the source.",
          id: "It+3+kkOdk",
          description: "Compare page FAQ answer for Hyperlocalise vs Lokalise",
        }),
      },
      {
        question: defineMessage({
          defaultMessage: "Does Hyperlocalise handle marketing creative as well as strings?",
          id: "fZa0FosIKr",
          description: "Compare page FAQ question for Hyperlocalise vs Lokalise",
        }),
        answer: defineMessage({
          defaultMessage:
            "Yes. Iris rewrites the copy inside banners and social ads, subtitles and dubs video, and checks every locale's layout for truncated text.",
          id: "NUPxfxU5ga",
          description: "Compare page FAQ answer for Hyperlocalise vs Lokalise",
        }),
      },
    ],
  },
  phrase: {
    cardSummary: defineMessage({
      defaultMessage:
        "One product instead of a suite: a full TMS plus market research, compliance checks, dubbing and image localisation.",
      id: "fmDdmXhZwH",
      description: "Compare index card summary for Hyperlocalise vs Phrase",
    }),
    shortAnswer: [
      defineMessage({
        defaultMessage:
          "Phrase is an enterprise localisation suite. Phrase Strings handles software strings and Phrase TMS handles documents, both with translation memory, termbases and machine translation.",
        id: "uofX4ziTTQ",
        description: "Compare page short answer paragraph for Hyperlocalise vs Phrase",
      }),
      defineMessage({
        defaultMessage:
          "Hyperlocalise is one product: a full TMS with native branches, AI quality scoring, workflows and reports, plus the market work Phrase doesn't list. That means search and AI-visibility research for each market, live-site audits, regulated-content presets, checks against your own policies, and image and dubbing work without a Studio add-on. Teams invested in Phrase can connect it and add all of this on top.",
        id: "oiq2dXqQ20",
        description: "Compare page short answer paragraph for Hyperlocalise vs Phrase",
      }),
    ],
    chooseCompetitor: [
      defineMessage({
        defaultMessage:
          "You run a large translation programme with vendors and need deep workflow and cost controls.",
        id: "bpXeDrx7oX",
        description: "Compare page bullet: when Phrase on its own is the better fit",
      }),
      defineMessage({
        defaultMessage: "Your localisation team owns translation and nothing beyond it.",
        id: "y6g+BNDBhu",
        description: "Compare page bullet: when Phrase on its own is the better fit",
      }),
    ],
    faqs: [
      {
        question: defineMessage({
          defaultMessage: "Does Hyperlocalise work with Phrase?",
          id: "QMV/TnT8BY",
          description: "Compare page FAQ question for Hyperlocalise vs Phrase",
        }),
        answer: defineMessage({
          defaultMessage:
            "Yes. Keep Phrase as your system of record and connect it to copy term bases and memories. Visual workflows open jobs in Phrase, wait for them and bring the translations back. Phrase projects don't open in the Hyperlocalise editor.",
          id: "sumR5Q0QoV",
          description: "Compare page FAQ answer for Hyperlocalise vs Phrase",
        }),
      },
      {
        question: defineMessage({
          defaultMessage: "How does Hyperlocalise check regulated content?",
          id: "IpmOLLaj/a",
          description: "Compare page FAQ question for Hyperlocalise vs Phrase",
        }),
        answer: defineMessage({
          defaultMessage:
            "Mark a project as medical, legal or financial, and changed doses, defined terms or amounts count as severe and everything goes to human review. Connect the policy library legal keeps in Google Drive, Notion or SharePoint, and every draft is checked against it, with publishing held until an owner signs off.",
          id: "a/+dadHTfX",
          description: "Compare page FAQ answer for Hyperlocalise vs Phrase",
        }),
      },
      {
        question: defineMessage({
          defaultMessage: "Is Hyperlocalise a Phrase alternative?",
          id: "u2K0OyF45J",
          description: "Compare page FAQ question for Hyperlocalise vs Phrase",
        }),
        answer: defineMessage({
          defaultMessage:
            "Yes. Hyperlocalise is a full TMS with projects, an editor, translation memory, glossaries, branches, QA scoring, workflows and reports in one product, plus culture and regulation features Phrase doesn't list. If you've invested heavily in Phrase, connect it instead and move over when you're ready.",
          id: "PTvjwEY4zi",
          description: "Compare page FAQ answer for Hyperlocalise vs Phrase",
        }),
      },
    ],
  },
  smartling: {
    cardSummary: defineMessage({
      defaultMessage:
        "A full TMS with branches, webhooks and OTA, plus self-serve market research and compliance checks.",
      id: "2gcdeu1WJm",
      description: "Compare index card summary for Hyperlocalise vs Smartling",
    }),
    shortAnswer: [
      defineMessage({
        defaultMessage:
          "Smartling is an enterprise translation platform. It combines translation management, AI translation and optional human translation services for web, app and document content.",
        id: "4xDPJazBPf",
        description: "Compare page short answer paragraph for Hyperlocalise vs Smartling",
      }),
      defineMessage({
        defaultMessage:
          "Hyperlocalise is a full TMS with what Smartling doesn't list: version branches and web OTA. Its AI reads your repository to answer translator questions. The culture and compliance work Smartling sells as services is self-serve here, including market research, live-site audits, regulated-content presets and policy checks. Run translation in Hyperlocalise, or connect Smartling and add the rest on top.",
        id: "PeHc3EnCpy",
        description: "Compare page short answer paragraph for Hyperlocalise vs Smartling",
      }),
    ],
    chooseCompetitor: [
      defineMessage({
        defaultMessage: "You want translation software and human translators from a single vendor.",
        id: "4LJeFv4XBX",
        description: "Compare page bullet: when Smartling on its own is the better fit",
      }),
      defineMessage({
        defaultMessage: "Your legal and market review already runs well in a separate process.",
        id: "TypwT37lYm",
        description: "Compare page bullet: when Smartling on its own is the better fit",
      }),
    ],
    faqs: [
      {
        question: defineMessage({
          defaultMessage: "Can Hyperlocalise run on top of Smartling?",
          id: "QQqY7Lfyr+",
          description: "Compare page FAQ question for Hyperlocalise vs Smartling",
        }),
        answer: defineMessage({
          defaultMessage:
            "Yes. Connect Smartling and keep it as your system of record. Hyperlocalise adds culture and regulation checks, release checks and creative localisation around it.",
          id: "GFXhOnVbeL",
          description: "Compare page FAQ answer for Hyperlocalise vs Smartling",
        }),
      },
      {
        question: defineMessage({
          defaultMessage: "Do I still need human translators with Hyperlocalise?",
          id: "3+U5IQ9tdO",
          description: "Compare page FAQ question for Hyperlocalise vs Smartling",
        }),
        answer: defineMessage({
          defaultMessage:
            "For high-stakes content, yes. Hyperlocalise routes that work to your in-house reviewers or agency, and handles the drafting, checks and routine work around them.",
          id: "0ebMb9H5cK",
          description: "Compare page FAQ answer for Hyperlocalise vs Smartling",
        }),
      },
      {
        question: defineMessage({
          defaultMessage: "How does Hyperlocalise handle cultural adaptation?",
          id: "hkV7FlW5Nc",
          description: "Compare page FAQ question for Hyperlocalise vs Smartling",
        }),
        answer: defineMessage({
          defaultMessage:
            "It's self-serve, not a service. Domains shows the words each market actually searches for and how AI assistants describe you there. The audit flags cultural misses on your live site, guidelines carry each market's notes into every draft, and Iris adapts images and video for each market.",
          id: "toQDkX+Zy1",
          description: "Compare page FAQ answer for Hyperlocalise vs Smartling",
        }),
      },
    ],
  },
  deepl: {
    cardSummary: defineMessage({
      defaultMessage:
        "DeepL translates text. Hyperlocalise is the TMS, market research and compliance workflow around it.",
      id: "Tk1aHRURhZ",
      description: "Compare index card summary for Hyperlocalise vs DeepL",
    }),
    shortAnswer: [
      defineMessage({
        defaultMessage:
          "DeepL is a machine translation service. It translates text and documents with high accuracy, supports glossaries and formality settings, and offers an API for your own pipeline.",
        id: "24POt+nee/",
        description: "Compare page short answer paragraph for Hyperlocalise vs DeepL",
      }),
      defineMessage({
        defaultMessage:
          "Hyperlocalise is the full TMS around translation: projects, translation memory, QA scoring, review workflow and delivery. It adds market research, live-site audits and checks against your own policies, and creative is adapted with Iris. You can still use DeepL as an engine inside it.",
        id: "pgX6tOMdWt",
        description: "Compare page short answer paragraph for Hyperlocalise vs DeepL",
      }),
    ],
    chooseCompetitor: [
      defineMessage({
        defaultMessage: "You need fast, accurate translation of text or documents.",
        id: "J3gp9gB+E7",
        description: "Compare page bullet: when DeepL on its own is the better fit",
      }),
      defineMessage({
        defaultMessage:
          "Someone on your team already checks cultural and legal fit by hand, and volume is low.",
        id: "PzIcbw6aX+",
        description: "Compare page bullet: when DeepL on its own is the better fit",
      }),
    ],
    faqs: [
      {
        question: defineMessage({
          defaultMessage: "Is Hyperlocalise a machine translation engine like DeepL?",
          id: "mwJucyLsn3",
          description: "Compare page FAQ question for Hyperlocalise vs DeepL",
        }),
        answer: defineMessage({
          defaultMessage:
            "No. DeepL translates text. Hyperlocalise runs the work around entering a market: drafting with your glossary and translation memory, checking cultural and legal fit, localising creative with Iris and routing work to reviewers.",
          id: "iHVrNAXEvt",
          description: "Compare page FAQ answer for Hyperlocalise vs DeepL",
        }),
      },
      {
        question: defineMessage({
          defaultMessage: "When is DeepL enough?",
          id: "bzsPFBG6nV",
          description: "Compare page FAQ question for Hyperlocalise vs DeepL",
        }),
        answer: defineMessage({
          defaultMessage:
            "When you need quick, accurate translation of text or documents and someone on your team checks cultural and legal fit by hand.",
          id: "gC0drY84Rf",
          description: "Compare page FAQ answer for Hyperlocalise vs DeepL",
        }),
      },
      {
        question: defineMessage({
          defaultMessage: "Does Hyperlocalise check content against local regulations?",
          id: "GpFbhWSjDE",
          description: "Compare page FAQ question for Hyperlocalise vs DeepL",
        }),
        answer: defineMessage({
          defaultMessage:
            "Yes. Connect the policy files your legal team keeps in Google Drive, Notion or SharePoint. Agents check every draft against them and cite the source when they flag something.",
          id: "p1fvIgRmnN",
          description: "Compare page FAQ answer for Hyperlocalise vs DeepL",
        }),
      },
    ],
  },
};
