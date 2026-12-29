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
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { FileRow } from "@/components/ui/file-drop-area";
import { FloatingNotice } from "@/components/ui/floating-notice";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { List, ListItem } from "@/components/ui/list";
import { Progress } from "@/components/ui/progress";
import { Text, Title } from "@/components/ui/typography";
import type { GalleryUpload } from "@/packages/screenshots/describing-screenshots/gallery";
import { CaptureProblems } from "@/packages/screenshots/managing-captures/capture-problems";

import { screenshotsPageMessages as messages } from "./screenshots-page.messages";

/** How much of a file is on the server, from 0 to 1. */
function sentShare({ progress }: GalleryUpload) {
  switch (progress.state) {
    case "sending":
      return progress.sent;
    case "finishing":
    case "done":
      return 1;
    default:
      return 0;
  }
}

/** The files people just added, how far each one is, and why one was refused. */
export function UploadQueue({
  uploads,
  onClearUploads,
}: {
  uploads: GalleryUpload[];
  onClearUploads: () => void;
}) {
  const intl = useIntl();
  // Refused and failed files will not arrive, so the bar does not wait for them.
  const arriving = uploads.filter((row) => row.progress.state !== "failed");
  const failed = uploads.length - arriving.length;
  const done = arriving.filter((row) => row.progress.state === "done").length;
  const totalBytes = arriving.reduce((sum, row) => sum + row.size, 0);
  const sentBytes = arriving.reduce((sum, row) => sum + row.size * sentShare(row), 0);
  const summary = intl.formatMessage(messages.uploadsTitle, { done, total: uploads.length });

  return (
    <FloatingNotice label={intl.formatMessage(messages.uploadQueueTitle)}>
      <Box
        display="flex"
        flexDirection="column"
        spacing="1u"
        border="bottom"
        paddingX="2u"
        paddingY="1.5u"
      >
        <Row spacing="1u" alignX="spaceBetween">
          <Title tagName="h2" typographyRole="card-title">
            <FormattedMessage {...messages.uploadQueueTitle} />
          </Title>
          {done === arriving.length ? (
            <Button size="xs" variant="ghost" onClick={onClearUploads}>
              <FormattedMessage {...messages.clearUploads} />
            </Button>
          ) : null}
        </Row>
        <Text size="xsmall" tone="subtle" aria-live="polite">
          {summary}
          {failed > 0 ? (
            <Text tagName="span" tone="critical" size="inherit">
              {" · "}
              <FormattedMessage {...messages.uploadsFailedCount} values={{ failed }} />
            </Text>
          ) : null}
        </Text>
        <Progress
          value={totalBytes > 0 ? (sentBytes / totalBytes) * 100 : 0}
          aria-label={summary}
          size="medium"
        />
      </Box>
      <List variant="divided" density="compact" size="small" maxHeight="medium">
        {uploads.map((row) => (
          <ListItem key={row.id}>
            <Box paddingX="2u">
              <FileRow
                frame="none"
                file={row}
                progress={row.progress}
                detail={
                  row.progress.state === "done" && row.unresolvedCount ? (
                    <Text tagName="span" size="inherit" tone="warn">
                      <FormattedMessage
                        {...messages.needStrings}
                        values={{ count: row.unresolvedCount }}
                      />
                    </Text>
                  ) : undefined
                }
                problem={row.problem}
              />
              {row.problems?.length ? (
                // In line with the name, which stands after the icon.
                <Box paddingStart="6u" textSize="xsmall" textTone="critical">
                  <CaptureProblems problems={row.problems} />
                </Box>
              ) : null}
            </Box>
          </ListItem>
        ))}
      </List>
    </FloatingNotice>
  );
}
