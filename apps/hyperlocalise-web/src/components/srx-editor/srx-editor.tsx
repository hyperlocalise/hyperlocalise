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

import { Column } from "@/components/ui/layout/column";
import { useState } from "react";
import { PlusIcon, TrashIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { srxEditorMessages as messages } from "@/components/srx-editor/srx-editor.messages";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text, Title } from "@/components/ui/typography";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { SrxBuiltinTemplate } from "@/lib/i18n/srx/srx-template-samples";
import {
  createEmptyBreakRule,
  createEmptyLanguageMap,
  createEmptyLanguageRule,
  loadBuiltinSrxDocument,
  type SrxDocumentModel,
  serializeSrxXml,
} from "@/lib/i18n/srx/srx-document";

type SrxEditorProps = {
  model: SrxDocumentModel;
  onChange: (model: SrxDocumentModel) => void;
  disabled?: boolean;
};

export function SrxEditor({ model, onChange, disabled }: SrxEditorProps) {
  const intl = useIntl();

  const languageRuleNames = model.languageRules.map((rule) => rule.languageName).filter(Boolean);

  const updateModel = (next: SrxDocumentModel) => {
    if (!disabled) {
      onChange(next);
    }
  };

  const [loadedTemplate, setLoadedTemplate] = useState<{
    template: SrxBuiltinTemplate;
    model: SrxDocumentModel;
  } | null>(null);
  // Cleared by the first edit, so the same template can be loaded again to undo changes.
  const currentTemplate = loadedTemplate?.model === model ? loadedTemplate.template : null;

  const loadTemplate = (template: SrxBuiltinTemplate) => {
    const loaded = loadBuiltinSrxDocument(template);
    if (loaded.ok) {
      setLoadedTemplate({ template, model: loaded.model });
      updateModel(loaded.model);
    }
  };

  return (
    <Rows spacing="2u">
      <Row spacing="1u" alignX="spaceBetween" alignY="end" wrap="wrap" constrainChildren={false}>
        <Rows spacing="0.5u">
          <Label>
            <FormattedMessage {...messages.loadTemplateLabel} />
          </Label>
          <Select
            value={currentTemplate}
            disabled={disabled}
            onValueChange={(value) => loadTemplate(value as SrxBuiltinTemplate)}
          >
            <SelectTrigger aria-label={intl.formatMessage(messages.loadTemplateLabel)} width="md">
              <SelectValue placeholder={intl.formatMessage(messages.templateDefault)} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="default">
                <FormattedMessage {...messages.templateDefault} />
              </SelectItem>
              <SelectItem value="html">
                <FormattedMessage {...messages.templateHtml} />
              </SelectItem>
              <SelectItem value="markdown">
                <FormattedMessage {...messages.templateMarkdown} />
              </SelectItem>
            </SelectContent>
          </Select>
        </Rows>
      </Row>

      <Box
        display="flex"
        alignY="start"
        spacing="1u"
        borderRadius="standard"
        border="standard"
        padding="1.5u"
      >
        <Checkbox
          id="srx-cascade"
          checked={model.cascade === "yes"}
          disabled={disabled}
          onCheckedChange={(checked) =>
            updateModel({ ...model, cascade: checked === true ? "yes" : "no" })
          }
        />
        <Rows spacing="0.25u">
          <Label htmlFor="srx-cascade" weight="regular">
            <FormattedMessage {...messages.cascadeLabel} />
          </Label>
          <Text size="xsmall" tone="subtle">
            <FormattedMessage {...messages.cascadeHint} />
          </Text>
        </Rows>
      </Box>

      <Rows spacing="1.5u">
        <Row spacing="1u" alignX="spaceBetween" alignY="center">
          <Title tagName="h4" size="xxsmall" weight="medium">
            <FormattedMessage {...messages.languageRulesHeading} />
          </Title>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled}
            onClick={() =>
              updateModel({
                ...model,
                languageRules: [...model.languageRules, createEmptyLanguageRule()],
              })
            }
          >
            <PlusIcon data-icon="inline-start" />
            <FormattedMessage {...messages.addLanguageRule} />
          </Button>
        </Row>

        {model.languageRules.map((languageRule, languageIndex) => (
          <Box
            key={languageRule.id}
            display="flex"
            flexDirection="column"
            spacing="1.5u"
            borderRadius="standard"
            border="standard"
            padding="1.5u"
          >
            <Row spacing="1u" alignY="end" wrap="wrap" constrainChildren={false}>
              <Column minWidth="12rem" alignY="end">
                <Label htmlFor={`srx-lang-name-${languageRule.id}`}>
                  <FormattedMessage {...messages.languageNameLabel} />
                </Label>
                <Input
                  id={`srx-lang-name-${languageRule.id}`}
                  font="mono"
                  disabled={disabled}
                  value={languageRule.languageName}
                  onChange={(event) => {
                    const languageRules = model.languageRules.map((item, index) =>
                      index === languageIndex
                        ? { ...item, languageName: event.target.value }
                        : item,
                    );
                    updateModel({ ...model, languageRules });
                  }}
                />
              </Column>
              {model.languageRules.length > 1 ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={disabled}
                  onClick={() =>
                    updateModel({
                      ...model,
                      languageRules: model.languageRules.filter(
                        (_, index) => index !== languageIndex,
                      ),
                    })
                  }
                >
                  <TrashIcon data-icon="inline-start" />
                  <FormattedMessage {...messages.removeLanguageRule} />
                </Button>
              ) : null}
            </Row>

            <Rows spacing="1u">
              <Text size="xsmall" weight="medium" tone="subtle">
                <FormattedMessage {...messages.rulesHeading} />
              </Text>
              {languageRule.rules.map((rule, ruleIndex) => (
                <div
                  key={rule.id}
                  className="grid gap-2 rounded-md bg-muted-faint p-2 sm:grid-cols-[minmax(0,8rem)_1fr_1fr_auto]"
                >
                  <Box>
                    <Label htmlFor={`srx-rule-break-${rule.id}`} size="xsmall">
                      <FormattedMessage {...messages.breakLabel} />
                    </Label>
                    <Select
                      disabled={disabled}
                      value={rule.break}
                      onValueChange={(value) => {
                        const languageRules = model.languageRules.map((item, li) =>
                          li === languageIndex
                            ? {
                                ...item,
                                rules: item.rules.map((r, ri) =>
                                  ri === ruleIndex ? { ...r, break: value as "yes" | "no" } : r,
                                ),
                              }
                            : item,
                        );
                        updateModel({ ...model, languageRules });
                      }}
                    >
                      <SelectTrigger id={`srx-rule-break-${rule.id}`} size="sm" textSize="xsmall">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="yes">
                          <FormattedMessage {...messages.breakYes} />
                        </SelectItem>
                        <SelectItem value="no">
                          <FormattedMessage {...messages.breakNo} />
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </Box>
                  <Box>
                    <Label htmlFor={`srx-rule-before-${rule.id}`} size="xsmall">
                      <FormattedMessage {...messages.beforeBreakLabel} />
                    </Label>
                    <Input
                      id={`srx-rule-before-${rule.id}`}
                      font="mono"
                      disabled={disabled}
                      spellCheck={false}
                      value={rule.beforeBreak}
                      onChange={(event) => {
                        const languageRules = model.languageRules.map((item, li) =>
                          li === languageIndex
                            ? {
                                ...item,
                                rules: item.rules.map((r, ri) =>
                                  ri === ruleIndex ? { ...r, beforeBreak: event.target.value } : r,
                                ),
                              }
                            : item,
                        );
                        updateModel({ ...model, languageRules });
                      }}
                    />
                  </Box>
                  <Box>
                    <Label htmlFor={`srx-rule-after-${rule.id}`} size="xsmall">
                      <FormattedMessage {...messages.afterBreakLabel} />
                    </Label>
                    <Input
                      id={`srx-rule-after-${rule.id}`}
                      font="mono"
                      disabled={disabled}
                      spellCheck={false}
                      value={rule.afterBreak}
                      onChange={(event) => {
                        const languageRules = model.languageRules.map((item, li) =>
                          li === languageIndex
                            ? {
                                ...item,
                                rules: item.rules.map((r, ri) =>
                                  ri === ruleIndex ? { ...r, afterBreak: event.target.value } : r,
                                ),
                              }
                            : item,
                        );
                        updateModel({ ...model, languageRules });
                      }}
                    />
                  </Box>
                  <Row spacing="0" alignY="end" width="auto">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      disabled={disabled || languageRule.rules.length <= 1}
                      aria-label={intl.formatMessage(messages.removeRule)}
                      onClick={() => {
                        const languageRules = model.languageRules.map((item, li) =>
                          li === languageIndex
                            ? {
                                ...item,
                                rules: item.rules.filter((_, ri) => ri !== ruleIndex),
                              }
                            : item,
                        );
                        updateModel({ ...model, languageRules });
                      }}
                    >
                      <TrashIcon className="size-4" />
                    </Button>
                  </Row>
                </div>
              ))}
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="self-start"
                disabled={disabled}
                onClick={() => {
                  const languageRules = model.languageRules.map((item, li) =>
                    li === languageIndex
                      ? { ...item, rules: [...item.rules, createEmptyBreakRule()] }
                      : item,
                  );
                  updateModel({ ...model, languageRules });
                }}
              >
                <PlusIcon data-icon="inline-start" />
                <FormattedMessage {...messages.addRule} />
              </Button>
            </Rows>
          </Box>
        ))}
      </Rows>

      <Rows spacing="1.5u">
        <Box>
          <Title tagName="h4" size="xxsmall" weight="medium">
            <FormattedMessage {...messages.mapsHeading} />
          </Title>
          <Text size="xsmall" tone="subtle">
            <FormattedMessage {...messages.mapsHint} />
          </Text>
        </Box>
        {model.languageMaps.map((map, mapIndex) => (
          <div
            key={map.id}
            className="grid gap-2 rounded-md border p-2 sm:grid-cols-[1fr_1fr_auto]"
          >
            <Box>
              <Label htmlFor={`srx-map-pattern-${map.id}`} size="xsmall">
                <FormattedMessage {...messages.patternLabel} />
              </Label>
              <Input
                id={`srx-map-pattern-${map.id}`}
                font="mono"
                disabled={disabled}
                spellCheck={false}
                value={map.languagePattern}
                onChange={(event) => {
                  const languageMaps = model.languageMaps.map((item, index) =>
                    index === mapIndex ? { ...item, languagePattern: event.target.value } : item,
                  );
                  updateModel({ ...model, languageMaps });
                }}
              />
            </Box>
            <Box>
              <Label htmlFor={`srx-map-target-${map.id}`} size="xsmall">
                <FormattedMessage {...messages.targetRuleLabel} />
              </Label>
              <Select
                disabled={disabled}
                value={map.languageRuleName || undefined}
                onValueChange={(value) => {
                  const languageMaps = model.languageMaps.map((item, index) =>
                    index === mapIndex ? { ...item, languageRuleName: value ?? "" } : item,
                  );
                  updateModel({ ...model, languageMaps });
                }}
              >
                <SelectTrigger id={`srx-map-target-${map.id}`} size="sm" textSize="xsmall">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {languageRuleNames.map((name) => (
                    <SelectItem key={name} value={name}>
                      {name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Box>
            <Row spacing="0" alignY="end" width="auto">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                disabled={disabled}
                aria-label={intl.formatMessage(messages.removeMap)}
                onClick={() =>
                  updateModel({
                    ...model,
                    languageMaps: model.languageMaps.filter((_, index) => index !== mapIndex),
                  })
                }
              >
                <TrashIcon className="size-4" />
              </Button>
            </Row>
          </div>
        ))}
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="self-start"
          disabled={disabled}
          onClick={() =>
            updateModel({
              ...model,
              languageMaps: [
                ...model.languageMaps,
                createEmptyLanguageMap(languageRuleNames[0] ?? "Default"),
              ],
            })
          }
        >
          <PlusIcon data-icon="inline-start" />
          <FormattedMessage {...messages.addMap} />
        </Button>
      </Rows>

      <Collapsible>
        <CollapsibleTrigger
          render={
            <Button type="button" variant="ghost" size="sm" className="self-start px-0">
              <FormattedMessage {...messages.viewXml} />
            </Button>
          }
        />
        <CollapsibleContent>
          <Box paddingTop="1u">
            <Textarea
              readOnly
              aria-label={intl.formatMessage(messages.generatedXml)}
              font="mono"
              minHeight="large"
              value={serializeSrxXml(model)}
              spellCheck={false}
            />
          </Box>
        </CollapsibleContent>
      </Collapsible>
    </Rows>
  );
}
