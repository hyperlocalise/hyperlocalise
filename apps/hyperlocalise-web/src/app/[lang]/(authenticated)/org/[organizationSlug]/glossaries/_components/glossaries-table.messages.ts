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

export const glossariesTableMessages = defineMessages({
  sectionLabel: {
    defaultMessage: "Glossaries",
    id: "OwqE5YCGeO",
    description: "Accessible label for the glossaries list section",
  },
  loading: {
    defaultMessage: "Loading glossaries...",
    id: "fUTALFqIcb",
    description: "Loading state for the glossaries list",
  },
  loadFailed: {
    defaultMessage: "Glossaries failed to load.",
    id: "ZdLG4i9xoR",
    description: "Error heading when glossaries fail to load",
  },
  loadFailedFallback: {
    defaultMessage: "Try refreshing the page.",
    id: "VyUTnEU0ZM",
    description: "Fallback error when glossaries fail to load without a message",
  },
  retry: {
    defaultMessage: "Retry",
    id: "IOmySBLwfP",
    description: "Button to retry loading one glossary source",
  },
  sourceWorkspace: {
    defaultMessage: "Workspace",
    id: "XXixo4/l3k",
    description: "Source label for workspace-native glossaries in the list",
  },
  sourceExternalTms: {
    defaultMessage: "External TMS",
    id: "S62HZ0fFCx",
    description: "Source label for external TMS glossaries without a provider badge",
  },
  nativeSourceDetail: {
    defaultMessage: "{localePair} · Updated {timestamp}",
    id: "uZ8yLsRfe5",
    description: "Source detail line under a workspace glossary name",
  },
  providerFallback: {
    defaultMessage: "Provider",
    id: "kGNYsYRLos",
    description: "Fallback provider label when the external provider kind is unknown",
  },
  projectId: {
    defaultMessage: "Project {projectId}",
    id: "unWMnZBm3r",
    description: "External project id shown in a glossary row source detail",
  },
  projectDetail: {
    defaultMessage: "{projectName} · Project {projectId}",
    id: "f4hLje7+7r",
    description: "External project name and id shown in a glossary row source detail",
  },
  viewLinkedProject: {
    defaultMessage: "View linked project",
    id: "n0lpKxJnLj",
    description: "Link to open the Hyperlocalise project linked to a glossary",
  },
  viewJobs: {
    defaultMessage: "View jobs",
    id: "jkeryc7TRJ",
    description: "Link to open jobs for a project linked to a glossary",
  },
  externalProject: {
    defaultMessage: "External project {projectId}",
    id: "OnxK2+x1Hn",
    description: "Label for an external project id when no Hyperlocalise project is linked",
  },
  openInProvider: {
    defaultMessage: "Open in provider",
    id: "eBDA87G8la",
    description: "Link to open a glossary in the external TMS provider",
  },
  moreActions: {
    defaultMessage: "More glossary actions",
    id: "QqxMH3unP2",
    description: "Accessible label for additional glossary row actions",
  },
  termCount: {
    defaultMessage: "{countLabel} terms",
    id: "KMxAKNLBFq",
    description: "Term count shown for a glossary row",
  },
  nameColumn: {
    defaultMessage: "Name",
    id: "/dRL1ccCZi",
    description: "Column header for glossary name",
  },
  sourceLabel: {
    defaultMessage: "Source",
    id: "ccCPhFwO+a",
    description: "Column header identifying where a glossary comes from",
  },
  sourceReadOnly: {
    defaultMessage: "Read-only",
    id: "5mFTWZQPvu",
    description: "Read-only indicator for an externally managed glossary",
  },
  projectsColumn: {
    defaultMessage: "Projects",
    id: "iYCf73JxiN",
    description: "Column header for glossary project assignment",
  },
  languagesLabel: {
    defaultMessage: "Languages",
    id: "uHYoEcEwFx",
    description: "Metadata label for glossary language coverage",
  },
  termsLabel: {
    defaultMessage: "Terms",
    id: "iJ52PdWghi",
    description: "Metadata label for glossary term count",
  },
  updatedLabel: {
    defaultMessage: "Updated",
    id: "ohFSHTwja2",
    description: "Metadata label for glossary update time",
  },
  createdLabel: {
    defaultMessage: "Created",
    id: "wJduDnIsm8",
    description: "Metadata label for a live provider glossary creation time",
  },
  usageLabel: {
    defaultMessage: "Usage",
    id: "oVK9Szp59h",
    description: "Metadata label for glossary workspace usage",
  },
  providerProjectLabel: {
    defaultMessage: "Provider project",
    id: "OmVf26hhof",
    description: "Metadata label for a glossary's live provider project",
  },
  integrationLabel: {
    defaultMessage: "Integration",
    id: "BK7MTjV8FM",
    description: "Metadata label for a live Crowdin glossary integration",
  },
  usedInProjects: {
    defaultMessage: "{count, plural, =0 {Not used yet} one {# project} other {# projects}}",
    id: "qwBzCi54cg",
    description: "Workspace project usage count for a glossary",
  },
  liveApi: {
    defaultMessage: "Live API",
    id: "DbP96xw9zS",
    description: "Badge for a glossary backed by a live provider API",
  },
  connectProvider: {
    defaultMessage: "Connect a provider",
    id: "hYx7Vbi5IN",
    description: "Empty-state button linking to integrations to connect a TMS provider",
  },
  updatedColumn: {
    defaultMessage: "Updated",
    id: "BUtiZG3/df",
    description: "Column with when a glossary last changed and who changed it",
  },
  updatedBy: {
    defaultMessage: "{time} · {name}",
    id: "NSGJUfsb70",
    description:
      "When a glossary last changed and who changed it, such as 2 hours ago · Lena Vogel",
  },
});
