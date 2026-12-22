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
import { useId, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { ApiResponseError, readApiResponseError } from "@/lib/api-error";
import { apiClient } from "@/lib/api-client-instance";
import {
  defaultRepositorySourceFileImportSettings,
  normalizeImportSettings,
  sourcePathImportKind,
  type RepositorySourceFileImportSettings,
} from "@/lib/projects/files/source-file-import-settings-schema";

import { projectFileImportSettingsDialogMessages as messages } from "./project-file-import-settings-dialog.messages";
import { ArrowClockwiseIcon, FloppyDiskIcon } from "@phosphor-icons/react";

function lines(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
}

function columnDraft(value: number | null | undefined): string {
  return value == null ? "" : String(value);
}

function parseColumn(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isInteger(parsed) && parsed >= 0 && parsed <= 255 ? parsed : null;
}

function targetsText(targets: Record<string, number> | undefined): string {
  return Object.entries(targets ?? {})
    .map(([locale, column]) => `${locale}=${column}`)
    .join("\n");
}

/** Reads `locale=column` lines; lines without a locale or a valid column are left out. */
function parseTargets(text: string): Record<string, number> {
  const targets: Record<string, number> = {};
  for (const line of lines(text)) {
    const [locale = "", column = ""] = line.split(/\s*[=:]\s*/, 2);
    const index = parseColumn(column);
    if (/^[A-Za-z]{2,3}(?:[-_][A-Za-z0-9]{1,8})*$/.test(locale.trim()) && index != null) {
      targets[locale.trim()] = index;
    }
  }
  return targets;
}

function importSettingsApi() {
  return apiClient.api.orgs[":organizationSlug"].projects[":projectId"].files["import-settings"];
}

export function ProjectFileImportSettingsDialog({
  open,
  onOpenChange,
  organizationSlug,
  projectId,
  sourcePath,
  branch,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationSlug: string;
  projectId: string;
  sourcePath: string;
  branch?: string | null;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const kind = sourcePathImportKind(sourcePath);
  const [draft, setDraft] = useState<RepositorySourceFileImportSettings | null>(null);
  const excludedId = useId();
  const excludedAttributesId = useId();
  const metaNamesId = useId();
  const keyPathsId = useId();
  const excludePathsId = useId();
  const contextId = useId();
  const limitId = useId();
  const targetsId = useId();
  // The text as typed, so a line is not dropped while it is still being written.
  const [targetsDraft, setTargetsDraft] = useState<string | null>(null);
  const queryKey = [
    "project-file-import-settings",
    organizationSlug,
    projectId,
    sourcePath,
    branch,
  ];

  const settingsQuery = useQuery({
    queryKey,
    enabled: open,
    queryFn: async () => {
      const fallback = intl.formatMessage(messages.loadFailed);
      try {
        const response = await importSettingsApi().$get({
          param: { organizationSlug, projectId },
          query: { sourcePath, ...(branch?.trim() ? { branch: branch.trim() } : {}) },
        });
        if (response.status !== 200) {
          throw await readApiResponseError(response, fallback);
        }
        const body = await response.json();
        return normalizeImportSettings(body.importSettings);
      } catch (error) {
        if (error instanceof ApiResponseError) {
          throw error;
        }
        throw new Error(fallback, { cause: error instanceof Error ? error : undefined });
      }
    },
  });

  const settings = draft ?? settingsQuery.data ?? defaultRepositorySourceFileImportSettings();
  const loadErrorMessage =
    settingsQuery.error instanceof Error
      ? settingsQuery.error.message
      : intl.formatMessage(messages.loadFailed);

  const saveMutation = useMutation({
    mutationFn: async (value: RepositorySourceFileImportSettings) => {
      const response = await importSettingsApi().$patch({
        param: { organizationSlug, projectId },
        json: {
          sourcePath,
          importSettings: value,
          ...(branch?.trim() ? { branch: branch.trim() } : {}),
        },
      });
      if (response.status !== 200) {
        throw await readApiResponseError(response, intl.formatMessage(messages.saveFailed));
      }
    },
    onSuccess: async () => {
      toast.success(intl.formatMessage(messages.saveSuccess));
      await Promise.all([
        queryClient.invalidateQueries({ queryKey }),
        // The file is read again, so the tree shows it ingesting and polls until it is done.
        queryClient.invalidateQueries({ queryKey: ["project-files", organizationSlug, projectId] }),
        queryClient.invalidateQueries({
          queryKey: ["project-file-detail", organizationSlug, projectId, sourcePath],
        }),
      ]);
      onOpenChange(false);
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });

  const update = (next: Partial<RepositorySourceFileImportSettings>) => {
    setDraft({
      ...settings,
      ...next,
      html: { ...settings.html, ...next.html },
      json: { ...settings.json, ...next.json },
      excel: {
        ...settings.excel,
        ...next.excel,
        columns: { ...settings.excel.columns, ...next.excel?.columns },
      },
    });
  };

  const htmlExcludedText = useMemo(
    () => settings.html.excludedElements.join("\n"),
    [settings.html.excludedElements],
  );
  const htmlExcludedAttributesText = useMemo(
    () => settings.html.excludedAttributes.join("\n"),
    [settings.html.excludedAttributes],
  );
  const htmlMetaNamesText = useMemo(
    () => settings.html.metaNames.join("\n"),
    [settings.html.metaNames],
  );
  const keyPathsText = useMemo(() => settings.json.keyPaths.join("\n"), [settings.json.keyPaths]);
  const excludePathsText = useMemo(
    () => settings.json.excludeKeyPaths.join("\n"),
    [settings.json.excludeKeyPaths],
  );
  const contextFieldsText = useMemo(
    () => settings.json.contextFields.join("\n"),
    [settings.json.contextFields],
  );
  const limitFieldsText = useMemo(
    () => settings.json.characterLimitFields.join("\n"),
    [settings.json.characterLimitFields],
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>
            <FormattedMessage {...messages.title} />
          </DialogTitle>
          <DialogDescription>
            <FormattedMessage {...messages.description} />
          </DialogDescription>
        </DialogHeader>

        {settingsQuery.isError ? (
          <Text size="small" tone="critical" role="alert">
            {loadErrorMessage}
          </Text>
        ) : settingsQuery.data == null && draft == null ? (
          <Box display="flex" alignX="center" paddingY="4u">
            <Spinner />
          </Box>
        ) : kind === null ? (
          <Text size="small" tone="subtle">
            <FormattedMessage {...messages.unsupported} />
          </Text>
        ) : (
          <ScrollArea overscroll="contain" className="max-h-[60vh]">
            <div className="flex flex-col gap-3 pe-1">
              {kind === "html" ? (
                <>
                  <Label htmlFor={excludedId}>
                    <FormattedMessage {...messages.htmlExcludedLabel} />
                  </Label>
                  <Textarea
                    id={excludedId}
                    value={htmlExcludedText}
                    onChange={(event) =>
                      update({
                        html: { ...settings.html, excludedElements: lines(event.target.value) },
                      })
                    }
                    placeholder={intl.formatMessage(messages.htmlExcludedPlaceholder)}
                    font="mono"
                    className="max-h-36"
                    spellCheck={false}
                    rows={3}
                  />
                  <Text size="small" tone="subtle">
                    <FormattedMessage {...messages.htmlExcludedHint} />
                  </Text>
                  <Label htmlFor={excludedAttributesId}>
                    <FormattedMessage {...messages.htmlExcludedAttributesLabel} />
                  </Label>
                  <Textarea
                    id={excludedAttributesId}
                    value={htmlExcludedAttributesText}
                    onChange={(event) =>
                      update({
                        html: { ...settings.html, excludedAttributes: lines(event.target.value) },
                      })
                    }
                    placeholder={intl.formatMessage(messages.htmlExcludedAttributesPlaceholder)}
                    font="mono"
                    className="max-h-36"
                    spellCheck={false}
                    rows={2}
                  />
                  <Text size="small" tone="subtle">
                    <FormattedMessage {...messages.htmlExcludedAttributesHint} />
                  </Text>
                  <Label htmlFor={metaNamesId}>
                    <FormattedMessage {...messages.htmlMetaNamesLabel} />
                  </Label>
                  <Textarea
                    id={metaNamesId}
                    value={htmlMetaNamesText}
                    onChange={(event) =>
                      update({ html: { ...settings.html, metaNames: lines(event.target.value) } })
                    }
                    placeholder={intl.formatMessage(messages.htmlMetaNamesPlaceholder)}
                    font="mono"
                    className="max-h-36"
                    spellCheck={false}
                    rows={2}
                  />
                  <Text size="small" tone="subtle">
                    <FormattedMessage {...messages.htmlMetaNamesHint} />
                  </Text>
                  <label className="flex items-start gap-2 text-sm">
                    <Checkbox
                      checked={settings.html.icuSubfilter}
                      onCheckedChange={(checked) =>
                        update({ html: { ...settings.html, icuSubfilter: checked === true } })
                      }
                    />
                    <span>
                      <FormattedMessage {...messages.icuSubfilterLabel} />
                      <span className="mt-1 block text-muted-foreground">
                        <FormattedMessage {...messages.icuSubfilterHint} />
                      </span>
                    </span>
                  </label>
                </>
              ) : null}

              {kind === "json" ? (
                <>
                  <Label htmlFor={keyPathsId}>
                    <FormattedMessage {...messages.keyPathsLabel} />
                  </Label>
                  <Textarea
                    id={keyPathsId}
                    value={keyPathsText}
                    onChange={(event) =>
                      update({ json: { ...settings.json, keyPaths: lines(event.target.value) } })
                    }
                    placeholder={intl.formatMessage(messages.keyPathsPlaceholder)}
                    font="mono"
                    className="max-h-36"
                    spellCheck={false}
                    rows={3}
                  />
                  <Text size="small" tone="subtle">
                    <FormattedMessage {...messages.keyPathsHint} />
                  </Text>
                  <Label htmlFor={excludePathsId}>
                    <FormattedMessage {...messages.excludeKeyPathsLabel} />
                  </Label>
                  <Textarea
                    id={excludePathsId}
                    value={excludePathsText}
                    onChange={(event) =>
                      update({
                        json: { ...settings.json, excludeKeyPaths: lines(event.target.value) },
                      })
                    }
                    font="mono"
                    className="max-h-28"
                    spellCheck={false}
                    rows={2}
                  />
                  <Label htmlFor={contextId}>
                    <FormattedMessage {...messages.contextFieldsLabel} />
                  </Label>
                  <Textarea
                    id={contextId}
                    value={contextFieldsText}
                    onChange={(event) =>
                      update({
                        json: { ...settings.json, contextFields: lines(event.target.value) },
                      })
                    }
                    placeholder={intl.formatMessage(messages.contextFieldsPlaceholder)}
                    font="mono"
                    className="max-h-28"
                    spellCheck={false}
                    rows={2}
                  />
                  <Text size="small" tone="subtle">
                    <FormattedMessage {...messages.contextFieldsHint} />
                  </Text>
                  <Label htmlFor={limitId}>
                    <FormattedMessage {...messages.limitFieldsLabel} />
                  </Label>
                  <Textarea
                    id={limitId}
                    value={limitFieldsText}
                    onChange={(event) =>
                      update({
                        json: { ...settings.json, characterLimitFields: lines(event.target.value) },
                      })
                    }
                    placeholder={intl.formatMessage(messages.limitFieldsPlaceholder)}
                    font="mono"
                    className="max-h-28"
                    spellCheck={false}
                    rows={2}
                  />
                  <label className="flex items-start gap-2 text-sm">
                    <Checkbox
                      checked={settings.json.htmlSubfilter}
                      onCheckedChange={(checked) =>
                        update({ json: { ...settings.json, htmlSubfilter: checked === true } })
                      }
                    />
                    <span>
                      <FormattedMessage {...messages.htmlSubfilterLabel} />
                      <span className="mt-1 block text-muted-foreground">
                        <FormattedMessage {...messages.htmlSubfilterHint} />
                      </span>
                    </span>
                  </label>
                  <label className="flex items-start gap-2 text-sm">
                    <Checkbox
                      checked={settings.json.icuSubfilter}
                      onCheckedChange={(checked) =>
                        update({ json: { ...settings.json, icuSubfilter: checked === true } })
                      }
                    />
                    <span>
                      <FormattedMessage {...messages.icuSubfilterLabel} />
                      <span className="mt-1 block text-muted-foreground">
                        <FormattedMessage {...messages.icuSubfilterHint} />
                      </span>
                    </span>
                  </label>
                </>
              ) : null}

              {kind === "excel" ? (
                <>
                  <label className="flex items-start gap-2 text-sm">
                    <Checkbox
                      checked={settings.excel.firstLineContainsHeader !== false}
                      onCheckedChange={(checked) =>
                        update({
                          excel: {
                            ...settings.excel,
                            firstLineContainsHeader: checked === true,
                          },
                        })
                      }
                    />
                    <span>
                      <FormattedMessage {...messages.excelHeaderLabel} />
                      <span className="mt-1 block text-muted-foreground">
                        <FormattedMessage {...messages.excelHeaderHint} />
                      </span>
                    </span>
                  </label>
                  {(
                    [
                      ["identifier", messages.excelIdentifierLabel],
                      ["source", messages.excelSourceLabel],
                      ["context", messages.excelContextLabel],
                      ["maxLength", messages.excelMaxLengthLabel],
                    ] as const
                  ).map(([field, label]) => (
                    <Rows key={field} spacing="0.5u">
                      <Label htmlFor={`excel-${field}`}>
                        <FormattedMessage {...label} />
                      </Label>
                      <Input
                        id={`excel-${field}`}
                        inputMode="numeric"
                        value={columnDraft(settings.excel.columns[field])}
                        onChange={(event) =>
                          update({
                            excel: {
                              ...settings.excel,
                              columns: {
                                ...settings.excel.columns,
                                [field]: parseColumn(event.target.value),
                              },
                            },
                          })
                        }
                        placeholder={intl.formatMessage(messages.excelColumnPlaceholder)}
                      />
                    </Rows>
                  ))}
                  <Label htmlFor={targetsId}>
                    <FormattedMessage {...messages.excelTargetsLabel} />
                  </Label>
                  <Textarea
                    id={targetsId}
                    value={targetsDraft ?? targetsText(settings.excel.columns.targets)}
                    onChange={(event) => {
                      setTargetsDraft(event.target.value);
                      const targets = parseTargets(event.target.value);
                      update({
                        excel: {
                          ...settings.excel,
                          columns: {
                            ...settings.excel.columns,
                            targets: Object.keys(targets).length > 0 ? targets : undefined,
                          },
                        },
                      });
                    }}
                    placeholder={intl.formatMessage(messages.excelTargetsPlaceholder)}
                    font="mono"
                    className="max-h-28"
                    spellCheck={false}
                    rows={3}
                  />
                  <Text size="small" tone="subtle">
                    <FormattedMessage {...messages.excelTargetsHint} />
                  </Text>
                </>
              ) : null}
            </div>
          </ScrollArea>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            <FormattedMessage {...messages.cancel} />
          </Button>
          {settingsQuery.isError ? (
            <Button
              type="button"
              disabled={settingsQuery.isFetching}
              onClick={() => {
                void settingsQuery.refetch();
              }}
            >
              {settingsQuery.isFetching ? (
                <Spinner className="size-4" data-icon="inline-start" />
              ) : (
                <ArrowClockwiseIcon data-icon="inline-start" />
              )}
              <FormattedMessage {...messages.retry} />
            </Button>
          ) : (
            <Button
              type="button"
              disabled={kind === null || settingsQuery.data == null || saveMutation.isPending}
              onClick={() => saveMutation.mutate(settings)}
            >
              {saveMutation.isPending ? (
                <Spinner className="size-4" data-icon="inline-start" />
              ) : (
                <FloppyDiskIcon data-icon="inline-start" />
              )}
              <FormattedMessage {...messages.save} />
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
