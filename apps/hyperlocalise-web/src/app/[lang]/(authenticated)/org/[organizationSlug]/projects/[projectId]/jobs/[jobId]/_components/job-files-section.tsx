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
import Link from "next/link";
import { useState } from "react";
import { FormattedMessage } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Row } from "@/components/ui/layout/row";
import { List, ListItem } from "@/components/ui/list";
import { Title } from "@/components/ui/typography";
import { DEFAULT_PROJECT_BRANCH_NAME } from "@/lib/projects/branches/project-branch-name";
import { UrgentBadge } from "@/packages/jobs/tracking-jobs/urgent-badge";

import type { JobFile } from "./job-detail-types";
import { WorkspaceJobUrgentField } from "./workspace-job-urgent-field";
import { jobUrgentFieldMessages as messages } from "@/packages/jobs/editing-jobs/job-urgent-field.messages";

const SHOWN_FILES = 50;

/** The editor on one file of the job, with only the job's strings. */
function fileHref(contentEditorHref: string, file: JobFile) {
  const [path, query = ""] = contentEditorHref.split("?");
  const params = new URLSearchParams(query);
  params.set("sourcePath", file.path);
  return `${path}?${params.toString()}`;
}

/**
 * The files of a job on chosen strings, urgent ones first. A manager marks each as urgent; other
 * people see which ones are.
 */
export function JobFilesSection({
  organizationSlug,
  jobId,
  files,
  contentEditorHref,
  canMarkUrgent,
  showUrgent,
  queryKey,
  disabled,
}: {
  organizationSlug: string;
  jobId: string;
  files: readonly JobFile[];
  /** Null while the reader cannot open the job's strings. */
  contentEditorHref: string | null;
  canMarkUrgent: boolean;
  /** False once the job is finished, when nothing in it is urgent any more. */
  showUrgent: boolean;
  queryKey: readonly unknown[];
  disabled?: boolean;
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
        <FormattedMessage {...messages.filesHeading} />
      </Title>
      <List variant="divided" density="compact" size="small">
        {shown.map((file) => {
          const folder = shortFolderPath(splitFilePath(file.path).folders);
          return (
            <ListItem key={file.id}>
              <Row spacing="1u" alignY="center" constrainChildren={false}>
                <FileLabel
                  path={file.path}
                  render={
                    contentEditorHref ? (
                      <Link href={fileHref(contentEditorHref, file)} />
                    ) : undefined
                  }
                  detail={
                    <>
                      <FormattedMessage
                        {...messages.fileStrings}
                        values={{ count: file.stringCount }}
                      />
                      {folder ? ` \u00b7 ${folder}` : null}
                    </>
                  }
                >
                  {file.branch !== DEFAULT_PROJECT_BRANCH_NAME ? (
                    <Row tagName="span" spacing="0" constrainChildren={false}>
                      <Badge variant="secondary" size="xs" font="mono">
                        {file.branch}
                      </Badge>
                    </Row>
                  ) : null}
                </FileLabel>
                {canMarkUrgent ? (
                  <Column tagName="span" width="9rem" alignY="center">
                    <WorkspaceJobUrgentField
                      organizationSlug={organizationSlug}
                      jobId={jobId}
                      urgent={file.urgent}
                      file={file}
                      queryKey={queryKey}
                      disabled={disabled}
                    />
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
          <FormattedMessage {...messages.showAllFiles} values={{ count: files.length }} />
        </Button>
      ) : null}
    </Box>
  );
}
