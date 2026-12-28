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

export const aiActionCostMessages = defineMessages({
  image: {
    defaultMessage: "Estimated from what your workspace’s last images cost",
    id: "HbbBylgqQD",
    description: "Where the estimated cost of making one image with AI comes from",
  },
  video: {
    defaultMessage: "Estimated from what your workspace’s last videos cost",
    id: "Qwi1A6uvY8",
    description: "Where the estimated cost of making one video with AI comes from",
  },
  document: {
    defaultMessage: "Estimated from what your workspace’s last generated files cost",
    id: "t5bC0+gARp",
    description: "Where the estimated cost of generating one translated file with AI comes from",
  },
  suggestion: {
    defaultMessage: "Estimated from what your workspace’s last AI suggestions cost",
    id: "urHlM5A+5k",
    description: "Where the estimated cost of one AI translation suggestion comes from",
  },
  passage: {
    defaultMessage: "Estimated from what your workspace’s last AI suggestions cost",
    id: "urHlM5A+5k",
    description: "Where the estimated cost of one AI translation suggestion comes from",
  },
  context: {
    defaultMessage: "Estimated from what your workspace’s last lookups in code cost",
    id: "RhsYhxPMVf",
    description:
      "Where the estimated cost of looking up with AI where a string appears in the code comes from",
  },
  dictation: {
    defaultMessage: "Estimated from what your workspace’s last dictated translations cost",
    id: "KcDCfBNPAA",
    description: "Where the estimated cost of turning one spoken translation into text comes from",
  },
  noPrice: {
    defaultMessage:
      "Your workspace hasn’t made one of these lately, so there is nothing to estimate from yet.",
    id: "N/8OaI7ZRh",
    description: "Why the cost of making an image, a video or a file with AI is not known",
  },
});
