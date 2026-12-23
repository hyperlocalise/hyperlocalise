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
import { PlusIcon, ArrowClockwiseIcon } from "@phosphor-icons/react";
import { useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { useDomainResearchCatalog } from "./domain-research-context";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { cn } from "@/lib/primitives/cn";

import { DomainResearchEmpty } from "./domain-research-empty";
import { formatSignedDelta } from "./domain-research-format";
import { DomainResearchTextareaDialog } from "./domain-research-textarea-dialog";
import { domainRanksViewMessages as messages } from "./domain-ranks-view.messages";
import { liveDomainResearchQueryKey, useLiveDomainResearch } from "./use-live-domain-research";
import { useDomainResearchShellStore } from "../store/domains-store-context";

const RANK_GRID =
  "grid grid-cols-[minmax(12rem,1.2fr)_repeat(2,minmax(4rem,0.4fr))_minmax(10rem,1fr)_minmax(4.5rem,0.45fr)_minmax(5rem,0.4fr)] items-center gap-3 px-3 py-2.5";

function parseKeywordLines(value: string) {
  const unique = new Map<string, string>();
  for (const line of value.split(/\n/)) {
    const keyword = line.trim();
    if (!keyword) {
      continue;
    }
    unique.set(keyword.toLowerCase(), keyword);
  }
  return [...unique.values()].slice(0, 20).map((keyword) => ({ keyword }));
}

export const DomainRanksView = observer(function DomainRanksView({
  linkedDomainId,
  organizationSlug,
}: {
  linkedDomainId: string;
  organizationSlug?: string;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const catalog = useDomainResearchCatalog(linkedDomainId);
  const liveResearch = useLiveDomainResearch(organizationSlug, linkedDomainId);
  const { ui } = useDomainResearchShellStore();

  if (!catalog) {
    return null;
  }

  const marketId = catalog.market.id;
  const ranks = catalog.ranks;

  async function addKeywords(value: string) {
    const keywords = parseKeywordLines(value);
    if (keywords.length === 0) {
      return false;
    }
    if (!organizationSlug || !liveResearch.live) {
      toast.success(intl.formatMessage(messages.addSuccess));
      return true;
    }
    ui.setRanksAddPending(true);
    try {
      await goSvcClient.domains.trackRanks(organizationSlug, linkedDomainId, {
        marketId,
        keywords,
      });
      await queryClient.invalidateQueries({
        queryKey: liveDomainResearchQueryKey(organizationSlug, linkedDomainId),
      });
      toast.success(intl.formatMessage(messages.addSuccess));
      return true;
    } catch (error) {
      toast.error(goSvcErrorMessage(error, intl.formatMessage(messages.addError)));
      return false;
    } finally {
      ui.setRanksAddPending(false);
    }
  }

  async function refreshRanks() {
    if (!organizationSlug || !liveResearch.live) {
      return;
    }
    ui.setRanksRefreshPending(true);
    try {
      await goSvcClient.domains.refreshRanks(organizationSlug, linkedDomainId);
      await queryClient.invalidateQueries({
        queryKey: liveDomainResearchQueryKey(organizationSlug, linkedDomainId),
      });
      toast.success(intl.formatMessage(messages.refreshSuccess));
    } catch (error) {
      toast.error(goSvcErrorMessage(error, intl.formatMessage(messages.refreshError)));
    } finally {
      ui.setRanksRefreshPending(false);
    }
  }

  return (
    <Box display="grid" spacing="2u">
      <Row spacing="1u" alignX="end" wrap="wrap" constrainChildren={false} width="auto">
        {liveResearch.live ? (
          <Button
            size="sm"
            variant="outline"
            pending={ui.ranksRefreshPending}
            disabled={ranks.length === 0}
            onClick={() => {
              void refreshRanks();
            }}
          >
            <ArrowClockwiseIcon data-icon="inline-start" />
            <FormattedMessage {...messages.refreshCta} />
          </Button>
        ) : null}
        <Button size="sm" variant="outline" onClick={() => ui.setRanksAddOpen(true)}>
          <PlusIcon />
          <FormattedMessage {...messages.addCta} />
        </Button>
      </Row>

      {ranks.length === 0 ? (
        <DomainResearchEmpty
          firstUse
          title={<FormattedMessage {...messages.emptyTitle} />}
          description={<FormattedMessage {...messages.emptyDescription} />}
          action={
            <Button size="sm" onClick={() => ui.setRanksAddOpen(true)}>
              <FormattedMessage {...messages.addCta} />
            </Button>
          }
        />
      ) : (
        <Box overflow="scrollX" borderRadius="medium" border="standard">
          <div
            className={cn(
              RANK_GRID,
              "border-b border-border bg-muted-faint text-xs font-medium text-muted-foreground",
            )}
          >
            <Text tagName="span" size="inherit">
              <FormattedMessage {...messages.columnKeyword} />
            </Text>
            <Text tagName="span" alignment="end" size="inherit">
              <FormattedMessage {...messages.columnPosition} />
            </Text>
            <Text tagName="span" alignment="end" size="inherit">
              <FormattedMessage {...messages.columnChange} />
            </Text>
            <Text tagName="span" size="inherit">
              <FormattedMessage {...messages.columnUrl} />
            </Text>
            <Text tagName="span" alignment="end" size="inherit">
              <FormattedMessage {...messages.columnVolume} />
            </Text>
            <Text tagName="span" alignment="end" size="inherit">
              <FormattedMessage {...messages.columnDevice} />
            </Text>
          </div>
          <Rows spacing="0" dividers>
            {ranks.map((row) => {
              const delta =
                row.position != null && row.previousPosition != null
                  ? row.previousPosition - row.position
                  : 0;
              return (
                <div key={row.id} className={RANK_GRID}>
                  <Text tagName="span" lineClamp={1} weight="medium" size="inherit">
                    {row.keyword}
                  </Text>
                  <Text tagName="span" alignment="end" numeric="tabular" size="small" tone="subtle">
                    {row.position ?? intl.formatMessage(messages.unranked)}
                  </Text>
                  <span
                    className={cn(
                      "text-end tabular-nums text-sm",
                      delta > 0 && "text-success",
                      delta < 0 && "text-destructive",
                      delta === 0 && "text-muted-foreground",
                    )}
                  >
                    {formatSignedDelta(delta)}
                  </span>
                  <Text tagName="span" lineClamp={1} font="mono" size="xsmall" tone="subtle">
                    {row.url}
                  </Text>
                  <Text tagName="span" alignment="end" numeric="tabular" size="small" tone="subtle">
                    {intl.formatNumber(row.volume)}
                  </Text>
                  <Text tagName="span" alignment="end" size="small" tone="subtle">
                    <FormattedMessage
                      {...(row.device === "mobile"
                        ? messages.deviceMobile
                        : messages.deviceDesktop)}
                    />
                  </Text>
                </div>
              );
            })}
          </Rows>
        </Box>
      )}

      <DomainResearchTextareaDialog
        open={ui.ranksAddOpen}
        title={intl.formatMessage(messages.addTitle)}
        description={intl.formatMessage(messages.addDescription)}
        label={intl.formatMessage(messages.addLabel)}
        placeholder={intl.formatMessage(messages.addPlaceholder)}
        submitLabel={intl.formatMessage(messages.addSubmit)}
        pending={ui.ranksAddPending}
        onOpenChange={(open) => ui.setRanksAddOpen(open)}
        onSubmit={addKeywords}
      />
    </Box>
  );
});
