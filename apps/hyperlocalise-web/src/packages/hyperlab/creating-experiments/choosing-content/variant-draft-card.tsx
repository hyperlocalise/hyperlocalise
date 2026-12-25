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
import { FormattedMessage } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { TypographyP } from "@/components/ui/typography";
import type { HyperlabFlag } from "@/packages/hyperlab/editing-flags/flag";
import type { HyperlabOtaDistribution } from "@/packages/hyperlab/running-experiments/experiment";
import { HyperlabPackSelect } from "@/packages/hyperlab/running-experiments/pack-select";
import { experimentWordsMessages } from "@/packages/hyperlab/running-experiments/experiment-words.messages";

import type { CreateExperimentStore, ExperimentVariantDraft } from "../create-experiment-store";
import { DraftProblem } from "../explaining-problems/draft-problem";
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
  const isAb = store.kind === "ab";
  const problem = store.problemFor(variant.id);
  return (
    <Card role="group" aria-label={variant.key}>
      <CardHeader>
        <Row spacing="1u" align="spaceBetween" alignY="center">
          <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
            <CardTitle tagName="h2">{variant.key}</CardTitle>
            {variant.isControl ? (
              <Badge variant="outline">
                <FormattedMessage {...experimentWordsMessages.controlBadge} />
              </Badge>
            ) : null}
          </Row>
          {isAb ? (
            <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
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
            </Row>
          ) : null}
        </Row>
      </CardHeader>
      <CardContent>
        <Rows spacing="2u">
          <Field>
            <FieldLabel htmlFor={`${variant.id}-key`}>
              <FormattedMessage {...experimentWordsMessages.variantKeyLabel} />
            </FieldLabel>
            <Input
              id={`${variant.id}-key`}
              width="xl"
              value={variant.key}
              onChange={(event) => store.patchVariant(variant.id, { key: event.target.value })}
              aria-invalid={problem !== null}
            />
            <DraftProblem code={problem} />
          </Field>
          <HyperlabPackSelect
            id={`${variant.id}-pack`}
            distributions={distributions}
            value={variant.distributionId}
            onChange={(distributionId) => store.patchVariant(variant.id, { distributionId })}
          />
          <Rows spacing="1u">
            <TypographyP size="small" weight="medium">
              <FormattedMessage {...experimentWordsMessages.variantFlagsTitle} />
            </TypographyP>
            {variant.flags.length === 0 ? (
              <TypographyP size="small" tone="subtle">
                <FormattedMessage {...experimentWordsMessages.noVariantFlags} />
              </TypographyP>
            ) : null}
            {variant.flags.map((flag) => (
              <FlagDraftRow
                key={flag.id}
                store={store}
                variantId={variant.id}
                flag={flag}
                flags={flags}
              />
            ))}
            <Row spacing="1u">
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
        </Rows>
      </CardContent>
    </Card>
  );
});
