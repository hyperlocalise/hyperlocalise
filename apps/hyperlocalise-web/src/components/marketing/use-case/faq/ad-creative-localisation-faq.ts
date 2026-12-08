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
import { faqPair } from "./faq-descriptor";
import type { UseCaseFaqDescriptor, UseCaseFaqSectionCopy } from "./use-case-faq-types";

export const adCreativeLocalisationFaqCopy: UseCaseFaqSectionCopy = {
  heading: {
    defaultMessage: "A few things\nyou might ask.",
    id: "adCrFaqHd1",
    description: "FAQ heading on the ad-creative-localisation use case page",
  },
  subheading: {
    defaultMessage: "Image ad and social creative localisation.",
    id: "adCrFaqSub1",
    description: "FAQ subheading on the ad-creative-localisation use case page",
  },
};

export const adCreativeLocalisationFaqItems: UseCaseFaqDescriptor[] = [
  faqPair(
    "Do we need layered design files?",
    "adCrFaqQ001",
    "ad-creative-localisation FAQ about source files",
    "No. Give Iris a finished image, such as a banner, a story or a product shot with copy baked in. It reads the text and redraws the approved copy in the same position, style and layout.",
    "adCrFaqA001",
    "ad-creative-localisation FAQ answer about source files",
  ),
  faqPair(
    "What happens when a translation is longer than the original?",
    "adCrFaqQ002",
    "ad-creative-localisation FAQ about layout",
    "Iris checks every market for text that overflows, missing characters and fonts that don't cover the script, including right-to-left languages, so you fix it before the ad goes live.",
    "adCrFaqA002",
    "ad-creative-localisation FAQ answer about layout",
  ),
  faqPair(
    "Can Spain and Mexico get different copy?",
    "adCrFaqQ003",
    "ad-creative-localisation FAQ about markets",
    "Yes. Iris works with markets, not just languages. es-ES and es-MX get their own vocabulary and tone, and prices, dates and plurals follow each locale's rules.",
    "adCrFaqA003",
    "ad-creative-localisation FAQ answer about markets",
  ),
  faqPair(
    "Will ad copy follow our glossary and guidelines?",
    "adCrFaqQ004",
    "ad-creative-localisation FAQ about brand rules",
    "Yes. The same glossary, translation memory and guidelines you use for your site and product apply to every ad variant.",
    "adCrFaqA004",
    "ad-creative-localisation FAQ answer about brand rules",
  ),
  faqPair(
    "Can we keep our TMS?",
    "adCrFaqQ005",
    "ad-creative-localisation FAQ about keeping the TMS",
    "Yes. Hyperlocalise is a full TMS, or connects to Crowdin, Lokalise, Phrase or Smartling. Ad copy uses the same memory and glossary, so creative isn't a separate silo.",
    "adCrFaqA005",
    "ad-creative-localisation FAQ answer about keeping the TMS",
  ),
  faqPair(
    "How much does it cost?",
    "adCrFaqQ006",
    "ad-creative-localisation FAQ about pricing",
    "The Iris app is free to download for Mac. Generating images uses AI credit, and paid plans include monthly credit starting at $20 a month. The pricing page lists the rate for every model.",
    "adCrFaqA006",
    "ad-creative-localisation FAQ answer about pricing",
  ),
];
