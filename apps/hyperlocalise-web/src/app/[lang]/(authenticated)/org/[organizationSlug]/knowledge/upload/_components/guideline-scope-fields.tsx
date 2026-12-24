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
import { useMemo, type ReactNode } from "react";
import { CaretDownIcon, FoldersIcon, GlobeSimpleIcon, PlusIcon } from "@phosphor-icons/react";
import { observer } from "mobx-react-lite";
import { FormattedMessage, useIntl } from "react-intl";

import { ScrollArea } from "@/components/ui/scroll-area";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { SearchField } from "@/components/ui/search-field";
import {
  formatLocaleDisplayName,
  formatLocaleOptionLabel,
} from "@/lib/i18n/locale-display-names.messages";
import { COMMON_LOCALES, getLocaleFlagEmoji } from "@/lib/i18n/locales";
import { cn } from "@/lib/primitives/cn";

import { customLocaleFromQuery, matchesSearchQuery } from "../store/guideline-upload-page-store";
import { useGuidelineUploadPageStore } from "../store/guideline-upload-store-context";
import { guidelineUploadMessages as messages } from "./guideline-upload.messages";

type ProjectOption = { id: string; name: string };

/** Selected names shown in a pill before collapsing to a count. */
const MAX_PILL_NAMES = 2;

/** Filter-style pill: icon, muted label, current value, caret. */
function ScopePill({
  icon,
  label,
  value,
  active,
  invalid,
}: {
  icon: ReactNode;
  label: ReactNode;
  value: ReactNode;
  active: boolean;
  invalid?: boolean;
}) {
  return (
    <PopoverTrigger
      render={
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-invalid={invalid ? true : undefined}
          className={cn(
            "h-8 max-w-full rounded-full ps-2.5 pe-2 font-normal",
            active && "border-primary-border bg-primary-muted hover:bg-primary-muted-hover",
          )}
        />
      }
    >
      <Text tagName="span" tone="subtle" size="inherit">
        {icon}
      </Text>
      <Text tagName="span" tone="subtle" size="inherit">
        {label}
      </Text>
      <Text tagName="span" minWidth="0" lineClamp={1} weight="medium" tone="content" size="inherit">
        {value}
      </Text>
      <CaretDownIcon className="size-3.5 text-muted-foreground" />
    </PopoverTrigger>
  );
}

function SearchInput({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}) {
  return (
    <SearchField
      size="sm"
      value={value}
      onValueChange={onChange}
      label={placeholder}
      placeholder={placeholder}
    />
  );
}

function CheckRow({
  checked,
  onCheckedChange,
  children,
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  children: ReactNode;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm hover:bg-accent-muted">
      <Checkbox checked={checked} onCheckedChange={(next) => onCheckedChange(next === true)} />
      <Box tagName="span" display="flex" minWidth="0" flexSize="grow" alignY="center" spacing="1u">
        {children}
      </Box>
    </label>
  );
}

