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
  CompareCategoryCopy,
  CompareCompetitorCopy,
  CompareVideoSlug,
} from "@/components/marketing/compare/compare-page-content.copy";
import type {
  CompareCategoryDiscussion,
  CompareCompetitorDiscussion,
} from "@/components/marketing/compare/compare-page-discussion.copy";
import type { CompareCell } from "@/components/marketing/compare/compare-page-rows.copy";

/**
 * Video translation and AI dubbing comparisons (HeyGen, Rask, ElevenLabs, Papercup).
 * These buyers compare Iris, the Hyperlocalise desktop app, so the rows describe
 * video, voice and creative work instead of the TMS rows used on other pages.
 * Competitor cells describe what their public pages listed when reviewed on
 * COMPARE_VIDEO_REVIEWED_ON. "Not listed" means we did not find it, not that it
 * can't be done.
 */

/** When the claims about video and dubbing tools were last checked. */
export const COMPARE_VIDEO_REVIEWED_ON = "2026-12-08";

/**
 * Rows only used on video pages. Video pages also reuse `fullTms`, `worksOnTop`, `guidelines`,
 * `policyChecks` and `auditTrail`: video work lands in the same TMS as everything else.
 */
export type CompareVideoOnlyRowKey =
  | "subtitles"
  | "voiceDubbing"
  | "lipSync"
  | "glossaryInScripts"
  | "pronunciation"
  | "onScreenText"
  | "imageAds"
  | "marketVariants"
  | "layoutChecks"
  | "localeApproval";

export type CompareVideoRowKey =
  | CompareVideoOnlyRowKey
  | "fullTms"
  | "worksOnTop"
  | "guidelines"
  | "policyChecks"
  | "auditTrail";

export const COMPARE_VIDEO_PILLAR_ROWS = {
  language: [
    "subtitles",
    "voiceDubbing",
    "lipSync",
    "glossaryInScripts",
    "pronunciation",
    "fullTms",
    "worksOnTop",
  ],
  culture: ["onScreenText", "imageAds", "marketVariants", "layoutChecks", "guidelines"],
  regulation: ["policyChecks", "localeApproval", "auditTrail"],
} as const satisfies Record<"language" | "culture" | "regulation", readonly CompareVideoRowKey[]>;

/** Row labels and the Hyperlocalise column for video-only rows. */
export const compareVideoRowCopy: Record<
  CompareVideoOnlyRowKey,
  { label: MessageDescriptor; hyperlocalise: MessageDescriptor }
> = {
  subtitles: {
    label: defineMessage({
      defaultMessage: "Subtitles timed to speech",
      id: "Qp1xZU/TVb",
      description: "Compare table row label under Language, on video pages",
    }),
    hyperlocalise: defineMessage({
      defaultMessage:
        "Subtitles are timed like the original and break where the speaker pauses. Lines too wide for the screen are split, not shrunk.",
      id: "gxKI+AoFEF",
      description: "Compare table Hyperlocalise cell for timed subtitles",
    }),
  },
  voiceDubbing: {
    label: defineMessage({
      defaultMessage: "Dubbing in the speaker's own voice",
      id: "kxEIjQ5a8j",
      description: "Compare table row label under Language, on video pages",
    }),
    hyperlocalise: defineMessage({
      defaultMessage:
        "Iris dubs speech in each market in the speakers' own voices, or reads a new voiceover in a voice suited to the market or your brand.",
      id: "6HCLyAv7RQ",
      description: "Compare table Hyperlocalise cell for dubbing in the speaker's voice",
    }),
  },
  lipSync: {
    label: defineMessage({
      defaultMessage: "Lip sync",
      id: "0/IQHS/zp2",
      description: "Compare table row label under Language, on video pages",
    }),
    hyperlocalise: defineMessage({
      defaultMessage: "Syncs lip movement where someone speaks on camera.",
      id: "ehCsbmzrTE",
      description: "Compare table Hyperlocalise cell for lip sync",
    }),
  },
  glossaryInScripts: {
    label: defineMessage({
      defaultMessage: "Glossary and translation memory in every script",
      id: "z3o1PoVNbL",
      description: "Compare table row label under Language, on video pages",
    }),
    hyperlocalise: defineMessage({
      defaultMessage:
        "Approved terms are enforced and banned ones blocked in subtitles, voiceover scripts and on-screen copy. Copy you've approved before is reused.",
      id: "NyHUe19Hg9",
      description: "Compare table Hyperlocalise cell for glossary and memory in scripts",
    }),
  },
  pronunciation: {
    label: defineMessage({
      defaultMessage: "Brand names said the right way",
      id: "+RuGOVVmaf",
      description: "Compare table row label under Language, on video pages",
    }),
    hyperlocalise: defineMessage({
      defaultMessage:
        "Brand and product names are spoken the way your glossary spells them out. Fix a name once, not in every script.",
      id: "dFjAWBMZWz",
      description: "Compare table Hyperlocalise cell for pronouncing brand names",
    }),
  },
  onScreenText: {
    label: defineMessage({
      defaultMessage: "Text burned into the video",
      id: "E/3WJafqdj",
      description: "Compare table row label under Culture, on video pages",
    }),
    hyperlocalise: defineMessage({
      defaultMessage:
        "Iris reads a finished video's edit and the text burned into its frames, then rebuilds every on-screen word so it can be translated.",
      id: "LIIIdZ9JaP",
      description: "Compare table Hyperlocalise cell for on-screen text in video",
    }),
  },
  imageAds: {
    label: defineMessage({
      defaultMessage: "Image ads and social creatives",
      id: "ngmUE/FeQ+",
      description: "Compare table row label under Culture, on video pages",
    }),
    hyperlocalise: defineMessage({
      defaultMessage:
        "Rewrites the copy inside banners, social ads and product shots in the same position and style. No layered file needed.",
      id: "85qfOah7Vg",
      description: "Compare table Hyperlocalise cell for image ads and social creatives",
    }),
  },
  marketVariants: {
    label: defineMessage({
      defaultMessage: "Markets, not just languages",
      id: "6qwUcd11HU",
      description: "Compare table row label under Culture, on video pages",
    }),
    hyperlocalise: defineMessage({
      defaultMessage:
        "Spanish for Spain and for Mexico are separate markets, with their own vocabulary and tone. Prices, dates and plurals follow each locale's rules.",
      id: "qaMxsd5DuW",
      description: "Compare table Hyperlocalise cell for market variants",
    }),
  },
  layoutChecks: {
    label: defineMessage({
      defaultMessage: "Layout and font checks for each market",
      id: "aiO1R1BhW+",
      description: "Compare table row label under Culture, on video pages",
    }),
    hyperlocalise: defineMessage({
      defaultMessage:
        "Flags text that overflows, captions that spill off screen, missing characters and fonts that don't cover the script.",
      id: "qUpoBetiWH",
      description: "Compare table Hyperlocalise cell for layout and font checks",
    }),
  },
  localeApproval: {
    label: defineMessage({
      defaultMessage: "Sign-off for each market before export",
      id: "nInVK0EMl+",
      description: "Compare table row label under Regulation, on video pages",
    }),
    hyperlocalise: defineMessage({
      defaultMessage:
        "Shows the frames with the most copy so a person approves each locale before export. Approved copy is remembered for next time.",
      id: "8C//FsnW8d",
      description: "Compare table Hyperlocalise cell for sign-off before export",
    }),
  },
};

function cell(support: CompareCell["support"], note: MessageDescriptor): CompareCell {
  return { support, note };
}

export const compareVideoCompetitorCells: Record<
  CompareVideoSlug,
  Record<CompareVideoRowKey, CompareCell>
