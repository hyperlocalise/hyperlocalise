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
import { useEffect, useLayoutEffect, useState, type ComponentType, type ReactNode } from "react";
import {
  CellSignalFullIcon,
  CellSignalLowIcon,
  CellSignalMediumIcon,
  CheckIcon,
  CodeIcon,
  FileCodeIcon,
  HardDrivesIcon,
  MinusCircleIcon,
  PlusIcon,
} from "@phosphor-icons/react";
import { observer } from "mobx-react-lite";
import { useIntl } from "react-intl";

import { BackIcon, ForwardIcon } from "@/components/ui/app-icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyField } from "@/components/ui/copy-button";
import { Estimate, roundEstimate } from "@/components/ui/estimate";
import { FailureNotice } from "@/components/ui/failure-notice";
import { FormDialog, FormDialogName, FormDialogSteps } from "@/components/ui/form-dialog";
import { LanguageFlag } from "@/components/ui/language";
import { OptionRow, OptionSelect } from "@/components/ui/option-row";
import { PickList, PickRow } from "@/components/ui/pick-row";
import { PropertyMenu } from "@/components/ui/property-menu";
import { SearchField } from "@/components/ui/search-field";
import type { SemanticIntent } from "@/components/ui/semantic-intent";
import { Text, Title } from "@/components/ui/typography";
import {
  resolveProjectIcon,
  type ProjectIcon,
} from "@/packages/projects/choosing-project-icons/project-icon";
import { ProjectIconTile } from "@/packages/projects/choosing-project-icons/project-icon-tile";

import {
  AddDomainController,
  supportedMarketRecommendations,
  type AddDomainPorts,
} from "./store/add-domain-controller";
import { AddDomainStore, type AddDomainStep } from "./store/add-domain-store";

import { addDomainDialogMessages as messages } from "./add-domain-dialog.messages";
import type {
  AddDomainApi,
  DomainMarket,
  LinkedDomain,
  MarketRecommendation,
} from "./linked-domain";

type Project = { id: string; name: string; icon?: ProjectIcon | null };
type MarketTier = "strong" | "emerging" | "discovery";

const MARKET_TIERS = {
  strong: { icon: CellSignalFullIcon, intent: "success", label: messages.strongSignal },
  emerging: { icon: CellSignalMediumIcon, intent: "info", label: messages.emergingSignal },
  discovery: { icon: CellSignalLowIcon, intent: "neutral", label: messages.newOpportunity },
} as const satisfies Record<
  MarketTier,
  { icon: ComponentType; intent: SemanticIntent; label: object }
>;

function hasSignal(market: MarketRecommendation) {
  return market.organicCount > 0 || market.organicEtv > 0 || market.hasOrganicVisibility;
}

function marketTier(market: MarketRecommendation): MarketTier {
  if (market.top10Count >= 10) return "strong";
  return hasSignal(market) ? "emerging" : "discovery";
}

const MAX_MARKET_SELECTIONS = 16;

