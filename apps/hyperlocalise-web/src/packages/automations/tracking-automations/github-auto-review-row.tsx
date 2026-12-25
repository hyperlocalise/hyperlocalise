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
import { useEffect, useState, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { GithubLogoIcon } from "@phosphor-icons/react";

import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { List } from "@/components/ui/list";
import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Text, Title, TypographyP } from "@/components/ui/typography";

import { AutomationIconTile } from "./automation-icon-tile";
import { githubAutoReviewRowMessages as messages } from "./github-auto-review-row.messages";

/** What people can change. */
export type GithubAutoReviewChange = {
  enabled: boolean;
  additionalPrompt: string;
  githubInstallationRepositoryIds: string[];
};

export type GithubAutoReviewSettings = GithubAutoReviewChange & {
  /** Every connected repository. Only enabled ones that aren't archived can be chosen. */
  repositories: { id: string; fullName: string; enabled: boolean; archived: boolean }[];
};

const ADDITIONAL_PROMPT_MAX_LENGTH = 8_000;

function GithubAutoReviewSettingsForm({
  renderIntegrationsLink,
  settings,
  isLoading,
  error,
  isSaving = false,
  onSave,
}: {
  /** Links to the page where people connect GitHub. */
  renderIntegrationsLink: (label: ReactNode) => ReactNode;
  settings?: GithubAutoReviewSettings | null;
  isLoading: boolean;
  error?: unknown;
  isSaving?: boolean;
  onSave?: (input: GithubAutoReviewChange) => Promise<void>;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const saved = useDoneMark();
  const [enabled, setEnabled] = useState(false);
  const [additionalPrompt, setAdditionalPrompt] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  useEffect(() => {
    if (!settings) {
      return;
    }
    setEnabled(settings.enabled);
    setAdditionalPrompt(settings.additionalPrompt);
    setSelectedIds(settings.githubInstallationRepositoryIds);
  }, [settings]);

  const selectableRepositories =
    settings?.repositories.filter((repository) => repository.enabled && !repository.archived) ?? [];
  const hasAnyRepositories = (settings?.repositories.length ?? 0) > 0;
  const hasChanges =
    settings != null &&
    (enabled !== settings.enabled ||
      additionalPrompt !== settings.additionalPrompt ||
      selectedIds.length !== settings.githubInstallationRepositoryIds.length ||
      selectedIds.some((id) => !settings.githubInstallationRepositoryIds.includes(id)));

  function toggleRepository(repositoryId: string, checked: boolean) {
    setSelectedIds((current) =>
      checked
        ? current.includes(repositoryId)
          ? current
          : [...current, repositoryId]
        : current.filter((id) => id !== repositoryId),
    );
  }

  async function handleSave() {
    if (!onSave) {
      return;
    }
    failure.clear();
    try {
      await onSave({
        enabled,
        additionalPrompt,
        githubInstallationRepositoryIds: selectedIds,
      });
      saved.show(intl.formatMessage(doneMarkMessages.saved));
    } catch (error) {
      failure.show(intl.formatMessage(messages.saveError), error);
    }
  }

  if (isLoading) {
    return (
      <Rows spacing="1.5u" aria-busy="true">
        <Skeleton shape="round" height={4} width="2/5" />
        <Skeleton height={16} width="full" />
      </Rows>
    );
  }

  if (error) {
    return (
      <TypographyP tone="critical" size="small" weight="medium">
        <FormattedMessage {...messages.loadError} />
      </TypographyP>
    );
  }

  return (
    <Rows spacing="3u">
      <Row spacing="2u" alignX="spaceBetween" alignY="center">
        <Label htmlFor="github-auto-review-enabled">
          <FormattedMessage {...messages.enabledLabel} />
        </Label>
        <Switch
          id="github-auto-review-enabled"
          checked={enabled}
          disabled={isSaving || !settings}
          onCheckedChange={setEnabled}
          aria-label={intl.formatMessage(messages.enabledLabel)}
        />
      </Row>

      <TypographyP size="small" tone="subtle">
        <FormattedMessage {...messages.mentionNote} />
      </TypographyP>

      <Rows spacing="1u">
        <Label>
          <FormattedMessage {...messages.repositoriesLabel} />
        </Label>
        {!hasAnyRepositories ? (
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...messages.noGithub} />{" "}
            {renderIntegrationsLink(<FormattedMessage {...messages.integrationsLink} />)}
          </TypographyP>
        ) : selectableRepositories.length === 0 ? (
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...messages.noEnabledRepos} />{" "}
            {renderIntegrationsLink(<FormattedMessage {...messages.integrationsLink} />)}
          </TypographyP>
        ) : (
          <List spacing="1u">
            {selectableRepositories.map((repository) => {
              const checkboxId = `github-auto-review-repo-${repository.id}`;
              return (
                <Row tagName="li" key={repository.id} spacing="1u" alignY="center" width="auto">
                  <Checkbox
                    id={checkboxId}
                    checked={selectedIds.includes(repository.id)}
                    disabled={isSaving}
                    onCheckedChange={(checked) => toggleRepository(repository.id, checked === true)}
                  />
                  <Label htmlFor={checkboxId} weight="regular">
                    {repository.fullName}
                  </Label>
                </Row>
              );
            })}
          </List>
        )}
      </Rows>

      <Rows spacing="1u">
        <Label htmlFor="github-auto-review-prompt">
          <FormattedMessage {...messages.additionalPromptLabel} />
        </Label>
        <Textarea
          id="github-auto-review-prompt"
          value={additionalPrompt}
          maxLength={ADDITIONAL_PROMPT_MAX_LENGTH}
          disabled={isSaving}
          placeholder={intl.formatMessage(messages.additionalPromptPlaceholder)}
          onChange={(event) => setAdditionalPrompt(event.target.value)}
        />
      </Rows>

      {onSave ? (
        <Button
          type="button"
          disabled={isSaving || !hasChanges}
          done={saved.labelAt()}
          onClick={() => {
            void handleSave();
          }}
        >
          <FormattedMessage {...messages.save} />
        </Button>
      ) : null}
      {failure.notice}
    </Rows>
  );
}