> = {
  heygen: {
    subtitles: cell(
      "yes",
      defineMessage({
        defaultMessage: "Translated captions alongside the dubbed video.",
        id: "8m6w0PyKs7",
        description: "Compare table HeyGen cell for timed subtitles",
      }),
    ),
    voiceDubbing: cell(
      "yes",
      defineMessage({
        defaultMessage: "Video translation in the speaker's cloned voice, or audio-only dubbing.",
        id: "sbaJ5zCrWE",
        description: "Compare table HeyGen cell for dubbing in the speaker's voice",
      }),
    ),
    lipSync: cell(
      "yes",
      defineMessage({
        defaultMessage: "Lip sync for speakers on camera, switchable per job.",
        id: "OPWvf+i0ah",
        description: "Compare table HeyGen cell for lip sync",
      }),
    ),
    glossaryInScripts: cell(
      "partial",
      defineMessage({
        defaultMessage:
          "A brand glossary keeps terms untranslated or forces a translation. No translation memory listed.",
        id: "vyaPMmQqU1",
        description: "Compare table HeyGen cell for glossary and memory in scripts",
      }),
    ),
    pronunciation: cell(
      "yes",
      defineMessage({
        defaultMessage: "The brand glossary includes pronunciation rules.",
        id: "4QQ7tIK5F1",
        description: "Compare table HeyGen cell for pronouncing brand names",
      }),
    ),
    fullTms: cell(
      "no",
      defineMessage({
        defaultMessage: "A video tool. No translation projects, memory or review workflow.",
        id: "VZd26xaq1w",
        description: "Compare table HeyGen cell for full translation management",
      }),
    ),
    worksOnTop: cell(
      "no",
      defineMessage({
        defaultMessage: "No translation management integrations listed.",
        id: "b7BYiXgwyP",
        description: "Compare table HeyGen cell for working with an existing TMS",
      }),
    ),
    onScreenText: cell(
      "no",
      defineMessage({
        defaultMessage: "Not listed for video translation.",
        id: "L9k4eHYJYM",
        description: "Compare table HeyGen cell for on-screen text in video",
      }),
    ),
    imageAds: cell(
      "no",
      defineMessage({
        defaultMessage: "Not listed.",
        id: "g6MGL2n7Pv",
        description: "Compare table HeyGen cell for image ads and social creatives",
      }),
    ),
    marketVariants: cell(
      "partial",
      defineMessage({
        defaultMessage: "Regional dialects for many languages.",
        id: "HpWuYIzCu4",
        description: "Compare table HeyGen cell for market variants",
      }),
    ),
    layoutChecks: cell(
      "no",
      defineMessage({
        defaultMessage: "Not listed.",
        id: "bGJ9F3n+Jm",
        description: "Compare table HeyGen cell for layout and font checks",
      }),
    ),
    guidelines: cell(
      "partial",
      defineMessage({
        defaultMessage: "Glossary rules per language. No checks against brand documents listed.",
        id: "2uj4hIrue+",
        description: "Compare table HeyGen cell for guidelines from existing docs",
      }),
    ),
    policyChecks: cell(
      "no",
      defineMessage({
        defaultMessage: "Not listed.",
        id: "hA1FMLMVI9",
        description: "Compare table HeyGen cell for checks against your own policies",
      }),
    ),
    localeApproval: cell(
      "partial",
      defineMessage({
        defaultMessage: "Proofread and edit the translated script before the final render.",
        id: "0GRaax1971",
        description: "Compare table HeyGen cell for sign-off before export",
      }),
    ),
    auditTrail: cell(
      "no",
      defineMessage({
        defaultMessage: "Not listed.",
        id: "0Vu3db4Jj8",
        description: "Compare table HeyGen cell for audit trail",
      }),
    ),
  },
  rask: {
    subtitles: cell(
      "yes",
      defineMessage({
        defaultMessage: "Transcribes, translates and exports subtitles.",
        id: "auNcaYVfZC",
        description: "Compare table Rask cell for timed subtitles",
      }),
    ),
    voiceDubbing: cell(
      "yes",
      defineMessage({
        defaultMessage: "Dubbing in more than 130 languages, with voice cloning in a smaller set.",
        id: "a9ISphep/T",
        description: "Compare table Rask cell for dubbing in the speaker's voice",
      }),
    ),
    lipSync: cell(
      "yes",
      defineMessage({
        defaultMessage: "Standard and enhanced lip sync, billed as extra minutes.",
        id: "0Rkzy3mnYW",
        description: "Compare table Rask cell for lip sync",
      }),
    ),
    glossaryInScripts: cell(
      "partial",
      defineMessage({
        defaultMessage:
          "Edit the transcript and translation before dubbing. No shared glossary or memory across projects listed.",
        id: "8mZgtXxTzh",
        description: "Compare table Rask cell for glossary and memory in scripts",
      }),
    ),
    pronunciation: cell(
      "partial",
      defineMessage({
        defaultMessage: "Fix names by editing each script.",
        id: "NCBl2WuNTF",
        description: "Compare table Rask cell for pronouncing brand names",
      }),
    ),
    fullTms: cell(
      "no",
      defineMessage({
        defaultMessage: "A video tool. No translation projects, memory or review workflow.",
        id: "AoRVrYClcv",
        description: "Compare table Rask cell for full translation management",
      }),
    ),
    worksOnTop: cell(
      "no",
      defineMessage({
        defaultMessage: "No translation management integrations listed.",
        id: "6RTeknjXuO",
        description: "Compare table Rask cell for working with an existing TMS",
      }),
    ),
    onScreenText: cell(
      "no",
      defineMessage({
        defaultMessage: "Not listed.",
        id: "3SS0h7GMT+",
        description: "Compare table Rask cell for on-screen text in video",
      }),
    ),
    imageAds: cell(
      "no",
      defineMessage({
        defaultMessage: "Not listed.",
        id: "MA2itYAdmp",
        description: "Compare table Rask cell for image ads and social creatives",
      }),
    ),
    marketVariants: cell(
      "partial",
      defineMessage({
        defaultMessage: "Many languages, with some regional variants.",
        id: "3IZ/M0Ia6e",
        description: "Compare table Rask cell for market variants",
      }),
    ),
    layoutChecks: cell(
      "no",
      defineMessage({
        defaultMessage: "Not listed.",
        id: "eiZU4YsatH",
        description: "Compare table Rask cell for layout and font checks",
      }),
    ),
    guidelines: cell(
      "no",
      defineMessage({
        defaultMessage: "Not listed.",
        id: "pRKcLGryvK",
        description: "Compare table Rask cell for guidelines from existing docs",
      }),
    ),
    policyChecks: cell(
      "no",
      defineMessage({
        defaultMessage: "Not listed.",
        id: "L8AvQb92pR",
        description: "Compare table Rask cell for checks against your own policies",
      }),
    ),
    localeApproval: cell(
      "partial",
      defineMessage({
        defaultMessage: "Review each dub in the built-in editor before you download it.",
        id: "JKfU6ZVFqv",
        description: "Compare table Rask cell for sign-off before export",
      }),
    ),
    auditTrail: cell(
      "no",
      defineMessage({
        defaultMessage: "Not listed.",
        id: "OmQnBg5VLD",
        description: "Compare table Rask cell for audit trail",
      }),
    ),
  },
  elevenlabs: {
    subtitles: cell(
      "partial",
      defineMessage({
        defaultMessage:
          "Dubbing Studio exports SRT subtitles. The newer automatic dubbing model doesn't list them.",
        id: "vcjngC1kbN",
        description: "Compare table ElevenLabs cell for timed subtitles",
      }),
    ),
    voiceDubbing: cell(
      "yes",
      defineMessage({
        defaultMessage:
          "Automatic dubbing that keeps each speaker's voice, emotion and timing, across many languages.",
        id: "XQ5IybX+fA",
        description: "Compare table ElevenLabs cell for dubbing in the speaker's voice",
      }),
    ),
    lipSync: cell(
      "no",
      defineMessage({
        defaultMessage: "Dubs the audio. Its docs say dubbing doesn't include lip sync.",
        id: "RpWARpSiWs",
        description: "Compare table ElevenLabs cell for lip sync",
      }),
    ),
    glossaryInScripts: cell(
      "no",
      defineMessage({
        defaultMessage: "Not listed for dubbing.",
        id: "RUY6dz8inN",
        description: "Compare table ElevenLabs cell for glossary and memory in scripts",
      }),
    ),
    pronunciation: cell(
      "partial",
      defineMessage({
        defaultMessage: "Pronunciation dictionaries for text to speech. Not listed for dubbing.",
        id: "pj8WtutR6+",
        description: "Compare table ElevenLabs cell for pronouncing brand names",
      }),
    ),
    fullTms: cell(
      "no",
      defineMessage({
        defaultMessage: "A voice platform. No translation projects, memory or review workflow.",
        id: "aHWrNJhmWA",
        description: "Compare table ElevenLabs cell for full translation management",
      }),
    ),
    worksOnTop: cell(
      "no",
      defineMessage({
        defaultMessage: "No translation management integrations listed.",
        id: "/fNepF9JVY",
        description: "Compare table ElevenLabs cell for working with an existing TMS",
      }),
    ),
    onScreenText: cell(
      "no",
      defineMessage({
        defaultMessage: "Audio only.",
        id: "83n46IKDJ/",
        description: "Compare table ElevenLabs cell for on-screen text in video",
      }),
    ),
    imageAds: cell(
      "no",
      defineMessage({
        defaultMessage: "Not listed.",
        id: "sT/U7hNHCF",
        description: "Compare table ElevenLabs cell for image ads and social creatives",
      }),
    ),
    marketVariants: cell(
      "partial",
      defineMessage({
        defaultMessage: "Dialects such as Mexican Spanish on its newer dubbing model.",
        id: "3GXtynZ7CT",
        description: "Compare table ElevenLabs cell for market variants",
      }),
    ),
    layoutChecks: cell(
      "no",
      defineMessage({
        defaultMessage: "Not listed.",
        id: "zjcSNb/Qh9",
        description: "Compare table ElevenLabs cell for layout and font checks",
      }),
    ),
    guidelines: cell(
      "no",
      defineMessage({
        defaultMessage: "Not listed.",
        id: "FJUgl1aYCh",
        description: "Compare table ElevenLabs cell for guidelines from existing docs",
      }),
    ),
    policyChecks: cell(
      "no",
      defineMessage({
        defaultMessage: "Not listed.",
        id: "v6ysCS8zjg",
        description: "Compare table ElevenLabs cell for checks against your own policies",
      }),
    ),
    localeApproval: cell(
      "partial",
      defineMessage({
        defaultMessage:
          "Dubbing Studio edits transcripts, timing and clips, but its docs say it's in maintenance mode. On the newer model, editing is an Enterprise API feature.",
        id: "PQxesQZh6i",
        description: "Compare table ElevenLabs cell for sign-off before export",
      }),
    ),
    auditTrail: cell(
      "no",
      defineMessage({
        defaultMessage: "Not listed.",
        id: "EDGN3VN2w1",
        description: "Compare table ElevenLabs cell for audit trail",
      }),
    ),
  },
  papercup: {
    subtitles: cell(
      "no",
      defineMessage({
        defaultMessage: "Not listed for the dubbing product.",
        id: "3bR3Nac+L5",
        description: "Compare table Papercup cell for timed subtitles",
      }),
    ),
    voiceDubbing: cell(
      "partial",
      defineMessage({
        defaultMessage: "Expressive AI voices checked by people. Now sold as part of RWS.",
        id: "5HqYbUyfxp",
        description: "Compare table Papercup cell for dubbing in the speaker's voice",
      }),
    ),
    lipSync: cell(
      "no",
      defineMessage({
        defaultMessage: "Not listed.",
        id: "vM1iIz8Scc",
        description: "Compare table Papercup cell for lip sync",
      }),
    ),
    glossaryInScripts: cell(
      "partial",
      defineMessage({
        defaultMessage: "Human translators check scripts. No self-serve glossary listed.",
        id: "l9Q4d/ajHx",
        description: "Compare table Papercup cell for glossary and memory in scripts",
      }),
    ),
    pronunciation: cell(
      "partial",
      defineMessage({
        defaultMessage: "People review the dub before delivery.",
        id: "aTJFO+onDh",
        description: "Compare table Papercup cell for pronouncing brand names",
      }),
    ),
    fullTms: cell(
      "partial",
      defineMessage({
        defaultMessage:
          "RWS, which now owns the technology, sells its own translation software and services separately.",
        id: "cBCMDxrKQV",
        description: "Compare table Papercup cell for full translation management",
      }),
    ),
    worksOnTop: cell(
      "no",
      defineMessage({
        defaultMessage: "Not listed.",
        id: "UZKy9SGQg/",
        description: "Compare table Papercup cell for working with an existing TMS",
      }),
    ),
    onScreenText: cell(
      "no",
      defineMessage({
        defaultMessage: "Not listed.",
        id: "0qwXUyzqIi",
        description: "Compare table Papercup cell for on-screen text in video",
      }),
    ),
    imageAds: cell(
      "no",
      defineMessage({
        defaultMessage: "Not listed.",
        id: "IvZMVXCEcR",
        description: "Compare table Papercup cell for image ads and social creatives",
      }),
    ),
    marketVariants: cell(
      "no",
      defineMessage({
        defaultMessage: "Not listed.",
        id: "zH1s9nhqEK",
        description: "Compare table Papercup cell for market variants",
      }),
    ),
    layoutChecks: cell(
      "no",
      defineMessage({
        defaultMessage: "Audio only.",
        id: "EqYTZOk7Mn",
        description: "Compare table Papercup cell for layout and font checks",
      }),
    ),
    guidelines: cell(
      "no",
      defineMessage({
        defaultMessage: "Not listed.",
        id: "juST/1vDbz",
        description: "Compare table Papercup cell for guidelines from existing docs",
      }),
    ),
    policyChecks: cell(
      "no",
      defineMessage({
        defaultMessage: "Not listed.",
        id: "a4A3LAMLGN",
        description: "Compare table Papercup cell for checks against your own policies",
      }),
    ),
    localeApproval: cell(
      "partial",
      defineMessage({
        defaultMessage: "Human experts check each dub before it's delivered to you.",
        id: "CYrwzcxpo/",
        description: "Compare table Papercup cell for sign-off before export",
      }),
    ),
    auditTrail: cell(
      "no",
      defineMessage({
        defaultMessage: "Not listed.",
        id: "QqVle6bVTO",
        description: "Compare table Papercup cell for audit trail",
      }),
    ),
  },
};

