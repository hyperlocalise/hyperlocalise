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

/**
 * Copy for the /compare pages.
 *
 * Every comparison is grouped into the three things a team needs to get right to
 * enter a market: language, culture and regulation. Claims about other products
 * stay at the level of their public positioning, and the page carries a
 * "reviewed on" note so readers know when it was last checked.
 */

export type ComparePillarKey = "language" | "culture" | "regulation";

export type CompareRowKey =
  | "translation"
  | "creative"
  | "release"
  | "marketContext"
  | "creativeAdaptation"
  | "experiments"
  | "legalChecks"
  | "publishGates"
  | "reviewRouting";

export const COMPARE_PILLAR_ROWS: Record<ComparePillarKey, readonly CompareRowKey[]> = {
  language: ["translation", "creative", "release"],
  culture: ["marketContext", "creativeAdaptation", "experiments"],
  regulation: ["legalChecks", "publishGates", "reviewRouting"],
};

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

/** Row labels and the Hyperlocalise column. The same on every comparison. */
export const compareRowCopy: Record<
  CompareRowKey,
  { label: MessageDescriptor; hyperlocalise: MessageDescriptor }
> = {
  translation: {
    label: defineMessage({
      defaultMessage: "Translating strings and documents",
      id: "z2jp93Njud",
      description: "Compare table row label under Language",
    }),
    hyperlocalise: defineMessage({
      defaultMessage:
        "A full TMS with projects, an editor, translation memory and glossaries, plus AI drafting. Or connect your existing TMS.",
      id: "k0nJ9nIKIk",
      description: "Compare table Hyperlocalise cell for translating strings and documents",
    }),
  },
  creative: {
    label: defineMessage({
      defaultMessage: "Images, video and voice",
      id: "i073+zRPRW",
      description: "Compare table row label under Language",
    }),
    hyperlocalise: defineMessage({
      defaultMessage: "Iris rewrites the copy inside images, subtitles video and dubs voiceovers.",
      id: "I5tnvExNRg",
      description: "Compare table Hyperlocalise cell for images, video and voice",
    }),
  },
  release: {
    label: defineMessage({
      defaultMessage: "Catching gaps before release",
      id: "CSr2CUqONH",
      description: "Compare table row label under Language",
    }),
    hyperlocalise: defineMessage({
      defaultMessage: "Flags missing translations in pull requests and opens a fix.",
      id: "jNFHp9GBDp",
      description: "Compare table Hyperlocalise cell for catching gaps before release",
    }),
  },
  marketContext: {
    label: defineMessage({
      defaultMessage: "Market context in every draft",
      id: "A7sHvOxqiq",
      description: "Compare table row label under Culture",
    }),
    hyperlocalise: defineMessage({
      defaultMessage:
        "Agents read your market notes and cultural guidance from Google Drive, Notion or SharePoint before they draft.",
      id: "hRr95EiWWQ",
      description: "Compare table Hyperlocalise cell for market context in every draft",
    }),
  },
  creativeAdaptation: {
    label: defineMessage({
      defaultMessage: "Adapting creative for each market",
      id: "UhNbVPnYek",
      description: "Compare table row label under Culture",
    }),
    hyperlocalise: defineMessage({
      defaultMessage:
        "Iris adapts banners, ads and videos per market and catches truncated text and broken layouts.",
      id: "H/pqs0yDH7",
      description: "Compare table Hyperlocalise cell for adapting creative for each market",
    }),
  },
  experiments: {
    label: defineMessage({
      defaultMessage: "Testing what lands in a market",
      id: "ndLmUGO0bb",
      description: "Compare table row label under Culture",
    }),
    hyperlocalise: defineMessage({
      defaultMessage: "Run market experiments before you commit to a full launch.",
      id: "pH27O7lRoR",
      description: "Compare table Hyperlocalise cell for testing what lands in a market",
    }),
  },
  legalChecks: {
    label: defineMessage({
      defaultMessage: "Checks against your legal documents",
      id: "zWD5bgcPDR",
      description: "Compare table row label under Regulation",
    }),
    hyperlocalise: defineMessage({
      defaultMessage:
        "Every draft is checked against the policy files legal already maintains, with a citation to the source.",
      id: "E8gyPnmVoH",
      description: "Compare table Hyperlocalise cell for checks against legal documents",
    }),
  },
  publishGates: {
    label: defineMessage({
      defaultMessage: "Stopping non-compliant copy from shipping",
      id: "UDT/0IHWoA",
      description: "Compare table row label under Regulation",
    }),
    hyperlocalise: defineMessage({
      defaultMessage:
        "Critical findings block publish steps until an owner fixes them or approves an exception.",
      id: "QdHBub54A7",
      description: "Compare table Hyperlocalise cell for stopping non-compliant copy",
    }),
  },
  reviewRouting: {
    label: defineMessage({
      defaultMessage: "Routing regulated copy to the right reviewer",
      id: "TaEJoYtyfI",
      description: "Compare table row label under Regulation",
    }),
    hyperlocalise: defineMessage({
      defaultMessage:
        "Send legal copy to in-house reviewers by market and content type, with sign-off recorded.",
      id: "M3HfCcKS4g",
      description: "Compare table Hyperlocalise cell for routing regulated copy",
    }),
  },
};

