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
import { useState, type ReactElement, type ReactNode } from "react";
import {
  CheckCircleIcon,
  ClockIcon,
  EyeIcon,
  FolderSimpleIcon,
  GitCommitIcon,
  HandTapIcon,
  ProhibitIcon,
  TranslateIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import {
  isServiceSyncProvider,
  DEFAULT_SYNC_COMMIT_MESSAGE,
  SYNC_COMMIT_MESSAGE_MAX_LENGTH,
  type ServiceSyncProvider,
} from "@/lib/agents/content-sync/content-sync-types";
import { BranchesIcon, IntegrationsIcon } from "@/components/ui/app-icons";
import {
  OptionCheckbox,
  OptionInput,
  OptionRow,
  OptionSection,
  OptionSelect,
} from "@/components/ui/option-row";
import { PropertyMenu } from "@/components/ui/property-menu";
import { StatusBadge } from "@/components/ui/status-badge";
import { Text } from "@/components/ui/typography";
import { useHasTried } from "@/components/ui/use-form-mistakes";
import { serviceName } from "@/packages/projects/tracking-syncs/content-source";
import { OriginIcon } from "@/packages/projects/tracking-syncs/origin-icon";
import { formatTimestamp } from "@/lib/time-zone/format-timestamp";

import {
  SYNC_MESSAGE_VALUES,
  SYNC_PROVIDERS,
  type SyncConnections,
  type SyncProvider,
} from "../content-sync";
import { projectContentSyncPanelMessages as messages } from "../content-sync-panel.messages";
import type { SyncForm, SyncOption } from "../sync-form";
import { ContentfulOptions } from "./contentful-options";
import { ServiceOptions } from "./service-options";

export type RenderIntegrationsLink = (props: {
  className?: string;
  children?: ReactNode;
}) => ReactElement;

const BEHAVIOUR = {
  github: messages.githubBehaviour,
  gitlab: messages.gitlabBehaviour,
  bitbucket: messages.bitbucketBehaviour,
  contentful: messages.contentfulBehaviour,
  zendesk: messages.zendeskBehaviour,
  notion: messages.notionBehaviour,
  google_drive: messages.googleDriveBehaviour,
  intercom: messages.intercomBehaviour,
  sanity: messages.sanityBehaviour,
  webflow: messages.webflowBehaviour,
  storyblok: messages.storyblokBehaviour,
  braze: messages.brazeBehaviour,
  iterable: messages.iterableBehaviour,
  customer_io: messages.customerIoBehaviour,
  loops: messages.loopsBehaviour,
  hubspot: messages.hubspotBehaviour,
  mailchimp: messages.mailchimpBehaviour,
} satisfies Record<SyncProvider, unknown>;

/** The checkbox that runs a sync at each change in its service, and what the connection needs. */
const PUSH = { label: messages.syncOnPushLabel, help: messages.syncOnPushHelp };
const STARTS_ON_CHANGE = {
  github: { ...PUSH, needs: null },
  gitlab: { ...PUSH, needs: messages.syncOnPushGitLabHelp },
  bitbucket: { ...PUSH, needs: messages.syncOnPushBitbucketHelp },
  contentful: {
    label: messages.syncOnPublishLabel,
    help: messages.syncOnPublishHelp,
    needs: messages.syncOnPublishTokenHelp,
  },
} satisfies Record<Exclude<SyncProvider, ServiceSyncProvider>, unknown>;

const MISSING_REPOSITORY = {
  github: messages.errorRepositoryNotEnabled,
  gitlab: messages.errorGitLabProjectNotFound,
  bitbucket: messages.errorBitbucketRepositoryNotFound,
  contentful: messages.errorContentfulConnectionRemoved,
} satisfies Record<Exclude<SyncProvider, ServiceSyncProvider>, unknown>;

type ExistingTranslations = "skip" | "review" | "approved";

function serverHost(serverUrl: string) {
  try {
    return new URL(serverUrl).host;
  } catch {
    return serverUrl;
  }
}

/** Why the chosen service lists no repositories, or null when it does. */
function emptyListReason({ values, isListed, repositories, ...form }: SyncForm) {
  if (!form.canManage || !isListed || repositories.length > 0 || form.isGitLabConnectionRemoved) {
    return null;
  }
  switch (values.provider) {
    case "github":
      return messages.noGitHubRepositories;
    case "gitlab":
      return !form.gitlab.connected
        ? messages.noGitLabConnection
        : !form.gitlab.available
          ? messages.gitlabUnavailable
          : messages.noGitLabRepositories;
    case "bitbucket":
      return !form.bitbucket.connected
        ? messages.noBitbucketConnection
        : form.bitbucket.needsReconnect
          ? messages.bitbucketNeedsReconnect
          : !form.bitbucket.available
            ? messages.bitbucketUnavailable
            : messages.noBitbucketRepositories;
    default:
      return null;
  }
}

function AccessBadge({
  repository,
}: {
  repository: SyncConnections["connections"][number] | null;
}) {
  if (repository?.canRead === false) {
    return (
      <StatusBadge status="failed">
        <FormattedMessage {...messages.repositoryNoAccess} />
      </StatusBadge>
    );
  }
  return repository?.canSend === false ? (
    <StatusBadge status="problem">
      <FormattedMessage {...messages.repositoryPullOnly} />
    </StatusBadge>
  ) : null;
}

/** The options of a sync: which service, what to bring in from it, and when it runs. */
export function SyncOptions({
  form,
  disabled,
  renderIntegrationsLink,
}: {
  form: SyncForm;
  disabled: boolean;
  renderIntegrationsLink: RenderIntegrationsLink;
}) {
  const intl = useIntl();
  const { values, saved, repository, unavailableProviders, update } = form;
  const isGitLab = values.provider === "gitlab";
  const showMissing = useHasTried();
  // Half a folder is no mistake yet, so what is wrong shows once people leave the field.
  const [typingIn, setTypingIn] = useState<SyncOption | null>(null);
  const isDoneWith = (option: SyncOption) => showMissing || typingIn !== option;
  const isProviderFolderWrong = form.isProviderFolderUnsafe && isDoneWith("providerFolder");
  const isPathTemplateWrong = form.isPathTemplateInvalid && isDoneWith("pathTemplate");
  const isProjectFolderWrong = form.isProjectFolderUnsafe && isDoneWith("projectFolder");
  const missing = (field: Parameters<typeof form.missing.has>[0]) =>
    showMissing && form.missing.has(field);
  const serviceLabel = intl.formatMessage(messages.providerLabel);
  const connectionLabel = intl.formatMessage(messages.gitlabConnectionLabel);
  const repositoryLabel = intl.formatMessage(messages.repositoryLabel);
  const integrationsLink = (children: ReactNode) =>
    renderIntegrationsLink({
      className: "text-primary underline underline-offset-4",
      children,
    });

  const listReason = emptyListReason(form);
  // What limits the chosen repository: the connection's role there, and its token's scope.
  const limits =
    isGitLab && form.isListed
      ? [
          repository?.canRead === false
            ? messages.errorGitLabAccessTooLow
            : repository?.canSend === false
              ? messages.gitlabRoleCannotSend
              : null,
          form.gitlab.tokenCanSend === false ? messages.gitlabTokenCannotSend : null,
        ].filter((limit) => limit !== null)
      : [];

  const existing: ExistingTranslations = !values.importExistingTranslations
    ? "skip"
    : values.approveExistingTranslations
      ? "approved"
      : "review";

  // A saved repository that is no longer listed still shows by name.
  const repositories: SyncConnections["connections"] =
    values.connectionId && !repository
      ? [
          {
            provider: values.provider,
            connectionId: values.connectionId,
            resourceKey: values.resourceKey,
          },
          ...form.repositories,
        ]
      : form.repositories;
  const { provider } = values;
  const startsOnChange = isServiceSyncProvider(provider) ? null : STARTS_ON_CHANGE[provider];

  return (
    <>
      <OptionRow
        label={serviceLabel}
        unsaved={form.changed.has("provider")}
        help={
          <>
            <FormattedMessage {...BEHAVIOUR[values.provider]} />
            {form.canManage && unavailableProviders.length > 0 ? (
              <> {integrationsLink(<FormattedMessage {...messages.setUpOthers} />)}</>
            ) : null}
          </>
        }
      >
        <OptionSelect
          label={serviceLabel}
          value={values.provider}
          disabled={disabled}
          options={SYNC_PROVIDERS.map((provider) => {
            const isUnavailable = unavailableProviders.includes(provider);
            return {
              value: provider,
              label: serviceName(provider),
              icon: <OriginIcon origin={provider} size="small" />,
              disabled: isUnavailable,
              description: isUnavailable
                ? intl.formatMessage(messages.providerNotSetUp)
                : undefined,
            };
          })}
          onValueChange={form.chooseProvider}
        />
      </OptionRow>

      {isGitLab &&
      form.canManage &&
      (form.gitlabConnections.length > 1 || form.isGitLabConnectionRemoved) ? (
        <OptionRow
          label={connectionLabel}
          unsaved={form.changed.has("gitlabConnection")}
          error={
            form.isGitLabConnectionRemoved ? (
              <FormattedMessage
                {...(form.gitlabConnections.length === 0
                  ? messages.errorGitLabConnectionRemovedNone
                  : messages.errorGitLabConnectionRemoved)}
              />
            ) : null
          }
          help={
            form.isGitLabConnectionRemoved ? null : (
              <FormattedMessage {...messages.gitlabConnectionHelp} />
            )
          }
        >
          <OptionSelect
            label={connectionLabel}
            value={form.gitlabConnectionId}
            disabled={disabled}
            options={[
              ...(form.isGitLabConnectionRemoved
                ? [
                    {
                      value: form.gitlabConnectionId,
                      label: intl.formatMessage(messages.gitlabConnectionRemoved),
                      icon: (
                        <Text tagName="span" tone="critical" size="inherit">
                          <WarningCircleIcon />
                        </Text>
                      ),
                    },
                  ]
                : []),
              ...form.gitlabConnections.map(({ id, name, serverUrl, isDefault }) => {
                const host = serverHost(serverUrl);
                const label = host === "gitlab.com" || host === name ? name : `${name} (${host})`;
                return {
                  value: id,
                  label: isDefault
                    ? intl.formatMessage(messages.gitlabConnectionDefault, { name: label })
                    : label,
                  icon: <IntegrationsIcon />,
                };
              }),
            ]}
            onValueChange={form.chooseGitLabConnection}
          />
        </OptionRow>
      ) : null}

      {form.service ? (
        <ServiceOptions
          form={form}
          service={form.service}
          disabled={disabled}
          showMissing={showMissing}
          integrationsLink={integrationsLink}
        />
      ) : form.isContentful ? (
        <ContentfulOptions
          form={form}
          disabled={disabled}
          showMissing={showMissing}
          integrationsLink={integrationsLink}
        />
      ) : (
        <>
          <OptionRow
            label={repositoryLabel}
            unsaved={form.changed.has("repository")}
            error={
              form.isRepositoryMissing && !isServiceSyncProvider(provider) ? (
                <FormattedMessage {...MISSING_REPOSITORY[provider]} />
              ) : form.connectionsFailed ? (
                <FormattedMessage {...messages.loadConnectionsError} />
              ) : missing("repository") ? (
                <FormattedMessage {...messages.repositoryRequired} />
              ) : null
            }
            help={
              listReason ? (
                <>
                  <FormattedMessage {...listReason} />{" "}
                  {integrationsLink(<FormattedMessage {...messages.openIntegrations} />)}
                </>
              ) : limits.length > 0 ? (
                limits.map((limit) => (
                  <Text key={limit.id} tagName="span" size="inherit" display="block">
                    <FormattedMessage {...limit} />
                  </Text>
                ))
              ) : null
            }
          >
            <PropertyMenu
              showCaret
              width="xl"
              name={repositoryLabel}
              icon={<OriginIcon origin={values.provider} size="small" />}
              empty={!values.connectionId}
              value={
                values.connectionId ? (
                  <bdi dir="ltr">{values.resourceKey}</bdi>
                ) : (
                  <FormattedMessage {...messages.repositoryPlaceholder} />
                )
              }
              disabled={disabled}
              searchPlaceholder={intl.formatMessage(messages.searchRepositories)}
              groups={[
                {
                  id: "repositories",
                  options: repositories.map((option) => ({
                    value: option.connectionId,
                    label: option.resourceKey,
                    cutLabel: "middle",
                    icon: <OriginIcon origin={values.provider} size="small" />,
                    note: <AccessBadge repository={option} />,
                    checked: option.connectionId === values.connectionId,
                    onSelect: () => form.chooseRepository(option),
                  })),
                },
              ]}
            />
            <AccessBadge repository={repository} />
          </OptionRow>
          <OptionRow
            label={<FormattedMessage {...messages.branchLabel} />}
            unsaved={form.changed.has("branch")}
            help={<FormattedMessage {...messages.branchHelp} />}
          >
            <OptionInput
              label={intl.formatMessage(messages.branchLabel)}
              icon={<BranchesIcon />}
              dir="ltr"
              spellCheck={false}
              autoCapitalize="none"
              value={values.branch}
              placeholder={repository?.branch ?? intl.formatMessage(messages.branchPlaceholder)}
              disabled={disabled}
              onValueChange={(branch) => update({ branch })}
            />
          </OptionRow>
          <OptionRow
            label={<FormattedMessage {...messages.commitMessageLabel} />}
            unsaved={form.changed.has("commitMessage")}
            help={
              <FormattedMessage
                {...(isGitLab ? messages.commitMessageGitLabHelp : messages.commitMessageHelp)}
              />
            }
          >
            <OptionInput
              label={intl.formatMessage(messages.commitMessageLabel)}
              width="full"
              icon={<GitCommitIcon />}
              dir="auto"
              lang=""
              maxLength={SYNC_COMMIT_MESSAGE_MAX_LENGTH}
              value={values.commitMessage}
              placeholder={DEFAULT_SYNC_COMMIT_MESSAGE}
              disabled={disabled}
              onValueChange={(commitMessage) => update({ commitMessage })}
            />
          </OptionRow>
        </>
      )}

      {form.service ? null : (
        <OptionSection title={<FormattedMessage {...messages.filesSection} />}>
          {form.isContentful ? null : (
            <>
              <OptionRow
                label={<FormattedMessage {...messages.providerFolderLabel} />}
                unsaved={form.changed.has("providerFolder")}
                error={
                  isProviderFolderWrong ? (
                    <FormattedMessage {...messages.errorFolderUnsafe} />
                  ) : missing("providerFolder") ? (
                    <FormattedMessage {...messages.providerFolderRequired} />
                  ) : null
                }
                help={<FormattedMessage {...messages.providerFolderHelp} />}
              >
                <OptionInput
                  label={intl.formatMessage(messages.providerFolderLabel)}
                  width="full"
                  icon={<FolderSimpleIcon />}
                  dir="ltr"
                  spellCheck={false}
                  autoCapitalize="none"
                  value={values.providerFolder}
                  placeholder={intl.formatMessage(messages.providerFolderPlaceholder)}
                  disabled={disabled}
                  invalid={isProviderFolderWrong || missing("providerFolder")}
                  onValueChange={(providerFolder) => {
                    setTypingIn("providerFolder");
                    update({ providerFolder });
                  }}
                  onBlur={() => setTypingIn(null)}
                />
              </OptionRow>
              <OptionRow
                label={<FormattedMessage {...messages.pathTemplateLabel} />}
                unsaved={form.changed.has("pathTemplate")}
                error={
                  isPathTemplateWrong ? (
                    <FormattedMessage
                      {...messages.errorPathTemplateInvalid}
                      values={SYNC_MESSAGE_VALUES}
                    />
                  ) : missing("pathTemplate") ? (
                    <FormattedMessage
                      {...messages.errorPathTemplateRequired}
                      values={SYNC_MESSAGE_VALUES}
                    />
                  ) : null
                }
                help={
                  <FormattedMessage {...messages.pathTemplateHelp} values={SYNC_MESSAGE_VALUES} />
                }
              >
                <OptionInput
                  label={intl.formatMessage(messages.pathTemplateLabel)}
                  width="full"
                  icon={<TranslateIcon />}
                  dir="ltr"
                  spellCheck={false}
                  autoCapitalize="none"
                  value={values.pathTemplate}
                  placeholder={intl.formatMessage(
                    messages.pathTemplatePlaceholder,
                    SYNC_MESSAGE_VALUES,
                  )}
                  disabled={disabled}
                  invalid={isPathTemplateWrong || missing("pathTemplate")}
                  onValueChange={(pathTemplate) => {
                    setTypingIn("pathTemplate");
                    update({ pathTemplate });
                  }}
                  onBlur={() => setTypingIn(null)}
                />
              </OptionRow>
            </>
          )}
          <OptionRow
            label={<FormattedMessage {...messages.projectFolderLabel} />}
            unsaved={form.changed.has("projectFolder")}
            error={
              isProjectFolderWrong ? (
                <FormattedMessage {...messages.errorFolderUnsafe} />
              ) : missing("projectFolder") ? (
                <FormattedMessage {...messages.projectFolderRequired} />
              ) : null
            }
            help={<FormattedMessage {...messages.projectFolderHelp} />}
          >
            <OptionInput
              label={intl.formatMessage(messages.projectFolderLabel)}
              width="full"
              icon={
                <Text tagName="span" tone="info" size="inherit">
                  <FolderSimpleIcon weight="fill" />
                </Text>
              }
              dir="ltr"
              spellCheck={false}
              autoCapitalize="none"
              value={values.projectFolder}
              disabled={disabled}
              invalid={isProjectFolderWrong || missing("projectFolder")}
              onValueChange={(projectFolder) => {
                setTypingIn("projectFolder");
                update({ projectFolder });
              }}
              onBlur={() => setTypingIn(null)}
            />
          </OptionRow>
          <OptionRow
            label={<FormattedMessage {...messages.existingLabel} />}
            unsaved={form.changed.has("existingTranslations")}
            help={
              <FormattedMessage
                {...{
                  skip: form.isContentful
                    ? messages.existingSkipContentfulHelp
                    : messages.existingSkipHelp,
                  review: messages.existingReviewHelp,
                  approved: messages.existingApprovedHelp,
                }[existing]}
              />
            }
          >
            <OptionSelect
              label={intl.formatMessage(messages.existingLabel)}
              value={existing}
              disabled={disabled}
              options={[
                {
                  value: "skip",
                  label: intl.formatMessage(messages.existingSkip),
                  icon: (
                    <Text tagName="span" tone="subtle" size="inherit">
                      <ProhibitIcon />
                    </Text>
                  ),
                },
                {
                  value: "review",
                  label: intl.formatMessage(messages.existingReview),
                  icon: (
                    <Text tagName="span" tone="warn" size="inherit">
                      <EyeIcon />
                    </Text>
                  ),
                },
                {
                  value: "approved",
                  label: intl.formatMessage(messages.existingApproved),
                  icon: (
                    <Text tagName="span" tone="positive" size="inherit">
                      <CheckCircleIcon />
                    </Text>
                  ),
                },
              ]}
              onValueChange={(next) =>
                update({
                  importExistingTranslations: next !== "skip",
                  approveExistingTranslations: next === "approved",
                })
              }
            />
          </OptionRow>
        </OptionSection>
      )}

      <OptionSection title={<FormattedMessage {...messages.runsSection} />}>
        <OptionRow
          label={<FormattedMessage {...messages.scheduleLabel} />}
          unsaved={form.changed.has("schedule")}
          help={
            saved?.nextRunAt && !form.isDirty ? (
              <FormattedMessage
                {...messages.nextRun}
                values={{
                  time: formatTimestamp(saved.nextRunAt, intl),
                }}
              />
            ) : null
          }
        >
          <OptionSelect
            label={intl.formatMessage(messages.scheduleLabel)}
            value={values.schedule}
            disabled={disabled}
            options={[
              {
                value: "manual",
                label: intl.formatMessage(messages.scheduleManual),
                icon: (
                  <Text tagName="span" tone="subtle" size="inherit">
                    <HandTapIcon />
                  </Text>
                ),
              },
              ...(["hourly", "daily"] as const).map((schedule) => ({
                value: schedule,
                label: intl.formatMessage(
                  schedule === "hourly" ? messages.scheduleHourly : messages.scheduleDaily,
                ),
                icon: (
                  <Text tagName="span" tone="info" size="inherit">
                    <ClockIcon />
                  </Text>
                ),
              })),
            ]}
            onValueChange={(schedule) => update({ schedule })}
          />
        </OptionRow>
        {startsOnChange ? (
          <OptionRow
            label={<FormattedMessage {...startsOnChange.label} />}
            unsaved={form.changed.has("syncOnPush")}
            help={startsOnChange.needs ? <FormattedMessage {...startsOnChange.needs} /> : null}
          >
            <OptionCheckbox
              checked={values.syncOnPush}
              disabled={disabled}
              onCheckedChange={(syncOnPush) => update({ syncOnPush })}
            >
              <FormattedMessage {...startsOnChange.help} />
            </OptionCheckbox>
          </OptionRow>
        ) : null}
      </OptionSection>
    </>
  );
}
