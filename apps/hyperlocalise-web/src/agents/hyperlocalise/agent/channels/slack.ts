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
import { Chat, emoji } from "chat";
import { createSlackAdapter } from "@chat-adapter/slack";
import type { EmojiValue, Message, Thread, UserInfo } from "chat";

import { AiDisabledError } from "@/lib/ai/ai-policy";
import {
  classifyConversation,
  createConversationToolLoopAgent,
  getRecentUserConversationText,
  loadInteractionModelMessages,
  replaceLastUserMessage,
} from "@/lib/agent-runtime/loops/hyperlocalise-agent";
import {
  buildFileTranslationInstructions,
  getOrCreateConversationBitbucketRepositorySandbox,
  getOrCreateConversationGitlabRepositorySandbox,
  getOrCreateConversationRepositorySandbox,
  resolveConversationRepositoryContext,
  stopStaleRepositorySandbox,
} from "@/lib/agent-runtime/loops/conversation-turn";
import { resolveOrganizationHasTmsIntegration } from "@/lib/agent-runtime/skills/conversation-tms-integration";
import { stopRepositorySandbox } from "@/lib/agent-runtime/workspaces/repository-sandbox";
import { createChatStateAdapter } from "@/lib/agents/runtime/state";
import { appendSlackImageTextContext } from "@/lib/agents/slack/image-question";
import { keepBitbucketContextIfConnected } from "@/lib/bitbucket/repository-context";
import { keepGitLabContextIfCurrent } from "@/lib/gitlab/access";
import {
  postThreadMessageWithoutTracking,
  wrapThreadPostForInteraction,
} from "@/lib/agent-runtime/runs/agent-run-events";
import { ensureAiFeaturesAllowed, formatAiFeaturesRefusal } from "@/lib/billing/ai-features";
import {
  agentTurnTokenBilling,
  extractAiSdkTokenUsage,
  extractGenerateResultTokenUsage,
  reserveAgentRuntimeUsage,
  trackSucceededAgentRuntimeUsage,
} from "@/lib/billing/agent-runtime-usage";
import type { AiTokenUsage } from "@/lib/billing/usage-control";
import { db } from "@/lib/database/client";
import { env } from "@/lib/env";
import { resolveWorkspaceVisualMockFlag } from "@/lib/flags/workspace-flags";
import { resolveHyperlocaliseAgentLanguageModel } from "@/lib/providers/organization-language-model";
import { createChatLogger, createLogger, serializeErrorForLog } from "@/lib/log";
import {
  addInteractionMessage,
  createInteraction,
  findInteractionBySourceThreadId,
  interactionHasTranslationAttachments,
  updateInteractionMessage,
} from "@/lib/conversations/interactions";

import { findSlackConnector, lookupMembership } from "@/lib/agents/slack/helpers";
import {
  appendSlackStoredFileContext,
  buildUnsupportedSlackFilesMessage,
  getSlackTranslationFileAttachments,
  getUnsupportedSlackFileAttachments,
  storeSlackFileAttachments,
} from "@/lib/agents/slack/file-attachments";
import {
  getSlackImageAttachments,
  handleSlackImageAttachments,
  handleSlackImageFollowUp,
} from "@/lib/agents/slack/image-attachments";
import { threadHasStoredSlackImages } from "@/lib/agents/slack/image-session";
import { type SlackBotThreadState } from "@/lib/agents/slack/repository-session";
import {
  buildSlackScreenshotFileUploads,
  extractSuccessfulCaptureScreenshots,
} from "@/lib/agents/slack/screenshot-attachments";

type SlackBotState = SlackBotThreadState;

const logger = createLogger("slack-bot");

const SLACK_PROCESSING_ACK_MESSAGE = "On it. I'll reply here shortly.";

let botInstance: Chat<{ slack: ReturnType<typeof createSlackAdapter> }, SlackBotState> | null =
  null;

