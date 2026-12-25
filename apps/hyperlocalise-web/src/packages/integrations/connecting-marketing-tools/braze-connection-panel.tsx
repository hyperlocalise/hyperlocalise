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
"use client";

import { useMemo, useState } from "react";
import { CaretUpDownIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Field, FieldControl, FieldLabel } from "@/components/ui/field";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Text } from "@/components/ui/typography";
import {
  brazeRestEndpointOptionLabel,
  filterBrazeRestEndpoints,
  type BrazeRestEndpoint,
} from "@/lib/braze/constants";

import { brazeConnectionPanelMessages as messages } from "./braze-connection-panel.messages";
import { KeyedConnectionRow, type KeyedConnectionProps } from "./pasting-keys/keyed-connection-row";

/** Connects Braze with an API key and the REST cluster of the account. */
export function BrazeConnectionPanel({
  savedEndpoint,
  onSave,
  ...props
}: KeyedConnectionProps & {
  /** Null while it is unknown. */
  savedEndpoint: BrazeRestEndpoint | null;
  /** `apiKey` is left out when only the cluster changed. Rejects with the reason. */
  onSave: (change: { apiKey?: string; restEndpoint: BrazeRestEndpoint }) => Promise<void>;
}) {
  return (
    <KeyedConnectionRow<BrazeRestEndpoint>
      {...props}
      messages={messages}
      server={{
        saved: savedEndpoint,
        renderField: (field) => (
          <Field>
            <FieldLabel>
              <FormattedMessage {...messages.clusterLabel} />
            </FieldLabel>
            <BrazeRestEndpointSelect {...field} />
            <Text size="small" tone="subtle">
              <FormattedMessage {...messages.clusterHint} />
            </Text>
          </Field>
        ),
      }}
      onSave={async ({ apiKey, server: restEndpoint }) => {
        if (restEndpoint) await onSave({ restEndpoint, ...(apiKey ? { apiKey } : {}) });
      }}
    />
  );
}

function BrazeRestEndpointSelect({
  value,
  disabled,
  onValueChange,
}: {
  value: BrazeRestEndpoint | null;
  disabled?: boolean;
  onValueChange: (value: BrazeRestEndpoint) => void;
}) {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const options = useMemo(() => filterBrazeRestEndpoints(search), [search]);
  const searchPlaceholder = intl.formatMessage(messages.clusterSearchPlaceholder);

  return (
    <Popover
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (!nextOpen) {
          setSearch("");
        }
      }}
    >
      <PopoverTrigger
        render={
          <FieldControl
            render={
              <Button
                type="button"
                variant="field"
                disabled={disabled}
                aria-expanded={open}
                aria-haspopup="listbox"
                width="full"

                height="content"
              />
            }
          />
        }
      >
        <span className="min-w-0 flex-1 whitespace-normal text-start">
          {value
            ? brazeRestEndpointOptionLabel(value)
            : intl.formatMessage(messages.clusterPlaceholder)}
        </span>
        <CaretUpDownIcon data-icon="inline-end" className="size-4 shrink-0 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent align="start" width="anchor" padding="0" sideOffset={4}>
        <Command filter={false} query={search} onQueryChange={setSearch}>
          <CommandInput placeholder={searchPlaceholder} />
          <CommandList>
            <CommandGroup>
              {options.map((endpoint) => (
                <CommandItem
                  key={endpoint}
                  value={endpoint}
                  checked={value === endpoint}
                  onSelect={() => {
                    onValueChange(endpoint);
                    setOpen(false);
                    setSearch("");
                  }}
                >
                  <span className="whitespace-normal">
                    {brazeRestEndpointOptionLabel(endpoint)}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
          <CommandEmpty>
            <FormattedMessage {...messages.clusterEmpty} />
          </CommandEmpty>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
