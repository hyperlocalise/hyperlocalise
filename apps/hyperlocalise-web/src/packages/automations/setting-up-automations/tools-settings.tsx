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
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import {
  Sheet,
  SheetBody,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { StatusBadge } from "@/components/ui/status-badge";
import { Text, Title } from "@/components/ui/typography";
import { EditOnly, useViewOnly } from "@/components/ui/view-only-fields";
import { listWorkspaceAutomationSkillNamesByTool } from "@/lib/agents/workspace-automation-skills";
import type { WorkspaceAutomationFormState } from "@/lib/agents/workspace-automation-view-model";
import { AutomationIconTile } from "@/packages/automations/tracking-automations/automation-icon-tile";

import { AddTool } from "./add-tool";
import type { AutomationConnections } from "./automation-connections";
import { automationEditorMessages as editorMessages } from "./automation-editor.messages";
import type {
  AutomationToolId,
  AutomationToolSettings,
  ConnectedAutomationTool,
} from "./automation-tool";
import {
  AUTOMATION_TOOL_GROUPS,
  AUTOMATION_TOOLS,
  isToolConnected,
  needsConnection,
  type AutomationToolDefinition,
} from "./automation-tools";
import { automationToolsMessages as messages } from "./automation-tools.messages";
import { ContentfulSettings } from "./contentful-settings";
import { EditorSection } from "./editor-section";
import { EmailSettings } from "./email-settings";
import { MissingIcon, ToolRow, ToolRowContext } from "./tool-row";
import { ToolRowValues, type LocalAutomationTool } from "./tool-row-values";
import { NoConnection, ToolNote } from "./tool-values";

/** What the app connects to the workspace. */
export type ConnectedToolParts = {
  /** The values in the row of a tool that loads something of its own. */
  renderToolValues: (tool: ConnectedAutomationTool, settings: AutomationToolSettings) => ReactNode;
  /** All settings of a tool that loads something of its own, for the sheet. */
  renderToolSettings: (
    tool: ConnectedAutomationTool,
    settings: AutomationToolSettings,
  ) => ReactNode;
  /** Keeps the tools in the list in step with their services. It shows nothing. */
  renderToolDefaults?: (settings: AutomationToolSettings) => ReactNode;
  renderIntegrationsLink: (words: ReactNode) => ReactNode;
  /** Goes to where services are connected, without losing what isn't saved. */
  onConnectService?: () => void;
  /** The link to the workspace's guideline, which a button draws. */
  guidelineLink: ReactElement;
};

/** The tools that show everything in their row. */
const TOOLS_WITHOUT_SETTINGS: ReadonlySet<AutomationToolId> = new Set([
  "guideline",
  "github",
  "gitlab",
  "bitbucket",
  "github_sync",
  "github_comment",
  "crowdin",
  "create_job",
  "translate_with_agent",
  "list_queries",
  "create_query",
  "mcp",
  "semrush",
  "zernio",
  "ahrefs",
  "web_search",
  "loops",
]);

const LOCAL_TOOLS: ReadonlySet<AutomationToolId> = new Set<LocalAutomationTool>([
  "guideline",
  "github",
  "gitlab",
  "bitbucket",
  "github_sync",
  "github_comment",
  "email",
  "contentful",
  "loops",
  "crowdin",
  "create_job",
  "translate_with_agent",
  "list_queries",
  "create_query",
  "mcp",
  "semrush",
  "zernio",
  "ahrefs",
  "web_search",
]);

function isLocal(
  tool: AutomationToolDefinition,
): tool is AutomationToolDefinition & { id: LocalAutomationTool } {
  return LOCAL_TOOLS.has(tool.id);
}

/** The tools of an automation, each on one row, and the list to add one from. */
export function ToolsSettings({
  connections,
  disabled,
  errors,
  form,
  unsaved = false,
  guidelineLink,
  knowledgeAvailable,
  onChange,
  onConnectService,
  renderIntegrationsLink,
  renderToolDefaults,
  renderToolSettings,
  renderToolValues,
}: ConnectedToolParts & {
  connections: AutomationConnections;
  disabled?: boolean;
  errors: Record<string, string | undefined>;
  form: WorkspaceAutomationFormState;
  /** Says "Not saved" beside the title. */
  unsaved?: boolean;
  /** The workspace has a guideline that automations may use. */
  knowledgeAvailable: boolean;
  onChange: (next: WorkspaceAutomationFormState) => void;
}) {
  const intl = useIntl();
  const viewOnly = useViewOnly();
  // Which tool the sheet shows. It stays set while the sheet closes, so that it doesn't go blank.
  const [shownId, setShownId] = useState<AutomationToolId | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);

  const project = connections.projects.find(({ id }) => id === form.projectId);
  const settings: AutomationToolSettings = {
    form,
    errors,
    disabled,
    onChange,
    projectSourceLocale: project?.sourceLocale,
    projectTargetLocales: project?.targetLocales,
  };
  const skillTools = listWorkspaceAutomationSkillNamesByTool(form.skillIds);
  const added = AUTOMATION_TOOLS.filter((tool) => tool.isAdded(form));
  const unconnected = added.filter((tool) => needsConnection(tool, form, connections));
  const shown = AUTOMATION_TOOLS.find(({ id }) => id === shownId);

  function errorsOf({ id, errorKeys = [] }: AutomationToolDefinition) {
    // The GitHub tool above it shows what is wrong with the repository.
    if (id === "github_comment" && form.githubEnabled) return [];
    return errorKeys.flatMap((key) => errors[key] ?? []);
  }

  function skillsOf({ skillTool }: AutomationToolDefinition) {
    return (skillTool && skillTools.get(skillTool)) ?? [];
  }

  function valuesOf(tool: AutomationToolDefinition) {
    if (isToolConnected(tool, connections) === false) {
      return viewOnly ? (
        <NoConnection />
      ) : (
        <Box paddingX="1u" paddingY="0.5u">
          <Row spacing="1u" alignY="center" textSize="small">
            <MissingIcon />
            {renderIntegrationsLink(<FormattedMessage {...messages.connectService} />)}
          </Row>
        </Box>
      );
    }
    if (tool.id === "guideline") {
      return (
        <>
          <ToolNote>{intl.formatMessage(tool.description)}</ToolNote>
          <Button type="button" variant="outline" size="xs" render={guidelineLink}>
            <FormattedMessage {...editorMessages.openGuideline} />
          </Button>
        </>
      );
    }
    return isLocal(tool) ? (
      <ToolRowValues tool={tool} connections={connections} settings={settings} />
    ) : (
      renderToolValues(tool.id as ConnectedAutomationTool, settings)
    );
  }

  function settingsOf(tool: AutomationToolDefinition) {
    if (!isLocal(tool)) return renderToolSettings(tool.id as ConnectedAutomationTool, settings);
    switch (tool.id) {
      case "contentful":
        return (
          <ContentfulSettings connections={connections.contentfulConnections} settings={settings} />
        );
      case "email":
        return (
          <EmailSettings
            emailProviderConnected={connections.emailProviderConnected}
            settings={settings}
          />
        );
      default:
        return null;
    }
  }

  return (
    <EditorSection
      title={intl.formatMessage(editorMessages.toolsSection)}
      unsaved={unsaved}
      titleEnd={
        unconnected.length > 0 ? (
          <StatusBadge
            status={unconnected.some((tool) => errorsOf(tool).length > 0) ? "failed" : "waiting"}
          >
            <FormattedMessage {...messages.needConnection} values={{ count: unconnected.length }} />
          </StatusBadge>
        ) : undefined
      }
    >
      {renderToolDefaults?.(settings)}
      <Box overflow="hidden" borderRadius="panel" border="standard" background="surface">
        <Rows spacing="0" dividers>
          {AUTOMATION_TOOL_GROUPS.map((group) => {
            const tools = added.filter((tool) => tool.group === group.id);
            if (tools.length === 0) return null;
            const title = intl.formatMessage(group.title);
            return (
              <Box key={group.id} paddingBottom="0.5u">
                <Box paddingX="1.5u" paddingTop="1.5u" paddingBottom="0.5u">
                  <Title tagName="h3" typographyRole="label-title" tone="subtle">
                    {title}
                  </Title>
                </Box>
                <Rows tagName="ul" spacing="0" aria-label={title}>
                  {tools.map((tool) => (
                    <ToolRow
                      key={tool.id}
                      icon={tool.icon}
                      tone={tool.tone}
                      name={intl.formatMessage(tool.name)}
                      skills={skillsOf(tool)}
                      errors={errorsOf(tool)}
                      disabled={disabled}
                      removeLabel={intl.formatMessage(tool.removeLabel)}
                      onRemove={() => onChange(tool.remove(form))}
                      onOpenSettings={
                        TOOLS_WITHOUT_SETTINGS.has(tool.id)
                          ? undefined
                          : () => {
                              setShownId(tool.id);
                              setSheetOpen(true);
                            }
                      }
                    >
                      {valuesOf(tool)}
                    </ToolRow>
                  ))}
                </Rows>
              </Box>
            );
          })}
          <EditOnly>
            <Box padding="1u">
              <AddTool
                connections={connections}
                knowledgeAvailable={knowledgeAvailable}
                settings={settings}
                onConnect={onConnectService}
              />
            </Box>
          </EditOnly>
        </Rows>
      </Box>

      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent size="lg">
          {shown ? (
            <>
              <SheetHeader>
                <Row spacing="1.5u" alignY="center">
                  <AutomationIconTile tone={shown.tone}>{shown.icon}</AutomationIconTile>
                  <SheetTitle>{intl.formatMessage(shown.name)}</SheetTitle>
                </Row>
                <SheetDescription>{intl.formatMessage(shown.description)}</SheetDescription>
              </SheetHeader>
              <SheetBody>
                <ToolRowContext value={{ disabled, failed: errorsOf(shown).length > 0 }}>
                  {settingsOf(shown)}
                </ToolRowContext>
              </SheetBody>
              <SheetFooter layout="row" divider>
                {skillsOf(shown).length > 0 ? (
                  <Box minWidth="0" flexSize="grow">
                    <Text size="small" tone="subtle" wrapStyle="pretty">
                      {intl.formatMessage(messages.fromSkillHint, {
                        count: skillsOf(shown).length,
                        skills: intl.formatList(skillsOf(shown), { type: "conjunction" }),
                      })}
                    </Text>
                  </Box>
                ) : null}
                <SheetClose render={<Button type="button" variant="outline" />}>
                  <FormattedMessage {...messages.done} />
                </SheetClose>
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </EditorSection>
  );
}
