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
import Link from "next/link";
import { useState } from "react";
import { FormattedMessage } from "react-intl";

import { ProjectFilesIcon } from "@/components/ui/app-icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Row } from "@/components/ui/layout/row";
import { List, ListItem } from "@/components/ui/list";
import { Text, Title } from "@/components/ui/typography";
import { DEFAULT_PROJECT_BRANCH_NAME } from "@/lib/projects/branches/project-branch-name";

import { UrgentBadge } from "../../../../../jobs/_components/urgent-badge";
import type { JobFile } from "./job-detail-types";
import { JobUrgentField } from "./job-urgent-field";
import { jobUrgentFieldMessages as messages } from "./job-urgent-field.messages";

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
        {shown.map((file) => (
          <ListItem key={file.id}>
            <Row spacing="1u" alignY="center" constrainChildren={false}>
              <ProjectFilesIcon aria-hidden className="size-4 shrink-0 text-subtle-foreground" />
              <Text tagName="span" minWidth="0" flexSize="grow" lineClamp={1} size="inherit">
                {contentEditorHref ? (
                  <Link
                    href={fileHref(contentEditorHref, file)}
                    className="font-medium text-foreground underline-offset-4 hover:underline"
                  >
                    {file.path}
                  </Link>
                ) : (
                  file.path
                )}
              </Text>
              {file.branch !== DEFAULT_PROJECT_BRANCH_NAME ? (
                <Badge variant="secondary" size="xs" font="mono">
                  {file.branch}
                </Badge>
              ) : null}
              <Text tagName="span" flexSize="fixed" size="xsmall" tone="subtle" numeric="tabular">
                <FormattedMessage {...messages.fileStrings} values={{ count: file.stringCount }} />
              </Text>
              {canMarkUrgent ? (
                <Column tagName="span" width="9rem" alignY="center">
                  <JobUrgentField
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
        ))}
      </List>
      {shown.length < files.length ? (
        <Button variant="ghost" size="sm" width="content" onClick={() => setShowAll(true)}>
          <FormattedMessage {...messages.showAllFiles} values={{ count: files.length }} />
        </Button>
      ) : null}
    </Box>
  );
}
