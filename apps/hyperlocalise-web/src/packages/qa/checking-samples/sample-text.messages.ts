"use client";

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
import { defineMessages } from "react-intl";

export const sampleTextMessages = defineMessages({
  neutral: {
    defaultMessage: "{count, number} neutral",
    id: "/X89bAdlQt",
    description: "Part of a list such as '5 major and 4 minor errors': errors that cost no points",
  },
  minor: {
    defaultMessage: "{count, number} minor",
    id: "1qOqCydrab",
    description: "Part of a list such as '5 major and 4 minor errors'",
  },
  major: {
    defaultMessage: "{count, number} major",
    id: "rXYGYUMonM",
    description: "Part of a list such as '5 major and 4 minor errors'",
  },
  critical: {
    defaultMessage: "{count, number} critical",
    id: "i0iPmJuwJP",
    description: "Part of a list such as '1 critical and 4 minor errors'",
  },
  randomWords: {
    defaultMessage: "{words, plural, one {# random word} other {# random words}}",
    id: "zCv3QGfTLx",
    description: "The size of a quality sample, in 'No errors in 1,000 random words.'",
  },
  randomErrors: {
    defaultMessage: "{severities} {total, plural, one {error} other {errors}} in {randomWords}.",
    id: "xyz5GaGQB8",
    description:
      "What a quality sample's score rests on. severities is a list such as '5 major and 4 minor', and randomWords is such as '1,000 random words'",
  },
  randomNoErrors: {
    defaultMessage: "No errors in {randomWords}.",
    id: "0DXA2q3NA+",
    description:
      "What a quality sample's score rests on when the reviewer marked nothing. randomWords is such as '1,000 random words'",
  },
  stopped: {
    defaultMessage:
      "{severities} {total, plural, one {error} other {errors}} in the first {checked, number} of {strings, number} strings. The check stopped there, because it couldn't pass any more.",
    id: "CPehiIPu8x",
    description: "What a quality sample's score rests on when the reviewer stopped early",
  },
  riskyErrors: {
    defaultMessage:
      "{severities} {total, plural, one {error} other {errors}} in the risky strings, which aren't in the score.",
    id: "ZRN9yXv05Z",
    description: "Errors found in the strings with a low AI estimate, which don't change the score",
  },
  riskyNoErrors: {
    defaultMessage: "No errors in {count, plural, one {# risky string} other {# risky strings}}.",
    id: "TJMYASf/rK",
    description: "Nothing was found in the strings with a low AI estimate",
  },
  riskyNotChecked: {
    defaultMessage: "Nobody checked the risky strings.",
    id: "WuB0cm2pJa",
    description: "The reviewer stopped a quality sample before its strings with a low AI estimate",
  },
  passed: {
    defaultMessage: "Passed",
    id: "UXUpijDlt3",
    description: "A quality sample reached the pass mark",
  },
  failed: {
    defaultMessage: "Failed",
    id: "XZ50kttEQC",
    description: "A quality sample did not reach the pass mark",
  },
  passMark: {
    defaultMessage: "Pass mark {mark, number}",
    id: "o+GwXffH+t",
    description: "The lowest score with which a quality sample passes",
  },
  atMost: {
    defaultMessage: "At most {score}",
    id: "OSA/6lcO2b",
    description: "The score of a quality sample that stopped early. The rest could only lower it",
  },
  fewWords: {
    defaultMessage: "Under {words, number} words, one error moves the score a lot.",
    id: "Wob0NDTuin",
    description: "Warning on a small quality sample",
  },
});
