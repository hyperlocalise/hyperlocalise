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
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { PlusIcon, WarningIcon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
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
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TypographyP } from "@/components/ui/typography";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { List, ListItem } from "@/components/ui/list";

import { CdnDestinationFormSheet } from "../../../../settings/_components/cdn-destination-form-sheet";
import { storageSettingsPath } from "../../../../settings/_components/cdn-destination-paths";
import { createDistributionDialogMessages as messages } from "./create-distribution-dialog.messages";
import {
  DISTRIBUTION_NAME_MAX_LENGTH,
  emptyDistributionDraft,
  findDuplicateExports,
  isDistributionDraftDirty,
  missingChoices,
  type DistributionDraft,
} from "./create-distribution-model";
import { DISTRIBUTION_FORMAT_MESSAGES } from "./distribution-settings-dialog";
import {
  DistributionRequestError,
  distributionsApi,
  requireOk,
  type DistributionsScope,
  type OtaDistributionsData,
} from "./distributions-api";
import { releaseDistributionsTabMessages as tabMessages } from "./release-distributions-tab.messages";
import type { OtaDistributionFormat } from "./releases-overview-model";

/** Longer lists get a search box. */
const SEARCHABLE_LIST_LENGTH = 8;
const MAX_LISTED_COLLISIONS = 5;

type ResourceNameCollision = { name: string; keys: string[]; sourcePath: string };

/** Keys the chosen files would merge into one Android resource name. */
function useResourceNameCheck(scope: DistributionsScope, draft: DistributionDraft) {
  const intl = useIntl();
  const fileIds = [...draft.fileIds].sort();
  return useQuery({
    queryKey: [
      "ota-distribution-check",
      scope.organizationSlug,
      scope.projectId,
      draft.branchName,
      fileIds,
    ],
    enabled: draft.format === "android_xml" && fileIds.length > 0,
    queryFn: async (): Promise<ResourceNameCollision[]> => {
      const response = await requireOk(
        await distributionsApi().check.$post({
          param: scope,
          json: { fileIds, branchName: draft.branchName },
        }),
        intl.formatMessage(tabMessages.actionFailed),
      );
      const body = (await response.json()) as {
        check: { resourceNameCollisions: ResourceNameCollision[] };
      };
      return body.check.resourceNameCollisions;
    },
  });
}

/**
 * Sets up a distribution in two steps: what it delivers, then where. Creating publishes nothing.
 * The choices live here until the dialog closes, so Back and adding storage keep them. Mount it
 * when it opens.
 */
