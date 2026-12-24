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
import type { ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { ProjectsIcon } from "@/components/ui/app-icons";
import { DeleteDialogAffected } from "@/components/ui/delete-dialog";
import { LoadError } from "@/components/ui/load-error";
import { Skeleton } from "@/components/ui/skeleton";

import { affectedProjectsMessages as messages } from "./affected-projects.messages";

/**
 * The projects that use something, in the `DeleteDialog` that asks before it is deleted. Keep the
 * dialog's button off with `confirmDisabled` until `query` has loaded.
 */
export function AffectedProjects({
  query,
  title,
  none,
  note,
}: {
  query: {
    data?: readonly { projectId: string; projectName: string }[];
    isError: boolean;
    isFetching: boolean;
    refetch: () => unknown;
  };
  /** What happens to them, with the count: "2 projects will stop getting matches from it". */
  title: (count: number) => ReactNode;
  /** Shown when no project uses it. */
  none: ReactNode;
  /** What stays as it is in those projects. */
  note?: ReactNode;
}) {
  const intl = useIntl();
  if (query.data) {
    const count = query.data.length;
    return (
      <DeleteDialogAffected
        title={count === 0 ? none : title(count)}
        items={query.data.map((project) => ({
          id: project.projectId,
          name: project.projectName,
        }))}
        icon={ProjectsIcon}
        note={count === 0 ? null : note}
      />
    );
  }
  if (query.isError) {
    return (
      <LoadError
        size="compact"
        title={<FormattedMessage {...messages.failed} />}
        onRetry={() => void query.refetch()}
        retrying={query.isFetching}
      />
    );
  }
  return <Skeleton height={24} role="status" aria-label={intl.formatMessage(messages.loading)} />;
}
