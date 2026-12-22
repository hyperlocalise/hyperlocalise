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
import type { ReactNode } from "react";
import { observer } from "mobx-react-lite";
import { useRouter } from "next/navigation";
import { UploadSimpleIcon } from "@phosphor-icons/react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Row } from "@/components/ui/layout/row";
import { Box } from "@/components/ui/layout/box";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Text, TypographyH1, TypographyH2 } from "@/components/ui/typography";
import type { GlossaryImportMode, TmsGlossariesResponse } from "@/lib/go-svc/go-svc-client.types";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { getLocaleLabel } from "@/lib/i18n/locales";
import { cn } from "@/lib/primitives/cn";

import { GLOSSARY_IMPORT_MODES } from "../store/glossary-import-page-store";
import {
  GlossaryImportPageStoreProvider,
  useGlossaryImportPageStore,
} from "../store/glossary-import-store-context";
import { glossaryDetailPageContentMessages as detailMessages } from "./glossary-detail-page-content.messages";
import { GlossaryImportColumnMapping } from "./glossary-import-column-mapping";
import { glossaryImportMessages as messages } from "./glossary-import.messages";
import { GlossaryLoadError } from "./glossary-load-error";
import { useGlossary } from "./use-glossary";

/** go-svc refuses larger files. */
const MAX_FILE_BYTES = 25 * 1024 * 1024;

const MODE_MESSAGES = {
  create: {
    label: detailMessages.importModeCreate,
    description: detailMessages.importModeCreateDescription,
  },
  update: {
    label: detailMessages.importModeUpdate,
    description: detailMessages.importModeUpdateDescription,
  },
  merge: {
    label: detailMessages.importModeMerge,
    description: detailMessages.importModeMergeDescription,
  },
  replace: {
    label: detailMessages.importModeReplace,
    description: detailMessages.importModeReplaceDescription,
  },
} satisfies Record<GlossaryImportMode, unknown>;

function glossaryFileFormat(filename: string): "csv" | "tbx" | "xlsx" | null {
  const extension = filename.toLowerCase().split(".").pop();
  return extension === "csv" || extension === "tbx" || extension === "xlsx" ? extension : null;
}

export function GlossaryImportPage({
  organizationSlug,
  glossaryId,
  canManageGlossaries,
}: {
  organizationSlug: string;
  glossaryId: string;
  canManageGlossaries: boolean;
}) {
  return (
    <GlossaryImportPageStoreProvider organizationSlug={organizationSlug} glossaryId={glossaryId}>
      <GlossaryImportPageView
        organizationSlug={organizationSlug}
        glossaryId={glossaryId}
        canManageGlossaries={canManageGlossaries}
      />
    </GlossaryImportPageStoreProvider>
  );
}

