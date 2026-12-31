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
import { LanguageList } from "@/components/ui/language";
import { PlusIcon, TrashIcon } from "@phosphor-icons/react";
import { observer } from "mobx-react-lite";
import { useState, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DeleteDialog } from "@/components/ui/delete-dialog";
import { DoneMark, useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { FailureNotice } from "@/components/ui/failure-notice";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { OptionRow, OptionSection } from "@/components/ui/option-row";
import { Text, TypographyP } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";
import { useRemovedRow } from "@/hooks/use-removed-row";
import type { HyperlabAssignment, HyperlabFlag } from "@/packages/hyperlab/editing-flags/flag";
import type {
  HyperlabOtaDistribution,
  HyperlabVariant,
} from "@/packages/hyperlab/running-experiments/experiment";
import type { HyperlabExperimentStore } from "@/packages/hyperlab/running-experiments/experiment-store";
import { HyperlabPackSelect } from "@/packages/hyperlab/running-experiments/pack-select";
import { rolloutToPercent } from "@/packages/hyperlab/splitting-traffic/rollout";
import { ControlMark } from "@/packages/hyperlab/running-experiments/control-mark";
import { experimentWordsMessages } from "@/packages/hyperlab/running-experiments/experiment-words.messages";

import type { ExperimentChanges } from "../experiment-changes";
import { AssignmentRow } from "./assignment-row";
import { AttachFlagSheet } from "./attach-flag-sheet";
import { RenameVariantDialog } from "./rename-variant-dialog";
import { useVariantChange } from "./use-variant-change";
import { variantCardMessages as messages } from "./variant-card.messages";

/** What a card marks as done. A flag that was just added is marked by its own id. */
const NAME_PLACE = "name";

const assignmentKey = (assignment: HyperlabAssignment) => assignment.id;

/** Links to the distribution whose strings a version delivers. */
export type RenderPackLink = (
  pack: { projectId: string; distributionId: string },
  label: ReactNode,
) => ReactNode;

export const HyperlabVariantCard = observer(function HyperlabVariantCard({
  store,
  changes,
  variant,
  flags,
  assignments,
  distributions,
  canEdit,
  isAb,
  hasSiblings,
  isNew,
  onReload,
  onDeleted,
  renderPackLink,
}: {
  /** The unsaved changes of the page. */
  store: HyperlabExperimentStore;
  changes: ExperimentChanges;
  variant: HyperlabVariant;
  flags: HyperlabFlag[];
  assignments: HyperlabAssignment[];
  distributions: HyperlabOtaDistribution[];
  canEdit: boolean;
  isAb: boolean;
  hasSiblings: boolean;
  /** Says "Added" beside the name for a moment. */
  isNew: boolean;
  onReload: () => Promise<unknown>;
  onDeleted: () => void;
  renderPackLink: RenderPackLink;
}) {
  const intl = useIntl();
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const { change, failure } = useVariantChange(onReload);
  // Apart from the others, so that each question shows its own failure.
  const { change: rename, failure: renameFailure } = useVariantChange(onReload);
  const { change: removal, failure: removalFailure } = useVariantChange(onReload);
  const isBusy = change.isPending || rename.isPending || removal.isPending;
  const flagsById = new Map(flags.map((flag) => [flag.id, flag]));
  const { ota } = variant;
  const isPackChanged = store.changed.has(`pack:${variant.id}`);
  const done = useDoneMark();
  const saved = (place: string) => () =>
    done.show(intl.formatMessage(doneMarkMessages.saved), place);
  const removedFlag = useRemovedRow(assignments, assignmentKey);
  const undoRemoval = useAction({
    onStart: failure.clear,
    run: ({ flagId, enabled, payload }: HyperlabAssignment) =>
      changes.addFlag({ flagId, variantId: variant.id, enabled, payload }),
    onDone: async (_result, { flagId }) => {
      await onReload();
      removedFlag.clear();
      done.show(intl.formatMessage(doneMarkMessages.restored), flagId);
    },
    onFail: (_input, error) => failure.show(messages.attachFlagFailed, error),
  });

  return (
    <>
      <OptionSection
        title={variant.key}
        badge={
          <>
            {variant.isControl ? <ControlMark /> : null}
            {isAb ? (
              <Text size="small" tone="subtle">
                <FormattedMessage
                  {...messages.allocation}
                  values={{ percent: rolloutToPercent(variant.rolloutPercentage) }}
                />
              </Text>
            ) : null}
            {isNew ? (
              <DoneMark leaves>
                <FormattedMessage {...doneMarkMessages.added} />
              </DoneMark>
            ) : (
              done.markAt(NAME_PLACE)
            )}
          </>
        }
        actions={
          canEdit ? (
            <>
              <RenameVariantDialog
                variant={variant}
                isPending={isBusy}
                failure={renameFailure}
                onRename={(key, onDone) =>
                  rename.start({
                    send: () => changes.updateVariant(variant.id, { key }),
                    onDone: () => {
                      saved(NAME_PLACE)();
                      onDone();
                    },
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
                    change.start({
                      send: () => changes.updateVariant(variant.id, { isControl: true }),
                      onDone: saved(NAME_PLACE),
                    })
                  }
                >
                  <FormattedMessage {...experimentWordsMessages.makeControl} />
                </Button>
              ) : null}
              {isAb && hasSiblings && !variant.isControl ? (
                <DeleteDialog
                  trigger={
                    <Button variant="ghost" size="sm">
                      <TrashIcon data-icon="inline-start" />
                      <FormattedMessage {...experimentWordsMessages.deleteVariant} />
                    </Button>
                  }
                  title={
                    <FormattedMessage
                      {...messages.deleteVariantConfirmTitle}
                      values={{ name: variant.key }}
                    />
                  }
                  description={<FormattedMessage {...messages.deleteVariantConfirmBody} />}
                  confirmLabel={<FormattedMessage {...experimentWordsMessages.deleteVariant} />}
                  pending={removal.isPending}
                  failure={
                    removal.error ? (
                      <FailureNotice
                        title={intl.formatMessage(messages.removeVersionFailed)}
                        reason={removalFailure.explain(removal.error)}
                      />
                    ) : null
                  }
                  onOpenChange={(open) => {
                    if (!open) removal.clearError();
                  }}
                  onConfirm={() =>
                    removal.start({
                      send: async () => {
                        await changes.removeVariant(variant.id);
                        for (const { id } of assignments) store.forgetFlag(id);
                        // Before the reload, which takes this card away.
                        onDeleted();
                      },
                    })
                  }
                />
              ) : null}
            </>
          ) : null
        }
      >
        {failure.notice}
        <HyperlabPackSelect
          distributions={distributions}
          current={ota}
          value={store.variantPack(variant)}
          unsaved={isPackChanged}
          onChange={(distributionId) => store.setVariantPack(variant.id, distributionId)}
          help={
            ota && !isPackChanged ? (
              ota.revoked ? null : ota.releaseSequence === null ? (
                <FormattedMessage {...messages.packNotPublished} />
              ) : (
                <FormattedMessage
                  {...messages.packRelease}
                  values={{
                    sequence: ota.releaseSequence,
                    locales: <LanguageList locales={ota.locales} show="code" />,
                  }}
                />
              )
            ) : store.variantPack(variant) ? (
              <FormattedMessage {...messages.variantOtaHint} />
            ) : null
          }
        >
          {ota && !isPackChanged ? (
            <>
              {ota.revoked ? (
                <Badge variant="destructive">
                  <FormattedMessage {...messages.packRevoked} />
                </Badge>
              ) : null}
              {renderPackLink(ota, <FormattedMessage {...messages.openDistribution} />)}
            </>
          ) : null}
        </HyperlabPackSelect>
        <OptionRow label={<FormattedMessage {...experimentWordsMessages.variantFlagsTitle} />}>
          <Box paddingStart="1u" width="full">
            <Rows spacing="1u">
              {removedFlag.rows.length === 0 && !canEdit ? (
                <Text size="small" tone="subtle">
                  <FormattedMessage {...experimentWordsMessages.noVariantFlags} />
                </Text>
              ) : null}
              {removedFlag.rows.map((assignment) => {
                const name = flagsById.get(assignment.flagId)?.key ?? assignment.flagId;
                const removedMark = removedFlag.markAt(assignment.id);
                return removedMark ? (
                  <Row key={assignment.id} spacing="1u" alignY="center" wrap="wrap">
                    <Text size="small" weight="medium" breakBehavior="anywhere">
                      {name}
                    </Text>
                    {removedMark}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      pending={undoRemoval.isPending}
                      onClick={() => undoRemoval.start(assignment)}
                    >
                      <FormattedMessage {...doneMarkMessages.undo} />
                    </Button>
                  </Row>
                ) : (
                  <AssignmentRow
                    key={assignment.id}
                    store={store}
                    changes={changes}
                    assignment={assignment}
                    name={name}
                    done={done}
                    onReload={onReload}
                    onRemoved={() =>
                      removedFlag.remove(assignment, intl.formatMessage(doneMarkMessages.removed), {
                        canUndo: true,
                      })
                    }
                  />
                );
              })}
              {canEdit ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  width="content"
                  onClick={() => setIsSheetOpen(true)}
                >
                  <PlusIcon data-icon="inline-start" />
                  <FormattedMessage {...messages.attachFlag} />
                </Button>
              ) : null}
            </Rows>
          </Box>
        </OptionRow>
        {canEdit && isAb && hasSiblings && variant.isControl ? (
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...messages.removeControlHint} />
          </TypographyP>
        ) : null}
      </OptionSection>
      <AttachFlagSheet
        open={isSheetOpen}
        onOpenChange={setIsSheetOpen}
        changes={changes}
        variant={variant}
        flags={flags}
        assignedFlagIds={new Set(assignments.map((assignment) => assignment.flagId))}
        onReload={onReload}
        onAttached={(addedFlagId) =>
          done.show(intl.formatMessage(doneMarkMessages.added), addedFlagId)
        }
      />
    </>
  );
});
