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
import { FormattedMessage } from "react-intl";

import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { EmptyScene } from "@/components/ui/empty-scene";

import { projectFilesPageContentMessages as messages } from "./project-files-page-content.messages";

/** The files area of a project that has no files yet. */
export function ProjectFilesEmpty({
  isProviderProject,
  canUpload,
}: {
  isProviderProject: boolean;
  canUpload: boolean;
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
    </Empty>
  );
}
