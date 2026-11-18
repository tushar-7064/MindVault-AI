const path = require("path");
require("dotenv").config({
  path: path.resolve(__dirname, "../.env"),
});

const { GoogleGenAI } = require("@google/genai");

const MODEL = "gemini-embedding-2";
const DIMENSIONS = 768;
const CONCURRENCY = 3;

let aiClient = null;

function getClient() {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error(
      "GEMINI_API_KEY missing. Check server/.env. Do not share your API key."
    );
  }

  if (!aiClient) {
    aiClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
    });
  }

  return aiClient;
}

function validateEmbedding(values) {
  if (
    !Array.isArray(values) ||
    values.length !== DIMENSIONS ||
    !values.every((value) => Number.isFinite(value))
  ) {
    throw new Error(
      `Invalid Gemini embedding. Expected ${DIMENSIONS} finite values.`
    );
  }

  return values;
}

async function embedText(text) {
  if (!text || !String(text).trim()) {
    throw new Error("Cannot generate embedding for empty text.");
  }

  const response = await getClient().models.embedContent({
    model: MODEL,
    contents: text,
    config: {
      outputDimensionality: DIMENSIONS,
    },
  });

  const values = response?.embeddings?.[0]?.values;

  return validateEmbedding(values);
}

// Use this for document chunks.
async function generateDocumentEmbedding(text) {
  const input = `title: none | text: ${String(text).trim()}`;
  return embedText(input);
}

// Use this for user questions during vector search.
async function generateQueryEmbedding(text) {
  const input = `task: question answering | query: ${String(text).trim()}`;
  return embedText(input);
}

// Generate a separate embedding for every chunk.
// Limited concurrency avoids sending too many requests together.
async function generateDocumentEmbeddings(texts) {
  if (!Array.isArray(texts)) {
    throw new Error("texts must be an array.");
  }

  if (texts.length === 0) return [];

  const results = new Array(texts.length);
  let nextIndex = 0;

  async function worker() {
    while (true) {
      const index = nextIndex++;

      if (index >= texts.length) return;

      results[index] = await generateDocumentEmbedding(texts[index]);
    }
  }

  const workers = Array.from(
    { length: Math.min(CONCURRENCY, texts.length) },
    () => worker()
  );

  await Promise.all(workers);

  return results;
}

module.exports = {
  MODEL,
  DIMENSIONS,
  generateDocumentEmbedding,
  generateQueryEmbedding,
  generateDocumentEmbeddings,
};
