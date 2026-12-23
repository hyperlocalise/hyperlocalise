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
import {
  ArrowRightIcon,
  BracketsCurlyIcon,
  FunnelSimpleIcon,
  LinkSimpleIcon,
  PlusIcon,
  SealCheckIcon,
} from "@phosphor-icons/react";
import { FormattedMessage } from "react-intl";

import { Button } from "@/components/ui/button";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";

import {
  WorkspaceEmptyState,
  WorkspaceEmptyStateLine,
  WorkspaceEmptyStateMark,
  WorkspaceEmptyStateRows,
  WorkspaceEmptyStateSheet,
} from "../../_components/workspace-empty-state";
import { webhooksPageContentMessages as messages } from "./webhooks-page-content.messages";

const WEBHOOK_SKETCH = [
  { event: "w-20", payload: "w-12" },
  { event: "w-14", payload: "w-16" },
  { event: "w-16", payload: "w-14" },
  { event: "w-12", payload: "w-16" },
] as const;

/** Decorative sketch: the unicorn sends each workspace event on to another system. */
function WebhookPreview() {
  return (
    <WorkspaceEmptyStateSheet>
      <WorkspaceEmptyStateRows
        rows={WEBHOOK_SKETCH}
        renderRow={({ event, payload }, delay) => (
          <>
            <WorkspaceEmptyStateLine width={event} />
            <ArrowRightIcon className="size-3 shrink-0 text-muted-foreground rtl:rotate-180" />
            <WorkspaceEmptyStateLine width={payload} delay={delay} />
            <WorkspaceEmptyStateMark delay={delay}>
              <BracketsCurlyIcon weight="bold" className="size-3 text-foreground" />
            </WorkspaceEmptyStateMark>
          </>
        )}
      />
    </WorkspaceEmptyStateSheet>
  );
}

export function WebhooksEmptyState({ onAdd }: { onAdd: () => void }) {
  return (
    <WorkspaceEmptyState
      title={<FormattedMessage {...messages.emptyTitle} />}
      description={
        <Rows tagName="span" spacing="1u">
          <Text tagName="span" size="inherit" tone="inherit">
            <FormattedMessage {...messages.emptyDescription} />
          </Text>
          <Text tagName="span" size="inherit" tone="inherit">
            <FormattedMessage {...messages.emptySecurityNote} />
          </Text>
        </Rows>
      }
      preview={<WebhookPreview />}
      features={[
        {
          icon: LinkSimpleIcon,
          title: <FormattedMessage {...messages.emptyStepOne} />,
          description: <FormattedMessage {...messages.emptyStepOneDescription} />,
        },
        {
          icon: FunnelSimpleIcon,
          title: <FormattedMessage {...messages.emptyStepTwo} />,
          description: <FormattedMessage {...messages.emptyStepTwoDescription} />,
        },
        {
          icon: SealCheckIcon,
          title: <FormattedMessage {...messages.emptyStepThree} />,
          description: <FormattedMessage {...messages.emptyStepThreeDescription} />,
        },
      ]}
      action={
        <Button type="button" onClick={onAdd}>
          <PlusIcon data-icon="inline-start" />
          <FormattedMessage {...messages.emptyAddEndpoint} />
        </Button>
      }
    />
  );
}
