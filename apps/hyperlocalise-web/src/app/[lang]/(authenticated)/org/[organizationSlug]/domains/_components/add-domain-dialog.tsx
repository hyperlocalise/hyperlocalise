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
import { type FormEvent, useId, useLayoutEffect, useState } from "react";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckCircleIcon,
  CheckIcon,
  InfoIcon,
} from "@phosphor-icons/react";
import { observer } from "mobx-react-lite";
import { useIntl } from "react-intl";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldSet,
  FieldLegend,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DOMAIN_RESEARCH_MARKETS,
  type DomainResearchDomain,
} from "@/lib/domains/research-prototype";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type { LinkedDomainPublic } from "@/lib/linked-domains/types";
import { cn } from "@/lib/primitives/cn";
import { Grid } from "@/components/ui/layout/grid";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text, Title } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";

import {
  DomainsPageStore,
  type AddDomainDialogStep,
  type AddDomainMarketRecommendation,
} from "../store/domains-page-store";
import { useOptionalDomainsPageStore } from "../store/domains-store-context";

import { addDomainDialogMessages as messages } from "./add-domain-dialog.messages";

type Project = { id: string; name: string };
type Step = AddDomainDialogStep;
type MarketRecommendation = AddDomainMarketRecommendation;
type MarketTier = "strong" | "emerging" | "discovery";
function getMarketTier(market: MarketRecommendation): MarketTier {
  if (market.top10Count >= 10) return "strong";
  if (market.organicCount > 0 || market.organicEtv > 0 || market.hasOrganicVisibility) {
    return "emerging";
  }
  return "discovery";
}

function emptyMarketRecommendation(marketId: string): MarketRecommendation {
  return {
    marketId,
    organicCount: 0,
    organicEtv: 0,
    top10Count: 0,
    hasOrganicVisibility: false,
  };
}

const supportedMarketRecommendations = DOMAIN_RESEARCH_MARKETS.map((market) =>
  emptyMarketRecommendation(market.id),
);
const MAX_MARKET_SELECTIONS = 16;

function useAddDomainDialogStore(organizationSlug: string) {
  const pageStore = useOptionalDomainsPageStore();
  const [localStore] = useState(() => new DomainsPageStore(organizationSlug));
  return pageStore ?? localStore;
}

