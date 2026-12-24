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
import { ArrowsMergeIcon } from "@phosphor-icons/react";
import { observer } from "mobx-react-lite";
import { memo, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { useFailureNotice } from "@/components/ui/failure-notice";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableStateRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text } from "@/components/ui/typography";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { memoryAlignCsvFile } from "@/lib/memory/align-files";

import {
  DEFAULT_TM_IMPORT_OPTIONS,
  TmImportOptionsFields,
} from "../../_components/tm-import-options";
import { useTmImport } from "../../_components/use-tm-import";
import type { TmAlignPair, TmAlignStore } from "../store/tm-align-store";
import { useTmAlignStore } from "../store/tm-align-store-context";
import { tmAlignPageMessages as messages } from "./tm-align-page.messages";

/** Rendered again only when its own pair changes, so typing stays quick in a long table. */
const PairRow = memo(function PairRow({
  pair,
  store,
  canMerge,
  disabled,
}: {
  pair: TmAlignPair;
  store: TmAlignStore;
  canMerge: boolean;
  disabled: boolean;
}) {
  const intl = useIntl();
  const number = pair.id + 1;
  const complete = pair.source.trim() !== "" && pair.target.trim() !== "";
  return (
    <TableRow alignY="top" selected={pair.selected}>
      <TableCell stackAtStart width="icon">
        <Checkbox
          aria-label={intl.formatMessage(messages.selectPair, { number })}
          checked={pair.selected}
          disabled={disabled || !complete}
          onCheckedChange={(checked) => store.setSelected(pair.id, checked === true)}
        />
      </TableCell>
      <TableCell>
        <Box display="grid" spacing="0.5u">
          <Textarea
            dir="auto"
            size="compact"
            minHeight="line"
            maxHeight="medium"
            aria-label={intl.formatMessage(messages.sourceText, { number })}
            value={pair.source}
            disabled={disabled}
            onChange={(event) => store.editText(pair.id, "source", event.currentTarget.value)}
          />
          {pair.check || pair.key ? (
            <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
              {pair.check ? (
                <Badge variant="outline">
                  <FormattedMessage {...messages.checkBadge} />
                </Badge>
              ) : null}
              {pair.key ? (
                <Text tagName="span" size="xsmall" tone="subtle">
                  {pair.key}
                </Text>
              ) : null}
            </Row>
          ) : null}
        </Box>
      </TableCell>
      <TableCell>
        <Textarea
          dir="auto"
          size="compact"
          minHeight="line"
          maxHeight="medium"
          aria-label={intl.formatMessage(messages.targetText, { number })}
          value={pair.target}
          disabled={disabled}
          onChange={(event) => store.editText(pair.id, "target", event.currentTarget.value)}
        />
      </TableCell>
      <TableCell width="icon">
        {canMerge ? (
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  aria-label={intl.formatMessage(messages.mergeNext)}
                  disabled={disabled}
                  onClick={() => store.mergeWithNext(pair.id)}
                />
              }
            >
              <ArrowsMergeIcon />
            </TooltipTrigger>
            <TooltipContent>
              <FormattedMessage {...messages.mergeNext} />
            </TooltipContent>
          </Tooltip>
        ) : null}
      </TableCell>
    </TableRow>
  );
});