export type CompareCategory = "tms" | "machine-translation";

/** Copy shared by every page in a category. `{competitor}` is the other product's name. */
export const compareCategoryCopy: Record<
  CompareCategory,
  {
    label: MessageDescriptor;
    subhead: MessageDescriptor;
    metadataTitle: MessageDescriptor;
    metadataDescription: MessageDescriptor;
    chooseHyperlocalise: readonly MessageDescriptor[];
  }
> = {
  tms: {
    label: defineMessage({
      defaultMessage: "Translation management systems",
      id: "Le0Pjdwc+B",
      description: "Compare index group heading for translation management systems",
    }),
    subhead: defineMessage({
      defaultMessage:
        "{competitor} manages translation. Hyperlocalise is a complete TMS plus the culture and regulation work a market launch needs. Switch to it, or run it on top of {competitor}.",
      id: "Sc8YYPHE3p",
      description:
        "Compare page subheading for a translation management system competitor. {competitor} is its name",
    }),
    metadataTitle: defineMessage({
      defaultMessage: "{competitor} alternative for global expansion | Hyperlocalise",
      id: "DcdCf3+e/O",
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
  cells: Record<CompareRowKey, MessageDescriptor>;
  chooseCompetitor: readonly MessageDescriptor[];
  faqs: readonly { question: MessageDescriptor; answer: MessageDescriptor }[];
};

export type CompareSlug = "crowdin" | "lokalise" | "phrase" | "smartling" | "deepl";

export const compareCompetitorCopy: Record<CompareSlug, CompareCompetitorCopy> = {
  crowdin: {
    cardSummary: defineMessage({
      defaultMessage:
        "Keep Crowdin for translation and add culture, regulation and creative localisation on top.",
      id: "t0qbhPWYuj",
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
          "Hyperlocalise is built for entering new markets. It is a full TMS that also checks drafts against your market notes and legal documents and localises ads and video with Iris. Teams already on Crowdin can connect it instead of migrating.",
        id: "HUbE+yTLHK",
        description: "Compare page short answer paragraph for Hyperlocalise vs Crowdin",
      }),
    ],
    cells: {
      translation: defineMessage({
        defaultMessage:
          "Translation editor with translation memory, glossaries, machine and AI translation, plus community or vendor translators.",
        id: "LzpKJ1b77O",
        description: "Compare table Crowdin cell for translating strings and documents",
      }),
      creative: defineMessage({
        defaultMessage:
          "Focused on strings and files. Video dubbing and voice aren't core features.",
        id: "kdtVpTsLKO",
        description: "Compare table Crowdin cell for images, video and voice",
      }),
      release: defineMessage({
        defaultMessage: "Repository integrations sync source and translation files.",
        id: "chAUT4yPYw",
        description: "Compare table Crowdin cell for catching gaps before release",
      }),
      marketContext: defineMessage({
        defaultMessage: "Screenshots and comments show translators where a string appears.",
        id: "GSxPoQwfvI",
        description: "Compare table Crowdin cell for market context in every draft",
      }),
      creativeAdaptation: defineMessage({
        defaultMessage: "Adapting creative to a market is left to translators and reviewers.",
        id: "1UqSgAmVhM",
        description: "Compare table Crowdin cell for adapting creative for each market",
      }),
      experiments: defineMessage({
        defaultMessage: "Not a focus.",
        id: "h8r8Nun9e4",
        description: "Compare table Crowdin cell for testing what lands in a market",
      }),
      legalChecks: defineMessage({
        defaultMessage:
          "QA checks cover placeholders, length and consistency. Checking against your own legal documents isn't a core feature.",
        id: "+j6tBqbNWE",
        description: "Compare table Crowdin cell for checks against legal documents",
      }),
      publishGates: defineMessage({
        defaultMessage: "Workflow steps and approvals can hold a translation before export.",
        id: "yJnjr2ic04",
        description: "Compare table Crowdin cell for stopping non-compliant copy",
      }),
      reviewRouting: defineMessage({
        defaultMessage: "Assign proofreaders by language and project.",
        id: "qA84s0j1td",
        description: "Compare table Crowdin cell for routing regulated copy",
      }),
    },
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
            "Crowdin manages translation. Hyperlocalise also checks drafts against your market notes and legal documents, holds publishing until critical issues clear, and localises images, video and voice with Iris.",
          id: "9gVmc37VoY",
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
            "Yes. Hyperlocalise is a full TMS with projects, a translation editor, translation memory and glossaries. Move translation over in one go, or connect Crowdin first and switch when you're ready.",
          id: "+644xmFLH1",
          description: "Compare page FAQ answer for Hyperlocalise vs Crowdin",
        }),
      },
    ],
  },
  lokalise: {
    cardSummary: defineMessage({
      defaultMessage:
        "Keep Lokalise for product strings and add market fit, compliance checks and creative localisation.",
      id: "94TvTcmUVv",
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
          "Hyperlocalise is a full TMS that also covers what a market launch needs beyond translation: drafts that respect local culture, checks against each market's legal rules, and ads and video adapted with Iris. Run everything in Hyperlocalise, or connect Lokalise and keep working there.",
        id: "D88k/q41Qh",
        description: "Compare page short answer paragraph for Hyperlocalise vs Lokalise",
      }),
    ],
    cells: {
      translation: defineMessage({
        defaultMessage:
          "TMS with translation memory, glossaries, AI translation and an editor for product and marketing teams.",
        id: "Pp/jbInUBg",
        description: "Compare table Lokalise cell for translating strings and documents",
      }),
      creative: defineMessage({
        defaultMessage:
          "Focused on strings, documents and design files. Video dubbing and voice aren't core features.",
        id: "j2jcBl8LJG",
        description: "Compare table Lokalise cell for images, video and voice",
      }),
      release: defineMessage({
        defaultMessage: "Repository integrations and a CLI sync locale files.",
        id: "oqKyrmZCcH",
        description: "Compare table Lokalise cell for catching gaps before release",
      }),
      marketContext: defineMessage({
        defaultMessage: "Screenshots, design context and comments help translators.",
        id: "eQgnhFhsj2",
        description: "Compare table Lokalise cell for market context in every draft",
      }),
      creativeAdaptation: defineMessage({
        defaultMessage: "Adapting creative to a market is left to translators and reviewers.",
        id: "+DZhTMjFxR",
        description: "Compare table Lokalise cell for adapting creative for each market",
      }),
      experiments: defineMessage({
        defaultMessage: "Not a focus.",
        id: "rLozr1DAMM",
        description: "Compare table Lokalise cell for testing what lands in a market",
      }),
      legalChecks: defineMessage({
        defaultMessage:
          "QA checks cover placeholders, spelling and length. Checking against your own legal documents isn't a core feature.",
        id: "SPDPogDutv",
        description: "Compare table Lokalise cell for checks against legal documents",
      }),
      publishGates: defineMessage({
        defaultMessage: "Review tasks and workflow steps before content ships.",
        id: "rnqko/DNe0",
        description: "Compare table Lokalise cell for stopping non-compliant copy",
      }),
      reviewRouting: defineMessage({
        defaultMessage: "Assign reviewers by language and project.",
        id: "KCd8Kyh+hA",
        description: "Compare table Lokalise cell for routing regulated copy",
      }),
    },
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
            "Both draft translations with AI. Hyperlocalise agents also read your market notes and legal documents before they draft, then flag anything that conflicts with them and cite the source.",
          id: "aPWHseQZgu",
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
        "Run Hyperlocalise on top of Phrase to check cultural and legal fit for every market.",
      id: "NRpFwr5ULf",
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
          "Hyperlocalise is a full TMS that works at the market level. It checks that content fits each market's culture and regulations, localises creative with Iris, and catches gaps before release. Teams invested in Phrase can connect it and add all of this on top.",
        id: "VgLq7qADfM",
        description: "Compare page short answer paragraph for Hyperlocalise vs Phrase",
      }),
    ],
    cells: {
      translation: defineMessage({
        defaultMessage:
          "Enterprise suite for software strings and documents, with translation memory, termbases and machine translation.",
        id: "cWD+Ag+ERU",
        description: "Compare table Phrase cell for translating strings and documents",
      }),
      creative: defineMessage({
        defaultMessage:
          "Covers software and document formats. Video dubbing and voice aren't core features.",
        id: "sL5kLEIiZy",
        description: "Compare table Phrase cell for images, video and voice",
      }),
      release: defineMessage({
        defaultMessage: "Repository and CI integrations sync locale files.",
        id: "8ht0wOMwQh",
        description: "Compare table Phrase cell for catching gaps before release",
      }),
      marketContext: defineMessage({
        defaultMessage: "Style guides, context and comments support translators.",
        id: "zJtKkaJ8Uv",
        description: "Compare table Phrase cell for market context in every draft",
      }),
      creativeAdaptation: defineMessage({
        defaultMessage: "Adapting creative to a market is left to linguists and reviewers.",
        id: "6qSGYSUdvs",
        description: "Compare table Phrase cell for adapting creative for each market",
      }),
      experiments: defineMessage({
        defaultMessage: "Not a focus.",
        id: "z+dBvxcVLm",
        description: "Compare table Phrase cell for testing what lands in a market",
      }),
      legalChecks: defineMessage({
        defaultMessage:
          "Automated quality checks and scoring on translations. Checking against your own legal documents isn't a core feature.",
        id: "bYEI3x3lue",
        description: "Compare table Phrase cell for checks against legal documents",
      }),
      publishGates: defineMessage({
        defaultMessage: "Configurable workflows with review and approval steps.",
        id: "z0jZLzs9Wf",
        description: "Compare table Phrase cell for stopping non-compliant copy",
      }),
      reviewRouting: defineMessage({
        defaultMessage: "Workflow steps assign linguists and reviewers by language.",
        id: "3luQvZq64m",
        description: "Compare table Phrase cell for routing regulated copy",
      }),
    },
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
            "Yes. Connect Phrase and keep it as your system of record. Hyperlocalise reads projects and job status, adds culture and regulation checks, and keeps the two in sync.",
          id: "Yamqs57DuY",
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
            "Connect the policy library legal already keeps in Google Drive, Notion or SharePoint. Agents check every draft against it, cite the passage they flag, and hold publishing until an owner signs off.",
          id: "CEaWNW0p0d",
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
            "Yes. Hyperlocalise is a full TMS with projects, a translation editor, translation memory and glossaries, plus culture and regulation checks Phrase doesn't offer. If you've invested heavily in Phrase, connect it instead and move over when you're ready.",
          id: "seLRfdb2iy",
          description: "Compare page FAQ answer for Hyperlocalise vs Phrase",
        }),
      },
    ],
  },
  smartling: {
    cardSummary: defineMessage({
      defaultMessage:
        "Keep Smartling for translation and add the cultural and legal checks a market launch needs.",
      id: "1bVCdTP8XS",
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
          "Hyperlocalise is a full TMS focused on whether content is ready for a market: culturally right, legally compliant and complete before release, with Iris for ads and video. Run translation in Hyperlocalise, or connect Smartling and add the rest on top.",
        id: "S3wautVroz",
        description: "Compare page short answer paragraph for Hyperlocalise vs Smartling",
      }),
    ],
    cells: {
      translation: defineMessage({
        defaultMessage:
          "Enterprise platform with translation memory, glossaries, AI translation and optional human translation services.",
        id: "ee1ctl0HrO",
        description: "Compare table Smartling cell for translating strings and documents",
      }),
      creative: defineMessage({
        defaultMessage:
          "Covers web, app and document content. Self-serve video dubbing and voice aren't core features.",
        id: "1HOfaEI+A6",
        description: "Compare table Smartling cell for images, video and voice",
      }),
      release: defineMessage({
        defaultMessage: "Repository and CMS connectors sync content.",
        id: "y70XOenRoo",
        description: "Compare table Smartling cell for catching gaps before release",
      }),
      marketContext: defineMessage({
        defaultMessage: "Style guides, visual context and comments for translators.",
        id: "/HyW+zOEzy",
        description: "Compare table Smartling cell for market context in every draft",
      }),
      creativeAdaptation: defineMessage({
        defaultMessage: "Cultural adaptation comes from linguists and your reviewers.",
        id: "NtHxN5nVQa",
        description: "Compare table Smartling cell for adapting creative for each market",
      }),
      experiments: defineMessage({
        defaultMessage: "Not a focus.",
        id: "6qHp8R7bw2",
        description: "Compare table Smartling cell for testing what lands in a market",
      }),
      legalChecks: defineMessage({
        defaultMessage:
          "Quality checks on translations. Checking against your own legal documents isn't a core feature.",
        id: "nHhlY26O8c",
        description: "Compare table Smartling cell for checks against legal documents",
      }),
      publishGates: defineMessage({
        defaultMessage: "Configurable workflow steps for review and approval.",
        id: "63xZKEzhjb",
        description: "Compare table Smartling cell for stopping non-compliant copy",
      }),
      reviewRouting: defineMessage({
        defaultMessage: "Workflow steps assign translators, editors and reviewers.",
        id: "xxlY9Gbv1T",
        description: "Compare table Smartling cell for routing regulated copy",
      }),
    },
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
            "Agents read the market notes and cultural guidance your team keeps for each market before they draft, and Iris adapts images and video so each variant reads as if it was made locally.",
          id: "TbpD8GgcEO",
          description: "Compare page FAQ answer for Hyperlocalise vs Smartling",
        }),
      },
    ],
  },
  deepl: {
    cardSummary: defineMessage({
      defaultMessage:
        "DeepL translates text. Hyperlocalise checks cultural and legal fit and localises creative for each market.",
      id: "JqOTDt7Glq",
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
          "Hyperlocalise runs the whole market launch around translation. Drafts follow your glossary and market notes, get checked against each market's legal rules, go to the right reviewers, and creative is adapted with Iris.",
        id: "rUHEgyGoSp",
        description: "Compare page short answer paragraph for Hyperlocalise vs DeepL",
      }),
    ],
    cells: {
      translation: defineMessage({
        defaultMessage:
          "High-quality machine translation for text and documents, with glossaries and formality settings.",
        id: "VVSXs0yj05",
        description: "Compare table DeepL cell for translating strings and documents",
      }),
      creative: defineMessage({
        defaultMessage:
          "Translates text and documents. Localising ads, video and dubbing isn't the focus.",
        id: "tQA+gCR0f8",
        description: "Compare table DeepL cell for images, video and voice",
      }),
      release: defineMessage({
        defaultMessage: "An API you wire into your own pipeline.",
        id: "B/3kHlzEDc",
        description: "Compare table DeepL cell for catching gaps before release",
      }),
      marketContext: defineMessage({
        defaultMessage:
          "Glossaries and formality settings. Deeper market guidance stays outside the tool.",
        id: "QEkbxi/NXo",
        description: "Compare table DeepL cell for market context in every draft",
      }),
      creativeAdaptation: defineMessage({
        defaultMessage: "Adapting creative to a market is up to your team.",
        id: "ONxNYAoqIH",
        description: "Compare table DeepL cell for adapting creative for each market",
      }),
      experiments: defineMessage({
        defaultMessage: "Not in scope.",
        id: "HzYUKcN/6K",
        description: "Compare table DeepL cell for testing what lands in a market",
      }),
      legalChecks: defineMessage({
        defaultMessage: "Not in scope. Your team checks translated copy against local rules.",
        id: "glLxm+wfQE",
        description: "Compare table DeepL cell for checks against legal documents",
      }),
      publishGates: defineMessage({
        defaultMessage: "Not in scope. It translates rather than controls publishing.",
        id: "QGJXlO6w3L",
        description: "Compare table DeepL cell for stopping non-compliant copy",
      }),
      reviewRouting: defineMessage({
        defaultMessage: "Not in scope.",
        id: "P8xcypuH6V",
        description: "Compare table DeepL cell for routing regulated copy",
      }),
    },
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
