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

export const toolValuesMessages = defineMessages({
  chooseHelpCenter: {
    defaultMessage: "Choose a help center",
    id: "SMh5LijT/N",
    description: "In the row of the Intercom tool, while no help center is chosen",
  },
  noHelpCenters: {
    defaultMessage: "No help centers found",
    id: "IUAmkErctN",
    description: "List of Intercom help centers without any",
  },
  collections: {
    defaultMessage: "Collections",
    id: "77p6HFNdMu",
    description: "Names the collections a tool translates",
  },
  allCollections: {
    defaultMessage: "All collections",
    id: "onoJQ9f53n",
    description: "The tool translates every collection",
  },
  chooseCollections: {
    defaultMessage: "Choose collections",
    id: "EpnKJ7xS05",
    description: "In the row of the Webflow tool, which needs at least one collection",
  },
  folders: {
    defaultMessage: "Folders",
    id: "LA1j7YNVJV",
    description: "Names the Storyblok folders a tool translates",
  },
  allFolders: {
    defaultMessage: "All folders",
    id: "nS0p6iTFOA",
    description: "The tool translates every Storyblok folder",
  },
  sections: {
    defaultMessage: "Sections",
    id: "B96pfD9qO/",
    description: "Names the Zendesk sections a tool translates",
  },
  allSections: {
    defaultMessage: "All sections",
    id: "UgAq2/el/P",
    description: "The tool translates every section of the Zendesk help center",
  },
  dataset: {
    defaultMessage: "Dataset",
    id: "wsjJOqggvK",
    description: "Names the Sanity project and dataset a tool works in",
  },
  chooseDataset: {
    defaultMessage: "Choose a dataset",
    id: "jPPAiBxoff",
    description: "In the row of the Sanity tool, while no project or dataset is chosen",
  },
  documentTypes: {
    defaultMessage: "Document types",
    id: "rEPkhRiToO",
    description: "Names the Sanity document types a tool translates",
  },
  chooseDocumentTypes: {
    defaultMessage: "Choose document types",
    id: "YB1KwLyr8g",
    description: "In the row of the Sanity tool, while no document type is chosen",
  },
  content: {
    defaultMessage: "Content",
    id: "+vs5GkjPM2",
    description: "Names what a tool translates, such as emails and templates",
  },
  chooseContent: {
    defaultMessage: "Choose content",
    id: "oNNQQYBHBG",
    description: "In the row of a tool, while nothing is chosen to translate",
  },
  chosen: {
    defaultMessage: "{count, plural, one {# item} other {# items}}",
    id: "d5DybHSmaY",
    description: "How many emails, pages or templates a tool translates",
  },
  allContent: {
    defaultMessage: "All content",
    id: "/ugsh9+pHj",
    description: "The tool translates everything it can, because nothing is chosen",
  },
  allDrafts: {
    defaultMessage: "All drafts",
    id: "gOKlP5Euv2",
    description: "The Braze tool translates every draft campaign and Canvas",
  },
  chooseFiles: {
    defaultMessage: "Choose files or folders",
    id: "MBG4oNU4kz",
    description: "In the row of the Google Drive tool, while nothing is chosen",
  },
  knowledgeFiles: {
    defaultMessage: "Files",
    id: "KUDCHivuxx",
    description: "Names the reference files of an automation",
  },
  addFiles: {
    defaultMessage: "Add files",
    id: "j6HMM4G/wI",
    description: "In the row of the knowledge files tool, while there are none",
  },
  fileCount: {
    defaultMessage: "{count, plural, one {# file} other {# files}}",
    id: "oPAjU+xv6U",
    description: "How many reference files an automation has",
  },
  channel: {
    defaultMessage: "Channel",
    id: "svlumc88B8",
    description: "Names the Slack channel that gets the message",
  },
  keepsChanges: {
    defaultMessage: "Keeps pages changed in Notion",
    id: "GbgByhMsR5",
    description:
      "The Notion tool leaves translated pages alone once someone changed them in Notion",
  },
  replacesChanges: {
    defaultMessage: "Replaces pages changed in Notion",
    id: "m7xKs8ldjG",
    description:
      "The Notion tool replaces translated pages, also those that someone changed in Notion",
  },
  chooseChannel: {
    defaultMessage: "Choose a channel",
    id: "4MKGqWMqzO",
    description: "In the row of the Slack tool, while no channel is chosen",
  },
  noChannels: {
    defaultMessage: "No channels found. Paste a channel ID.",
    id: "e8S9BPIIJe",
    description: "List of Slack channels without any",
  },
  useChannelId: {
    defaultMessage: "Use channel ID {id}",
    id: "RFJ+IjoWxv",
    description: "Adds a Slack channel by the ID that was pasted into the search field",
  },
});
