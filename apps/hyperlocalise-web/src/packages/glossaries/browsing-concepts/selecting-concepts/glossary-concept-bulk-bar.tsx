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
import { Language } from "@/components/ui/language";
import { CircleDashedIcon, TrashIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import {
  glossaryTermUsageStatusValues,
  type GlossaryTermUsageStatus,
} from "@/lib/glossary/glossary-term-properties";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  SelectionBar,
  SelectionBarAction,
  type SelectionBarProps,
} from "@/components/ui/selection-bar";

import {
  TermUsageDot,
  usageStatusMessages,
} from "@/packages/glossaries/describing-terms/term-usage-status";
import { glossaryConceptListMessages as messages } from "../glossary-concept-list.messages";
import type { GlossaryTableLanguage } from "../glossary-concept";

export function GlossaryConceptBulkBar({
  count,
  pageCount,
  hasOtherPages,
  languages,
  busy,
  progress,
  result,
  canDelete,
  onSelectPage,
  onClear,
  onChangeStatus,
  onDelete,
}: {
  count: number;
  /** How many concepts are on this page. */
  pageCount: number;
  hasOtherPages: boolean;
  languages: GlossaryTableLanguage[];
  busy: boolean;
  progress: SelectionBarProps["progress"];
  result: SelectionBarProps["result"];
  canDelete: boolean;
  onSelectPage: () => void;
  onClear: () => void;
  onChangeStatus: (locale: string, status: GlossaryTermUsageStatus) => void;
  onDelete: () => void;
}) {
  const intl = useIntl();
  return (
    <SelectionBar
      count={count}
      total={pageCount}
      scope={hasOtherPages ? "page" : "list"}
      onSelectAll={onSelectPage}
      onClear={onClear}
      busy={busy}
      progress={progress}
      result={result}
    >
      <DropdownMenu>
        <DropdownMenuTrigger
          disabled={languages.length === 0}
          render={<SelectionBarAction icon={<CircleDashedIcon />} opensMenu />}
        >
          <FormattedMessage {...messages.changeStatus} />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" minWidth="xs">
          {languages.map((language) => (
            <DropdownMenuSub key={language.locale}>
              <DropdownMenuSubTrigger>
                <Language locale={language.locale} />
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent minWidth="xs">
                <DropdownMenuGroup>
                  <DropdownMenuLabel>
                    {intl.formatMessage(messages.setStatusIn, { language: language.name })}
                  </DropdownMenuLabel>
                  {glossaryTermUsageStatusValues.map((status) => (
                    <DropdownMenuItem
                      key={status}
                      variant={status === "forbidden" ? "destructive" : "default"}
                      onClick={() => onChangeStatus(language.locale, status)}
                    >
                      <TermUsageDot status={status} size="medium" />
                      {intl.formatMessage(usageStatusMessages[status])}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuGroup>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      {canDelete ? (
        <SelectionBarAction icon={<TrashIcon />} destructive onClick={onDelete}>
          <FormattedMessage {...messages.deleteSelected} />
        </SelectionBarAction>
      ) : null}
    </SelectionBar>
  );
}
