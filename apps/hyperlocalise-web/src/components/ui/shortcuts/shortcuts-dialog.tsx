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
import { useId, useRef, useState } from "react";
import { useShortcut } from "@ui-sdk/react/shortcuts";
import { observer } from "mobx-react-lite";
import { FormattedMessage, useIntl } from "react-intl";

import { DescriptionItem, DescriptionList } from "@/components/ui/description-list";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Row } from "@/components/ui/layout/row";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { ScrollArea } from "@/components/ui/scroll-area";
import { SearchField } from "@/components/ui/search-field";
import { Switch } from "@/components/ui/switch";
import { Text, Title } from "@/components/ui/typography";
import { useIsMac } from "@/hooks/use-is-mac";

import { Shortcut } from "./shortcut";
import { activeKeys, joinKeyCaps, shortcutCaps } from "./shortcut-keys";
import { shortcutStore } from "./shortcut-store";
import { shortcutsMessages as messages } from "./shortcuts.messages";

export const HELP_SHORTCUT = "mod+/ ?";

/** Every shortcut that works on this page. Mounted once, by `ShortcutHost`. */
export const ShortcutsDialog = observer(function ShortcutsDialog() {
  return (
    <Dialog open={shortcutStore.helpOpen} onOpenChange={(open) => shortcutStore.setHelpOpen(open)}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>
            <FormattedMessage {...messages.title} />
          </DialogTitle>
          <DialogDescription>
            <FormattedMessage {...messages.description} />
          </DialogDescription>
        </DialogHeader>
        <ShortcutList />
      </DialogContent>
    </Dialog>
  );
});

/** Finds rows by name, and by keys typed as `ctrl s` or `ctrl+s`. */
function matchesQuery(label: string, keys: string, query: string, isMac: boolean) {
  const words = query
    .toLowerCase()
    .split(/[\s+]+/)
    .filter(Boolean);
  const caps = shortcutCaps(keys, isMac).flatMap((presses) =>
    presses.map((press) => joinKeyCaps(press, isMac)),
  );
  const text = [label, ...caps].join(" ").toLowerCase();
  return words.every((word) => text.includes(word));
}

const ShortcutList = observer(function ShortcutList() {
  const intl = useIntl();
  const isMac = useIsMac();
  const [query, setQuery] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const { groups, singleKeysEnabled } = shortcutStore;
  // The dialog pauses page shortcuts, so the keys that opened it need their own way to close it.
  useShortcut("mod+/", () => shortcutStore.setHelpOpen(false), { layer: rootRef });

  const visible = groups
    .map((group) => ({
      ...group,
      shortcuts: group.shortcuts.filter(({ label, keys }) => {
        const active = activeKeys(keys, singleKeysEnabled);
        return active !== "" && matchesQuery(label, active, query, isMac);
      }),
    }))
    .filter((group) => group.shortcuts.length > 0);
  const [modCap] = shortcutCaps("mod", isMac)[0]![0]!;

  return (
    <Rows spacing="2u" ref={rootRef}>
      <SearchField
        autoFocus
        value={query}
        onValueChange={setQuery}
        label={intl.formatMessage(messages.search)}
        placeholder={intl.formatMessage(messages.search)}
      />
      {/* A set height, so the dialog doesn't resize with each letter typed. */}
      <ScrollArea height="large" overscroll="contain">
        <Box paddingEnd="1.5u">
          <Rows spacing="2.5u">
            {visible.map((group) => (
              <Rows tagName="section" spacing="0.5u" key={group.id} data-shortcut-group={group.id}>
                <Title tagName="h3" size="xxsmall" tone="subtle">
                  {group.label}
                </Title>
                <DescriptionList layout="spread" divided labelTone="content">
                  {group.shortcuts.map(({ id, label, keys }) => (
                    <DescriptionItem key={id} label={label}>
                      <Shortcut keys={keys} all />
                    </DescriptionItem>
                  ))}
                </DescriptionList>
              </Rows>
            ))}
            {visible.length === 0 ? (
              <Text size="small" tone="subtle" role="status">
                <FormattedMessage {...messages.noResults} values={{ query }} />
              </Text>
            ) : null}
          </Rows>
        </Box>
      </ScrollArea>
      <Rows spacing="1.5u">
        <SettingSwitch
          label={intl.formatMessage(messages.singleKeys)}
          checked={singleKeysEnabled}
          onCheckedChange={(checked) => shortcutStore.setSingleKeysEnabled(checked)}
        />
        {groups
          .flatMap((group) => group.settings ?? [])
          .map(({ id, ...setting }) => (
            <SettingSwitch key={id} {...setting} />
          ))}
        <Text size="xsmall" tone="subtle">
          <FormattedMessage {...messages.holdToReveal} values={{ key: modCap }} />
        </Text>
      </Rows>
    </Rows>
  );
});

function SettingSwitch({
  label,
  checked,
  onCheckedChange,
}: {
  label: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <Row alignX="spaceBetween" alignY="center" spacing="2u">
      <Label htmlFor={id}>{label}</Label>
      <Switch id={id} checked={checked} onCheckedChange={onCheckedChange} />
    </Row>
  );
}