/** Asked on every video page: video lands in your TMS, not a separate silo. */
const videoTmsFaq = {
  question: defineMessage({
    defaultMessage: "Do we have to give up our TMS to localise video?",
    id: "VOzLmsxnNs",
    description: "Compare page FAQ question on video and dubbing pages",
  }),
  answer: defineMessage({
    defaultMessage:
      "No. Hyperlocalise is a full TMS with projects, translation memory, glossaries, review and delivery. If you already use Crowdin, Lokalise, Phrase or Smartling, connect it and keep working there. Video, images and voice use the same glossary and memory as your product and site.",
    id: "cwLK/Z6ov7",
    description: "Compare page FAQ answer on video and dubbing pages",
  }),
};

export const compareVideoCompetitorCopy: Record<CompareVideoSlug, CompareCompetitorCopy> = {
  heygen: {
    cardSummary: defineMessage({
      defaultMessage:
        "HeyGen makes and translates avatar and talking-head video. Hyperlocalise localises the whole campaign around it, on your glossary.",
      id: "r3CBGAGcWR",
      description: "Compare index card summary for Hyperlocalise vs HeyGen",
    }),
    shortAnswer: [
      defineMessage({
        defaultMessage:
          "HeyGen is an AI video platform. It creates videos with AI avatars and translates existing videos into other languages in the speaker's cloned voice, with lip sync and a brand glossary for terms and pronunciation.",
        id: "5LDreXH2HE",
        description: "Compare page short answer paragraph for Hyperlocalise vs HeyGen",
      }),
      defineMessage({
        defaultMessage:
          "Hyperlocalise localises every asset in a campaign, not only talking heads. Iris subtitles and dubs video with lip sync, rebuilds text burned into the frames, rewrites image ads and checks each market's layout. Your glossary, translation memory and guidelines apply to all of it. It's a full TMS, or it runs on top of Crowdin, Lokalise, Phrase or Smartling, so video sits with the rest of your localisation instead of in a separate tool.",
        id: "wmmhkJyfQa",
        description: "Compare page short answer paragraph for Hyperlocalise vs HeyGen",
      }),
    ],
    chooseCompetitor: [
      defineMessage({
        defaultMessage: "You want to make new videos with AI avatars.",
        id: "gP88XxY61R",
        description: "Compare page bullet: when HeyGen on its own is the better fit",
      }),
      defineMessage({
        defaultMessage:
          "You mainly translate talking-head videos, with little on-screen text or other creative.",
        id: "8EOXSeNLPf",
        description: "Compare page bullet: when HeyGen on its own is the better fit",
      }),
    ],
    faqs: [
      {
        question: defineMessage({
          defaultMessage: "Is Hyperlocalise a HeyGen alternative for video translation?",
          id: "Xq/mJjcUb7",
          description: "Compare page FAQ question for Hyperlocalise vs HeyGen",
        }),
        answer: defineMessage({
          defaultMessage:
            "For localising existing video, yes. Iris subtitles and dubs video in the speakers' own voices with lip sync, and also translates the text burned into the frames. HeyGen is the stronger choice for making new videos with AI avatars.",
          id: "OIn63vuifc",
          description: "Compare page FAQ answer for Hyperlocalise vs HeyGen",
        }),
      },
      {
        question: defineMessage({
          defaultMessage: "Can Hyperlocalise localise the ads and banners in the same campaign?",
          id: "ZOo8yqd7/B",
          description: "Compare page FAQ question for Hyperlocalise vs HeyGen",
        }),
        answer: defineMessage({
          defaultMessage:
            "Yes. Iris rewrites the copy inside banners, social ads and product shots, and checks each market for text that overflows or fonts that don't cover the script.",
          id: "gCFYeTof0p",
          description: "Compare page FAQ answer for Hyperlocalise vs HeyGen",
        }),
      },
      videoTmsFaq,
    ],
  },
  rask: {
    cardSummary: defineMessage({
      defaultMessage:
        "Rask dubs and subtitles video at volume. Hyperlocalise localises video, images and copy for each market on your glossary.",
      id: "WY1BphdOsA",
      description: "Compare index card summary for Hyperlocalise vs Rask",
    }),
    shortAnswer: [
      defineMessage({
        defaultMessage:
          "Rask AI is a video localisation tool for creators and teams. It transcribes, translates, subtitles and dubs video in more than 130 languages, with voice cloning, lip sync and an editor for the transcript.",
        id: "cV+qKIyq2R",
        description: "Compare page short answer paragraph for Hyperlocalise vs Rask",
      }),
      defineMessage({
        defaultMessage:
          "Hyperlocalise covers the same video work through Iris and adds what brand teams need around it: one glossary and translation memory for every script, text burned into the video, image ads, layout checks per market, and sign-off before export. It's a full TMS, or it runs on top of Crowdin, Lokalise, Phrase or Smartling, so video sits with the rest of your localisation instead of in a separate tool.",
        id: "OWs6Ihxhav",
        description: "Compare page short answer paragraph for Hyperlocalise vs Rask",
      }),
    ],
    chooseCompetitor: [
      defineMessage({
        defaultMessage:
          "You publish a lot of video, such as a YouTube channel, and need many languages fast.",
        id: "MAv99sy78B",
        description: "Compare page bullet: when Rask on its own is the better fit",
      }),
      defineMessage({
        defaultMessage: "Brand terms and approvals are light, and video is your only content type.",
        id: "lOZJ4Djo7T",
        description: "Compare page bullet: when Rask on its own is the better fit",
      }),
    ],
    faqs: [
      {
        question: defineMessage({
          defaultMessage: "Is Hyperlocalise a Rask AI alternative?",
          id: "U0l0ZMcoLF",
          description: "Compare page FAQ question for Hyperlocalise vs Rask",
        }),
        answer: defineMessage({
          defaultMessage:
            "For brand and marketing video, yes. Iris subtitles and dubs video with lip sync, keeps names and terms the way your glossary sets them, and handles the images and on-screen text in the same campaign.",
          id: "KZGNl24qqC",
          description: "Compare page FAQ answer for Hyperlocalise vs Rask",
        }),
      },
      {
        question: defineMessage({
          defaultMessage: "How do brand terms stay consistent across videos?",
          id: "A8l+e8CDhR",
          description: "Compare page FAQ question for Hyperlocalise vs Rask",
        }),
        answer: defineMessage({
          defaultMessage:
            "Your workspace glossary and translation memory apply to every subtitle, voiceover script and on-screen line, so a term fixed once stays fixed in the next video.",
          id: "tfEQ1jMSBr",
          description: "Compare page FAQ answer for Hyperlocalise vs Rask",
        }),
      },
      videoTmsFaq,
    ],
  },
  elevenlabs: {
    cardSummary: defineMessage({
      defaultMessage:
        "ElevenLabs is a voice platform with AI dubbing. Hyperlocalise localises the picture, captions and copy around the voice.",
      id: "+lvQrVaIUr",
      description: "Compare index card summary for Hyperlocalise vs ElevenLabs",
    }),
    shortAnswer: [
      defineMessage({
        defaultMessage:
          "ElevenLabs is a voice AI platform. Its dubbing translates speech while keeping each speaker's voice, emotion and timing, and its API lets developers dub at scale. It works on the audio track.",
        id: "1xA65gsDws",
        description: "Compare page short answer paragraph for Hyperlocalise vs ElevenLabs",
      }),
      defineMessage({
        defaultMessage:
          "Hyperlocalise localises the whole asset. Iris dubs in the speakers' own voices with lip sync, times subtitles, rebuilds text burned into the frames and checks each market's layout. Your glossary decides how names are spoken and which terms are allowed, in the same TMS as your app and site, or on top of the one you already use.",
        id: "6XY7CKq2F6",
        description: "Compare page short answer paragraph for Hyperlocalise vs ElevenLabs",
      }),
    ],
    chooseCompetitor: [
      defineMessage({
        defaultMessage: "You need audio only, such as podcasts, audiobooks or voice tracks.",
        id: "jjj3YafK7H",
        description: "Compare page bullet: when ElevenLabs on its own is the better fit",
      }),
      defineMessage({
        defaultMessage:
          "Your developers are building dubbing into your own product through an API.",
        id: "V8SX3Y6xcn",
        description: "Compare page bullet: when ElevenLabs on its own is the better fit",
      }),
    ],
    faqs: [
      {
        question: defineMessage({
          defaultMessage: "Is Hyperlocalise an ElevenLabs Dubbing alternative?",
          id: "L0EHYHGjyH",
          description: "Compare page FAQ question for Hyperlocalise vs ElevenLabs",
        }),
        answer: defineMessage({
          defaultMessage:
            "For video, yes. Iris dubs speech in the speakers' own voices, and also syncs lips, times subtitles and translates on-screen text. For audio-only work or a dubbing API inside your product, ElevenLabs is a strong choice.",
          id: "eCy39bSrPe",
          description: "Compare page FAQ answer for Hyperlocalise vs ElevenLabs",
        }),
      },
      {
        question: defineMessage({
          defaultMessage: "How does Hyperlocalise handle brand names in a dub?",
          id: "r4q7IO8whg",
          description: "Compare page FAQ question for Hyperlocalise vs ElevenLabs",
        }),
        answer: defineMessage({
          defaultMessage:
            "Brand and product names are spoken the way your glossary spells them out, so you fix a mispronounced name once instead of in every script.",
          id: "8tyi02TzAz",
          description: "Compare page FAQ answer for Hyperlocalise vs ElevenLabs",
        }),
      },
      videoTmsFaq,
    ],
  },
  papercup: {
    cardSummary: defineMessage({
      defaultMessage:
        "Papercup's dubbing is now part of RWS. Hyperlocalise is a self-serve way to dub, subtitle and localise creative.",
      id: "6SpaQxZubO",
      description: "Compare index card summary for Hyperlocalise vs Papercup",
    }),
    shortAnswer: [
      defineMessage({
        defaultMessage:
          "Papercup built AI dubbing with expressive voices and human translators checking the result, used by media companies and video publishers. In June 2025 RWS acquired the technology, and it's now offered as part of RWS's dubbing services.",
        id: "CXPtjrCutI",
        description: "Compare page short answer paragraph for Hyperlocalise vs Papercup",
      }),
      defineMessage({
        defaultMessage:
          "Hyperlocalise is software your own team runs. Iris dubs video in the speakers' own voices with lip sync, times subtitles, translates on-screen text and image ads, and checks each market's layout, all on your glossary. Your reviewers sign off each market before export, in a full TMS or on top of the one you already use.",
        id: "wBjdN5R8Yg",
        description: "Compare page short answer paragraph for Hyperlocalise vs Papercup",
      }),
    ],
    chooseCompetitor: [
      defineMessage({
        defaultMessage:
          "You want a managed service where experts handle and check every dub for you.",
        id: "bMtHGhUuuC",
        description: "Compare page bullet: when Papercup on its own is the better fit",
      }),
      defineMessage({
        defaultMessage: "You already buy translation services from RWS and want one supplier.",
        id: "WwBU2lpsC7",
        description: "Compare page bullet: when Papercup on its own is the better fit",
      }),
    ],
    faqs: [
      {
        question: defineMessage({
          defaultMessage: "Is Papercup still available?",
          id: "iWyoATmZpV",
          description: "Compare page FAQ question for Hyperlocalise vs Papercup",
        }),
        answer: defineMessage({
          defaultMessage:
            "RWS acquired Papercup's dubbing technology in June 2025 and offers it as part of its own AI dubbing services. Contact RWS for current plans.",
          id: "41If2gRUbK",
          description: "Compare page FAQ answer for Hyperlocalise vs Papercup",
        }),
      },
      {
        question: defineMessage({
          defaultMessage: "What's a self-serve alternative to Papercup?",
          id: "77uxAVKr9j",
          description: "Compare page FAQ question for Hyperlocalise vs Papercup",
        }),
        answer: defineMessage({
          defaultMessage:
            "Iris, the Hyperlocalise desktop app, lets your own team subtitle and dub video, translate on-screen text and image ads, and approve each market, using your glossary and translation memory.",
          id: "ZvluYFvnn0",
          description: "Compare page FAQ answer for Hyperlocalise vs Papercup",
        }),
      },
      videoTmsFaq,
    ],
  },
};

