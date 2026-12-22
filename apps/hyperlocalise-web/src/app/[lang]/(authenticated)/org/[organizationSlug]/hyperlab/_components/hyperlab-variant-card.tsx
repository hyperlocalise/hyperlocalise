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
import Link from "next/link";
import { useEffect, useState } from "react";
import { LinkIcon, PlusIcon, TrashIcon } from "@phosphor-icons/react";
import { observer } from "mobx-react-lite";
import { useMutation } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { buildProjectPath } from "@/components/app-shell/navigation-config";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetBody,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TypographyP } from "@/components/ui/typography";

import { useHyperlabWorkspace } from "../store/hyperlab-workspace-context";
import {
  readHyperlabJson,
  useHyperlabClient,
  type HyperlabAssignment,
  type HyperlabFlag,
  type HyperlabOtaDistribution,
  type HyperlabVariant,
} from "./hyperlab-api";
import { hyperlabMessages as messages } from "./hyperlab.messages";
import { hyperlabExperimentMessages as experimentMessages } from "./hyperlab-experiment.messages";
import { useHyperlabErrorToast } from "./hyperlab-issues";
import { HyperlabPackSelect } from "./hyperlab-pack-select";
import { rolloutToPercent } from "./hyperlab-schedule";

/**
 * Runs one change to a variant and refreshes the experiment. A refused change says why, such as a
 * running experiment that would lose its only live pack.
 */
function useVariantChange(onRefresh: () => Promise<void>) {
  const intl = useIntl();
  const showError = useHyperlabErrorToast();
  return useMutation({
    mutationFn: async (send: () => Promise<Response>) => {
      const response = await send();
      if (!response.ok) {
        await readHyperlabJson(response, intl.formatMessage(messages.loadError));
      }
    },
    onSuccess: async () => {
      toast.success(intl.formatMessage(messages.saveSuccess));
      await onRefresh();
    },
    onError: showError,
  });
}

