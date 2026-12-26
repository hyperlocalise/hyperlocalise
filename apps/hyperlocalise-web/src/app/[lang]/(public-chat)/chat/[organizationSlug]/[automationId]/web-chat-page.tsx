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
import { ImageIcon, PaperPlaneRightIcon } from "@phosphor-icons/react";
import { DefaultChatTransport, readUIMessageStream, type UIMessage } from "ai";
import { isComposing } from "@ui-sdk/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text, Title } from "@/components/ui/typography";
import { Textarea } from "@/components/ui/textarea";
import { isApiResponseErrorCode, readApiResponseError } from "@/lib/api-error";
import {
  WEB_CHAT_IMAGE_CONTENT_TYPES,
  WEB_CHAT_MAX_IMAGE_FILES,
} from "@/lib/agents/workspace-automation-web-chat-constants";
import { cn } from "@/lib/primitives/cn";

import { uploadWebChatImages } from "./upload-web-chat-images";
import { webChatPageMessages } from "./web-chat-page.messages";

type WebChatMessage = {
  id: string;
  conversationId: string;
  senderType: "user" | "agent";
  text: string;
  attachments: Array<{
    id: string;
    filename: string;
    contentType: string;
    url: string;
  }> | null;
  createdAt: string;
};

type WebChatPageProps = {
  organizationSlug: string;
  automationId: string;
  agentName: string;
  organizationName: string;
  status: "active" | "paused";
};

function conversationQueryKey(organizationSlug: string, automationId: string) {
  return ["public-web-chat", organizationSlug, automationId] as const;
}

function textFromUiMessage(message: UIMessage) {
  return message.parts
    .filter(
      (part): part is Extract<UIMessage["parts"][number], { type: "text" }> => part.type === "text",
    )
    .map((part) => part.text)
    .join("");
}

function isAllowedImage(file: File) {
  return WEB_CHAT_IMAGE_CONTENT_TYPES.has(file.type.toLowerCase());
}

