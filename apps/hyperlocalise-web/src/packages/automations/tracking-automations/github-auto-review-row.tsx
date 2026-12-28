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
import { useEffect, useEffectEvent, useMemo, useState, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { GithubLogoIcon } from "@phosphor-icons/react";

import { SettingsItem } from "@/components/settings/settings-item";
import { SettingsSection } from "@/components/settings/settings-section";
import { TextSetting } from "@/components/settings/text-setting";
import { useTextSetting } from "@/components/settings/use-text-setting";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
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
import { Text, Title, TypographyP } from "@/components/ui/typography";

import { useAction } from "@/hooks/use-action";
import { useChangesInTurn } from "@/hooks/use-changes-in-turn";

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

const NO_REPOSITORIES: string[] = [];
const ENABLED_PLACE = "enabled";

/** Each setting is saved by itself. */
function GithubAutoReviewSettingsForm({
  renderIntegrationsLink,
  settings,
  isLoading,
  error,
  onSave,
  onDirtyChange,
}: {
  /** Links to the page where people connect GitHub. */
  renderIntegrationsLink: (label: ReactNode) => ReactNode;
  settings?: GithubAutoReviewSettings | null;
  isLoading: boolean;
  error?: unknown;
  onSave: (input: GithubAutoReviewChange) => Promise<void>;
  onDirtyChange: (isDirty: boolean) => void;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const done = useDoneMark();
  const [failedPlace, setFailedPlace] = useState<string | null>(null);

  const saved = useMemo<GithubAutoReviewChange>(
    () => ({
      enabled: settings?.enabled ?? false,
      additionalPrompt: settings?.additionalPrompt ?? "",
      githubInstallationRepositoryIds: settings?.githubInstallationRepositoryIds ?? NO_REPOSITORIES,
    }),
    [settings],
  );
  const changes = useChangesInTurn(saved, onSave);

  type Change = { place: string; edit: (last: GithubAutoReviewChange) => GithubAutoReviewChange };
  const saving = useAction({
    onStart: failure.clear,
    run: ({ edit }: Change) => changes.change(edit),
    onDone: (_result, { place }) => done.show(intl.formatMessage(doneMarkMessages.saved), place),
    onFail: (change, cause) => {
      setFailedPlace(change.place);
      failure.show(intl.formatMessage(messages.saveError), cause, {
        label: intl.formatMessage(messages.tryAgain),
        onClick: () => saving.start(change),
      });
    },
  });
  const failureAt = (place: string) => (failedPlace === place ? failure.notice : null);

  const prompt = useTextSetting({
    saved: saved.additionalPrompt,
    onSave: (additionalPrompt) => changes.save((last) => ({ ...last, additionalPrompt })),
    failed: intl.formatMessage(messages.saveError),
  });
  const { isDirty } = prompt;
  const reportDirty = useEffectEvent(onDirtyChange);
  useEffect(() => reportDirty(isDirty), [isDirty]);
  useEffect(() => () => reportDirty(false), []);

  if (isLoading) {
    return (
      <Rows spacing="1.5u" aria-busy="true">
        <Skeleton shape="round" height={4} width="2/5" />
        <Skeleton height={16} width="full" />
      </Rows>
    );
  }

  if (error || !settings) {
    return (
      <TypographyP tone="critical" size="small" weight="medium">
        <FormattedMessage {...messages.loadError} />
      </TypographyP>
    );
  }

  const selectableRepositories = settings.repositories.filter(
    (repository) => repository.enabled && !repository.archived,
  );
  const selectedIds = changes.value.githubInstallationRepositoryIds;

  return (
    <Rows spacing="4u">
      <Rows spacing="0">
        <SettingsItem
          htmlFor="github-auto-review-enabled"
          label={<FormattedMessage {...messages.enabledLabel} />}
          description={<FormattedMessage {...messages.mentionNote} />}
          done={done.markAt(ENABLED_PLACE)}
          note={failureAt(ENABLED_PLACE)}
        >
          <Switch
            id="github-auto-review-enabled"
            checked={changes.value.enabled}
            onCheckedChange={(enabled) =>
              saving.start({ place: ENABLED_PLACE, edit: (last) => ({ ...last, enabled }) })
            }
          />
        </SettingsItem>
        <TextSetting
          id="github-auto-review-prompt"
          label={intl.formatMessage(messages.additionalPromptLabel)}
          setting={prompt}
          multiline
          maxLength={ADDITIONAL_PROMPT_MAX_LENGTH}
          placeholder={intl.formatMessage(messages.additionalPromptPlaceholder)}
        />
      </Rows>

      <SettingsSection title={<FormattedMessage {...messages.repositoriesLabel} />}>
        {selectableRepositories.length === 0 ? (
          <TypographyP size="small" tone="subtle">
            {settings.repositories.length === 0 ? (
              <FormattedMessage {...messages.noGithub} />
            ) : (
              <FormattedMessage {...messages.noEnabledRepos} />
            )}{" "}
            {renderIntegrationsLink(<FormattedMessage {...messages.integrationsLink} />)}
          </TypographyP>
        ) : (
          selectableRepositories.map(({ id, fullName }) => (
            <SettingsItem
              key={id}
              htmlFor={`github-auto-review-repo-${id}`}
              label={fullName}
              done={done.markAt(id)}
              note={failureAt(id)}
            >
              <Switch
                id={`github-auto-review-repo-${id}`}
                checked={selectedIds.includes(id)}
                onCheckedChange={(checked) =>
                  saving.start({
                    place: id,
                    edit: (last) => {
                      const others = last.githubInstallationRepositoryIds.filter(
                        (other) => other !== id,
                      );
                      return {
                        ...last,
                        githubInstallationRepositoryIds: checked ? [...others, id] : others,
                      };
                    },
                  })
                }
              />
            </SettingsItem>
          ))
        )}
      </SettingsSection>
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
  onSave,
  onDirtyChange,
}: {
  /** Links to the page where people connect GitHub. */
  renderIntegrationsLink: (label: ReactNode) => ReactNode;
  settings?: GithubAutoReviewSettings | null;
  isLoading: boolean;
  error?: unknown;
  /** Resolves once the page has the new settings. */
  onSave: (input: GithubAutoReviewChange) => Promise<void>;
  /** Whether a prompt is typed and not saved. */
  onDirtyChange?: (isDirty: boolean) => void;
}) {
  const [configOpen, setConfigOpen] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [isAsking, setIsAsking] = useState(false);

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
      <Sheet
        open={configOpen}
        onOpenChange={(open) => {
          if (!open && isDirty) setIsAsking(true);
          else setConfigOpen(open);
        }}
      >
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
              onSave={onSave}
              onDirtyChange={(dirty) => {
                setIsDirty(dirty);
                onDirtyChange?.(dirty);
              }}
            />
          </Box>
          <ConfirmDialog
            open={isAsking}
            onOpenChange={setIsAsking}
            title={<FormattedMessage {...messages.discardTitle} />}
            description={<FormattedMessage {...messages.discardDescription} />}
            cancelLabel={<FormattedMessage {...messages.keepEditing} />}
            confirmLabel={<FormattedMessage {...messages.discard} />}
            destructive
            onConfirm={() => {
              setIsAsking(false);
              setConfigOpen(false);
            }}
          />
        </SheetContent>
      </Sheet>
    </Box>
  );
}
