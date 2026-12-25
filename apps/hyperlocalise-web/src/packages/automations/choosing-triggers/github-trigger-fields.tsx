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
import { useRef, useState } from "react";
import { isComposing } from "@ui-sdk/core";
import { CaretDownIcon, GitBranchIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Row } from "@/components/ui/layout/row";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { RemovableChip } from "@/components/ui/removable-chip";
import { Select, SelectContent, SelectItem } from "@/components/ui/select";
import { Text } from "@/components/ui/typography";

import { choosingTriggersMessages as messages } from "./choosing-triggers.messages";
import {
  formatRepositoryOptionLabel,
  selectedRepositoryLabel,
  type GithubRepositoryOption,
} from "./github-repository";
import { PillSelectTrigger, Prose } from "./reading-as-prose/trigger-line";

/** Adds a typed branch pattern to the list, or says why it can't be added. */
export type AddBranch = (
  branches: string[],
  pattern: string,
) => { branches: string[]; error?: string };

function formatBranchPatternLabel(intl: IntlShape, branches: string[]) {
  if (branches.length === 0) {
    return intl.formatMessage(messages.branchesPlaceholder);
  }

  if (branches.length === 1) {
    return branches[0]!;
  }

  if (branches.length === 2) {
    return branches.join(", ");
  }

  return `${branches[0]!} +${branches.length - 1}`;
}

function BranchPatternSelector({
  branches,
  disabled,
  onChange,
  addBranch,
}: {
  branches: string[];
  disabled?: boolean;
  onChange: (branches: string[]) => void;
  addBranch: AddBranch;
}) {
  const intl = useIntl();
  const inputRef = useRef<HTMLInputElement>(null);
  const [branchInput, setBranchInput] = useState("");
  const [inputError, setInputError] = useState<string | undefined>();

  function handleAdd() {
    const result = addBranch(branches, branchInput);
    if (result.error) {
      setInputError(result.error);
      return;
    }

    onChange(result.branches);
    setBranchInput("");
    setInputError(undefined);
  }

  return (
    <Popover>
      <PopoverTrigger
        disabled={disabled}
        render={
          <Button
            type="button"
            variant="field"
            aria-label={`${intl.formatMessage(messages.branchPatternsMenu)}: ${formatBranchPatternLabel(intl, branches)}`}
            size="sm"
            width="shrink"
          />
        }
      >
        <Text tagName="span" lineClamp={1} size="inherit">
          {formatBranchPatternLabel(intl, branches)}
        </Text>
        <CaretDownIcon className="size-3.5 shrink-0 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        width="lg"
        spacing="1.5u"
        // The first control is a remove button, so Enter would take a branch away.
        initialFocus={() => inputRef.current}
      >
        <PopoverTitle>
          <FormattedMessage {...messages.branchPatternsMenu} />
        </PopoverTitle>
        {branches.length === 0 ? (
          <Text tagName="p" size="small" tone="subtle">
            <FormattedMessage {...messages.noBranchesAdded} />
          </Text>
        ) : (
          <Row spacing="0.5u" wrap="wrap">
            {branches.map((branch) => (
              <RemovableChip
                key={branch}
                tone="neutral"
                icon={<GitBranchIcon aria-hidden className="size-3.5 shrink-0" />}
                removeLabel={intl.formatMessage(messages.removeBranch, { branch })}
                onRemove={() => {
                  onChange(branches.filter((value) => value !== branch));
                  // The button that had focus goes away with its branch.
                  inputRef.current?.focus();
                }}
              >
                {branch}
              </RemovableChip>
            ))}
          </Row>
        )}
        <Field density="compact">
          <FieldLabel>
            <FormattedMessage {...messages.branchPatternAriaLabel} />
          </FieldLabel>
          <Row spacing="1u">
            <Input
              ref={inputRef}
              value={branchInput}
              placeholder="main"
              size="sm"
              onChange={(event) => {
                setBranchInput(event.target.value);
                setInputError(undefined);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !isComposing(event)) {
                  event.preventDefault();
                  handleAdd();
                }
              }}
            />
            <Button type="button" size="sm" variant="outline" onClick={handleAdd}>
              <FormattedMessage {...messages.addBranch} />
            </Button>
          </Row>
          {inputError ? <FieldError>{inputError}</FieldError> : null}
        </Field>
      </PopoverContent>
    </Popover>
  );
}

/** The branches and the repository whose changes start the automation. */
export function GithubTriggerFields({
  branches,
  repositoryId,
  repositories,
  disabled,
  errors = {},
  addBranch,
  onBranchesChange,
  onRepositoryChange,
}: {
  branches: string[];
  /** Empty while none is chosen. */
  repositoryId: string;
  repositories: GithubRepositoryOption[];
  disabled?: boolean;
  errors?: { branches?: string; repository?: string; events?: string };
  addBranch: AddBranch;
  onBranchesChange: (branches: string[]) => void;
  onRepositoryChange: (repositoryId: string) => void;
}) {
  const intl = useIntl();

  return (
    <>
      <Prose>
        <FormattedMessage {...messages.toBranch} />
      </Prose>
      <BranchPatternSelector
        branches={branches}
        disabled={disabled}
        onChange={onBranchesChange}
        addBranch={addBranch}
      />
      <Prose>
        <FormattedMessage {...messages.ofRepository} />
      </Prose>
      <Select
        value={repositoryId || null}
        onValueChange={(value) => {
          if (value) {
            onRepositoryChange(value);
          }
        }}
        disabled={disabled}
      >
        <PillSelectTrigger aria-label={intl.formatMessage(messages.repositoryLabel)}>
          <Text tagName="span" lineClamp={1} size="inherit">
            {selectedRepositoryLabel(
              intl,
              repositoryId,
              repositories,
              intl.formatMessage(messages.selectRepository),
            )}
          </Text>
        </PillSelectTrigger>
        <SelectContent>
          {repositories.map((repository) => (
            <SelectItem
              key={repository.id}
              value={repository.id}
              label={formatRepositoryOptionLabel(intl, repository)}
            >
              {formatRepositoryOptionLabel(intl, repository)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <FieldError size="xsmall">{errors.branches}</FieldError>
      <FieldError size="xsmall">{errors.repository}</FieldError>
      <FieldError size="xsmall">{errors.events}</FieldError>
    </>
  );
}