export function extractTeamId(message: Message): string | null {
  const raw = message.raw as { team_id?: string; team?: string } | undefined;
  return raw?.team_id ?? raw?.team ?? null;
}

async function getSlackUser(
  thread: Thread<SlackBotState>,
  userId: string,
): Promise<UserInfo | null> {
  return (await thread.adapter.getUser?.(userId)) ?? null;
}

export function wrapThreadPost(thread: Thread<SlackBotState>, interactionId: string) {
  wrapThreadPostForInteraction(thread, interactionId);
}

async function warnUnauthorizedSlackSender(
  thread: Thread<SlackBotState>,
  message: Message,
  log: ReturnType<typeof logger.child>,
) {
  log.warn("slack agent membership lookup failed");

  const state = await thread.state;
  const warnedUsers = (state?.warnedNonMemberUsers as string[] | undefined) ?? [];

  if (warnedUsers.includes(message.author.userId)) {
    await removeEyesReaction(thread, message, log);
    await addSlackReaction(thread, message, emoji.x, log);
    return;
  }

  await removeEyesReaction(thread, message, log);
  await thread.post({
    markdown:
      "I couldn't verify your account in this Hyperlocalise workspace. Please make sure your Slack email matches your Hyperlocalise account email.",
  });
  await thread.setState({
    warnedNonMemberUsers: [...warnedUsers, message.author.userId],
  });
}

export async function getOrCreateInteraction(
  organizationId: string,
  threadId: string,
  title: string,
): Promise<{
  interaction: { id: string; title: string; projectId: string | null };
  isNew: boolean;
}> {
  const existing = await findInteractionBySourceThreadId({
    organizationId,
    source: "slack_agent",
    sourceThreadId: threadId,
  });
  if (existing) {
    return {
      interaction: existing as { id: string; title: string; projectId: string | null },
      isNew: false,
    };
  }
  const interaction = await createInteraction({
    organizationId,
    source: "slack_agent",
    title,
    sourceThreadId: threadId,
  });
  return {
    interaction: interaction as { id: string; title: string; projectId: string | null },
    isNew: true,
  };
}

function getSlackChannelId(thread: Thread<SlackBotState>, message: Message): string | null {
  const channelId = thread.channelId;
  if (typeof channelId === "string" && channelId.length > 0) {
    return channelId;
  }

  const raw = message.raw as { channel?: string } | undefined;
  return raw?.channel ?? null;
}

type SlackLogger = ReturnType<typeof logger.child>;

/** Slack's answers when the message already is as we want it, such as removing 👀 a second time. */
const SETTLED_REACTION_ERRORS = new Set(["already_reacted", "no_reaction"]);

/**
 * A reaction is a courtesy, so a failed one never stops the reply. `missing_scope` means that the
 * workspace connected Slack before the app asked for `reactions:write`, and has to reconnect.
 */
function logSlackReactionFailure(
  log: SlackLogger,
  action: "add" | "remove",
  reaction: EmojiValue,
  error: unknown,
) {
  const slackError = (error as { data?: { error?: string } } | null)?.data?.error;
  if (slackError && SETTLED_REACTION_ERRORS.has(slackError)) {
    return;
  }
  log.warn(
    { action, reaction: reaction.name, slackError, err: serializeErrorForLog(error) },
    "slack reaction failed",
  );
}

async function addSlackReaction(
  thread: Thread<SlackBotState>,
  message: Message,
  reaction: EmojiValue,
  log: SlackLogger,
): Promise<void> {
  await thread.adapter.addReaction(thread.id, message.id, reaction).catch((error: unknown) => {
    logSlackReactionFailure(log, "add", reaction, error);
  });
}

async function removeEyesReaction(
  thread: Thread<SlackBotState>,
  message: Message,
  log: SlackLogger,
): Promise<void> {
  await thread.adapter.removeReaction(thread.id, message.id, emoji.eyes).catch((error: unknown) => {
    logSlackReactionFailure(log, "remove", emoji.eyes, error);
  });
}

