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
import { useIntl } from "react-intl";

import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { HyperlabFlag } from "@/packages/hyperlab/editing-flags/flag";
import { experimentWordsMessages } from "@/packages/hyperlab/running-experiments/experiment-words.messages";
import { FlagLine } from "@/packages/hyperlab/running-experiments/flag-line";

import type { CreateExperimentStore, ExperimentFlagDraft } from "../create-experiment-store";
import { DraftProblem } from "../explaining-problems/draft-problem";
import { flagDraftRowMessages as messages } from "./flag-draft-row.messages";

export const FlagDraftRow = observer(function FlagDraftRow({
  store,
  variantId,
  flag,
  flags,
}: {
  store: CreateExperimentStore;
  variantId: string;
  flag: ExperimentFlagDraft;
  flags: HyperlabFlag[];
}) {
  const intl = useIntl();
  const items = flags
    .filter((item) => item.kind === "experiment")
    .map((item) => ({ value: item.id, label: item.key }));
  const name = flag.isNew
    ? flag.newFlagKey
    : (items.find((item) => item.value === flag.flagId)?.label ?? "");
  const patch = (next: Parameters<CreateExperimentStore["patchFlag"]>[2]) =>
    store.patchFlag(variantId, flag.id, next);
  const keyProblem = store.problemFor(flag.id, [
    "flag_required",
    "flag_key_invalid",
    "flag_repeated",
  ]);
  const valueProblem = store.problemFor(flag.id, ["value_invalid"]);

  const keyLabel = intl.formatMessage(
    flag.isNew ? experimentWordsMessages.flagKeyLabel : experimentWordsMessages.pickFlagLabel,
  );

  return (
    <FlagLine
      flagKey={name}
      enabled={flag.enabled}
      onEnabledChange={(enabled) => patch({ enabled })}
      onRemove={() => store.removeFlag(variantId, flag.id)}
      name={
        <Field density="compact">
          {flag.isNew ? (
            <Input
              aria-label={keyLabel}
              value={flag.newFlagKey}
              onChange={(event) => patch({ newFlagKey: event.target.value })}
              placeholder="japan-checkout-cta"
              aria-invalid={keyProblem !== null}
            />
          ) : (
            <Select
              value={flag.flagId}
              items={items}
              onValueChange={(next) => patch({ flagId: next ?? null })}
            >
              <SelectTrigger aria-label={keyLabel} width="full" aria-invalid={keyProblem !== null}>
                <SelectValue placeholder={intl.formatMessage(messages.problemFlag)} />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {items.map((item) => (
                    <SelectItem key={item.value} value={item.value} label={item.label}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          )}
          <DraftProblem code={keyProblem} />
        </Field>
      }
      value={
        <Field density="compact">
          <Input
            aria-label={intl.formatMessage(messages.flagValueLabel)}
            font="mono"
            value={flag.valueText}
            onChange={(event) => patch({ valueText: event.target.value })}
            placeholder={intl.formatMessage(experimentWordsMessages.flagValuePlaceholder)}
            disabled={!flag.enabled}
            aria-invalid={valueProblem !== null}
          />
          <DraftProblem code={valueProblem} />
        </Field>
      }
    />
  );
});