const LocalesPill = observer(function LocalesPill({ suggestions }: { suggestions: string[] }) {
  const intl = useIntl();
  const store = useGuidelineUploadPageStore();
  const { locales, localeQuery } = store;

  const options = useMemo(() => {
    const codes = new Set<string>([...COMMON_LOCALES, ...suggestions, ...locales]);
    return [...codes]
      .map((id) => ({
        id,
        label: formatLocaleDisplayName(intl, id),
        searchValue: formatLocaleOptionLabel(intl, id),
        flag: getLocaleFlagEmoji(id),
      }))
      .toSorted((a, b) => a.label.localeCompare(b.label, intl.locale));
  }, [intl, suggestions, locales]);

  const selected = options.filter((option) => locales.includes(option.id));
  const visible = options.filter((option) =>
    matchesSearchQuery(localeQuery, option.label, option.searchValue, option.id),
  );
  const customLocale = customLocaleFromQuery(
    localeQuery,
    options.map((option) => option.id),
  );

  const summary =
    selected.length === 0 ? (
      <FormattedMessage {...messages.localesAll} />
    ) : selected.length <= MAX_PILL_NAMES ? (
      selected.map((option) => option.label).join(", ")
    ) : (
      <FormattedMessage {...messages.localesCount} values={{ count: selected.length }} />
    );

  return (
    <Popover onOpenChange={(open) => !open && store.setLocaleQuery("")}>
      <ScopePill
        icon={<GlobeSimpleIcon className="size-4" />}
        label={<FormattedMessage {...messages.localesLabel} />}
        value={summary}
        active={selected.length > 0}
      />
      <PopoverContent align="start" width="lg" padding="1u" spacing="1u">
        <SearchInput
          value={localeQuery}
          onChange={(query) => store.setLocaleQuery(query)}
          placeholder={intl.formatMessage(messages.localesSearchPlaceholder)}
        />
        <Box
          display="flex"
          alignY="center"
          alignX="spaceBetween"
          paddingX="1u"
          textSize="xsmall"
          textTone="subtle"
        >
          <FormattedMessage {...messages.localesHint} />
          {selected.length > 0 ? (
            <Button
              type="button"
              variant="link"
              size="xs"

              onClick={() => store.clearLocales()}
            >
              <FormattedMessage {...messages.clear} />
            </Button>
          ) : null}
        </Box>
        <ScrollArea bleed="1u" maxHeight="medium">
          {visible.map((option) => (
            <CheckRow
              key={option.id}
              checked={locales.includes(option.id)}
              onCheckedChange={(checked) => store.toggleLocale(option.id, checked)}
            >
              {option.flag ? (
                <Text tagName="span" aria-hidden="true" lineHeight="none" size="inherit">
                  {option.flag}
                </Text>
              ) : null}
              <Text tagName="span" minWidth="0" flexSize="grow" lineClamp={1} size="inherit">
                {option.label}
              </Text>
              <Text tagName="span" size="xsmall" tone="subtle">
                {option.id}
              </Text>
            </CheckRow>
          ))}
          {customLocale ? (
            <button
              type="button"
              onClick={() => store.addCustomLocale(customLocale)}
              className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-start text-sm hover:bg-accent-muted"
            >
              <PlusIcon className="size-4 text-muted-foreground" />
              <FormattedMessage {...messages.addCustomLocale} values={{ locale: customLocale }} />
            </button>
          ) : null}
          {visible.length === 0 && !customLocale ? (
            <Box
              tagName="p"
              paddingX="1u"
              paddingY="1.5u"
              textAlign="center"
              textSize="small"
              textTone="subtle"
            >
              <FormattedMessage {...messages.noMatchingLocales} />
            </Box>
          ) : null}
        </ScrollArea>
      </PopoverContent>
    </Popover>
  );
});

const SCOPE_OPTIONS = [
  ["none", messages.projectScopeNone, messages.projectScopeNoneHint],
  ["all", messages.projectScopeAll, messages.projectScopeAllHint],
  ["selected", messages.projectScopeSelected, messages.projectScopeSelectedHint],
] as const;

