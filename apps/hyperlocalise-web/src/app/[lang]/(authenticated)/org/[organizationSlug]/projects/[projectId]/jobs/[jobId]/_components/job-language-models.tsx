"use client";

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
import { useIntl, type IntlShape } from "react-intl";

import { modelMessages } from "@/components/model-picker/model-picker.messages";
import { LanguageList } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { formatModelName } from "@/lib/models/format-model-name";
import {
  choiceKey,
  choiceProviderLabel,
  type ModelChoice,
} from "@/lib/providers/shared/model-preferences";
import { modelPickerMessages } from "@/packages/ai/choosing-models/model-picker.messages";
import { ProviderLogo } from "@/packages/ai/choosing-models/provider-logo";

/** Whose account a job's model runs on. */
export function jobModelConnection(
  { formatMessage }: Pick<IntlShape, "formatMessage">,
  model: ModelChoice,
): string {
  return model.source === "managed"
    ? formatMessage(modelPickerMessages.managed)
    : formatMessage(modelMessages.ownHeading, { provider: choiceProviderLabel(model.provider) });
}

export function JobModelName({ model }: { model: ModelChoice }) {
  return (
    <Box tagName="span" display="inline-flex" alignY="center" spacing="1u">
      <ProviderLogo provider={model.provider} />
      {formatModelName(model.id)}
    </Box>
  );
}

/** The models of a job whose languages use different ones, each with its languages. */
export function JobLanguageModels({
  groups,
}: {
  groups: ReadonlyArray<{ model: ModelChoice; locales: string[] }>;
}) {
  const intl = useIntl();
  return (
    <Rows spacing="2u">
      {groups.map(({ model, locales }) => (
        <Rows key={choiceKey(model)} spacing="0.5u">
          <JobModelName model={model} />
          <Text size="small" tone="subtle">
            {jobModelConnection(intl, model)}
          </Text>
          <LanguageList locales={locales} show="code" limit={6} />
        </Rows>
      ))}
    </Rows>
  );
}
