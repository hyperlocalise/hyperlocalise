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
import { Badge } from "@/components/ui/badge";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeftIcon, BookOpenTextIcon, XIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text, Title } from "@/components/ui/typography";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { contentEditorIntelligencePanelMessages } from "@/components/content-editor/shared/content-editor.messages";
import { emptyStateSourceLabel } from "@/components/content-editor/shared/empty-state-source-label";
import type { ContentEditorSegmentIntelligence } from "@/components/content-editor/shared/types";
import { DEFAULT_WORKSPACE_TEAM_SLUG } from "@/lib/teams/default-workspace-team-constants";

import { ContentEditorAddToGlossary } from "./content-editor-add-to-glossary";
import { ContentEditorGlossaryConceptCard } from "./content-editor-glossary-concept-card";
import {
  CAT_GLOSSARY_GUIDANCE_OPEN_EVENT,
  EMPTY_CAT_GLOSSARY_GUIDANCE_STATUS,
  setCatGlossaryGuidanceStatus,
} from "./content-editor-glossary-guidance-event";
import { normalizedCatGlossaryTermStatus } from "./content-editor-glossary-term-status";
import { isCatGlossaryConceptVisibleForTargetLocale } from "./content-editor-glossary-utils";
import {
  collectVisibleCatGlossaryConcepts,
  filterCatTeamGlossariesForTeam,
  groupCatGlossaryConceptsByTeam,
  resolveCatContributorTeams,
  type ContentEditorContributorTeam,
  type ContentEditorTeamGlossaryOption,
} from "./content-editor-team-glossary";

const EMPTY_CONTRIBUTOR_TEAMS: ContentEditorContributorTeam[] = [];
const EMPTY_TEAM_GLOSSARIES: ContentEditorTeamGlossaryOption[] = [];
const GLOSSARY_SKELETON_CARD_COUNT = 2;

function GlossaryGuidanceEmptyState({ sourceText }: { sourceText: string }) {
  const source = emptyStateSourceLabel(sourceText);

  return (
    <>
      <p className="mt-3 text-base font-medium text-foreground">
        {source ? (
          <FormattedMessage
            {...contentEditorIntelligencePanelMessages.glossaryGuidanceEmptyTitle}
            values={{ source }}
          />
        ) : (
          <FormattedMessage
            {...contentEditorIntelligencePanelMessages.glossaryGuidanceEmptyTitleUnnamed}
          />
        )}
      </p>
      <p className="mt-1 max-w-sm text-sm text-muted-foreground">
        {source ? (
          <FormattedMessage
            {...contentEditorIntelligencePanelMessages.glossaryGuidanceEmptyDescription}
            values={{ source }}
          />
        ) : (
          <FormattedMessage
            {...contentEditorIntelligencePanelMessages.glossaryGuidanceEmptyDescriptionUnnamed}
          />
        )}
      </p>
    </>
  );
}

function GlossaryGuidanceSkeleton() {
  const intl = useIntl();

  return (
    <Rows
      role="status"
      aria-label={intl.formatMessage(
        contentEditorIntelligencePanelMessages.glossaryGuidanceLoading,
      )}
      spacing="1.5u"
    >
      {Array.from({ length: GLOSSARY_SKELETON_CARD_COUNT }, (_, index) => (
        <div key={index} className="space-y-3 rounded-xl border border-border p-3.5">
          <Row spacing="1u" alignY="center">
            <Skeleton shape="round" height={4} width={28} />
            <Skeleton shape="round" height={4} width={16} />
          </Row>
          <Skeleton shape="round" height={4} width="full" />
          <Skeleton shape="round" height={4} width="8/12" />
        </div>
      ))}
    </Rows>
  );
}

/**
 * Glossary guidance for the current segment. The floating variant owns the panel the app shell
 * footer opens and publishes the match status shown there, independent of which details tab is
 * visible. The docked variant fills a workspace panel, is always open, and leaves the footer to
 * the floating one.
 */
