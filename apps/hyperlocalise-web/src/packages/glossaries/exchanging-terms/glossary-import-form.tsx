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
import { useState, type ReactElement, type ReactNode } from "react";
import { observer } from "mobx-react-lite";
import { FormattedMessage, useIntl } from "react-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { FileDropArea, FileRow } from "@/components/ui/file-drop-area";
import type { FileProgress } from "@/components/ui/file-progress";
import { Label } from "@/components/ui/label";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { LoadError } from "@/components/ui/load-error";
import { OperationProgress, OperationSlowHint } from "@/components/ui/operation-progress";
import { PageHeader } from "@/components/ui/page-header";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Spinner } from "@/components/ui/spinner";
import { Text, Title } from "@/components/ui/typography";
import { getLocaleLabel } from "@/lib/i18n/locales";

import {
  GLOSSARY_IMPORT_MODES,
  type GlossaryFileFormat,
  type GlossaryImportInspection,
  type GlossaryImportMode,
  type TmsGlossaries,
} from "./glossary-exchange";
import type { GlossaryImportStore } from "./glossary-import-store";
import { glossaryImportMessages as messages } from "./glossary-import.messages";
import { ImportColumnTable } from "./matching-columns/import-column-table";

/** go-svc refuses larger files. */
const MAX_FILE_BYTES = 25 * 1024 * 1024;

const MODE_MESSAGES = {
  create: {
    label: messages.importModeCreate,
    description: messages.importModeCreateDescription,
  },
  update: {
    label: messages.importModeUpdate,
    description: messages.importModeUpdateDescription,
  },
  merge: {
    label: messages.importModeMerge,
    description: messages.importModeMergeDescription,
  },
  replace: {
    label: messages.importModeReplace,
    description: messages.importModeReplaceDescription,
  },
} satisfies Record<GlossaryImportMode, unknown>;

function glossaryFileFormat(filename: string): GlossaryFileFormat | null {
  const extension = filename.toLowerCase().split(".").pop();
  return extension === "csv" || extension === "tbx" || extension === "xlsx" ? extension : null;
}

