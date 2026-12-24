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
import { useMutation } from "@tanstack/react-query";
import { observer } from "mobx-react-lite";
import { useId } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { FileDropArea, FileRow } from "@/components/ui/file-drop-area";
import { Box } from "@/components/ui/layout/box";
import { Grid } from "@/components/ui/layout/grid";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { Text } from "@/components/ui/typography";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  MEMORY_ALIGN_ACCEPT,
  MEMORY_ALIGN_MAX_BYTES,
  MEMORY_ALIGN_MAX_MEGABYTES,
} from "@/lib/memory/align-files";

import { TmEntryLocaleField } from "../../_components/tm-entry-locale-field";
import { buildTmEntryLocaleOptions } from "../../store/tm-entry-list-state";
import { useTmAlignStore } from "../store/tm-align-store-context";
import { tmAlignPageMessages as messages } from "./tm-align-page.messages";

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
  const store = useTmAlignStore();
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
      <TmEntryLocaleField
        label={intl.formatMessage(
          side === "source" ? messages.sourceLocale : messages.targetLocale,
        )}
        value={locale}
        locales={buildTmEntryLocaleOptions({ localeCoverage, selected: locale })}
        onValueChange={(next) => store.setLocale(side, next)}
      />
    </Box>
  );
});

/** Takes a file and its translation, and pairs their texts. */
export const TmAlignFilesForm = observer(function TmAlignFilesForm({
  organizationSlug,
  memoryId,
  localeCoverage,
}: {
  organizationSlug: string;
  memoryId: string;
  localeCoverage: string[];
}) {
  const intl = useIntl();
  const store = useTmAlignStore();
  const { client, loading } = useGoSvcClient();
  const segmentationId = useId();
  const alignFiles = useMutation({
    mutationFn: async () => {
      const { sourceFile, targetFile } = store;
      if (!sourceFile || !targetFile) throw new Error(intl.formatMessage(messages.alignFailed));
      try {
        return await client.memory.entries.align(organizationSlug, memoryId, {
          source: sourceFile,
          target: targetFile,
          sourceLocale: store.sourceLocale,
          targetLocale: store.targetLocale,
          segmentation: store.segmentation,
        });
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.alignFailed)), {
          cause: error,
        });
      }
    },
    onSuccess: (response) => store.showPairs(response),
  });

  return (
    <form
      className="grid gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        alignFiles.mutate();
      }}
    >
      <Grid columns={{ medium: 2, base: 1 }} spacing="3u">
        <AlignFileFields
          side="source"
          localeCoverage={localeCoverage}
          disabled={alignFiles.isPending}
        />
        <AlignFileFields
          side="target"
          localeCoverage={localeCoverage}
          disabled={alignFiles.isPending}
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
          disabled={alignFiles.isPending}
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
      {alignFiles.isError || store.sameLocale ? (
        <Alert variant="destructive">
          <AlertDescription>
            {store.sameLocale ? (
              <FormattedMessage {...messages.sameLocale} />
            ) : (
              alignFiles.error?.message
            )}
          </AlertDescription>
        </Alert>
      ) : null}
      <Box>
        <Button type="submit" disabled={!store.canAlign || loading} pending={alignFiles.isPending}>
          <FormattedMessage {...(alignFiles.isPending ? messages.aligning : messages.align)} />
        </Button>
      </Box>
    </form>
  );
});
