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
import { useId } from "react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import {
  CONTENT_EDITOR_SHORTCUT_GROUPS,
  getCatShortcutDialogRows,
  getModKeyLabel,
  type ContentEditorShortcutGroup,
} from "@/components/content-editor/editor/content-editor-keyboard-shortcuts";
import { contentEditorShortcutsDialogMessages as messages } from "@/components/content-editor/shared/content-editor-chrome.messages";
import { useOptionalCatWorkspace } from "@/components/content-editor/workspace/content-editor-workspace-context";
import { DescriptionItem, DescriptionList } from "@/components/ui/description-list";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Kbd, KbdGroup } from "@/components/ui/kbd";
import { Label } from "@/components/ui/label";
import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Switch } from "@/components/ui/switch";
import { useIsMac } from "@/hooks/use-is-mac";

const GROUP_LABELS: Record<ContentEditorShortcutGroup, MessageDescriptor> = {
  editing: messages.groupEditing,
  navigation: messages.groupNavigation,
  workspace: messages.groupWorkspace,
};

function ShortcutKeys({ keys }: { keys: readonly string[] }) {
  return (
    <KbdGroup className="inline-flex items-center gap-1">
      {keys.map((key, index) => (
        <Kbd key={`${key}-${index}`}>{key}</Kbd>
      ))}
    </KbdGroup>
  );
}

export const ContentEditorShortcutsDialog = observer(function ContentEditorShortcutsDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const intl = useIntl();
  const isMac = useIsMac();
  const store = useOptionalCatWorkspace();
  const hintSwitchId = useId();
  const isDocked = store?.layout.hostMounted ?? false;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>
            <FormattedMessage {...messages.title} />
          </DialogTitle>
          <DialogDescription>
            <FormattedMessage {...messages.description} />
          </DialogDescription>
        </DialogHeader>

        <ScrollArea className="max-h-[60vh] pe-3">
          <Rows spacing="2.5u">
            {CONTENT_EDITOR_SHORTCUT_GROUPS.map((group) => (
              <Rows tagName="section" spacing="0.5u" key={group}>
                <h3 className="text-xs font-medium text-muted-foreground">
                  {intl.formatMessage(GROUP_LABELS[group])}
                </h3>
                <DescriptionList layout="spread" divided labelTone="content">
                  {getCatShortcutDialogRows(isMac, group, { isDocked }).map(
                    ({ id, label, keys, alternateKeys }) => (
                      <DescriptionItem key={id} label={intl.formatMessage(label)}>
                        <Box
                          tagName="span"
                          display="flex"
                          flexSize="fixed"
                          alignY="center"
                          spacing="0.75u"
                        >
                          <ShortcutKeys keys={keys} />
                          {alternateKeys ? (
                            <>
                              <Text tagName="span" size="xsmall" tone="subtle">
                                <FormattedMessage {...messages.alternateShortcut} />
                              </Text>
                              <ShortcutKeys keys={alternateKeys} />
                            </>
                          ) : null}
                        </Box>
                      </DescriptionItem>
                    ),
                  )}
                </DescriptionList>
              </Rows>
            ))}
          </Rows>
        </ScrollArea>

        <Text size="xsmall" tone="subtle">
          <FormattedMessage
            {...messages.holdToReveal}
            values={{ key: <Kbd>{getModKeyLabel(isMac)}</Kbd> }}
          />
        </Text>

        {store ? (
          <Box
            display="flex"
            alignY="center"
            alignX="spaceBetween"
            spacing="2u"
            border="top"
            paddingTop="2u"
          >
            <Label htmlFor={hintSwitchId} className="text-sm font-normal">
              <FormattedMessage {...messages.showHintBar} />
            </Label>
            <Switch
              id={hintSwitchId}
              checked={!store.ui.shortcutHintsHidden}
              onCheckedChange={(checked) => store.ui.setShortcutHintsHidden(!checked)}
            />
          </Box>
        ) : null}
      </DialogContent>
    </Dialog>
  );
});
