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
import { ArrowLeftIcon, PlusIcon } from "@phosphor-icons/react";
import { GlossariesIcon } from "@/components/ui/app-icons";
import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useAfterReload } from "@/hooks/use-after-reload";
import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text, Title } from "@/components/ui/typography";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import { addToGlossaryMessages } from "./add-to-glossary.messages";
import { glossaryGuidanceMessages } from "./glossary-guidance.messages";
import { emptyStateSourceLabel } from "@/packages/strings/describing-strings/empty-state-source-label";
import type {
  ContentEditorGlossaryConcept,
  ContentEditorGlossaryConceptTerm,
  ContentEditorSegmentIntelligence,
} from "@/packages/strings/describing-strings/string-types";
import { DEFAULT_WORKSPACE_TEAM_SLUG } from "@/lib/teams/default-workspace-team-constants";

import type { ContentEditorAddToGlossaryProps } from "./add-to-glossary";
import type { ContentEditorGlossaryTermChange, RenderEditGlossaryTerm } from "./edit-glossary-term";
import {
  ContentEditorGlossaryConceptCard,
  type GlossaryLinkRenderer,
} from "./glossary-concept-card";
import { isCatGlossaryConceptVisibleForTargetLocale } from "./glossary-concepts";
import {
  collectVisibleCatGlossaryConcepts,
  filterCatTeamGlossariesForTeam,
  groupCatGlossaryConceptsByTeam,
  resolveCatContributorTeams,
  type ContentEditorContributorTeam,
  type ContentEditorTeamGlossaryOption,
} from "./team-glossary";

const EMPTY_CONTRIBUTOR_TEAMS: ContentEditorContributorTeam[] = [];
const EMPTY_TEAM_GLOSSARIES: ContentEditorTeamGlossaryOption[] = [];
const GLOSSARY_SKELETON_CARD_COUNT = 2;

function GlossaryGuidanceEmptyState({ sourceText }: { sourceText: string }) {
  const source = emptyStateSourceLabel(sourceText);

  return (
    <>
      <Box paddingTop="1.5u">
        <Title tagName="p" typographyRole="card-title" tone="content">
          {source ? (
            <FormattedMessage
              {...glossaryGuidanceMessages.glossaryGuidanceEmptyTitle}
              values={{ source }}
            />
          ) : (
            <FormattedMessage {...glossaryGuidanceMessages.glossaryGuidanceEmptyTitleUnnamed} />
          )}
        </Title>
      </Box>
      <Box paddingTop="0.5u">
        <Text size="small" tone="subtle" maxWidth="24rem">
          {source ? (
            <FormattedMessage
              {...glossaryGuidanceMessages.glossaryGuidanceEmptyDescription}
              values={{ source }}
            />
          ) : (
            <FormattedMessage
              {...glossaryGuidanceMessages.glossaryGuidanceEmptyDescriptionUnnamed}
            />
          )}
        </Text>
      </Box>
    </>
  );
}

const teamPlace = (teamId: string) => `team:${teamId}`;

function GlossaryGuidanceSkeleton() {
  const intl = useIntl();

  return (
    <Rows
      role="status"
      aria-label={intl.formatMessage(glossaryGuidanceMessages.glossaryGuidanceLoading)}
      spacing="1.5u"
    >
      {Array.from({ length: GLOSSARY_SKELETON_CARD_COUNT }, (_, index) => (
        <Rows key={index} spacing="1u">
          <Row spacing="1u" alignY="center">
            <Skeleton shape="round" height={4} width={28} />
            <Skeleton shape="round" height={4} width={16} />
          </Row>
          <Skeleton shape="round" height={4} width="full" />
          <Skeleton shape="round" height={4} width="8/12" />
        </Rows>
      ))}
    </Rows>
  );
}

/**
 * The glossary concepts found in the current string, filling the Glossary panel.
 */
