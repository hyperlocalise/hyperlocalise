// Answers the model calls of the e2e stack. Every reply is worked out from the request, so a test
// knows what to expect:
//
// - a translation is the source text after its target language: "[fr-FR] Welcome back"
// - a JSON list of strings, which is how the texts of a rich text field are sent, gets it in each
//   string
// - a block of a document, or a selected passage, keeps its Markdown. Each line gets the language
//   after its heading, list or quote marks, and each table cell its own: "- [fr-FR] First item"
// - "Use glossary" on a passage puts each glossary term's translation in place of the term
// - the copy of a creative in Iris is translated the same way, with the glossary terms of the request
// - a chat message "hello" is answered "Mock reply to: hello"
// - a file's string that contains MOCK_AI_DROP_TAGS comes back without its inline tags, every time
// - MOCK_AI_DROP_TAGS_ONCE does so until `hl` says the reply failed its checks
// - a file's string that contains MOCK_AI_STRAY comes back with Chinese letters at its end, every
//   time, and MOCK_AI_STRAY_ONCE does so until the reply is said to have failed its checks
// - a source text or chat message that contains MOCK_AI_FAIL gets an error, as a refused call would
// - MOCK_AI_FAIL_de-DE in a file's string fails its translation to de-DE only
// - a source text with MOCK_AI_BUSY_2 is turned away twice with 429, then translated. Each prompt is
//   counted on its own, so a file string is counted for each language
// - a source text that contains MOCK_AI_KEEP comes back unchanged, as a product name would
// - MOCK_AI_END_WITH_<word> in the instructions of a file translation puts the word after each
//   translation, so two versions of an eval can differ
// - the judge of an eval picks the translation that equals the approved one, and "tie" when neither
//   or both do. With MOCK_AI_JUDGE_FIRST in the source text it picks what it is shown first
// - an automation's agent calls each tool the app asks for, with only the input that tool needs. The
//   issue it creates is titled "Filed by <automation name>"
// - the workflow assistant makes the changes it is given as JSON after MOCK_AI_EDIT_WORKFLOW, the
//   operations of its tool: MOCK_AI_EDIT_WORKFLOW [{ "op": "rename_workflow", "name": "Nightly" }]
// - a question of a workflow's Decide step gets the answer written for it in the step's inputs, or in an
//   image's text: MOCK_AI_ANSWER_<question id>=legal@0.9 is an option and how likely it is, "yes" and
//   "no" answer a yes or no question, and a number is the level of a score, counted from 0. Without
//   "@" the likelihood is 0.95. A question without an answer gets an unsure one. MOCK_AI_REFUSE makes
//   the model decline, and MOCK_AI_FAIL and MOCK_AI_BUSY_2 work as above
// - a workflow's AI Agent step answers with what follows MOCK_AI_AGENT_ANSWER in its prompt, up to the
//   end of the line
// - MOCK_AI_CALL_TOOL <name> <JSON input> in a prompt makes an agent call that tool, and answer with
//   what the tool returned. Without that tool it answers "No such tool: <name>, only <names>". Several
//   of them, each on a line of its own, are called one after another. After `react` with a heart it
//   answers nothing, as the tool asks
// - the public chat of an automation answers "hello" with "<automation name> replies to: hello". When
//   the automation has knowledge files it looks "hello" up in them first, and the answer ends with
//   the files that had something: "(from returns.md)"
// - MOCK_AI_HOLD_<name> in a chat message stops the streamed reply after its first words, until a test
//   sends the name to POST /released, or the app hangs up. A reply that is not streamed is not held
// - a guideline with MOCK_AI_FORBID_<word> in its text forbids that word, of letters and digits. A
//   guideline check finds a string that contains the word, in the same case, and the explanation
//   quotes it. Any other guideline is never broken. MOCK_AI_FAIL in a checked string fails the check
// - a guideline passage scores 0.1 when it shares no word with the text it is ranked for, which is
//   too low to be sent with a translation, and from 0.5 to 1 by how many of the text's words it has
// - a quality estimate of a translation is "excellent", 97 of 100. MOCK_AI_MQM_minor in it gives 75,
//   MOCK_AI_MQM_major 55 and MOCK_AI_MQM_critical 25, with one mistranslation on that marker
// - a grammar check, in the editor or a QA scan, finds nothing, except that the word MOCK_AI_GRAMMAR in
//   a translation should be "corrected", and that 以見 in a Japanese one is spelled 意見
// - the repository agent, which finds where a string is used, searches the clone for the string's text
//   with its own tool and names every place, such as `src/cart.tsx:3`. With no place it answers "not
//   found". A question in a query names its string in quotes. MOCK_AI_FAIL and MOCK_AI_BUSY_2 in what
//   it is asked work as above
// - a review of a pull request names every added line of a JSON file. One with an unclosed "{" is a
//   high-priority finding, with its file and line, and the others are fine
// - an automation that works on a repository reads its latest commits with `git log`, or the commits of
//   a pull request with `git diff`. It reviews them as a pull request, or with the skill that sums up
//   changes counts the lines that each file got and lost
// - a request to the bot in a pull request names its string in quotes, and is answered with the
//   places where the clone has it: "Your cart" is in `locales/en.json:3`
// - a translated image is the source PNG with other text in it. No pixels change: the text is in a
//   MockText chunk of the file. "Sign out" becomes "[fr-FR] Sign out", which is also what the mock
//   reads in the image when it is asked for its text. An image without that chunk has no text. Where
//   a reviewer wrote the wording for a line, the image gets that wording instead
// - an edited image says in its text what was asked for, on one line after the text it had:
//   "Changed: <instruction>", "Noted: 1. <note>; 2. <note>", "Erased: <instruction>" or "Background
//   removed". Reference images are counted: "(reference images: 1)". The editor redraws the
//   image before it sends it, so the text it had is gone. MOCK_AI_FAIL in an instruction or a note
//   fails the edit
// - a translated video is the source MP4 with other text in it. No frames change: the text is in a box
//   at the end of the file, translated as an image's text is. MOCK_AI_FAIL in it fails the video
// - text recognition finds the lines of the same MockText chunk, from top to bottom. A line that
//   ends with "@ 10,20,30,5" is found there: left, top, width and height in percent of the image.
//   MOCK_AI_FAIL in the text makes the image one that cannot be read
// - a scanned PDF's pages hold their text in comments of their drawing, "% MockText: Total due", one
//   for each block. MOCK_AI_FAIL in one makes the read fail
// - the email agent is asked what an email wants: to translate when it says "translate", else to
//   "check" when it says "check", or something unknown. Its target language is the locale or the
//   language in REQUEST_LOCALES that the email names, and MOCK_AI_UNSURE in it makes the answer unsure
// - the Slack bot reads the target language of an image in the same way. When a message leaves it out,
//   it is the last one the thread named. A message with a "?" asks about the image instead
// - the assistant looks up the text of an image that a Slack message asks about, and names each string
//   it finds: "Pay now" is checkout.pay in Website: <link>
// - a Slack message that says raise a query about "Pay now" in French: Is it a verb? makes the assistant
//   find that string and raise the query, with what follows the colon as its title
// - the assistant, asked for the context of "Your cart" as in the prompts the chat suggests, looks for the
//   string in the repositories of the chat, and names the places. The app asks which repository, when
//   the message does not name one and none was chosen
// - the assistant, when files come with a message, looks for the project the message names, attaches it
//   to the conversation and starts a translation job for each file. It says which it queued, or why not
// - `hl` on a person's computer sends its own prompt, and gets the same translations as above. A model
//   with "careless" in its name leaves out the placeholders, such as {name}
// - `hl check --ai` finds a wrong meaning in a translation with one of the MOCK_AI_MQM_ markers above,
//   and nothing in any other. `hl eval` gives a translation 1, or the marker's score: 0.8 for minor,
//   0.4 for major and 0.2 for critical, whether it asks a language model or a decision model
// - a recording of a dictated translation says "[fr] spoken translation.", with the language that the
//   app listens for, whatever is in it
// - a request that matches nothing here gets an error, so a new kind of call does not pass unnoticed
//
// It answers at two kinds of address and records which one each request used, and with which key:
//
// - 4010, plain HTTP: the managed gateway (AI_GATEWAY_BASE_URL), and its decision models
//   (AI_GATEWAY_EVALUATE_BASE_URL). Also AWS Textract, which matches screenshots to strings:
//   setup-aws.py points visual-context-match-lambda here
// - 443, HTTPS: the AI providers in PROVIDER_HOSTS, which the web app calls with a workspace's own
//   key. docker-compose.e2e.yml points those names here, so such a key never leaves the stack.
//
// Controls, over plain HTTP on 4060:
//
// - GET /requests?contains=<text>: the requests with this text in their body, oldest first, as
//   { service, key, model, status }. `service` is "gateway" or the provider's host name. With
//   several `contains`, the requests that have every one. Without any, `?key=<key>` returns the
//   requests sent with this key.
// - POST /rejected-keys { "key": "..." }: the providers refuse this key from now on, with 401
// - POST /released { "name": "..." }: the replies held by MOCK_AI_HOLD_<name> go on, and later ones
//   are not held
// - GET /ca.pem: the CA certificate of the providers, for a program outside the stack to trust
import { copyFileSync, readFileSync } from "node:fs";
import { createServer as createHttpServer, request as httpRequest } from "node:http";
import { createServer as createHttpsServer } from "node:https";
import { crc32, inflateSync } from "node:zlib";

