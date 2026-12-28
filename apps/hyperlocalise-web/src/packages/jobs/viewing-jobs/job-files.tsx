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
import { shortFolderPath, splitFilePath } from "@/components/ui/file-path";
import { FileLabel } from "@/components/ui/file-label";
import { type ComponentProps, type ReactElement, type ReactNode, useState } from "react";
import { FormattedMessage } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Row } from "@/components/ui/layout/row";
import { List, ListItem } from "@/components/ui/list";
import { Title } from "@/components/ui/typography";
import { UrgentBadge } from "@/packages/jobs/tracking-jobs/urgent-badge";

import { jobFilesMessages as messages } from "./job-files.messages";

export type JobFile = {
  id: string;
  path: string;
  /** The branch the file is on, or null on the main one. */
  branch: string | null;
  stringCount: number;
  urgent: boolean;
};

const SHOWN_FILES = 50;

/** The files that the chosen strings of a job are in, urgent ones first. */
export function JobFiles({
  files,
  showUrgent,
  renderLink,
  renderUrgentField,
}: {
  files: readonly JobFile[];
  /** False once the job is finished, when nothing in it is urgent any more. */
  showUrgent: boolean;
  /** The link to the strings of a file. Left out while the reader can't open them. */
  renderLink?: (file: JobFile) => ReactElement<ComponentProps<"a">>;
  /** What marks a file as urgent. Left out for people who only see which ones are. */
  renderUrgentField?: (file: JobFile) => ReactNode;
}) {
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? files : files.slice(0, SHOWN_FILES);

  return (
    <Box
      tagName="section"
      display="flex"
      flexDirection="column"
      spacing="1u"
      borderRadius="medium"
      border="standard"
      background="surface"
      padding="2u"
    >
      <Title tagName="h2" typographyRole="card-title">
        <FormattedMessage {...messages.heading} />
      </Title>
      <List variant="divided" density="compact" size="small">
        {shown.map((file) => {
          const folder = shortFolderPath(splitFilePath(file.path).folders);
          return (
            <ListItem key={file.id}>
              <Row spacing="1u" alignY="center" constrainChildren={false}>
                <FileLabel
                  path={file.path}
                  render={renderLink?.(file)}
                  detail={
                    <>
                      <FormattedMessage
                        {...messages.strings}
                        values={{ count: file.stringCount }}
                      />
                      {folder ? ` \u00b7 ${folder}` : null}
                    </>
                  }
                >
                  {file.branch ? (
                    <Row tagName="span" spacing="0" constrainChildren={false}>
                      <Badge variant="secondary" size="xs" font="mono">
                        {file.branch}
                      </Badge>
                    </Row>
                  ) : null}
                </FileLabel>
                {renderUrgentField ? (
                  <Column tagName="span" width="9rem" alignY="center">
                    {renderUrgentField(file)}
                  </Column>
                ) : showUrgent && file.urgent ? (
                  <UrgentBadge />
                ) : null}
              </Row>
            </ListItem>
          );
        })}
      </List>
      {shown.length < files.length ? (
        <Button variant="ghost" size="sm" width="content" onClick={() => setShowAll(true)}>
          <FormattedMessage {...messages.showAll} values={{ count: files.length }} />
        </Button>
      ) : null}
    </Box>
  );
}
