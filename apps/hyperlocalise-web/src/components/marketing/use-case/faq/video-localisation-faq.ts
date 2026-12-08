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

export const videoLocalisationFaqCopy: UseCaseFaqSectionCopy = {
  heading: {
    defaultMessage: "A few things\nyou might ask.",
    id: "vLocFaqHd1",
    description: "FAQ heading on the video-localisation use case page",
  },
  subheading: {
    defaultMessage: "Video localisation and AI dubbing for brand teams.",
    id: "vLocFaqSub1",
    description: "FAQ subheading on the video-localisation use case page",
  },
};

export const videoLocalisationFaqItems: UseCaseFaqDescriptor[] = [
  faqPair(
    "Does Hyperlocalise dub video with lip sync?",
    "vLocFaqQ001",
    "video-localisation FAQ about lip sync",
    "Yes. Iris dubs speech in each market in the speakers' own voices and syncs lip movement where someone speaks on camera. You can also generate a new voiceover in a voice suited to the market or your brand.",
    "vLocFaqA001",
    "video-localisation FAQ answer about lip sync",
  ),
  faqPair(
    "Can it subtitle video as well as dub it?",
    "vLocFaqQ002",
    "video-localisation FAQ about subtitles",
    "Yes. Iris times subtitles like the original and breaks lines where the speaker pauses. When a translated line is too wide for the screen, it splits it instead of shrinking the text.",
    "vLocFaqA002",
    "video-localisation FAQ answer about subtitles",
  ),
  faqPair(
    "What about text burned into the video?",
    "vLocFaqQ003",
    "video-localisation FAQ about on-screen text",
    "Iris reads a finished video's edit and the text burned into its frames, then rebuilds every on-screen word so it can be translated. No project file needed.",
    "vLocFaqA003",
    "video-localisation FAQ answer about on-screen text",
  ),
  faqPair(
    "How do brand names and terms stay right?",
    "vLocFaqQ004",
    "video-localisation FAQ about brand names",
    "Your workspace glossary applies to subtitles, voiceover scripts and on-screen copy. Approved terms are enforced, banned ones blocked, and brand names are spoken the way the glossary spells them out.",
    "vLocFaqA004",
    "video-localisation FAQ answer about brand names",
  ),
  faqPair(
    "Do we have to leave our TMS to localise video?",
    "vLocFaqQ005",
    "video-localisation FAQ about keeping the TMS",
    "No. Hyperlocalise is a full TMS with projects, translation memory, glossaries, review and delivery. If you already use Crowdin, Lokalise, Phrase or Smartling, connect it and keep working there. Video uses the same glossary and memory as your product and site.",
    "vLocFaqA005",
    "video-localisation FAQ answer about keeping the TMS",
  ),
  faqPair(
    "How does it compare with HeyGen, Rask AI or ElevenLabs?",
    "vLocFaqQ006",
    "video-localisation FAQ about alternatives",
    "Those tools focus on the speaker or the voice. Hyperlocalise covers dubbing, lip sync and subtitles, plus on-screen text, image ads, layout checks and sign-off, in the same TMS as everything else. Our compare pages go through each one.",
    "vLocFaqA006",
    "video-localisation FAQ answer about alternatives",
  ),
  faqPair(
    "How much does it cost?",
    "vLocFaqQ007",
    "video-localisation FAQ about pricing",
    "The Iris app is free to download for Mac. Generating video and voice uses AI credit, and paid plans include monthly credit starting at $20 a month. The pricing page lists the rate for every model.",
    "vLocFaqA007",
    "video-localisation FAQ answer about pricing",
  ),
];
