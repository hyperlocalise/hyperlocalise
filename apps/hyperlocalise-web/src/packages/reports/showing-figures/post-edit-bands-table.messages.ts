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

export const postEditBandsTableMessages = defineMessages({
  postEditTitle: {
    id: "G7jdVVU8KY",
    defaultMessage: "Post-edit analysis",
    description: "Heading of the table of how much people changed the text they were given",
  },
  postEditDetail: {
    id: "4/2rftovSG",
    defaultMessage:
      "How close each finished string is to the AI, machine or imported {unit} the person was given, banded as memory matches are. A rate line set to post-edit pricing pays by these bands.",
    description: "Explanation under the post-edit analysis heading",
  },
  postEditTableLabel: {
    id: "A5Dlc8pBMa",
    defaultMessage: "Finished work by post-edit band",
    description: "Accessible label for the post-edit bands table",
  },
  postEdit_100: {
    id: "i/4l6v66eY",
    defaultMessage: "Unchanged (100%)",
    description: "Post-edit band: the person kept the given text exactly",
  },
  "postEdit_95-99": {
    id: "l6VIMP822w",
    defaultMessage: "Light edit (95–99%)",
    description: "Post-edit band: the person changed the given text very little",
  },
  "postEdit_85-94": {
    id: "okGZlyV3+n",
    defaultMessage: "Moderate edit (85–94%)",
    description: "Post-edit band: the person changed the given text a little",
  },
  "postEdit_75-84": {
    id: "frMroytoHO",
    defaultMessage: "Substantial edit (75–84%)",
    description: "Post-edit band: the person changed the given text noticeably",
  },
  "postEdit_50-74": {
    id: "EiQWl58S91",
    defaultMessage: "Heavy edit (50–74%)",
    description: "Post-edit band: the person rewrote much of the given text",
  },
  postEdit_new: {
    id: "rXiH4Vb72C",
    defaultMessage: "Rewritten (under 50%)",
    description: "Post-edit band: the person rewrote the given text almost entirely",
  },
  postEdit_none: {
    id: "B1TfQ5oM9Z",
    defaultMessage: "No text given",
    description:
      "Post-edit band: the person wrote the text without a draft to edit, or it is unknown",
  },
  bandColumn: {
    id: "0kUEL0SBUJ",
    defaultMessage: "Band",
    description: "Column heading: the post-edit band",
  },
  unitsColumn: {
    id: "CiaqTCq5cb",
    defaultMessage: "Units",
    description: "Column heading: how many units fall in the band",
  },
  shareColumn: {
    id: "gREWvARrBa",
    defaultMessage: "Share",
    description: "Column heading: the band's share of all finished work",
  },
});
