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
import { PlusIcon } from "@phosphor-icons/react";
import { observer } from "mobx-react-lite";
import type { ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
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
import { TypographyP } from "@/components/ui/typography";
import type { ComparedVariant } from "@/packages/hyperlab/comparing-packs/compared-packs";
import type { HyperlabFlag } from "@/packages/hyperlab/editing-flags/flag";
import type { HyperlabOtaDistribution } from "@/packages/hyperlab/running-experiments/experiment";
import { experimentPageMessages } from "@/packages/hyperlab/editing-experiments/experiment-page.messages";
import { experimentWordsMessages } from "@/packages/hyperlab/running-experiments/experiment-words.messages";

import { MAX_EXPERIMENT_VARIANTS, type CreateExperimentStore } from "../create-experiment-store";
import { DraftProblem } from "../explaining-problems/draft-problem";
import { comparedVariants } from "./compared-variants";
import { VariantDraftCard } from "./variant-draft-card";
import { contentStepMessages as messages } from "./content-step.messages";

export const ContentStep = observer(function ContentStep({
  renderPackComparison,
  store,
  flags,
  distributions,
}: {
  renderPackComparison: (variants: readonly ComparedVariant[]) => ReactNode;
  store: CreateExperimentStore;
  flags: HyperlabFlag[];
  distributions: HyperlabOtaDistribution[];
}) {
  const intl = useIntl();
  const kindItems = [
    { value: "toggle", label: intl.formatMessage(experimentWordsMessages.experimentKindToggle) },
    { value: "ab", label: intl.formatMessage(experimentWordsMessages.experimentKindAb) },
  ];
  const isAb = store.kind === "ab";

  return (
    <Rows spacing="3u">
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="hyperlab-new-experiment-name">
            <FormattedMessage {...experimentWordsMessages.experimentNameLabel} />
          </FieldLabel>
          <Input
            id="hyperlab-new-experiment-name"
            width="xl"
            value={store.name}
            maxLength={255}
            onChange={(event) => store.setName(event.target.value)}
            placeholder={intl.formatMessage(messages.experimentNamePlaceholder)}
            aria-invalid={store.problemFor(null, ["name_required"]) !== null}
          />
          <DraftProblem code={store.problemFor(null, ["name_required"])} />
        </Field>
        <Field>
          <FieldLabel htmlFor="hyperlab-new-experiment-kind">
            <FormattedMessage {...messages.experimentKindLabel} />
          </FieldLabel>
          <Select
            value={store.kind}
            items={kindItems}
            onValueChange={(next) => {
              if (next === "toggle" || next === "ab") {
                store.setKind(next);
              }
            }}
          >
            <SelectTrigger id="hyperlab-new-experiment-kind" width="xl">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {kindItems.map((item) => (
                  <SelectItem key={item.value} value={item.value} label={item.label}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          <FieldDescription>
            <FormattedMessage
              {...(isAb ? messages.experimentKindAbHint : messages.experimentKindToggleHint)}
            />
          </FieldDescription>
        </Field>
      </FieldGroup>

      <Rows spacing="1.5u">
        <Row spacing="1u" align="spaceBetween" alignY="center">
          <TypographyP weight="medium">
            <FormattedMessage {...experimentPageMessages.variantsTitle} />
          </TypographyP>
          {isAb ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => store.addVariant()}
              disabled={store.variants.length >= MAX_EXPERIMENT_VARIANTS}
            >
              <PlusIcon data-icon="inline-start" />
              <FormattedMessage {...experimentWordsMessages.addVariant} />
            </Button>
          ) : null}
        </Row>
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...(isAb ? messages.versionsHint : messages.toggleHint)} />
        </TypographyP>
        {store.activeVariants.map((variant) => (
          <VariantDraftCard
            key={variant.id}
            store={store}
            variant={variant}
            flags={flags}
            distributions={distributions}
          />
        ))}
      </Rows>

      {isAb ? renderPackComparison(comparedVariants(store.activeVariants, distributions)) : null}
    </Rows>
  );
});
