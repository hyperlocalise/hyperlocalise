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

export const sourcesTableMessages = defineMessages({
  tableLabel: {
    defaultMessage: "What feeds this project",
    id: "EhdD2GSa5+",
    description: "Accessible name of the table on the project Sync page",
  },
  from: {
    defaultMessage: "From",
    id: "KiRo3GwtSR",
    description: "Column on the project Sync page: the service or tool that content comes from",
  },
  folder: {
    defaultMessage: "Project folder",
    id: "KFDGkKmyMU",
    description: "Column on the project Sync page: the folder of the project where the files go",
  },
  sendsBack: {
    defaultMessage: "Sends back",
    id: "eZKAknfmF7",
    description: "Column on the project Sync page: how translations return to the service",
  },
  runs: {
    defaultMessage: "Runs",
    id: "LgZBfbP28n",
    description: "Column on the project Sync page: when a sync runs",
  },
  newContent: {
    defaultMessage: "New content",
    id: "4S2hCANgqw",
    description: "Column on the project Sync page: what happens to new source text",
  },
  status: {
    defaultMessage: "Status",
    id: "h5gOI4e12S",
    description: "Column on the project Sync page: how the last run went",
  },
  actions: {
    defaultMessage: "Actions",
    id: "Tt/lENVD6T",
    description: "Hidden name of the column with buttons on the project Sync page",
  },
  syncs: {
    defaultMessage: "Syncs and automations",
    id: "YevdHCOoGP",
    description: "Group of rows on the project Sync page for connected services",
  },
  addedFiles: {
    defaultMessage: "Added by people and tools",
    id: "VxdP8qaIkW",
    description: "Group of rows on the project Sync page for files without a sync",
  },
  viaAutomation: {
    defaultMessage: "Automation",
    id: "y/6bvIG3s3",
    description: "Says that a row of the project Sync page is set up as an automation",
  },
  viaWorkflow: {
    defaultMessage: "Workflow",
    id: "wYgEThhuzr",
    description: "Says that a row of the project Sync page is a step of a visual workflow",
  },
  wholeProject: {
    defaultMessage: "Several folders",
    id: "OTyc6UPAZ2",
    description: "Shown when the files of one sync are in different folders of the project",
  },
  noFolder: {
    defaultMessage: "No folder",
    id: "J9+213lxmp",
    description: "Read by screen readers for the dash that stands where a sync has no folder set",
  },
  fileCount: {
    defaultMessage: "{count, plural, one {# file} other {# files}}",
    id: "SqXN8RigzD",
    description: "How many files of the project came from one place",
  },
  pullRequest: {
    defaultMessage: "Pull request",
    id: "mw85j26c4X",
    description: "Translations go back to GitHub or Bitbucket as a pull request",
  },
  mergeRequest: {
    defaultMessage: "Merge request",
    id: "LP/IAZ5m/S",
    description: "Translations go back to GitLab as a merge request",
  },
  toService: {
    defaultMessage: "Translations",
    id: "0MqJNmWB9Z",
    description: "Translations go back to the service the content came from",
  },
  importOnly: {
    defaultMessage: "Import only",
    id: "d6VTgJ264U",
    description: "The sync brings content in and sends nothing back",
  },
  byDownload: {
    defaultMessage: "By download",
    id: "JJCUs1oc5T",
    description: "People download the translations of these files",
  },
  inPlugin: {
    defaultMessage: "In the plugin",
    id: "9MX8q64eVW",
    description: "Translations go back through the plugin of a design or content tool",
  },
  inCli: {
    defaultMessage: "CLI or API",
    id: "0kn+9DtyV5",
    description: "Translations are fetched with the command line tool or the API",
  },
  manual: {
    defaultMessage: "By hand",
    id: "oUVLRNpHgA",
    description: "The sync runs when someone starts it",
  },
  hourly: {
    defaultMessage: "Every hour",
    id: "40D6Nna3NV",
    description: "The sync runs every hour",
  },
  daily: {
    defaultMessage: "Every day",
    id: "z2+MhMj1vT",
    description: "The sync runs every day",
  },
  weekly: {
    defaultMessage: "Every week",
    id: "vvWpSqzQRb",
    description: "The sync runs every week",
  },
  push: {
    defaultMessage: "On push",
    id: "wgLKmlCFGQ",
    description: "The sync runs when someone pushes to the repository",
  },
  publish: {
    defaultMessage: "On publish",
    id: "eOdbBT/cDf",
    description: "The sync runs when someone publishes an entry in Contentful",
  },
  service_change: {
    defaultMessage: "On changes",
    id: "Bn3mEVv7D+",
    description: "The automation runs when the content changes in the service",
  },
  file_added: {
    defaultMessage: "On new files",
    id: "O2fXWwaWwC",
    description: "The automation runs when a file is added to the project",
  },
  chat: {
    defaultMessage: "From a chat",
    id: "uvpigRzv0l",
    description:
      "The automation runs when someone asks for it in a chat, or files arrive in a chat",
  },
  other: {
    defaultMessage: "From a workflow",
    id: "/LDq7QO42n",
    description: "The sync runs as part of a workflow with another trigger",
  },
  fromScript: {
    defaultMessage: "From a script",
    id: "l6Cyms8MDZ",
    description: "Files arrive through the command line tool or the API",
  },
  bySync: {
    defaultMessage: "By a sync",
    id: "mXM8iStoiq",
    description: "Files arrived through a sync that is not listed",
  },
  alsoOnPublish: {
    defaultMessage: "And on every publish",
    id: "0wIPQh+dgv",
    description: "Second line under a schedule: the sync also runs on every publish",
  },
  alsoOnPush: {
    defaultMessage: "And on every push",
    id: "noPxVf8qQW",
    description: "Second line under a schedule: the sync also runs on every push",
  },
  nextRun: {
    defaultMessage: "Next {time}",
    id: "W1Z1h1GLew",
    description: "Second line under a schedule: when the sync runs next, such as Next in 3 hours",
  },
  ai: {
    defaultMessage: "AI translates",
    id: "vDgenQnoG2",
    description: "New source text is translated by AI",
  },
  job: {
    defaultMessage: "Makes a job",
    id: "0E340vMEUG",
    description: "New source text goes into a new job",
  },
  workflow: {
    defaultMessage: "Starts a workflow",
    id: "37n7uQ5CtT",
    description: "New source text starts a visual workflow",
  },
  wait: {
    defaultMessage: "Waits for a job",
    id: "P1VRfOvT4v",
    description: "New source text waits until someone makes a job for it",
  },
  nothingNew: {
    defaultMessage: "Nothing comes in",
    id: "kjkVAjwQev",
    description: "The sync only sends translations back",
  },
  never: {
    defaultMessage: "Not run yet",
    id: "Rkh6srC6mW",
    description: "Status of a sync without runs",
  },
  running: {
    defaultMessage: "Syncing",
    id: "c33EeufDkp",
    description: "Status of a sync that is running",
  },
  synced: {
    defaultMessage: "Synced",
    id: "vkA26dHv2G",
    description: "Status of a sync whose last run went well",
  },
  needs_look: {
    defaultMessage: "Needs a look",
    id: "DGUxRp/pWT",
    description: "Status of a sync whose last run left out some files",
  },
  failed: {
    defaultMessage: "Couldn't sync",
    id: "HghABmNS9g",
    description: "Status of a sync whose last run failed",
  },
  skipped: {
    defaultMessage: "Skipped",
    id: "UXXjcaPp4S",
    description: "Status of a sync whose last run was skipped or cancelled",
  },
  paused: {
    defaultMessage: "Paused",
    id: "LFgSGbGwF1",
    description: "Status of a sync that is turned off",
  },
  lastAdded: {
    defaultMessage: "Added {time}",
    id: "cuBpL1wLBh",
    description: "When the last file was added, such as Added 2 hours ago",
  },
  seeWhy: {
    defaultMessage: "See why",
    id: "beXglGAC9y",
    description: "Button that opens the place where a failed sync shows its reasons",
  },
  seeWhyLabel: {
    defaultMessage: "See why: {name}",
    id: "VvIBO9Kiwn",
    description: "Accessible name of the See why button; name is the sync",
  },
  syncNow: {
    defaultMessage: "Sync now",
    id: "4JNd0vYi2T",
    description: "Button that starts a sync",
  },
  syncNowLabel: {
    defaultMessage: "Sync now: {name}",
    id: "+SiNnVlSPf",
    description: "Accessible name of the Sync now button; name is the repository",
  },
  syncFailed: {
    defaultMessage: "Couldn't start the sync",
    id: "JosDuG/K+3",
    description: "Error under a sync that could not be started",
  },
  uploads: {
    defaultMessage: "Uploads",
    id: "7uOmxMizPR",
    description: "Files that people uploaded on the Files page",
  },
  uploadsDetail: {
    defaultMessage:
      "{count, plural, =0 {Files page} one {Files page, # person} other {Files page, # people}}",
    id: "v7mrGAEwmJ",
    description: "How many people uploaded files",
  },
  figma: {
    defaultMessage: "Figma plugin",
    id: "/BHE08rdGl",
    description: "Files from the plugin for Figma; Figma is a product name",
  },
  canva: {
    defaultMessage: "Canva app",
    id: "Gg9iJI4wbs",
    description: "Files from the app for Canva; Canva is a product name",
  },
  sanity_plugin: {
    defaultMessage: "Sanity plugin",
    id: "Q43xGAK3ms",
    description: "Files from the plugin for Sanity; Sanity is a product name",
  },
  pluginDetail: {
    defaultMessage: "Sent by people",
    id: "fRLbn4lY8d",
    description: "Detail of files from a plugin",
  },
  api: {
    defaultMessage: "CLI and API",
    id: "SzY3JIoeet",
    description: "Files from the command line tool or the API",
  },
  apiDetail: {
    defaultMessage: "With an API key",
    id: "wy8u+Kqa0H",
    description: "Detail of files from the command line tool or the API",
  },
  apiKeys: {
    defaultMessage: "{count, plural, one {Key: {names}} other {Keys: {names}}}",
    id: "ul8y0INTOV",
    description: "The names of the API keys that sent the files",
  },
  agent: {
    defaultMessage: "Chats and agents",
    id: "WWSDnBqWlB",
    description: "Files that arrived in a chat or from an agent",
  },
  agentDetail: {
    defaultMessage: "Files sent in a conversation",
    id: "wUmLybZOCK",
    description: "Detail of files from chats and agents",
  },
  translations: {
    defaultMessage: "Translations used as source",
    id: "xnpk+duEYz",
    description: "Translations of the project that became source files",
  },
  translationsDetail: {
    defaultMessage: "From this project",
    id: "T7bUiSV8Sr",
    description: "Detail of translations used as source",
  },
  sample: {
    defaultMessage: "Sample files",
    id: "yayRzonK4T",
    description: "Files that came with a new workspace",
  },
  sampleDetail: {
    defaultMessage: "Came with the workspace",
    id: "vTVzVl4ORb",
    description: "Detail of the sample files",
  },
  otherOrigin: {
    defaultMessage: "Other files",
    id: "W1KcDfnBMf",
    description: "Files without a known origin",
  },
  otherDetail: {
    defaultMessage: "Added before we kept track",
    id: "3H7EbpcmfN",
    description: "Detail of files without a known origin",
  },
  serviceDetail: {
    defaultMessage: "Brought in by a sync",
    id: "coYWEmuoE9",
    description: "Detail of files from a service whose sync is not listed",
  },
});
