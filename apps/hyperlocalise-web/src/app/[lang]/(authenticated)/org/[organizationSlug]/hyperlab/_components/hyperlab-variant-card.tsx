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
import { DeleteDialog } from "@/components/ui/delete-dialog";
import { FailureNotice } from "@/components/ui/failure-notice";
import Link from "next/link";
import { useEffect, useState } from "react";
import { LinkIcon, PlusIcon, TrashIcon } from "@phosphor-icons/react";
import { observer } from "mobx-react-lite";
import { useMutation } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { DoneMark, useDoneMark, type DoneMarkState } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useRemovedRow } from "@/hooks/use-removed-row";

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
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Text, TypographyP } from "@/components/ui/typography";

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
import { useHyperlabFailure } from "./hyperlab-issues";
import { HyperlabPackSelect } from "@/packages/hyperlab/running-experiments/pack-select";
import { rolloutToPercent } from "@/packages/hyperlab/splitting-traffic/rollout";

/** What a card marks as done. A flag that was just added is marked by its own id. */
const NAME_PLACE = "name";
const PACK_PLACE = "pack";

const assignmentKey = (assignment: HyperlabAssignment) => assignment.id;

type VariantChange = {
  send: () => Promise<Response>;
  /** Says what worked. Runs once the page has the new values. */
  onDone?: () => void;
};

/**
 * Runs one change to a variant and refreshes the experiment. A refused change says why, such as a
 * running experiment that would lose its only live pack.
 */