type ProcessSlackMessageOptions = {
  isNewInteraction?: boolean;
};

const SLACK_JOB_RESULT_INSTRUCTIONS =
  "When a translation job finishes, its translated files or text are posted in this Slack thread automatically, and so is a failure. Tell the person the result will follow here. Do not wait for the job, and do not send them elsewhere to download it.";

async function postSlackProcessingAck(thread: Thread<SlackBotState>) {
  await postThreadMessageWithoutTracking(thread, {
    markdown: SLACK_PROCESSING_ACK_MESSAGE,
  });
}

async function processSlackMessage(
  thread: Thread<SlackBotState>,
  message: Message,
  interactionId: string,
  organizationId: string,
  projectId: string | null,
  connectorConfig: Record<string, unknown> | null,
  options: ProcessSlackMessageOptions = {},
) {
  const channelId = getSlackChannelId(thread, message);
  const log = logger.child({
    interactionId,
    organizationId,
    projectId,
    slackThreadId: thread.id,
    slackMessageId: message.id,
    slackChannelId: channelId,
  });

  try {
    await addSlackReaction(thread, message, emoji.eyes, log);

    const slackUser = await getSlackUser(thread, message.author.userId);
    log.info(
      {
        hasSlackUser: Boolean(slackUser),
        hasSlackUserEmail: Boolean(slackUser?.email),
      },
      "processing slack agent message",
    );

    const membership = slackUser?.email
      ? await lookupMembership({ email: slackUser.email, organizationId })
      : null;

    if (!membership) {
      await warnUnauthorizedSlackSender(thread, message, log);
      return;
    }

    const persistedMessage = await addInteractionMessage({
      interactionId,
      senderType: "user",
      text: message.text,
      senderEmail: slackUser?.email,
    });

    const imageAttachments = getSlackImageAttachments(message);
    const fileAttachments = getSlackTranslationFileAttachments(message);
    const unsupportedFileAttachments = getUnsupportedSlackFileAttachments(message);
    log.info(
      {
        imageAttachmentCount: imageAttachments.length,
        fileAttachmentCount: fileAttachments.length,
        unsupportedFileAttachmentCount: unsupportedFileAttachments.length,
      },
      "slack agent attachments classified",
    );
    const storedFileAttachments =
      fileAttachments.length > 0
        ? await storeSlackFileAttachments({
            attachments: fileAttachments,
            organizationId,
            projectId,
            createdByUserId: membership.localUserId,
            interactionId,
          })
        : [];
    let persistedUserText = appendSlackStoredFileContext(message.text, storedFileAttachments);
    const interactionAttachments = storedFileAttachments.map((file) => ({
      id: file.id,
      filename: file.filename,
      contentType: file.contentType,
      url: file.url,
    }));

    if (interactionAttachments.length > 0) {
      await updateInteractionMessage(persistedMessage.id, {
        text: persistedUserText,
        attachments: interactionAttachments,
      });
    }

    if (unsupportedFileAttachments.length > 0) {
      await removeEyesReaction(thread, message, log);
      wrapThreadPost(thread, interactionId);
      await thread.post({
        markdown: buildUnsupportedSlackFilesMessage(unsupportedFileAttachments),
      });

      if (storedFileAttachments.length === 0 && imageAttachments.length === 0) {
        return;
      }
    }

    const hasTranslationAttachments = await interactionHasTranslationAttachments(interactionId);
    const threadState = (await thread.state) as SlackBotThreadState | null;
    const imageStorageContext = {
      organizationId,
      projectId,
      createdByUserId: membership.localUserId,
      interactionId,
    };
    const shouldPostProcessingAck =
      options.isNewInteraction === true ||
      storedFileAttachments.length > 0 ||
      imageAttachments.length > 0 ||
      hasTranslationAttachments ||
      (imageAttachments.length === 0 && threadHasStoredSlackImages(threadState));

    if (shouldPostProcessingAck) {
      await postSlackProcessingAck(thread);
    }

    const loadedMessages = await loadInteractionModelMessages(interactionId);
    const conversationText = getRecentUserConversationText(loadedMessages, persistedUserText);
    const imageIntentMessages = loadedMessages.flatMap((chatMessage) => {
      if (
        (chatMessage.role !== "user" && chatMessage.role !== "assistant") ||
        typeof chatMessage.content !== "string"
      ) {
        return [];
      }
      return [{ role: chatMessage.role, content: chatMessage.content }];
    });
    const storedRepositoryContext = threadState?.repositoryGitHubContext ?? null;
    const storedGitLabContext = await keepGitLabContextIfCurrent({
      localOrganizationId: organizationId,
      context: threadState?.repositoryGitLabContext,
    });
    const storedBitbucketContext = await keepBitbucketContextIfConnected({
      localOrganizationId: organizationId,
      context: threadState?.repositoryBitbucketContext,
    });
    const hasStoredRepositoryContext = Boolean(
      storedRepositoryContext ?? storedGitLabContext ?? storedBitbucketContext,
    );
    const languageModel = await resolveHyperlocaliseAgentLanguageModel({
      organizationId,
      projectId,
    });
    let classificationTokenUsage: AiTokenUsage | null = null;
    const classification = await classifyConversation({
      currentMessage: message.text,
      conversationText,
      hasFileAttachments: hasTranslationAttachments,
      hasStoredRepositoryContext,
      surface: "slack",
      model: languageModel.model,
      onUsage: (usage) => {
        classificationTokenUsage = extractAiSdkTokenUsage(usage);
      },
    });
    log.info(
      {
        needsRepositoryTools: classification.needsRepositoryTools,
        continuesRepositoryThread: classification.continuesRepositoryThread,
        hasStoredRepositoryContext,
        hasConnectorConfig: Boolean(connectorConfig),
      },
      "slack agent conversation classified",
    );

    const repositoryResolution = await resolveConversationRepositoryContext({
      surface: "slack",
      organizationId,
      localUserId: membership.localUserId,
      projectId,
      conversationText,
      currentMessageText: message.text,
      classification,
      repositorySession: threadState,
      connectorConfig,
      channelId,
    });

    if (repositoryResolution.clarificationFollowUp) {
      await removeEyesReaction(thread, message, log);
      wrapThreadPost(thread, interactionId);
      await thread.post({ markdown: repositoryResolution.clarificationFollowUp });
      return;
    }

    const resolvedRepositoryContext = repositoryResolution.context;
    const resolvedGitlabContext = repositoryResolution.gitlabContext;
    const resolvedBitbucketContext = repositoryResolution.bitbucketContext ?? null;
    const repositoryContextInstructions = repositoryResolution.instructions;
    let updatedThreadState = repositoryResolution.updatedSession;

    if (
      updatedThreadState?.repositoryGitHubContext ||
      updatedThreadState?.repositoryGitLabContext ||
      updatedThreadState?.repositoryBitbucketContext
    ) {
      await thread.setState({
        ...threadState,
        repositoryGitHubContext: updatedThreadState.repositoryGitHubContext,
        repositoryGitLabContext: updatedThreadState.repositoryGitLabContext,
        repositoryBitbucketContext: updatedThreadState.repositoryBitbucketContext,
      });
    }

    if (imageAttachments.length > 0) {
      const imageResult = await handleSlackImageAttachments(thread, message, {
        languageModel,
        imageAttachments,
        conversationMessages: imageIntentMessages,
        threadState,
        storage: imageStorageContext,
        beforeLocalize: async () => {
          await removeEyesReaction(thread, message, log);
          wrapThreadPost(thread, interactionId);
        },
        beforePostGeneratedImage: async () => {
          await removeEyesReaction(thread, message, log);
        },
      });

      if (imageResult.questionImages) {
        // The assistant answers it, with the text of the screenshot.
        persistedUserText = await appendSlackImageTextContext(
          persistedUserText,
          imageResult.questionImages,
          { organizationId, projectId },
        );
        await updateInteractionMessage(persistedMessage.id, { text: persistedUserText });
      } else if (storedFileAttachments.length === 0) {
        return;
      }
    } else if (threadHasStoredSlackImages(threadState)) {
      await removeEyesReaction(thread, message, log);
      const followUpResult = await handleSlackImageFollowUp(thread, message, {
        languageModel,
        conversationMessages: imageIntentMessages,
        threadState,
        storage: imageStorageContext,
        beforeLocalize: () => {
          wrapThreadPost(thread, interactionId);
        },
        beforePostGeneratedImage: async () => {
          await removeEyesReaction(thread, message, log);
        },
      });

      if (followUpResult.handled) {
        return;
      }
    }

    const chatMessages = replaceLastUserMessage(loadedMessages, persistedUserText);
    const latestThreadState = (await thread.state) as SlackBotThreadState | null;
    let sandboxId: string | null = null;
    if (resolvedRepositoryContext) {
      const sandboxResult = await getOrCreateConversationRepositorySandbox({
        conversationId: interactionId,
        surface: "slack",
        githubContext: resolvedRepositoryContext,
        repositorySession: updatedThreadState ?? latestThreadState,
      });
      sandboxId = sandboxResult.sandboxId;
      updatedThreadState = sandboxResult.updatedSession;
      try {
        await thread.setState({
          ...latestThreadState,
          ...updatedThreadState,
        });
        await stopStaleRepositorySandbox(sandboxResult.staleSandboxId, log);
      } catch (error) {
        if (sandboxResult.sandboxCreated) {
          await stopRepositorySandbox(sandboxResult.sandboxId).catch((cleanupError: unknown) => {
            log.warn(
              { err: serializeErrorForLog(cleanupError), sandboxId: sandboxResult.sandboxId },
              "repository sandbox cleanup failed after slack state write failure",
            );
          });
        }
        throw error;
      }
    } else if (resolvedGitlabContext) {
      const sandboxResult = await getOrCreateConversationGitlabRepositorySandbox({
        conversationId: interactionId,
        surface: "slack",
        gitlabContext: resolvedGitlabContext,
        repositorySession: updatedThreadState ?? latestThreadState,
        organizationId,
        localUserId: membership.localUserId,
      });
      sandboxId = sandboxResult.sandboxId;
      updatedThreadState = sandboxResult.updatedSession;
      try {
        await thread.setState({
          ...latestThreadState,
          ...updatedThreadState,
        });
        await stopStaleRepositorySandbox(sandboxResult.staleSandboxId, log);
      } catch (error) {
        if (sandboxResult.sandboxCreated) {
          await stopRepositorySandbox(sandboxResult.sandboxId).catch((cleanupError: unknown) => {
            log.warn(
              { err: serializeErrorForLog(cleanupError), sandboxId: sandboxResult.sandboxId },
              "gitlab repository sandbox cleanup failed after slack state write failure",
            );
          });
        }
        throw error;
      }
    } else if (resolvedBitbucketContext) {
      const sandboxResult = await getOrCreateConversationBitbucketRepositorySandbox({
        conversationId: interactionId,
        surface: "slack",
        bitbucketContext: resolvedBitbucketContext,
        repositorySession: updatedThreadState ?? latestThreadState,
        organizationId,
      });
      sandboxId = sandboxResult.sandboxId;
      updatedThreadState = sandboxResult.updatedSession;
      try {
        await thread.setState({
          ...latestThreadState,
          ...updatedThreadState,
        });
        await stopStaleRepositorySandbox(sandboxResult.staleSandboxId, log);
      } catch (error) {
        if (sandboxResult.sandboxCreated) {
          await stopRepositorySandbox(sandboxResult.sandboxId).catch((cleanupError: unknown) => {
            log.warn(
              { err: serializeErrorForLog(cleanupError), sandboxId: sandboxResult.sandboxId },
              "bitbucket repository sandbox cleanup failed after slack state write failure",
            );
          });
        }
        throw error;
      }
    }

    const [hasTmsIntegration, hasVisualMockSkill] = await Promise.all([
      resolveOrganizationHasTmsIntegration(organizationId),
      resolveWorkspaceVisualMockFlag({
        organizationId,
        localUserId: membership.localUserId,
      }),
    ]);

    const agent = await createConversationToolLoopAgent({
      surface: "slack",
      toolContext: {
        conversationId: interactionId,
        organizationId,
        localUserId: membership.localUserId,
        membershipRole: membership.role,
        projectId,
        db,
        slackThreadId: thread.id,
        ...(sandboxId
          ? {
              sandboxId,
              githubContext: resolvedRepositoryContext,
              gitlabContext: resolvedGitlabContext,
              bitbucketContext: resolvedBitbucketContext,
              workMode:
                hasVisualMockSkill && resolvedRepositoryContext
                  ? ("write" as const)
                  : ("read_only" as const),
              repositorySource: "slack" as const,
              actor: {
                sourceUserId: message.author.userId,
                userId: membership.localUserId,
                role: membership.role,
              },
            }
          : {}),
      },
      hasFileAttachments: hasTranslationAttachments,
      hasTmsIntegration,
      hasVisualMockSkill,
      additionalInstructions: [
        buildFileTranslationInstructions(),
        SLACK_JOB_RESULT_INSTRUCTIONS,
        repositoryContextInstructions,
      ]
        .filter((instruction): instruction is string => instruction !== null)
        .join("\n\n"),
      languageModel,
    });
    log.info(
      {
        hasRepositoryContext: Boolean(
          resolvedRepositoryContext ?? resolvedGitlabContext ?? resolvedBitbucketContext,
        ),
        hasSandbox: Boolean(sandboxId),
        hasFileAttachments: hasTranslationAttachments,
      },
      "running slack conversation agent",
    );

    const usageOperationKey = `slack-agent-turn:${persistedMessage.id}:agent_runs`;
    const usageDimensions = {
      surface: "slack",
      agent_surface: "chat",
      repository_tools: Boolean(sandboxId),
      ...(projectId ? { project_id: projectId } : {}),
    };
    await reserveAgentRuntimeUsage({
      organizationId,
      operationKey: usageOperationKey,
      source: "slack_agent_turn",
      interactionId,
      dimensions: usageDimensions,
    });

    const result = await agent.generate({ messages: chatMessages });
    await trackSucceededAgentRuntimeUsage({
      meter: { lineItemId: "ai.chat.tokens" },
      organizationId,
      operationKey: usageOperationKey,
      dimensions: usageDimensions,
      ...agentTurnTokenBilling({
        classificationTokenUsage,
        turnTokenUsage: extractGenerateResultTokenUsage(result),
        languageModel,
      }),
      aiCreditSource: "slack_agent_turn",
      interactionId,
    });

    const screenshots = extractSuccessfulCaptureScreenshots(result);
    const screenshotFiles = await buildSlackScreenshotFileUploads({
      screenshots,
      organizationId,
      projectId,
    });
    log.info(
      {
        hasReplyText: result.text.trim().length > 0,
        screenshotCount: screenshots.length,
        screenshotUploadCount: screenshotFiles.length,
      },
      "slack conversation agent completed",
    );

    await removeEyesReaction(thread, message, log);
    wrapThreadPost(thread, interactionId);
    const replyText = result.text.trim();
    if (replyText && screenshotFiles.length > 0) {
      await thread.post({ markdown: replyText, files: screenshotFiles });
    } else if (replyText) {
      await thread.post({ markdown: replyText });
    } else if (screenshotFiles.length > 0) {
      await thread.post({ markdown: "", files: screenshotFiles });
    }
  } catch (error) {
    log.error({ err: serializeErrorForLog(error) }, "slack agent message processing failed");
    await removeEyesReaction(thread, message, log);
    wrapThreadPost(thread, interactionId);
    await thread.post({
      markdown:
        error instanceof AiDisabledError
          ? error.message
          : "I'm having trouble processing that right now. Attach a supported file or image with a target language and I can help translate it.",
    });
  }
}