export const compareVideoCompetitorDiscussion: Record<
  CompareVideoSlug,
  CompareCompetitorDiscussion
> = {
  heygen: {
    bestFor: defineMessage({
      defaultMessage:
        "Teams that want to make new videos with AI avatars, or translate talking-head videos quickly.",
      id: "8XRuQKWsr6",
      description: "Compare page best for line describing who HeyGen suits",
    }),
    pillars: {
      language: {
        competitor: defineMessage({
          defaultMessage:
            "HeyGen translates video into many languages in the speaker's cloned voice, with lip sync for faces on camera and an audio-only option for off-screen speakers. A brand glossary keeps terms untranslated, forces translations and sets pronunciation.",
          id: "IreTmJO2L0",
          description: "Compare page discussion of how HeyGen handles language",
        }),
        hyperlocalise: defineMessage({
          defaultMessage:
            "Iris dubs in the speakers' own voices with lip sync and times subtitles to speech. Every script follows your glossary and translation memory, brand names are spoken the way the glossary spells them, and it all lives in a full TMS, or on top of Crowdin, Lokalise, Phrase or Smartling.",
          id: "X/Tn8qCFyJ",
          description:
            "Compare page discussion of how Hyperlocalise handles language, on video pages",
        }),
        takeaway: defineMessage({
          defaultMessage:
            "HeyGen handles the voice and face well. Hyperlocalise does that too, and keeps every script in the same TMS as the rest of your localisation.",
          id: "7W3e1F0bfA",
          description: "Compare page takeaway for the language section on the HeyGen page",
        }),
      },
      culture: {
        competitor: defineMessage({
          defaultMessage:
            "HeyGen offers regional dialects for many languages and is built around the speaker. Text burned into the video, image ads and layout checks per market aren't listed on its video translation pages.",
          id: "0b67qNXkKh",
          description: "Compare page discussion of how HeyGen handles culture",
        }),
        hyperlocalise: defineMessage({
          defaultMessage:
            "Iris rebuilds text burned into the frames, rewrites image ads in the same campaign, treats es-ES and es-MX as separate markets, checks each market for overflow and missing fonts, and checks copy against your brand guidelines.",
          id: "n+6nbVoJiw",
          description:
            "Compare page discussion of how Hyperlocalise handles culture, on video pages",
        }),
        takeaway: defineMessage({
          defaultMessage:
            "HeyGen localises the speaker. Hyperlocalise localises everything else in the frame and the campaign.",
          id: "BBApQUNoGE",
          description: "Compare page takeaway for the culture section on the HeyGen page",
        }),
      },
      regulation: {
        competitor: defineMessage({
          defaultMessage:
            "HeyGen lets you proofread and edit a translated script before the final render. Checks against your own policies and an audit trail aren't listed.",
          id: "zdGnbZ8vsS",
          description: "Compare page discussion of how HeyGen handles regulation",
        }),
        hyperlocalise: defineMessage({
          defaultMessage:
            "Copy is checked against the policy files your legal team keeps, a person approves each market before export, and the workspace keeps activity logs and revision history.",
          id: "edxwVzKoNS",
          description:
            "Compare page discussion of how Hyperlocalise handles regulation, on video pages",
        }),
        takeaway: defineMessage({
          defaultMessage:
            "Use HeyGen for fast avatar video. Use Hyperlocalise when someone has to sign off every market.",
          id: "vdfLBlid31",
          description: "Compare page takeaway for the regulation section on the HeyGen page",
        }),
      },
    },
    strengths: [
      {
        title: defineMessage({
          defaultMessage: "AI avatars",
          id: "oNhAOV0dI2",
          description: "Compare page title of a HeyGen strength",
        }),
        description: defineMessage({
          defaultMessage:
            "HeyGen can make new videos from a script with lifelike avatars, without filming.",
          id: "VGLt83mB5O",
          description: "Compare page description of a HeyGen strength",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Fast talking-head translation",
          id: "PKP+TsLnEt",
          description: "Compare page title of a HeyGen strength",
        }),
        description: defineMessage({
          defaultMessage:
            "Upload a video and get a translated, lip-synced version with little set-up.",
          id: "uIPLdk1e0C",
          description: "Compare page description of a HeyGen strength",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Wide language coverage",
          id: "hrNkju0fJU",
          description: "Compare page title of a HeyGen strength",
        }),
        description: defineMessage({
          defaultMessage: "Many languages and regional dialects for video translation.",
          id: "Pir4lwH8UO",
          description: "Compare page description of a HeyGen strength",
        }),
      },
    ],
    verdict: [
      defineMessage({
        defaultMessage:
          "HeyGen is a strong choice for creating avatar videos and translating talking heads.",
        id: "Z9UXghXRdE",
        description: "Compare page verdict paragraph on the HeyGen page",
      }),
      defineMessage({
        defaultMessage:
          "Teams localising whole campaigns need the on-screen text, image ads and sign-off covered too, in the TMS they already run. Hyperlocalise does all of it.",
        id: "nYX7y5RhDO",
        description: "Compare page verdict paragraph on the HeyGen page",
      }),
    ],
  },
  rask: {
    bestFor: defineMessage({
      defaultMessage:
        "Creators and teams who publish a lot of video and need it dubbed and subtitled in many languages fast.",
      id: "suKGYNFapB",
      description: "Compare page best for line describing who Rask suits",
    }),
    pillars: {
      language: {
        competitor: defineMessage({
          defaultMessage:
            "Rask transcribes, translates, subtitles and dubs video in more than 130 languages, with voice cloning in a smaller set and lip sync billed as extra minutes. You fix terms and names by editing each transcript.",
          id: "kuifSs9Rrg",
          description: "Compare page discussion of how Rask handles language",
        }),
        hyperlocalise: defineMessage({
          defaultMessage:
            "Iris dubs in the speakers' own voices with lip sync and times subtitles to speech. Every script follows your glossary and translation memory, brand names are spoken the way the glossary spells them, and it all lives in a full TMS, or on top of Crowdin, Lokalise, Phrase or Smartling.",
          id: "X/Tn8qCFyJ",
          description:
            "Compare page discussion of how Hyperlocalise handles language, on video pages",
        }),
        takeaway: defineMessage({
          defaultMessage:
            "Rask is quick for volume. Hyperlocalise keeps terms right across every video because the glossary and memory are shared, and they live in your TMS.",
          id: "UlAfgdVOVc",
          description: "Compare page takeaway for the language section on the Rask page",
        }),
      },
      culture: {
        competitor: defineMessage({
          defaultMessage:
            "Rask focuses on speech. Text burned into the video, image ads, layout checks and brand guidelines aren't listed.",
          id: "RB8yWHe1LR",
          description: "Compare page discussion of how Rask handles culture",
        }),
        hyperlocalise: defineMessage({
          defaultMessage:
            "Iris rebuilds text burned into the frames, rewrites image ads in the same campaign, treats es-ES and es-MX as separate markets, checks each market for overflow and missing fonts, and checks copy against your brand guidelines.",
          id: "n+6nbVoJiw",
          description:
            "Compare page discussion of how Hyperlocalise handles culture, on video pages",
        }),
        takeaway: defineMessage({
          defaultMessage: "Rask translates what's said. Hyperlocalise adapts what's shown as well.",
          id: "3azFD3kbgd",
          description: "Compare page takeaway for the culture section on the Rask page",
        }),
      },
      regulation: {
        competitor: defineMessage({
          defaultMessage:
            "Rask's editor lets you review a dub before you download it. Policy checks and an audit trail aren't listed.",
          id: "KS+KW3qnL1",
          description: "Compare page discussion of how Rask handles regulation",
        }),
        hyperlocalise: defineMessage({
          defaultMessage:
            "Copy is checked against the policy files your legal team keeps, a person approves each market before export, and the workspace keeps activity logs and revision history.",
          id: "edxwVzKoNS",
          description:
            "Compare page discussion of how Hyperlocalise handles regulation, on video pages",
        }),
        takeaway: defineMessage({
          defaultMessage:
            "Rask suits fast publishing. Hyperlocalise suits brands that approve every market.",
          id: "EzHDLJ1nV0",
          description: "Compare page takeaway for the regulation section on the Rask page",
        }),
      },
    },
    strengths: [
      {
        title: defineMessage({
          defaultMessage: "Volume and speed",
          id: "fPANwX9Feg",
          description: "Compare page title of a Rask strength",
        }),
        description: defineMessage({
          defaultMessage: "Built for creators and channels that translate many videos.",
          id: "8Q+dW44Kq+",
          description: "Compare page description of a Rask strength",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Many languages",
          id: "S5BDMKq9Yl",
          description: "Compare page title of a Rask strength",
        }),
        description: defineMessage({
          defaultMessage: "Dubbing in more than 130 languages.",
          id: "XEdjsnxD/L",
          description: "Compare page description of a Rask strength",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Simple to start",
          id: "yz71mj3Ku5",
          description: "Compare page title of a Rask strength",
        }),
        description: defineMessage({
          defaultMessage: "A free trial and an editor in the browser, with no set-up.",
          id: "pmfDeHFOpu",
          description: "Compare page description of a Rask strength",
        }),
      },
    ],
    verdict: [
      defineMessage({
        defaultMessage:
          "Rask is a good fit for creators who need a lot of video in many languages.",
        id: "rhkM3zkATQ",
        description: "Compare page verdict paragraph on the Rask page",
      }),
      defineMessage({
        defaultMessage:
          "Brand teams need one glossary across every video, on-screen text and image ads handled, and sign-off before export, without leaving their TMS. Hyperlocalise covers that.",
        id: "jWi8wZeWeN",
        description: "Compare page verdict paragraph on the Rask page",
      }),
    ],
  },
  elevenlabs: {
    bestFor: defineMessage({
      defaultMessage:
        "Teams that need high-quality AI voices and audio dubbing, or a dubbing API inside their own product.",
      id: "F54aRi6+6d",
      description: "Compare page best for line describing who ElevenLabs suits",
    }),
    pillars: {
      language: {
        competitor: defineMessage({
          defaultMessage:
            "ElevenLabs dubs speech while keeping each speaker's voice, emotion and timing, and supports dialects on its newer model. It works on the audio track: its docs say dubbing doesn't include lip sync, and the Dubbing Studio editor is in maintenance mode.",
          id: "sNZZCOUazk",
          description: "Compare page discussion of how ElevenLabs handles language",
        }),
        hyperlocalise: defineMessage({
          defaultMessage:
            "Iris dubs in the speakers' own voices with lip sync and times subtitles to speech. Every script follows your glossary and translation memory, brand names are spoken the way the glossary spells them, and it all lives in a full TMS, or on top of Crowdin, Lokalise, Phrase or Smartling.",
          id: "X/Tn8qCFyJ",
          description:
            "Compare page discussion of how Hyperlocalise handles language, on video pages",
        }),
        takeaway: defineMessage({
          defaultMessage:
            "ElevenLabs makes excellent voices. Hyperlocalise adds lip sync, subtitles and glossary-driven scripts, inside your TMS.",
          id: "m4ZI8VDlJh",
          description: "Compare page takeaway for the language section on the ElevenLabs page",
        }),
      },
      culture: {
        competitor: defineMessage({
          defaultMessage:
            "ElevenLabs focuses on voice. Text on screen, image ads and layout checks are outside what it does.",
          id: "OAzacetGAr",
          description: "Compare page discussion of how ElevenLabs handles culture",
        }),
        hyperlocalise: defineMessage({
          defaultMessage:
            "Iris rebuilds text burned into the frames, rewrites image ads in the same campaign, treats es-ES and es-MX as separate markets, checks each market for overflow and missing fonts, and checks copy against your brand guidelines.",
          id: "n+6nbVoJiw",
          description:
            "Compare page discussion of how Hyperlocalise handles culture, on video pages",
        }),
        takeaway: defineMessage({
          defaultMessage:
            "ElevenLabs localises the sound. Hyperlocalise localises the picture and the campaign around it.",
          id: "Psq5+BLAu6",
          description: "Compare page takeaway for the culture section on the ElevenLabs page",
        }),
      },
      regulation: {
        competitor: defineMessage({
          defaultMessage:
            "ElevenLabs offers enterprise security and data controls. Checking scripts against your own policies and per-market sign-off aren't listed for dubbing.",
          id: "I/zmVO4p42",
          description: "Compare page discussion of how ElevenLabs handles regulation",
        }),
        hyperlocalise: defineMessage({
          defaultMessage:
            "Copy is checked against the policy files your legal team keeps, a person approves each market before export, and the workspace keeps activity logs and revision history.",
          id: "edxwVzKoNS",
          description:
            "Compare page discussion of how Hyperlocalise handles regulation, on video pages",
        }),
        takeaway: defineMessage({
          defaultMessage:
            "Use ElevenLabs for voice. Use Hyperlocalise when the whole asset has to be approved for each market.",
          id: "L0lusBpg7Q",
          description: "Compare page takeaway for the regulation section on the ElevenLabs page",
        }),
      },
    },
    strengths: [
      {
        title: defineMessage({
          defaultMessage: "Voice quality",
          id: "G5UxEstjs/",
          description: "Compare page title of a ElevenLabs strength",
        }),
        description: defineMessage({
          defaultMessage: "ElevenLabs is known for natural, expressive AI voices.",
          id: "5TOUz0th3/",
          description: "Compare page description of a ElevenLabs strength",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Developer API",
          id: "yJXKo6CNeB",
          description: "Compare page title of a ElevenLabs strength",
        }),
        description: defineMessage({
          defaultMessage: "Dubbing and speech tools developers can build into their own products.",
          id: "uhztlR0AYh",
          description: "Compare page description of a ElevenLabs strength",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Audio beyond video",
          id: "kGGcNh+DK1",
          description: "Compare page title of a ElevenLabs strength",
        }),
        description: defineMessage({
          defaultMessage:
            "Text to speech, voice cloning and audio tools for podcasts and audiobooks.",
          id: "CGOwwJT6+V",
          description: "Compare page description of a ElevenLabs strength",
        }),
      },
    ],
    verdict: [
      defineMessage({
        defaultMessage:
          "ElevenLabs is a great voice platform, and a good pick for audio-only work or a dubbing API.",
        id: "mnQGFbELko",
        description: "Compare page verdict paragraph on the ElevenLabs page",
      }),
      defineMessage({
        defaultMessage:
          "Localising a video means the picture, captions and campaign as well as the voice, checked against your glossary and approved per market. Hyperlocalise does that, with or without your current TMS.",
        id: "9Uo/1fJRXL",
        description: "Compare page verdict paragraph on the ElevenLabs page",
      }),
    ],
  },
  papercup: {
    bestFor: defineMessage({
      defaultMessage:
        "Media companies that want a managed dubbing service, with experts checking every dub.",
      id: "bO0LmLwS6C",
      description: "Compare page best for line describing who Papercup suits",
    }),
    pillars: {
      language: {
        competitor: defineMessage({
          defaultMessage:
            "Papercup combined expressive AI voices with human translators who checked each dub. Since RWS acquired the technology in June 2025, it's offered as part of RWS's dubbing services.",
          id: "qHYp4UhUMQ",
          description: "Compare page discussion of how Papercup handles language",
        }),
        hyperlocalise: defineMessage({
          defaultMessage:
            "Iris dubs in the speakers' own voices with lip sync and times subtitles to speech. Every script follows your glossary and translation memory, brand names are spoken the way the glossary spells them, and it all lives in a full TMS, or on top of Crowdin, Lokalise, Phrase or Smartling.",
          id: "X/Tn8qCFyJ",
          description:
            "Compare page discussion of how Hyperlocalise handles language, on video pages",
        }),
        takeaway: defineMessage({
          defaultMessage:
            "Papercup is a managed service. Hyperlocalise is software your own team runs, inside your TMS.",
          id: "l9EKX8oU1U",
          description: "Compare page takeaway for the language section on the Papercup page",
        }),
      },
      culture: {
        competitor: defineMessage({
          defaultMessage:
            "Papercup focuses on dubbing speech. Text on screen, image ads and layout checks aren't listed.",
          id: "wxPJd1J8WG",
          description: "Compare page discussion of how Papercup handles culture",
        }),
        hyperlocalise: defineMessage({
          defaultMessage:
            "Iris rebuilds text burned into the frames, rewrites image ads in the same campaign, treats es-ES and es-MX as separate markets, checks each market for overflow and missing fonts, and checks copy against your brand guidelines.",
          id: "n+6nbVoJiw",
          description:
            "Compare page discussion of how Hyperlocalise handles culture, on video pages",
        }),
        takeaway: defineMessage({
          defaultMessage: "Papercup dubs the voice. Hyperlocalise adapts the whole asset.",
          id: "x6uDNZbVRF",
          description: "Compare page takeaway for the culture section on the Papercup page",
        }),
      },
      regulation: {
        competitor: defineMessage({
          defaultMessage:
            "Human experts check each dub before it's delivered. You review the finished result rather than each step.",
          id: "L6p+9YrKNU",
          description: "Compare page discussion of how Papercup handles regulation",
        }),
        hyperlocalise: defineMessage({
          defaultMessage:
            "Copy is checked against the policy files your legal team keeps, a person approves each market before export, and the workspace keeps activity logs and revision history.",
          id: "edxwVzKoNS",
          description:
            "Compare page discussion of how Hyperlocalise handles regulation, on video pages",
        }),
        takeaway: defineMessage({
          defaultMessage:
            "Papercup suits teams that hand dubbing off. Hyperlocalise suits teams that approve each market themselves.",
          id: "Ffvjz90A5r",
          description: "Compare page takeaway for the regulation section on the Papercup page",
        }),
      },
    },
    strengths: [
      {
        title: defineMessage({
          defaultMessage: "Human review included",
          id: "6OW9ocfpqt",
          description: "Compare page title of a Papercup strength",
        }),
        description: defineMessage({
          defaultMessage: "Experts check each dub, so your team doesn't have to.",
          id: "dFY3oE5kDX",
          description: "Compare page description of a Papercup strength",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Media experience",
          id: "2YwdRCL7wL",
          description: "Compare page title of a Papercup strength",
        }),
        description: defineMessage({
          defaultMessage: "Built with broadcasters and video publishers.",
          id: "pOHQajqJiA",
          description: "Compare page description of a Papercup strength",
        }),
      },
      {
        title: defineMessage({
          defaultMessage: "Backed by RWS",
          id: "tBpzbNWdaM",
          description: "Compare page title of a Papercup strength",
        }),
        description: defineMessage({
          defaultMessage: "Now part of a large language services company.",
          id: "5SXq7UTN9R",
          description: "Compare page description of a Papercup strength",
        }),
      },
    ],
    verdict: [
      defineMessage({
        defaultMessage:
          "Papercup, now part of RWS, suits teams that want dubbing handled for them as a service.",
        id: "o4y4JtXmoW",
        description: "Compare page verdict paragraph on the Papercup page",
      }),
      defineMessage({
        defaultMessage:
          "Teams that want to run localisation themselves, across video, images and copy, in their own TMS, will get more from Hyperlocalise.",
        id: "0ZEw4Nm/nC",
        description: "Compare page verdict paragraph on the Papercup page",
      }),
    ],
  },
};

