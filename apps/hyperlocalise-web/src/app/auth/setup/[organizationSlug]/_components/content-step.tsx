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
import { useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { observer } from "mobx-react-lite";
import { ArrowSquareOutIcon, CheckCircleIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { useSyncConnections } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/sync/_components/content-sync-requests";
import {
  projectContentSourcesQueryKey,
  useProjectContentSources,
} from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/sync/_components/use-project-content-sources";
import { NO_CONTENT } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/sync/_components/use-sync-content";
import { IntegrationsIcon } from "@/components/ui/app-icons";
import { Button } from "@/components/ui/button";
import { FileDropArea, FileRow } from "@/components/ui/file-drop-area";
import { IconTile } from "@/components/ui/icon-tile";
import { Language } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List, ListItem } from "@/components/ui/list";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/typography";
import {
  WorkspaceSetupHeadline,
  WorkspaceSetupSectionHeading,
} from "@/components/workspace-setup/workspace-setup-layout";
import { getSupportedSourceUploadAccept } from "@/lib/translation/file-formats";
import {
  SYNC_PROVIDERS,
  type SyncProvider,
} from "@/packages/projects/syncing-content/content-sync";
import { syncForm } from "@/packages/projects/syncing-content/sync-form";
import { serviceName, type ContentSource } from "@/packages/projects/tracking-syncs/content-source";
import { OriginIcon } from "@/packages/projects/tracking-syncs/origin-icon";
import { SourceState } from "@/packages/projects/tracking-syncs/source-state";

import type { SetupSync, SourceFileUpload } from "../store/workspace-setup-store";
import {
  useWorkspaceSetupController,
  useWorkspaceSetupStore,
} from "../store/workspace-setup-store-context";
import { AddSyncDialog } from "./add-sync-dialog";
import { workspaceSetupMessages as messages } from "./workspace-setup.messages";

const REPOSITORY_PROVIDERS = [
  "github",
  "gitlab",
  "bitbucket",
] as const satisfies readonly SyncProvider[];

const OTHER_PROVIDERS = SYNC_PROVIDERS.filter(
  (provider) => !REPOSITORY_PROVIDERS.some((repository) => repository === provider),
);

/** Where content can come from. The services that aren't repositories share the last row. */
const OFFERS: { id: string; providers: readonly SyncProvider[] }[] = [
  ...REPOSITORY_PROVIDERS.map((provider) => ({ id: provider, providers: [provider] })),
  { id: "other", providers: OTHER_PROVIDERS },
];

const REPOSITORY_HINTS = {
  github: messages.githubHint,
  gitlab: messages.gitlabHint,
  bitbucket: messages.bitbucketHint,
};

function FileState({ entry }: { entry: SourceFileUpload }) {
  if (entry.status === "uploading" || entry.status === "checking") {
    return (
      <Text tagName="span" size="small" tone="subtle">
        <Row tagName="span" spacing="1u" alignY="center" width="auto">
          <Spinner size="sm" />
          <FormattedMessage
            {...(entry.status === "uploading" ? messages.uploading : messages.checkingFile)}
          />
        </Row>
      </Text>
    );
  }
  return entry.status === "uploaded" ? (
    <Text tagName="span" size="small" tone="positive">
      <Row tagName="span" spacing="1u" alignY="center" width="auto">
        <CheckCircleIcon aria-hidden weight="fill" />
        <FormattedMessage {...messages.uploaded} />
      </Row>
    </Text>
  ) : null;
}

function SourceFileRow({
  entry,
  projectLocale,
  onRemove,
}: {
  entry: SourceFileUpload;
  projectLocale: string;
  onRemove: () => void;
}) {
  const isFixed = entry.status === "uploading" || entry.status === "uploaded";
  return (
    <FileRow
      file={entry.file}
      detail={
        entry.hasTranslations && !entry.wrongLocale ? (
          <FormattedMessage {...messages.fileHasTranslations} />
        ) : undefined
      }
      problem={
        entry.wrongLocale ? (
          <FormattedMessage
            {...messages.fileWrongLanguage}
            values={{
              fileLanguage: <Language locale={entry.wrongLocale} show="name" />,
              projectLanguage: <Language locale={projectLocale} show="name" />,
            }}
          />
        ) : (
          entry.error
        )
      }
      onRemove={isFixed ? undefined : onRemove}
    >
      <FileState entry={entry} />
    </FileRow>
  );
}

/** One place that content can come from, or comes from now. */
function ServiceRow({
  icon,
  title,
  detail,
  children,
}: {
  icon: ReactNode;
  title: ReactNode;
  detail: ReactNode;
  children?: ReactNode;
}) {
  return (
    <ListItem>
      <Box
        display="flex"
        alignY="center"
        spacing="1.5u"
        padding="1.5u"
        border="standard"
        borderRadius="panel"
      >
        <IconTile tone="content">{icon}</IconTile>
        <Box display="flex" flexDirection="column" spacing="0.25u" flexSize="fill">
          <Text size="small" weight="medium" lineClamp={1}>
            {title}
          </Text>
          <Text tagName="div" size="small" tone="subtle">
            {detail}
          </Text>
        </Box>
        {children}
      </Box>
    </ListItem>
  );
}

function SyncRow({
  sync,
  source,
  onRetry,
}: {
  sync: SetupSync;
  /** Undefined until the server lists it. */
  source: ContentSource | undefined;
  onRetry: () => void;
}) {
  return (
    <ServiceRow
      icon={<OriginIcon origin={sync.provider} />}
      title={sync.name}
      detail={
        sync.startError ? (
          <Text tagName="span" size="small" tone="critical" role="alert">
            {sync.startError}
          </Text>
        ) : source?.fileCount ? (
          <FormattedMessage {...messages.syncFiles} values={{ count: source.fileCount }} />
        ) : (
          serviceName(sync.provider)
        )
      }
    >
      {sync.startError ? (
        <Button type="button" variant="outline" size="sm" onClick={onRetry}>
          <FormattedMessage {...messages.tryAgain} />
        </Button>
      ) : source ? (
        <SourceState source={source} />
      ) : (
        <Spinner size="sm" />
      )}
    </ServiceRow>
  );
}

export const ContentStep = observer(function ContentStep() {
  const intl = useIntl();
  const store = useWorkspaceSetupStore();
  const controller = useWorkspaceSetupController();
  const queryClient = useQueryClient();
  const [addingFrom, setAddingFrom] = useState<readonly SyncProvider[] | null>(null);
  const { organizationSlug, project } = store;
  const projectId = project?.id ?? "";
  const connections = useSyncConnections({
    organizationSlug,
    projectId,
    syncId: null,
    gitlabConnectionId: null,
    contentfulConnectionId: null,
    enabled: project !== null,
  });
  const { isAvailable } = syncForm({
    saved: null,
    draft: null,
    connections,
    content: NO_CONTENT,
    canManage: true,
    onDraftChange: () => {},
  });
  const sourcesQuery = useProjectContentSources(organizationSlug, projectId, {
    enabled: project !== null && store.syncs.length > 0,
  });
  if (!project) {
    return null;
  }

  const isUploading = store.isUploadingFiles;
  const hasFilesLeft = !store.areFilesUploaded;
  const offers = OFFERS.filter(
    ({ providers }) => !store.syncs.some((sync) => providers.includes(sync.provider)),
  );

  return (
    <>
      <WorkspaceSetupHeadline
        title={<FormattedMessage {...messages.contentTitle} values={{ project: project.name }} />}
        detail={<FormattedMessage {...messages.contentDetail} />}
      />
      <Box width="full" maxWidth="step" display="flex" flexDirection="column" spacing="3u">
        <Rows spacing="1u">
          <FileDropArea
            size="compact"
            multiple
            accept={getSupportedSourceUploadAccept()}
            maxFiles={Math.max(store.freeFileSlots, 1)}
            disabled={isUploading || store.freeFileSlots === 0}
            title={<FormattedMessage {...messages.uploadTitle} />}
            hint={<FormattedMessage {...messages.uploadHint} />}
            onFiles={(files) => void controller.addSourceFiles(files)}
          />
          {store.sourceFiles.map((entry) => (
            <SourceFileRow
              key={entry.key}
              entry={entry}
              projectLocale={project.sourceLocale}
              onRemove={() => store.removeSourceFile(entry.key)}
            />
          ))}
        </Rows>
        <Rows spacing="1.5u">
          <Rows spacing="0.5u">
            <WorkspaceSetupSectionHeading>
              <FormattedMessage {...messages.syncHeading} />
            </WorkspaceSetupSectionHeading>
            <Text size="small" tone="subtle">
              <FormattedMessage {...messages.syncHint} />
            </Text>
          </Rows>
          {connections.isError ? (
            <Row spacing="1u" alignY="center">
              <Text size="small" tone="critical" role="alert">
                <FormattedMessage {...messages.connectionsFailed} />
              </Text>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  void queryClient.invalidateQueries({
                    queryKey: ["project-content-sync", organizationSlug, project.id],
                  })
                }
              >
                <FormattedMessage {...messages.tryAgain} />
              </Button>
            </Row>
          ) : null}
          <List spacing="1u">
            {store.syncs.map((sync) => (
              <SyncRow
                key={sync.id}
                sync={sync}
                source={sourcesQuery.data?.sources.find(
                  ({ setUpIn, targetId }) => setUpIn === "sync" && targetId === sync.id,
                )}
                onRetry={() => {
                  void controller.startSync(sync.id).then(() =>
                    queryClient.invalidateQueries({
                      queryKey: projectContentSourcesQueryKey(organizationSlug, project.id),
                    }),
                  );
                }}
              />
            ))}
            {offers.map(({ id, providers }) => {
              const [provider] = providers;
              const repository = REPOSITORY_PROVIDERS.find((candidate) => candidate === provider);
              const name = repository
                ? serviceName(repository)
                : intl.formatMessage(messages.otherServices);
              return (
                <ServiceRow
                  key={id}
                  icon={
                    repository ? (
                      <OriginIcon origin={repository} />
                    ) : (
                      <IntegrationsIcon aria-hidden className="size-4" />
                    )
                  }
                  title={name}
                  detail={
                    <FormattedMessage
                      {...(repository ? REPOSITORY_HINTS[repository] : messages.otherServicesHint)}
                    />
                  }
                >
                  {!connections.isLoaded && !connections.isError ? (
                    <Spinner size="sm" />
                  ) : connections.isLoaded && providers.some((each) => isAvailable[each]) ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-label={intl.formatMessage(messages.setUpSyncOf, { service: name })}
                      onClick={() => setAddingFrom(providers)}
                    >
                      <FormattedMessage {...messages.setUpSync} />
                    </Button>
                  ) : (
                    <Button
                      variant="outline"
                      size="sm"
                      render={
                        <a
                          href={`/org/${organizationSlug}/integrations`}
                          target="_blank"
                          rel="noopener"
                          aria-label={intl.formatMessage(messages.connectService, {
                            service: name,
                          })}
                        />
                      }
                    >
                      <FormattedMessage {...messages.connect} />
                      <ArrowSquareOutIcon aria-hidden data-icon="inline-end" />
                    </Button>
                  )}
                </ServiceRow>
              );
            })}
          </List>
        </Rows>
      </Box>
      <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
        <Button
          type="button"
          size="lg"
          pending={isUploading}
          pendingLabel={<FormattedMessage {...messages.uploading} />}
          disabled={hasFilesLeft && store.filesToUpload.length === 0}
          onClick={() =>
            hasFilesLeft ? void controller.uploadSourceFiles() : store.finishContentStep()
          }
        >
          <FormattedMessage {...(hasFilesLeft ? messages.uploadAndContinue : messages.continue)} />
        </Button>
        {hasFilesLeft ? (
          <Button
            type="button"
            size="lg"
            variant="ghost"
            disabled={isUploading}
            onClick={() => store.skipContent()}
          >
            <FormattedMessage {...messages.skipForNow} />
          </Button>
        ) : null}
      </Row>
      {addingFrom ? (
        <AddSyncDialog
          organizationSlug={organizationSlug}
          projectId={project.id}
          startWith={addingFrom}
          onClose={() => setAddingFrom(null)}
        />
      ) : null}
    </>
  );
});