export function CreateDistributionDialog({
  scope,
  data,
  canConnectStorage,
  onDestinationAdded,
  onClose,
  onCreated,
}: {
  scope: DistributionsScope;
  data: OtaDistributionsData;
  /** Whether the server lets this member save a destination. Others choose a saved one. */
  canConnectStorage: boolean;
  /** Reloads the saved destinations. */
  onDestinationAdded: () => Promise<void>;
  onClose: () => void;
  onCreated: (distributionId: string) => Promise<void>;
}) {
  const intl = useIntl();
  const { client } = useGoSvcClient();
  const [initial] = useState(() => emptyDistributionDraft(data.branches));
  const [draft, setDraft] = useState(initial);
  const [step, setStep] = useState<"content" | "delivery">("content");
  const [showMissing, setShowMissing] = useState(false);
  const [isDiscardOpen, setIsDiscardOpen] = useState(false);
  const [isStorageOpen, setIsStorageOpen] = useState(false);
  /** The destination just connected from here, for the notice about it. */
  const [connected, setConnected] = useState<{ id: string; name: string } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const check = useResourceNameCheck(scope, draft);

  const branchFiles = data.files.filter((file) => file.branchName === draft.branchName);
  const duplicates = findDuplicateExports(data.files, draft.fileIds);
  const duplicatePaths = new Set(duplicates.flatMap((duplicate) => duplicate.sourcePaths));
  const isAndroid = draft.format === "android_xml";
  const collisions = isAndroid ? (check.data ?? []) : [];
  const missing = showMissing ? missingChoices(draft) : [];
  const hasConflict = duplicates.length > 0 || collisions.length > 0;
  const isChecking = isAndroid && check.isFetching;
  const formatLabel = intl.formatMessage(DISTRIBUTION_FORMAT_MESSAGES[draft.format]);
  const outputSummary = intl.formatMessage(messages.outputSummary, {
    files: intl.formatMessage(messages.outputFiles, { count: draft.fileIds.length }),
    locales: intl.formatMessage(messages.outputLocales, { count: draft.locales.length }),
    total: draft.fileIds.length * draft.locales.length,
    format: formatLabel,
  });

  function update(next: Partial<DistributionDraft>) {
    setDraft((current) => ({ ...current, ...next }));
    setCreateError(null);
  }

  function requestClose() {
    if (isSubmitting) {
      return;
    }
    if (isDistributionDraftDirty(initial, draft)) {
      setIsDiscardOpen(true);
    } else {
      onClose();
    }
  }

  function continueToDelivery() {
    if (missingChoices(draft).length > 0) {
      setShowMissing(true);
      return;
    }
    setStep("delivery");
  }

  async function create() {
    setIsSubmitting(true);
    setCreateError(null);
    try {
      const response = await requireOk(
        await distributionsApi().$post({
          param: scope,
          json: { ...draft, name: draft.name.trim() },
        }),
        intl.formatMessage(tabMessages.actionFailed),
      );
      const body = (await response.json()) as { distribution: { id: string } };
      await onCreated(body.distribution.id);
    } catch (error) {
      if (error instanceof DistributionRequestError && error.code === "destination_not_found") {
        // Someone removed the destination while this was open.
        await onDestinationAdded();
        setDraft((current) => ({ ...current, destinationId: null }));
      }
      setCreateError(
        error instanceof DistributionRequestError
          ? error.message
          : intl.formatMessage(tabMessages.actionFailed),
      );
      setIsSubmitting(false);
    }
  }

  return (
    <>
      <Dialog
        open
        onOpenChange={(open) => {
          if (!open) {
            requestClose();
          }
        }}
      >
        <DialogContent
          size="3xl"
          scroll="body"
          spacing="2u"
          data-testid="create-distribution-dialog"
        >
          <DialogHeader>
            <DialogTitle>
              <FormattedMessage {...tabMessages.dialogTitle} />
            </DialogTitle>
            <DialogDescription>
              <FormattedMessage
                {...(step === "content" ? messages.contentStep : messages.deliveryStep)}
              />
            </DialogDescription>
          </DialogHeader>

          <div className="-mx-6 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6">
            {step === "content" ? (
              <>
                <div className="grid gap-4 sm:grid-cols-3">
                  <Field className="gap-1.5" data-invalid={missing.includes("name")}>
                    <FieldLabel htmlFor="new-distribution-name">
                      <FormattedMessage {...tabMessages.nameLabel} />
                    </FieldLabel>
                    <Input
                      id="new-distribution-name"
                      value={draft.name}
                      maxLength={DISTRIBUTION_NAME_MAX_LENGTH}
                      aria-invalid={missing.includes("name")}
                      onChange={(event) => update({ name: event.target.value })}
                    />
                    {missing.includes("name") ? (
                      <FieldError>
                        <FormattedMessage {...messages.nameRequired} />
                      </FieldError>
                    ) : null}
                  </Field>
                  <Field className="gap-1.5">
                    <FieldLabel>
                      <FormattedMessage {...tabMessages.branchLabel} />
                    </FieldLabel>
                    <Select
                      value={draft.branchName}
                      onValueChange={(value) => {
                        if (value && value !== draft.branchName) {
                          update({ branchName: value, fileIds: [] });
                        }
                      }}
                    >
                      <SelectTrigger aria-label={intl.formatMessage(tabMessages.branchLabel)}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {(data.branches.length > 0
                          ? data.branches
                          : [{ name: draft.branchName, title: null }]
                        ).map((branch) => (
                          <SelectItem key={branch.name} value={branch.name}>
                            {branch.title ? `${branch.title} (${branch.name})` : branch.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                  <Field className="gap-1.5">
                    <FieldLabel>
                      <FormattedMessage {...tabMessages.formatLabel} />
                    </FieldLabel>
                    <Select
                      value={draft.format}
                      onValueChange={(value) => {
                        if (value) {
                          update({ format: value as OtaDistributionFormat });
                        }
                      }}
                    >
                      <SelectTrigger aria-label={intl.formatMessage(tabMessages.formatLabel)}>
                        <SelectValue>{formatLabel}</SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {(Object.keys(DISTRIBUTION_FORMAT_MESSAGES) as OtaDistributionFormat[]).map(
                          (format) => (
                            <SelectItem key={format} value={format}>
                              <FormattedMessage {...DISTRIBUTION_FORMAT_MESSAGES[format]} />
                            </SelectItem>
                          ),
                        )}
                      </SelectContent>
                    </Select>
                  </Field>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <SelectionList
                    title={intl.formatMessage(tabMessages.filesLabel)}
                    searchLabel={intl.formatMessage(messages.searchFiles)}
                    options={branchFiles.map((file) => ({
                      value: file.id,
                      label: file.sourcePath,
                      isConflict: duplicatePaths.has(file.sourcePath),
                    }))}
                    selected={draft.fileIds}
                    onChange={(fileIds) => update({ fileIds })}
                    empty={<FormattedMessage {...tabMessages.noFilesOnBranch} />}
                    error={
                      missing.includes("files") ? (
                        <FormattedMessage {...messages.filesRequired} />
                      ) : null
                    }
                  />
                  <SelectionList
                    title={intl.formatMessage(tabMessages.localesLabel)}
                    searchLabel={intl.formatMessage(messages.searchLocales)}
                    options={data.locales.map((locale) => ({ value: locale, label: locale }))}
                    selected={draft.locales}
                    onChange={(locales) => update({ locales })}
                    empty={<FormattedMessage {...messages.noLocales} />}
                    error={
                      missing.includes("locales") ? (
                        <FormattedMessage {...messages.localesRequired} />
                      ) : null
                    }
                  />
                </div>

                {duplicates.map((duplicate) => (
                  <Alert key={duplicate.exportName} announce="polite" intent="destructive">
                    <WarningIcon />
                    <AlertTitle>
                      <FormattedMessage
                        {...messages.duplicateTitle}
                        values={{
                          count: duplicate.sourcePaths.length,
                          name: duplicate.exportName,
                        }}
                      />
                    </AlertTitle>
                    <AlertDescription>
                      <p className="font-mono text-xs break-all">
                        {intl.formatList(duplicate.sourcePaths, { type: "unit" })}
                      </p>
                      <p>
                        <FormattedMessage {...messages.duplicateHelp} />
                      </p>
                    </AlertDescription>
                  </Alert>
                ))}
                {collisions.length > 0 ? (
                  <Alert announce="polite" intent="destructive">
                    <WarningIcon />
                    <AlertTitle>
                      <FormattedMessage {...messages.resourceNamesTitle} />
                    </AlertTitle>
                    <AlertDescription>
                      <List spacing="0.5u">
                        {collisions.slice(0, MAX_LISTED_COLLISIONS).map((collision) => (
                          <ListItem key={`${collision.sourcePath}:${collision.name}`}>
                            <FormattedMessage
                              {...messages.resourceNameRow}
                              values={{
                                keys: intl.formatList(collision.keys, { type: "conjunction" }),
                                name: collision.name,
                                file: collision.sourcePath,
                              }}
                            />
                          </ListItem>
                        ))}
                      </List>
                      {collisions.length > MAX_LISTED_COLLISIONS ? (
                        <p>
                          <FormattedMessage
                            {...messages.moreCollisions}
                            values={{ count: collisions.length - MAX_LISTED_COLLISIONS }}
                          />
                        </p>
                      ) : null}
                      <p>
                        <FormattedMessage {...messages.resourceNamesHelp} />
                      </p>
                    </AlertDescription>
                  </Alert>
                ) : null}
                {isAndroid && check.isError ? (
                  <Alert announce="urgent" intent="warning">
                    <WarningIcon />
                    <AlertTitle>
                      <FormattedMessage {...messages.checkFailed} />
                    </AlertTitle>
                    <AlertDescription>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => void check.refetch()}
                      >
                        <FormattedMessage {...messages.retry} />
                      </Button>
                    </AlertDescription>
                  </Alert>
                ) : null}
                {hasConflict || draft.fileIds.length === 0 || draft.locales.length === 0 ? null : (
                  <TypographyP size="small" tone="subtle">
                    {outputSummary}
                  </TypographyP>
                )}
              </>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/40 px-4 py-3">
                  <div className="grid min-w-0 gap-1">
                    <span className="truncate text-sm font-medium">{draft.name.trim()}</span>
                    <span className="text-sm text-muted-foreground">{outputSummary}</span>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isSubmitting}
                    onClick={() => setStep("content")}
                  >
                    <FormattedMessage {...messages.editContent} />
                  </Button>
                </div>
                <fieldset className="grid gap-2" disabled={isSubmitting}>
                  <legend className="mb-2 text-sm font-medium">
                    <FormattedMessage {...messages.deliverFrom} />
                  </legend>
                  <DestinationCard
                    checked={draft.destinationId === null}
                    onSelect={() => update({ destinationId: null })}
                    title={<FormattedMessage {...tabMessages.hostedCdn} />}
                    detail={<FormattedMessage {...messages.hostedDetail} />}
                  />
                  {data.destinations.map((destination) => (
                    <DestinationCard
                      key={destination.id}
                      checked={draft.destinationId === destination.id}
                      onSelect={() => update({ destinationId: destination.id })}
                      title={destination.name}
                      detail={`${destination.bucket} · ${destination.region}`}
                    />
                  ))}
                </fieldset>
                {canConnectStorage ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isSubmitting}
                      onClick={() => setIsStorageOpen(true)}
                    >
                      <PlusIcon data-icon="inline-start" />
                      <FormattedMessage {...messages.connectStorage} />
                    </Button>
                    {/* A new tab, so the unfinished distribution stays open. */}
                    <Button
                      nativeButton={false}
                      size="sm"
                      variant="link"
                      render={
                        <Link
                          href={storageSettingsPath(scope.organizationSlug)}
                          target="_blank"
                          rel="noreferrer"
                        />
                      }
                    >
                      <FormattedMessage {...messages.manageStorage} />
                    </Button>
                  </div>
                ) : (
                  <TypographyP size="small" tone="subtle">
                    <FormattedMessage {...messages.selectStorageOnly} />
                  </TypographyP>
                )}
                {connected && connected.id === draft.destinationId ? (
                  <Alert announce="polite" intent="success">
                    <AlertTitle>
                      <FormattedMessage {...messages.storageVerified} />
                    </AlertTitle>
                    <AlertDescription>
                      <FormattedMessage
                        {...messages.storageSelected}
                        values={{ name: connected.name }}
                      />
                    </AlertDescription>
                  </Alert>
                ) : (
                  <Alert announce="static" intent="info">
                    <AlertDescription>
                      <FormattedMessage {...messages.nothingPublished} />
                    </AlertDescription>
                  </Alert>
                )}
                {createError ? (
                  <Alert announce="urgent" intent="destructive">
                    <WarningIcon />
                    <AlertTitle>
                      <FormattedMessage {...messages.createFailed} />
                    </AlertTitle>
                    <AlertDescription>{createError}</AlertDescription>
                  </Alert>
                ) : null}
              </>
            )}
          </div>

          <DialogFooter>
            {step === "content" ? (
              <>
                {hasConflict ? (
                  <TypographyP size="small" tone="critical" className="me-auto self-center">
                    <FormattedMessage {...messages.resolveConflict} />
                  </TypographyP>
                ) : null}
                <Button type="button" variant="outline" onClick={requestClose}>
                  <FormattedMessage {...tabMessages.cancel} />
                </Button>
                <Button
                  type="button"
                  disabled={hasConflict || isChecking}
                  aria-busy={isChecking}
                  onClick={continueToDelivery}
                >
                  <FormattedMessage {...messages.continue} />
                </Button>
              </>
            ) : (
              <>
                <Button
                  type="button"
                  variant="outline"
                  className="sm:me-auto"
                  disabled={isSubmitting}
                  onClick={() => setStep("content")}
                >
                  <FormattedMessage {...messages.back} />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={isSubmitting}
                  onClick={requestClose}
                >
                  <FormattedMessage {...tabMessages.cancel} />
                </Button>
                <Button
                  type="button"
                  disabled={isSubmitting}
                  aria-busy={isSubmitting}
                  onClick={() => void create()}
                >
                  <FormattedMessage {...(createError ? messages.retry : messages.create)} />
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {isStorageOpen ? (
        <CdnDestinationFormSheet
          forDistribution={draft.name.trim()}
          onClose={() => setIsStorageOpen(false)}
          onSubmit={async (input) => {
            const destination = await client.settings.createCdnDestination(
              scope.organizationSlug,
              input,
            );
            await onDestinationAdded();
            update({ destinationId: destination.id });
            setConnected({ id: destination.id, name: destination.name });
            setIsStorageOpen(false);
          }}
        />
      ) : null}

      <AlertDialog open={isDiscardOpen} onOpenChange={setIsDiscardOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <FormattedMessage {...messages.discardTitle} />
            </AlertDialogTitle>
            <AlertDialogDescription>
              <FormattedMessage {...messages.discardDescription} />
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>
              <FormattedMessage {...messages.keepEditing} />
            </AlertDialogCancel>
            <Button type="button" variant="destructive" onClick={onClose}>
              <FormattedMessage {...messages.discard} />
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function DestinationCard({
  checked,
  onSelect,
  title,
  detail,
}: {
  checked: boolean;
  onSelect: () => void;
  title: ReactNode;
  detail: ReactNode;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-lg border px-4 py-3 has-checked:border-primary has-checked:bg-primary-muted/40">
      <input
        type="radio"
        name="new-distribution-destination"
        className="mt-1 accent-primary"
        checked={checked}
        onChange={onSelect}
      />
      <span className="grid min-w-0 gap-0.5 text-sm">
        <span className="font-medium break-words">{title}</span>
        <span className="break-words text-muted-foreground">{detail}</span>
      </span>
    </label>
  );
}

function SelectionList({
  title,
  searchLabel,
  options,
  selected,
  onChange,
  empty,
  error,
}: {
  title: string;
  searchLabel: string;
  options: { value: string; label: string; isConflict?: boolean }[];
  selected: string[];
  onChange: (selected: string[]) => void;
  empty: ReactNode;
  error: ReactNode;
}) {
  const [query, setQuery] = useState("");
  const normalized = query.trim().toLocaleLowerCase();
  const visible = normalized
    ? options.filter((option) => option.label.toLocaleLowerCase().includes(normalized))
    : options;
  const selectedValues = new Set(selected);
  const isAllSelected =
    visible.length > 0 && visible.every((option) => selectedValues.has(option.value));

  /** Keeps the options' order, whatever order they were ticked in. */
  function select(values: ReadonlySet<string>) {
    onChange(options.map((option) => option.value).filter((value) => values.has(value)));
  }

  function toggleAll() {
    const next = new Set(selectedValues);
    for (const option of visible) {
      if (isAllSelected) {
        next.delete(option.value);
      } else {
        next.add(option.value);
      }
    }
    select(next);
  }

  function toggle(value: string) {
    const next = new Set(selectedValues);
    if (!next.delete(value)) {
      next.add(value);
    }
    select(next);
  }

  return (
    <fieldset className="grid min-w-0 content-start gap-2">
      <legend className="sr-only">{title}</legend>
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium" aria-hidden>
          {title}
        </span>
        <span className="text-xs text-muted-foreground">
          <FormattedMessage
            {...messages.selectedCount}
            values={{ selected: selected.length, total: options.length }}
          />
        </span>
      </div>
      {options.length > SEARCHABLE_LIST_LENGTH ? (
        <Input
          type="search"
          value={query}
          aria-label={searchLabel}
          placeholder={searchLabel}
          onChange={(event) => setQuery(event.target.value)}
        />
      ) : null}
      {options.length === 0 ? (
        <TypographyP size="small" tone="subtle">
          {empty}
        </TypographyP>
      ) : (
        <div className="max-h-64 divide-y overflow-y-auto rounded-lg border">
          {visible.length > 0 ? (
            <label className="flex items-center gap-2 px-3 py-2 text-sm font-medium">
              <Checkbox checked={isAllSelected} onCheckedChange={toggleAll} />
              <FormattedMessage {...messages.selectAll} />
            </label>
          ) : (
            <TypographyP size="small" tone="subtle" className="px-3 py-2">
              <FormattedMessage {...messages.noMatches} />
            </TypographyP>
          )}
          {visible.map((option) => (
            <label key={option.value} className="flex items-center gap-2 px-3 py-2 text-sm">
              <Checkbox
                checked={selectedValues.has(option.value)}
                onCheckedChange={() => toggle(option.value)}
              />
              <span className={option.isConflict ? "break-all text-destructive" : "break-all"}>
                {option.label}
              </span>
            </label>
          ))}
        </div>
      )}
      {error ? <FieldError>{error}</FieldError> : null}
    </fieldset>
  );
}