/** Copy shared by every video and dubbing page. `{competitor}` is the other product's name. */
export const compareVideoCategoryCopy: CompareCategoryCopy = {
  label: defineMessage({
    defaultMessage: "Video translation and AI dubbing",
    id: "kSfNIOeNF0",
    description: "Compare index group heading for video translation and AI dubbing tools",
  }),
  subhead: defineMessage({
    defaultMessage:
      "{competitor} translates and dubs video. Hyperlocalise localises the whole campaign, from video and voice to image ads, on your glossary. It is a full TMS, or runs on top of the one you already use.",
    id: "YW4Zt+2rLg",
    description:
      "Compare page subheading for a video or dubbing competitor. {competitor} is the other product",
  }),
  metadataTitle: defineMessage({
    defaultMessage:
      "{competitor} Alternative for Video Localisation and AI Dubbing | Hyperlocalise",
    id: "Nnnmgh2MQV",
    description:
      "Meta title for a compare page against a video or dubbing tool. {competitor} is the other product",
  }),
  metadataDescription: defineMessage({
    defaultMessage:
      "Looking for a {competitor} alternative? Compare AI dubbing, lip sync, subtitles, on-screen text and glossary control, in a full TMS or on top of Crowdin, Lokalise, Phrase or Smartling.",
    id: "y98+/Hbxbr",
    description:
      "Meta description for a compare page against a video or dubbing tool. {competitor} is the other product",
  }),
  chooseHyperlocalise: [
    defineMessage({
      defaultMessage: "Your campaigns include image ads, on-screen text and copy as well as voice.",
      id: "RtBgfP/QKP",
      description: "Compare page bullet: when to choose Hyperlocalise over a video or dubbing tool",
    }),
    defineMessage({
      defaultMessage:
        "Brand terms and names must be right in every subtitle and voiceover, from one glossary.",
      id: "m3vXwcjadR",
      description: "Compare page bullet: when to choose Hyperlocalise over a video or dubbing tool",
    }),
    defineMessage({
      defaultMessage:
        "You want video in the same TMS as your app and site, or on top of Crowdin, Lokalise, Phrase or Smartling, not in another tool.",
      id: "gP1aHyXFrQ",
      description: "Compare page bullet: when to choose Hyperlocalise over a video or dubbing tool",
    }),
  ],
};