/** Links a domain in three steps, or changes only its markets when `mode` is `edit`. */
export const AddDomainDialog = observer(function AddDomainDialog({
  open,
  onOpenChange,
  api,
  markets,
  initialDomainSlug,
  mode = "create",
  initialStep = "details",
  initialLinkedDomain,
  initialRecommendations = [],
  initialSelectedMarketIds = [],
  existingDomains = [],
  projects = [],
  projectsLoading = false,
  projectsFailed = false,
  onComplete,
  onVerified,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  api: AddDomainApi;
  /** Every market that research can cover. */
  markets: readonly DomainMarket[];
  initialDomainSlug?: string;
  mode?: "create" | "edit";
  initialStep?: AddDomainStep;
  initialLinkedDomain?: LinkedDomain;
  initialRecommendations?: MarketRecommendation[];
  initialSelectedMarketIds?: string[];
  existingDomains?: { domainKey: string; status: string }[];
  projects?: Project[];
  projectsLoading?: boolean;
  projectsFailed?: boolean;
  onComplete?: (domain: LinkedDomain) => void;
  onVerified?: (domain: LinkedDomain) => void;
}) {
  const intl = useIntl();
  const ports: AddDomainPorts = {
    api,
    markets,
    isVerifiedAlready: (key) =>
      existingDomains.some((item) => item.domainKey === key && item.status === "verified"),
    onVerified: (verified) => {
      onVerified?.(verified);
      onOpenChange(false);
    },
    onComplete: (completed) => {
      onComplete?.(completed);
      onOpenChange(false);
    },
  };
  const [store] = useState(() => new AddDomainStore());
  const [controller] = useState(() => new AddDomainController(store, ports));
  const [marketSearch, setMarketSearch] = useState("");
  useEffect(() => {
    controller.configure(ports);
  });

  const { step, domain, selectedMarketIds, isPending: pending, error } = store;
  const isEditing = mode === "edit";

  useLayoutEffect(() => {
    if (!open) return;
    setMarketSearch("");
    store.start({
      step: initialStep,
      claimDomainSlug: initialDomainSlug,
      linkedDomain: initialLinkedDomain,
      recommendations:
        initialRecommendations.length || !isEditing
          ? initialRecommendations
          : supportedMarketRecommendations(markets),
      selectedMarketIds:
        initialSelectedMarketIds.length || !initialLinkedDomain
          ? initialSelectedMarketIds
          : initialLinkedDomain.marketIds,
    });
    if (!isEditing && initialDomainSlug) {
      void controller.claim();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fills the form once, when the dialog opens
  }, [open]);

  // What is wrong with an answer shows at the answer. The rest is a request that failed.
  const isDomainError = error?.code === "invalidDomain" || error?.code === "duplicateDomain";
  const isMarketError = error?.code === "marketSelectionRequired";
  const errorText = error ? intl.formatMessage(messages[error.code], { domain }) : undefined;
  const failure =
    error && errorText && !isDomainError && !isMarketError ? (
      <FailureNotice title={errorText} reason={error.reason} />
    ) : null;

  const steps: Record<
    AddDomainStep,
    {
      submitLabel: string;
      submitIcon: ReactNode;
      note?: string;
      submit: () => void;
      back?: AddDomainStep;
    }
  > = {
    details: {
      submitLabel: intl.formatMessage(messages.continue),
      submitIcon: <ForwardIcon />,
      note: pending ? intl.formatMessage(messages.preparing) : undefined,
      submit: () => void controller.claim(),
    },
    connect: {
      submitLabel: intl.formatMessage(messages.continue),
      submitIcon: <ForwardIcon />,
      note: intl.formatMessage(pending ? messages.findingMarkets : messages.checkedLater),
      submit: () => void controller.recommendMarkets(),
      back: "details",
    },
    markets: {
      submitLabel: intl.formatMessage(
        isEditing ? messages.saveSelectedMarkets : messages.addDomain,
      ),
      submitIcon: <CheckIcon />,
      note:
        selectedMarketIds.length >= MAX_MARKET_SELECTIONS
          ? intl.formatMessage(messages.marketLimitReached, { max: MAX_MARKET_SELECTIONS })
          : store.needsMarket
            ? intl.formatMessage(messages.marketNeeded)
            : intl.formatMessage(messages.marketCount, { count: selectedMarketIds.length }),
      submit: () => void (isEditing ? controller.saveMarkets() : controller.link()),
      back: isEditing ? undefined : "connect",
    },
  };
  const { submitLabel, submitIcon, note, submit, back } = steps[step];

  return (
    <FormDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (nextOpen || !pending) onOpenChange(nextOpen);
      }}
      title={intl.formatMessage(isEditing ? messages.editLocalesTitle : messages.title)}
      description={
        isEditing
          ? intl.formatMessage(messages.editLocalesHelp, { domain })
          : intl.formatMessage(messages.description)
      }
      showDescription={isEditing}
      top={
        <>
          {isEditing ? null : (
            <FormDialogSteps
              label={intl.formatMessage(messages.title)}
              current={step}
              steps={[
                { id: "details", label: intl.formatMessage(messages.detailsStep) },
                { id: "connect", label: intl.formatMessage(messages.connectStep) },
                { id: "markets", label: intl.formatMessage(messages.marketsStep) },
              ]}
            />
          )}
          {step === "markets" ? (
            <SearchField
              label={intl.formatMessage(messages.searchMarkets)}
              placeholder={intl.formatMessage(messages.searchMarkets)}
              value={marketSearch}
              onValueChange={setMarketSearch}
            />
          ) : null}
        </>
      }
      errors={[isMarketError ? errorText : undefined]}
      failure={failure}
      properties={
        step === "markets" && !isEditing ? (
          <DomainProjectMenu
            store={store}
            projects={projects}
            loading={projectsLoading}
            failed={projectsFailed}
          />
        ) : null
      }
      note={note}
      otherAction={
        back ? (
          <Button type="button" variant="ghost" disabled={pending} onClick={() => store.goTo(back)}>
            <BackIcon data-icon="inline-start" />
            {intl.formatMessage(messages.back)}
          </Button>
        ) : null
      }
      submitIcon={submitIcon}
      submitLabel={submitLabel}
      pending={pending}
      onSubmit={submit}
    >
      {step === "details" ? (
        <>
          <FormDialogName
            label={intl.formatMessage(messages.domainLabel)}
            placeholder={intl.formatMessage(messages.domainPlaceholder)}
            value={domain}
            onValueChange={(next) => store.setDomain(next)}
            required={
              store.claimDomainSlug ? undefined : intl.formatMessage(messages.domainRequired)
            }
            error={isDomainError ? errorText : undefined}
            disabled={pending}
          />
          <Text size="small" tone="subtle">
            {intl.formatMessage(messages.domainDescription)}
          </Text>
        </>
      ) : step === "connect" ? (
        <VerifyDomain store={store} />
      ) : (
        <MarketList store={store} markets={markets} search={marketSearch} />
      )}
    </FormDialog>
  );
});