/** The pairs of two files. A person corrects them, then imports the ones that are right. */
export const TmAlignPairs = observer(function TmAlignPairs({
  organizationSlug,
  memoryId,
}: {
  organizationSlug: string;
  memoryId: string;
}) {
  const intl = useIntl();
  const store = useTmAlignStore();
  const [options, setOptions] = useState(DEFAULT_TM_IMPORT_OPTIONS);
  const failure = useFailureNotice();
  const startImport = useTmImport({ organizationSlug, memoryId, failure });
  // The report opens after a success, so nothing may change meanwhile.
  const busy = startImport.isPending || startImport.isSuccess;
  const source = formatLocaleDisplayName(intl, store.sourceLocale);
  const target = formatLocaleDisplayName(intl, store.targetLocale);
  const filtered = store.filteredPairs;
  const visible = store.visiblePairs;
  const selected = store.selectedPairs;
  const selectable = filtered.filter((pair) => pair.source.trim() && pair.target.trim());
  const selectedShown = selectable.filter((pair) => pair.selected).length;

  const importPairs = () => {
    const name = store.targetFile?.name.replace(/\.[^.]+$/, "") || "aligned";
    startImport.mutate({
      file: memoryAlignCsvFile({
        rows: selected,
        sourceLocale: store.sourceLocale,
        targetLocale: store.targetLocale,
        filename: `${name}.csv`,
      }),
      options,
    });
  };

  return (
    <Box display="grid" spacing="3u">
      <Box display="grid" spacing="1.5u">
        <Row
          spacing="1u"
          align="spaceBetween"
          alignY="center"
          wrap="wrap"
          constrainChildren={false}
        >
          <SegmentedControl
            aria-label={intl.formatMessage(messages.filterLabel)}
            size="compact"
            value={store.filter}
            onValueChange={(filter) => store.setFilter(filter)}
          >
            <SegmentedControlItem value="all">
              <FormattedMessage {...messages.filterAll} values={{ count: store.pairs?.length }} />
            </SegmentedControlItem>
            <SegmentedControlItem value="check">
              <FormattedMessage {...messages.filterCheck} values={{ count: store.checkCount }} />
            </SegmentedControlItem>
          </SegmentedControl>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => store.discardPairs()}
          >
            <FormattedMessage {...messages.startOver} />
          </Button>
        </Row>
        {store.checkCount > 0 ? (
          <Text size="small" tone="subtle">
            <FormattedMessage {...messages.checkNote} />
          </Text>
        ) : null}
        <Table
          layout="fixed"
          frame="outline"
          stackBelow="medium"
          aria-label={intl.formatMessage(messages.pairsLabel, { source, target })}
        >
          <TableHeader background="muted">
            <TableRow>
              <TableHead width="icon">
                <Checkbox
                  aria-label={intl.formatMessage(messages.selectAll)}
                  checked={
                    selectedShown > 0 && selectedShown < selectable.length
                      ? "indeterminate"
                      : selectedShown > 0
                  }
                  disabled={busy || selectable.length === 0}
                  onCheckedChange={(checked) => store.setAllSelected(checked === true)}
                />
              </TableHead>
              <TableHead>{source}</TableHead>
              <TableHead>{target}</TableHead>
              <TableHead width="icon" hideLabel>
                <FormattedMessage {...messages.actions} />
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.length === 0 ? (
              <TableStateRow colSpan={4} title={<FormattedMessage {...messages.noneToCheck} />} />
            ) : (
              visible.map((pair) => (
                <PairRow
                  key={pair.id}
                  pair={pair}
                  store={store}
                  // With the filter on, the pair below on the page is not the next one of the file.
                  canMerge={store.filter === "all" && store.canMergeWithNext(pair.id)}
                  disabled={busy}
                />
              ))
            )}
          </TableBody>
        </Table>
        {visible.length < filtered.length ? (
          <Row spacing="1.5u" alignY="center" constrainChildren={false} wrap="wrap">
            <Text tagName="span" size="small" tone="subtle">
              <FormattedMessage
                {...messages.shownCount}
                values={{ shown: visible.length, total: filtered.length }}
              />
            </Text>
            <Button type="button" size="sm" variant="outline" onClick={() => store.showMore()}>
              <FormattedMessage {...messages.showMore} />
            </Button>
          </Row>
        ) : null}
      </Box>
      <Box
        tagName="section"
        display="grid"
        spacing="2u"
        aria-label={intl.formatMessage(messages.importTitle)}
      >
        <TmImportOptionsFields value={options} disabled={busy} onValueChange={setOptions} />
        {failure.notice}
        <Row spacing="1.5u" alignY="center" constrainChildren={false} wrap="wrap">
          <Button
            type="button"
            disabled={selected.length === 0 || startImport.isSuccess}
            pending={startImport.isPending}
            onClick={importPairs}
          >
            <FormattedMessage {...messages.import} values={{ count: selected.length }} />
          </Button>
          <Text tagName="span" size="small" tone="subtle">
            <FormattedMessage {...messages.importNote} />
          </Text>
        </Row>
      </Box>
    </Box>
  );
});