const GlossaryImportPageView = observer(function GlossaryImportPageView({
  organizationSlug,
  glossaryId,
  canManageGlossaries,
}: {
  organizationSlug: string;
  glossaryId: string;
  canManageGlossaries: boolean;
}) {
  const intl = useIntl();
  const router = useRouter();
  const store = useGlossaryImportPageStore();
  const { client, loading } = useGoSvcClient();
  const { glossaryQuery, glossary, canManage } = useGlossary({
    organizationSlug,
    glossaryId,
    canManageGlossaries,
  });

  const conceptCountQuery = useQuery({
    queryKey: ["glossary-concepts-page", organizationSlug, glossaryId, "count"],
    enabled: !loading && canManage,
    queryFn: async () =>
      (await client.glossary.concepts.page(organizationSlug, glossaryId, { limit: 1 })) as {
        total?: number;
      },
  });

  const tmsQuery = useQuery({
    queryKey: ["tms-glossaries", organizationSlug],
    enabled: !loading && canManage && store.source === "tms",
    queryFn: ({ signal }) => client.glossary.tmsGlossaries(organizationSlug, { signal }),
    retry: false,
  });

  const uploadFile = useMutation({
    mutationFn: async (file: File) => {
      const sequence = store.beginUpload();
      const format = glossaryFileFormat(file.name);
      if (!format) throw new Error(intl.formatMessage(messages.fileTypeUnsupported));
      if (file.size > MAX_FILE_BYTES) throw new Error(intl.formatMessage(messages.fileTooLarge));
      const { reportId, upload } = await client.glossary.importUpload(
        organizationSlug,
        glossaryId,
        {
          format,
          sourceFilename: file.name,
          contentType: file.type || "application/octet-stream",
          byteSize: file.size,
        },
      );
      const headers = new Headers();
      for (const [name, values] of Object.entries(upload.headers)) {
        headers.set(name, values.join(","));
      }
      const response = await fetch(upload.url, { method: upload.method, headers, body: file });
      if (!response.ok) throw new Error(intl.formatMessage(messages.uploadFailed));
      const inspection = await client.glossary.importInspect(
        organizationSlug,
        glossaryId,
        reportId,
      );
      store.finishUpload(sequence, { reportId, filename: file.name, inspection });
    },
  });

  const startPreview = useMutation({
    mutationFn: async () => {
      if (store.source === "tms") {
        const connection = tmsQuery.data?.connection;
        if (!connection || !store.tmsGlossaryId) {
          throw new Error(intl.formatMessage(messages.previewFailed));
        }
        return client.glossary.importFromTms(organizationSlug, glossaryId, {
          credentialId: connection.credentialId,
          externalId: store.tmsGlossaryId,
          ...store.previewOptions,
        });
      }
      if (!store.upload) throw new Error(intl.formatMessage(messages.previewFailed));
      return client.glossary.importFinalize(organizationSlug, glossaryId, {
        reportId: store.upload.reportId,
        strictLocale: true,
        localeMapping: {},
        columnMapping: store.columnMapping,
        ...store.previewOptions,
      });
    },
    onSuccess: ({ reportId }) => router.push(store.runHref(reportId)),
  });

  if (glossaryQuery.isPending) {
    return (
      <main className="mx-auto grid w-full max-w-3xl gap-4 py-8" aria-busy="true">
        <Skeleton height={10} width={64} />
        <Skeleton height={64} width="full" />
      </main>
    );
  }
  if (!glossary) {
    return (
      <main className="mx-auto w-full max-w-3xl py-8">
        <GlossaryLoadError
          title={detailMessages.loadGlossaryFailed}
          error={glossaryQuery.error}
          onRetry={() => void glossaryQuery.refetch()}
          isRetrying={glossaryQuery.isFetching}
        />
      </main>
    );
  }

  // The choices stay locked until the page of the started preview opens.
  const busy = startPreview.isPending || startPreview.isSuccess;

  return (
    <main
      className="mx-auto grid w-full max-w-3xl gap-6 py-8"
      data-testid="page-glossary-import-new"
    >
      <Row
        spacing="2u"
        alignX="spaceBetween"
        alignY="end"
        wrap="wrap"
        constrainChildren={false}
        width="auto"
      >
        <div>
          <TypographyH1>
            <FormattedMessage {...messages.title} />
          </TypographyH1>
          <Text tone="subtle">{glossary.name}</Text>
        </div>
        <Button
          variant="outline"
          nativeButton={false}
          render={<OrgNavLink href={store.glossaryHref} />}
        >
          <FormattedMessage {...messages.backToGlossary} />
        </Button>
      </Row>

      {!canManage ? (
        <Alert announce="polite">
          <AlertDescription>
            <FormattedMessage {...messages.noAccess} />
          </AlertDescription>
        </Alert>
      ) : (
        <>
          <RadioCards
            name="glossary-import-source"
            legend={<FormattedMessage {...messages.sourceLegend} />}
            disabled={busy}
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

          {store.source === "file" ? (
            <FileStep
              disabled={busy}
              uploading={uploadFile.isPending ? (uploadFile.variables?.name ?? "") : null}
              error={
                uploadFile.isError
                  ? goSvcErrorMessage(uploadFile.error, intl.formatMessage(messages.uploadFailed))
                  : null
              }
              onFile={(file) => uploadFile.mutate(file)}
            />
          ) : (
            <TmsStep
              disabled={busy}
              loading={tmsQuery.isPending}
              error={
                tmsQuery.isError
                  ? goSvcErrorMessage(tmsQuery.error, intl.formatMessage(messages.tmsLoadFailed))
                  : null
              }
              data={tmsQuery.data}
              onRetry={() => void tmsQuery.refetch()}
            />
          )}

          <RadioCards
            name="glossary-import-mode"
            legend={<FormattedMessage {...detailMessages.importModeLabel} />}
            disabled={busy}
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
                      <FormattedMessage {...detailMessages.importModeRecommended} />
                    </Text>
                  ) : null}
                </>
              ),
              description: intl.formatMessage(MODE_MESSAGES[mode].description, {
                count: conceptCountQuery.data?.total ?? 0,
              }),
            }))}
          />

          <Row spacing="1u" alignY="start" width="auto">
            <Checkbox
              id="glossary-import-deduplicate"
              checked={store.deduplicate}
              disabled={busy}
              onCheckedChange={(checked) => store.setDeduplicate(checked === true)}
            />
            <Box display="grid" spacing="0.25u">
              <Label htmlFor="glossary-import-deduplicate" className="text-sm font-normal">
                <FormattedMessage {...detailMessages.importDeduplicate} />
              </Label>
              <Text size="xsmall" tone="subtle">
                <FormattedMessage {...detailMessages.importDeduplicateDescription} />
              </Text>
            </Box>
          </Row>

          {startPreview.isError ? (
            <Text size="small" tone="critical" role="alert">
              {goSvcErrorMessage(startPreview.error, intl.formatMessage(messages.previewFailed))}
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
            <Text size="small" tone="subtle">
              <FormattedMessage {...messages.previewHint} />
            </Text>
            <Button
              type="button"
              disabled={!store.canPreview || busy || uploadFile.isPending}
              onClick={() => startPreview.mutate()}
            >
              {busy ? <Spinner data-icon="inline-start" /> : null}
              <FormattedMessage {...messages.previewImport} />
            </Button>
          </Box>
        </>
      )}
    </main>
  );
});