export async function handleNewConversation(thread: Thread<SlackBotState>, message: Message) {
  if (message.author.isBot) {
    return;
  }

  const teamId = extractTeamId(message);
  if (!teamId) {
    return;
  }

  const connector = await findSlackConnector(teamId);
  if (!connector) {
    return;
  }

  const slackUser = await getSlackUser(thread, message.author.userId);
  const membership = slackUser?.email
    ? await lookupMembership({ email: slackUser.email, organizationId: connector.organizationId })
    : null;
  if (!membership) {
    await warnUnauthorizedSlackSender(
      thread,
      message,
      logger.child({ slackThreadId: thread.id, organizationId: connector.organizationId }),
    );
    return;
  }

  const aiFeatures = await ensureAiFeaturesAllowed({
    organizationId: connector.organizationId,
    projectId: null,
  });
  if (!aiFeatures.ok) {
    await thread.post({
      markdown: formatAiFeaturesRefusal(aiFeatures.error),
    });
    return;
  }

  const { interaction, isNew } = await getOrCreateInteraction(
    connector.organizationId,
    thread.id,
    message.text.slice(0, 100) || "Slack conversation",
  );

  await processSlackMessage(
    thread,
    message,
    interaction.id,
    connector.organizationId,
    interaction.projectId,
    (connector.config ?? null) as Record<string, unknown> | null,
    { isNewInteraction: isNew },
  );
}