import { decodeCbor, encodeCbor } from "./cbor.mjs";
import { LLMock } from "./dist/index.js";

const GATEWAY_PORT = 4010;
const PROVIDER_PORT = 443;
const CONTROL_PORT = 4060;
/** Where aimock listens, inside this container only. */
const REPLY_PORT = 4009;
const CERT_DIR = "/app/certs";
const PROVIDER_HOSTS = [
  "api.openai.com",
  "api.anthropic.com",
  "generativelanguage.googleapis.com",
  "api.groq.com",
  "api.mistral.ai",
];
/** Older requests are forgotten, so a long run does not fill the memory. */
const MAX_RECORDED_REQUESTS = 10_000;
/** Where decision models answer, after AI_GATEWAY_EVALUATE_BASE_URL: `decidePath` in internal/aisdk. */
const DECISION_PATH = "/v1/decision-model";
/** Where guideline passages are ranked, after AI_GATEWAY_BASE_URL: `rerankPath` in internal/rerank. */
const RERANK_PATH = "/v1/rerank";
const END_MARKER = /MOCK_AI_END_WITH_([\p{L}\p{N}]+)/u;
const FORBID_MARKER = /MOCK_AI_FORBID_([\p{L}\p{N}]+)/gu;
/** Where images are translated: `generateImage` in the web app sends the source image along. */
const IMAGE_EDIT_PATH = "/v1/images/edits";
/** Where the gateway makes videos: `generateVideo` in the web app sends the source video along. */
const VIDEO_PATH = "/v1/video-model";
/** Where the gateway turns speech into text: `transcriptionModelURL` in go-svc. */
const TRANSCRIPTION_PATH = "/v4/ai/transcription-model";
/** Where AWS Textract reads text: `DetectLines` in textract.go of visual-context-match-lambda. */
const TEXT_DETECTION_PATH = "/service/Textract/operation/DetectDocumentText";
/** Where a line of an image's text is, in percent: left, top, width and height. */
const LINE_POSITION = / @ ([\d.]+),([\d.]+),([\d.]+),([\d.]+)$/;
/** The languages people name in a message to an agent. A locale such as "fr-FR" works too. */
const REQUEST_LOCALES = {
  French: "fr-FR",
  German: "de-DE",
  Japanese: "ja-JP",
  Spanish: "es-ES",
};
const PNG_SIGNATURE = Buffer.from("89504e470d0a1a0a", "hex");
/** The keyword of the PNG chunk that holds an image's text: `pngWithText` in the e2e helpers. */
const IMAGE_TEXT_KEYWORD = "MockText";
const IMAGE_TEXT_PREFIX = "Text in the image:\n";
const SCAN_TEXT_PREFIX = "Text in the scan:\n";
/** Stands in for a source image that is not a PNG. */
const ONE_PIXEL_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);
const MQM_MARKER = /MOCK_AI_MQM_(minor|major|critical)/;
const GRAMMAR_MARKER = "MOCK_AI_GRAMMAR";
/** A wrong kanji, and the right one. */
const JAPANESE_TYPO = { text: "以見", suggestion: "意見" };
/** The quality level of each severity: an index in `QE_QUALITY_LEVELS` in the web app. */
const QUALITY_LEVELS = { critical: 0, major: 1, minor: 2, none: 4 };
/** The rating, from 1 to 5, that `hl eval` gets for a translation with this severity. */
const EVAL_RATINGS = { critical: 1, major: 2, minor: 4, none: 5 };
const REFUSE_MARKER = "MOCK_AI_REFUSE";
/** An answer for a workflow's Decide step: question ID, answer and likelihood. */
const ANSWER_MARKER = /MOCK_AI_ANSWER_([a-z][a-z0-9_]*)=([\w.-]+)(?:@([\d.]+))?/g;
const DEFAULT_LIKELIHOOD = 0.95;
const AGENT_ANSWER = /MOCK_AI_AGENT_ANSWER (.+)/;
const AGENT_TOOL_CALL = /MOCK_AI_CALL_TOOL (\S+) (\{.*\})/g;
const HOLD_MARKER = /MOCK_AI_HOLD_([A-Za-z0-9]+)/;
const BUSY_MARKER = /MOCK_AI_BUSY_(\d+)/;
const FAIL_MARKER = /MOCK_AI_FAIL(?:_([A-Za-z]{2,3}(?:-[A-Za-z0-9]+)*))?/;

function textOf(message) {
  const content = message?.content ?? "";
  return typeof content === "string"
    ? content
    : content.map((part) => part.text ?? "").join("\n");
}

const translate = (locale, source) =>
  source.includes("MOCK_AI_KEEP") ? source : `[${locale}] ${source}`;
/** Translates a string, or each string of a JSON list: the texts of a rich text field from a CMS. */
function translateTexts(locale, source) {
  try {
    const texts = JSON.parse(source);
    if (Array.isArray(texts) && texts.every((text) => typeof text === "string")) {
      return JSON.stringify(texts.map((text) => translate(locale, text)));
    }
  } catch {
    // Not a list.
  }
  return translate(locale, source);
}

