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
import { observer } from "mobx-react-lite";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { FileRow } from "@/components/ui/file-drop-area";
import { FileProgressIcon } from "@/components/ui/file-progress-icon";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List, ListItem } from "@/components/ui/list";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { formatPercentDone } from "@/lib/primitives/percent-done";

import {
  uploadsTogether,
  type FollowedUpload,
  type FollowedUploadsStore,
} from "./followed-uploads-store";
import { uploadsSignMessages as messages } from "./uploads-sign.messages";

/**
 * Uploads that go on after their page was left, in the app's header: the outline around a file's
 * icon and the percent. Its card lists the files. Shows nothing while there are none.
 */
export const UploadsSign = observer(function UploadsSign({
  store,
  renderLink,
}: {
  store: FollowedUploadsStore;
  /** A link to the page an upload was started on. */
  renderLink: (href: string) => ReactElement;
}) {
  const intl = useIntl();
  const uploads = store.shown;
  const files = store.files;
  const { progress, failed, name } = uploadsTogether(files);
  const hasEnded = progress.state === "done" || progress.state === "failed";
  const count = files.length;
  let label = intl.formatMessage(messages.uploading, { count });
  if (hasEnded) {
    label =
      failed > 0
        ? intl.formatMessage(messages.failed, { count: failed })
        : intl.formatMessage(messages.uploaded, { count });
  }

  return (
    <Box flexSize="fixed">
      {/* Always there: a screen reader only reads what changes in a region it knows. */}
      <VisuallyHidden role="status">{count > 0 ? label : ""}</VisuallyHidden>
      {count > 0 ? (
        <Popover
          presentation="auto"
          open={store.isReading}
          onOpenChange={(isOpen) => store.setReading(isOpen)}
        >
          <PopoverTrigger
            render={
              <Button
                type="button"
                variant="outline"
                size="sm"
                tone={hasEnded && failed > 0 ? "critical" : undefined}
              />
            }
          >
            <FileProgressIcon size="small" path={name} progress={progress} />
            {progress.state === "sending" ? (
              <>
                <VisuallyHidden>{label}</VisuallyHidden>
                <Text tagName="span" size="inherit" tone="inherit" numeric="tabular">
                  {formatPercentDone(intl, progress.sent * 100)}
                </Text>
              </>
            ) : (
              <VisuallyHidden below="medium">
                {hasEnded ? label : intl.formatMessage(messages.finishing)}
              </VisuallyHidden>
            )}
          </PopoverTrigger>
          <PopoverContent align="end" width="xl" spacing="1.5u">
            <PopoverTitle>{label}</PopoverTitle>
            {uploads.map((upload) => (
              <UploadCard
                key={upload.id}
                upload={upload}
                renderLink={renderLink}
                onOpenPage={() => store.setReading(false)}
                onDismiss={() => store.dismiss(upload)}
              />
            ))}
          </PopoverContent>
        </Popover>
      ) : null}
    </Box>
  );
});

const UploadCard = observer(function UploadCard({
  upload,
  renderLink,
  onOpenPage,
  onDismiss,
}: {
  upload: FollowedUpload;
  renderLink: (href: string) => ReactElement;
  onOpenPage: () => void;
  onDismiss: () => void;
}) {
  const { page, href, projectName } = upload.info;
  return (
    <Rows spacing="0.5u">
      {projectName ? (
        <Text size="xsmall" tone="subtle" lineClamp={1}>
          {projectName}
        </Text>
      ) : null}
      <List variant="divided" density="compact" size="small" maxHeight="medium">
        {upload.files.map((file) => (
          <ListItem key={file.key}>
            <FileRow
              frame="none"
              file={file}
              progress={file.progress}
              problem={
                file.progress.state === "failed"
                  ? (file.problem ?? <FormattedMessage {...messages.noReason} />)
                  : undefined
              }
            />
          </ListItem>
        ))}
      </List>
      {upload.hasEnded && upload.failed > 0 ? (
        <Text size="xsmall" tone="subtle">
          <FormattedMessage {...messages.addAgain} />
        </Text>
      ) : null}
      <Row spacing="1u">
        <Button variant="outline" size="sm" render={renderLink(href)} onClick={onOpenPage}>
          <FormattedMessage
            {...(page === "files" ? messages.openFiles : messages.openScreenshots)}
          />
        </Button>
        {upload.hasEnded ? (
          <Button type="button" variant="ghost" size="sm" onClick={onDismiss}>
            <FormattedMessage {...messages.clear} />
          </Button>
        ) : null}
      </Row>
    </Rows>
  );
});