async function stopWatchingSlackThread(thread: Thread<SlackBotState>) {
  await thread.unsubscribe().catch(() => {
    // Ignore unsubscribe failures; mention gating still prevents replies.
  });
}

export async function handleSubscribedMessage(thread: Thread<SlackBotState>, message: Message) {
  await stopWatchingSlackThread(thread);

  if (!message.isMention) {
    return;
  }

  await handleNewConversation(thread, message);
}

export async function getSlackBot() {
  if (botInstance) {
    return botInstance;
  }

  if (!env.SLACK_CLIENT_ID || !env.SLACK_CLIENT_SECRET || !env.SLACK_SIGNING_SECRET) {
    throw new Error("missing Slack bot configuration");
  }

  botInstance = new Chat({
    adapters: {
      slack: createSlackAdapter({
        clientId: env.SLACK_CLIENT_ID,
        clientSecret: env.SLACK_CLIENT_SECRET,
        signingSecret: env.SLACK_SIGNING_SECRET,
        userName: "hyperlocalise",
        logger: createChatLogger("slack"),
      }),
    },
    // The default drops a message that comes while the bot still works in the same thread. This one
    // lets it wait for its turn. The library's "queue" would skip messages when several wait.
    concurrency: { strategy: "concurrent", maxConcurrent: 1 },
    logger: createChatLogger("chat"),
    state: createChatStateAdapter(),
    userName: "hyperlocalise",
  });

  botInstance.onNewMention(handleNewConversation);
  botInstance.onDirectMessage(handleNewConversation);
  // Legacy subscribed channel threads still receive every message. Only @mentions
  // are processed, and the thread is unsubscribed so later untagged messages stay silent.
  botInstance.onSubscribedMessage(handleSubscribedMessage);

  return botInstance;
}
