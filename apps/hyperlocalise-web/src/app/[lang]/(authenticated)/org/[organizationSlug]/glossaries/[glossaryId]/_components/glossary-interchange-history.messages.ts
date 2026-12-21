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

export const glossaryInterchangeHistoryMessages = defineMessages({
  title: {
    id: "bex2oneg24",
    defaultMessage: "Import/export history",
    description: "Glossary import and export history page title",
  },
  description: {
    id: "+fCf0CPa76",
    defaultMessage: "Review asynchronous glossary imports and exports.",
    description: "Glossary import and export history description",
  },
  glossary: {
    id: "J0n8L9KLms",
    defaultMessage: "Glossary: {name}",
    description: "Glossary name shown on import/export history pages",
  },
  importRunName: {
    id: "tdAVe+ZkeJ",
    defaultMessage: "Import · {filename}",
    description: "Name of a glossary import run identified by its filename",
  },
  exportRunName: {
    id: "Q6hHUNtw7B",
    defaultMessage: "Export · {filename}",
    description: "Name of a glossary export run identified by its filename",
  },
  importRunTimestampName: {
    id: "bIozEMK8ly",
    defaultMessage: "Import · {timestamp}",
    description: "Name of a glossary import run identified by its timestamp",
  },
  exportRunTimestampName: {
    id: "5aBQ8ovclg",
    defaultMessage: "Export · {timestamp}",
    description: "Name of a glossary export run identified by its timestamp",
  },
  back: {
    id: "E0aClcxSs/",
    defaultMessage: "Back to glossary",
    description: "Back navigation from glossary interchange history",
  },
  backToHistory: {
    id: "qYSoW7SGAG",
    defaultMessage: "Back to import/export history",
    description: "Back navigation from a glossary interchange report",
  },
  loading: {
    id: "R66KfvDVs+",
    defaultMessage: "Loading history",
    description: "Accessible loading label for glossary interchange history",
  },
  empty: {
    id: "nE395mfy0y",
    defaultMessage: "No import or export runs yet.",
    description: "Empty glossary interchange history message",
  },
  error: {
    id: "1WHEF2Z8lT",
    defaultMessage: "History could not be loaded.",
    description: "Glossary interchange history load error",
  },
  retry: {
    id: "C6J27/fKBC",
    defaultMessage: "Retry",
    description: "Retry glossary interchange history request",
  },
  loadMore: {
    id: "SowGQ5aJoL",
    defaultMessage: "Load more",
    description: "Load another page of glossary interchange history",
  },
  viewReport: {
    id: "oYlQkAtEBG",
    defaultMessage: "View report",
    description: "Open a glossary interchange report",
  },
  import: {
    id: "27ZkVhmhxq",
    defaultMessage: "Import",
    description: "Glossary import operation label",
  },
  export: {
    id: "wSnroAJcQo",
    defaultMessage: "Export",
    description: "Glossary export operation label",
  },
  sourceFile: {
    id: "pMxqNDgaiR",
    defaultMessage: "Source file",
    description: "Glossary import source file label",
  },
  resultFile: {
    id: "KKUxl6AuoX",
    defaultMessage: "Result file",
    description: "Glossary export result file label",
  },
  running: {
    id: "0Dfbf90A7W",
    defaultMessage: "Running",
    description: "Active glossary interchange status",
  },
  completed: {
    id: "j/Jwj8Alm7",
    defaultMessage: "Completed",
    description: "Completed glossary interchange status",
  },
  failed: {
    id: "mlKUWelgXh",
    defaultMessage: "Failed",
    description: "Failed glossary interchange status",
  },
  uploadPending: {
    id: "r/pircMrg/",
    defaultMessage: "Waiting for file",
    description: "Status of a glossary import whose file has not been imported yet",
  },
  preview: {
    id: "k97nNN/2Ax",
    defaultMessage: "Preview",
    description: "Marks a glossary import run that only previewed its changes",
  },
  pending: {
    id: "aLPGvNH2mO",
    defaultMessage: "Pending",
    description: "Pending glossary interchange status",
  },
  reportTitle: {
    id: "3hB61fmVx/",
    defaultMessage: "Interchange report",
    description: "Glossary interchange report page title",
  },
  diagnostics: {
    id: "i5+63y5ddc",
    defaultMessage: "Diagnostics",
    description: "Glossary interchange diagnostics heading",
  },
  noDiagnostics: {
    id: "iyT4BT4yAG",
    defaultMessage: "No diagnostics.",
    description: "Empty glossary interchange diagnostics message",
  },
  download: {
    id: "H4oJUxHAEF",
    defaultMessage: "Download export",
    description: "Download completed glossary export",
  },
  backup: {
    id: "F98XlMnJqA",
    defaultMessage: "Download backup",
    description: "Download replace import backup",
  },
  downloadFailed: {
    id: "E9OGLGhC//",
    defaultMessage: "Download failed.",
    description: "Glossary interchange download error",
  },
});
