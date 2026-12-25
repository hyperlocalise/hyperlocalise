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

export const repositorySelectorMessages = defineMessages({
  reposUnavailable: {
    defaultMessage: "Repos unavailable",
    id: "JekhZbjY8c",
    description: "Repository selector label when repositories failed to load",
  },
  noRepos: {
    defaultMessage: "No repos",
    id: "iFmiFrAfXR",
    description: "Repository selector label when the account has no GitHub or GitLab repositories",
  },
  repoPlaceholder: {
    defaultMessage: "Repository",
    id: "3nJQ/U/1eb",
    description: "Repository selector placeholder when no repository is selected yet",
  },
  repoSelectorAria: {
    defaultMessage: "Repositories for this conversation",
    id: "e0yAQ/ZG5V",
    description: "Accessible label for the chat composer button that picks code repositories",
  },
  moreRepositories: {
    defaultMessage: "+{count}",
    id: "SZ3HF6gNMG",
    description: "Badge after the main repository name counting the other selected repositories",
  },
  selectRepositoriesLabel: {
    defaultMessage: "Select up to {max} repositories",
    id: "QA2K/o/5LQ",
    description: "Heading of the chat composer repository menu",
  },
  mainRepository: {
    defaultMessage: "Main",
    id: "EamZ9kXP5L",
    description: "Tag on the first selected repository, which the agent opens as its main checkout",
  },
  useProjectRepositories: {
    defaultMessage: "Use this project's repositories ({count})",
    id: "4RkgEG18eS",
    description: "Menu action that selects every repository linked to the current project",
  },
  clearRepositories: {
    defaultMessage: "Clear selection",
    id: "/cziZ9LK+W",
    description: "Menu action that removes every selected repository",
  },
});