function useVariantChange(onRefresh: () => Promise<void>) {
  const failure = useHyperlabFailure();
  const change = useMutation({
    onMutate: failure.clear,
    mutationFn: async ({ send }: VariantChange) => {
      const response = await send();
      if (!response.ok) {
        await readHyperlabJson(response, "");
      }
    },
    onSuccess: async (_result, { onDone }) => {
      await onRefresh();
      onDone?.();
    },
    onError: (error) => failure.show(experimentMessages.changeFailed, error),
  });
  return { change, failure };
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
  isNew,
  onRefresh,
  onDeleted,
}: {
  organizationSlug: string;
  variant: HyperlabVariant;
  flags: HyperlabFlag[];
  assignments: HyperlabAssignment[];
  distributions: HyperlabOtaDistribution[];
  canEdit: boolean;
  isAb: boolean;
  hasSiblings: boolean;
  /** Says "Added" beside the name for a moment. */
  isNew: boolean;
  onRefresh: () => Promise<void>;
  onDeleted: () => void;
}) {
  const intl = useIntl();
  const client = useHyperlabClient();
  const { ui: uiStore } = useHyperlabWorkspace();
  const { change, failure } = useVariantChange(onRefresh);
  // Apart from the others, so that each question shows its own failure.
  const { change: rename, failure: renameFailure } = useVariantChange(onRefresh);
  const { change: removal, failure: removalFailure } = useVariantChange(onRefresh);
  const isBusy = change.isPending || rename.isPending || removal.isPending;
  const flagsById = new Map(flags.map((flag) => [flag.id, flag]));
  const { ota } = variant;
  const done = useDoneMark();
  const saved = (place: string) => () =>
    done.show(intl.formatMessage(doneMarkMessages.saved), place);
  const removedFlag = useRemovedRow(assignments, assignmentKey);
  const undoRemoval = useMutation({
    onMutate: failure.clear,
    mutationFn: async ({ flagId, enabled, payload }: HyperlabAssignment) =>
      readHyperlabJson(
        await client.assignments.$post({
          param: { organizationSlug },
          json: { flagId, variantId: variant.id, enabled, payload },
        }),
        "",
      ),
    onSuccess: async (_result, { flagId }) => {
      await onRefresh();
      removedFlag.clear();
      done.show(intl.formatMessage(doneMarkMessages.restored), flagId);
    },
    onError: (error) => failure.show(experimentMessages.attachFlagFailed, error),
  });
  const param = { organizationSlug, variantId: variant.id };

  return (
    <Card role="group" aria-label={variant.key}>
      <CardHeader>
        <Row spacing="1.5u" align="spaceBetween" alignY="center">
          <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
            <CardTitle tagName="h2">{variant.key}</CardTitle>
            {isNew ? (
              <DoneMark leaves>
                <FormattedMessage {...doneMarkMessages.added} />
              </DoneMark>
            ) : (
              done.markAt(NAME_PLACE)
            )}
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
          </Row>
          {canEdit ? (
            <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
              <RenameVariantDialog
                variant={variant}
                isPending={isBusy}
                failure={renameFailure}
                onRename={(key) =>
                  rename.mutateAsync({
                    send: () => client.variants[":variantId"].$put({ param, json: { key } }),
                    onDone: saved(NAME_PLACE),
                  })
                }
              />
              {isAb && !variant.isControl ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={isBusy}
                  onClick={() =>
                    change.mutate({
                      send: () =>
                        client.variants[":variantId"].$put({ param, json: { isControl: true } }),
                      onDone: saved(NAME_PLACE),
                    })
                  }
                >
                  <FormattedMessage {...experimentMessages.makeControl} />
                </Button>
              ) : null}
              {isAb && hasSiblings && !variant.isControl ? (
                <DeleteDialog
                  trigger={
                    <Button variant="ghost" size="sm">
                      <TrashIcon data-icon="inline-start" />
                      <FormattedMessage {...messages.deleteVariant} />
                    </Button>
                  }
                  title={
                    <FormattedMessage
                      {...messages.deleteVariantConfirmTitle}
                      values={{ name: variant.key }}
                    />
                  }
                  description={<FormattedMessage {...messages.deleteVariantConfirmBody} />}
                  confirmLabel={<FormattedMessage {...messages.deleteVariant} />}
                  pending={removal.isPending}
                  failure={
                    removal.isError ? (
                      <FailureNotice
                        title={intl.formatMessage(experimentMessages.removeVersionFailed)}
                        reason={removalFailure.explain(removal.error)}
                      />
                    ) : null
                  }
                  onOpenChange={(open) => {
                    if (!open) removal.reset();
                  }}
                  onConfirm={() =>
                    removal.mutate({
                      send: async () => {
                        const response = await client.variants[":variantId"].$delete({ param });
                        // Before the refresh, which takes this card away.
                        if (response.ok) onDeleted();
                        return response;
                      },
                    })
                  }
                />
              ) : null}
            </Row>
          ) : null}
        </Row>
      </CardHeader>
      <CardContent>
        <Rows spacing="3u">
          {failure.notice}
          <Rows spacing="1u">
            <HyperlabPackSelect
              id={`hyperlab-pack-${variant.id}`}
              distributions={distributions}
              current={ota}
              value={ota?.distributionId ?? ""}
              disabled={!canEdit || isBusy}
              onChange={(distributionId) => {
                if (distributionId !== (ota?.distributionId ?? "")) {
                  change.mutate({
                    send: () =>
                      client.variants[":variantId"].ota.$put({
                        param,
                        json: { distributionId: distributionId || null },
                      }),
                    onDone: saved(PACK_PLACE),
                  });
                }
              }}
            />
            {done.markAt(PACK_PLACE)}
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
            <TypographyP size="small" tone="subtle">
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
            {removedFlag.rows.length === 0 ? (
              <TypographyP size="small" tone="subtle">
                <FormattedMessage {...messages.noVariantFlags} />
              </TypographyP>
            ) : (
              removedFlag.rows.map((assignment) => {
                const name = flagsById.get(assignment.flagId)?.key ?? assignment.flagId;
                const removedMark = removedFlag.markAt(assignment.id);
                return removedMark ? (
                  <Row key={assignment.id} spacing="1u" alignY="center" wrap="wrap">
                    <Text size="small" weight="medium" breakBehavior="all">
                      {name}
                    </Text>
                    {removedMark}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      pending={undoRemoval.isPending}
                      onClick={() => undoRemoval.mutate(assignment)}
                    >
                      <FormattedMessage {...doneMarkMessages.undo} />
                    </Button>
                  </Row>
                ) : (
                  <AssignmentRow
                    key={assignment.id}
                    organizationSlug={organizationSlug}
                    assignment={assignment}
                    name={name}
                    canEdit={canEdit}
                    done={done}
                    onRefresh={onRefresh}
                    onRemoved={() =>
                      removedFlag.remove(assignment, intl.formatMessage(doneMarkMessages.removed), {
                        canUndo: true,
                      })
                    }
                  />
                );
              })
            )}
          </Rows>
          {canEdit && isAb && hasSiblings && variant.isControl ? (
            <TypographyP size="small" tone="subtle">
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
        onAttached={(addedFlagId) =>
          done.show(intl.formatMessage(doneMarkMessages.added), addedFlagId)
        }
      />
    </Card>
  );
});

