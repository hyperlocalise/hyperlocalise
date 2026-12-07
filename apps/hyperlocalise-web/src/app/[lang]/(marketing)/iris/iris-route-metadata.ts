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
import type { IntlShape } from "@formatjs/intl";

export const irisRouteKeywords = [
  "AI localisation engine",
  "multilingual assets",
  "AI image localisation",
  "video localisation",
  "motion localisation",
  "audio localisation",
];

export function getIrisRouteMetadata(intl: IntlShape) {
  return {
    title: intl.formatMessage({
      defaultMessage: "Hyperlocalise for Mac | AI Localisation for Images, Video and Audio",
      id: "fVOrXRa6FD",
      description: "Page title for the Iris product page",
    }),
    description: intl.formatMessage({
      defaultMessage:
        "Hyperlocalise for Mac runs on Iris, our AI localisation engine for multilingual assets. Adapt images, video, motion, and audio for every language. Download for Mac.",
      id: "IAe5tAOYnm",
      description: "Meta description for the Iris product page",
    }),
    ogHeading: intl.formatMessage({
      defaultMessage: "Hyperlocalise for Mac, powered by Iris",
      id: "NUZb588wtM",
      description: "Open Graph heading for the Iris product page",
    }),
    keywords: irisRouteKeywords,
  };
}
