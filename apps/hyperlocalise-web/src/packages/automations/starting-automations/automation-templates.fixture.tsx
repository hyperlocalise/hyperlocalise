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
import { ClockIcon, GithubLogoIcon, SlackLogoIcon, TranslateIcon } from "@phosphor-icons/react";

import type { AutomationTemplate } from "./automation-template";

const github = { label: "GitHub push", icon: <GithubLogoIcon aria-hidden className="size-3.5" /> };
const slack = { label: "Slack", icon: <SlackLogoIcon aria-hidden className="size-3.5" /> };
const daily = { label: "Daily", icon: <ClockIcon aria-hidden className="size-3.5" /> };
const translate = {
  label: "Translate with agent",
  icon: <TranslateIcon aria-hidden className="size-3.5" />,
};

export const automationTemplates: AutomationTemplate[] = [
  {
    id: "validate",
    name: "Validate localisation on push",
    description: "Check changed locale files on every push and post what is missing to Slack.",
    categories: ["popular", "quality"],
    icon: <GithubLogoIcon aria-hidden className="size-4" />,
    steps: [github, slack],
    href: "#validate",
  },
  {
    id: "daily-translate",
    name: "Translate new content daily",
    description: "Pick up new source content each morning and translate it with the agent.",
    categories: ["popular", "source-content"],
    icon: <ClockIcon aria-hidden className="size-4" />,
    steps: [daily, translate, slack],
    href: "#daily-translate",
  },
  {
    id: "release-notes",
    name: "Translate release notes",
    description: "Translate the notes of each release before it goes out.",
    categories: ["release"],
    icon: <GithubLogoIcon aria-hidden className="size-4" />,
    steps: [github, translate],
    href: null,
  },
];
