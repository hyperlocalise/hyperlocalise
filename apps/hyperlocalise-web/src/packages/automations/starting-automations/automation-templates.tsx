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
import { useMemo, useState, type ComponentProps } from "react";
import { FormattedMessage } from "react-intl";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Grid } from "@/components/ui/layout/grid";
import { Section } from "@/components/ui/section";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { AutomationLinkRenderer } from "@/packages/automations/tracking-automations/tracked-automation";

import {
  categoriesOfTemplates,
  type AutomationTemplate,
  type AutomationTemplateCategory,
} from "./automation-template";
import { AutomationTemplateCard } from "./automation-template-card";
import { automationTemplatesMessages as messages } from "./automation-templates.messages";
import { WorkflowTemplateCards } from "./workflow-template-cards";

/** The Templates tab that lists workflow templates; the other tabs are agent template categories. */
const WORKFLOW_TEMPLATES_TAB = "workflows";

type TemplateTab = AutomationTemplateCategory | typeof WORKFLOW_TEMPLATES_TAB;

/** How many templates show before "Show all", so the page stays a choice and not a catalogue. */
const COLLAPSED_TEMPLATE_COUNT = 6;

const TEMPLATE_CATEGORY_MESSAGES = {
  popular: messages.categoryPopular,
  "source-content": messages.categorySourceContent,
  marketing: messages.categoryMarketing,
  "translation-delivery": messages.categoryTranslationDelivery,
  quality: messages.categoryQuality,
  release: messages.categoryRelease,
} as const;

/**
 * Templates to begin from. They open on the workflows where workflows are offered, with the
 * categories of the agent templates beside them.
 */
export function AutomationTemplates({
  templates,
  workflows,
  renderLink,
}: {
  templates: readonly AutomationTemplate[];
  /** The workflow templates. Leave it out where workflows aren't offered. */
  workflows?: ComponentProps<typeof WorkflowTemplateCards>;
  renderLink: AutomationLinkRenderer;
}) {
  const [templateTab, setTemplateTab] = useState<TemplateTab>(
    workflows ? WORKFLOW_TEMPLATES_TAB : "popular",
  );
  const [showAllTemplates, setShowAllTemplates] = useState(false);

  const templateCategoryTabs = useMemo(() => categoriesOfTemplates(templates), [templates]);
  const categoryTemplates = useMemo(
    () =>
      templateTab === WORKFLOW_TEMPLATES_TAB
        ? []
        : templates.filter((template) => template.categories.includes(templateTab)),
    [templateTab, templates],
  );
  const tabCount = templateCategoryTabs.length + (workflows ? 1 : 0);
  const shownTemplates = showAllTemplates
    ? categoryTemplates
    : categoryTemplates.slice(0, COLLAPSED_TEMPLATE_COUNT);

  return (
    <Section
      title={<FormattedMessage {...messages.templatesTitle} />}
      description={
        <FormattedMessage
          {...(workflows ? messages.templatesDescription : messages.templatesAgentDescription)}
        />
      }
    >
      <Tabs
        value={templateTab}
        onValueChange={(value) => {
          setTemplateTab(value as TemplateTab);
          setShowAllTemplates(false);
        }}
        spacing="3u"
      >
        {tabCount > 1 ? (
          <TabsList>
            {workflows ? (
              <TabsTrigger value={WORKFLOW_TEMPLATES_TAB}>
                <FormattedMessage {...messages.workflowTemplatesTab} />
              </TabsTrigger>
            ) : null}
            {templateCategoryTabs.map((category) => (
              <TabsTrigger key={category} value={category}>
                <FormattedMessage {...TEMPLATE_CATEGORY_MESSAGES[category]} />
              </TabsTrigger>
            ))}
          </TabsList>
        ) : null}
        {templateTab === WORKFLOW_TEMPLATES_TAB && workflows ? (
          <WorkflowTemplateCards {...workflows} />
        ) : (
          <Grid columns={{ base: 1, medium: 2 }} spacing="2u">
            {shownTemplates.map((template) => (
              <AutomationTemplateCard
                key={template.id}
                renderLink={renderLink}
                template={template}
              />
            ))}
          </Grid>
        )}
      </Tabs>
      {categoryTemplates.length > COLLAPSED_TEMPLATE_COUNT ? (
        <Box>
          <Button variant="outline" onClick={() => setShowAllTemplates((shown) => !shown)}>
            {showAllTemplates ? (
              <FormattedMessage {...messages.showFewerTemplates} />
            ) : (
              <FormattedMessage
                {...messages.showAllTemplates}
                values={{ count: categoryTemplates.length }}
              />
            )}
          </Button>
        </Box>
      ) : null}
    </Section>
  );
}