const ProjectsPill = observer(function ProjectsPill({
  projects,
  loadingProjects,
}: {
  projects: ProjectOption[];
  loadingProjects: boolean;
}) {
  const intl = useIntl();
  const store = useGuidelineUploadPageStore();
  const { scope, selectedProjectIds, projectQuery } = store;
  const selected = projects.filter((project) => selectedProjectIds.includes(project.id));
  const visible = projects.filter((project) => matchesSearchQuery(projectQuery, project.name));

  const summary =
    scope === "none" ? (
      <FormattedMessage {...messages.projectScopeNone} />
    ) : scope === "all" ? (
      <FormattedMessage {...messages.projectScopeAll} />
    ) : selected.length === 0 ? (
      <FormattedMessage {...messages.projectsChooseSummary} />
    ) : selected.length <= MAX_PILL_NAMES ? (
      selected.map((project) => project.name).join(", ")
    ) : (
      <FormattedMessage {...messages.projectsCount} values={{ count: selected.length }} />
    );

  return (
    <Popover onOpenChange={(open) => !open && store.setProjectQuery("")}>
      <ScopePill
        icon={<FoldersIcon className="size-4" />}
        label={<FormattedMessage {...messages.projectScopeLabel} />}
        value={summary}
        active={scope !== "none"}
        invalid={store.showProjectRequiredError}
      />
      <PopoverContent align="start" width="lg" padding="1u" spacing="1u">
        <RadioGroup
          aria-label={intl.formatMessage(messages.projectScopeLabel)}
          variant="menu"
          value={scope}
          onValueChange={(value) => store.setScope(value)}
        >
          {SCOPE_OPTIONS.map(([value, label, hint]) => (
            <RadioGroupItem key={value} value={value} description={<FormattedMessage {...hint} />}>
              <FormattedMessage {...label} />
            </RadioGroupItem>
          ))}
        </RadioGroup>

        {scope === "selected" ? (
          <Box display="flex" flexDirection="column" spacing="1u" border="top" paddingTop="1u">
            {loadingProjects ? (
              <Skeleton height={20} width="full" />
            ) : projects.length === 0 ? (
              <Box tagName="p" paddingX="1u" paddingY="1u" textSize="small" textTone="subtle">
                <FormattedMessage {...messages.noProjects} />
              </Box>
            ) : (
              <>
                <SearchInput
                  value={projectQuery}
                  onChange={(query) => store.setProjectQuery(query)}
                  placeholder={intl.formatMessage(messages.projectsSearchPlaceholder)}
                />
                <ScrollArea bleed="1u" maxHeight="medium">
                  {visible.map((project) => (
                    <CheckRow
                      key={project.id}
                      checked={selectedProjectIds.includes(project.id)}
                      onCheckedChange={(checked) => store.toggleProject(project.id, checked)}
                    >
                      <Text
                        tagName="span"
                        minWidth="0"
                        flexSize="grow"
                        lineClamp={1}
                        size="inherit"
                      >
                        {project.name}
                      </Text>
                    </CheckRow>
                  ))}
                  {visible.length === 0 ? (
                    <Box
                      tagName="p"
                      paddingX="1u"
                      paddingY="1.5u"
                      textAlign="center"
                      textSize="small"
                      textTone="subtle"
                    >
                      <FormattedMessage {...messages.noMatchingProjects} />
                    </Box>
                  ) : null}
                </ScrollArea>
              </>
            )}
          </Box>
        ) : null}
      </PopoverContent>
    </Popover>
  );
});

/**
 * Compact "Applies to" bar for the guideline create page: locale and project
 * scope live in pill popovers so the content area keeps the full width. Reads
 * and writes scope through the page store; project data comes from the query.
 */
export const GuidelineScopeToolbar = observer(function GuidelineScopeToolbar({
  localeSuggestions,
  projects,
  loadingProjects,
}: {
  localeSuggestions: string[];
  projects: ProjectOption[];
  loadingProjects: boolean;
}) {
  const store = useGuidelineUploadPageStore();
  return (
    <Rows spacing="0.75u">
      <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
        <Box tagName="span" paddingEnd="0.5u" textSize="small" textTone="subtle">
          <FormattedMessage {...messages.appliesToHeading} />
        </Box>
        <LocalesPill suggestions={localeSuggestions} />
        <ProjectsPill projects={projects} loadingProjects={loadingProjects} />
      </Row>
      {store.showProjectRequiredError ? (
        <Text size="small" tone="critical" role="alert">
          <FormattedMessage {...messages.projectRequired} />
        </Text>
      ) : null}
    </Rows>
  );
});