/** The heading, list and quote marks that a line of Markdown starts with, and its text. */
const MARKDOWN_LINE = /^(\s*(?:(?:#{1,6}|[-*+]|\d+[.)]|>)\s+)*)(.*)$/;

/** Translates Markdown line by line, and leaves its structure as it is. */
function translateMarkdown(locale, source) {
  return source
    .split("\n")
    .map((text) => {
      // An empty line, a divider, or the line under a table's header.
      if (/^[\s|:-]*$/.test(text)) {
        return text;
      }
      if (text.startsWith("|")) {
        const cells = text.split("|").slice(1, -1);
        return `|${cells.map((cell) => ` ${translate(locale, cell.trim())} `).join("|")}|`;
      }
      const [, marks, rest] = MARKDOWN_LINE.exec(text);
      return `${marks}${translate(locale, rest)}`;
    })
    .join("\n");
}

/** Puts the prompt's glossary terms in a passage: "- workspace -> espace de travail (fr-FR)". */
function withGlossaryTerms(passage, prompt) {
  const terms = /^Glossary terms:\n((?:- .+\n?)+)/m.exec(prompt)?.[1] ?? "";
  return [...terms.matchAll(/^- (.+?) -> (.+?) \([^()]+\)$/gm)].reduce(
    (text, [, term, translation]) => text.replaceAll(term, translation),
    passage,
  );
}

/** The suggestion for one string, one block of a document, or a passage selected in it. */
function suggest(locale, source, system) {
  if (system.includes("Reviewer action: Align the selected passage")) {
    return withGlossaryTerms(source, system);
  }
  // `translateBlock` and `selectionAi` in content-editor-file-preview-view.tsx.
  return /Translate this one Markdown block|Reviewer action: /.test(system)
    ? translateMarkdown(locale, source)
    : translate(locale, source);
}

const withoutPlaceholders = (text) => text.replace(/\s*\{\w+\}/g, "");

const json = (value) => ({ content: JSON.stringify(value) });
const line = (text, label) => new RegExp(`^${label}: (.+)$`, "m").exec(text)?.[1].trim();

// Inline tags reach the model as hidden tokens, such as \x1eHLHTPH_0123456789AB_0\x1f for HTML.
const withoutTags = (text) => text.replace(/\x1e[^\x1f]*\x1f/g, "");

/**
 * Whether this file string asks for a mistake: `marker` for one in every reply, and the marker with
 * _ONCE until the reply is said to have failed its checks.
 */
function makesMistake(marker, source, request) {
  if (!source.includes(marker)) {
    return false;
  }
  // `hl` and the file translation worker add this to the system prompt when they ask again.
  const askedAgain = request.messages.some(
    (message) =>
      message.role === "system" && textOf(message).includes("Translation validation failed"),
  );
  return !(source.includes(`${marker}_ONCE`) && askedAgain);
}

function refuse(message) {
  // 400, because clients try again after a 429 or a 5xx.
  return { error: { message, type: "invalid_request_error" }, status: 400 };
}

/** How often each prompt with a BUSY_MARKER was turned away. */
const turnedAway = new Map();

/** Whether to turn this prompt away once more, as a service with too many requests does. */
function isBusyFor(prompt, times) {
  const count = turnedAway.get(prompt) ?? 0;
  if (count >= times) {
    return false;
  }
  turnedAway.set(prompt, count + 1);
  return true;
}

/** The error that a marker in `text` asks for, if any. `locale` is the one translated to. */
function trouble(text, prompt, locale) {
  const failure = FAIL_MARKER.exec(text);
  if (failure && (!failure[1] || failure[1] === locale)) {
    return refuse("The AI mock was asked to fail");
  }
  const busy = BUSY_MARKER.exec(text);
  if (busy && isBusyFor(prompt, Number(busy[1]))) {
    return {
      error: { message: "Too many requests: the AI mock is busy", type: "rate_limit_error" },
      status: 429,
    };
  }
  return undefined;
}

/**
 * The tool call of an automation's agent. The app forces one planned tool on each model call:
 * `forcedWorkspaceOrchestratorStep` in the web app.
 */
function automationToolCall(automationName, request) {
  const choice = request.tool_choice;
  // OpenAI's Responses API has the name at the top, and Chat Completions inside `function`.
  const name = choice?.name ?? choice?.function?.name;
  if (!name) {
    return refuse("The AI mock only plays an automation whose tools are forced");
  }
  const inputs = {
    create_issue: { issues: [{ title: `Filed by ${automationName}` }] },
    use_mcp_server: { objective: `Use the server for ${automationName}` },
    use_web_search: { objective: `What is new for ${automationName}?` },
    use_ahrefs: { objective: `Look up the keywords of ${automationName}` },
    use_semrush: { objective: `Look up the keywords of ${automationName}` },
    use_zernio: { objective: `Make the ads of ${automationName}` },
  };
  const input = inputs[name] ?? {};
  return { toolCalls: [{ name, arguments: JSON.stringify(input) }] };
}

/** What an agent does that is told which tools to call: each call, then what the tools returned. */
function toldToolCall(prompt, request) {
  const calls = [...prompt.matchAll(AGENT_TOOL_CALL)];
  if (calls.length === 0) {
    return undefined;
  }
  const asked = request.messages.findLastIndex(({ role }) => role === "user");
  const answers = request.messages.slice(asked).filter(({ role }) => role === "tool");
  const next = calls[answers.length];
  if (!next) {
    // The heart is the whole reply to a message that is only thanks.
    if (calls.every(([, name, input]) => name === "react" && JSON.parse(input).emoji === "❤️")) {
      return { content: "" };
    }
    return { content: answers.map((answer) => `The tool returned: ${textOf(answer)}`).join("\n") };
  }
  const [, name, input] = next;
  const offered = (request.tools ?? []).map((tool) => (tool.function ?? tool).name);
  return offered.includes(name)
    ? { toolCalls: [{ name, arguments: input }] }
    : { content: `No such tool: ${name}, only ${offered.join(", ") || "none"}` };
}

/** The first word this guideline passage forbids that the text contains. */
function forbiddenWord(passage, text) {
  return [...passage.matchAll(FORBID_MARKER)]
    .map(([, word]) => word)
    .find((word) => text.includes(word));
}

/** Answers a decision request, by the JSON it is about. */
function decide({ stateParts, questions }) {
  const state = stateParts?.find((part) => part.type === "json")?.value;
  const ids = Object.keys(questions ?? {});
  if (ids.length > 0 && state?.segments && state.passages) {
    return decideGuidelines(state, questions, ids);
  }
  if (state?.segments && ids.includes("s1_mistranslation")) {
    return decideFileCheck(state.segments, questions, ids);
  }
  if (state?.candidate && ids.includes("accuracy")) {
    return decideEvalRating(state.candidate, questions, ids);
  }
  if (ids.length > 0 && Array.isArray(state) && ids.includes("s0_quality")) {
    return decideQuality(state, questions, ids);
  }
  return ids.length > 0
    ? decideWorkflowStep(stateParts ?? [], questions)
    : refuse("The AI mock decides at least one question");
}

/** A workflow's Decide step: `executeVisualDecideNode` in the web app. */
function decideWorkflowStep(stateParts, questions) {
  const text = stateParts.map(readStatePart).join("\n");
  // The busy count is for the whole request, so a step that asks again is counted once.
  const error = trouble(text, text);
  if (error) {
    return error;
  }
  const written = new Map(
    [...text.matchAll(ANSWER_MARKER)].map(([, id, answer, likelihood]) => [
      id,
      { answer, likelihood: Number(likelihood ?? DEFAULT_LIKELIHOOD) },
    ]),
  );
  const refused = text.includes(REFUSE_MARKER);
  const answers = Object.fromEntries(
    Object.entries(questions).map(([id, question]) => [
      id,
      refused ? { type: "refusal" } : answerQuestion(question, written.get(id)),
    ]),
  );
  return { answers, usage: { inputTokens: 1, outputTokens: 1 } };
}

/** The text of a part of what is decided on. An image counts as the text in it. */
function readStatePart(part) {
  if (part.type === "text") {
    return part.text;
  }
  if (part.type === "json") {
    return JSON.stringify(part.value);
  }
  const data = part.data?.data ?? part.data;
  return typeof data === "string" ? textInImage(Buffer.from(data, "base64")) : "";
}

function answerQuestion({ type, criteria }, written) {
  if (type === "boolean") {
    const likelihood = written?.likelihood ?? 0.5;
    return { type, probability: written?.answer === "no" ? 1 - likelihood : likelihood };
  }
  if (type === "score") {
    return { type, score: written ? Number(written.answer) : (criteria.length - 1) / 2 };
  }
  const options = Object.keys(criteria);
  const choice = written?.answer ?? options[0];
  const likelihood = written?.likelihood ?? 1 / options.length;
  // The rest is shared by the other options.
  const probabilities = options.map((option) => [
    option,
    option === choice ? likelihood : (1 - likelihood) / (options.length - 1),
  ]);
  return { type, choice, probabilities: Object.fromEntries(probabilities) };
}

/**
 * A guideline check: `classifyQuestions` in internal/guidelines/check. Question "s2_P1" asks whether
 * the second segment breaks the first passage.
 */
function decideGuidelines(state, questions, ids) {
  if (FAIL_MARKER.test(JSON.stringify(state.segments))) {
    return refuse("The AI mock was asked to fail");
  }
  const answers = {};
  for (const id of ids) {
    const [, segmentNumber, passageNumber] = /^s(\d+)_P(\d+)$/.exec(id) ?? [];
    const segment = state.segments[segmentNumber - 1];
    const passage = state.passages[passageNumber - 1];
    if (!segment || !passage || questions[id].type !== "boolean") {
      return refuse(`The AI mock does not know the question ${id}`);
    }
    const broken = state.checks.some((field) => forbiddenWord(passage.text, segment[field] ?? ""));
    answers[id] = { type: "boolean", probability: broken ? 1 : 0 };
  }
  return { answers, usage: { inputTokens: 1, outputTokens: 1 } };
}

function wordsOf(text) {
  return new Set(text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
}

/** Ranks documents for a query by the words they share: `Rerank` in internal/rerank. */
function rerank({ query, documents, top_n: topN }) {
  if (typeof query !== "string" || !Array.isArray(documents) || !Number.isInteger(topN)) {
    return refuse("The AI mock ranks documents for a query, with top_n");
  }
  const queryWords = [...wordsOf(query)];
  const results = documents.map((document, index) => {
    const words = wordsOf(document);
    const shared = queryWords.filter((word) => words.has(word)).length;
    return { index, relevance_score: shared === 0 ? 0.1 : 0.5 + shared / queryWords.length / 2 };
  });
  results.sort((a, b) => b.relevance_score - a.relevance_score);
  return { results: results.slice(0, topN) };
}

/** The judge of an eval: `judgeRequest` in internal/evals. */
function judgeEval({ sourceText, approvedTranslation, first, second }) {
  if (sourceText.includes("MOCK_AI_JUDGE_FIRST")) {
    return json({ winner: "first" });
  }
  const isFirst = first === approvedTranslation;
  const isSecond = second === approvedTranslation;
  return json({ winner: isFirst === isSecond ? "tie" : isFirst ? "first" : "second" });
}

const severityOf = (translation) => MQM_MARKER.exec(translation)?.[1] ?? "none";

/**
 * A quality estimate: `buildQualityDecisionQuestions` in the web app. For the first segment it asks
 * "s0_quality", "s0_severity" and one question for each MQM dimension, such as "s0_accuracy".
 */
function decideQuality(segments, questions, ids) {
  if (FAIL_MARKER.test(JSON.stringify(segments))) {
    return refuse("The AI mock was asked to fail");
  }
  const answers = {};
  for (const id of ids) {
    const [, index, about] = /^s(\d+)_(.+)$/.exec(id) ?? [];
    const { type } = questions[id];
    if (!segments[index]) {
      return refuse(`The AI mock does not know the question ${id}`);
    }
    const severity = severityOf(segments[index].translation);
    if (type === "score") {
      answers[id] = { type, score: QUALITY_LEVELS[severity] };
    } else if (type === "choice") {
      answers[id] = { type, choice: severity };
    } else {
      answers[id] = { type, probability: about === "accuracy" && severity !== "none" ? 1 : 0 };
    }
  }
  return { answers, usage: { inputTokens: 1, outputTokens: 1 } };
}

/**
 * The AI checks of `hl check --ai`: `checkQuestion` in apps/cli/internal/i18n/aiqa. For the first
 * string it asks "s1_mistranslation", "s1_quality" and so on.
 */
function decideFileCheck(segments, questions, ids) {
  if (FAIL_MARKER.test(JSON.stringify(segments))) {
    return refuse("The AI mock was asked to fail");
  }
  const answers = {};
  for (const id of ids) {
    const [, segmentId, check] = /^(s\d+)_(.+)$/.exec(id) ?? [];
    const segment = segments.find((candidate) => candidate.id === segmentId);
    if (!segment) {
      return refuse(`The AI mock does not know the question ${id}`);
    }
    const severity = severityOf(segment.target);
    const { type } = questions[id];
    answers[id] =
      type === "score"
        ? { type, score: QUALITY_LEVELS[severity] }
        : { type, probability: check === "mistranslation" && severity !== "none" ? 1 : 0 };
  }
  return { answers, usage: { inputTokens: 1, outputTokens: 1 } };
}

/** The decision judge of `hl eval`: `ScoreRubric` in the same package. Levels count from 0. */
function decideEvalRating(candidate, questions, ids) {
  const score = EVAL_RATINGS[severityOf(candidate)] - 1;
  const answers = Object.fromEntries(ids.map((id) => [id, { type: questions[id].type, score }]));
  return { answers, usage: { inputTokens: 1, outputTokens: 1 } };
}

/** The errors of translations with a low estimate: `buildQualityEstimatePrompt` in the web app. */
function explainQuality(prompt) {
  const scores = { critical: 25, major: 55, minor: 75, none: 97 };
  const segments = JSON.parse(prompt.slice(prompt.lastIndexOf("\n\n") + 2));
  return json({
    segments: segments.map(({ id, translation }) => {
      const [text, severity = "none"] = MQM_MARKER.exec(translation) ?? [];
      const explanation = `The AI mock calls this a ${severity} mistranslation.`;
      return {
        id,
        score: scores[severity],
        reason: text ? explanation : "No issues found.",
        errors: text
          ? [
              {
                text,
                dimension: "accuracy",
                subcategory: "mistranslation",
                severity,
                explanation,
              },
            ]
          : [],
      };
    }),
  });
}

/** The mistakes that the grammar check asks for: `buildGrammarPrompt` in the web app. */
function findGrammarMistakes(prompt) {
  const languages = JSON.parse(prompt.slice(prompt.lastIndexOf("\n\n") + 2));
  return json({
    mistakes: languages.flatMap(({ language, strings }) =>
      strings.flatMap(({ id, translation }) => [
        ...(translation.includes(GRAMMAR_MARKER)
          ? [
              {
                id,
                kind: "grammar",
                text: GRAMMAR_MARKER,
                suggestion: "corrected",
                explanation: "The AI mock calls this a grammar mistake.",
              },
            ]
          : []),
        ...(language.startsWith("ja") && translation.includes(JAPANESE_TYPO.text)
          ? [
              {
                id,
                kind: "spelling",
                ...JAPANESE_TYPO,
                explanation: "The AI mock calls this a wrong kanji.",
              },
            ]
          : []),
      ]),
    ),
  });
}

/** The chunks of a PNG, as { type, data, bytes }. Empty for any other image. */
function pngChunks(image) {
  const chunks = [];
  if (!image.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) {
    return chunks;
  }
  for (let start = PNG_SIGNATURE.length; start + 12 <= image.length; ) {
    const end = start + 12 + image.readUInt32BE(start);
    chunks.push({
      type: image.toString("latin1", start + 4, start + 8),
      data: image.subarray(start + 8, end - 4),
      bytes: image.subarray(start, end),
    });
    start = end;
  }
  return chunks;
}

// An iTXt chunk: the keyword, then five zero bytes for no compression, language or translation.
const IMAGE_TEXT_HEADER = Buffer.from(`${IMAGE_TEXT_KEYWORD}\0\0\0\0\0`, "latin1");
const isImageText = ({ type, data }) =>
  type === "iTXt" && data.subarray(0, IMAGE_TEXT_HEADER.length).equals(IMAGE_TEXT_HEADER);

function textInImage(image) {
  const chunk = pngChunks(image).find(isImageText);
  return chunk ? chunk.data.toString("utf8", IMAGE_TEXT_HEADER.length) : "";
}

/** The same image with this text in place of its own. */
function imageWithText(image, text) {
  const own = pngChunks(image);
  const chunks = own.length > 0 ? own : pngChunks(ONE_PIXEL_PNG);
  const body = Buffer.concat([Buffer.from("iTXt"), IMAGE_TEXT_HEADER, Buffer.from(text)]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(body.length - 4);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(body));
  const kept = chunks.filter((chunk) => !isImageText(chunk)).map(({ bytes }) => bytes);
  // The last chunk of a PNG is always its end.
  return Buffer.concat([PNG_SIGNATURE, ...kept.slice(0, -1), length, body, checksum, kept.at(-1)]);
}

/**
 * What an edit of a translated image asks for, or undefined for any other prompt: `imageEditPrompt`
 * in the web app.
 */
function askedImageEdit(prompt, hasMask) {
  const change = /brush strokes drawn over the image[^\n]*\nChange: ([\s\S]+?)\nApply the change/;
  if (change.test(prompt)) {
    return `Changed: ${change.exec(prompt)[1]}`;
  }
  if (/^Numbered \S+ markers are pinned to /.test(prompt)) {
    return `Noted: ${prompt.match(/^\d+\. .+$/gm).join("; ")}`;
  }
  if (hasMask && prompt.startsWith("Remove what is in the transparent area of the mask")) {
    return `Erased: ${prompt.split("\n").slice(1).join(" ")}`.trim();
  }
  return prompt.startsWith("Remove the background completely") ? "Background removed" : undefined;
}

/** The wording reviewers wrote for the texts of an image: `imageTextLayerPrompt` in the web app. */
function reviewedWording(prompt) {
  const regions = JSON.parse(/^\[\{"id":.*\}\]$/m.exec(prompt)?.[0] ?? "[]");
  return new Map(
    regions
      .filter(({ replacementText }) => replacementText)
      .map(({ sourceText, replacementText }) => [sourceText, replacementText]),
  );
}

const imageReply = (image) => ({
  created: 0,
  output_format: "png",
  data: [{ b64_json: image.toString("base64") }],
  usage: { input_tokens: 1, output_tokens: 1, total_tokens: 2 },
});

/** Translates the text in an image: `buildImageLocalizationPrompt` in the web app. Or edits it. */
async function editImage(form) {
  const prompt = String(form.get("prompt") ?? "");
  // The image to work on, then the reference images of an edit.
  const files = [...form.getAll("image"), ...form.getAll("image[]")];
  const references = files.length - 1;
  const [file] = files;
  if (!file) {
    return refuse("The AI mock only works on an image");
  }
  const image = Buffer.from(await file.arrayBuffer());
  const source = textInImage(image);

  const edit = askedImageEdit(prompt, form.has("mask"));
  if (edit) {
    const counted = references === 0 ? "" : ` (reference images: ${references})`;
    return (
      trouble(prompt, prompt) ??
      imageReply(imageWithText(image, `${source}\n${edit}${counted}`.trim()))
    );
  }

  const locale = line(prompt, "Target locale");
  if (!locale) {
    return refuse("The AI mock only translates and edits images");
  }
  // The prompt has the file's name, so a marker works there as well.
  const error = trouble(`${source}\n${prompt}`, `${source}\n${prompt}`, locale);
  if (error) {
    return error;
  }
  const wording = reviewedWording(prompt);
  const translated = source
    .split("\n")
    .map((text) => wording.get(text) ?? translate(locale, text))
    .join("\n")
    .trim();
  return imageReply(imageWithText(image, translated));
}

// An MP4 box of the type players skip, with the keyword and a zero byte: `mp4WithText` in the e2e
// helpers writes it last.
const VIDEO_TEXT_HEADER = Buffer.from(`free${IMAGE_TEXT_KEYWORD}\0`, "latin1");

/** Translates the text in a video: `buildVideoLocalizationPrompt` in the web app. */
function translateVideo({ prompt, inputReferences }) {
  const locale = line(prompt, "Target locale");
  const [reference] = inputReferences ?? [];
  if (!locale || !reference) {
    return refuse("The AI mock only translates videos");
  }
  const video = Buffer.from(reference.data, "base64");
  const header = video.lastIndexOf(VIDEO_TEXT_HEADER);
  const source = header === -1 ? "" : video.toString("utf8", header + VIDEO_TEXT_HEADER.length);
  const error = trouble(source, `${source}\n${prompt}`, locale);
  if (error) {
    return error;
  }
  const translated = source
    .split("\n")
    .map((text) => translate(locale, text))
    .join("\n");
  const body = Buffer.concat([VIDEO_TEXT_HEADER, Buffer.from(translated)]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(body.length + 4);
  // The box starts with its length.
  const frames = header === -1 ? video : video.subarray(0, header - 4);
  return { video: Buffer.concat([frames, length, body]) };
}

/** Finds the lines of text in an image, as AWS Textract does: `DetectDocumentText`. */
function detectText({ Document: document }) {
  const text = textInImage(document.Bytes);
  if (FAIL_MARKER.test(text)) {
    return {
      __type: "com.amazonaws.textract#UnsupportedDocumentException",
      message: "The AI mock was asked to fail",
    };
  }
  const lines = text.split("\n").filter(Boolean);
  return {
    Blocks: lines.map((found, index) => {
      // Without a position, each line has its own row, with space around it.
      const row = 100 / lines.length;
      const [left, top, width, height] = LINE_POSITION.exec(found)?.slice(1).map(Number) ?? [
        10,
        (index + 0.25) * row,
        80,
        row / 4,
      ];
      return {
        BlockType: "LINE",
        Id: `line-${index}`,
        Text: found.replace(LINE_POSITION, ""),
        Confidence: 99,
        Geometry: {
          BoundingBox: {
            Left: left / 100,
            Top: top / 100,
            Width: width / 100,
            Height: height / 100,
          },
        },
      };
    }),
  };
}

/**
 * The text blocks of each page of a scanned PDF: `pdfFile` in the web app's e2e helpers writes them.
 * go-svc cuts the pages out with PDFium, which compresses each page's drawing and keeps its comments.
 */
function pagesOfScan(pdf) {
  const file = pdf.toString("latin1");
  return [...file.matchAll(/\/Contents (\d+) 0 R/g)].map(([, id]) => {
    const object = file.indexOf(`\n${id} 0 obj`);
    const start = file.indexOf("stream", object) + "stream".length;
    const from = start + (file[start] === "\r" ? 2 : 1);
    const length = Number(/\/Length (\d+)/.exec(file.slice(object, start))[1]);
    const drawing = inflateSync(pdf.subarray(from, from + length)).toString("latin1");
    return [...drawing.matchAll(/^% MockText: (.+)$/gm)].map(([, block]) => block);
  });
}

/**
 * aimock leaves images and files out of what it passes to `reply`. So a message that is only an image
 * goes to it as the text in that image, and one with a scanned PDF as the text of its pages. Any
 * other request stays as it is.
 */
function withImagesRead(body) {
  let request;
  try {
    request = JSON.parse(body);
  } catch {
    return body;
  }
  let changed = false;
  for (const message of Array.isArray(request?.input) ? request.input : []) {
    const [part] = Array.isArray(message.content) ? message.content : [];
    if (message.content?.length === 1 && part.type === "input_image") {
      const image = Buffer.from(String(part.image_url).replace(/^data:[^,]*,/, ""), "base64");
      message.content = [{ type: "input_text", text: `${IMAGE_TEXT_PREFIX}${textInImage(image)}` }];
      changed = true;
    }
    const scan = message.content?.find?.(({ type }) => type === "input_file");
    if (scan && /^This PDF has \d+ pages\.$/.test(part.text)) {
      const pages = pagesOfScan(Buffer.from(scan.file_data.replace(/^data:[^,]*,/, ""), "base64"));
      message.content = [
        { type: "input_text", text: `${SCAN_TEXT_PREFIX}${JSON.stringify(pages)}` },
      ];
      changed = true;
    }
  }
  return changed ? Buffer.from(JSON.stringify(request)) : body;
}

/** The text regions of an image, one for each line: `extractImageText` in the web app. */
function readImage(text) {
  const lines = text.split("\n").filter(Boolean);
  const height = 1 / Math.max(lines.length, 1);
  return json({
    regions: lines.map((text, index) => ({
      text,
      bounds: { x: 0, y: index * height, width: 1, height },
    })),
  });
}

/** The explanation of a guideline check: `userPrompt` in internal/guidelines/check. */
function explainGuidelines(prompt) {
  const passages = [...prompt.matchAll(/<passage label="(P\d+)">\n([\s\S]*?)\n<\/passage>/g)];
  const fields = line(prompt, "Check these fields")?.split(", ") ?? [];
  const segments = JSON.parse(/\n\nSegments \(JSON\):\n(.+)$/.exec(prompt)?.[1] ?? "[]");
  const findings = [];
  for (const segment of segments) {
    for (const field of fields) {
      for (const [, passage, text] of passages) {
        const quote = forbiddenWord(text, segment[field] ?? "");
        if (quote) {
          const message = `The guideline forbids "${quote}".`;
          findings.push({
            segmentId: segment.id,
            field,
            severity: "warning",
            quote,
            message,
            suggestion: "",
            passage,
          });
        }
      }
    }
  }
  return json({ findings });
}

/** A visitor's message in an automation's public chat: `createWebChatAgentUIStreamResponse`. */
function publicChatReply(automationName, prompt, request) {
  const last = request.messages.at(-1);
  if (last.role !== "tool" && request.tools?.length) {
    return {
      toolCalls: [{ name: "recall_knowledge_files", arguments: JSON.stringify({ query: prompt }) }],
    };
  }
  const { excerpts = [] } = last.role === "tool" ? JSON.parse(textOf(last)) : {};
  const files = excerpts.map(({ filename }) => filename).join(", ");
  return {
    content: `${automationName} replies to: ${prompt.trim()}${files && ` (from ${files})`}`,
  };
}

/** The workflow assistant's changes to the canvas: `EDIT_VISUAL_WORKFLOW_TOOL_NAME` in the web app. */
function workflowEditCall(prompt, request) {
  const operations = /MOCK_AI_EDIT_WORKFLOW (\[[\s\S]*\])/.exec(prompt)?.[1];
  const name = "edit_visual_workflow";
  const offered = request.tools?.some((tool) => (tool.function ?? tool).name === name);
  if (!operations || !offered) {
    return null;
  }
  if (request.messages.at(-1).role === "tool") {
    return { content: "The workflow is changed." };
  }
  return { toolCalls: [{ name, arguments: `{"operations":${operations}}` }] };
}

/**
 * The agent that searches a repository for the use of strings: `buildBatchFindContextRequest` and
 * `buildQuestionFindContextRequest` in the web app. Its request is in the system prompt.
 */
function repositoryAgentReply(asked, request) {
  const error = trouble(asked, asked);
  if (error) {
    return error;
  }
  const questionLine = /^\{"comment":.*\}$/m.exec(asked)?.[0];
  let texts;
  if (questionLine) {
    const { comment, queryTitle, queryDescription } = JSON.parse(questionLine);
    const named = [comment, queryTitle, queryDescription]
      .map((text) => /["“”]([^"“”]+)["“”]/.exec(text)?.[1])
      .find(Boolean);
    if (!named) {
      return { content: stringContext(0, "Name the string in quotes.", "not_found") };
    }
    texts = [named];
  } else {
    texts = [...asked.matchAll(/^\[\d+\] (\{.*\})$/gm)].map(([, item]) => JSON.parse(item).sourceText);
  }
  const answers = request.messages.filter((message) => message.role === "tool");
  if (answers.length === 0) {
    return {
      toolCalls: texts.map((pattern) => ({
        name: "grep",
        arguments: JSON.stringify({ pattern }),
      })),
    };
  }
  const blocks = texts.map((text, index) => {
    const { success, matches = [], error: problem } = JSON.parse(textOf(answers[index]));
    if (!success) {
      throw new Error(`The repository agent could not search: ${problem}`);
    }
    if (matches.length === 0) {
      return stringContext(index, `Searched every file for "${text}".`, "not_found");
    }
    const places = matches.map(({ path, line }) => `\`${path}:${line}\``).join(", ");
    return stringContext(
      index,
      [
        `**What it is:** The text "${text}".`,
        `**Where/how it shows:** ${places}`,
        `**Translation guidance:** Number of places that use it: ${matches.length}.`,
      ].join("\n\n"),
    );
  });
  return { content: blocks.join("\n") };
}

/**
 * The review of a pull request: `runGithubPullRequestReviewAgent` in the web app. Every added line
 * of a JSON file is a key, and one whose text has an unclosed `{` is a high-priority finding.
 */
function reviewPullRequest(prompt) {
  const findings = [];
  const correct = [];
  let file = "";
  let line = 0;
  for (const text of prompt.split("\n")) {
    file = /^\+\+\+ b\/(.+)$/.exec(text)?.[1] ?? file;
    const start = /^@@ -\S+ \+(\d+)/.exec(text)?.[1];
    if (start) {
      line = Number(start) - 1;
      continue;
    }
    if (/^[+ ]/.test(text) && !text.startsWith("+++")) line += 1;
    const [, key, value] = /^\+\s*"([^"]+)": "(.*)",?$/.exec(text) ?? [];
    if (!key) continue;
    if (/\{[^}]*$/.test(value)) {
      findings.push(
        `- **\`${key}\` · \`${file}:${line}\`** — The placeholder in "${value}" is not closed, so the app shows an error\n  > Recommendation: Close the placeholder`,
      );
    } else {
      correct.push(`- **\`${key}\` · \`${file}\`** — "${value}"`);
    }
  }
  return {
    content: [
      "## Translation Review Results",
      `**Keys reviewed**: ${findings.length + correct.length}\n**Issues found**: ${findings.length} high priority / 0 medium priority / 0 low priority`,
      `### High Priority (P0)\n\n${findings.join("\n") || "None."}`,
      "### Medium Priority (P1)\n\nNone.",
      "### Low Priority (P2)\n\nNone.",
      `### Keys OK\n\n${correct.join("\n") || "None."}`,
    ].join("\n\n"),
  };
}

/**
 * A request in a comment on a pull request: `runRepositoryAgentStep` in the web app. The agent looks
 * for the string in quotes in the clone, and says where it is.
 */
function repositoryRequestReply(prompt, request) {
  const text = /"([^"]+)"/.exec(prompt)?.[1];
  const last = request.messages.at(-1);
  if (last.role !== "tool") {
    return text
      ? { toolCalls: [{ name: "grep", arguments: JSON.stringify({ pattern: text }) }] }
      : { content: "Name the string in quotes." };
  }
  const { success, matches = [], error } = JSON.parse(textOf(last));
  if (!success) {
    throw new Error(`The repository agent could not search: ${error}`);
  }
  const places = matches.map(({ path, line }) => `\`${path}:${line}\``).join(", ");
  return { content: places ? `"${text}" is in ${places}.` : `"${text}" is in no file.` };
}

/** The work of an automation on a repository: `startGithubRepositoryAgent` in the web app. */
function repositoryTaskReply(prompt, system, request) {
  const last = request.messages.at(-1);
  if (last.role !== "tool") {
    const range = /\b[0-9a-f]{40}\.\.[0-9a-f]{40}\b/.exec(prompt)?.[0];
    const period = /Review changes from the last ([^.]+)\./.exec(prompt)?.[1];
    const command = range ? `git diff ${range}` : `git log --patch --since="${period} ago"`;
    return callTool("bash", { command });
  }
  const { success, stdout, stderr, error } = JSON.parse(textOf(last));
  if (!success) {
    throw new Error(`The repository agent could not read the changes: ${error ?? stderr}`);
  }
  return system.includes("## Summarise localisation changes")
    ? summarizeChanges(stdout)
    : reviewPullRequest(stdout);
}

/** How many lines each file got and lost: "- `locales/en.json`: 2 added, 0 removed". */
function summarizeChanges(diff) {
  const files = new Map();
  let file;
  for (const text of diff.split("\n")) {
    const path = /^\+\+\+ b\/(.+)$/.exec(text)?.[1];
    if (path) {
      file = files.get(path) ?? { added: 0, removed: 0 };
      files.set(path, file);
    } else if (text.startsWith("diff --git")) {
      file = undefined;
    } else if (file && text.startsWith("+")) {
      file.added += 1;
    } else if (file && text.startsWith("-")) {
      file.removed += 1;
    }
  }
  const lines = [...files].map(
    ([path, { added, removed }]) => `- \`${path}\`: ${added} added, ${removed} removed`,
  );
  return { content: ["## What changed", lines.join("\n") || "Nothing."].join("\n\n") };
}

/** A question about how code uses a string, as `chatDockMessages.promptSegmentContext` asks it. */
const CODE_QUESTION = /\bthe context of "([^"]+)"/i;
/** The answer to which repository a question is about. */
const REPOSITORY_NAME = /^[\w.-]+\/[\w.-]+$/;

