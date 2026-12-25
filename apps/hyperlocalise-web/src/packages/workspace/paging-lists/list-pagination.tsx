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
import { listPaginationMessages } from "./list-pagination.messages";

import { CaretLeftIcon, CaretRightIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { TypographyP } from "@/components/ui/typography";

import type { Page } from "./paginate";

export function ListPagination<T>({
  page,
  onPageChange,
}: {
  page: Page<T>;
  onPageChange: (page: number) => void;
}) {
  const intl = useIntl();
  if (page.pageCount <= 1) {
    return null;
  }
  return (
    <Row
      tagName="nav"
      aria-label={intl.formatMessage(listPaginationMessages.paginationLabel)}
      spacing="1.5u"
      alignX="spaceBetween"
      alignY="center"
      width="auto"
    >
      <TypographyP size="small" tone="subtle" aria-live="polite">
        <FormattedMessage
          {...listPaginationMessages.paginationSummary}
          values={{ start: page.start, end: page.end, total: page.total }}
        />
      </TypographyP>
      <Row spacing="1u" width="auto">
        <Button
          type="button"
          size="icon-sm"
          variant="outline"
          aria-label={intl.formatMessage(listPaginationMessages.previousPage)}
          disabled={page.page <= 1}
          onClick={() => onPageChange(page.page - 1)}
        >
          <CaretLeftIcon className="rtl:rotate-180" />
        </Button>
        <Button
          type="button"
          size="icon-sm"
          variant="outline"
          aria-label={intl.formatMessage(listPaginationMessages.nextPage)}
          disabled={page.page >= page.pageCount}
          onClick={() => onPageChange(page.page + 1)}
        >
          <CaretRightIcon className="rtl:rotate-180" />
        </Button>
      </Row>
    </Row>
  );
}
