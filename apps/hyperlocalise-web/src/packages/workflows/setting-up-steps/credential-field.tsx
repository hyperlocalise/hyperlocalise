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
import { useState } from "react";
import { useIntl } from "react-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FieldLabel, FieldDescription } from "@/components/ui/field";
import { Box } from "@/components/ui/layout/box";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectGroup,
  SelectItem,
} from "@/components/ui/select";
import { useAction } from "@/hooks/use-action";

/** A saved credential, which a workflow names and never shows. */
export type WorkflowCredential = { id: string; name: string };

/** Picks a saved credential, or saves a new one and picks it. */
export function CredentialField({
  credentials,
  loadFailed = false,
  value,
  onChange,
  onSave,
}: {
  credentials: readonly WorkflowCredential[];
  loadFailed?: boolean;
  value?: string;
  onChange: (id: string) => void;
  /** Saves a credential and gives its id. */
  onSave: (credential: { name: string; value: string }) => Promise<string>;
}) {
  const intl = useIntl();
  const [name, setName] = useState("");
  const [secret, setSecret] = useState("");
  const save = useAction({
    run: onSave,
    onDone: (id) => {
      setSecret("");
      setName("");
      onChange(id);
    },
  });
  return (
    <Field>
      <FieldLabel>
        {intl.formatMessage({
          defaultMessage: "Credential",
          id: "H6Hrexhc1c",
          description: "Workflow credential picker label",
        })}
      </FieldLabel>
      <Select
        value={value ?? ""}
        onValueChange={(id) => {
          if (id) onChange(id);
        }}
      >
        <SelectTrigger
          aria-label={intl.formatMessage({
            defaultMessage: "Credential",
            id: "H6Hrexhc1c",
            description: "Workflow credential picker label",
          })}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {credentials.map((credential) => (
              <SelectItem key={credential.id} value={credential.id}>
                {credential.name}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
      <details>
        <summary>
          {intl.formatMessage({
            defaultMessage: "Add credential",
            id: "dwW5gxEHPk",
            description: "Open new workflow credential form",
          })}
        </summary>
        <Box display="flex" flexDirection="column" spacing="1u" paddingY="1u">
          <Field>
            <Input
              aria-label={intl.formatMessage({
                defaultMessage: "Credential name",
                id: "0yR+TXg23A",
                description: "Workflow credential name input",
              })}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          <Field>
            <Input
              type="password"
              autoComplete="new-password"
              aria-label={intl.formatMessage({
                defaultMessage: "Secret value",
                id: "cFooypWUsT",
                description: "Workflow credential secret input",
              })}
              value={secret}
              onChange={(event) => setSecret(event.target.value)}
            />
          </Field>
          <Button
            type="button"
            variant="outline"
            disabled={save.isPending || !name.trim() || !secret}
            onClick={() => save.start({ name, value: secret })}
          >
            {intl.formatMessage({
              defaultMessage: "Save credential",
              id: "6fx4WFqVom",
              description: "Save encrypted workflow credential",
            })}
          </Button>
        </Box>
      </details>
      {loadFailed || save.error ? (
        <FieldDescription role="alert">
          {intl.formatMessage({
            defaultMessage: "Couldn't load or save credentials. Try again.",
            id: "QhXB/Mb7AG",
            description: "Workflow credential error",
          })}
        </FieldDescription>
      ) : null}
    </Field>
  );
}