export function ContentEditorGlossaryGuidance({
  intelligence,
  isLoading = false,
  segmentId,
  sourceText = "",
  targetText = "",
  sourceLocale,
  targetLocale,
  contributorTeams = EMPTY_CONTRIBUTOR_TEAMS,
  projectTeamId,
  teamGlossaries = EMPTY_TEAM_GLOSSARIES,
  canContributeTeamGlossary = false,
  teamName,
  projectTeamSlug,
  canEditTranslations = true,
  isTranslationLocked = false,
  onGlossaryTermAdded,
  onGlossaryTermChanged,
  renderAddToGlossary,
  renderEditGlossaryTerm,
  renderGlossaryLink,
}: {
  intelligence: ContentEditorSegmentIntelligence | null;
  isLoading?: boolean;
  segmentId?: string;
  sourceText?: string;
  targetText?: string;
  sourceLocale?: string;
  targetLocale?: string;
  contributorTeams?: ContentEditorContributorTeam[];
  projectTeamId?: string;
  teamGlossaries?: ContentEditorTeamGlossaryOption[];
  canContributeTeamGlossary?: boolean;
  teamName?: string;
  projectTeamSlug?: string;
  canEditTranslations?: boolean;
  isTranslationLocked?: boolean;
  onGlossaryTermAdded?: () => void;
  /** Loads the concepts again after a term was changed or deleted. */
  onGlossaryTermChanged?: () => void;
  /** Renders `ContentEditorAddToGlossary` with the app's requests. Left out where nobody adds. */
  renderAddToGlossary?: (props: ContentEditorAddToGlossaryProps) => ReactNode;
  /** Left out where glossaries can't be changed, such as offline. */
  renderEditGlossaryTerm?: RenderEditGlossaryTerm;
  renderGlossaryLink: GlossaryLinkRenderer;
}) {
  const intl = useIntl();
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
  const done = useDoneMark();
  // Held here and not in the card, which goes away when the concepts load again.
  const [editing, setEditing] = useState<{
    glossaryId: string;
    conceptId: string;
    cardId: string;
    term: ContentEditorGlossaryConceptTerm;
  } | null>(null);
  // A changed term loads the concepts again. Until then the old ones stay, instead of a skeleton.
  const changedReload = useAfterReload<{
    cardId: string;
    change: ContentEditorGlossaryTermChange;
    concepts: ContentEditorGlossaryConcept[];
  }>({
    isLoading,
    scope: segmentScopeKey,
    onLoaded: ({ cardId, change }) => {
      // Without the changed term the concept can match this string no longer.
      const hasCard = visibleGlossaryConcepts.some((concept) => concept.id === cardId);
      done.show(intl.formatMessage(doneMarkMessages[change]), hasCard ? cardId : "");
    },
  });
  const isFirstLoad = isLoading && !changedReload.change;
  const rawGlossaryConcepts = changedReload.change?.concepts ?? intelligence?.glossaryConcepts;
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
  const addedReload = useAfterReload<{ teamId: string; knownIds: Set<string> }>({
    isLoading,
    scope: segmentScopeKey,
    onLoaded: ({ teamId, knownIds }) => {
      const fresh = visibleGlossaryConcepts.find((concept) => !knownIds.has(concept.id));
      // A concept whose term isn't in this string has no card here, so its team says it.
      done.show(intl.formatMessage(doneMarkMessages.added), fresh?.id ?? teamPlace(teamId));
    },
  });
  const glossaryConceptKey = visibleGlossaryConcepts.map((concept) => concept.id).join("\u0000");
  const matchCount = visibleGlossaryConcepts.length;
  // Every concept starts open: translators need its terms and definition without a click.
  const [expandedGlossaryConceptIds, setExpandedGlossaryConceptIds] = useState<Set<string>>(
    () => new Set(glossaryConceptKey.split("\u0000")),
  );

  useEffect(() => {
    setExpandedGlossaryConceptIds(new Set(glossaryConceptKey.split("\u0000")));
  }, [glossaryConceptKey]);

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

  function editTermOf(concept: ContentEditorGlossaryConcept) {
    const { conceptId, glossaryId } = concept;
    if (!renderEditGlossaryTerm || !concept.canEdit || !conceptId) return undefined;
    return (term: ContentEditorGlossaryConceptTerm) =>
      setEditing({ glossaryId, conceptId, cardId: concept.id, term });
  }

  const canContributeConcept =
    canEditTranslations &&
    Boolean(sourceLocale && targetLocale && renderAddToGlossary) &&
    canContributeTeamGlossary;
  const canOpenAddConcept = canContributeConcept && !isTranslationLocked;
  const hasTeamSections = orderedContributorTeams.length > 0;
  const showGlobalEmpty = !isFirstLoad && matchCount === 0 && !hasTeamSections;

  return (
    <Box
      tagName="section"
      display="flex"
      flexDirection="column"
      height="full"
      minHeight="0"
      overflow="hidden"
      aria-label={intl.formatMessage(glossaryGuidanceMessages.glossaryGuidance)}
      aria-busy={isLoading}
    >
      {/* The panel's tab names it, so the header is only there for the way back. */}
      {addingConceptTeamId ? (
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
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label={intl.formatMessage(glossaryGuidanceMessages.addToGlossaryBack)}
            onClick={() => setAddingConcept(null)}
          >
            <ArrowLeftIcon className="size-3.5 rtl:rotate-180" />
          </Button>
          <Title tagName="h2" lineClamp={1} typographyRole="card-title" tone="content">
            <FormattedMessage {...addToGlossaryMessages.addToGlossaryTitle} />
          </Title>
        </Box>
      ) : null}

      <ScrollArea height="fill">
        <Box padding="2u" display="flex" flexDirection="column" spacing="1.5u">
          {addingConceptTeamId &&
          canOpenAddConcept &&
          addingConceptTeam &&
          sourceLocale &&
          targetLocale &&
          renderAddToGlossary ? (
            <Fragment key={`${addingConceptTeamId}\0${segmentScopeKey}`}>
              {renderAddToGlossary({
                teamId: addingConceptTeam.id,
                teamName: addingConceptTeam.name,
                sourceLocale: sourceLocale,
                targetLocale: targetLocale,
                sourceTerm: sourceText,
                targetTerm: targetText,
                teamGlossaries: resolvedTeamGlossaries,
                canContribute: canContributeTeamGlossary,
                showTitle: false,
                onAdded: () => {
                  setAddingConcept(null);
                  addedReload.start({
                    teamId: addingConceptTeam.id,
                    knownIds: new Set(visibleGlossaryConcepts.map((concept) => concept.id)),
                  });
                  onGlossaryTermAdded?.();
                },
                onTeamGlossaryCreated: (glossary) => {
                  setCreatedTeamGlossaries((current) =>
                    current.some((item) => item.id === glossary.id)
                      ? current
                      : [...current, glossary],
                  );
                },
              })}
            </Fragment>
          ) : (
            <>
              {done.markAt()}
              {isFirstLoad ? (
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
                  <GlossariesIcon className="size-7 text-muted-foreground" aria-hidden="true" />
                  <GlossaryGuidanceEmptyState sourceText={sourceText} />
                </Box>
              ) : (
                <>
                  {orgGlossaryConcepts.length > 0 ? (
                    <Rows spacing="2u">
                      {orgGlossaryConcepts.map((concept) => (
                        <ContentEditorGlossaryConceptCard
                          key={concept.id}
                          concept={concept}
                          expanded={expandedGlossaryConceptIds.has(concept.id)}
                          onToggle={() => toggleGlossaryConcept(concept.id)}
                          renderLink={renderGlossaryLink}
                          mark={done.markAt(concept.id)}
                          onEditTerm={editTermOf(concept)}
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
                          <Rows tagName="section" key={team.id} spacing="2u">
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
                                  <Title tagName="h3" typographyRole="group-title" tone="content">
                                    {team.name}
                                  </Title>
                                ) : null}
                                {hasAttachedGlossary ? null : (
                                  <Text size="xsmall" tone="subtle">
                                    <FormattedMessage
                                      {...glossaryGuidanceMessages.addToGlossaryEmpty}
                                    />
                                  </Text>
                                )}
                              </Box>
                              {done.markAt(teamPlace(team.id))}
                              {canContributeConcept ? (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="xs"
                                  disabledReason={
                                    isTranslationLocked
                                      ? intl.formatMessage(
                                          glossaryGuidanceMessages.addToGlossaryLocked,
                                        )
                                      : undefined
                                  }
                                  onClick={() => startAddingConcept(team.id)}
                                >
                                  <PlusIcon />
                                  <FormattedMessage
                                    {...addToGlossaryMessages.addToGlossaryAction}
                                  />
                                </Button>
                              ) : null}
                            </Row>
                            {teamConcepts.length > 0 ? (
                              <Rows spacing="1u">
                                {teamConcepts.map((concept) => (
                                  <ContentEditorGlossaryConceptCard
                                    key={concept.id}
                                    concept={concept}
                                    expanded={expandedGlossaryConceptIds.has(concept.id)}
                                    onToggle={() => toggleGlossaryConcept(concept.id)}
                                    renderLink={renderGlossaryLink}
                                    mark={done.markAt(concept.id)}
                                    onEditTerm={editTermOf(concept)}
                                  />
                                ))}
                              </Rows>
                            ) : (
                              <Text size="small" tone="subtle">
                                <FormattedMessage
                                  {...glossaryGuidanceMessages.addToGlossaryTeamEmpty}
                                  values={{ teamName: team.name }}
                                />
                              </Text>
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
      {editing && renderEditGlossaryTerm
        ? renderEditGlossaryTerm({
            glossaryId: editing.glossaryId,
            conceptId: editing.conceptId,
            term: editing.term,
            onClose: () => setEditing(null),
            onChanged: (change) => {
              changedReload.start({
                cardId: editing.cardId,
                change,
                concepts: rawGlossaryConcepts ?? [],
              });
              onGlossaryTermChanged?.();
            },
          })
        : null}
    </Box>
  );
}