/** Whether a chat turn needs a repository: `conversationClassificationSchema` in the web app. */
function classifyChat(prompt) {
  const heading = "\nLatest user message:\n";
  const message = prompt.slice(prompt.lastIndexOf(heading) + heading.length);
  const namesRepository = REPOSITORY_NAME.test(message.trim());
  const aboutCode = CODE_QUESTION.test(message) || namesRepository;
  return json({
    needsRepositoryTools: aboutCode,
    requiresPullRequest: false,
    shouldAskForRepositoryClarification: false,
    continuesRepositoryThread: false,
    // Without the string, which may have a "/" too.
    currentMessageSpecifiesRepository:
      namesRepository ||
      (aboutCode && /[\w.-]+\/[\w.-]+/.test(message.replace(/"[^"]*"/g, ""))),
    confidence: 1,
  });
}

/** The assistant's search for a string in each repository of the chat. */
function chatCodeReply(prompt, system, request) {
  // Someone who was asked which repository answers with its name only.
  const question = REPOSITORY_NAME.test(prompt.trim())
    ? request.messages.filter(({ role }) => role === "user").at(-2)
    : null;
  const text = CODE_QUESTION.exec(question ? textOf(question) : prompt)?.[1];
  if (!text) {
    return null;
  }
  // The main one, and those that `buildAdditionalRepositoriesInstructions` in the web app names.
  const paths = [".", ...[...system.matchAll(/^- \S+ at \.\/(\S+)$/gm)].map(([, path]) => path)];
  const results = toolResults(request);
  if (results.length < paths.length) {
    return callTool("grep", { pattern: text, path: paths[results.length] });
  }
  const failed = results.find(({ success }) => !success);
  if (failed) {
    return { content: `I can't search the code: ${failed.error}` };
  }
  const places = results.flatMap(({ matches }) =>
    matches.map(({ path, line: number }) => `\`${path}:${number}\``),
  );
  return {
    content: places.length > 0 ? `"${text}" is in ${places.join(", ")}.` : `"${text}" is in no file.`,
  };
}

function stringContext(id, text, status) {
  return `<string-context id="${id}"${status ? ` status="${status}"` : ""}>\n${text}\n</string-context>`;
}

/** The target locale a person names in a message, or null. */
function requestedLocale(text) {
  const named = Object.keys(REQUEST_LOCALES).find((language) => text.includes(language));
  return named ? REQUEST_LOCALES[named] : (/\b[a-z]{2}-[A-Z]{2}\b/.exec(text)?.[0] ?? null);
}

/** What a Slack message with an image asks for: `slackImageRequestIntentSchema` in the web app. */
function slackImageIntent(prompt) {
  const [history, message] = prompt
    .slice(prompt.indexOf("\nRecent conversation:\n"))
    .split("\nCurrent Slack message:\n");
  const asked = history.split("\n").filter((text) => text.startsWith("User: "));
  const targetLocale =
    requestedLocale(message) ?? asked.map(requestedLocale).findLast(Boolean) ?? null;
  return json({
    request: message.includes("?") ? "question" : "localize",
    targetLocale,
    // The bot is told to leave out what is not an instruction. The mock takes what is after a dash.
    instructions: / - (.+)$/m.exec(message)?.[1] ?? null,
    confidence: 1,
    missingFields: targetLocale ? [] : ["targetLocale"],
  });
}

/** Files that came with a chat message: `buildStoredFileContext` in the web app. */
const CHAT_FILE = /^- (.+): sourceFileId=(\S+), fileFormat=(\w+), contentType=/gm;

const callTool = (name, input) => ({ toolCalls: [{ name, arguments: JSON.stringify(input) }] });

/** What the tools called since the last message of a person returned, oldest first. */
function toolResults(request) {
  const asked = request.messages.findLastIndex(({ role }) => role === "user");
  return request.messages
    .slice(asked)
    .filter(({ role }) => role === "tool")
    .map((message) => JSON.parse(textOf(message)));
}

/** The text of the images in a Slack message: `appendSlackImageTextContext` in the web app. */
const CHAT_IMAGE_TEXTS = /^Text in the attached images [^\n]*:\n([\s\S]+)$/m;
const RAISE_QUERY = /raise a query about "(.+?)"[^:\n]*: (.+)$/im;

/** The assistant's answer to a question about the text in an image. */
function chatImageReply(prompt, request) {
  const lines = CHAT_IMAGE_TEXTS.exec(prompt)?.[1].split("\n") ?? [];
  const texts = lines.filter((text) => text.startsWith("- ")).map((text) => JSON.parse(text.slice(2)));
  if (texts.length === 0) {
    return null;
  }
  const [found] = toolResults(request);
  if (!found) {
    return callTool("find_project_strings", { texts });
  }
  if (!found.success) {
    return { content: `I can't look for it: ${found.error}` };
  }
  const answers = [
    ...found.strings.map(
      ({ text, key, projectName, url }) => `"${text}" is ${key} in ${projectName}: ${url}`,
    ),
    ...found.notFound.map((text) => `"${text}" is in no project.`),
  ];
  return { content: answers.join("\n") };
}

/** The assistant's work on a query it is asked to raise, one tool call after another. */
function chatQueryReply(prompt, request) {
  const [sentence, text, title] = RAISE_QUERY.exec(prompt) ?? [];
  if (!text) {
    return null;
  }
  const targetLocale = requestedLocale(sentence.slice(0, sentence.indexOf(": "))) ?? undefined;
  const [found, raised] = toolResults(request);
  if (!found) {
    return callTool("find_project_strings", { texts: [text] });
  }
  const string = found.strings?.[0];
  if (!string) {
    return { content: `I can't find "${text}".` };
  }
  if (!raised) {
    const { projectId, stringId } = string;
    return callTool("raise_query", { title, projectId, stringId, targetLocale });
  }
  return {
    content: raised.success
      ? `I raised ${raised.identifier}: ${raised.url}`
      : `I can't raise it: ${raised.error}`,
  };
}

/** The assistant's work on files that came with a message, one tool call after another. */
function chatFileReply(prompt, request) {
  const files = [...prompt.matchAll(CHAT_FILE)];
  const targetLocale = requestedLocale(prompt.slice(0, prompt.search(CHAT_FILE)));
  if (files.length === 0 || !targetLocale) {
    return null;
  }
  const [list, attached, ...jobs] = toolResults(request);
  if (!list) {
    return callTool("list_projects", { limit: 50 });
  }
  const project = list.projects.find(({ name }) => prompt.includes(name));
  if (!project) {
    return { content: "I can't find that project." };
  }
  if (!attached) {
    return callTool("update_interaction_project", { projectId: project.id });
  }
  const next = files[jobs.length];
  if (next) {
    const [, , sourceFileId, fileFormat] = next;
    return callTool("createTranslationJob", {
      type: "file",
      sourceFileId,
      fileFormat,
      sourceLocale: "auto",
      targetLocales: [targetLocale],
    });
  }
  const outcomes = files.map(([, name], index) =>
    jobs[index].success
      ? `I queued ${name} for ${targetLocale}.`
      : `I can't translate ${name}: ${jobs[index].error}`,
  );
  return { content: outcomes.join("\n") };
}

/**
 * The copy of a creative in Iris: `irisTranslateSystem` in go-svc. Its glossary comes with the
 * request, and a term gets its translation unless that one is forbidden.
 */
function translateCreative(prompt) {
  const { targetLocale, glossary = [], messages } = JSON.parse(prompt);
  for (const { text } of messages) {
    const failure = trouble(text, prompt, targetLocale);
    if (failure) {
      return failure;
    }
  }
  const terms = glossary.filter(({ translation, forbidden }) => translation && !forbidden);
  const translations = messages.map(({ id, text }) => [
    id,
    terms.reduce(
      (result, { term, translation }) => result.replaceAll(term, translation),
      translate(targetLocale, text),
    ),
  ]);
  return json({ translations: Object.fromEntries(translations) });
}

/** What an email to the email agent asks for: `emailRequestIntentSchema` in the web app. */
function emailIntent(text, kind) {
  const targetLocale = requestedLocale(text);
  return json({
    kind,
    sourceLocale: null,
    targetLocale,
    instructions: null,
    confidence: text.includes("MOCK_AI_UNSURE") ? 0.5 : 1,
    missingFields: targetLocale ? ["sourceLocale"] : ["sourceLocale", "targetLocale"],
  });
}

function reply(request) {
  const prompt = textOf(request.messages.findLast((message) => message.role === "user"));
  const system = textOf(request.messages.find((message) => message.role === "system"));

  if (system.startsWith("You are a senior localisation specialist adapting short-form creative copy")) {
    return translateCreative(prompt);
  }
  if (system.startsWith("You are the Hyperlocalise localization repository explorer.")) {
    const start = system.search(/^Find context request \((batch|question)\):$/m);
    return start === -1
      ? refuse("The AI mock only plays the repository agent when it finds the use of strings")
      : repositoryAgentReply(system.slice(start), request);
  }
  if (system.startsWith("You compare two translations of the same source text")) {
    const pair = JSON.parse(prompt);
    return trouble(pair.sourceText, prompt) ?? judgeEval(pair);
  }
  // `hl run` in a sandbox: `buildMultiFileConfig` in src/lib/translation/sandbox.ts.
  const fileString = /^Translate from \S+ to (\S+)\.\n\n([\s\S]+)$/.exec(prompt);
  // `hl run` and `hl eval` with their own prompt: `buildUserPrompt` in internal/i18n/translator.
  const ownPrompt =
    /^Translate only the following source text [^\n]+\n\nTarget language: (\S+)\nSource text:\n([\s\S]+)$/.exec(
      prompt,
    );
  // A string job (`stringTranslationPrompt`) and an editor suggestion (`editorCatRecommendationUser`
  // in go-svc) both end with the source text.
  const source =
    (fileString ?? ownPrompt)?.[2] ?? /\n\nSource text:\n\n([\s\S]+)$/.exec(prompt)?.[1];
  const error = trouble(source ?? prompt, prompt, (fileString ?? ownPrompt)?.[1]);
  if (error) {
    return error;
  }
  // `composeWebChatInstructions` in the web app. Before the replies below, which go by the message:
  // a visitor may write anything.
  const chatName = /^You are (.+), a public web-chat agent\.$/m.exec(system)?.[1];
  if (chatName) {
    return publicChatReply(chatName, prompt, request);
  }
  if (fileString) {
    const ending = END_MARKER.exec(system)?.[1];
    const stray = makesMistake("MOCK_AI_STRAY", source, request) ? "再见" : undefined;
    const translation = [translate(fileString[1], source), ending, stray].filter(Boolean).join(" ");
    return {
      content: makesMistake("MOCK_AI_DROP_TAGS", source, request)
        ? withoutTags(translation)
        : translation,
    };
  }
  if (ownPrompt) {
    const isCareless = request.model?.includes("careless");
    return { content: translate(ownPrompt[1], isCareless ? withoutPlaceholders(source) : source) };
  }
  // The judge of `hl eval`: `buildLLMJudgeUserPrompt` in apps/cli/internal/i18n/evalsvc.
  if (prompt.startsWith("Evaluate this translation and return only the requested JSON.")) {
    const candidate = /\n\nCandidate translation:\n([\s\S]+)$/.exec(prompt)?.[1] ?? "";
    const severity = severityOf(candidate);
    return json({ score: EVAL_RATINGS[severity] / 5, rationale: `Severity: ${severity}` });
  }
  const targetLocales = line(prompt, "Target locales");
  if (source && targetLocales) {
    const translations = targetLocales
      .split(", ")
      .map((locale) => ({ locale, text: translateTexts(locale, source) }));
    return json({ translations });
  }
  const targetLocale = line(prompt, "Target locale");
  if (source && targetLocale) {
    return json({
      suggestion: suggest(targetLocale, source, system),
      reasoning: "Suggested by the AI mock.",
    });
  }

  if (prompt.startsWith("Guideline passages:\n")) {
    return explainGuidelines(prompt);
  }
  if (prompt.startsWith(IMAGE_TEXT_PREFIX)) {
    return readImage(prompt.slice(IMAGE_TEXT_PREFIX.length));
  }
  // The pages of a scanned PDF: `readScannedPdfPages` in the web app.
  if (prompt.startsWith(SCAN_TEXT_PREFIX)) {
    const pages = JSON.parse(prompt.slice(SCAN_TEXT_PREFIX.length));
    return json({ pages: pages.map((blocks, index) => ({ page: index + 1, blocks })) });
  }
  if (/^You are a professional \S+ to \S+ translation reviewer\.\n/.test(prompt)) {
    return explainQuality(prompt);
  }
  if (prompt.startsWith("You proofread the grammar of translations from ")) {
    return findGrammarMistakes(prompt);
  }
  // The check of a workspace's own key, before it is saved: `validateProviderCredential`.
  if (prompt === "ping") {
    return { content: "pong" };
  }

  // An email to the email agent, or the answer to its question: `buildIntentPrompt` and
  // `buildClarificationPrompt` in the web app.
  if (prompt.startsWith("Classify the user's email-agent request")) {
    const email = prompt.slice(prompt.indexOf("\nSubject: "));
    const kind = ["translate", "check"].find((word) => email.toLowerCase().includes(word));
    return emailIntent(email, kind ?? "unknown");
  }
  if (prompt.startsWith("The user is replying to a request for missing translation locale")) {
    return emailIntent(prompt.slice(prompt.indexOf("\nUser reply:\n")), "translate");
  }

  // `buildSlackImageRequestPrompt` in the web app.
  if (prompt.startsWith("Extract the target locale and actionable localization instructions")) {
    return slackImageIntent(prompt);
  }

  // `classifyConversation` before a chat turn.
  if (prompt.startsWith("Classify this Hyperlocalise agent conversation")) {
    return classifyChat(prompt);
  }
  // A run of an automation: `buildWorkspaceOrchestratorUserMessage` in the web app.
  const automationName = /^Execute automation "(.+)" using the planned tools/.exec(prompt)?.[1];
  if (automationName) {
    return automationToolCall(automationName, request);
  }
  // The agent of a Contentful run: `runContentfulAgent` in the web app. Its one tool does the work.
  if (prompt.startsWith("Translate Contentful entry ")) {
    return request.messages.at(-1).role === "tool"
      ? { content: "The entry is translated." }
      : automationToolCall("Contentful", request);
  }
  if (/^Review pull request #\d+ \(/.test(prompt)) {
    return reviewPullRequest(prompt);
  }
  if (prompt.startsWith("Execute the customer task for ")) {
    return repositoryTaskReply(prompt, system, request);
  }
  if (system.includes("\n\nThis workflow is read-only. Gather repository context")) {
    return repositoryRequestReply(prompt, request);
  }
  const workflowEdit = workflowEditCall(prompt, request);
  if (workflowEdit) {
    return workflowEdit;
  }
  const toolCall = toldToolCall(prompt, request);
  if (toolCall) {
    return toolCall;
  }
  const agentAnswer = AGENT_ANSWER.exec(prompt)?.[1];
  if (agentAnswer) {
    return { content: agentAnswer.trim() };
  }
  // The assistant, which always has tools.
  if (request.tools?.length) {
    const chatReply =
      chatFileReply(prompt, request) ??
      chatQueryReply(prompt, request) ??
      chatImageReply(prompt, request) ??
      chatCodeReply(prompt, system, request);
    if (chatReply) {
      return chatReply;
    }
    return { content: `Mock reply to: ${prompt.trim()}` };
  }
  return refuse(`The AI mock has no reply for this request: ${prompt.slice(0, 200)}`);
}

const mock = new LLMock({ host: "127.0.0.1", port: REPLY_PORT });
mock.on({ endpoint: "chat", predicate: () => true }, (request) => {
  const response = reply(request);
  if (response.error) {
    console.error(response.error.message);
  }
  return response;
});
await mock.start();

const recorded = [];
const rejectedKeys = new Set();
const releasedNames = new Set();
/** What to call when a test releases a name, by name. */
const heldReplies = new Map();

/** The name that the last message of a request holds its reply with, if a test has not released it. */
function heldName(body) {
  if (!body.includes("MOCK_AI_HOLD_")) {
    return undefined;
  }
  const request = JSON.parse(body);
  // Chat Completions has `messages`, and the Responses API has `input`.
  const last = (request.messages ?? request.input ?? []).findLast(({ role }) => role === "user");
  const name = HOLD_MARKER.exec(JSON.stringify(last ?? null))?.[1];
  return request.stream && name && !releasedNames.has(name) ? name : undefined;
}

/** Resolves when a test releases the name, or the app hangs up. */
function released(name, res) {
  return new Promise((resolve) => {
    if (releasedNames.has(name)) {
      resolve();
      return;
    }
    heldReplies.set(name, [...(heldReplies.get(name) ?? []), resolve]);
    res.once("close", resolve);
  });
}

/** Sends a streamed reply up to its first words, and the rest once it is released. */
async function sendHeld(reply, res, name) {
  let text = "";
  for await (const chunk of reply) {
    text += chunk;
  }
  // The first events only open the reply. This one has its first words.
  const words = text.search(/"delta":\s*(?:"|\{[^}]*"content":\s*")[^"]/);
  const end = words === -1 ? 0 : text.indexOf("\n\n", words) + 2;
  res.write(text.slice(0, end));
  await released(name, res);
  if (!res.destroyed) {
    res.end(text.slice(end));
  }
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function sendJson(res, status, value) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(value));
}

/** Sends an answer made here, not by aimock, and records its status. */
function sendReply(res, entry, { status = 200, ...reply }) {
  if (reply.error) {
    console.error(reply.error.message);
  }
  entry.status = status;
  sendJson(res, status, reply);
}

/** The key of a request: a bearer token, or the header Anthropic's own API uses. */
function keyOf(req) {
  return req.headers["x-api-key"] ?? /^Bearer (.+)$/i.exec(req.headers.authorization ?? "")?.[1];
}

function modelOf(body) {
  try {
    return JSON.parse(body).model ?? null;
  } catch {
    return null;
  }
}

/** Records a request to `service`, then answers it with aimock, or refuses its key. */
async function answer(service, req, res) {
  const body = await readBody(req);
  const key = keyOf(req) ?? null;
  const refused = service !== "gateway" && (key === null || rejectedKeys.has(key));
  const entry = { service, key, model: null, status: null, body: "" };
  if (req.method === "POST") {
    entry.body = body.toString("utf8");
    entry.model = modelOf(entry.body);
    recorded.push(entry);
    if (recorded.length > MAX_RECORDED_REQUESTS) {
      recorded.shift();
    }
  }
  if (refused) {
    entry.status = 401;
    sendJson(res, 401, {
      error: {
        message: "Incorrect API key provided.",
        type: "invalid_request_error",
        param: null,
        code: "invalid_api_key",
      },
    });
    return;
  }
  // aimock does not know the gateway's protocol for decisions.
  if (service === "gateway" && req.method === "POST" && req.url === DECISION_PATH) {
    // The model is only in a header.
    entry.model = req.headers["ai-model-id"] ?? null;
    sendReply(res, entry, decide(JSON.parse(entry.body)));
    return;
  }
  // aimock does not rank by the words of the request.
  if (service === "gateway" && req.method === "POST" && req.url === RERANK_PATH) {
    sendReply(res, entry, rerank(JSON.parse(entry.body)));
    return;
  }
  if (service === "gateway" && req.method === "POST" && req.url === TRANSCRIPTION_PATH) {
    entry.model = req.headers["ai-model-id"] ?? null;
    const { azure, openai } = JSON.parse(entry.body).providerOptions;
    const language = azure?.locales?.[0] ?? openai?.languages?.[0] ?? "other";
    entry.status = 200;
    sendJson(res, 200, { text: `[${language}] spoken translation.`, segments: [], warnings: [] });
    return;
  }
  if (service === "gateway" && req.method === "POST" && req.url === VIDEO_PATH) {
    entry.model = req.headers["ai-model-id"] ?? null;
    const made = translateVideo(JSON.parse(entry.body));
    if (made.error) {
      sendReply(res, entry, made);
      return;
    }
    // The gateway keeps the connection open while a video is made, so it answers with one event.
    entry.status = 200;
    res.writeHead(200, { "content-type": "text/event-stream" });
    const videos = [
      { type: "base64", data: made.video.toString("base64"), mediaType: "video/mp4" },
    ];
    res.end(`data: ${JSON.stringify({ type: "result", videos })}\n\n`);
    return;
  }
  if (service === "gateway" && req.method === "POST" && req.url === TEXT_DETECTION_PATH) {
    const found = detectText(decodeCbor(body));
    entry.status = found.__type ? 400 : 200;
    res.writeHead(entry.status, {
      "content-type": "application/cbor",
      "smithy-protocol": "rpc-v2-cbor",
    });
    res.end(encodeCbor(found));
    return;
  }
  if (req.method === "POST" && req.url === IMAGE_EDIT_PATH) {
    const form = await new Response(body, {
      headers: { "content-type": req.headers["content-type"] },
    }).formData();
    entry.model = form.get("model");
    sendReply(res, entry, await editImage(form));
    return;
  }

  const forwarded = withImagesRead(body);
  const { "transfer-encoding": _chunked, connection: _connection, ...headers } = req.headers;
  const upstream = httpRequest(
    {
      host: "127.0.0.1",
      port: REPLY_PORT,
      method: req.method,
      path: req.url,
      agent: false,
      // The body was read whole, so it goes with its length instead of in chunks.
      headers: {
        ...headers,
        host: `127.0.0.1:${REPLY_PORT}`,
        "content-length": forwarded.length,
      },
    },
    (reply) => {
      entry.status = reply.statusCode;
      res.writeHead(reply.statusCode, reply.headers);
      const name = reply.statusCode === 200 ? heldName(entry.body) : undefined;
      if (name) {
        sendHeld(reply, res, name).catch((error) => res.destroy(error));
        return;
      }
      reply.pipe(res);
    },
  );
  upstream.on("error", (error) => {
    console.error(`${service}: ${error.message}`);
    if (res.headersSent) {
      res.destroy();
    } else {
      sendJson(res, 502, { error: { message: error.message, type: "server_error" } });
    }
  });
  res.on("close", () => {
    if (!res.writableFinished) {
      upstream.destroy();
    }
  });
  upstream.end(forwarded);
}

async function handleProvider(req, res) {
  const host = (req.headers.host ?? "").replace(/:\d+$/, "");
  if (!PROVIDER_HOSTS.includes(host)) {
    sendJson(res, 421, { error: { message: `The AI mock does not serve ${host}` } });
    return;
  }
  await answer(host, req, res);
}

async function handleControl(req, res) {
  const url = new URL(req.url, "http://localhost");
  if (req.method === "GET" && url.pathname === "/ca.pem") {
    res.writeHead(200, { "content-type": "application/x-pem-file" });
    res.end(readFileSync(`${CERT_DIR}/ca.pem`));
    return;
  }
  if (req.method === "GET" && url.pathname === "/requests") {
    const texts = url.searchParams.getAll("contains").filter(Boolean);
    const key = url.searchParams.get("key");
    if (texts.length === 0 && !key) {
      sendJson(res, 400, { error: "contains or key is required" });
      return;
    }
    const requests = recorded
      .filter(
        (entry) =>
          texts.every((text) => entry.body.includes(text)) && (!key || entry.key === key),
      )
      .map(({ body: _body, ...entry }) => entry);
    sendJson(res, 200, { requests });
    return;
  }
  if (req.method === "POST" && url.pathname === "/rejected-keys") {
    const { key } = JSON.parse((await readBody(req)).toString("utf8"));
    if (typeof key !== "string" || !key) {
      sendJson(res, 400, { error: "key is required" });
      return;
    }
    rejectedKeys.add(key);
    sendJson(res, 200, { rejected: true });
    return;
  }
  if (req.method === "POST" && url.pathname === "/released") {
    const { name } = JSON.parse((await readBody(req)).toString("utf8"));
    if (typeof name !== "string" || !name) {
      sendJson(res, 400, { error: "name is required" });
      return;
    }
    releasedNames.add(name);
    for (const resolve of heldReplies.get(name) ?? []) {
      resolve();
    }
    heldReplies.delete(name);
    sendJson(res, 200, { released: true });
    return;
  }
  sendJson(res, 404, { error: "not_found" });
}

/** Answers 500 when a handler throws, instead of stopping the mock. */
const guard = (handler) => (req, res) => {
  handler(req, res).catch((error) => {
    console.error(error);
    if (res.headersSent) {
      res.destroy();
    } else {
      sendJson(res, 500, { error: { message: String(error), type: "server_error" } });
    }
  });
};

// The CA certificate goes to the shared volume, for web to trust.
copyFileSync(`${CERT_DIR}/ca.pem`, "/ca/ca.pem");

const servers = [
  [createHttpServer(guard((req, res) => answer("gateway", req, res))), GATEWAY_PORT],
  [
    createHttpsServer(
      {
        key: readFileSync(`${CERT_DIR}/server-key.pem`),
        cert: readFileSync(`${CERT_DIR}/server.pem`),
      },
      guard(handleProvider),
    ),
    PROVIDER_PORT,
  ],
  [createHttpServer(guard(handleControl)), CONTROL_PORT],
];
for (const [server, port] of servers) {
  server.listen(port, "0.0.0.0", () => console.log(`AI mock listening on ${port}`));
}

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    for (const [server] of servers) {
      server.close();
    }
    void mock.stop().then(() => process.exit(0));
  });
}