export const HyperlabVariantCard = observer(function HyperlabVariantCard({
  organizationSlug,
  variant,
  flags,
  assignments,
  distributions,
  canEdit,
  isAb,
  hasSiblings,
  onRefresh,
}: {
  organizationSlug: string;
  variant: HyperlabVariant;
  flags: HyperlabFlag[];
  assignments: HyperlabAssignment[];
  distributions: HyperlabOtaDistribution[];
  canEdit: boolean;
  isAb: boolean;
  hasSiblings: boolean;
  onRefresh: () => Promise<void>;
}) {
  const intl = useIntl();
  const client = useHyperlabClient();
  const { ui: uiStore } = useHyperlabWorkspace();
  const change = useVariantChange(onRefresh);
  const flagsById = new Map(flags.map((flag) => [flag.id, flag]));
  const { ota } = variant;
  const param = { organizationSlug, variantId: variant.id };

  return (
    <Card role="group" aria-label={variant.key}>
      <CardHeader>
        <Row spacing="1.5u" align="spaceBetween" alignY="center">
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle tagName="h2">{variant.key}</CardTitle>
            {variant.isControl ? (
              <Badge variant="outline">
                <FormattedMessage {...experimentMessages.controlBadge} />
              </Badge>
            ) : null}
            {isAb ? (
              <TypographyP size="small" tone="subtle">
                <FormattedMessage
                  {...messages.allocation}
                  values={{ percent: rolloutToPercent(variant.rolloutPercentage) }}
                />
              </TypographyP>
            ) : null}
          </div>
          {canEdit ? (
            <div className="flex flex-wrap items-center gap-2">
              <RenameVariantDialog
                variant={variant}
                isPending={change.isPending}
                onRename={(key) =>
                  change.mutateAsync(() =>
                    client.variants[":variantId"].$put({ param, json: { key } }),
                  )
                }
              />
              {isAb && !variant.isControl ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={change.isPending}
                  onClick={() =>
                    change.mutate(() =>
                      client.variants[":variantId"].$put({ param, json: { isControl: true } }),
                    )
                  }
                >
                  <FormattedMessage {...experimentMessages.makeControl} />
                </Button>
              ) : null}
              {isAb && hasSiblings && !variant.isControl ? (
                <AlertDialog>
                  <AlertDialogTrigger render={<Button variant="ghost" size="sm" />}>
                    <TrashIcon data-icon="inline-start" />
                    <FormattedMessage {...messages.deleteVariant} />
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>
                        <FormattedMessage {...messages.deleteVariantConfirmTitle} />
                      </AlertDialogTitle>
                      <AlertDialogDescription>
                        <FormattedMessage
                          {...messages.deleteVariantConfirmBody}
                          values={{ name: variant.key }}
                        />
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>
                        <FormattedMessage {...messages.cancel} />
                      </AlertDialogCancel>
                      <AlertDialogAction
                        variant="destructive"
                        disabled={change.isPending}
                        onClick={() =>
                          change.mutate(() => client.variants[":variantId"].$delete({ param }))
                        }
                      >
                        <TrashIcon data-icon="inline-start" />
                        <FormattedMessage {...messages.deleteVariant} />
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              ) : null}
            </div>
          ) : null}
        </Row>
      </CardHeader>
      <CardContent>
        <Rows spacing="2u">
          <Rows spacing="1u">
            <HyperlabPackSelect
              id={`hyperlab-pack-${variant.id}`}
              distributions={distributions}
              current={ota}
              value={ota?.distributionId ?? ""}
              disabled={!canEdit || change.isPending}
              onChange={(distributionId) => {
                if (distributionId !== (ota?.distributionId ?? "")) {
                  change.mutate(() =>
                    client.variants[":variantId"].ota.$put({
                      param,
                      json: { distributionId: distributionId || null },
                    }),
                  );
                }
              }}
            />
            {ota ? (
              <Row spacing="1u" alignY="center">
                {ota.revoked ? (
                  <Badge variant="destructive">
                    <FormattedMessage {...experimentMessages.packRevoked} />
                  </Badge>
                ) : (
                  <TypographyP size="small" tone="subtle">
                    {ota.releaseSequence === null ? (
                      <FormattedMessage {...experimentMessages.packNotPublished} />
                    ) : (
                      <FormattedMessage
                        {...experimentMessages.packRelease}
                        values={{
                          sequence: ota.releaseSequence,
                          locales: intl.formatList(ota.locales, { type: "unit" }),
                        }}
                      />
                    )}
                  </TypographyP>
                )}
                <Link
                  href={`${buildProjectPath(organizationSlug, ota.projectId, "releases")}?distribution=${ota.distributionId}`}
                  className="text-sm underline underline-offset-4"
                >
                  <FormattedMessage {...experimentMessages.openDistribution} />
                </Link>
              </Row>
            ) : null}
            <TypographyP size="xsmall" tone="subtle">
              <FormattedMessage {...messages.variantOtaHint} />
            </TypographyP>
          </Rows>
          <Rows spacing="1.5u">
            <Row spacing="1.5u" align="spaceBetween" alignY="center">
              <TypographyP size="small" weight="medium">
                <FormattedMessage {...messages.variantFlagsTitle} />
              </TypographyP>
              {canEdit ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => uiStore.setVariantSheetOpen(variant.id, true)}
                >
                  <PlusIcon data-icon="inline-start" />
                  <FormattedMessage {...messages.attachFlag} />
                </Button>
              ) : null}
            </Row>
            {assignments.length === 0 ? (
              <TypographyP size="small" tone="subtle">
                <FormattedMessage {...messages.noVariantFlags} />
              </TypographyP>
            ) : (
              assignments.map((assignment) => (
                <AssignmentRow
                  key={assignment.id}
                  organizationSlug={organizationSlug}
                  assignment={assignment}
                  name={flagsById.get(assignment.flagId)?.key ?? assignment.flagId}
                  canEdit={canEdit}
                  onRefresh={onRefresh}
                />
              ))
            )}
          </Rows>
          {canEdit && isAb && hasSiblings && variant.isControl ? (
            <TypographyP size="xsmall" tone="subtle">
              <FormattedMessage {...experimentMessages.removeControlHint} />
            </TypographyP>
          ) : null}
        </Rows>
      </CardContent>
      <AttachFlagSheet
        open={uiStore.isVariantSheetOpen(variant.id)}
        onOpenChange={(open) => uiStore.setVariantSheetOpen(variant.id, open)}
        organizationSlug={organizationSlug}
        variant={variant}
        flags={flags}
        assignedFlagIds={new Set(assignments.map((assignment) => assignment.flagId))}
        onRefresh={onRefresh}
      />
    </Card>
  );
});

