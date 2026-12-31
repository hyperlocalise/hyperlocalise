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
import { useState, type ReactElement } from "react";
import { FingerprintIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { FailureNotice } from "@/components/ui/failure-notice";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List, ListItem } from "@/components/ui/list";
import { LoadError } from "@/components/ui/load-error";
import { LoadingRows } from "@/components/ui/loading-shapes";
import { PageHeader } from "@/components/ui/page-header";
import { Section } from "@/components/ui/section";
import { StatusBadge, type StatusKind } from "@/components/ui/status-badge";
import { Text } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";
import { SettingsPageBody } from "@/packages/workspace/browsing-settings/settings-layout";

import type { SignInItem, SignInItemStatus, SignInSetup, SignInStep } from "./sign-in-setup";
import { signInMessages as messages } from "./sign-in.messages";

type StepWords = {
  title: MessageDescriptor;
  description: MessageDescriptor;
  add: MessageDescriptor;
  empty: MessageDescriptor;
  active: MessageDescriptor;
};

const STEPS = [
  {
    step: "domains",
    items: (setup: SignInSetup) => setup.domains,
    words: {
      title: messages.domainsTitle,
      description: messages.domainsDescription,
      add: messages.domainsAdd,
      empty: messages.domainsEmpty,
      active: messages.statusVerified,
    },
  },
  {
    step: "single_sign_on",
    items: (setup: SignInSetup) => setup.singleSignOn,
    words: {
      title: messages.singleSignOnTitle,
      description: messages.singleSignOnDescription,
      add: messages.singleSignOnAdd,
      empty: messages.singleSignOnEmpty,
      active: messages.statusConnected,
    },
  },
  {
    step: "user_sync",
    items: (setup: SignInSetup) => setup.userSync,
    words: {
      title: messages.userSyncTitle,
      description: messages.userSyncDescription,
      add: messages.userSyncAdd,
      empty: messages.userSyncEmpty,
      active: messages.statusConnected,
    },
  },
] as const satisfies readonly {
  step: SignInStep;
  items: (setup: SignInSetup) => SignInItem[];
  words: StepWords;
}[];

const STATUS_KINDS: Record<SignInItemStatus, StatusKind> = {
  active: "done",
  pending: "waiting",
  problem: "problem",
};

export type SignInPageViewProps = {
  setup: SignInSetup | undefined;
  isError: boolean;
  onRetry: () => void;
  /** Leaves for the setup page of one step. */
  onOpenSetup: (step: SignInStep) => Promise<void>;
  renderContactLink: () => ReactElement;
};

/** Where admins connect their company's domain, identity provider and directory. */
export function SignInPageView({
  setup,
  isError,
  onRetry,
  onOpenSetup,
  renderContactLink,
}: SignInPageViewProps) {
  return (
    <SettingsPageBody width="wide" data-testid="page-sign-in">
      <Rows spacing="4u">
        <PageHeader
          titleVisibility="visible"
          title={<FormattedMessage {...messages.pageTitle} />}
          description={<FormattedMessage {...messages.pageDescription} />}
        />
        {setup ? (
          setup.available ? (
            <SignInSteps setup={setup} onOpenSetup={onOpenSetup} />
          ) : (
            <EnterpriseOnly renderContactLink={renderContactLink} />
          )
        ) : isError ? (
          <LoadError title={<FormattedMessage {...messages.loadFailed} />} onRetry={onRetry} />
        ) : (
          <LoadingRows
            label={<FormattedMessage {...messages.loading} />}
            rows={3}
            density="two-lines"
            value
            flush
          />
        )}
      </Rows>
    </SettingsPageBody>
  );
}

function EnterpriseOnly({ renderContactLink }: Pick<SignInPageViewProps, "renderContactLink">) {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <FingerprintIcon />
        </EmptyMedia>
        <EmptyTitle>
          <FormattedMessage {...messages.enterpriseTitle} />
        </EmptyTitle>
        <EmptyDescription>
          <FormattedMessage {...messages.enterpriseDescription} />
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button render={renderContactLink()}>
          <FormattedMessage {...messages.contactSales} />
        </Button>
      </EmptyContent>
    </Empty>
  );
}

function SignInSteps({
  setup,
  onOpenSetup,
}: {
  setup: SignInSetup;
  onOpenSetup: SignInPageViewProps["onOpenSetup"];
}) {
  const intl = useIntl();
  const [failedStep, setFailedStep] = useState<SignInStep | null>(null);
  const open = useAction({
    onStart: () => setFailedStep(null),
    run: onOpenSetup,
    onFail: (step: SignInStep) => setFailedStep(step),
  });

  return STEPS.map(({ step, items, words }) => {
    const connected = items(setup);
    return (
      <Section
        key={step}
        title={<FormattedMessage {...words.title} />}
        description={<FormattedMessage {...words.description} />}
        actions={
          <Button
            type="button"
            variant="outline"
            pending={open.input === step}
            disabled={open.isPending}
            aria-label={
              connected.length > 0
                ? intl.formatMessage(messages.manageLabel, {
                    name: intl.formatMessage(words.title),
                  })
                : undefined
            }
            onClick={() => open.start(step)}
          >
            <FormattedMessage {...(connected.length > 0 ? messages.manage : words.add)} />
          </Button>
        }
      >
        {failedStep === step ? (
          <FailureNotice
            title={intl.formatMessage(messages.openFailed)}
            reason={open.error?.message}
            onDismiss={() => setFailedStep(null)}
          />
        ) : null}
        {connected.length > 0 ? (
          <List variant="divided" frame="outline">
            {connected.map((item) => (
              <ListItem key={item.id}>
                <Row spacing="1.5u" alignX="spaceBetween" alignY="center">
                  <Text tagName="span" size="small" breakBehavior="word">
                    {item.name}
                  </Text>
                  <StatusBadge status={STATUS_KINDS[item.status]}>
                    <FormattedMessage {...statusMessage(item.status, words.active)} />
                  </StatusBadge>
                </Row>
              </ListItem>
            ))}
          </List>
        ) : (
          <StatusBadge status="queued">
            <FormattedMessage {...words.empty} />
          </StatusBadge>
        )}
      </Section>
    );
  });
}

function statusMessage(status: SignInItemStatus, active: MessageDescriptor) {
  if (status === "active") return active;
  return status === "pending" ? messages.statusPending : messages.statusProblem;
}
