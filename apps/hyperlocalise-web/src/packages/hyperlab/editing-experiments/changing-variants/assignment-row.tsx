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
import { useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import type { DoneMarkState } from "@/components/ui/done-mark";
import { Field, FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { UnsavedMark } from "@/components/ui/unsaved-mark";
import { useHasTried } from "@/components/ui/use-form-mistakes";
import type { HyperlabAssignment } from "@/packages/hyperlab/editing-flags/flag";
import { parseOptionalJsonText } from "@/packages/hyperlab/editing-flags/flag-json";
import type { HyperlabExperimentStore } from "@/packages/hyperlab/running-experiments/experiment-store";
import { experimentWordsMessages } from "@/packages/hyperlab/running-experiments/experiment-words.messages";
import { FlagLine } from "@/packages/hyperlab/running-experiments/flag-line";

import type { ExperimentChanges } from "../experiment-changes";
import { useVariantChange } from "./use-variant-change";

export const AssignmentRow = observer(function AssignmentRow({
  store,
  changes,
  assignment,
  name,
  done,
  onReload,
  onRemoved,
}: {
  /** The unsaved changes of the page. */
  store: HyperlabExperimentStore;
  changes: ExperimentChanges;
  assignment: HyperlabAssignment;
  name: string;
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
  const enabled = store.flagEnabledDrafts[assignment.id] ?? assignment.enabled;
  // Half a value is no mistake yet, so what is wrong shows once people leave the field.
  const [isTyping, setIsTyping] = useState(false);
  const hasTried = useHasTried();
  const isWrong = !parseOptionalJsonText(valueText).ok && (hasTried || !isTyping);

  return (
    <Rows spacing="1u">
      <FlagLine
        flagKey={name}
        enabled={enabled}
        enabledUnsaved={store.changed.has(`enabled:${assignment.id}`)}
        removeDisabled={change.isPending}
        onEnabledChange={(next) =>
          store.setFlagEnabledDraft(assignment.id, next === assignment.enabled ? null : next)
        }
        onRemove={() =>
          change.start({
            send: async () => {
              await changes.removeFlag(assignment.id);
              onRemoved();
            },
            onDone: () => store.forgetFlag(assignment.id),
          })
        }
        name={
          <Box
            display="flex"
            flexWrap="wrap"
            alignY="center"
            spacing="1u"
            minHeight="control"
            minWidth="0"
          >
            <Text size="small" weight="medium" breakBehavior="anywhere">
              {name}
            </Text>
            {done.markAt(assignment.flagId)}
          </Box>
        }
        value={
          <Field density="compact">
            <Input
              aria-label={name}
              font="mono"
              value={valueText}
              onChange={(event) => {
                setIsTyping(true);
                store.setFlagValueDraft(
                  assignment.id,
                  event.target.value === saved ? null : event.target.value,
                );
              }}
              onBlur={() => setIsTyping(false)}
              placeholder={intl.formatMessage(experimentWordsMessages.flagValuePlaceholder)}
              aria-invalid={isWrong}
            />
            {store.changed.has(`value:${assignment.id}`) ? <UnsavedMark /> : null}
            {isWrong ? (
              <FieldError>
                <FormattedMessage {...experimentWordsMessages.problemValue} />
              </FieldError>
            ) : null}
          </Field>
        }
      />
      {failure.notice}
    </Rows>
  );
});