function RenameVariantDialog({
  variant,
  isPending,
  failure,
  onRename,
}: {
  variant: HyperlabVariant;
  isPending: boolean;
  failure: Pick<ReturnType<typeof useHyperlabFailure>, "notice" | "clear">;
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
        failure.clear();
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
          {failure.notice}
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
  done,
  onRefresh,
  onRemoved,
}: {
  organizationSlug: string;
  assignment: HyperlabAssignment;
  name: string;
  canEdit: boolean;
  /** The marks of the card, by flag id. */
  done: DoneMarkState;
  onRefresh: () => Promise<void>;
  /** Runs before the refresh, so that the row keeps its place. */
  onRemoved: () => void;
}) {
  const intl = useIntl();
  const client = useHyperlabClient();
  const { change, failure } = useVariantChange(onRefresh);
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
  const onDone = () => done.show(intl.formatMessage(doneMarkMessages.saved), assignment.flagId);

  return (
    <Rows spacing="1u">
      <Row
        spacing="1.5u"
        alignX="spaceBetween"
        alignY="end"
        wrap="wrap"
        constrainChildren={false}
        width="auto"
      >
        <Field width="lg">
          <FieldLabel htmlFor={id} breakBehavior="all">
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
        <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
          {canEdit && valueText !== saved ? (
            <Button
              type="button"
              size="sm"
              disabled={!parsed.ok || change.isPending}
              onClick={() => {
                if (parsed.ok) {
                  // Awaited, not a mutate callback: those are skipped once another tab is open.
                  void change
                    .mutateAsync({
                      send: () =>
                        client.assignments[":assignmentId"].$put({
                          param,
                          json: { payload: parsed.value },
                        }),
                      onDone,
                    })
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
          {done.markAt(assignment.flagId)}
          <Switch
            checked={assignment.enabled}
            disabled={!canEdit || change.isPending}
            aria-label={intl.formatMessage(experimentMessages.flagEnabledLabel, { flag: name })}
            onCheckedChange={(enabled) =>
              change.mutate({
                send: () => client.assignments[":assignmentId"].$put({ param, json: { enabled } }),
                onDone,
              })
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
                  .mutateAsync({
                    send: async () => {
                      const response = await client.assignments[":assignmentId"].$delete({ param });
                      if (response.ok) onRemoved();
                      return response;
                    },
                  })
                  .then(
                    () => store.setFlagValueDraft(assignment.id, null),
                    () => undefined,
                  )
              }
            >
              <FormattedMessage {...messages.removeFlag} />
            </Button>
          ) : null}
        </Row>
      </Row>
      {failure.notice}
    </Rows>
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
  onAttached,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationSlug: string;
  variant: HyperlabVariant;
  flags: HyperlabFlag[];
  assignedFlagIds: Set<string>;
  onRefresh: () => Promise<void>;
  /** Runs once the card has the flag. */
  onAttached: (flagId: string) => void;
}) {
  const client = useHyperlabClient();
  const failure = useHyperlabFailure();
  const { clear: clearFailure } = failure;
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
    clearFailure();
    setFlagId(firstAvailableId);
    setNewKey("");
    setTab(firstAvailableId ? "existing" : "new");
  }, [open, firstAvailableId, clearFailure]);

  const attachExisting = useMutation({
    onMutate: failure.clear,
    mutationFn: async () => {
      const response = await client.assignments.$post({
        param: { organizationSlug },
        json: { flagId, variantId: variant.id, enabled: true },
      });
      await readHyperlabJson(response, "");
      return flagId;
    },
    onSuccess: async (attachedFlagId) => {
      onOpenChange(false);
      await onRefresh();
      onAttached(attachedFlagId);
    },
    onError: (error) => failure.show(experimentMessages.attachFlagFailed, error),
  });

  const createAndAttach = useMutation({
    onMutate: failure.clear,
    mutationFn: async () => {
      const createResponse = await client.flags.$post({
        param: { organizationSlug },
        json: { key: newKey, kind: "experiment" },
      });
      const created = await readHyperlabJson<{ flag: HyperlabFlag }>(createResponse, "");
      const assignResponse = await client.assignments.$post({
        param: { organizationSlug },
        json: { flagId: created.flag.id, variantId: variant.id, enabled: true },
      });
      await readHyperlabJson(assignResponse, "");
      return created.flag.id;
    },
    onSuccess: async (attachedFlagId) => {
      onOpenChange(false);
      await onRefresh();
      onAttached(attachedFlagId);
    },
    onError: (error) => failure.show(experimentMessages.attachFlagFailed, error),
  });

  const flagItems = available.map((flag) => ({ value: flag.id, label: flag.key }));

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent size="lg">
        <SheetHeader>
          <SheetTitle>
            <FormattedMessage {...messages.attachFlagTitle} values={{ variant: variant.key }} />
          </SheetTitle>
          <SheetDescription>
            <FormattedMessage {...messages.attachFlagDescription} />
          </SheetDescription>
        </SheetHeader>
        <SheetBody>
          <Rows spacing="2u">
            <Tabs value={tab} onValueChange={(value) => setTab(String(value))}>
              <TabsList width="fill">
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
            {failure.notice}
          </Rows>
        </SheetBody>
        <SheetFooter>
          {tab === "existing" ? (
            <Button
              type="button"
              pending={attachExisting.isPending}
              disabled={!flagId}
              onClick={() => attachExisting.mutate()}
            >
              <LinkIcon data-icon="inline-start" />
              <FormattedMessage {...messages.attachFlag} />
            </Button>
          ) : (
            <Button
              type="button"
              pending={createAndAttach.isPending}
              disabled={!newKey.trim()}
              onClick={() => createAndAttach.mutate()}
            >
              <PlusIcon data-icon="inline-start" />
              <FormattedMessage {...messages.createFlag} />
            </Button>
          )}
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
