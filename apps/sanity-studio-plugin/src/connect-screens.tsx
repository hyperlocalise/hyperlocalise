import { Button, Card, Flex, Select, Stack, Text, TextInput } from "@sanity/ui";
import { useState } from "react";

import type { SanitySessionProject } from "./hyperlocalise-client";
import { WorkflowHeader, WorkflowPanel } from "./workflow-ui";

export function ConnectScreen({
  error,
  busy,
  onConnect,
}: {
  error: string | null;
  busy: boolean;
  onConnect: (apiKey: string) => void;
}) {
  const [apiKey, setApiKey] = useState("");
  const trimmed = apiKey.trim();

  return (
    <WorkflowPanel>
      <WorkflowHeader title="Connect Hyperlocalise" />
      <Text muted size={1} style={{ textAlign: "center" }}>
        Paste a Hyperlocalise API key with read and write access to files and jobs. Create one in
        Hyperlocalise under Settings → API keys.
      </Text>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (trimmed) {
            onConnect(trimmed);
          }
        }}
      >
        <Stack gap={3}>
          <TextInput
            type="password"
            autoComplete="off"
            placeholder="Hyperlocalise API key"
            aria-label="Hyperlocalise API key"
            value={apiKey}
            disabled={busy}
            onChange={(event) => {
              setApiKey(event.currentTarget.value);
            }}
          />
          {error ? (
            <Card padding={3} tone="critical">
              <Text size={1}>{error}</Text>
            </Card>
          ) : null}
          <Button
            type="submit"
            text="Connect Hyperlocalise"
            tone="primary"
            disabled={busy || !trimmed}
            loading={busy}
          />
        </Stack>
      </form>
    </WorkflowPanel>
  );
}

export function ProjectScreen({
  projectId,
  projects,
  onSelect,
  showCancel,
  onCancel,
  onSwitchAccount,
  disabled = false,
}: {
  projectId: string;
  projects: SanitySessionProject[];
  onSelect: (projectId: string) => void;
  showCancel?: boolean;
  onCancel?: () => void;
  onSwitchAccount?: () => void;
  disabled?: boolean;
}) {
  return (
    <WorkflowPanel>
      <WorkflowHeader title="Choose project" />
      <Stack gap={3}>
        <Select
          value={projectId}
          disabled={disabled}
          onChange={(event) => {
            onSelect(event.currentTarget.value);
          }}
        >
          <option value="">Select a Hyperlocalise project</option>
          {projects.map((entry) => (
            <option key={entry.id} value={entry.id}>
              {entry.name}
            </option>
          ))}
        </Select>
        {showCancel || onSwitchAccount ? (
          <Flex align="center" gap={1} wrap="wrap" justify="center">
            {showCancel && onCancel ? (
              <>
                <Button
                  mode="bleed"
                  padding={2}
                  fontSize={1}
                  text="Cancel"
                  disabled={disabled}
                  onClick={onCancel}
                />
                {onSwitchAccount ? (
                  <Text muted size={1}>
                    ·
                  </Text>
                ) : null}
              </>
            ) : null}
            {onSwitchAccount ? (
              <Button
                mode="bleed"
                padding={2}
                fontSize={1}
                text="Change API key"
                disabled={disabled}
                onClick={onSwitchAccount}
              />
            ) : null}
          </Flex>
        ) : null}
      </Stack>
    </WorkflowPanel>
  );
}