/** The page that picks a file or a TMS glossary to import, and how to import it. */
export const GlossaryImportForm = observer(function GlossaryImportForm({
  store,
  glossaryName,
  conceptCount,
  backLink,
  canManage,
  offersTms = true,
  tmsGlossaries,
  tmsLoadError,
  onRetryTms,
  uploadProgress,
  onUpload,
  onPreview,
}: {
  /** The choices so far. The app reads them when a preview starts. */
  store: GlossaryImportStore;
  glossaryName: string;
  conceptCount: number;
  backLink: ReactElement;
  canManage: boolean;
  /** False when no TMS is connected: then a file is the only source, and there is nothing to choose. */
  offersTms?: boolean;
  /** The glossaries of the connected TMS, once they are loaded. */
  tmsGlossaries?: TmsGlossaries;
  tmsLoadError?: string;
  onRetryTms: () => void;
  /** How far the file is while `onUpload` runs. */
  uploadProgress?: FileProgress;
  /** Uploads and reads a file. Rejects with an error whose message says why. */
  onUpload: (
    file: File,
    format: GlossaryFileFormat,
  ) => Promise<{ reportId: string; inspection: GlossaryImportInspection }>;
  /** Starts the preview and opens it. Rejects with an error whose message says why. */
  onPreview: () => Promise<void>;
}) {
  const intl = useIntl();
  const [uploading, setUploading] = useState<File | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  // Stays true after a preview has started, so the choices are locked until its page opens.
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);

  const upload = async (file: File) => {
    const sequence = store.beginUpload();
    const format = glossaryFileFormat(file.name);
    setUploadError(null);
    if (!format || file.size > MAX_FILE_BYTES) {
      setUploadError(
        intl.formatMessage(format ? messages.fileTooLarge : messages.fileTypeUnsupported),
      );
      return;
    }
    setUploading(file);
    try {
      const read = await onUpload(file, format);
      store.finishUpload(sequence, { filename: file.name, ...read });
    } catch (error) {
      setUploadError(
        error instanceof Error ? error.message : intl.formatMessage(messages.uploadFailed),
      );
    }
    setUploading(null);
  };

  const start = async () => {
    setStartError(null);
    setStarting(true);
    try {
      await onPreview();
    } catch (error) {
      setStartError(
        error instanceof Error ? error.message : intl.formatMessage(messages.previewFailed),
      );
      setStarting(false);
    }
  };

  return (
    <Box
      tagName="main"
      centered
      width="full"
      maxWidth="article"
      display="grid"
      spacing="3u"
      paddingY="4u"
      data-testid="page-glossary-import-new"
    >
      <PageHeader
        titleVisibility="visible"
        back={{
          label: <FormattedMessage {...messages.backToGlossary} />,
          link: backLink,
        }}
        title={<FormattedMessage {...messages.title} />}
        description={glossaryName}
      />

      {!canManage ? (
        <Alert announce="polite">
          <AlertDescription>
            <FormattedMessage {...messages.noAccess} />
          </AlertDescription>
        </Alert>
      ) : (
        <>
          {offersTms ? (
            <RadioCards
              legend={<FormattedMessage {...messages.sourceLegend} />}
              disabled={starting}
              value={store.source}
              onChange={(source) => store.setSource(source)}
              options={[
                {
                  value: "file",
                  label: <FormattedMessage {...messages.sourceFile} />,
                  description: <FormattedMessage {...messages.sourceFileDescription} />,
                },
                {
                  value: "tms",
                  label: <FormattedMessage {...messages.sourceTms} />,
                  description: <FormattedMessage {...messages.sourceTmsDescription} />,
                },
              ]}
            />
          ) : null}

          {store.source === "file" ? (
            <FileStep
              disabled={starting}
              uploading={uploading}
              progress={uploadProgress}
              store={store}
              error={uploadError}
              onFile={(file) => void upload(file)}
            />
          ) : (
            <TmsStep
              disabled={starting}
              store={store}
              error={tmsLoadError}
              data={tmsGlossaries}
              onRetry={onRetryTms}
            />
          )}

          <RadioCards
            legend={<FormattedMessage {...messages.importModeLabel} />}
            disabled={starting}
            value={store.mode}
            onChange={(mode) => store.setMode(mode)}
            options={GLOSSARY_IMPORT_MODES.map((mode) => ({
              value: mode,
              destructive: mode === "replace",
              label: (
                <>
                  <FormattedMessage {...MODE_MESSAGES[mode].label} />
                  {mode === "merge" ? (
                    <Text tagName="span" weight="regular" tone="subtle" size="inherit">
                      {" · "}
                      <FormattedMessage {...messages.importModeRecommended} />
                    </Text>
                  ) : null}
                </>
              ),
              description: intl.formatMessage(MODE_MESSAGES[mode].description, {
                count: conceptCount,
              }),
            }))}
          />

          <Row spacing="1u" alignY="start" width="auto">
            <Checkbox
              id="glossary-import-deduplicate"
              checked={store.deduplicate}
              disabled={starting}
              onCheckedChange={(checked) => store.setDeduplicate(checked === true)}
            />
            <Box display="grid" spacing="0.25u">
              <Label htmlFor="glossary-import-deduplicate" weight="regular">
                <FormattedMessage {...messages.importDeduplicate} />
              </Label>
              <Text size="small" tone="subtle">
                <FormattedMessage {...messages.importDeduplicateDescription} />
              </Text>
            </Box>
          </Row>

          {startError !== null ? (
            <Text size="small" tone="critical" role="alert">
              {startError}
            </Text>
          ) : null}
          <Box
            display="flex"
            flexWrap="wrap"
            alignY="center"
            alignX="end"
            spacing="1.5u"
            border="top"
            paddingTop="2u"
          >
            {starting ? (
              <OperationProgress
                layout="inline"
                label={<FormattedMessage {...messages.preparingPreview} />}
              />
            ) : (
              <Text size="small" tone="subtle">
                <FormattedMessage {...messages.previewHint} />
              </Text>
            )}
            <Button
              type="button"
              pending={starting}
              disabled={!store.canPreview || uploading !== null}
              onClick={() => void start()}
            >
              <FormattedMessage {...messages.previewImport} />
            </Button>
          </Box>
        </>
      )}
    </Box>
  );
});

function RadioCards<Value extends string>({
  legend,
  value,
  options,
  disabled,
  onChange,
}: {
  legend: ReactNode;
  value: Value | null;
  options: Array<{
    value: Value;
    label: ReactNode;
    description?: ReactNode;
    destructive?: boolean;
  }>;
  disabled: boolean;
  onChange: (value: Value) => void;
}) {
  return (
    <RadioGroup
      label={legend}
      variant="list"
      scroll
      value={value}
      disabled={disabled}
      onValueChange={onChange}
    >
      {options.map((option) => (
        <RadioGroupItem
          key={option.value}
          value={option.value}
          description={option.description}
          tone={option.destructive ? "critical" : "default"}
        >
          {option.label}
        </RadioGroupItem>
      ))}
    </RadioGroup>
  );
}

