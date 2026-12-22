// Answers the model calls of the e2e stack. Every reply is worked out from the request, so a test
// knows what to expect:
//
// - a translation is the source text after its target language: "[fr-FR] Welcome back"
// - a chat message "hello" is answered "Mock reply to: hello"
// - a source text or chat message that contains MOCK_AI_FAIL gets an error, as a refused call would
// - MOCK_AI_FAIL_de-DE in a file's string fails its translation to de-DE only
// - a source text that contains MOCK_AI_SAME comes back as it is, as a name does. Keep it one word:
//   apps try longer texts again when the reply equals the source.
// - a file's string that contains MOCK_AI_DROP_TAGS comes back without its inline tags, every time
// - MOCK_AI_DROP_TAGS_ONCE does so until `hl` says the reply failed its checks
// - a request that matches nothing here gets an error, so a new kind of call does not pass unnoticed
import { LLMock } from "./dist/index.js";

const PORT = 4010;
const FAIL_MARKER = /MOCK_AI_FAIL(?:_([A-Za-z]{2,3}(?:-[A-Za-z0-9]+)*))?/;

function textOf(message) {
  const content = message?.content ?? "";
  return typeof content === "string"
    ? content
    : content.map((part) => part.text ?? "").join("\n");
}

const translate = (locale, source) =>
  source.includes("MOCK_AI_SAME") ? source : `[${locale}] ${source}`;

// Inline tags reach the model as hidden tokens, such as \x1eHLHTPH_0123456789AB_0\x1f for HTML.
const withoutTags = (text) => text.replace(/\x1e[^\x1f]*\x1f/g, "");

/** Whether to drop the inline tags of this file string, as a careless model does. */
function dropsTags(source, request) {
  if (!source.includes("MOCK_AI_DROP_TAGS")) {
    return false;
  }
  // `hl` adds this to the system prompt when it asks again.
  const askedAgain = request.messages.some(
    (message) =>
      message.role === "system" && textOf(message).includes("Translation validation failed"),
  );
  return !(source.includes("MOCK_AI_DROP_TAGS_ONCE") && askedAgain);
}
const json = (value) => ({ content: JSON.stringify(value) });
const line = (text, label) => new RegExp(`^${label}: (.+)$`, "m").exec(text)?.[1].trim();

function refuse(message) {
  // 400, because clients try again after a 429 or a 5xx.
  return { error: { message, type: "invalid_request_error" }, status: 400 };
}

function reply(request) {
  const prompt = textOf(request.messages.findLast((message) => message.role === "user"));

  // `hl run` in a sandbox: `buildMultiFileConfig` in src/lib/translation/sandbox.ts.
  const fileString = /^Translate from \S+ to (\S+)\.\n\n([\s\S]+)$/.exec(prompt);
  // A string job (`stringTranslationPrompt`) and an editor suggestion (`editorCatRecommendationUser`
  // in go-svc) both end with the source text.
  const source = fileString?.[2] ?? /\n\nSource text:\n\n([\s\S]+)$/.exec(prompt)?.[1];
  const failure = FAIL_MARKER.exec(source ?? prompt);
  if (failure && (!failure[1] || failure[1] === fileString?.[1])) {
    return refuse("The AI mock was asked to fail");
  }
  if (fileString) {
    const translation = translate(fileString[1], source);
    return { content: dropsTags(source, request) ? withoutTags(translation) : translation };
  }
  const targetLocales = line(prompt, "Target locales");
  if (source && targetLocales) {
    const translations = targetLocales
      .split(", ")
      .map((locale) => ({ locale, text: translate(locale, source) }));
    return json({ translations });
  }
  const targetLocale = line(prompt, "Target locale");
  if (source && targetLocale) {
    return json({
      suggestion: translate(targetLocale, source),
      reasoning: "Suggested by the AI mock.",
    });
  }

  // `classifyConversation` before a chat turn.
  if (prompt.startsWith("Classify this Hyperlocalise agent conversation")) {
    return json({
      needsRepositoryTools: false,
      requiresPullRequest: false,
      shouldAskForRepositoryClarification: false,
      continuesRepositoryThread: false,
      currentMessageSpecifiesRepository: false,
      confidence: 1,
    });
  }
  // The assistant, which always has tools.
  if (request.tools?.length) {
    return { content: `Mock reply to: ${prompt.trim()}` };
  }
  return refuse(`The AI mock has no reply for this request: ${prompt.slice(0, 200)}`);
}

const mock = new LLMock({ host: "0.0.0.0", port: PORT });
mock.on({ endpoint: "chat", predicate: () => true }, (request) => {
  const response = reply(request);
  if (response.error) {
    console.error(response.error.message);
  }
  return response;
});
await mock.start();
console.log(`AI mock listening on ${PORT}`);

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => void mock.stop().then(() => process.exit(0)));
}