/** Discussion shared by every video and dubbing page. `{competitor}` is the other product's name. */
export const compareVideoCategoryDiscussion: CompareCategoryDiscussion = {
  hyperlocaliseBestFor: defineMessage({
    defaultMessage:
      "Brand, growth and localisation teams that localise whole campaigns, video, images and voice, and want it in the same TMS as everything else.",
    id: "fRhAT/egkH",
    description: "Compare page best for line describing who Hyperlocalise suits, on video pages",
  }),
  hyperlocaliseStrengths: [
    {
      title: defineMessage({
        defaultMessage: "Keep your TMS and its features",
        id: "b/jbrCj6Ho",
        description: "Compare page title of a Hyperlocalise strength on video pages",
      }),
      description: defineMessage({
        defaultMessage:
          "Hyperlocalise is a full TMS, or connects to Crowdin, Lokalise, Phrase or Smartling. Video uses the same projects, memory, glossary and review as everything else.",
        id: "/78w1JvpPM",
        description: "Compare page description of a Hyperlocalise strength on video pages",
      }),
    },
    {
      title: defineMessage({
        defaultMessage: "The whole asset, not only the voice",
        id: "haHJ7b7LJf",
        description: "Compare page title of a Hyperlocalise strength on video pages",
      }),
      description: defineMessage({
        defaultMessage:
          "Dubbing, lip sync, subtitles, text burned into the frames and image ads, checked for layout in every market.",
        id: "Xp4AB+pIVO",
        description: "Compare page description of a Hyperlocalise strength on video pages",
      }),
    },
    {
      title: defineMessage({
        defaultMessage: "One set of brand rules",
        id: "7WOj+l4BRN",
        description: "Compare page title of a Hyperlocalise strength on video pages",
      }),
      description: defineMessage({
        defaultMessage:
          "The same glossary, translation memory and guidelines apply to scripts, captions and creative.",
        id: "t/8Jw2fRAU",
        description: "Compare page description of a Hyperlocalise strength on video pages",
      }),
    },
  ],
  goodToKnow: [
    {
      title: defineMessage({
        defaultMessage: "Iris runs on Mac today",
        id: "W4VSWaFjHt",
        description: "Compare page title of a Hyperlocalise good-to-know note on video pages",
      }),
      description: defineMessage({
        defaultMessage:
          "Video and image work happens in the Iris desktop app for Mac, with more platforms on the way. The rest of Hyperlocalise runs in the browser.",
        id: "RgQNn0+38c",
        description: "Compare page description of a Hyperlocalise good-to-know note on video pages",
      }),
    },
    {
      title: defineMessage({
        defaultMessage: "Avatars aren't the focus",
        id: "WOYMG1iv8b",
        description: "Compare page title of a Hyperlocalise good-to-know note on video pages",
      }),
      description: defineMessage({
        defaultMessage:
          "Hyperlocalise localises video you already have. To make new videos with AI avatars, {competitor} is built for that.",
        id: "2v1yMYUZqt",
        description:
          "Compare page description of a Hyperlocalise good-to-know note on video pages. {competitor} is the other product",
      }),
    },
    {
      title: defineMessage({
        defaultMessage: "Generation uses AI credit",
        id: "Eq+SGux3Dk",
        description: "Compare page title of a Hyperlocalise good-to-know note on video pages",
      }),
      description: defineMessage({
        defaultMessage:
          "Paid plans include monthly AI credit, and the pricing page lists the rate for every image, video and voice model.",
        id: "70q4Jb+Em3",
        description: "Compare page description of a Hyperlocalise good-to-know note on video pages",
      }),
    },
  ],
  considerations: [
    {
      title: defineMessage({
        defaultMessage: "Try one campaign first",
        id: "e8vVYCuS/h",
        description: "Compare page title of a decision consideration on video pages",
      }),
      description: defineMessage({
        defaultMessage:
          "Localise one video and its ads for one market in Iris, and compare review rounds with your current process.",
        id: "L3eaTD3mTK",
        description: "Compare page description of a decision consideration on video pages",
      }),
    },
    {
      title: defineMessage({
        defaultMessage: "Count the rework after the dub",
        id: "37d7W0x8Ms",
        description: "Compare page title of a decision consideration on video pages",
      }),
      description: defineMessage({
        defaultMessage:
          "{competitor} can be cheaper per minute. Compare the time spent fixing names, on-screen text and banners afterwards.",
        id: "w6l43aXYp1",
        description:
          "Compare page description of a decision consideration on video pages. {competitor} is the other product",
      }),
    },
    {
      title: defineMessage({
        defaultMessage: "Keep your localisation platform",
        id: "URgXbo/RTS",
        description: "Compare page title of a decision consideration on video pages",
      }),
      description: defineMessage({
        defaultMessage:
          "Connect the TMS you already use, so video doesn't become a separate project with its own glossary.",
        id: "u+agIh2N4j",
        description: "Compare page description of a decision consideration on video pages",
      }),
    },
  ],
  pricingFaq: {
    question: defineMessage({
      defaultMessage: "How does pricing compare with {competitor}?",
      id: "4TAbdmmohs",
      description:
        "Compare page FAQ question about pricing on video pages. {competitor} is the other product",
    }),
    answer: defineMessage({
      defaultMessage:
        "The Iris app is free to download. Generating video, voice and images uses AI credit, and paid plans include monthly credit starting at $20 a month. The pricing page lists the rate for every model, so you can compare per minute with {competitor}.",
      id: "9H2dfwimiv",
      description:
        "Compare page FAQ answer about pricing on video pages. {competitor} is the other product",
    }),
  },
};
