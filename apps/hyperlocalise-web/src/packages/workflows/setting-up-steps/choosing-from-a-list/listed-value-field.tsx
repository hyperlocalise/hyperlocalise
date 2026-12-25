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
import { CaretUpDownIcon } from "@phosphor-icons/react";
import { useId, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Label } from "@/components/ui/label";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  PortMark,
  WorkflowBoundField,
  type BoundPort,
} from "@/packages/workflows/using-earlier-steps/bound-field";

export type ListedValue = {
  value: string;
  /** Another way to write the same thing, such as a team's key. */
  alias?: string;
  /** What the search looks in. */
  searchText: string;
  content: ReactNode;
};

/** The words of a list, which name what it lists. */
export type ListedValueWords = {
  label: ReactNode;
  choose: ReactNode;
  search: string;
  noMatch: ReactNode;
  help?: ReactNode;
  typeInstead: ReactNode;
  pickInstead: ReactNode;
};

/** Values shown at once; the search narrows a longer list. */
const LIST_LIMIT = 100;

function findSelected(options: readonly ListedValue[], value: string): ListedValue | undefined {
  const written = value.trim();
  if (!written) return undefined;
  const listed = options.find((option) => option.value === written);
  if (listed) return listed;
  const named = options.filter((option) => option.alias?.toLowerCase() === written.toLowerCase());
  // Two with one name are not told apart here, so what was typed stays as typed.
  return named.length === 1 ? named[0] : undefined;
}

/**
 * A setting that names something in a connected service. With a list at hand it is a searchable
 * one, by name; something that is not listed, or a value an earlier step gives, can still be
 * typed. Without a list, and while a wire feeds the setting, it is a typed field.
 */
export function ListedValueField({
  id,
  typedLabel,
  value,
  onChange,
  invalid = false,
  options,
  words,
  port,
}: {
  id: string;
  /** The label of the typed box; the list has `words.label`. */
  typedLabel: string;
  /** One of the values listed, or text that reads one from an earlier step. */
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean;
  /** Empty where nothing can be listed. */
  options: readonly ListedValue[];
  words: ListedValueWords;
  port: BoundPort;
}) {
  const selected = findSelected(options, value);
  // Until the person chooses, a value that is not listed (a typed ID, or text that reads an
  // earlier step) stays in the typed box, and anything else shows the list.
  const [mode, setMode] = useState<"auto" | "typed" | "list">("auto");
  const typed = mode === "typed" || (mode === "auto" && value.trim() !== "" && !selected);
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const labelId = `${id}-label`;

  const canList = !port.source && options.length > 0;
  if (!canList || typed) {
    return (
      <Box display="grid" spacing="0.5u">
        <WorkflowBoundField
          id={id}
          label={typedLabel}
          value={value}
          onChange={(next) => {
            // Once the person types here, clearing the box to retype keeps it a box.
            if (mode === "auto") setMode("typed");
            onChange(next);
          }}
          invalid={invalid}
          port={port}
        />
        {canList ? (
          <Button
            type="button"
            variant="link"
            size="xs"
            width="content"
            onClick={() => setMode("list")}
          >
            {words.pickInstead}
          </Button>
        ) : null}
      </Box>
    );
  }

  const needle = search.trim().toLowerCase().replace(/^#/, "");
  const matching = options.filter(
    (option) =>
      !needle ||
      option.searchText.toLowerCase().includes(needle) ||
      option.value.toLowerCase() === needle,
  );

  return (
    <Box display="grid" spacing="1u">
      <Row spacing="1u" alignY="center" width="auto">
        <PortMark type={port.type} filled={false} />
        <Label id={labelId} htmlFor={id}>
          {words.label}
        </Label>
      </Row>
      <Popover
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setSearch("");
        }}
      >
        <PopoverTrigger
          render={
            <Button
              id={id}
              type="button"
              variant="field"
              role="combobox"
              aria-expanded={open}
              aria-controls={open ? listId : undefined}
              aria-labelledby={labelId}
              aria-invalid={invalid || undefined}
              width="full"
              tone={selected ? undefined : "muted"}
            />
          }
        >
          <Row tagName="span" spacing="1u" alignY="center" width="auto" minWidth="0">
            {selected ? selected.content : words.choose}
          </Row>
          <CaretUpDownIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        </PopoverTrigger>
        <PopoverContent align="start" width="lg" padding="0" spacing="0" sideOffset={4}>
          <Command filter={false} query={search} onQueryChange={setSearch}>
            <CommandInput placeholder={words.search} />
            <CommandList id={listId}>
              {matching.length > 0 ? (
                <CommandGroup>
                  {matching.slice(0, LIST_LIMIT).map((option) => (
                    <CommandItem
                      key={option.value}
                      value={option.value}
                      checked={option.value === selected?.value}
                      onSelect={() => {
                        setOpen(false);
                        setSearch("");
                        setMode("list");
                        onChange(option.value);
                      }}
                    >
                      {option.content}
                    </CommandItem>
                  ))}
                </CommandGroup>
              ) : null}
            </CommandList>
            <CommandEmpty>{words.noMatch}</CommandEmpty>
          </Command>
          {words.help ? (
            <Box
              tagName="p"
              border="top"
              paddingX="1.5u"
              paddingY="1u"
              textSize="xsmall"
              textTone="subtle"
            >
              {words.help}
            </Box>
          ) : null}
        </PopoverContent>
      </Popover>
      <Button
        type="button"
        variant="link"
        size="xs"
        width="content"
        onClick={() => setMode("typed")}
      >
        {words.typeInstead}
      </Button>
    </Box>
  );
}