/** How to prove who owns the domain, and what to publish for it. */
const VerifyDomain = observer(function VerifyDomain({ store }: { store: AddDomainStore }) {
  const intl = useIntl();
  const { linkedDomain, method } = store;
  if (!linkedDomain) return null;
  const { dnsTxt, htmlFile, metaTag } = linkedDomain.challenges;
  const published = {
    dns_txt: {
      help: messages.dnsPropagation,
      values: [
        { label: messages.host, value: dnsTxt.host },
        { label: messages.type, value: "TXT" },
        { label: messages.value, value: dnsTxt.value },
      ],
    },
    html_file: {
      help: messages.fileReachable,
      values: [
        { label: messages.path, value: htmlFile.path },
        { label: messages.contents, value: htmlFile.body },
      ],
    },
    meta_tag: {
      help: messages.metaInstruction,
      values: [{ label: messages.metaTag, value: metaTag.html }],
    },
  }[method];

  return (
    <>
      <Title tagName="h3" typographyRole="group-title">
        {intl.formatMessage(messages.verifyDomain, { domain: linkedDomain.domainKey })}
      </Title>
      <OptionRow
        label={intl.formatMessage(messages.verificationMethod)}
        help={intl.formatMessage(published.help)}
      >
        <OptionSelect
          label={intl.formatMessage(messages.verificationMethod)}
          value={method}
          onValueChange={(next) => store.setMethod(next)}
          options={[
            {
              value: "dns_txt",
              icon: <HardDrivesIcon />,
              label: intl.formatMessage(messages.dnsTxt),
              description: intl.formatMessage(messages.dnsTxtDescription),
            },
            {
              value: "html_file",
              icon: <FileCodeIcon />,
              label: intl.formatMessage(messages.htmlFile),
              description: intl.formatMessage(messages.htmlFileDescription),
            },
            {
              value: "meta_tag",
              icon: <CodeIcon />,
              label: intl.formatMessage(messages.metaTag),
              description: intl.formatMessage(messages.metaTagDescription),
            },
          ]}
        />
      </OptionRow>
      {published.values.map(({ label, value }) => (
        <CopyField key={label.id} label={intl.formatMessage(label)} value={value} />
      ))}
    </>
  );
});

