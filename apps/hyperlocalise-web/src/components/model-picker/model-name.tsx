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

import { Box } from "@/components/ui/layout/box";
import { formatModelName } from "@/lib/models/format-model-name";
import type { ModelChoice } from "@/lib/providers/shared/model-preferences";
import { ProviderLogo } from "@/packages/ai/choosing-models/provider-logo";

/** A model as the logo of its company and its name. It keeps the text style around it. */
export function ModelName({ model }: { model: Pick<ModelChoice, "provider" | "id"> }) {
  return (
    <Box tagName="span" display="inline-flex" alignY="center" spacing="1u">
      <ProviderLogo provider={model.provider} />
      {formatModelName(model.id)}
    </Box>
  );
}
