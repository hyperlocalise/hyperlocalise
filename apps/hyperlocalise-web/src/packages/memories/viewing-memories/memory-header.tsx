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
import type { ReactElement, ReactNode } from "react";
import {
  ClockIcon,
  ColumnsIcon,
  DotsThreeIcon,
  DownloadSimpleIcon,
  FolderSimpleIcon,
  GearIcon,
  MagnifyingGlassIcon,
  PencilSimpleIcon,
  PlusIcon,
  TrashIcon,
  UploadSimpleIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { ReportsIcon } from "@/components/ui/app-icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Language } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { List } from "@/components/ui/list";
import { PageHeader } from "@/components/ui/page-header";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Text, TypographyP } from "@/components/ui/typography";

import { memoryHeaderMessages as messages } from "./memory-header.messages";

/** What the header can open. */
export type MemoryHeaderDialog =
  | "add-entry"
  | "projects"
  | "import"
  | "export"
  | "import-history"
  | "find-replace"
  | "details"
  | "delete";

/** The name of a memory, what is in it, and everything people can do with it. */
export function MemoryHeader({
  memory,
  can,
  links,
  cleanup,
  doneMarks,
  onOpenDialog,
}: {
  memory: {
    name: string;
    description: string;
    /** It comes from a TMS. */
    isExternal: boolean;
    /** It is read live from a TMS, so nothing in the menu works on it. */
    isLive: boolean;
    /** Null when the TMS does not say. */
    entryCount: number | null;
    projectCount: number;
    localeCoverage: readonly string[];
  };
  can: { edit: boolean; replace: boolean; delete: boolean };
  /** Empty links, because the app knows its addresses. */
  links: {
    list: ReactElement;
    align: ReactElement;
    analysis: ReactElement;
    settings: ReactElement;
  };
  /** The clean up actions of the menu. */
  cleanup?: ReactNode;
  /** What was just done, beside where it shows. */
  doneMarks?: { details?: ReactNode; projects?: ReactNode; addEntry?: string | null };
  onOpenDialog: (dialog: MemoryHeaderDialog) => void;
}) {
  const intl = useIntl();
  return (
    <PageHeader
      titleVisibility="visible"
      back={{
        label: <FormattedMessage {...messages.backToList} />,
        link: links.list,
      }}
      title={memory.name}
      badge={
        <Row spacing="1u" alignY="center" width="auto" constrainChildren={false}>
          <Badge intent="neutral" appearance="muted">
            {!memory.isExternal ? (
              <FormattedMessage {...messages.sourceWorkspace} />
            ) : (
              <FormattedMessage {...messages.sourceProvider} />
            )}
          </Badge>
          {doneMarks?.details}
        </Row>
      }
      description={memory.description}
      meta={
        <>
          {memory.entryCount === null ? null : (
            <>
              <Text tagName="span" size="inherit">
                <FormattedMessage {...messages.entryCount} values={{ count: memory.entryCount }} />
              </Text>
              <Text tagName="span" size="inherit" aria-hidden="true">
                ·
              </Text>
            </>
          )}
          {memory.localeCoverage.length > 0 ? (
            <Popover>
              <PopoverTrigger render={<Button type="button" variant="link" tone="muted" />}>
                <FormattedMessage
                  {...messages.languageCount}
                  values={{ count: memory.localeCoverage.length }}
                />
              </PopoverTrigger>
              <PopoverContent align="start" width="lg" spacing="1u">
                <TypographyP size="small" weight="medium">
                  <FormattedMessage {...messages.languagesTitle} />
                </TypographyP>
                <List direction="row" spacing="1u">
                  {memory.localeCoverage.map((locale) => (
                    <Box tagName="li" key={locale}>
                      <Badge intent="neutral" appearance="muted">
                        <Language locale={locale} />
                      </Badge>
                    </Box>
                  ))}
                </List>
              </PopoverContent>
            </Popover>
          ) : (
            <Text tagName="span" size="inherit">
              <FormattedMessage {...messages.noLocaleCoverage} />
            </Text>
          )}
          {!memory.isLive ? (
            <>
              <Text tagName="span" size="inherit" aria-hidden="true">
                ·
              </Text>
              <Button
                type="button"
                variant="link"
                tone="muted"
                onClick={() => onOpenDialog("projects")}
              >
                <FormattedMessage
                  {...messages.projectUsageCount}
                  values={{ count: memory.projectCount }}
                />
              </Button>
              {doneMarks?.projects}
            </>
          ) : null}
        </>
      }
      actions={
        <>
          {memory.isLive ? null : (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    type="button"
                    variant="pill"
                    size="icon-sm"
                    aria-label={intl.formatMessage(messages.moreActions)}
                  />
                }
              >
                <DotsThreeIcon className="size-4" weight="bold" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" minWidth="xs">
                {can.edit ? (
                  <DropdownMenuItem onClick={() => onOpenDialog("details")}>
                    <PencilSimpleIcon className="size-4" />
                    <FormattedMessage {...messages.editDetails} />
                  </DropdownMenuItem>
                ) : null}
                {can.edit ? (
                  <>
                    <DropdownMenuItem onClick={() => onOpenDialog("import")}>
                      <UploadSimpleIcon className="size-4" />
                      <FormattedMessage {...messages.importAction} />
                    </DropdownMenuItem>
                    <DropdownMenuItem render={links.align}>
                      <ColumnsIcon className="size-4" />
                      <FormattedMessage {...messages.alignAction} />
                    </DropdownMenuItem>
                  </>
                ) : null}
                {can.replace ? (
                  <DropdownMenuItem onClick={() => onOpenDialog("find-replace")}>
                    <MagnifyingGlassIcon className="size-4" />
                    <FormattedMessage {...messages.findReplaceAction} />
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuItem onClick={() => onOpenDialog("export")}>
                  <DownloadSimpleIcon className="size-4" />
                  <FormattedMessage {...messages.exportAction} />
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => onOpenDialog("import-history")}>
                  <ClockIcon className="size-4" />
                  <FormattedMessage {...messages.importHistory} />
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => onOpenDialog("projects")}>
                  <FolderSimpleIcon className="size-4" />
                  <FormattedMessage {...messages.manageProjects} />
                </DropdownMenuItem>
                <DropdownMenuItem render={links.analysis}>
                  <ReportsIcon className="size-4" />
                  <FormattedMessage {...messages.analysisAction} />
                </DropdownMenuItem>
                {can.edit ? (
                  <DropdownMenuItem render={links.settings}>
                    <GearIcon className="size-4" />
                    <FormattedMessage {...messages.settingsAction} />
                  </DropdownMenuItem>
                ) : null}
                {cleanup}
                {can.delete ? (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem variant="destructive" onClick={() => onOpenDialog("delete")}>
                      <TrashIcon className="size-4" />
                      <FormattedMessage {...messages.deleteMemory} />
                    </DropdownMenuItem>
                  </>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          {can.edit ? (
            <Button
              type="button"
              size="sm"
              done={doneMarks?.addEntry}
              onClick={() => onOpenDialog("add-entry")}
            >
              <PlusIcon data-icon="inline-start" />
              <FormattedMessage {...messages.addEntry} />
            </Button>
          ) : null}
        </>
      }
    />
  );
}

/** In place of the header while a memory of a TMS could not be read, so its name is not known. */
export function UnreadMemoryHeader({ listLink }: { listLink: ReactElement }) {
  return (
    <PageHeader
      titleVisibility="visible"
      back={{ label: <FormattedMessage {...messages.backToList} />, link: listLink }}
      title={<FormattedMessage {...messages.unreadTitle} />}
    />
  );
}