export const AddDomainDialog = observer(function AddDomainDialog({
  open,
  onOpenChange,
  organizationSlug,
  initialDomainSlug,
  mode = "create",
  initialStep = "details",
  initialLinkedDomain,
  initialRecommendations = [],
  initialSelectedMarketIds = [],
  existingDomains = [],
  projects = [],
  projectsLoading = false,
  onComplete,
  onVerified,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationSlug: string;
  initialDomainSlug?: string;
  mode?: "create" | "edit";
  initialStep?: Step;
  initialLinkedDomain?: LinkedDomainPublic;
  initialRecommendations?: MarketRecommendation[];
  initialSelectedMarketIds?: string[];
  existingDomains?: DomainResearchDomain[];
  projects?: Project[];
  projectsLoading?: boolean;
  onComplete?: (domain: LinkedDomainPublic) => void;
  onVerified?: (domain: LinkedDomainPublic) => void;
}) {
  const intl = useIntl();
  const { client: goSvcClient } = useGoSvcClient();
  const domainId = useId();
  const store = useAddDomainDialogStore(organizationSlug);
  const step = store.addDomainStep;
  const domain = store.addDomainKey;
  const claimDomainSlug = store.addDomainClaimSlug;
  const linkedDomain = store.addDomainLinked;
  const projectMode = store.addDomainProjectMode;
  const projectId = store.addDomainProjectId;
  const method = store.addDomainMethod;
  const recommendations = store.addDomainRecommendations;
  const selectedMarketIds = store.addDomainSelectedMarketIds;
  const pending = store.addDomainPending;
  const error = store.addDomainError;
  const allowsEmptyMarkets = Boolean(claimDomainSlug || linkedDomain?.localisationAuditId);

  useLayoutEffect(() => {
    if (!open) return;
    store.hydrateAddDomainDialog({
      step: initialStep,
      domain: initialLinkedDomain?.domainKey ?? "",
      claimDomainSlug: initialDomainSlug ?? null,
      linkedDomain: initialLinkedDomain ?? null,
      recommendations:
        initialRecommendations.length || mode !== "edit"
          ? initialRecommendations
          : supportedMarketRecommendations,
      selectedMarketIds:
        initialSelectedMarketIds.length || !initialLinkedDomain
          ? initialSelectedMarketIds
          : initialLinkedDomain.marketIds,
    });
    if (mode !== "edit" && initialDomainSlug) {
      void startClaimRequest({ domainSlug: initialDomainSlug });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fills the form once, when the dialog opens
  }, [open]);

  function close() {
    if (!pending) onOpenChange(false);
  }

  async function startClaimRequest(input: { domain?: string; domainSlug?: string }) {
    const normalized = input.domain
      ?.trim()
      .toLowerCase()
      .replace(/^https?:\/\//, "")
      .replace(/\/$/, "");
    if (
      !input.domainSlug &&
      (!normalized ||
        !/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(normalized))
    ) {
      store.setAddDomainError(intl.formatMessage(messages.invalidDomain));
      return;
    }
    if (
      normalized &&
      existingDomains.some((item) => item.domainKey === normalized && item.status === "verified")
    ) {
      store.setAddDomainError(intl.formatMessage(messages.duplicateDomain));
      return;
    }
    store.setAddDomainPending(true);
    store.setAddDomainError(null);
    try {
      const body = await goSvcClient.domains.createLinkedDomain(organizationSlug, {
        ...(input.domainSlug ? { domainSlug: input.domainSlug } : { domain: normalized }),
        marketIds: [],
      });
      store.setAddDomainKey(body.linkedDomain.domainKey);
      store.setAddDomainLinked(body.linkedDomain);
      if (body.linkedDomain.status === "verified") {
        onVerified?.(body.linkedDomain);
        onOpenChange(false);
        return;
      }
      store.setAddDomainStep("connect");
    } catch (reason) {
      store.setAddDomainError(
        reason instanceof Error ? reason.message : intl.formatMessage(messages.startError),
      );
    } finally {
      store.setAddDomainPending(false);
    }
  }

  async function startClaim(event: FormEvent) {
    event.preventDefault();
    await startClaimRequest(claimDomainSlug ? { domainSlug: claimDomainSlug } : { domain });
  }

  async function loadRecommendations() {
    if (!linkedDomain) return;
    store.setAddDomainPending(true);
    store.setAddDomainError(null);
    try {
      const body = await goSvcClient.domains.recommendLinkedDomainMarkets(
        organizationSlug,
        linkedDomain.id,
        { method },
      );
      store.setAddDomainStep("markets");
      const candidates = body.marketRecommendations.candidates ?? [];
      const candidatesById = new Map(candidates.map((market) => [market.marketId, market]));
      const supportedMarkets = DOMAIN_RESEARCH_MARKETS.map(
        (market): MarketRecommendation =>
          candidatesById.get(market.id) ?? emptyMarketRecommendation(market.id),
      );
      store.setAddDomainRecommendations(supportedMarkets);
      store.setAddDomainSelectedMarketIds(
        (body.marketRecommendations.recommended ?? []).map((market) => market.marketId),
      );
    } catch (reason) {
      store.setAddDomainRecommendations(
        store.addDomainRecommendations.length > 0
          ? store.addDomainRecommendations
          : supportedMarketRecommendations,
      );
      store.setAddDomainStep("markets");
      store.setAddDomainError(
        reason instanceof Error
          ? reason.message
          : intl.formatMessage(messages.recommendationsError),
      );
    } finally {
      store.setAddDomainPending(false);
    }
  }

  async function saveMarkets() {
    if (!linkedDomain) return;
    if (selectedMarketIds.length === 0 && !allowsEmptyMarkets) {
      store.setAddDomainError(intl.formatMessage(messages.marketSelectionRequired));
      return;
    }
    store.setAddDomainPending(true);
    store.setAddDomainError(null);
    try {
      if (mode === "edit") {
        const body = await goSvcClient.domains.updateLinkedDomainMarkets(
          organizationSlug,
          linkedDomain.id,
          { marketIds: selectedMarketIds },
        );
        onComplete?.(body.linkedDomain);
        onOpenChange(false);
        return;
      }

      let selectedProjectId: string | undefined;
      let createProject: boolean | undefined;
      if (projectMode === "existing") {
        if (!projectId) throw new Error(intl.formatMessage(messages.selectProjectError));
        selectedProjectId = projectId;
      } else if (projectMode === "create") {
        createProject = true;
      } else {
        createProject = false;
      }

      const body = await goSvcClient.domains.verifyLinkedDomain(organizationSlug, linkedDomain.id, {
        method,
        ...(selectedProjectId ? { projectId: selectedProjectId } : { createProject }),
        marketIds: selectedMarketIds,
      });
      onComplete?.(body.linkedDomain);
      onOpenChange(false);
    } catch (reason) {
      store.setAddDomainError(
        reason instanceof Error ? reason.message : intl.formatMessage(messages.saveMarketsError),
      );
    } finally {
      store.setAddDomainPending(false);
    }
  }

  const record = linkedDomain?.challenges.dnsTxt;
  return (
    <Dialog open={open} onOpenChange={(nextOpen) => (nextOpen ? onOpenChange(true) : close())}>
      <DialogContent size="2xl" scroll="content">
        <form onSubmit={startClaim} className="grid gap-6">
          <DialogHeader>
            <DialogTitle>
              {intl.formatMessage(mode === "edit" ? messages.editLocalesTitle : messages.title)}
            </DialogTitle>
            <DialogDescription>
              {intl.formatMessage(
                mode === "edit" ? messages.editLocalesDescription : messages.description,
              )}
            </DialogDescription>
          </DialogHeader>
          {mode === "edit" ? null : (
            <ol
              className="grid grid-cols-2 gap-3 sm:grid-cols-4"
              aria-label={intl.formatMessage(messages.title)}
            >
              {(["details", "connect", "markets", "project"] as const).map((item, index) => {
                const labels = [
                  messages.detailsStep,
                  messages.connectStep,
                  messages.marketsStep,
                  messages.projectStep,
                ];
                const active = step === item;
                const complete = ["details", "connect", "markets", "project"].indexOf(step) > index;
                return (
                  <li
                    key={item}
                    aria-current={active ? "step" : undefined}
                    data-state={complete ? "complete" : active ? "current" : "upcoming"}
                    className={cn(
                      "flex items-center gap-2 border-b-2 pb-2 text-xs font-medium transition-colors",
                      complete && "border-primary-border text-primary",
                      active && "border-primary text-foreground",
                      !active && !complete && "border-border text-muted-foreground",
                    )}
                  >
                    <span
                      className={cn(
                        "flex size-7 shrink-0 items-center justify-center rounded-full border text-2xs font-semibold",
                        complete && "border-primary bg-primary-solid text-primary-foreground",
                        active && "border-primary bg-primary-muted text-primary",
                        !active &&
                          !complete &&
                          "border-border bg-muted-faint text-muted-foreground",
                      )}
                    >
                      {complete ? <CheckCircleIcon /> : index + 1}
                    </span>
                    <Text tagName="span" lineClamp={1} size="inherit">
                      {intl.formatMessage(labels[index]!)}
                    </Text>
                    {active ? (
                      <VisuallyHidden>{intl.formatMessage(messages.currentStep)}</VisuallyHidden>
                    ) : null}
                    {complete ? (
                      <VisuallyHidden>{intl.formatMessage(messages.completedStep)}</VisuallyHidden>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          )}
          {error ? (
            <Alert variant="destructive">
              <InfoIcon />
              <AlertTitle>{intl.formatMessage(messages.errorTitle)}</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}
          {step === "details" ? (
            <>
              <Field invalid={Boolean(error)}>
                <FieldLabel htmlFor={domainId}>
                  {intl.formatMessage(messages.domainLabel)}
                </FieldLabel>
                <Input
                  id={domainId}
                  value={domain}
                  onChange={(event) => {
                    store.setAddDomainKey(event.target.value);
                    store.setAddDomainError(null);
                  }}
                  placeholder={intl.formatMessage(messages.domainPlaceholder)}
                  autoComplete="url"
                  aria-invalid={Boolean(error)}
                />
                <FieldDescription>
                  {intl.formatMessage(messages.domainDescription)}
                </FieldDescription>
                {error ? <FieldError>{error}</FieldError> : null}
              </Field>
              <DialogFooter>
                <Button
                  type="submit"
                  pending={pending}
                  pendingLabel={intl.formatMessage(messages.preparing)}
                  disabled={!domain.trim()}
                >
                  {intl.formatMessage(messages.continue)}
                  <ArrowRightIcon data-icon="inline-end" />
                </Button>
              </DialogFooter>
            </>
          ) : null}
          {step === "connect" && linkedDomain && record ? (
            <>
              <Row spacing="2u" alignX="spaceBetween" alignY="center" width="auto">
                <Box>
                  <Title tagName="h3" size="xxsmall">
                    {intl.formatMessage(messages.verifyDomain, { domain: linkedDomain.domainKey })}
                  </Title>
                  <Text size="small" tone="subtle">
                    {intl.formatMessage(messages.verifyDescription)}
                  </Text>
                </Box>
                <Badge variant="secondary">{intl.formatMessage(messages.pending)}</Badge>
              </Row>
              <FieldSet density="compact">
                <FieldLegend variant="label">
                  {intl.formatMessage(messages.verificationMethod)}
                </FieldLegend>
                <Grid columns={{ small: 3, base: 1 }} spacing="1u">
                  {(
                    [
                      ["dns_txt", messages.dnsTxt, messages.dnsTxtDescription, true],
                      ["html_file", messages.htmlFile, messages.htmlFileDescription, false],
                      ["meta_tag", messages.metaTag, messages.metaTagDescription, false],
                    ] as const
                  ).map(([value, label, description, recommended]) => (
                    <Button
                      key={value}
                      type="button"
                      variant={method === value ? "default" : "outline"}
                      aria-pressed={method === value}
                      align="start"
                      className="h-auto min-h-16 whitespace-normal py-2"
                      onClick={() => {
                        store.setAddDomainMethod(value);
                        store.setAddDomainError(null);
                      }}
                    >
                      <Box tagName="span" display="grid" spacing="0.25u">
                        <Row tagName="span" spacing="1u" alignY="center" width="auto">
                          <Text tagName="span" size="inherit">
                            {intl.formatMessage(label)}
                          </Text>
                          {recommended ? (
                            <Badge variant="secondary" size="sm">
                              {intl.formatMessage(messages.recommended)}
                            </Badge>
                          ) : null}
                        </Row>
                        <span className="text-xs font-normal opacity-75">
                          {intl.formatMessage(description)}
                        </span>
                      </Box>
                    </Button>
                  ))}
                </Grid>
              </FieldSet>
              {method === "dns_txt" ? (
                <dl className="grid gap-4 rounded-xl border border-border bg-muted-faint p-4 text-sm">
                  <div className="grid gap-1 sm:grid-cols-[5rem_1fr]">
                    <dt className="text-muted-foreground">{intl.formatMessage(messages.host)}</dt>
                    <dd className="font-mono">{record.host}</dd>
                  </div>
                  <div className="grid gap-1 sm:grid-cols-[5rem_1fr]">
                    <dt className="text-muted-foreground">{intl.formatMessage(messages.type)}</dt>
                    <dd className="font-mono">TXT</dd>
                  </div>
                  <div className="grid gap-1 sm:grid-cols-[5rem_1fr] sm:items-center">
                    <dt className="text-muted-foreground">{intl.formatMessage(messages.value)}</dt>
                    <dd className="flex min-w-0 items-center gap-2">
                      <code className="truncate font-mono">{record.value}</code>
                      <CopyButton
                        value={linkedDomain.challenges.dnsTxt.value}
                        label={intl.formatMessage(messages.copyTxt)}
                        variant="outline"
                      />
                    </dd>
                  </div>
                </dl>
              ) : method === "html_file" ? (
                <dl className="grid gap-4 rounded-xl border border-border bg-muted-faint p-4 text-sm">
                  <div className="grid gap-1 sm:grid-cols-[5rem_1fr]">
                    <dt className="text-muted-foreground">{intl.formatMessage(messages.path)}</dt>
                    <dd className="font-mono">{linkedDomain.challenges.htmlFile.path}</dd>
                  </div>
                  <div className="grid gap-1 sm:grid-cols-[5rem_1fr] sm:items-center">
                    <dt className="text-muted-foreground">
                      {intl.formatMessage(messages.contents)}
                    </dt>
                    <dd className="flex min-w-0 items-center gap-2">
                      <code className="truncate font-mono">
                        {linkedDomain.challenges.htmlFile.body}
                      </code>
                      <CopyButton
                        value={linkedDomain.challenges.htmlFile.body}
                        label={intl.formatMessage(messages.copyFile)}
                        variant="outline"
                      />
                    </dd>
                  </div>
                </dl>
              ) : (
                <Box
                  display="grid"
                  spacing="1u"
                  borderRadius="panel"
                  border="standard"
                  background="faint"
                  padding="2u"
                  textSize="small"
                >
                  <Text size="inherit">{intl.formatMessage(messages.metaInstruction)}</Text>
                  <Box
                    display="flex"
                    minWidth="0"
                    alignY="center"
                    spacing="1u"
                    borderRadius="standard"
                    background="canvas"
                    padding="1u"
                  >
                    <code className="min-w-0 flex-1 truncate font-mono">
                      {linkedDomain.challenges.metaTag.html}
                    </code>
                    <CopyButton
                      value={linkedDomain.challenges.metaTag.html}
                      label={intl.formatMessage(messages.copyMeta)}
                      variant="outline"
                    />
                  </Box>
                </Box>
              )}
              <Text role="status" size="small" tone="subtle">
                {method === "dns_txt"
                  ? intl.formatMessage(messages.dnsPropagation)
                  : method === "html_file"
                    ? intl.formatMessage(messages.fileReachable)
                    : intl.formatMessage(messages.homepageReachable)}
              </Text>
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => store.setAddDomainStep("details")}
                >
                  <ArrowLeftIcon data-icon="inline-start" />
                  {intl.formatMessage(messages.back)}
                </Button>
                <Button
                  type="button"
                  pending={pending}
                  pendingLabel={intl.formatMessage(messages.findingMarkets)}
                  onClick={() => void loadRecommendations()}
                >
                  {intl.formatMessage(messages.continue)}
                  <ArrowRightIcon data-icon="inline-end" />
                </Button>
              </DialogFooter>
            </>
          ) : null}
          {step === "markets" ? (
            <>
              {mode === "edit" ? (
                <Text size="small" tone="subtle">
                  {intl.formatMessage(messages.editLocalesHelp, { domain })}
                </Text>
              ) : (
                <Box>
                  <Title tagName="h3" size="xxsmall">
                    {intl.formatMessage(messages.marketsTitle)}
                  </Title>
                  <Text size="small" tone="subtle">
                    {intl.formatMessage(messages.marketsDescription, { domain })}
                  </Text>
                  <Text size="xsmall" tone="subtle">
                    {intl.formatMessage(messages.dataForSeo)}
                  </Text>
                </Box>
              )}
              {pending && !recommendations.length ? (
                <Text role="status" size="small" tone="subtle">
                  {intl.formatMessage(messages.findingMarkets)}
                </Text>
              ) : recommendations.length ? (
                <Box display="grid" spacing="1.5u">
                  {recommendations.map((market) =>
                    (() => {
                      const tier = getMarketTier(market);
                      const selected = selectedMarketIds.includes(market.marketId);
                      const tierLabel =
                        tier === "strong"
                          ? intl.formatMessage(messages.strongSignal)
                          : tier === "emerging"
                            ? intl.formatMessage(messages.emergingSignal)
                            : intl.formatMessage(messages.newOpportunity);
                      return (
                        <label
                          key={market.marketId}
                          className={cn(
                            "flex items-start gap-3 rounded-lg border border-s-4 p-3 transition-colors",
                            selected
                              ? "border-border bg-muted text-foreground"
                              : "border-border bg-background",
                            tier === "strong" && "border-s-success",
                            tier === "emerging" && "border-s-warning",
                            tier === "discovery" && "border-s-neutral-border",
                          )}
                        >
                          <Checkbox
                            checked={selectedMarketIds.includes(market.marketId)}
                            disabled={
                              !selected && selectedMarketIds.length >= MAX_MARKET_SELECTIONS
                            }
                            onCheckedChange={(checked) =>
                              store.toggleAddDomainMarket(market.marketId, checked === true)
                            }
                          />
                          <Box tagName="span" display="grid" spacing="0.5u" textSize="small">
                            <Row
                              tagName="span"
                              spacing="1.5u"
                              alignX="spaceBetween"
                              alignY="center"
                              textWeight="medium"
                            >
                              <Text tagName="span" size="inherit">
                                {DOMAIN_RESEARCH_MARKETS.find((item) => item.id === market.marketId)
                                  ?.label ?? market.marketId.replaceAll("-", " ")}
                              </Text>
                              <Text tagName="span" size="xsmall" weight="medium" tone="subtle">
                                {tierLabel}
                              </Text>
                            </Row>
                            <Text tagName="span" tone="subtle" size="inherit">
                              {intl.formatMessage(messages.rankingKeywords, {
                                count: market.organicCount,
                              })}
                              {" · "}
                              {intl.formatMessage(messages.estimatedVisits, {
                                count: Math.round(market.organicEtv),
                              })}
                              {" · "}
                              {intl.formatMessage(messages.topTen, { count: market.top10Count })}
                            </Text>
                          </Box>
                        </label>
                      );
                    })(),
                  )}
                </Box>
              ) : (
                <Text size="small" tone="subtle">
                  {intl.formatMessage(messages.noRecommendations)}
                </Text>
              )}
              {selectedMarketIds.length >= MAX_MARKET_SELECTIONS ? (
                <Text role="status" size="small" tone="subtle">
                  {intl.formatMessage(messages.marketSelectionLimit)}
                </Text>
              ) : null}
              {selectedMarketIds.length === 0 && !allowsEmptyMarkets ? (
                <Text role="alert" size="small" tone="critical">
                  {intl.formatMessage(messages.marketSelectionRequired)}
                </Text>
              ) : null}
              <DialogFooter>
                {mode === "edit" ? (
                  <>
                    <Button type="button" variant="outline" onClick={close}>
                      {intl.formatMessage(messages.cancel)}
                    </Button>
                    <Button
                      type="button"
                      pending={pending}
                      pendingLabel={intl.formatMessage(messages.finishing)}
                      disabled={selectedMarketIds.length === 0 && !allowsEmptyMarkets}
                      onClick={() => void saveMarkets()}
                    >
                      <CheckIcon data-icon="inline-start" />
                      {intl.formatMessage(messages.saveSelectedMarkets)}
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => store.setAddDomainStep("connect")}
                    >
                      <ArrowLeftIcon data-icon="inline-start" />
                      {intl.formatMessage(messages.back)}
                    </Button>
                    <Button
                      type="button"
                      disabled={pending || (selectedMarketIds.length === 0 && !allowsEmptyMarkets)}
                      onClick={() => store.setAddDomainStep("project")}
                    >
                      {intl.formatMessage(messages.continueToProject)}
                      <ArrowRightIcon data-icon="inline-end" />
                    </Button>
                  </>
                )}
              </DialogFooter>
            </>
          ) : null}
          {step === "project" && mode !== "edit" ? (
            <>
              <Box>
                <Title tagName="h3" size="xxsmall">
                  {intl.formatMessage(messages.projectTitle)}
                </Title>
                <Text size="small" tone="subtle">
                  {intl.formatMessage(messages.projectDescription, { domain })}
                </Text>
              </Box>
              <FieldSet density="compact">
                <FieldLegend variant="label">
                  {intl.formatMessage(messages.projectAttachment)}
                </FieldLegend>
                <Text size="small" tone="subtle">
                  {intl.formatMessage(messages.lastStep)}
                </Text>
                <Row spacing="1u" wrap="wrap" constrainChildren={false} width="auto">
                  <Button
                    type="button"
                    variant={projectMode === "create" ? "default" : "outline"}
                    aria-pressed={projectMode === "create"}
                    align="start"
                    className="h-auto min-h-16 flex-1 whitespace-normal py-3 sm:min-w-44"
                    onClick={() => {
                      store.setAddDomainProjectMode("create");
                      store.setAddDomainError(null);
                    }}
                  >
                    <Box tagName="span" display="grid" spacing="0.25u">
                      <Text tagName="span" size="inherit">
                        {intl.formatMessage(messages.createProject)}
                      </Text>
                      <span className="text-xs font-normal opacity-75">
                        {intl.formatMessage(messages.namedAfterDomain)}
                      </span>
                    </Box>
                  </Button>
                  <Button
                    type="button"
                    variant={projectMode === "existing" ? "default" : "outline"}
                    disabled={projectsLoading || projects.length === 0}
                    aria-pressed={projectMode === "existing"}
                    align="start"
                    className="h-auto min-h-16 flex-1 whitespace-normal py-3 sm:min-w-44"
                    onClick={() => {
                      store.setAddDomainProjectMode("existing");
                      store.setAddDomainError(null);
                    }}
                  >
                    <Box tagName="span" display="grid" spacing="0.25u">
                      <Text tagName="span" size="inherit">
                        {intl.formatMessage(messages.existingProject)}
                      </Text>
                      <span className="text-xs font-normal opacity-75">
                        {projectsLoading
                          ? intl.formatMessage(messages.loadingProjects)
                          : projects.length
                            ? intl.formatMessage(messages.availableProjects, {
                                count: projects.length,
                              })
                            : intl.formatMessage(messages.noProjects)}
                      </span>
                    </Box>
                  </Button>
                  <Button
                    type="button"
                    variant={projectMode === "unassigned" ? "default" : "outline"}
                    aria-pressed={projectMode === "unassigned"}
                    align="start"
                    className="h-auto min-h-16 flex-1 whitespace-normal py-3 sm:min-w-44"
                    onClick={() => {
                      store.setAddDomainProjectMode("unassigned");
                      store.setAddDomainError(null);
                    }}
                  >
                    <Box tagName="span" display="grid" spacing="0.25u">
                      <Text tagName="span" size="inherit">
                        {intl.formatMessage(messages.leaveUnassigned)}
                      </Text>
                      <span className="text-xs font-normal opacity-75">
                        {intl.formatMessage(messages.assignLater)}
                      </span>
                    </Box>
                  </Button>
                </Row>
                {projectMode === "existing" ? (
                  <Field invalid={Boolean(error)}>
                    <FieldLabel htmlFor={`${domainId}-project`}>
                      {intl.formatMessage(messages.existingProject)}
                    </FieldLabel>
                    <select
                      id={`${domainId}-project`}
                      className="h-9 rounded-md border border-input bg-transparent px-3 text-sm"
                      value={projectId}
                      onChange={(event) => {
                        store.setAddDomainProjectId(event.target.value);
                        store.setAddDomainError(null);
                      }}
                    >
                      <option value="">{intl.formatMessage(messages.selectExisting)}</option>
                      {projects.map((project) => (
                        <option key={project.id} value={project.id}>
                          {project.name}
                        </option>
                      ))}
                    </select>
                    {error ? <FieldError>{error}</FieldError> : null}
                  </Field>
                ) : null}
              </FieldSet>
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => store.setAddDomainStep("markets")}
                >
                  <ArrowLeftIcon data-icon="inline-start" />
                  {intl.formatMessage(messages.back)}
                </Button>
                <Button
                  type="button"
                  pending={pending}
                  pendingLabel={intl.formatMessage(messages.finishing)}
                  disabled={selectedMarketIds.length === 0 && !allowsEmptyMarkets}
                  onClick={() => void saveMarkets()}
                >
                  <CheckIcon data-icon="inline-start" />
                  {intl.formatMessage(messages.addSelectedMarkets)}
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </form>
      </DialogContent>
    </Dialog>
  );
});
