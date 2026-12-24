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
import { RowsIcon } from "@phosphor-icons/react";
import { observer } from "mobx-react-lite";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/primitives/cn";

import { isNativeContentEditorProviderKind } from "@/components/content-editor/shared/content-editor-native-project";

import { isContentEditorDensity } from "./content-editor-density";
import { useContentEditorRowPreferenceActions } from "./content-editor-row-preferences";
import { contentEditorRowSizeMessages as messages } from "./content-editor-row-size.messages";
import { useContentEditorWorkspace } from "./content-editor-workspace-context";

/**
 * Row size and One line per segment, in the grid header. The dockable workspace has
 * them in the header's Layout menu instead.
 */
export const ContentEditorRowSizeMenu = observer(function ContentEditorRowSizeMenu({
  className,
}: {
  className?: string;
}) {
  const intl = useIntl();
  const store = useContentEditorWorkspace();
  const { setDensity, setOneLine } = useContentEditorRowPreferenceActions();
  const label = intl.formatMessage(messages.menuTrigger);

  if (store.layout.hostMounted) {
    return null;
  }

  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger
          render={
            <DropdownMenuTrigger
              render={
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  className={cn("size-7 shrink-0", className)}
                  aria-label={label}
                />
              }
            />
          }
        >
          <RowsIcon className="size-3.5" aria-hidden />
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="end" width="sm">
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            <FormattedMessage {...messages.rowSizeGroup} />
          </DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={store.ui.density}
            onValueChange={(value) => {
              const next = String(value);
              if (isContentEditorDensity(next)) {
                setDensity(next);
              }
            }}
          >
            <DropdownMenuRadioItem value="comfortable" closeOnSelect>
              <FormattedMessage {...messages.comfortable} />
            </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="compact" closeOnSelect>
              <FormattedMessage {...messages.compact} />
            </DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuCheckboxItem
          checked={store.ui.oneLine}
          onCheckedChange={(checked) => setOneLine(checked)}
        >
          <FormattedMessage {...messages.oneLine} />
        </DropdownMenuCheckboxItem>
        {isNativeContentEditorProviderKind(store.fileContext.providerKind) ? (
          <DropdownMenuCheckboxItem
            checked={store.ui.showTmMatchColumn}
            onCheckedChange={(checked) => store.ui.setShowTmMatchColumn(checked)}
          >
            <FormattedMessage {...messages.tmMatchColumn} />
          </DropdownMenuCheckboxItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
});
