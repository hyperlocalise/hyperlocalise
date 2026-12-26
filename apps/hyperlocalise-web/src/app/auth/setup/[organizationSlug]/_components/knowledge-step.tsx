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
import { GlossariesIcon, TranslationMemoriesIcon } from "@/components/ui/app-icons";
import { IconTile } from "@/components/ui/icon-tile";
import { Box } from "@/components/ui/layout/box";
import { formatFileSize } from "@/components/ui/format-file-size";
import type { ReactNode } from "react";
import { observer } from "mobx-react-lite";
import { UploadSimpleIcon, XIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { FilePickerButton } from "@/components/ui/file-drop-area";
import type { FileProgress } from "@/components/ui/file-progress";
import { FileProgressIcon } from "@/components/ui/file-progress-icon";
import { FileProgressText } from "@/components/ui/file-progress-text";
import { WorkspaceSetupHeadline } from "@/components/workspace-setup/workspace-setup-layout";
import { MEMORY_IMPORT_EXTENSIONS } from "@/lib/memory/interchange-formats";

import {
  GLOSSARY_IMPORT_EXTENSIONS,
  type KnowledgeFileError,
  type KnowledgeImportStatus,
  type KnowledgeKind,
} from "../store/workspace-setup-store";
import {
  useWorkspaceSetupController,
  useWorkspaceSetupStore,
} from "../store/workspace-setup-store-context";
import { workspaceSetupMessages as messages } from "./workspace-setup.messages";

/** One file to import: pick it, see it, take it back. Prop-driven so it stays reusable. */
export function KnowledgeFileSlot({
  icon,
  label,
  hint,
  accept,
  file,
  status,
  progress,
  error,
  disabled,
  onPick,
}: {
  icon: ReactNode;
  label: ReactNode;
  hint: ReactNode;
  accept: string;
  file: { name: string; size: number } | null;
  status: KnowledgeImportStatus;
  /** How far the file is, from when its import starts. */
  progress?: FileProgress;
  error: string | null;
  disabled: boolean;
  onPick: (file: File | null) => void;
}) {
  const intl = useIntl();
  const locked = disabled || status === "importing" || status === "imported";

  return (
    <Rows spacing="1u">
      <Box
        display="flex"
        alignY="center"
        spacing="1.5u"
        padding="1.5u"
        border="standard"
        borderRadius="panel"
        borderTone={error ? "critical" : "standard"}
        borderStyle={file ? undefined : "dashed"}
        background={file ? "canvas" : "muted"}
      >
        {file ? (
          <FileProgressIcon path={file.name} progress={progress ?? { state: "picked" }} />
        ) : (
          <IconTile tone="content" size="xl">
            {icon}
          </IconTile>
        )}
        <Box display="flex" flexDirection="column" spacing="0.25u" flexSize="fill">
          <Text size="small" weight="medium">
            {label}
          </Text>
          <Text size="small" tone="subtle" lineClamp={1}>
            {!file ? (
              hint
            ) : status === "importing" && progress ? (
              <FileProgressText size={file.size} progress={progress} />
            ) : (
              `${file.name} · ${formatFileSize(intl, file.size)}`
            )}
          </Text>
        </Box>
        {status === "importing" ? null : status === "imported" ? (
          <Text tagName="span" size="small" tone="positive">
            <FormattedMessage {...messages.imported} />
          </Text>
        ) : file ? (
          <Button
            type="button"
            variant="quiet"
            size="icon-sm"
            disabled={locked}
            aria-label={intl.formatMessage(messages.removeFile, { name: file.name })}
            onClick={() => onPick(null)}
          >
            <XIcon aria-hidden />
          </Button>
        ) : (
          // The slot itself says what is wrong with a file it can't take.
          <FilePickerButton
            accept={accept}
            includeRefused
            disabled={locked}
            onFiles={([picked]) => onPick(picked ?? null)}
          >
            <UploadSimpleIcon aria-hidden />
            <FormattedMessage {...messages.chooseFile} />
          </FilePickerButton>
        )}
      </Box>
      {error ? (
        <Text size="small" tone="critical" role="alert">
          {error}
        </Text>
      ) : null}
    </Rows>
  );
}

const fileErrorMessages = {
  glossary: {
    unsupported_format: messages.glossaryFileUnsupported,
    file_too_large: messages.fileTooLarge,
  },
  memory: {
    unsupported_format: messages.memoryFileUnsupported,
    file_too_large: messages.fileTooLarge,
  },
} satisfies Record<KnowledgeKind, Record<KnowledgeFileError, unknown>>;

const ConnectedKnowledgeSlot = observer(function ConnectedKnowledgeSlot({
  kind,
}: {
  kind: KnowledgeKind;
}) {
  const intl = useIntl();
  const store = useWorkspaceSetupStore();
  const entry = store.knowledgeImport(kind);
  const fileError = store.knowledgeFileErrors[kind];
  const extensions = kind === "glossary" ? GLOSSARY_IMPORT_EXTENSIONS : MEMORY_IMPORT_EXTENSIONS;

  return (
    <KnowledgeFileSlot
      icon={
        kind === "glossary" ? (
          <GlossariesIcon aria-hidden className="size-4" />
        ) : (
          <TranslationMemoriesIcon aria-hidden className="size-4" />
        )
      }
      label={
        <FormattedMessage
          {...(kind === "glossary" ? messages.glossaryLabel : messages.memoryLabel)}
        />
      }
      hint={
        <FormattedMessage
          {...(kind === "glossary" ? messages.glossaryHint : messages.memoryHint)}
        />
      }
      accept={extensions.map((extension) => `.${extension}`).join(",")}
      file={entry.file}
      status={entry.status}
      progress={entry.progress}
      error={fileError ? intl.formatMessage(fileErrorMessages[kind][fileError]) : entry.error}
      disabled={store.isImportingKnowledge}
      onPick={(file) => store.setKnowledgeFile(kind, file)}
    />
  );
});

export const KnowledgeStep = observer(function KnowledgeStep() {
  const store = useWorkspaceSetupStore();
  const controller = useWorkspaceSetupController();
  const busy = store.isImportingKnowledge;

  return (
    <>
      <WorkspaceSetupHeadline
        title={<FormattedMessage {...messages.knowledgeTitle} />}
        detail={
          <FormattedMessage
            {...messages.knowledgeDetail}
            values={{ project: store.project?.name ?? "" }}
          />
        }
      />
      <Box width="full" maxWidth="step" display="flex" flexDirection="column" spacing="1.5u">
        <ConnectedKnowledgeSlot kind="glossary" />
        <ConnectedKnowledgeSlot kind="memory" />
      </Box>
      <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
        <Button
          type="button"
          size="lg"
          pending={busy}
          pendingLabel={<FormattedMessage {...messages.importing} />}
          onClick={() =>
            store.hasKnowledgeFiles ? void controller.importKnowledge() : store.skipKnowledge()
          }
        >
          <FormattedMessage
            {...(store.hasKnowledgeFiles ? messages.importAndContinue : messages.continue)}
          />
        </Button>
        {store.hasKnowledgeFiles ? (
          <Button
            type="button"
            size="lg"
            variant="ghost"
            disabled={busy}
            onClick={() => store.skipKnowledge()}
          >
            <FormattedMessage {...messages.skipForNow} />
          </Button>
        ) : null}
      </Row>
    </>
  );
});