function RadioCards<Value extends string>({
  name,
  legend,
  value,
  options,
  disabled,
  onChange,
}: {
  name: string;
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
    <fieldset disabled={disabled}>
      <legend className="mb-2 text-sm font-medium text-foreground">{legend}</legend>
      <div className="max-h-96 divide-y divide-border overflow-y-auto rounded-lg border border-border">
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <label
              key={option.value}
              className={cn(
                "flex cursor-pointer items-start gap-2.5 px-3 py-2.5 text-sm transition-colors hover:bg-muted/50",
                selected && "bg-primary-muted hover:bg-primary-muted",
              )}
            >
              <input
                type="radio"
                name={name}
                value={option.value}
                checked={selected}
                onChange={() => onChange(option.value)}
                className="mt-0.5 size-4 accent-primary"
              />
              <span className="grid min-w-0 gap-0.5">
                <span
                  className={cn(
                    "font-medium wrap-anywhere text-foreground",
                    option.destructive && "text-destructive",
                  )}
                >
                  {option.label}
                </span>
                {option.description ? (
                  <span
                    className={cn(
                      "text-xs text-muted-foreground",
                      option.destructive && "text-destructive",
                    )}
                  >
                    {option.description}
                  </span>
                ) : null}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

const FileStep = observer(function FileStep({
  disabled,
  uploading,
  error,
  onFile,
}: {
  disabled: boolean;
  /** The name of the file being uploaded. */
  uploading: string | null;
  error: string | null;
  onFile: (file: File) => void;
}) {
  const intl = useIntl();
  const store = useGlossaryImportPageStore();
  const upload = store.upload;
  const locked = disabled || uploading !== null;

  return (
    <Box tagName="section" display="grid" spacing="2u">
      <div>
        <input
          id="glossary-file-import"
          type="file"
          accept=".csv,.tbx,.xlsx,text/csv,application/xml,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="peer sr-only"
          aria-label={intl.formatMessage(detailMessages.selectGlossaryFile)}
          disabled={locked}
          onChange={(event) => {
            const file = event.target.files?.[0];
            // Lets the person choose the same file again after correcting it.
            event.target.value = "";
            if (file) onFile(file);
          }}
        />
        <label
          htmlFor="glossary-file-import"
          className={cn(
            "flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-muted/20 px-6 text-center transition-colors peer-focus-visible:border-ring peer-focus-visible:ring-[3px] peer-focus-visible:ring-ring/50",
            upload ? "py-5" : "min-h-36 py-8",
            locked ? "cursor-default" : "cursor-pointer hover:bg-muted/40",
          )}
          aria-busy={uploading !== null}
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            const file = event.dataTransfer.files[0];
            if (file && !locked) onFile(file);
          }}
        >
          {uploading !== null ? (
            <Spinner className="size-5" />
          ) : (
            <UploadSimpleIcon aria-hidden className="size-5" />
          )}
          <Text
            tagName="span"
            size="small"
            weight="medium"
            breakBehavior="anywhere"
            tone="content"
            aria-live="polite"
          >
            {uploading !== null ? (
              <FormattedMessage {...messages.readingFile} values={{ filename: uploading }} />
            ) : (
              (upload?.filename ?? <FormattedMessage {...detailMessages.selectGlossaryFile} />)
            )}
          </Text>
          <Text tagName="span" size="xsmall" tone="subtle">
            {upload ? (
              <FormattedMessage {...messages.chooseAnotherFile} />
            ) : (
              <FormattedMessage {...detailMessages.importFormats} />
            )}
          </Text>
        </label>
      </div>
      {error ? (
        <Text size="small" tone="critical" role="alert">
          {error}
        </Text>
      ) : null}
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
          <div>
            <TypographyH2 size="small">
              <FormattedMessage {...messages.mappingTitle} />
            </TypographyH2>
            <Text size="small" tone="subtle">
              <FormattedMessage {...messages.mappingDescription} />
            </Text>
          </div>
          <GlossaryImportColumnMapping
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
  disabled,
  loading,
  error,
  data,
  onRetry,
}: {
  disabled: boolean;
  loading: boolean;
  error: string | null;
  data: TmsGlossariesResponse | undefined;
  onRetry: () => void;
}) {
  const store = useGlossaryImportPageStore();
  if (error !== null) {
    return (
      <Alert variant="destructive" announce="urgent">
        <AlertDescription>
          <p>{error}</p>
          <Button type="button" variant="outline" size="sm" className="mt-2" onClick={onRetry}>
            <FormattedMessage {...messages.retry} />
          </Button>
        </AlertDescription>
      </Alert>
    );
  }
  if (loading || !data) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground" aria-live="polite">
        <Spinner />
        <FormattedMessage {...messages.tmsLoading} />
      </p>
    );
  }
  if (!data.connection || data.glossaries.length === 0) {
    return (
      <Alert announce="polite">
        <AlertDescription>
          {data.connection ? (
            <FormattedMessage
              {...messages.tmsEmpty}
              values={{ provider: data.connection.displayName }}
            />
          ) : (
            <FormattedMessage {...messages.tmsNotConnected} />
          )}
        </AlertDescription>
      </Alert>
    );
  }
  return (
    <RadioCards
      name="glossary-import-tms-glossary"
      legend={
        <FormattedMessage
          {...messages.tmsLegend}
          values={{ provider: data.connection.displayName }}
        />
      }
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
