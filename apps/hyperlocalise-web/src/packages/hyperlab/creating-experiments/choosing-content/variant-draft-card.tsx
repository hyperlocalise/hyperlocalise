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
import { PlusIcon, TrashIcon } from "@phosphor-icons/react";
import { observer } from "mobx-react-lite";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { OptionInput, OptionRow, OptionSection } from "@/components/ui/option-row";
import type { HyperlabFlag } from "@/packages/hyperlab/editing-flags/flag";
import type { HyperlabOtaDistribution } from "@/packages/hyperlab/running-experiments/experiment";
import { HyperlabPackSelect } from "@/packages/hyperlab/running-experiments/pack-select";
import { ControlMark } from "@/packages/hyperlab/running-experiments/control-mark";
import { experimentWordsMessages } from "@/packages/hyperlab/running-experiments/experiment-words.messages";

import type { CreateExperimentStore, ExperimentVariantDraft } from "../create-experiment-store";
import { draftProblemText } from "../explaining-problems/draft-problem";
import { FlagDraftRow } from "./flag-draft-row";
import { variantDraftCardMessages as messages } from "./variant-draft-card.messages";

export const VariantDraftCard = observer(function VariantDraftCard({
  store,
  variant,
  flags,
  distributions,
}: {
  store: CreateExperimentStore;
  variant: ExperimentVariantDraft;
  flags: HyperlabFlag[];
  distributions: HyperlabOtaDistribution[];
}) {
  const intl = useIntl();
  const isAb = store.kind === "ab";
  const problem = store.problemFor(variant.id);
  const nameLabel = intl.formatMessage(experimentWordsMessages.variantKeyLabel);
  return (
    <OptionSection
      title={variant.key}
      badge={variant.isControl ? <ControlMark /> : null}
      actions={
        isAb ? (
          <>
            {variant.isControl ? null : (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => store.setControl(variant.id)}
              >
                <FormattedMessage {...experimentWordsMessages.makeControl} />
              </Button>
            )}
            {store.variants.length > 2 ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => store.removeVariant(variant.id)}
              >
                <TrashIcon data-icon="inline-start" />
                <FormattedMessage {...experimentWordsMessages.deleteVariant} />
              </Button>
            ) : null}
          </>
        ) : null
      }
    >
      <OptionRow label={nameLabel} error={draftProblemText(problem)}>
        <OptionInput
          label={nameLabel}
          width="full"
          value={variant.key}
          invalid={problem !== null}
          onValueChange={(key) => store.patchVariant(variant.id, { key })}
        />
      </OptionRow>
      <HyperlabPackSelect
        distributions={distributions}
        value={variant.distributionId}
        onChange={(distributionId) => store.patchVariant(variant.id, { distributionId })}
      />
      <OptionRow label={<FormattedMessage {...experimentWordsMessages.variantFlagsTitle} />}>
        <Box paddingStart="1u" width="full">
          <Rows spacing="1u">
            {variant.flags.map((flag) => (
              <FlagDraftRow
                key={flag.id}
                store={store}
                variantId={variant.id}
                flag={flag}
                flags={flags}
              />
            ))}
            <Row spacing="1u" wrap="wrap">
              {flags.some((flag) => flag.kind === "experiment") ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => store.addFlag(variant.id, false)}
                >
                  <PlusIcon data-icon="inline-start" />
                  <FormattedMessage {...messages.useExistingFlag} />
                </Button>
              ) : null}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => store.addFlag(variant.id, true)}
              >
                <PlusIcon data-icon="inline-start" />
                <FormattedMessage {...messages.useNewFlag} />
              </Button>
            </Row>
          </Rows>
        </Box>
      </OptionRow>
    </OptionSection>
  );
});
