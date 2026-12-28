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
import type { ReactElement } from "react";
import { FormattedMessage } from "react-intl";

import { SyncIcon } from "@/components/ui/app-icons";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { EmptyScene } from "@/components/ui/empty-scene";

import { projectFilesEmptyMessages as messages } from "./project-files-empty.messages";

/** The files area of a project that has no files yet. */
export function ProjectFilesEmpty({
  isProviderProject,
  canUpload,
  syncLink,
}: {
  isProviderProject: boolean;
  canUpload: boolean;
  /** An empty link to the project's Sync page, for people who may add files. */
  syncLink?: ReactElement;
}) {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyScene scene="files" />
        <EmptyTitle>
          <FormattedMessage {...messages.noFilesYet} />
        </EmptyTitle>
        {isProviderProject || canUpload ? (
          <EmptyDescription>
            <FormattedMessage
              {...(isProviderProject ? messages.noProviderFiles : messages.noNativeFiles)}
            />
          </EmptyDescription>
        ) : null}
      </EmptyHeader>
      {syncLink && canUpload && !isProviderProject ? (
        <EmptyContent>
          <Button variant="outline" size="sm" render={syncLink}>
            <SyncIcon data-icon="inline-start" />
            <FormattedMessage {...messages.openSync} />
          </Button>
        </EmptyContent>
      ) : null}
    </Empty>
  );
}
