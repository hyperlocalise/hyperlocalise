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
import { ArrowsSplitIcon, PlusIcon, ToggleRightIcon } from "@phosphor-icons/react";
import { observer } from "mobx-react-lite";
import type { ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Rows } from "@/components/ui/layout/rows";
import { OptionInput, OptionRow, OptionSelect } from "@/components/ui/option-row";
import { Section } from "@/components/ui/section";
import type { ComparedVariant } from "@/packages/hyperlab/comparing-packs/compared-packs";
import type { HyperlabFlag } from "@/packages/hyperlab/editing-flags/flag";
import type { HyperlabOtaDistribution } from "@/packages/hyperlab/running-experiments/experiment";
import { experimentPageMessages } from "@/packages/hyperlab/editing-experiments/experiment-page.messages";
import { experimentWordsMessages } from "@/packages/hyperlab/running-experiments/experiment-words.messages";

import { MAX_EXPERIMENT_VARIANTS, type CreateExperimentStore } from "../create-experiment-store";
import { draftProblemText } from "../explaining-problems/draft-problem";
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
  const isAb = store.kind === "ab";

  const nameLabel = intl.formatMessage(experimentWordsMessages.experimentNameLabel);
  const kindLabel = intl.formatMessage(messages.experimentKindLabel);
  const nameProblem = store.problemFor(null, ["name_required"]);

  return (
    <Rows spacing="4u">
      <Rows spacing="1u">
        <OptionRow label={nameLabel} error={draftProblemText(nameProblem)}>
          <OptionInput
            label={nameLabel}
            width="full"
            value={store.name}
            maxLength={255}
            onValueChange={(name) => store.setName(name)}
            placeholder={intl.formatMessage(messages.experimentNamePlaceholder)}
            invalid={nameProblem !== null}
          />
        </OptionRow>
        <OptionRow
          label={kindLabel}
          help={
            <FormattedMessage
              {...(isAb ? messages.experimentKindAbHint : messages.experimentKindToggleHint)}
            />
          }
        >
          <OptionSelect
            label={kindLabel}
            value={store.kind}
            options={[
              {
                value: "toggle",
                label: intl.formatMessage(experimentWordsMessages.experimentKindToggle),
                icon: <ToggleRightIcon />,
              },
              {
                value: "ab",
                label: intl.formatMessage(experimentWordsMessages.experimentKindAb),
                icon: <ArrowsSplitIcon />,
              },
            ]}
            onValueChange={(kind) => store.setKind(kind)}
          />
        </OptionRow>
      </Rows>

      <Section
        title={<FormattedMessage {...experimentPageMessages.variantsTitle} />}
        description={<FormattedMessage {...(isAb ? messages.versionsHint : messages.toggleHint)} />}
        actions={
          isAb ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => store.addVariant()}
              disabled={store.variants.length >= MAX_EXPERIMENT_VARIANTS}
            >
              <PlusIcon data-icon="inline-start" />
              <FormattedMessage {...experimentWordsMessages.addVariant} />
            </Button>
          ) : null
        }
      >
        {store.activeVariants.map((variant) => (
          <VariantDraftCard
            key={variant.id}
            store={store}
            variant={variant}
            flags={flags}
            distributions={distributions}
          />
        ))}
      </Section>

      {isAb ? renderPackComparison(comparedVariants(store.activeVariants, distributions)) : null}
    </Rows>
  );
});