function GithubAutoReviewState({
  settings,
  isLoading,
}: {
  settings?: GithubAutoReviewSettings | null;
  isLoading: boolean;
}) {
  if (isLoading) {
    return <Skeleton shape="round" height={4} width={24} />;
  }
  if (!settings) {
    return null;
  }

  return (
    <Text tagName="span" size="small" tone="subtle">
      {settings.enabled ? (
        <FormattedMessage
          {...messages.stateOn}
          values={{ count: settings.githubInstallationRepositoryIds.length }}
        />
      ) : (
        <FormattedMessage {...messages.stateOff} />
      )}
    </Text>
  );
}

/**
 * GitHub Auto-review, built into every workspace: one row above the automations list, with its
 * settings in a side panel.
 */
export function GithubAutoReviewRow({
  renderIntegrationsLink,
  settings,
  isLoading,
  error,
  isSaving = false,
  onSave,
}: {
  /** Links to the page where people connect GitHub. */
  renderIntegrationsLink: (label: ReactNode) => ReactNode;
  settings?: GithubAutoReviewSettings | null;
  isLoading: boolean;
  error?: unknown;
  isSaving?: boolean;
  onSave?: (input: GithubAutoReviewChange) => Promise<void>;
}) {
  const [configOpen, setConfigOpen] = useState(false);

  return (
    <Box
      tagName="section"
      aria-labelledby="github-auto-review-title"
      display="flex"
      alignY="center"
      spacing="1.5u"
      collapseBelow="small"
      borderRadius="panel"
      border="standard"
      background="faint"
      paddingX="2u"
      paddingY="1.5u"
    >
      <Box display="flex" minWidth="0" flexSize="grow" alignY="center" spacing="1.5u">
        <AutomationIconTile tone="builtIn">
          <GithubLogoIcon className="size-4" />
        </AutomationIconTile>
        <Box minWidth="0">
          <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
            <Title tagName="h2" id="github-auto-review-title" typographyRole="group-title">
              <FormattedMessage {...messages.rowTitle} />
            </Title>
            <Badge variant="secondary">
              <FormattedMessage {...messages.builtIn} />
            </Badge>
          </Row>
          <Text lineClamp={1} size="xsmall" tone="subtle">
            <FormattedMessage {...messages.rowDescription} />
          </Text>
        </Box>
      </Box>
      <Row spacing="2u" alignX="spaceBetween" alignY="center" width="auto">
        <GithubAutoReviewState settings={settings} isLoading={isLoading} />
        <Button type="button" variant="outline" size="sm" onClick={() => setConfigOpen(true)}>
          <FormattedMessage {...messages.configure} />
        </Button>
      </Row>
      <Sheet open={configOpen} onOpenChange={setConfigOpen}>
        <SheetContent size="2xl" scroll="content">
          <SheetHeader>
            <SheetTitle>
              <FormattedMessage {...messages.title} />
            </SheetTitle>
            <SheetDescription>
              <FormattedMessage {...messages.description} />
            </SheetDescription>
          </SheetHeader>
          <Box paddingX="3u" paddingBottom="3u">
            <GithubAutoReviewSettingsForm
              key={configOpen ? "open" : "closed"}
              renderIntegrationsLink={renderIntegrationsLink}
              settings={settings}
              isLoading={isLoading}
              error={error}
              isSaving={isSaving}
              onSave={onSave}
            />
          </Box>
        </SheetContent>
      </Sheet>
    </Box>
  );
}