const GLOSSARY_FILE_ACCEPT =
  ".csv,.tbx,.xlsx,text/csv,application/xml,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const FileStep = observer(function FileStep({
  store,
  disabled,
  uploading,
  progress,
  error,
  onFile,
}: {
  store: GlossaryImportStore;
  disabled: boolean;
  /** The file being uploaded and read. */
  uploading: File | null;
  progress?: FileProgress;
  error: string | null;
  onFile: (file: File) => void;
}) {
  const intl = useIntl();
  const upload = store.upload;

  return (
    <Box tagName="section" display="grid" spacing="2u">
      {uploading ? (
        <Box display="grid" spacing="0.5u">
          <FileRow file={uploading} progress={progress} />
          <Text size="xsmall" tone="subtle">
            <OperationSlowHint />
          </Text>
        </Box>
      ) : (
        <FileDropArea
          accept={GLOSSARY_FILE_ACCEPT}
          maxSize={MAX_FILE_BYTES}
          size={upload ? "compact" : "default"}
          disabled={disabled}
          title={upload?.filename}
          hint={
            upload ? (
              <FormattedMessage {...messages.chooseAnotherFile} />
            ) : (
              <FormattedMessage {...messages.importFormats} />
            )
          }
          error={error}
          onFiles={([file]) => {
            if (file) onFile(file);
          }}
        />
      )}
      {upload && !store.needsMapping ? (
        <Box display="grid" spacing="0.5u">
          <Text size="small">
            <FormattedMessage
              {...(upload.inspection.layout === "tbx" ? messages.tbxLayout : messages.longLayout)}
            />
          </Text>
          {upload.inspection.locales.length > 0 ? (
            <Text size="small" tone="subtle">
              <FormattedMessage
                {...messages.fileLanguages}
                values={{
                  languages: intl.formatList(
                    upload.inspection.locales.map((locale) => getLocaleLabel(locale)),
                  ),
                }}
              />
            </Text>
          ) : null}
        </Box>
      ) : null}
      {upload && store.needsMapping ? (
        <Box display="grid" spacing="1.5u">
          <Box>
            <Title tagName="h2" typographyRole="section-title">
              <FormattedMessage {...messages.mappingTitle} />
            </Title>
            <Text size="small" tone="subtle">
              <FormattedMessage {...messages.mappingDescription} />
            </Text>
          </Box>
          <ImportColumnTable
            inspection={upload.inspection}
            // A copy, so that a change to one column renders the table again.
            targets={new Map(store.columnTargets)}
            columnUsing={(target, header) => store.columnUsing(target, header)}
            disabled={disabled}
            onTargetChange={(header, target) => store.setColumnTarget(header, target)}
          />
          {store.missesSourceLanguage ? (
            <Text size="small" tone="critical" role="alert">
              <FormattedMessage
                {...messages.missingSourceLanguage}
                values={{ language: getLocaleLabel(upload.inspection.sourceLocale) }}
              />
            </Text>
          ) : null}
          {store.unmatchedColumns.length > 0 ? (
            <Text size="small" tone="subtle">
              <FormattedMessage
                {...messages.unmatchedColumns}
                values={{ count: store.unmatchedColumns.length }}
              />
            </Text>
          ) : null}
        </Box>
      ) : null}
    </Box>
  );
});

const TmsStep = observer(function TmsStep({
  store,
  disabled,
  error,
  data,
  onRetry,
}: {
  store: GlossaryImportStore;
  disabled: boolean;
  error: string | undefined;
  data: TmsGlossaries | undefined;
  onRetry: () => void;
}) {
  if (error !== undefined) {
    return <LoadError size="compact" title={error} onRetry={onRetry} />;
  }
  if (!data) {
    return (
      <Row
        tagName="p"
        spacing="1u"
        alignY="center"
        textSize="small"
        textTone="subtle"
        width="auto"
        aria-live="polite"
      >
        <Spinner />
        <FormattedMessage {...messages.tmsLoading} />
      </Row>
    );
  }
  if (!data.provider || data.glossaries.length === 0) {
    return (
      <Alert announce="polite">
        <AlertDescription>
          {data.provider ? (
            <FormattedMessage {...messages.tmsEmpty} values={{ provider: data.provider }} />
          ) : (
            <FormattedMessage {...messages.tmsNotConnected} />
          )}
        </AlertDescription>
      </Alert>
    );
  }
  return (
    <RadioCards
      legend={<FormattedMessage {...messages.tmsLegend} values={{ provider: data.provider }} />}
      disabled={disabled}
      value={store.tmsGlossaryId}
      onChange={(externalId) => store.setTmsGlossaryId(externalId)}
      options={data.glossaries.map((glossary) => ({
        value: glossary.externalId,
        label: glossary.name,
        description:
          glossary.termCount === undefined ? undefined : (
            <FormattedMessage {...messages.tmsTermCount} values={{ count: glossary.termCount }} />
          ),
      }))}
    />
  );
});