export function ContentEditorGlossaryGuidance({
  intelligence,
  isLoading = false,
  segmentId,
  sourceText = "",
  targetText = "",
  sourceLocale,
  targetLocale,
  organizationSlug,
  projectId,
  contributorTeams = EMPTY_CONTRIBUTOR_TEAMS,
  projectTeamId,
  teamGlossaries = EMPTY_TEAM_GLOSSARIES,
  canContributeTeamGlossary = false,
  teamName,
  projectTeamSlug,
  canEditTranslations = true,
  isTranslationLocked = false,
  onGlossaryTermAdded,
  variant = "floating",
}: {
  intelligence: ContentEditorSegmentIntelligence | null;
  isLoading?: boolean;
  segmentId?: string;
  sourceText?: string;
  targetText?: string;
  sourceLocale?: string;
  targetLocale?: string;
  organizationSlug?: string;
  projectId?: string;
  contributorTeams?: ContentEditorContributorTeam[];
  projectTeamId?: string;
  teamGlossaries?: ContentEditorTeamGlossaryOption[];
  canContributeTeamGlossary?: boolean;
  teamName?: string;
  projectTeamSlug?: string;
  canEditTranslations?: boolean;
  isTranslationLocked?: boolean;
  onGlossaryTermAdded?: () => void;
  variant?: "floating" | "docked";
}) {
  const intl = useIntl();
  const isDocked = variant === "docked";
  const [isOpen, setIsOpen] = useState(false);
  const segmentScopeKey =
    segmentId ?? `${sourceText}\0${targetText}\0${sourceLocale}\0${targetLocale}`;
  const [addingConcept, setAddingConcept] = useState<{
    teamId: string;
    segmentScopeKey: string;
  } | null>(null);
  const addingConceptTeamId =
    addingConcept && addingConcept.segmentScopeKey === segmentScopeKey && !isTranslationLocked
      ? addingConcept.teamId
      : null;
  const [createdTeamGlossaries, setCreatedTeamGlossaries] = useState<
    ContentEditorTeamGlossaryOption[]
  >([]);
  const resolvedTeamGlossaries = useMemo(() => {
    const seen = new Set(teamGlossaries.map((glossary) => glossary.id));
    return [
      ...teamGlossaries,
      ...createdTeamGlossaries.filter((glossary) => !seen.has(glossary.id)),
    ];
  }, [createdTeamGlossaries, teamGlossaries]);
  const resolvedContributorTeams = useMemo(
    () =>
      resolveCatContributorTeams({
        contributorTeams,
        projectTeamId,
        projectTeamName: teamName,
        projectTeamSlug,
      }),
    [contributorTeams, projectTeamId, projectTeamSlug, teamName],
  );
  const teamGlossaryIds = useMemo(
    () => new Set(resolvedTeamGlossaries.map((glossary) => glossary.id)),
    [resolvedTeamGlossaries],
  );
  const glossaryTeamById = useMemo(
    () => new Map(resolvedTeamGlossaries.map((glossary) => [glossary.id, glossary.teamId])),
    [resolvedTeamGlossaries],
  );
  const contributorTeamIds = useMemo(
    () => new Set(resolvedContributorTeams.map((team) => team.id)),
    [resolvedContributorTeams],
  );
  const rawGlossaryConcepts = intelligence?.glossaryConcepts;
  const glossaryConcepts = useMemo(
    // Concept-only guidance. Legacy flat glossaryTerms (no glossaryConcepts) are intentionally
    // not synthesized here; concordance must return concept payloads for the panel to populate.
    () =>
      (rawGlossaryConcepts ?? []).filter((concept) =>
        isCatGlossaryConceptVisibleForTargetLocale(concept, targetLocale),
      ),
    [rawGlossaryConcepts, targetLocale],
  );
  const ungroupedTeamIds = useMemo(
    () =>
      projectTeamId && projectTeamSlug === DEFAULT_WORKSPACE_TEAM_SLUG
        ? new Set([projectTeamId])
        : new Set<string>(),
    [projectTeamId, projectTeamSlug],
  );
  const { orgConceptIds, conceptsByTeamId } = useMemo(
    () =>
      groupCatGlossaryConceptsByTeam({
        concepts: glossaryConcepts,
        teamGlossaryIds,
        glossaryTeamById,
        contributorTeamIds,
        ungroupedTeamIds,
      }),
    [contributorTeamIds, glossaryConcepts, glossaryTeamById, teamGlossaryIds, ungroupedTeamIds],
  );
  const orgGlossaryConcepts = useMemo(
    () => glossaryConcepts.filter((concept) => orgConceptIds.has(concept.id)),
    [glossaryConcepts, orgConceptIds],
  );
  const visibleGlossaryConcepts = useMemo(
    () => collectVisibleCatGlossaryConcepts(orgGlossaryConcepts, conceptsByTeamId),
    [conceptsByTeamId, orgGlossaryConcepts],
  );
  const orderedContributorTeams = useMemo(() => {
    if (!projectTeamId) {
      return resolvedContributorTeams;
    }

    const projectTeamIndex = resolvedContributorTeams.findIndex(
      (team) => team.id === projectTeamId,
    );
    if (projectTeamIndex <= 0) {
      return resolvedContributorTeams;
    }

    const teams = [...resolvedContributorTeams];
    const [projectTeam] = teams.splice(projectTeamIndex, 1);
    return [projectTeam, ...teams];
  }, [projectTeamId, resolvedContributorTeams]);
  const addingConceptTeam = orderedContributorTeams.find((team) => team.id === addingConceptTeamId);
  const glossaryConceptKey = visibleGlossaryConcepts.map((concept) => concept.id).join("\u0000");
  const matchCount = visibleGlossaryConcepts.length;
  const notRecommendedCount = useMemo(
    () =>
      visibleGlossaryConcepts
        .flatMap((concept) => [
          ...concept.sourceTerms,
          ...(concept.translatable === false ? [] : concept.targetTerms),
        ])
        .filter((term) => normalizedCatGlossaryTermStatus(term) === "not_recommended").length,
    [visibleGlossaryConcepts],
  );
  const firstVisibleGlossaryConceptId = visibleGlossaryConcepts[0]?.id;
  const [expandedGlossaryConceptIds, setExpandedGlossaryConceptIds] = useState<Set<string>>(
    () => new Set(firstVisibleGlossaryConceptId ? [firstVisibleGlossaryConceptId] : []),
  );

  useEffect(() => {
    setExpandedGlossaryConceptIds(
      new Set(firstVisibleGlossaryConceptId ? [firstVisibleGlossaryConceptId] : []),
    );
  }, [glossaryConceptKey, firstVisibleGlossaryConceptId]);

  // The footer's match status and its open event belong to the floating panel alone.
  useEffect(() => {
    if (isDocked) {
      return;
    }
    setCatGlossaryGuidanceStatus(
      isLoading
        ? { ...EMPTY_CAT_GLOSSARY_GUIDANCE_STATUS, isLoading: true }
        : { isLoading: false, matchCount, notRecommendedCount },
    );
  }, [isDocked, isLoading, matchCount, notRecommendedCount]);

  useEffect(() => {
    if (isDocked) {
      return;
    }
    return () => {
      setCatGlossaryGuidanceStatus(EMPTY_CAT_GLOSSARY_GUIDANCE_STATUS);
    };
  }, [isDocked]);

  useEffect(() => {
    if (isDocked) {
      return;
    }
    function handleOpenGlossaryGuidance() {
      setIsOpen(true);
    }

    window.addEventListener(CAT_GLOSSARY_GUIDANCE_OPEN_EVENT, handleOpenGlossaryGuidance);
    return () => {
      window.removeEventListener(CAT_GLOSSARY_GUIDANCE_OPEN_EVENT, handleOpenGlossaryGuidance);
    };
  }, [isDocked]);

  function toggleGlossaryConcept(conceptId: string) {
    setExpandedGlossaryConceptIds((current) => {
      const next = new Set(current);
      if (next.has(conceptId)) next.delete(conceptId);
      else next.add(conceptId);
      return next;
    });
  }

  function startAddingConcept(teamId: string) {
    setAddingConcept({ teamId, segmentScopeKey });
  }

  function closePanel() {
    setAddingConcept(null);
    setIsOpen(false);
  }

  if (!isOpen && !isDocked) {
    return null;
  }

  const canContributeConcept =
    canEditTranslations && Boolean(sourceLocale && targetLocale) && canContributeTeamGlossary;
  const canOpenAddConcept = canContributeConcept && !isTranslationLocked;
  const hasTeamSections = orderedContributorTeams.length > 0;
  const showGlobalEmpty = !isLoading && matchCount === 0 && !hasTeamSections;

  return (
    <section
      className={
        isDocked
          ? "flex h-full min-h-0 flex-col overflow-hidden bg-background"
          : "fixed inset-x-2 bottom-[calc(var(--app-shell-plan-footer-height)+0.5rem)] z-panel flex h-[min(44rem,calc(100svh-var(--app-shell-plan-footer-height)-1rem))] flex-col overflow-hidden rounded-xl border border-border bg-background shadow-floating sm:inset-x-auto sm:right-3 sm:w-[38rem]"
      }
      data-glossary-guidance={variant}
      aria-label={intl.formatMessage(contentEditorIntelligencePanelMessages.glossaryGuidance)}
      aria-busy={isLoading}
    >
      <Box
        tagName="header"
        display="flex"
        flexSize="fixed"
        minHeight="header"
        alignY="center"
        spacing="1u"
        border="bottom"
        paddingX="1.5u"
      >
        {addingConceptTeamId ? (
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label={intl.formatMessage(
              contentEditorIntelligencePanelMessages.addToGlossaryBack,
            )}
            onClick={() => setAddingConcept(null)}
          >
            <ArrowLeftIcon className="size-3.5" />
          </Button>
        ) : null}
        <Box display="flex" minWidth="0" flexSize="grow" alignY="center" spacing="1u">
          <Title
            tagName="h2"
            lineClamp={1}
            typographyRole="card-title"
            weight="medium"
            tone="content"
          >
            {addingConceptTeamId ? (
              <FormattedMessage {...contentEditorIntelligencePanelMessages.addToGlossaryTitle} />
            ) : (
              <FormattedMessage {...contentEditorIntelligencePanelMessages.glossaryGuidance} />
            )}
          </Title>
          {addingConceptTeamId ? null : isLoading ? (
            <Spinner size="sm" tone="subtle" aria-hidden="true" role="presentation" />
          ) : matchCount > 0 ? (
            <Badge intent="warning" appearance="muted" numeric="tabular">
              {matchCount}
            </Badge>
          ) : null}
        </Box>
        {isDocked ? null : (
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label={intl.formatMessage(
              contentEditorIntelligencePanelMessages.glossaryGuidanceClose,
            )}
            onClick={closePanel}
          >
            <XIcon className="size-3.5" />
          </Button>
        )}
      </Box>

      <ScrollArea height="fill">
        <Box padding="2u" display="flex" flexDirection="column" spacing="1.5u">
          {addingConceptTeamId &&
          canOpenAddConcept &&
          addingConceptTeam &&
          sourceLocale &&
          targetLocale ? (
            <ContentEditorAddToGlossary
              key={`${addingConceptTeamId}\0${segmentScopeKey}`}
              organizationSlug={organizationSlug}
              projectId={projectId}
              teamId={addingConceptTeam.id}
              teamName={addingConceptTeam.name}
              sourceLocale={sourceLocale}
              targetLocale={targetLocale}
              sourceTerm={sourceText}
              targetTerm={targetText}
              teamGlossaries={resolvedTeamGlossaries}
              canContribute={canContributeTeamGlossary}
              showTitle={false}
              onAdded={() => {
                setAddingConcept(null);
                onGlossaryTermAdded?.();
              }}
              onTeamGlossaryCreated={(glossary) => {
                setCreatedTeamGlossaries((current) =>
                  current.some((item) => item.id === glossary.id)
                    ? current
                    : [...current, glossary],
                );
              }}
            />
          ) : (
            <>
              <Text size="small" tone="subtle">
                <FormattedMessage
                  {...contentEditorIntelligencePanelMessages.glossaryGuidanceDescription}
                />
              </Text>
              {isLoading ? (
                <GlossaryGuidanceSkeleton />
              ) : showGlobalEmpty ? (
                <Box
                  display="flex"
                  flexDirection="column"
                  minHeight="frame"
                  alignX="center"
                  alignY="center"
                  borderRadius="panel"
                  background="faint"
                  paddingX="3u"
                  textAlign="center"
                >
                  <BookOpenTextIcon className="size-7 text-muted-foreground" aria-hidden="true" />
                  <GlossaryGuidanceEmptyState sourceText={sourceText} />
                </Box>
              ) : (
                <>
                  {orgGlossaryConcepts.length > 0 ? (
                    <Rows spacing="1.5u">
                      {orgGlossaryConcepts.map((concept) => (
                        <ContentEditorGlossaryConceptCard
                          key={concept.id}
                          concept={concept}
                          expanded={expandedGlossaryConceptIds.has(concept.id)}
                          onToggle={() => toggleGlossaryConcept(concept.id)}
                        />
                      ))}
                    </Rows>
                  ) : null}
                  {hasTeamSections ? (
                    <Rows spacing="2u">
                      {orderedContributorTeams.map((team) => {
                        const teamConcepts = conceptsByTeamId.get(team.id) ?? [];
                        const hasAttachedGlossary =
                          filterCatTeamGlossariesForTeam(resolvedTeamGlossaries, team.id).length >
                          0;

                        return (
                          <Rows tagName="section" key={team.id} spacing="1.5u">
                            <Row
                              spacing="1.5u"
                              spacingY="0.5u"
                              alignX="spaceBetween"
                              alignY="center"
                              wrap="wrap"
                              constrainChildren={false}
                            >
                              <Box minWidth="0" flexSize="grow">
                                {team.name ? (
                                  <Title tagName="h3" size="xxsmall" weight="medium" tone="content">
                                    {team.name}
                                  </Title>
                                ) : null}
                                {hasAttachedGlossary ? null : (
                                  <Text size="xsmall" tone="subtle">
                                    <FormattedMessage
                                      {...contentEditorIntelligencePanelMessages.addToGlossaryEmpty}
                                    />
                                  </Text>
                                )}
                              </Box>
                              {canContributeConcept ? (
                                <Button
                                  type="button"
                                  size="sm"
                                  disabledReason={
                                    isTranslationLocked
                                      ? intl.formatMessage(
                                          contentEditorIntelligencePanelMessages.addToGlossaryLocked,
                                        )
                                      : undefined
                                  }
                                  onClick={() => startAddingConcept(team.id)}
                                >
                                  <FormattedMessage
                                    {...contentEditorIntelligencePanelMessages.addToGlossaryAction}
                                  />
                                </Button>
                              ) : null}
                            </Row>
                            {teamConcepts.length > 0 ? (
                              <Rows spacing="1.5u">
                                {teamConcepts.map((concept) => (
                                  <ContentEditorGlossaryConceptCard
                                    key={concept.id}
                                    concept={concept}
                                    teamName={team.name || undefined}
                                    expanded={expandedGlossaryConceptIds.has(concept.id)}
                                    onToggle={() => toggleGlossaryConcept(concept.id)}
                                  />
                                ))}
                              </Rows>
                            ) : (
                              <Box
                                tagName="p"
                                borderRadius="panel"
                                border="standard"
                                background="faint"
                                paddingX="1.5u"
                                paddingY="1.25u"
                                textSize="small"
                                textTone="subtle"
                              >
                                <FormattedMessage
                                  {...contentEditorIntelligencePanelMessages.addToGlossaryTeamEmpty}
                                  values={{ teamName: team.name }}
                                />
                              </Box>
                            )}
                          </Rows>
                        );
                      })}
                    </Rows>
                  ) : null}
                </>
              )}
            </>
          )}
        </Box>
      </ScrollArea>
    </section>
  );
}