export function WebChatPage({
  organizationSlug,
  automationId,
  agentName,
  organizationName,
  status,
}: WebChatPageProps) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState("");
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [streamingText, setStreamingText] = useState("");
  const available = status === "active";

  const conversationQuery = useQuery({
    queryKey: conversationQueryKey(organizationSlug, automationId),
    queryFn: async () => {
      const response = await fetch(
        `/api/public/web-chat/${encodeURIComponent(organizationSlug)}/${encodeURIComponent(automationId)}/conversation`,
      );
      if (!response.ok) {
        throw await readApiResponseError(response, "Couldn't load conversation");
      }
      return response.json() as Promise<{
        conversation: { id: string; title: string } | null;
        messages: WebChatMessage[];
      }>;
    },
  });

  const sendFailure = useFailureNotice();
  const sendMutation = useMutation({
    onMutate: sendFailure.clear,
    mutationFn: async (input: { text: string; files: File[] }) => {
      const uploadIds = await uploadWebChatImages({
        organizationSlug,
        automationId,
        files: input.files,
      });

      const response = await fetch(
        `/api/public/web-chat/${encodeURIComponent(organizationSlug)}/${encodeURIComponent(automationId)}/messages`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: input.text, uploadIds }),
        },
      );
      if (!response.ok) {
        throw await readApiResponseError(response, "Couldn't send the message");
      }

      const body = (await response.json()) as {
        conversation: { id: string };
        message: WebChatMessage;
      };

      const transport = new DefaultChatTransport({
        api: `/api/public/web-chat/${encodeURIComponent(organizationSlug)}/${encodeURIComponent(automationId)}/conversations/${encodeURIComponent(body.conversation.id)}/chat`,
      });
      const chunkStream = await transport.sendMessages({
        abortSignal: new AbortController().signal,
        chatId: body.conversation.id,
        messageId: undefined,
        messages: [
          {
            id: body.message.id,
            role: "user",
            parts: [{ type: "text", text: body.message.text }],
          },
        ],
        trigger: "submit-message",
      });

      let latest = "";
      const messageStream = readUIMessageStream({
        message: { id: `stream-${body.message.id}`, role: "assistant", parts: [] },
        stream: chunkStream,
        terminateOnError: true,
      });
      for await (const nextMessage of messageStream) {
        latest = textFromUiMessage(nextMessage);
        setStreamingText(latest);
      }

      return body;
    },
    onSuccess: async () => {
      setStreamingText("");
      await queryClient.invalidateQueries({
        queryKey: conversationQueryKey(organizationSlug, automationId),
      });
    },
    onError: (error, input) => {
      setStreamingText("");
      // The message goes back into the field, so people can send it again.
      setDraft(input.text);
      setPendingFiles(input.files);
      sendFailure.show(
        intl.formatMessage(webChatPageMessages.sendError),
        isApiResponseErrorCode(error, "bot_detected")
          ? intl.formatMessage(webChatPageMessages.botBlocked)
          : undefined,
      );
    },
  });

  const messages = conversationQuery.data?.messages ?? [];
  const pendingPreviews = useMemo(
    () =>
      pendingFiles.map((file) => ({
        file,
        url: URL.createObjectURL(file),
      })),
    [pendingFiles],
  );

  useEffect(() => {
    return () => {
      for (const preview of pendingPreviews) {
        URL.revokeObjectURL(preview.url);
      }
    };
  }, [pendingPreviews]);

  function handleSubmit() {
    const text = draft.trim();
    if ((!text && pendingFiles.length === 0) || sendMutation.isPending || !available) {
      return;
    }
    const files = pendingFiles;
    setDraft("");
    setPendingFiles([]);
    sendMutation.mutate({ text, files });
  }

  return (
    <div className="mx-auto flex min-h-svh w-full max-w-2xl flex-col px-4 py-6">
      <Box
        display="flex"
        flexDirection="column"
        spacing="0.5u"
        tagName="header"
        border="bottom"
        paddingBottom="2u"
      >
        <Text size="xsmall" weight="medium" capitalization="label" tone="subtle">
          {organizationName}
        </Text>
        <Title tagName="h1" typographyRole="page-title">
          {agentName}
        </Title>
      </Box>

      {!available ? (
        <Box
          display="flex"
          flexSize="grow"
          flexDirection="column"
          alignY="center"
          alignX="center"
          spacing="1u"
          textAlign="center"
        >
          <Title tagName="h2" typographyRole="section-title">
            <FormattedMessage {...webChatPageMessages.unavailableTitle} />
          </Title>
          <Text size="small" tone="subtle" maxWidth="24rem">
            <FormattedMessage {...webChatPageMessages.unavailableDescription} />
          </Text>
        </Box>
      ) : (
        <>
          <Box
            display="flex"
            flexSize="grow"
            flexDirection="column"
            spacing="2u"
            overflow="scrollY"
            paddingY="3u"
          >
            {conversationQuery.isError ? (
              <Text size="small" tone="critical">
                <FormattedMessage {...webChatPageMessages.loadError} />
              </Text>
            ) : null}
            {messages.length === 0 && !streamingText ? (
              <Text size="small" tone="subtle">
                <FormattedMessage
                  {...webChatPageMessages.emptyState}
                  values={{ name: agentName }}
                />
              </Text>
            ) : null}
            {messages.map((message) => (
              <article
                key={message.id}
                className={cn(
                  "max-w-[85%] rounded-2xl px-4 py-3 text-sm",
                  message.senderType === "user"
                    ? "self-end bg-primary-solid text-primary-foreground"
                    : "self-start bg-muted text-foreground",
                )}
              >
                <Text size="inherit" preserveWhitespace>
                  {message.text}
                </Text>
                {message.attachments?.length ? (
                  <Box display="flex" flexWrap="wrap" spacing="1u" paddingTop="1u">
                    {message.attachments.map((attachment) =>
                      attachment.contentType.startsWith("image/") ? (
                        <img
                          key={attachment.id}
                          src={attachment.url}
                          alt={attachment.filename}
                          className="max-h-48 rounded-lg"
                        />
                      ) : (
                        <Text tagName="span" size="inherit" key={attachment.id}>
                          {attachment.filename}
                        </Text>
                      ),
                    )}
                  </Box>
                ) : null}
              </article>
            ))}
            {streamingText ? (
              <article className="max-w-[85%] self-start rounded-2xl bg-muted px-4 py-3 text-sm text-foreground">
                <Text size="inherit" preserveWhitespace>
                  {streamingText}
                </Text>
              </article>
            ) : null}
          </Box>

          <form
            className="sticky bottom-0 flex flex-col gap-3 border-t border-border bg-background pt-4 pb-2"
            onSubmit={(event) => {
              event.preventDefault();
              handleSubmit();
            }}
          >
            {sendFailure.notice}
            {pendingPreviews.length > 0 ? (
              <Row spacing="1u" wrap="wrap" constrainChildren={false}>
                {pendingPreviews.map((preview) => (
                  <Box key={preview.file.name} position="relative">
                    <img
                      src={preview.url}
                      alt={preview.file.name}
                      className="h-16 w-16 rounded-lg object-cover"
                    />
                    <Button
                      type="button"
                      size="icon-xs"
                      variant="secondary"
                      shape="pill"
                      corner="outside"
                      aria-label={intl.formatMessage(webChatPageMessages.removeImage, {
                        filename: preview.file.name,
                      })}
                      onClick={() =>
                        setPendingFiles((current) =>
                          current.filter((file) => file !== preview.file),
                        )
                      }
                    >
                      ×
                    </Button>
                  </Box>
                ))}
              </Row>
            ) : null}
            <input
              ref={fileInputRef}
              type="file"
              accept={[...WEB_CHAT_IMAGE_CONTENT_TYPES].join(",")}
              multiple
              className="sr-only"
              tabIndex={-1}
              aria-hidden
              onChange={(event) => {
                const next = [...(event.target.files ?? [])].filter(isAllowedImage);
                event.target.value = "";
                setPendingFiles((current) =>
                  [...current, ...next].slice(0, WEB_CHAT_MAX_IMAGE_FILES),
                );
              }}
            />
            <Row spacing="1u" alignY="end">
              <Button
                type="button"
                variant="ghost"
                size="icon-lg"

                aria-label={intl.formatMessage(webChatPageMessages.attachImage)}
                disabled={sendMutation.isPending}
                onClick={() => fileInputRef.current?.click()}
              >
                <ImageIcon className="size-5" />
              </Button>
              <Textarea
                aria-label={intl.formatMessage(webChatPageMessages.composerPlaceholder)}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder={intl.formatMessage(webChatPageMessages.composerPlaceholder)}
                disabled={sendMutation.isPending}
                minHeight="line"
                maxHeight="small"
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey && !isComposing(event)) {
                    event.preventDefault();
                    handleSubmit();
                  }
                }}
              />
              <Button
                type="submit"
                size="icon-lg"

                disabled={sendMutation.isPending || (!draft.trim() && pendingFiles.length === 0)}
                aria-label={intl.formatMessage(
                  sendMutation.isPending ? webChatPageMessages.sending : webChatPageMessages.send,
                )}
              >
                <PaperPlaneRightIcon className="size-5" />
              </Button>
            </Row>
          </form>
        </>
      )}
    </div>
  );
}
