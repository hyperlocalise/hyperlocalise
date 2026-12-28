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
import { useIntl } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { Grid } from "@/components/ui/layout/grid";
import { Text } from "@/components/ui/typography";

import { CONTENT_EDITOR_LAYOUT_PRESET_LABELS } from "./layout-labels";
import type { ContentEditorLayoutFamily } from "./layout-model";
import { ContentEditorLayoutThumbnail } from "./layout-thumbnail";
import type { ContentEditorLayoutPresetId } from "./starting-layouts";

/** The starting layouts as pictures, each with one line on when it fits. */
export function ContentEditorLayoutPicker({
  layouts,
  family,
  onPick,
}: {
  layouts: readonly ContentEditorLayoutPresetId[];
  family: ContentEditorLayoutFamily;
  onPick: (layout: ContentEditorLayoutPresetId) => void;
}) {
  const intl = useIntl();
  return (
    <Grid tagName="ul" columns={{ base: 2, small: 3, large: 4 }} spacing="1u">
      {layouts.map((preset) => {
        const labels = CONTENT_EDITOR_LAYOUT_PRESET_LABELS[preset];
        const name = intl.formatMessage(labels.name);
        const hint = intl.formatMessage(labels.hint);
        return (
          <Box tagName="li" key={preset}>
            <button
              type="button"
              className="flex size-full flex-col gap-1.5 rounded-lg border border-border p-2 text-start outline-none hover:border-primary/60 hover:bg-accent-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              onClick={() => onPick(preset)}
            >
              <ContentEditorLayoutThumbnail preset={preset} family={family} />
              <Text tagName="span" size="small" weight="medium" tone="content">
                {name}
              </Text>
              <Text tagName="span" size="xsmall" tone="subtle">
                {hint}
              </Text>
            </button>
          </Box>
        );
      })}
    </Grid>
  );
}