function RenameVariantDialog({
  variant,
  isPending,
  onRename,
}: {
  variant: HyperlabVariant;
  isPending: boolean;
  onRename: (key: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState(variant.key);
  const id = `hyperlab-rename-${variant.id}`;
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setKey(variant.key);
        setOpen(next);
      }}
    >
      <DialogTrigger render={<Button type="button" variant="ghost" size="sm" />}>
        <FormattedMessage {...experimentMessages.rename} />
      </DialogTrigger>
      <DialogContent>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            // The failure is already shown; the dialog stays open to correct the name.
            onRename(key.trim()).then(
              () => setOpen(false),
              () => undefined,
            );
          }}
        >
          <DialogHeader>
            <DialogTitle>
              <FormattedMessage {...experimentMessages.renameTitle} />
            </DialogTitle>
            <DialogDescription>
              <FormattedMessage {...experimentMessages.renameBody} />
            </DialogDescription>
          </DialogHeader>
          <Field>
            <FieldLabel htmlFor={id}>
              <FormattedMessage {...messages.variantKeyLabel} />
            </FieldLabel>
            <Input id={id} value={key} onChange={(event) => setKey(event.target.value)} required />
          </Field>
          <DialogFooter>
            <Button type="submit" disabled={isPending || !key.trim() || key.trim() === variant.key}>
              <FormattedMessage {...messages.save} />
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function parseFlagValue(text: string): { ok: true; value: unknown } | { ok: false } {
  if (!text.trim()) {
    return { ok: true, value: null };
  }
  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return { ok: false };
  }
}

const AssignmentRow = observer(function AssignmentRow({
  organizationSlug,
  assignment,
  name,
  canEdit,
  onRefresh,
}: {
  organizationSlug: string;
  assignment: HyperlabAssignment;
  name: string;
  canEdit: boolean;
  onRefresh: () => Promise<void>;
}) {
  const intl = useIntl();
  const client = useHyperlabClient();
  const change = useVariantChange(onRefresh);
  const saved =
    assignment.payload === null || assignment.payload === undefined
      ? ""
      : JSON.stringify(assignment.payload);
  // In the store, not the row: another tab unmounts this, and leaving the page must warn.
  const { experiment: store } = useHyperlabWorkspace();
  const valueText = store.flagValueDrafts[assignment.id] ?? saved;
  const parsed = parseFlagValue(valueText);
  const param = { organizationSlug, assignmentId: assignment.id };
  const id = `hyperlab-value-${assignment.id}`;

  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <Field className="w-72 max-w-full">
        <FieldLabel htmlFor={id} className="break-all">
          {name}
        </FieldLabel>
        <Input
          id={id}
          font="mono"
          value={valueText}
          onChange={(event) =>
            store.setFlagValueDraft(
              assignment.id,
              event.target.value === saved ? null : event.target.value,
            )
          }
          placeholder={intl.formatMessage(experimentMessages.flagValuePlaceholder)}
          disabled={!canEdit}
          aria-invalid={!parsed.ok}
        />
        {parsed.ok ? null : (
          <FieldError>
            <FormattedMessage {...experimentMessages.problemValue} />
          </FieldError>
        )}
      </Field>
      <div className="flex flex-wrap items-center gap-2">
        {canEdit && valueText !== saved ? (
          <Button
            type="button"
            size="sm"
            disabled={!parsed.ok || change.isPending}
            onClick={() => {
              if (parsed.ok) {
                // Awaited, not a mutate callback: those are skipped once another tab is open.
                void change
                  .mutateAsync(() =>
                    client.assignments[":assignmentId"].$put({
                      param,
                      json: { payload: parsed.value },
                    }),
                  )
                  .then(
                    () => store.markFlagValueSaved(assignment.id, valueText),
                    () => undefined,
                  );
              }
            }}
          >
            <FormattedMessage {...experimentMessages.saveValue} />
          </Button>
        ) : null}
        <Switch
          checked={assignment.enabled}
          disabled={!canEdit || change.isPending}
          aria-label={intl.formatMessage(experimentMessages.flagEnabledLabel, { flag: name })}
          onCheckedChange={(enabled) =>
            change.mutate(() =>
              client.assignments[":assignmentId"].$put({ param, json: { enabled } }),
            )
          }
        />
        {canEdit ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={change.isPending}
            onClick={() =>
              void change
                .mutateAsync(() => client.assignments[":assignmentId"].$delete({ param }))
                .then(
                  () => store.setFlagValueDraft(assignment.id, null),
                  () => undefined,
                )
            }
          >
            <FormattedMessage {...messages.removeFlag} />
          </Button>
        ) : null}
      </div>
    </div>
  );
});

