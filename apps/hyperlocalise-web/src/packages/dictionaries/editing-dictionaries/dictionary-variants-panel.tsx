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
import { useId, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { List } from "@/components/ui/list";
import { Label } from "@/components/ui/label";
import { Box } from "@/components/ui/layout/box";
import { Switch } from "@/components/ui/switch";
import { Title, TypographyP } from "@/components/ui/typography";
import { ViewOnlyFields } from "@/components/ui/view-only-fields";

import type { DictionaryVariantGroup } from "./dictionary-variants";
import { dictionaryVariantsPanelMessages as messages } from "./dictionary-variants-panel.messages";

export function DictionaryVariantsPanel({
  groups,
  canEdit,
  pending,
  failure,
  onChange,
}: {
  groups: readonly DictionaryVariantGroup[];
  canEdit: boolean;
  pending: boolean;
  /** The `notice` of `useFailureNotice`, shown under the switches. */
  failure?: ReactNode;
  onChange: (base: string, shared: boolean) => void;
}) {
  const intl = useIntl();
  const id = useId();
  if (groups.length === 0) return null;

  return (
    <section className="grid content-start gap-3 border-t border-border pt-5">
      <Box display="grid" spacing="0.5u">
        <Title tagName="h2" typographyRole="section-title" tone="content">
          <FormattedMessage {...messages.title} />
        </Title>
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...messages.help} />
        </TypographyP>
      </Box>
      <ViewOnlyFields when={!canEdit}>
        <List variant="divided" frame="outline">
          {groups.map((group) => (
            <Box
              tagName="li"
              key={group.key}
              display="flex"
              alignY="start"
              alignX="spaceBetween"
              spacing="1.5u"
              paddingX="1.5u"
              paddingY="1u"
            >
              <Label htmlFor={`${id}-${group.key}`} weight="regular">
                {group.variants.length > 0
                  ? intl.formatMessage(messages.share, {
                      base: group.base,
                      variants: intl.formatList(group.variants, { type: "conjunction" }),
                    })
                  : intl.formatMessage(messages.shareWithoutVariants, { base: group.base })}
              </Label>
              <Switch
                id={`${id}-${group.key}`}
                checked={group.shared}
                disabled={pending}
                onCheckedChange={(checked) => onChange(group.base, checked)}
              />
            </Box>
          ))}
        </List>
      </ViewOnlyFields>
      {failure}
    </section>
  );
}
