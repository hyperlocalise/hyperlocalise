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
import { FormattedMessage, useIntl } from "react-intl";

import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import { FilterField, FilterSelectTrigger } from "@/components/ui/filter-field";
import { Grid } from "@/components/ui/layout/grid";
import { Select, SelectContent, SelectItem, SelectValue } from "@/components/ui/select";

import { glossaryFindTermsMessages as messages } from "../glossary-find-terms.messages";

import type { GlossaryTermSearch } from "../glossary-term-search";

const ALL_PROJECTS = "all";
const MINIMUM_USES = [2, 3, 5, 10, 25, 50];
const MAX_WORDS = [1, 2, 3, 4, 5, 6];

/** Where to look, and how common and how long a phrase must be. */
export function TermSearchFields({
  projects,
  search,
  files,
  filesFailed,
  onChange,
}: {
  projects: readonly { projectId: string; projectName: string }[];
  search: GlossaryTermSearch;
  files: readonly string[];
  filesFailed: boolean;
  onChange: (change: Partial<GlossaryTermSearch>) => void;
}) {
  const intl = useIntl();
  const project = projects.find(({ projectId }) => projectId === search.projectId);
  return (
    <Grid columns={{ base: 1, small: 2, large: 4 }} spacing="1.5u">
      <FilterField
        label={intl.formatMessage(messages.project)}
        renderControl={(controlProps) => (
          <Select
            value={project?.projectId ?? ALL_PROJECTS}
            onValueChange={(projectId) =>
              onChange({
                projectId: projectId === ALL_PROJECTS ? null : projectId,
                sourcePath: null,
              })
            }
          >
            <FilterSelectTrigger {...controlProps}>
              <SelectValue>
                {project?.projectName ?? intl.formatMessage(messages.allProjects)}
              </SelectValue>
            </FilterSelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_PROJECTS} label={intl.formatMessage(messages.allProjects)}>
                {intl.formatMessage(messages.allProjects)}
              </SelectItem>
              {projects.map(({ projectId, projectName }) => (
                <SelectItem key={projectId} value={projectId} label={projectName}>
                  {projectName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      />
      {project ? (
        <FileFilter
          // A new project starts with an empty search field.
          key={project.projectId}
          files={files}
          filesFailed={filesFailed}
          value={search.sourcePath}
          onChange={(next) => onChange({ sourcePath: next })}
        />
      ) : null}
      <NumberFilter
        label={intl.formatMessage(messages.minimumUses)}
        value={search.minOccurrences}
        options={MINIMUM_USES}
        format={(count) => intl.formatMessage(messages.minimumUsesValue, { count })}
        onChange={(minOccurrences) => onChange({ minOccurrences })}
      />
      <NumberFilter
        label={intl.formatMessage(messages.maxWords)}
        value={search.maxWords}
        options={MAX_WORDS}
        format={(count) => intl.formatMessage(messages.maxWordsValue, { count })}
        onChange={(maxWords) => onChange({ maxWords })}
      />
    </Grid>
  );
}

function NumberFilter({
  label,
  value,
  options,
  format,
  onChange,
}: {
  label: string;
  value: number;
  options: readonly number[];
  format: (value: number) => string;
  onChange: (value: number) => void;
}) {
  return (
    <FilterField
      label={label}
      renderControl={(controlProps) => (
        <Select
          value={String(value)}
          onValueChange={(next) => {
            if (next) onChange(Number(next));
          }}
        >
          <FilterSelectTrigger {...controlProps}>
            <SelectValue>{format(value)}</SelectValue>
          </FilterSelectTrigger>
          <SelectContent>
            {options.map((option) => (
              <SelectItem key={option} value={String(option)} label={format(option)}>
                {format(option)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    />
  );
}

function FileFilter({
  files,
  filesFailed,
  value,
  onChange,
}: {
  files: readonly string[];
  filesFailed: boolean;
  value: string | null;
  onChange: (sourcePath: string | null) => void;
}) {
  const intl = useIntl();
  return (
    <FilterField
      label={intl.formatMessage(messages.file)}
      renderControl={(controlProps) => (
        <Combobox
          items={files}
          itemToValue={(path) => path}
          itemToLabel={(path) => path}
          value={value}
          onValueChange={(next) => onChange(next ?? null)}
        >
          <ComboboxInput
            {...controlProps}
            triggerLabel={intl.formatMessage(messages.file)}
            placeholder={intl.formatMessage(messages.allFiles)}
            showClear={value !== null}
            clearLabel={intl.formatMessage(messages.clearFile)}
          />
          <ComboboxContent>
            <ComboboxEmpty>
              <FormattedMessage {...(filesFailed ? messages.filesFailed : messages.noFiles)} />
            </ComboboxEmpty>
            <ComboboxList>
              {(path: string) => (
                <ComboboxItem key={path} value={path}>
                  {path}
                </ComboboxItem>
              )}
            </ComboboxList>
          </ComboboxContent>
        </Combobox>
      )}
    />
  );
}
