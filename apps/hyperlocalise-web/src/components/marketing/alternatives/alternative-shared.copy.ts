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

/**
 * Labels shared by every "{competitor} alternative" page and the alternatives index.
 * Server-safe (no "use client"), so route metadata and JSON-LD can format them too.
 */
export const alternativeSharedMessages = defineMessages({
  breadcrumb: {
    defaultMessage: "Alternatives",
    id: "Pgv19MqxdF",
    description: "Breadcrumb and nav label for the alternatives section",
  },
  heroEyebrow: {
    defaultMessage: "{competitor} alternative",
    id: "etHoPeVJVu",
    description:
      "Eyebrow above the hero headline on an alternative page. {competitor} is the product",
  },
  connectedBadge: {
    defaultMessage: "Runs on top of {competitor}",
    id: "wDnQkmNxs9",
    description:
      "Badge on an alternative page when Hyperlocalise connects to the product. {competitor} is the product",
  },
  fileBadge: {
    defaultMessage: "Imports from {competitor}",
    id: "2qdg7svrts",
    description:
      "Badge on an alternative page when the move from the product is file-based. {competitor} is the product",
  },
  switchVisualLabel: {
    defaultMessage: "Animated preview of a {competitor} workspace moving to Hyperlocalise",
    id: "mgG3HIgrm9",
    description: "Accessible label for the hero animation on an alternative page",
  },
  switchFromTitle: {
    defaultMessage: "Your {competitor} workspace",
    id: "iDAzyzteih",
    description: "Title of the left window in the hero animation. {competitor} is the product",
  },
  switchToTitle: {
    defaultMessage: "Hyperlocalise",
    id: "Yd02f0KI79",
    description: "Title of the right window in the hero animation",
  },
  switchProgress: {
    defaultMessage: "Moving across",
    id: "9N6DuxUcgy",
    description: "Label for the progress bar in the hero animation",
  },
  switchDone: {
    defaultMessage: "Ready",
    id: "lmqqe+3LEc",
    description: "Label when the hero animation has moved everything across",
  },
  switchUnlocked: {
    defaultMessage: "Now available",
    id: "a3pJKCujFe",
    description: "Label above the capabilities that appear at the end of the hero animation",
  },
  unlockGuidelines: {
    defaultMessage: "Guideline checks",
    id: "IaFpYrF8qn",
    description: "Capability chip in the hero animation",
  },
  unlockResearch: {
    defaultMessage: "Market research",
    id: "2awo+UeKbN",
    description: "Capability chip in the hero animation",
  },
  unlockCreative: {
    defaultMessage: "Iris creative",
    id: "OGyqjPasWj",
    description: "Capability chip in the hero animation",
  },
  unlockRegulation: {
    defaultMessage: "Policy checks",
    id: "LoK0DR0jnk",
    description: "Capability chip in the hero animation",
  },
  reasonsEyebrow: {
    defaultMessage: "Why teams switch",
    id: "ZMCet0ESQl",
    description: "Eyebrow for the reasons section on an alternative page",
  },
  shiftEyebrow: {
    defaultMessage: "What changes",
    id: "c+1EC33Kfk",
    description: "Eyebrow for the before and after section on an alternative page",
  },
  shiftBeforeLabel: {
    defaultMessage: "On {competitor}",
    id: "QSakENaWaM",
    description: "Label for the before column. {competitor} is the product",
  },
  shiftAfterLabel: {
    defaultMessage: "On Hyperlocalise",
    id: "qupVn2KqNN",
    description: "Label for the after column on an alternative page",
  },
  compareEyebrow: {
    defaultMessage: "Side by side",
    id: "FdHMEankc0",
    description: "Eyebrow for the quick comparison table on an alternative page",
  },
  compareTitle: {
    defaultMessage: "{competitor} and Hyperlocalise at a glance",
    id: "lhsX/QaAZ7",
    description: "Heading for the quick comparison table. {competitor} is the product",
  },
  compareCapability: {
    defaultMessage: "What you need",
    id: "JDEFlC3OT2",
    description: "Header for the capability column in the quick comparison table",
  },
  compareFullLink: {
    defaultMessage: "Read the full Hyperlocalise vs {competitor} comparison",
    id: "w10eFdVlcO",
    description: "Link from an alternative page to the detailed compare page",
  },
  supportYes: {
    defaultMessage: "Yes",
    id: "Z9vsGJ3XyF",
    description: "Accessible label for a comparison cell where the product covers the feature",
  },
  supportPartial: {
    defaultMessage: "Partly",
    id: "Eu3O+36PAA",
    description:
      "Accessible label for a comparison cell where the product partly covers the feature",
  },
  supportNo: {
    defaultMessage: "Not listed",
    id: "H2bOpuUgig",
    description: "Accessible label for a comparison cell where the feature isn't listed",
  },
  migrationEyebrow: {
    defaultMessage: "How to switch",
    id: "8pJ6+kyBge",
    description: "Eyebrow for the migration steps on an alternative page",
  },
  migrationStepLabel: {
    defaultMessage: "Step {number}",
    id: "msMzzipF3K",
    description: "Screen reader label before each migration step. {number} is the step number",
  },
  migrationPlay: {
    defaultMessage: "Play the walkthrough",
    id: "8k1u+8RDR+",
    description: "Button label to resume the auto-playing migration walkthrough",
  },
  migrationPause: {
    defaultMessage: "Pause the walkthrough",
    id: "2UYVufPw6Q",
    description: "Button label to pause the auto-playing migration walkthrough",
  },
  keepEyebrow: {
    defaultMessage: "Nothing left behind",
    id: "LQy4iCJD0O",
    description: "Eyebrow for the 'what you keep' section on an alternative page",
  },
  gainsEyebrow: {
    defaultMessage: "What you gain",
    id: "H0uToXEgCk",
    description: "Eyebrow for the 'what you gain' section on an alternative page",
  },
  pricingEyebrow: {
    defaultMessage: "Pricing",
    id: "dYAFBdbHrT",
    description: "Eyebrow for the pricing model section on an alternative page",
  },
  pricingTitle: {
    defaultMessage: "How the bill works",
    id: "tiI9tmQ7hI",
    description: "Heading for the pricing model section on an alternative page",
  },
  pricingIntro: {
    defaultMessage:
      "List prices change often, so here's how each product meters usage. Check {competitor}'s pricing page for current numbers.",
    id: "62tnCnPj3s",
    description: "Intro for the pricing model section. {competitor} is the product",
  },
  pricingHyperlocaliseLabel: {
    defaultMessage: "Hyperlocalise",
    id: "3JeOjErgcx",
    description: "Label on the Hyperlocalise pricing card",
  },
  pricingHyperlocaliseChip0: {
    defaultMessage: "TMS included",
    id: "LuFN9l3rCk",
    description: "Chip on the Hyperlocalise pricing card",
  },
  pricingHyperlocaliseChip1: {
    defaultMessage: "AI at model rates",
    id: "mTgYBeIJTd",
    description: "Chip on the Hyperlocalise pricing card",
  },
  pricingHyperlocaliseChip2: {
    defaultMessage: "Free plan to start",
    id: "H4pyUOF5LM",
    description: "Chip on the Hyperlocalise pricing card",
  },
  pricingLink: {
    defaultMessage: "See Hyperlocalise pricing",
    id: "t2+OaxX+GC",
    description: "Link from an alternative page to the pricing page",
  },
  timelineEyebrow: {
    defaultMessage: "What the switch looks like",
    id: "ie9R3B1sDw",
    description: "Eyebrow for the timeline section on an alternative page",
  },
  switchIf0: {
    defaultMessage:
      "You're launching products and campaigns in new markets, not just translating files.",
    id: "p1Wbq0+/34",
    description: "Reason to switch to Hyperlocalise, shared across alternative pages",
  },
  switchIf1: {
    defaultMessage: "Brand, legal and market rules should be checked before anything ships.",
    id: "6nUgRwRR50",
    description: "Reason to switch to Hyperlocalise, shared across alternative pages",
  },
  switchIf2: {
    defaultMessage: "Ads, video and voice need localising alongside product strings.",
    id: "k3fKFmfFdY",
    description: "Reason to switch to Hyperlocalise, shared across alternative pages",
  },
  biasNote: {
    defaultMessage:
      "We make Hyperlocalise, so we're not neutral. We've described {competitor} from its public pages and said plainly where it's the better choice.",
    id: "ALBadrMJDZ",
    description: "Fairness note on an alternative page. {competitor} is the product",
  },
  reviewedNote: {
    defaultMessage:
      "Based on public product information, reviewed {date}. {competitor} is a trademark of its owner.",
    id: "Jt8If8Dgcl",
    description: "Note at the end of an alternative page. {date} is the review date",
  },
  correctionLink: {
    defaultMessage: "Spotted something out of date? Tell us.",
    id: "ksCtALq3sk",
    description: "Link asking readers to report outdated claims on an alternative page",
  },
  faqHeading: {
    defaultMessage: "Switching from {competitor}: questions",
    id: "LI7o47sRYy",
    description: "FAQ heading on an alternative page. {competitor} is the product",
  },
  faqSubheading: {
    defaultMessage:
      "What teams ask before moving from {competitor}. Can't find yours? Book a demo and ask us directly.",
    id: "b1TmjF1LsJ",
    description: "FAQ subheading on an alternative page. {competitor} is the product",
  },
  otherEyebrow: {
    defaultMessage: "Other alternatives",
    id: "eKa3nsjO9g",
    description: "Eyebrow for links to other alternative pages",
  },
  otherTitle: {
    defaultMessage: "Weighing up more than one platform?",
    id: "Kr9t8MEYEc",
    description: "Heading for links to other alternative pages",
  },
  otherCardLink: {
    defaultMessage: "{competitor} alternative",
    id: "Mf0341dIQk",
    description: "Link text on a card pointing to another alternative page",
  },
  indexEyebrow: {
    defaultMessage: "Alternatives",
    id: "4j1qPG4Mw0",
    description: "Eyebrow above the alternatives index headline",
  },
  indexHeadline: {
    defaultMessage: "Switching localisation platforms? Start here.",
    id: "DSz527szlf",
    description: "Headline on the alternatives index page",
  },
  indexBody: {
    defaultMessage:
      "Honest guides for teams leaving Crowdin, Lokalise, Phrase, Smartling or Transifex: why teams switch, what you keep, what you gain, and how the move works week by week.",
    id: "yYbrM5M8BV",
    description: "Intro on the alternatives index page",
  },
  indexPathsEyebrow: {
    defaultMessage: "Two ways to switch",
    id: "RT1mBfxc+N",
    description: "Eyebrow for the switching paths section on the alternatives index",
  },
  indexPathsTitle: {
    defaultMessage: "Start on top of your TMS, or move in a week",
    id: "Atrragpkfc",
    description: "Heading for the switching paths section on the alternatives index",
  },
  indexPathConnectedTitle: {
    defaultMessage: "Run on top, then move",
    id: "9D7XqVNXti",
    description: "Title of the connected switching path on the alternatives index",
  },
  indexPathConnectedBody: {
    defaultMessage:
      "Connect Crowdin, Lokalise or Smartling and your projects show up in Hyperlocalise on day one. Glossaries and memories copy across, from Phrase too, and translators keep working where they are until you're ready.",
    id: "nx/DlcUOJW",
    description: "Body of the connected switching path on the alternatives index",
  },
  indexPathFileTitle: {
    defaultMessage: "Import and go",
    id: "V2/j1wKRCr",
    description: "Title of the file-based switching path on the alternatives index",
  },
  indexPathFileBody: {
    defaultMessage:
      "Coming from Transifex or another tool? Import TMX memories and TBX, CSV or XLSX glossaries, describe your files in i18n.yml, and push them with the CLI. Most teams are syncing in the first week.",
    id: "X96qopKqYq",
    description: "Body of the file-based switching path on the alternatives index",
  },
  indexCardCta: {
    defaultMessage: "Read the guide",
    id: "aAvNuxQ5nu",
    description: "Call to action on a card on the alternatives index",
  },
  indexCtaHeadline: {
    defaultMessage: "Bring your current TMS to the demo",
    id: "/wx2uTq+pc",
    description: "Closing CTA headline on the alternatives index",
  },
  indexCtaBody: {
    defaultMessage:
      "We'll connect or import a real project, copy over your memory and glossary, and show what changes for your next market launch.",
    id: "5KFGFIDy3m",
    description: "Closing CTA body on the alternatives index",
  },
  indexMetaTitle: {
    defaultMessage:
      "Crowdin, Lokalise, Phrase, Smartling and Transifex Alternatives | Hyperlocalise",
    id: "EGBuy3E2gP",
    description: "Meta title for the alternatives index page",
  },
  indexMetaDescription: {
    defaultMessage:
      "Switching localisation platforms? See why teams leave Crowdin, Lokalise, Phrase, Smartling and Transifex, what you keep, and how to move without stopping production.",
    id: "39A3Gl5eRP",
    description: "Meta description for the alternatives index page",
  },
  shortAnswerEyebrow: {
    defaultMessage: "The short answer",
    id: "kpsRzrAc7p",
    description: "Eyebrow for the short answer block under the hero on an alternative page",
  },
  shortAnswerReviewed: {
    defaultMessage: "Last reviewed {date}",
    id: "VT8r1juu4w",
    description: "Date note on the short answer block. {date} is the review date",
  },
  chooseCompetitorTitle: {
    defaultMessage: "Choose {competitor} if",
    id: "LCmKPVoGXs",
    description:
      "Heading for the situations where the other product is the better fit. {competitor} is its name",
  },
  chooseHyperlocaliseTitle: {
    defaultMessage: "Choose Hyperlocalise if",
    id: "PwPva7SsV/",
    description: "Heading for the situations where Hyperlocalise is the better fit",
  },
  proofEyebrow: {
    defaultMessage: "Teams shipping with Hyperlocalise",
    id: "23h4hqtfua",
    description: "Eyebrow above customer logos on an alternative page",
  },
  proofStatTraffic: {
    defaultMessage: "more traffic",
    id: "lYmn+9Wmpg",
    description: "Label under the '21x' customer result on an alternative page",
  },
  proofStatAssistant: {
    defaultMessage: "more AI assistant sessions",
    id: "/DB1faJtU5",
    description: "Label under the '5x' customer result on an alternative page",
  },
  proofCaseStudy: {
    defaultMessage: "Tourfinder \u00b7 Tourism \u00b7 Sydney",
    id: "aIEeFzz2nt",
    description: "Attribution line under the customer quote on an alternative page",
  },
  inlineCtaTitle: {
    defaultMessage: "See it with your own {competitor} project",
    id: "ao/idAyUUF",
    description:
      "Mid-page call to action heading on an alternative page. {competitor} is the product",
  },
  inlineCtaBody: {
    defaultMessage: "A 30-minute demo on your real content, not a slide deck.",
    id: "o6s3/zelfq",
    description: "Mid-page call to action body on an alternative page",
  },
  inlineCtaFileTitle: {
    defaultMessage: "See your {competitor} exports in Hyperlocalise",
    id: "z6zYhTbWCz",
    description: "Mid-page call to action heading when the move from the product is file-based",
  },
  migrationOfferEyebrow: {
    defaultMessage: "Our switching offer",
    id: "oFY3PXzkxy",
    description: "Eyebrow on the migration offer banner on an alternative page",
  },
  migrationOfferTitle: {
    defaultMessage: "We'll do the heavy lifting",
    id: "N/syQVrebu",
    description: "Heading on the migration offer banner on an alternative page",
  },
  migrationOfferBody: {
    defaultMessage:
      "Book a demo and our team moves your translation memory and glossaries for you, sets up your first project, and runs it alongside {competitor} until you're happy. Our goal: your first project live within a week.",
    id: "Os7NESe8aZ",
    description: "Body of the migration offer banner. {competitor} is the product being replaced",
  },
  migrationOfferPoint0: {
    defaultMessage: "Memory and glossaries moved for you",
    id: "N7RNJ3cA5Q",
    description: "Bullet on the migration offer banner",
  },
  migrationOfferPoint1: {
    defaultMessage: "First project set up with you",
    id: "jG8znU9SVH",
    description: "Bullet on the migration offer banner",
  },
  migrationOfferPoint2: {
    defaultMessage: "Run side by side until you're sure",
    id: "CMosNw+1K2",
    description: "Bullet on the migration offer banner",
  },
  pricingExampleEyebrow: {
    defaultMessage: "Worked example",
    id: "WJqDXuEqBw",
    description: "Eyebrow for the pricing worked example on an alternative page",
  },
  pricingExampleTitle: {
    defaultMessage: "The same team on both platforms",
    id: "uJjTEKjDiu",
    description: "Heading for the pricing worked example on an alternative page",
  },
  pricingExampleTeam: {
    defaultMessage: "5 people",
    id: "k1jSmE3iHq",
    description: "Scenario chip in the pricing worked example: team size",
  },
  pricingExampleWords: {
    defaultMessage: "8,000-word app",
    id: "url4zxVyqp",
    description: "Scenario chip in the pricing worked example: project size",
  },
  pricingExampleLanguages: {
    defaultMessage: "10 languages",
    id: "V1DjAnzKLq",
    description: "Scenario chip in the pricing worked example: language count",
  },
  pricingExampleChanges: {
    defaultMessage: "10% changes a month",
    id: "QiVWv+lSwe",
    description: "Scenario chip in the pricing worked example: monthly change rate",
  },
  pricingExampleMonthly: {
    defaultMessage: "words to translate each month",
    id: "V1ZApt1DEI",
    description: "Label under the animated monthly word count in the pricing worked example",
  },
  pricingExampleHyperlocalise: {
    defaultMessage:
      "Starter at $20 a month covers 5 seats and unlimited projects, with $20 of AI credit each month for those 8,000 words. How far the credit goes depends on the model you choose. Growth adds automations, agent runs and unlimited seats when you need them.",
    id: "UGRSzy92lL",
    description: "Hyperlocalise cost in the shared pricing worked example on alternative pages",
  },
  pricingExampleNote: {
    defaultMessage:
      "Figures from each vendor's public pages, reviewed {date}. Your quote will depend on volume, languages and contract terms.",
    id: "EtCBCpS1KH",
    description: "Footnote on the pricing worked example. {date} is the review date",
  },
});
