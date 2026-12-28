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
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import type { HyperlabFlag } from "@/packages/hyperlab/editing-flags/flag";
import { experimentWordsMessages } from "@/packages/hyperlab/running-experiments/experiment-words.messages";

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

  return (
    <div className="flex flex-wrap items-end gap-3 rounded-lg p-3 ring-1 ring-border">
      <Field width="md">
        <FieldLabel htmlFor={`${flag.id}-key`}>
          <FormattedMessage
            {...(flag.isNew
              ? experimentWordsMessages.flagKeyLabel
              : experimentWordsMessages.pickFlagLabel)}
          />
        </FieldLabel>
        {flag.isNew ? (
          <Input
            id={`${flag.id}-key`}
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
            <SelectTrigger id={`${flag.id}-key`} width="full" aria-invalid={keyProblem !== null}>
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
      <Field width="sm">
        <FieldLabel htmlFor={`${flag.id}-value`}>
          <FormattedMessage {...messages.flagValueLabel} />
        </FieldLabel>
        <Input
          id={`${flag.id}-value`}
          font="mono"
          value={flag.valueText}
          onChange={(event) => patch({ valueText: event.target.value })}
          placeholder={intl.formatMessage(experimentWordsMessages.flagValuePlaceholder)}
          disabled={!flag.enabled}
          aria-invalid={valueProblem !== null}
        />
        <DraftProblem code={valueProblem} />
      </Field>
      <div className="flex h-9 items-center gap-2">
        <Switch
          checked={flag.enabled}
          onCheckedChange={(enabled) => patch({ enabled })}
          aria-label={intl.formatMessage(experimentWordsMessages.flagEnabledLabel, { flag: name })}
        />
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => store.removeFlag(variantId, flag.id)}
        >
          <FormattedMessage {...experimentWordsMessages.removeFlag} />
        </Button>
      </div>
    </div>
  );
});
