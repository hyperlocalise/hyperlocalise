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
import { observer } from "mobx-react-lite";
import { useId, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { FileDropArea, FileRow } from "@/components/ui/file-drop-area";
import { Box } from "@/components/ui/layout/box";
import { Grid } from "@/components/ui/layout/grid";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { Text } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";
import {
  MEMORY_ALIGN_ACCEPT,
  MEMORY_ALIGN_MAX_BYTES,
  MEMORY_ALIGN_MAX_MEGABYTES,
} from "@/lib/memory/align-files";

import { MemoryEntryLocaleField } from "@/packages/memories/editing-entries/memory-entry-locale-field";
import { memoryLocaleOptions } from "@/packages/memories/describing-entries/memory-locale-options";
import type { AlignFilesActions } from "../align-files";
import { useAlignFilesStore } from "../store/align-files-store-context";
import { alignFilesPageMessages as messages } from "../align-files-page.messages";

const AlignFileFields = observer(function AlignFileFields({
  side,
  localeCoverage,
  disabled,
}: {
  side: "source" | "target";
  localeCoverage: string[];
  disabled: boolean;
}) {
  const intl = useIntl();
  const store = useAlignFilesStore();
  const id = useId();
  const file = side === "source" ? store.sourceFile : store.targetFile;
  const locale = side === "source" ? store.sourceLocale : store.targetLocale;
  return (
    <Box display="flex" flexDirection="column" spacing="2u">
      <Field>
        <FieldLabel htmlFor={file ? undefined : id}>
          <FormattedMessage {...(side === "source" ? messages.sourceFile : messages.targetFile)} />
        </FieldLabel>
        {file ? (
          <FileRow file={file} disabled={disabled} onRemove={() => store.setFile(side, null)} />
        ) : (
          <FileDropArea
            id={id}
            accept={MEMORY_ALIGN_ACCEPT}
            maxSize={MEMORY_ALIGN_MAX_BYTES}
            disabled={disabled}
            onFiles={([chosen]) => {
              if (chosen) store.setFile(side, chosen);
            }}
          />
        )}
      </Field>
      <MemoryEntryLocaleField
        label={intl.formatMessage(
          side === "source" ? messages.sourceLocale : messages.targetLocale,
        )}
        value={locale}
        locales={memoryLocaleOptions([...localeCoverage, locale])}
        onValueChange={(next) => store.setLocale(side, next)}
      />
    </Box>
  );
});

/** Takes a file and its translation, and pairs their texts. */
export const AlignFilesForm = observer(function AlignFilesForm({
  localeCoverage,
  onAlign,
}: Pick<AlignFilesActions, "onAlign"> & { localeCoverage: string[] }) {
  const intl = useIntl();
  const store = useAlignFilesStore();
  const segmentationId = useId();
  const [reason, setReason] = useState<string | null>(null);
  const aligning = useAction({
    onStart: () => setReason(null),
    run: onAlign,
    onDone: (aligned) => store.showPairs(aligned),
    onFail: (_, error) =>
      setReason(error instanceof Error ? error.message : intl.formatMessage(messages.alignFailed)),
  });
  const align = () => {
    const { sourceFile: source, targetFile: target } = store;
    if (!source || !target) return;
    const { sourceLocale, targetLocale, segmentation } = store;
    aligning.start({ source, target, sourceLocale, targetLocale, segmentation });
  };

  return (
    <form
      className="grid gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        align();
      }}
    >
      <Grid columns={{ medium: 2, base: 1 }} spacing="3u">
        <AlignFileFields
          side="source"
          localeCoverage={localeCoverage}
          disabled={aligning.isPending}
        />
        <AlignFileFields
          side="target"
          localeCoverage={localeCoverage}
          disabled={aligning.isPending}
        />
      </Grid>
      <Text size="small" tone="subtle">
        <FormattedMessage
          {...messages.fileHint}
          values={{ maxMegabytes: MEMORY_ALIGN_MAX_MEGABYTES }}
        />
      </Text>
      <Box display="grid" spacing="1u">
        <Text tagName="span" id={segmentationId} size="small" weight="medium" tone="content">
          <FormattedMessage {...messages.segmentationLabel} />
        </Text>
        <SegmentedControl
          aria-labelledby={segmentationId}
          value={store.segmentation}
          disabled={aligning.isPending}
          onValueChange={(segmentation) => store.setSegmentation(segmentation)}
        >
          <SegmentedControlItem value="paragraph">
            <FormattedMessage {...messages.segmentationParagraph} />
          </SegmentedControlItem>
          <SegmentedControlItem value="sentence">
            <FormattedMessage {...messages.segmentationSentence} />
          </SegmentedControlItem>
        </SegmentedControl>
        <Text size="small" tone="subtle">
          <FormattedMessage {...messages.segmentationNote} />
        </Text>
      </Box>
      {reason || store.sameLocale ? (
        <Alert variant="destructive">
          <AlertDescription>
            {store.sameLocale ? <FormattedMessage {...messages.sameLocale} /> : reason}
          </AlertDescription>
        </Alert>
      ) : null}
      <Box>
        <Button type="submit" disabled={!store.canAlign} pending={aligning.isPending}>
          <FormattedMessage {...(aligning.isPending ? messages.aligning : messages.align)} />
        </Button>
      </Box>
    </form>
  );
});
