
const path = require("path");

require("dotenv").config({
  path: path.resolve(__dirname, "../.env"),
});

const { GoogleGenAI } = require("@google/genai");

const MODEL =
  process.env.GEMINI_CHAT_MODEL || "gemini-3.8-flash";

let client = null;

function getClient() {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error("GEMINI_API_KEY is missing in server/.env");
  }

  if (!client) {
    client = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
    });
  }

  return client;
}

function prepareMessages(messages = []) {
  let systemInstruction = "";

  const contents = [];

  for (const message of messages) {
    const text = String(message.content || "").trim();

    if (!text) continue;

    if (message.role === "system") {
      systemInstruction +=
        (systemInstruction ? "\n\n" : "") + text;
      continue;
    }

    const role =
      message.role === "assistant" || message.role === "model"
        ? "model"
        : "user";

    const previous = contents[contents.length - 1];

    if (previous && previous.role === role) {
      previous.parts[0].text += "\n\n" + text;
    } else {
      contents.push({
        role,
        parts: [{ text }],
      });
    }
  }

  return { systemInstruction, contents };
}

function buildConfig(options = {}, systemInstruction) {
  const config = {
    temperature: options.temperature ?? 0.1,
    maxOutputTokens:
      options.num_predict || Number(process.env.GEMINI_MAX_OUTPUT_TOKENS) || 2048,
  };

  if (systemInstruction) {
    config.systemInstruction = systemInstruction;
  }

  return config;
}

function getUsage(response) {
  const usage = response?.usageMetadata || {};

  return {
    eval_count: usage.candidatesTokenCount || 0,
    prompt_eval_count: usage.promptTokenCount || 0,
  };
}

async function geminiChat(messages, options = {}) {
  const { systemInstruction, contents } =
    prepareMessages(messages);

  if (!contents.length) {
    throw new Error("Gemini chat requires at least one user message.");
  }

  const response = await getClient().models.generateContent({
    model: MODEL,
    contents,
    config: buildConfig(options, systemInstruction),
  });

  const content = response.text || "";

  if (!content.trim()) {
    throw new Error("Gemini returned an empty response.");
  }

  return {
    message: { content },
    ...getUsage(response),
    done: true,
  };
}

async function* geminiChatStream(messages, options = {}) {
  const { systemInstruction, contents } =
    prepareMessages(messages);

  if (!contents.length) {
    throw new Error("Gemini chat requires at least one user message.");
  }

  if (options.signal?.aborted) {
    const error = new Error("aborted");
    error.aborted = true;
    throw error;
  }

  const stream = await getClient().models.generateContentStream({
    model: MODEL,
    contents,
    config: buildConfig(options, systemInstruction),
  });

  let streamedText = "";

  for await (const chunk of stream) {
    if (options.signal?.aborted) {
      const error = new Error("aborted");
      error.aborted = true;
      throw error;
    }

    const text = chunk.text || "";

    if (text) {
      streamedText += text;
      yield { type: "token", text };
    }
  }

  yield {
    type: "done",
    tokensUsed: Math.ceil(streamedText.length / 4),
  };
}

module.exports = {
  MODEL,
  geminiChat,
  geminiChatStream,
};
