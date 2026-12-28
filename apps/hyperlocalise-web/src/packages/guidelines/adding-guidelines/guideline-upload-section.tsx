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
import { FileDropArea, FilePickerButton, FileRow } from "@/components/ui/file-drop-area";
import { type ReactNode } from "react";
import { StackIcon, TextTIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";
import { siGoogledrive, siNotion } from "simple-icons";
import { toast } from "sonner";

import { SimpleBrandIcon } from "@/components/integration-logo/simple-brand-icon";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/primitives/cn";
import { Row } from "@/components/ui/layout/row";
import { Title } from "@/components/ui/typography";

import {
  GUIDELINE_EXTERNAL_IMPORT_SOURCES_ENABLED,
  GUIDELINE_UPLOAD_ACCEPT,
  GUIDELINE_UPLOAD_MAX_BYTES,
  type GuidelineUploadActionId,
} from "./guideline-upload-limits";

import { guidelineUploadSectionMessages } from "./guideline-upload-section.messages";

function SharePointMark({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      className={cn("size-4", className)}
    >
      <rect x="3" y="8" width="10" height="10" rx="1.5" fill="#038387" />
      <circle cx="16.5" cy="9.5" r="4.5" fill="#1A9BA1" />
      <circle cx="18.5" cy="15.5" r="3.5" fill="#37C6D0" />
    </svg>
  );
}

function UploadSourceButton({
  icon,
  label,
  onClick,
}: {
  icon: ReactNode;
  label: ReactNode;
  onClick: () => void;
}) {
  return (
    <Button type="button" variant="outline" align="start" onClick={onClick}>
      <span className="inline-flex size-4 shrink-0 items-center justify-center">{icon}</span>
      {label}
    </Button>
  );
}

export type GuidelineUploadSelectedFile = Pick<File, "name" | "size">;

export function GuidelineUploadSection({
  onStartMarkdownText,
  onStartNotion,
  onFilesSelected,
  selectedFile = null,
  showTitle = true,
  allowRemove = true,
  className,
}: {
  onStartMarkdownText?: () => void;
  /** Opens the picker for Notion pages. */
  onStartNotion?: () => void;
  /** Enables file upload. Called with the accepted files, or `[]` when the file is removed. */
  onFilesSelected?: (files: File[]) => void;
  /** The chosen file, owned by the parent. Shows a file row in place of the dropzone. */
  selectedFile?: GuidelineUploadSelectedFile | null;
  /** Hide the section heading when the parent already labels it. */
  showTitle?: boolean;
  /** Hide the remove control when the parent must keep a file (edit). */
  allowRemove?: boolean;
  className?: string;
}) {
  const intl = useIntl();
  const canUploadFiles = onFilesSelected != null;

  const handleAction = (actionId: GuidelineUploadActionId) => {
    switch (actionId) {
      case "google-drive":
      case "sharepoint":
      case "import-website":
        if (GUIDELINE_EXTERNAL_IMPORT_SOURCES_ENABLED) {
          // oxlint-disable-next-line hyperlocalise/no-success-toast -- Behind a flag that is off.
          toast.message(intl.formatMessage(guidelineUploadSectionMessages.comingSoon));
        }
        return;
      case "notion":
        onStartNotion?.();
        return;
      case "markdown-text":
        onStartMarkdownText?.();
        return;
    }
  };

  return (
    <section className={cn("space-y-5", className)}>
      {showTitle ? (
        <Title tagName="h2" typographyRole="card-title" tone="content">
          <FormattedMessage {...guidelineUploadSectionMessages.title} />
        </Title>
      ) : null}

      {canUploadFiles && selectedFile ? (
        <FileRow file={selectedFile} onRemove={allowRemove ? () => onFilesSelected([]) : undefined}>
          <FilePickerButton
            accept={GUIDELINE_UPLOAD_ACCEPT}
            maxSize={GUIDELINE_UPLOAD_MAX_BYTES}
            variant="ghost"
            onFiles={onFilesSelected}
          >
            <FormattedMessage {...guidelineUploadSectionMessages.replaceFile} />
          </FilePickerButton>
        </FileRow>
      ) : null}

      {canUploadFiles && !selectedFile ? (
        <>
          <FileDropArea
            accept={GUIDELINE_UPLOAD_ACCEPT}
            maxSize={GUIDELINE_UPLOAD_MAX_BYTES}
            hint={<FormattedMessage {...guidelineUploadSectionMessages.formats} />}
            onFiles={onFilesSelected}
          />

          <Row spacing="1.5u" alignY="center" textSize="xsmall" textTone="subtle" width="auto">
            <span aria-hidden="true" className="h-px flex-1 bg-border" />
            <FormattedMessage {...guidelineUploadSectionMessages.or} />
            <span aria-hidden="true" className="h-px flex-1 bg-border" />
          </Row>
        </>
      ) : null}

      {onStartMarkdownText ? (
        <div className={cn("flex flex-wrap justify-center gap-2", selectedFile && "hidden")}>
          {GUIDELINE_EXTERNAL_IMPORT_SOURCES_ENABLED ? (
            <>
              <UploadSourceButton
                icon={<SimpleBrandIcon icon={siGoogledrive} colored className="size-4" />}
                label={<FormattedMessage {...guidelineUploadSectionMessages.googleDrive} />}
                onClick={() => handleAction("google-drive")}
              />
              <UploadSourceButton
                icon={<SharePointMark />}
                label={<FormattedMessage {...guidelineUploadSectionMessages.sharepoint} />}
                onClick={() => handleAction("sharepoint")}
              />
              <UploadSourceButton
                icon={<StackIcon className="size-4 text-muted-foreground" />}
                label={<FormattedMessage {...guidelineUploadSectionMessages.importWebsite} />}
                onClick={() => handleAction("import-website")}
              />
            </>
          ) : null}
          {onStartNotion ? (
            <UploadSourceButton
              icon={<SimpleBrandIcon icon={siNotion} colored className="size-4" />}
              label={<FormattedMessage {...guidelineUploadSectionMessages.notion} />}
              onClick={() => handleAction("notion")}
            />
          ) : null}
          <UploadSourceButton
            icon={<TextTIcon className="size-4 text-muted-foreground" />}
            label={<FormattedMessage {...guidelineUploadSectionMessages.markdownText} />}
            onClick={() => handleAction("markdown-text")}
          />
        </div>
      ) : null}
    </section>
  );
}