function AttachFlagSheet({
  open,
  onOpenChange,
  organizationSlug,
  variant,
  flags,
  assignedFlagIds,
  onRefresh,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationSlug: string;
  variant: HyperlabVariant;
  flags: HyperlabFlag[];
  assignedFlagIds: Set<string>;
  onRefresh: () => Promise<void>;
}) {
  const intl = useIntl();
  const client = useHyperlabClient();
  const showError = useHyperlabErrorToast();
  const available = flags.filter(
    (flag) => flag.kind === "experiment" && !assignedFlagIds.has(flag.id),
  );
  const firstAvailableId = available[0]?.id ?? "";
  const [tab, setTab] = useState("existing");
  const [flagId, setFlagId] = useState(firstAvailableId);
  const [newKey, setNewKey] = useState("");

  useEffect(() => {
    if (!open) {
      return;
    }
    setFlagId(firstAvailableId);
    setNewKey("");
    setTab(firstAvailableId ? "existing" : "new");
  }, [open, firstAvailableId]);

  const attachExisting = useMutation({
    mutationFn: async () => {
      const response = await client.assignments.$post({
        param: { organizationSlug },
        json: { flagId, variantId: variant.id, enabled: true },
      });
      return readHyperlabJson(response, intl.formatMessage(messages.loadError));
    },
    onSuccess: async () => {
      toast.success(intl.formatMessage(messages.createSuccess));
      onOpenChange(false);
      await onRefresh();
    },
    onError: showError,
  });

  const createAndAttach = useMutation({
    mutationFn: async () => {
      const createResponse = await client.flags.$post({
        param: { organizationSlug },
        json: { key: newKey, kind: "experiment" },
      });
      const created = await readHyperlabJson<{ flag: HyperlabFlag }>(
        createResponse,
        intl.formatMessage(messages.loadError),
      );
      const assignResponse = await client.assignments.$post({
        param: { organizationSlug },
        json: { flagId: created.flag.id, variantId: variant.id, enabled: true },
      });
      return readHyperlabJson(assignResponse, intl.formatMessage(messages.loadError));
    },
    onSuccess: async () => {
      toast.success(intl.formatMessage(messages.createSuccess));
      onOpenChange(false);
      await onRefresh();
    },
    onError: showError,
  });

  const flagItems = available.map((flag) => ({ value: flag.id, label: flag.key }));

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>
            <FormattedMessage {...messages.attachFlagTitle} values={{ variant: variant.key }} />
          </SheetTitle>
          <SheetDescription>
            <FormattedMessage {...messages.attachFlagDescription} />
          </SheetDescription>
        </SheetHeader>
        <SheetBody>
          <div className="flex flex-col gap-4">
            <Tabs value={tab} onValueChange={(value) => setTab(String(value))}>
              <TabsList className="w-full">
                <TabsTrigger value="existing">
                  <FormattedMessage {...messages.existingFlagTab} />
                </TabsTrigger>
                <TabsTrigger value="new">
                  <FormattedMessage {...messages.newFlagTab} />
                </TabsTrigger>
              </TabsList>
              <TabsContent value="existing">
                {available.length === 0 ? (
                  <TypographyP size="small" tone="subtle">
                    <FormattedMessage {...messages.noFlagsToAttach} />
                  </TypographyP>
                ) : (
                  <Field>
                    <FieldLabel>
                      <FormattedMessage {...messages.pickFlagLabel} />
                    </FieldLabel>
                    <Select
                      value={flagId}
                      items={flagItems}
                      onValueChange={(next) => {
                        if (next) {
                          setFlagId(next);
                        }
                      }}
                    >
                      <SelectTrigger width="full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          {flagItems.map((item) => (
                            <SelectItem key={item.value} value={item.value} label={item.label}>
                              {item.label}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </Field>
                )}
              </TabsContent>
              <TabsContent value="new">
                <Field>
                  <FieldLabel htmlFor="hyperlab-attach-new-flag">
                    <FormattedMessage {...messages.flagKeyLabel} />
                  </FieldLabel>
                  <Input
                    id="hyperlab-attach-new-flag"
                    value={newKey}
                    onChange={(event) => setNewKey(event.target.value)}
                    placeholder="japan-checkout-cta"
                  />
                  <FieldDescription>
                    <FormattedMessage {...messages.flagKeyHint} />
                  </FieldDescription>
                </Field>
              </TabsContent>
            </Tabs>
          </div>
        </SheetBody>
        <SheetFooter>
          {tab === "existing" ? (
            <Button
              type="button"
              disabled={!flagId || attachExisting.isPending}
              onClick={() => attachExisting.mutate()}
            >
              {attachExisting.isPending ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <LinkIcon data-icon="inline-start" />
              )}
              <FormattedMessage {...messages.attachFlag} />
            </Button>
          ) : (
            <Button
              type="button"
              disabled={!newKey.trim() || createAndAttach.isPending}
              onClick={() => createAndAttach.mutate()}
            >
              {createAndAttach.isPending ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <PlusIcon data-icon="inline-start" />
              )}
              <FormattedMessage {...messages.createFlag} />
            </Button>
          )}
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
