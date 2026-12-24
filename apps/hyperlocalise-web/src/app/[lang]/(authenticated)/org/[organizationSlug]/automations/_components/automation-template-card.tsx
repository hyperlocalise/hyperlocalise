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
import type { ReactNode } from "react";
import { FormattedMessage } from "react-intl";

import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/typography";
import type { WorkspaceAutomationTemplate } from "@/lib/agents/workspace-automation-templates";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";

import { AutomationIconTile } from "./automation-icon-tile";
import { AutomationTemplateFlow, AutomationTemplateTriggerIcon } from "./automation-template-flow";
import { automationsPageViewMessages } from "./automations-page-view.messages";

export type AutomationsLinkRenderer = (props: {
  href: string;
  children: ReactNode;
  className?: string;
}) => ReactNode;

export function defaultRenderAutomationLink({
  href,
  children,
  className,
}: Parameters<AutomationsLinkRenderer>[0]) {
  return (
    <OrgNavLink href={href} className={className}>
      {children}
    </OrgNavLink>
  );
}

export function AutomationTemplateCard({
  automationsBasePath,
  renderAutomationLink,
  template,
}: {
  automationsBasePath: string;
  renderAutomationLink: AutomationsLinkRenderer;
  template: WorkspaceAutomationTemplate;
}) {
  const card = (
    <Card size="sm" background="muted" interactive={template.activatable}>
      <CardContent>
        <Row spacing="1.5u" alignY="start">
          <AutomationIconTile tone="trigger" className="size-10 rounded-full">
            <AutomationTemplateTriggerIcon template={template} />
          </AutomationIconTile>
          <Rows spacing="1u" minWidth="0">
            <Row spacing="1u" alignY="start">
              <CardTitle>{template.name}</CardTitle>
              {template.activatable ? null : (
                <Badge variant="outline">
                  <FormattedMessage {...automationsPageViewMessages.comingSoon} />
                </Badge>
              )}
            </Row>
            <Text lineClamp={2} size="small" tone="subtle" wrapStyle="pretty">
              {template.description}
            </Text>
            <AutomationTemplateFlow template={template} />
          </Rows>
        </Row>
      </CardContent>
    </Card>
  );

  if (!template.activatable) {
    return card;
  }

  return renderAutomationLink({
    href: `${automationsBasePath}/new?template=${template.id}`,
    className:
      "rounded-2xl focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
    children: card,
  });
}
