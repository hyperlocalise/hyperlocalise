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

export const signInMessages = defineMessages({
  pageTitle: {
    defaultMessage: "Sign-in & user sync",
    id: "ccGY+ZHtAK",
    description: "Title of the settings page for company sign-in and directory sync",
  },
  pageDescription: {
    defaultMessage:
      "Let people sign in with your company's identity provider, and add and remove them from your directory.",
    id: "/Bqa/Et+QZ",
    description: "Description of the sign-in and user sync settings page",
  },
  loading: {
    defaultMessage: "Loading sign-in settings…",
    id: "5U4Evotami",
    description: "Shown while the sign-in settings load",
  },
  loadFailed: {
    defaultMessage: "Couldn't load sign-in settings",
    id: "tMPBwenNyH",
    description: "Shown when the sign-in settings did not load",
  },
  domainsTitle: {
    defaultMessage: "Domains",
    id: "W1wnHwzTvI",
    description: "Title of the part where admins prove that they own their company domains",
  },
  domainsDescription: {
    defaultMessage:
      "Prove that your company owns its email domain. People can use single sign-on once it is verified.",
    id: "4nrFRC+xKx",
    description: "Explains why a company verifies its domain",
  },
  domainsAdd: {
    defaultMessage: "Verify domain",
    id: "JjD9yX4DCN",
    description: "Button that opens the setup page for company domains",
  },
  domainsEmpty: {
    defaultMessage: "No domain added yet",
    id: "hiG0WDrUCm",
    description: "Shown when the company has no domain yet",
  },
  singleSignOnTitle: {
    defaultMessage: "Single sign-on",
    id: "O99F5s+++o",
    description: "Title of the part where admins connect their identity provider",
  },
  singleSignOnDescription: {
    defaultMessage:
      "People sign in with the account they already have at work, such as Okta, Microsoft Entra ID or Google Workspace.",
    id: "E0C1kNta10",
    description: "Explains single sign-on",
  },
  singleSignOnAdd: {
    defaultMessage: "Set up single sign-on",
    id: "lgr6J6BGtg",
    description: "Button that opens the setup page for single sign-on",
  },
  singleSignOnEmpty: {
    defaultMessage: "Not connected yet",
    id: "WF6UNL2JeY",
    description: "Shown when no identity provider is connected",
  },
  userSyncTitle: {
    defaultMessage: "User sync (SCIM)",
    id: "YsOALq/sGb",
    description:
      "Title of the part where admins connect their directory. SCIM is the name of the standard",
  },
  userSyncDescription: {
    defaultMessage:
      "People join this workspace when you assign them in your directory, and lose access when you remove them. You still choose their roles in Members & Teams.",
    id: "GvNk2Zlltd",
    description: "Explains directory sync. Members & Teams is the name of another settings page",
  },
  userSyncAdd: {
    defaultMessage: "Set up user sync",
    id: "JGwwh/zSHp",
    description: "Button that opens the setup page for directory sync",
  },
  userSyncEmpty: {
    defaultMessage: "Not connected yet",
    id: "3/j/kcbeJu",
    description: "Shown when no directory is connected",
  },
  manage: {
    defaultMessage: "Manage",
    id: "iSx6OAudKT",
    description: "Button that opens the setup page of something that is already connected",
  },
  manageLabel: {
    defaultMessage: "Manage {name}",
    id: "0TuhaOCPsN",
    description:
      "Accessible label of the Manage button. name is the part of the page, such as Single sign-on",
  },
  statusVerified: {
    defaultMessage: "Verified",
    id: "lL9jmd37zG",
    description: "Status of a company domain whose ownership is proven",
  },
  statusConnected: {
    defaultMessage: "Connected",
    id: "rdbBuOsUWy",
    description: "Status of an identity provider or directory that works",
  },
  statusPending: {
    defaultMessage: "Setup not finished",
    id: "wferCXIwBk",
    description: "Status of a domain, identity provider or directory that is not ready yet",
  },
  statusProblem: {
    defaultMessage: "Not working",
    id: "3WBYh4fN83",
    description: "Status of a domain, identity provider or directory that has a problem",
  },
  openFailed: {
    defaultMessage: "Couldn't open the setup page",
    id: "Ohfz4iXB+3",
    description: "Shown when the setup page for domains, single sign-on or user sync did not open",
  },
  enterpriseTitle: {
    defaultMessage: "Available on the Enterprise plan",
    id: "3BivyywbWB",
    description:
      "Title shown when the workspace plan does not include single sign-on and user sync",
  },
  enterpriseDescription: {
    defaultMessage:
      "Enterprise includes single sign-on with SAML or OpenID Connect, and user sync with SCIM.",
    id: "pminuDrVkg",
    description:
      "Says what the Enterprise plan includes. SAML, OpenID Connect and SCIM are names of standards",
  },
  contactSales: {
    defaultMessage: "Contact sales",
    id: "W1ZOSW8xJ/",
    description: "Link to the contact page, to ask about the Enterprise plan",
  },
});
