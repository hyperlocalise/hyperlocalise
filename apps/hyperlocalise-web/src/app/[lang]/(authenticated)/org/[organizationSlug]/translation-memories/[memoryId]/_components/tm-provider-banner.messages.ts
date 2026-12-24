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

export const tmProviderBannerMessages = defineMessages({
  live: {
    defaultMessage: "Read from {provider}",
    id: "vFBOKXfwG3",
    description:
      "First part of the banner on a translation memory that is read live from an external provider such as Crowdin",
  },
  synced: {
    defaultMessage: "Synced from {provider}",
    id: "5hUk0MfraM",
    description:
      "First part of the banner on a translation memory that was copied from an external provider such as Crowdin",
  },
  lastSynced: {
    defaultMessage: "Last synced {time}",
    id: "njt2knHc8f",
    description:
      "When a translation memory was last read from its provider, such as Last synced 12 min ago",
  },
  neverSynced: {
    defaultMessage: "Not synced yet",
    id: "rRxVAJzATM",
    description: "Shown when a translation memory was never read from its provider",
  },
  liveEdits: {
    defaultMessage: "Make changes in {provider}, then refresh to see them here.",
    id: "OUr/GVrLuQ",
    description: "Explains that a provider translation memory cannot be edited here",
  },
  syncedEdits: {
    defaultMessage: "You can only make changes in {provider}.",
    id: "pJ8ddaWdc0",
    description: "Explains that a translation memory copied from a provider cannot be edited here",
  },
  open: {
    defaultMessage: "Open in {provider}",
    id: "nEGQaHaszQ",
    description: "Link that opens a translation memory in its provider",
  },
  refresh: {
    defaultMessage: "Refresh",
    id: "hI+xl804Jh",
    description: "Button that reads a translation memory from its provider again",
  },
  refreshed: {
    defaultMessage: "Memory refreshed",
    id: "WnUewZPb/1",
    description: "Message after a translation memory was read from its provider again",
  },
  failedTitle: {
    defaultMessage: "Last sync failed {time}",
    id: "LO/99zdP6D",
    description:
      "Heading of the banner when a translation memory could not be read from its provider, such as Last sync failed 2 hours ago",
  },
  failedNow: {
    defaultMessage: "This memory could not be read from {provider}",
    id: "auI0fegoSr",
    description:
      "Heading of the banner when a translation memory could not be read from its provider and the time is not known",
  },
  reasonConnection: {
    defaultMessage: "The connection to {provider} is missing or has expired.",
    id: "ZH9eKXauIf",
    description: "Why a translation memory could not be read from its provider",
  },
  reasonTimeout: {
    defaultMessage: "{provider} took too long to answer.",
    id: "v11q934qpB",
    description: "Why a translation memory could not be read from its provider",
  },
  reasonUnreachable: {
    defaultMessage: "{provider} did not answer or reported a problem.",
    id: "OnAS3XTQn4",
    description: "Why a translation memory could not be read from its provider",
  },
  reasonUnsupported: {
    defaultMessage: "This connection to {provider} cannot read translation memories.",
    id: "rmac1qfTe1",
    description: "Why a translation memory could not be read from its provider",
  },
  reasonOther: {
    defaultMessage: "Something went wrong while reading from {provider}.",
    id: "JqY+GQjjkR",
    description:
      "Why a translation memory could not be read from its provider, when the reason is not known",
  },
  outOfDate: {
    defaultMessage: "What you see may be out of date.",
    id: "d9nOKSwU4G",
    description: "Warning after a translation memory could not be read from its provider",
  },
  lastSuccess: {
    defaultMessage: "Last successful sync: {time}",
    id: "5kc/cxlXfG",
    description: "When a translation memory was last read from its provider without an error",
  },
  reconnect: {
    defaultMessage: "Reconnect",
    id: "sgmo8kfFEG",
    description:
      "Link to the integrations page, to connect the provider of a translation memory again",
  },
  askAdmin: {
    defaultMessage: "Ask a workspace admin to reconnect {provider}.",
    id: "pROmYvlDJ9",
    description: "Shown instead of the Reconnect link to people who may not change integrations",
  },
  entriesTitle: {
    defaultMessage: "The entries stay in {provider}",
    id: "/93e5am0/C",
    description:
      "Heading in place of the entries of a translation memory that is read live from a provider",
  },
  entriesDescription: {
    defaultMessage:
      "Editor suggestions still search this memory. Open it in {provider} to browse or change its entries.",
    id: "gffytzLQSL",
    description: "Explains why a live provider translation memory lists no entries",
  },
  fallbackTitle: {
    defaultMessage: "Provider memory",
    id: "sRXvbgwrkO",
    description: "Page heading when the name of a provider translation memory could not be read",
  },
  providerFallback: {
    defaultMessage: "the provider",
    id: "7pjRL3yeVc",
    description: "Name used in sentences when the provider of a translation memory is not known",
  },
});
