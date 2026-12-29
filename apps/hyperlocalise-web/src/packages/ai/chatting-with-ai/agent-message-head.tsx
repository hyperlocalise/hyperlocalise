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
import { useEffect, useRef, useState, type ReactNode } from "react";

import { Marker, MarkerContent, MarkerIcon } from "@/components/ui/marker";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { cn } from "@/lib/primitives/cn";
import { AGENT_DISPLAY_NAME } from "@/lib/projects/issue-sheet/issue-comment-agent";

import { FadingLine } from "@/components/ui/fading-line";
import { Shimmer } from "./shimmer";

/** A shorter turn needs no sign that it is over: the person is still looking. */
const LONG_TURN_MS = 10_000;

/** True once a turn that was watched for long enough has ended. */
function useLongTurnEnded(isWorking: boolean) {
  const startedAt = useRef<number | null>(null);
  const [ended, setEnded] = useState(false);

  useEffect(() => {
    if (isWorking) {
      startedAt.current = Date.now();
      setEnded(false);
    } else if (startedAt.current !== null) {
      setEnded(Date.now() - startedAt.current > LONG_TURN_MS);
      startedAt.current = null;
    }
  }, [isWorking]);

  return ended;
}

/**
 * The agent's face and name above its reply. Before there is anything to read it says what the agent
 * does, and the face stays where it is when the reply starts. It breathes while the agent works, and
 * hops once when a long turn is done.
 */
export function AgentMessageHead({
  isWorking = false,
  status,
  time,
  failed = false,
}: {
  isWorking?: boolean;
  /** What the agent does now, in place of its name, until the reply starts. */
  status?: { key: string; text: ReactNode } | null;
  time?: ReactNode;
  /** It was stopped or went wrong, so there is nothing to celebrate. */
  failed?: boolean;
}) {
  const hops = useLongTurnEnded(isWorking) && !failed;

  return (
    <Marker role={status ? "status" : undefined}>
      <MarkerIcon>
        <UnicornIcon
          className={cn("-m-0.5 block size-5", isWorking && "agent-pulse", hops && "agent-hop")}
        />
      </MarkerIcon>
      <MarkerContent>
        <FadingLine lineKey={status?.key ?? "name"}>
          {status ? (
            <Shimmer as="span">{status.text}</Shimmer>
          ) : (
            <Row tagName="span" spacing="1u" alignY="baseline" width="auto">
              <Text tagName="span" size="small" weight="medium" tone="content">
                {AGENT_DISPLAY_NAME}
              </Text>
              {time ? (
                <Text tagName="span" size="xsmall" tone="subtle">
                  {time}
                </Text>
              ) : null}
            </Row>
          )}
        </FadingLine>
      </MarkerContent>
    </Marker>
  );
}
