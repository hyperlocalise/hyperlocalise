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
"use client";

import { useState, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { Box } from "@/components/ui/layout/box";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";

import { repositoryAutomationSettingsActionMessages } from "./repository-automation-settings-action.messages";

/** Opens the automation of a repository in a panel at the side. */
export function RepositoryAutomationSettingsAction({
  renderSettings,
}: {
  /** The settings in the panel. `onSaved` closes it. */
  renderSettings: (onSaved: () => void) => ReactNode;
}) {
  const intl = useIntl();
  const done = useDoneMark();
  const [open, setOpen] = useState(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      {done.markAt()}
      <SheetTrigger render={<Button type="button" variant="outline" size="sm" />}>
        <FormattedMessage {...repositoryAutomationSettingsActionMessages.automationButton} />
      </SheetTrigger>
      <SheetContent size="xl" scroll="content">
        <SheetHeader>
          <SheetTitle>
            <FormattedMessage {...repositoryAutomationSettingsActionMessages.sheetTitle} />
          </SheetTitle>
          <SheetDescription>
            <FormattedMessage {...repositoryAutomationSettingsActionMessages.sheetDescription} />
          </SheetDescription>
        </SheetHeader>
        <Box paddingX="3u" paddingBottom="3u">
          {renderSettings(() => {
            setOpen(false);
            done.show(intl.formatMessage(doneMarkMessages.saved));
          })}
        </Box>
      </SheetContent>
    </Sheet>
  );
}
