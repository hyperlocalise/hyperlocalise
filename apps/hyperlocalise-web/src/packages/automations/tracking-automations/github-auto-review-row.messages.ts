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

export const githubAutoReviewRowMessages = defineMessages({
  rowTitle: {
    defaultMessage: "GitHub Auto-review",
    id: "5ULJLorB2I",
    description: "Name of the built-in GitHub Auto-review row above the automations list",
  },
  builtIn: {
    defaultMessage: "Built in",
    id: "UlmKeEk9jf",
    description: "Badge saying GitHub Auto-review comes with every workspace",
  },
  rowDescription: {
    defaultMessage: "Reviews pull requests for localisation issues.",
    id: "8agMI5ik44",
    description: "One-line description of GitHub Auto-review above the automations list",
  },
  stateOn: {
    defaultMessage: "On · {count, plural, one {# repository} other {# repositories}}",
    id: "03+o57Xlgo",
    description: "GitHub Auto-review is turned on, with how many repositories it reviews",
  },
  stateOff: {
    defaultMessage: "Off",
    id: "SU+1M/5QGg",
    description: "GitHub Auto-review is turned off",
  },
  title: {
    defaultMessage: "Auto-review",
    id: "8Fgee/wHWH",
    description: "Title of the built-in GitHub Auto-review automation",
  },
  description: {
    defaultMessage:
      "Review pull requests for localisation issues and post one sticky comment when a pull request opens, updates, or is marked ready.",
    id: "Z1pfbdxKYT",
    description: "Description of GitHub Auto-review on the Automations page",
  },
  mentionNote: {
    defaultMessage:
      "@hyperlocalise review runs the same review on demand and uses this additional prompt, even when Auto-review is off. Extra text after review is ignored.",
    id: "w8MNmtWiyM",
    description: "Note that mention review shares the Auto-review prompt",
  },
  enabledLabel: {
    defaultMessage: "Turn on Auto-review",
    id: "7r62qIM5Wx",
    description: "Switch label that turns GitHub Auto-review on or off",
  },
  repositoriesLabel: {
    defaultMessage: "Repositories",
    id: "GeFETht+my",
    description: "Heading of the repositories that Auto-review can be turned on for",
  },
  additionalPromptLabel: {
    defaultMessage: "Additional prompt",
    id: "K4rbhysR0U",
    description: "Label for the shared Auto-review additional prompt",
  },
  additionalPromptPlaceholder: {
    defaultMessage: "Extra localisation review instructions for this workspace.",
    id: "IbdnUqB3uf",
    description: "Placeholder for the Auto-review additional prompt textarea",
  },
  noGithub: {
    defaultMessage: "Connect GitHub in Integrations to choose repositories.",
    id: "Bn0C5KWma3",
    description: "Empty state when the workspace has no GitHub repositories",
  },
  noEnabledRepos: {
    defaultMessage: "Turn on a GitHub repository in Integrations to use Auto-review.",
    id: "WqkLSSYAYj",
    description: "Empty state when GitHub repos exist but none are enabled",
  },
  integrationsLink: {
    defaultMessage: "Open Integrations",
    id: "Df4sRuRJe/",
    description: "Link from Auto-review settings to the Integrations page",
  },
  tryAgain: {
    defaultMessage: "Try again",
    id: "FoULwcbr/4",
    description: "Button that saves an Auto-review setting again after it failed",
  },
  discardTitle: {
    defaultMessage: "Discard this prompt?",
    id: "g75JWdsgxn",
    description: "Question when people close Auto-review settings with a prompt they didn't save",
  },
  discardDescription: {
    defaultMessage: "What you typed will be lost.",
    id: "xIt5ZYEkK4",
    description: "Explains what happens when people discard the Auto-review prompt they typed",
  },
  keepEditing: {
    defaultMessage: "Keep editing",
    id: "ttXn/1MDpK",
    description: "Button that goes back to the Auto-review prompt people typed",
  },
  discard: {
    defaultMessage: "Discard",
    id: "OmWBWJeQf8",
    description: "Button that closes Auto-review settings without saving the prompt",
  },
  saveError: {
    defaultMessage: "Couldn't save the Auto-review settings.",
    id: "JMubSXU7b9",
    description: "Toast when Auto-review settings fail to save",
  },
  loadError: {
    defaultMessage: "Couldn't load the auto-review settings.",
    id: "/MyFVYTDt/",
    description: "Error title when Auto-review settings fail to load",
  },
  configure: {
    defaultMessage: "Configure",
    id: "zlI6VpVvWz",
    description: "Button that opens Auto-review configuration",
  },
});
