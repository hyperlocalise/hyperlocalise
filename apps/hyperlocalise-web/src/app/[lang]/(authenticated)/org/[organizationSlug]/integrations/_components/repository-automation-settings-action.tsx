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
import { useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { RepositoryAutomationSettingsPanel } from "./repository-automation-settings-panel";
import { repositoryAutomationSettingsActionMessages } from "./repository-automation-settings-action.messages";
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

type RepositoryAutomationSettingsActionProps = {
  organizationSlug: string;
  githubRepositoryId: string;
  repositoryFullName: string;
  enabled: boolean;
  archived: boolean;
  userCanManage: boolean;
};

export function RepositoryAutomationSettingsAction({
  organizationSlug,
  githubRepositoryId,
  repositoryFullName,
  enabled,
  archived,
  userCanManage,
}: RepositoryAutomationSettingsActionProps) {
  const intl = useIntl();
  const done = useDoneMark();
  const [open, setOpen] = useState(false);

  if (!userCanManage || !enabled || archived) {
    return null;
  }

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
          <RepositoryAutomationSettingsPanel
            organizationSlug={organizationSlug}
            githubRepositoryId={githubRepositoryId}
            repositoryFullName={repositoryFullName}
            repositoryEnabled={enabled}
            repositoryArchived={archived}
            userCanManage={userCanManage}
            showFullPageLink
            onSaved={() => {
              setOpen(false);
              done.show(intl.formatMessage(doneMarkMessages.saved));
            }}
          />
        </Box>
      </SheetContent>
    </Sheet>
  );
}
