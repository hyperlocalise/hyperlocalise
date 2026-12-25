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
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import type { DoneMarkState } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Switch } from "@/components/ui/switch";
import type { HyperlabAssignment } from "@/packages/hyperlab/editing-flags/flag";
import type { HyperlabExperimentStore } from "@/packages/hyperlab/running-experiments/experiment-store";
import { experimentWordsMessages } from "@/packages/hyperlab/running-experiments/experiment-words.messages";

import type { ExperimentChanges } from "../experiment-changes";
import { useVariantChange } from "./use-variant-change";
import { assignmentRowMessages as messages } from "./assignment-row.messages";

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

export const AssignmentRow = observer(function AssignmentRow({
  store,
  changes,
  assignment,
  name,
  canEdit,
  done,
  onReload,
  onRemoved,
}: {
  /** The unsaved changes of the page. */
  store: HyperlabExperimentStore;
  changes: ExperimentChanges;
  assignment: HyperlabAssignment;
  name: string;
  canEdit: boolean;
  /** The marks of the card, by flag id. */
  done: DoneMarkState;
  onReload: () => Promise<unknown>;
  /** Runs before the reload, so that the row keeps its place. */
  onRemoved: () => void;
}) {
  const intl = useIntl();
  const { change, failure } = useVariantChange(onReload);
  const saved =
    assignment.payload === null || assignment.payload === undefined
      ? ""
      : JSON.stringify(assignment.payload);
  // In the store, not the row: another tab unmounts this, and leaving the page must warn.
  const valueText = store.flagValueDrafts[assignment.id] ?? saved;
  const parsed = parseFlagValue(valueText);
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
            placeholder={intl.formatMessage(experimentWordsMessages.flagValuePlaceholder)}
            disabled={!canEdit}
            aria-invalid={!parsed.ok}
          />
          {parsed.ok ? null : (
            <FieldError>
              <FormattedMessage {...experimentWordsMessages.problemValue} />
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
                  change.start({
                    send: () => changes.updateFlag(assignment.id, { payload: parsed.value }),
                    onDone: () => {
                      onDone();
                      store.markFlagValueSaved(assignment.id, valueText);
                    },
                  });
                }
              }}
            >
              <FormattedMessage {...messages.saveValue} />
            </Button>
          ) : null}
          {done.markAt(assignment.flagId)}
          <Switch
            checked={assignment.enabled}
            disabled={!canEdit || change.isPending}
            aria-label={intl.formatMessage(experimentWordsMessages.flagEnabledLabel, {
              flag: name,
            })}
            onCheckedChange={(enabled) =>
              change.start({
                send: () => changes.updateFlag(assignment.id, { enabled }),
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
                change.start({
                  send: async () => {
                    await changes.removeFlag(assignment.id);
                    onRemoved();
                  },
                  onDone: () => store.setFlagValueDraft(assignment.id, null),
                })
              }
            >
              <FormattedMessage {...experimentWordsMessages.removeFlag} />
            </Button>
          ) : null}
        </Row>
      </Row>
      {failure.notice}
    </Rows>
  );
});
