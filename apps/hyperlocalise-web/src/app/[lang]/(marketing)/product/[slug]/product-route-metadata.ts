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

export function getProductRouteMetadata(slug: string, intl: IntlShape) {
  switch (slug) {
    case "agents-automation":
      return {
        eyebrow: intl.formatMessage({
          defaultMessage: "Agent Automation",
          id: "pYr1Qzb1sO",
          description: "Hero eyebrow for the agents automation product page",
        }),
        title: intl.formatMessage({
          defaultMessage: "The Workflow for Multilingual Content Operations | Hyperlocalise",
          id: "hVJSeRbcfp",
          description: "Page title for the agents automation product page",
        }),
        description: intl.formatMessage({
          defaultMessage:
            "Connect Slack, Notion, Contentful, and GitHub. Draft, review, and publish in every language from one workflow.",
          id: "e7VR7VzeVP",
          description: "Meta description for the agents automation product page",
        }),
      };
    case "multilingual-content-studio":
      return {
        eyebrow: intl.formatMessage({
          defaultMessage: "Multilingual Content Studio",
          id: "d0ATgb33fq",
          description: "Hero eyebrow for the multilingual Content Studio product page",
        }),
        title: intl.formatMessage({
          defaultMessage: "Multilingual Content Studio | Hyperlocalise",
          id: "8GHZDPEhIo",
          description: "Page title for the multilingual Content Studio product page",
        }),
        description: intl.formatMessage({
          defaultMessage:
            "Create and adapt text, documents, slides, images, and video in one multilingual workspace with shared context and human review.",
          id: "yfyxggCpJF",
          description: "Meta description for the multilingual Content Studio product page",
        }),
      };
    case "guidelines":
      return {
        eyebrow: intl.formatMessage({
          defaultMessage: "Guidelines",
          id: "es92Uya8hG",
          description: "Hero eyebrow for the Guidelines product page",
        }),
        title: intl.formatMessage({
          defaultMessage: "Keep the Docs You Have. Put Them to Work. | Hyperlocalise",
          id: "qqzc5HNRQF",
          description: "Page title for the Guidelines product page",
        }),
        description: intl.formatMessage({
          defaultMessage:
            "Connect Google Drive, Notion, and SharePoint, or type guidelines in. Agents check drafts against the brand and compliance files your team already maintains.",
          id: "wwKiGsumAM",
          description: "Meta description for the Guidelines product page",
        }),
      };
    case "domains":
      return {
        eyebrow: intl.formatMessage({
          defaultMessage: "Domains",
          id: "q82hDvskBV",
          description: "Hero eyebrow for the Domains product page",
        }),
        title: intl.formatMessage({
          defaultMessage: "Publish Once. Get Found Everywhere. | Hyperlocalise",
          id: "0wVg6cogQx",
          description: "Page title for the Domains product page",
        }),
        description: intl.formatMessage({
          defaultMessage:
            "Publish multilingual pages, then check localisation, search, and AI answer readiness so people can find them in every market.",
          id: "GcFhI4cHbi",
          description: "Meta description for the Domains product page",
        }),
      };
    case "hyperlab":
      return {
        eyebrow: intl.formatMessage({
          defaultMessage: "Hyperlab",
          id: "CDwxGsD+Cm",
          description: "Hero eyebrow for the Hyperlab product page",
        }),
        title: intl.formatMessage({
          defaultMessage: "Try It in One Market. Keep What Works. | Hyperlocalise",
          id: "t6xBRSvtG0",
          description: "Page title for the Hyperlab product page",
        }),
        description: intl.formatMessage({
          defaultMessage:
            "Run market experiments and show different features by country. Hyperlab tells you what works, then you take that version everywhere.",
          id: "EKVrW1yga/",
          description: "Meta description for the Hyperlab product page",
        }),
      };
    default:
      return null;
  }
}
