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
import type { IntlShape } from "react-intl";

import { choosingTriggersMessages as messages } from "./choosing-triggers.messages";

/** A repository the workspace can use in an automation. */
export type GithubRepositoryOption = {
  id: string;
  fullName: string;
  enabled: boolean;
  archived: boolean;
  defaultBranch: string | null;
};

export function formatRepositoryOptionLabel(intl: IntlShape, repository: GithubRepositoryOption) {
  if (repository.enabled) {
    return repository.fullName;
  }

  return intl.formatMessage(messages.repositoryDisabledSuffix, {
    name: repository.fullName,
  });
}

export function selectedRepositoryLabel(
  intl: IntlShape,
  repositoryId: string,
  repositories: GithubRepositoryOption[],
  placeholder?: string,
) {
  if (!repositoryId) {
    return placeholder ?? intl.formatMessage(messages.selectRepository);
  }

  return (
    repositories.find((repository) => repository.id === repositoryId)?.fullName ??
    intl.formatMessage(messages.unknownRepository)
  );
}