/** Every market to research, those where the domain is found already first. */
const MarketList = observer(function MarketList({
  store,
  markets,
  search,
}: {
  store: AddDomainStore;
  markets: readonly DomainMarket[];
  search: string;
}) {
  const intl = useIntl();
  const { recommendations, selectedMarketIds } = store;
  // Without any numbers, "New opportunity" on every row would say nothing.
  const hasNumbers = recommendations.some(hasSignal);
  const query = search.trim().toLocaleLowerCase(intl.locale);
  const rows = recommendations
    .flatMap((recommendation) => {
      const market = markets.find(({ id }) => id === recommendation.marketId);
      return market ? [{ ...recommendation, market }] : [];
    })
    .filter(({ market }) => market.label.toLocaleLowerCase(intl.locale).includes(query))
    .toSorted((a, b) => b.organicCount - a.organicCount);

  if (rows.length === 0) {
    return (
      <Text size="small" tone="subtle">
        {intl.formatMessage(messages.noMarketFound, { search: search.trim() })}
      </Text>
    );
  }
  return (
    <PickList label={intl.formatMessage(messages.marketsStep)}>
      {rows.map(({ market, ...numbers }) => {
        const checked = selectedMarketIds.includes(market.id);
        const tier = MARKET_TIERS[marketTier(numbers)];
        return (
          <PickRow
            key={market.id}
            checked={checked}
            disabled={!checked && selectedMarketIds.length >= MAX_MARKET_SELECTIONS}
            onCheckedChange={(next) => store.toggleMarket(market.id, next)}
            leading={<LanguageFlag locale={market.locale} />}
            title={market.label}
            detail={
              hasSignal(numbers)
                ? intl.formatList(
                    [
                      intl.formatMessage(messages.rankingKeywords, { count: numbers.organicCount }),
                      intl.formatMessage(messages.estimatedVisits, {
                        count: roundEstimate(numbers.organicEtv),
                        visits: <Estimate key="visits" value={numbers.organicEtv} />,
                      }),
                      intl.formatMessage(messages.topTen, { count: numbers.top10Count }),
                    ],
                    { type: "unit" },
                  )
                : null
            }
            trailing={
              hasNumbers ? (
                <Badge intent={tier.intent} appearance="muted">
                  <tier.icon />
                  {intl.formatMessage(tier.label)}
                </Badge>
              ) : null
            }
          />
        );
      })}
    </PickList>
  );
});

/** The project that the domain goes to. */
const DomainProjectMenu = observer(function DomainProjectMenu({
  store,
  projects,
  loading,
  failed,
}: {
  store: AddDomainStore;
  projects: readonly Project[];
  loading: boolean;
  failed: boolean;
}) {
  const intl = useIntl();
  const { projectMode, projectId, domain } = store;
  const chosen = projectMode === "existing" ? projects.find(({ id }) => id === projectId) : null;
  const projectTile = ({ id, icon }: Project) => (
    <ProjectIconTile icon={resolveProjectIcon(icon, id)} size="2xs" />
  );

  return (
    <PropertyMenu
      name={intl.formatMessage(messages.project)}
      icon={
        chosen ? projectTile(chosen) : projectMode === "create" ? <PlusIcon /> : <MinusCircleIcon />
      }
      value={
        chosen?.name ??
        (projectMode === "create"
          ? intl.formatMessage(messages.newProject, { name: domain })
          : intl.formatMessage(messages.leaveUnassigned))
      }
      searchPlaceholder={intl.formatMessage(messages.selectExisting)}
      loading={loading}
      error={failed ? intl.formatMessage(messages.projectsFailed) : null}
      groups={[
        {
          id: "without",
          options: [
            {
              value: "create",
              label: intl.formatMessage(messages.createProject),
              description: intl.formatMessage(messages.namedAfterDomain),
              icon: <PlusIcon />,
              checked: projectMode === "create",
              onSelect: () => store.setProject("create"),
            },
            {
              value: "unassigned",
              label: intl.formatMessage(messages.leaveUnassigned),
              description: intl.formatMessage(messages.assignLater),
              icon: <MinusCircleIcon />,
              checked: projectMode === "unassigned",
              onSelect: () => store.setProject("unassigned"),
            },
          ],
        },
        {
          id: "projects",
          heading: intl.formatMessage(messages.existingProject),
          options: projects.map((project) => ({
            value: project.id,
            label: project.name,
            icon: projectTile(project),
            checked: project.id === chosen?.id,
            onSelect: () => store.setProject("existing", project.id),
          })),
        },
      ]}
    />
  );
});
