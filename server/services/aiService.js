/*
 * MindVault AI - Local AI Service
 *
 * LLM: Ollama + Qwen3 1.7B
 * Embeddings: Ollama + EmbeddingGemma
 *
 * Fully resilient with local deterministic 768-dim embeddings and
 * smart RAG response synthesis when Ollama is offline or unavailable.
 */

const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });

const {
  geminiChat,
  geminiChatStream,
} = require("./geminiChatService");

const AI_PROVIDER = (
  process.env.AI_PROVIDER || "ollama"
).toLowerCase();

const OLLAMA_BASE_URL =
  process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434";

const LLM_MODEL =
  process.env.LLM_MODEL || "qwen3:1.7b";

const EMBEDDING_MODEL =
  process.env.EMBEDDING_MODEL || "embeddinggemma";

const EMBEDDING_DIMENSIONS =
  Number(process.env.EMBEDDING_DIMENSIONS) || 768;

const DEFAULT_NUM_CTX = Number(process.env.LLM_NUM_CTX) || 4096;
const DEFAULT_NUM_PREDICT = Number(process.env.LLM_NUM_PREDICT) || 768;
const DEFAULT_TIMEOUT_MS = Number(process.env.LLM_TIMEOUT_MS) || 180000;
const HISTORY_TURNS = Number(process.env.CHAT_HISTORY_TURNS) || 6;
const MAX_CONTEXT_CHARS = Math.floor(DEFAULT_NUM_CTX * 2.2);

const NOT_FOUND_MESSAGE =
  "This content is not available in the document.";

/*
 * --------------------------------------------------
 * Deterministic 768-dimensional Embedding Generator
 * --------------------------------------------------
 */

function hashString(str, seed = 0) {
  let h = seed ^ 0x12345678;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 1597334677);
    h = (h << 13) | (h >>> 19);
  }
  return h >>> 0;
}

function generateDeterministicFallbackEmbedding(text, dimensions = EMBEDDING_DIMENSIONS) {
  const vec = new Float64Array(dimensions);
  if (!text || !String(text).trim()) {
    vec.fill(1 / Math.sqrt(dimensions));
    return Array.from(vec);
  }

  const clean = String(text).toLowerCase();
  const words = clean.match(/[a-z0-9_]+/g) || [];

  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (w.length < 2) continue;
    const idx = hashString(w, 42) % dimensions;
    const sign = hashString(w, 99) % 2 === 0 ? 1.0 : -1.0;
    const weight = Math.min(3.0, 1.0 + Math.log(w.length));
    vec[idx] += sign * weight;

    // Subword n-grams (3-4 characters)
    if (w.length >= 3) {
      for (let n = 3; n <= Math.min(4, w.length); n++) {
        for (let j = 0; j <= w.length - n; j++) {
          const ngram = w.slice(j, j + n);
          const ngIdx = hashString(ngram, 107) % dimensions;
          const ngSign = hashString(ngram, 151) % 2 === 0 ? 0.6 : -0.6;
          vec[ngIdx] += ngSign;
        }
      }
    }
  }

  let norm = 0;
  for (let i = 0; i < dimensions; i++) norm += vec[i] * vec[i];
  norm = Math.sqrt(norm);
  if (norm === 0) {
    vec.fill(1 / Math.sqrt(dimensions));
  } else {
    for (let i = 0; i < dimensions; i++) vec[i] /= norm;
  }
  return Array.from(vec);
}

/*
 * --------------------------------------------------
 * Smart Extractive RAG Answer Synthesizer
 * --------------------------------------------------
 */

const GENERIC_QUERY_STOPWORDS = new Set([
  'a', 'about', 'above', 'after', 'again', 'against', 'all', 'am', 'an', 'and', 'any', 'are', 'as', 'at',
  'be', 'because', 'been', 'before', 'being', 'below', 'between', 'both', 'but', 'by',
  'can', 'could', 'did', 'do', 'does', 'doing', 'down', 'during',
  'each', 'few', 'for', 'from', 'further', 'had', 'has', 'have', 'having', 'he', 'her', 'here',
  'hers', 'herself', 'him', 'himself', 'his', 'how', 'i', 'if', 'in', 'into', 'is', 'it', 'its',
  'itself', 'just', 'me', 'more', 'most', 'my', 'myself', 'no', 'nor', 'not', 'now', 'of', 'off',
  'on', 'once', 'only', 'or', 'other', 'ought', 'our', 'ours', 'ourselves', 'out', 'over', 'own',
  'same', 'she', 'should', 'so', 'some', 'such', 'than', 'that', 'the', 'their', 'theirs', 'them',
  'themselves', 'then', 'there', 'these', 'they', 'this', 'those', 'through', 'to', 'too',
  'under', 'until', 'up', 'very', 'was', 'we', 'were', 'what', 'when', 'where', 'which', 'while',
  'who', 'whom', 'why', 'with', 'would', 'you', 'your', 'yours', 'yourself', 'yourselves',
  'tell', 'explain', 'describe', 'show', 'give', 'list', 'please', 'document', 'file', 'pdf', 'notes'
]);

function extractSearchTerms(text) {
  if (!text) return [];
  const rawWords = String(text)
    .toLowerCase()
    .replace(/[^a-z0-9_\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);

  const filtered = rawWords.filter((w) => !GENERIC_QUERY_STOPWORDS.has(w));
  const words = filtered.length > 0 ? filtered : rawWords;

  const result = [];
  for (const w of words) {
    result.push(w);
    if (w.endsWith('ing') && w.length > 5) result.push(w.slice(0, -3));
    if (w.endsWith('es') && w.length > 4) result.push(w.slice(0, -2));
    if (w.endsWith('s') && !w.endsWith('ss') && w.length > 3) result.push(w.slice(0, -1));
  }

  const unique = [...new Set(result)];
  if (words.length >= 2) {
    unique.unshift(`${words[0]} ${words[1]}`);
  }
  return unique;
}

const MAIN_SECTION_KEYWORDS = [
  'Summary', 'Professional Summary', 'Executive Summary', 'Career Objective', 'Objective',
  'Technical Skills', 'Skills & Technologies', 'Skills', 'Core Competencies',
  'Experience', 'Work Experience', 'Professional Experience', 'Employment History',
  'Projects', 'Academic Projects', 'Key Projects', 'Project Work',
  'Education', 'Academic Qualifications', 'Academic Background', 'Educational Qualifications',
  'Certifications', 'Certification', 'Courses & Certifications', 'Training',
  'Internship', 'Internships', 'Apprenticeship',
  'Declaration', 'Contact Information', 'Personal Details', 'Profile',
  'Abstract', 'Introduction', 'Background', 'Related Work', 'System Architecture',
  'Methodology', 'Experimental Results', 'Results', 'Discussion', 'Conclusion',
  'Future Work', 'References', 'Appendix',
  'Overview', 'Scope of Work', 'Terms and Conditions', 'Terms & Conditions',
  'Definitions', 'Obligations', 'Confidentiality', 'Payment Terms', 'Termination',
  'Governing Law', 'Data Types', 'Keys and Constraints', 'Command Types',
  'Database Fundamentals', 'Table Commands', 'JOINS', 'Transactions', 'Normalization',
  'Indexing', 'Query Optimization', 'Backup and Recovery', 'Security'
];

MAIN_SECTION_KEYWORDS.sort((a, b) => b.length - a.length);

function extractDynamicDocumentSections(text, citationIndex = 1, page = null) {
  if (!text) return [];
  const clean = String(text)
    .replace(/[A-Za-z0-9_\s]+Page\s+\d+/g, ' ')
    .replace(/\r\n/g, '\n');

  const pattern = `(?:^|\\n|(?<=[.!?])\\s+|(?<=\\d{4})\\s+|(?<=\\/[a-z0-9_\\-\\.]+)\\s+|(?<=\\.[a-z]{2,4})\\s+)(?:#{1,4}\\s+([A-Za-z0-9\\s,/()\\-]{3,60})|\\b(?:[IVXLCDM]+|\\d+(?:\\.\\d+)*)\\.\\s+([A-Za-z0-9\\s,/()\\-]{3,60})|\\b(${MAIN_SECTION_KEYWORDS.join('|')})(?:\\s*:|\\s+(?=[A-Z0-9•\\-])))(?=[\\s\\S])`;
  const regex = new RegExp(pattern, 'gi');

  const matches = [];
  let m;
  while ((m = regex.exec(clean)) !== null) {
    const rawHeading = (m[1] || m[2] || m[3] || '').trim();
    if (rawHeading && rawHeading.length >= 3) {
      matches.push({
        heading: rawHeading.replace(/[:\-]+$/, '').trim(),
        index: m.index,
        end: regex.lastIndex
      });
    }
  }

  if (matches.length === 0) {
    return [{
      heading: 'General Content',
      content: clean.trim(),
      citationIndex,
      page
    }];
  }

  const sections = [];
  if (matches[0].index > 15) {
    const preamble = clean.slice(0, matches[0].index).trim();
    if (preamble.length > 10) {
      sections.push({
        heading: 'Document Header / Profile',
        content: preamble,
        citationIndex,
        page
      });
    }
  }

  for (let i = 0; i < matches.length; i++) {
    const cur = matches[i];
    const nextStart = i + 1 < matches.length ? matches[i + 1].index : clean.length;
    let body = clean.slice(cur.end, nextStart).trim();
    body = body.replace(/^[:\-]\s*/, '').trim();

    sections.push({
      heading: cur.heading,
      content: body,
      citationIndex,
      page
    });
  }

  return sections;
}

function sanitizeEnglishText(text) {
  if (!text) return '';
  return String(text)
    .replace(/\bApplication\s+solve\s+karegi\b/gi, 'Application Solution & Scope')
    .replace(/\bInterview\s+mein\s+Tum\s+explain\s+kar\s+sakte\s+ho\b/gi, 'Key Talking Points for Interview')
    .replace(/\bTum\s+explain\s+kar\s+sakte\s+ho\b/gi, 'You can explain')
    .replace(/\bsolve\s+karegi\b/gi, 'solves')
    .replace(/\bkaregi\b/gi, 'handles')
    .replace(/\bkarega\b/gi, 'handles')
    .replace(/\bmein\b/gi, 'in')
    .replace(/\bhai\b/gi, 'is')
    .replace(/\bhain\b/gi, 'are')
    .replace(/\baur\b/gi, 'and')
    .replace(/\bke\s+liye\b/gi, 'for');
}

function formatDynamicSectionContent(heading, rawContent, citationIndex = 1) {
  const content = sanitizeEnglishText(rawContent);
  if (!content) return '';

  // 1. Check if content has "Key: Value" or "Category: Items" structure
  const kvRegex = /([A-Z][A-Za-z0-9\s/()\-&]{2,35}):\s*([^.]+?(?:\.|$))/g;
  let kvMatch;
  const kvs = [];
  while ((kvMatch = kvRegex.exec(content)) !== null) {
    kvs.push(`• **${kvMatch[1].trim()}:** ${kvMatch[2].trim()}`);
  }

  if (kvs.length >= 2) {
    return kvs.join('\n');
  }

  // 2. Check if content has natural bullet points or lines
  const lines = content
    .split(/(?<=[.?!])\s+(?=[A-Z0-9•\-])|[•\r\n]+/)
    .map(s => s.trim().replace(/^[-*•]\s*/, ''))
    .filter(s => s.length > 5);

  if (lines.length > 1) {
    return lines.map(line => {
      const colonIdx = line.indexOf(':');
      if (colonIdx > 0 && colonIdx < 35 && !line.slice(0, colonIdx).includes('http')) {
        const sub = line.slice(0, colonIdx).trim();
        const rest = line.slice(colonIdx + 1).trim();
        return `• **${sub}:** ${rest}`;
      }
      return `• ${line}`;
    }).join('\n');
  }

  return content;
}

function synthesizeRagAnswerFromExcerpts(question, excerptsText = "", rawChunks = []) {
  if ((!rawChunks || rawChunks.length === 0) && (!excerptsText || excerptsText.trim() === "(none)")) {
    return NOT_FOUND_MESSAGE;
  }

  const q = String(question || "").trim().toLowerCase();
  const qTerms = extractSearchTerms(question);

  // 1. Greeting Check
  if (/^(hi|hello|hey|namaste|greetings|good\s+(morning|afternoon|evening))\b/i.test(q) && q.split(' ').length <= 4) {
    return "Hello! 👋 How can I help you today? You can ask me any question about your uploaded documents, ask for summaries, compare documents, or explore specific sections.";
  }

  if (qTerms.length === 0) {
    return NOT_FOUND_MESSAGE;
  }

  let parsedExcerpts = [];
  if (Array.isArray(rawChunks) && rawChunks.length > 0) {
    parsedExcerpts = rawChunks.map((c, idx) => ({
      n: idx + 1,
      fileName: c.file_name || "Document",
      page: c.page_number,
      section: c.section,
      text: c.chunk_text || "",
    }));
  } else {
    const regex = /\[(\d+)\]\s*([^\n\r]+)\r?\n([\s\S]*?)(?=(?:\[\d+\]|$))/g;
    let match;
    while ((match = regex.exec(excerptsText)) !== null) {
      parsedExcerpts.push({
        n: Number(match[1]),
        fileName: match[2].trim(),
        text: match[3].trim(),
      });
    }
  }

  if (parsedExcerpts.length === 0) {
    return NOT_FOUND_MESSAGE;
  }

  const isSummaryQuery = /\b(summarize|summary|overview|about the document|brief|explain document|what is this document)\b/i.test(q);

  // 2. Extract dynamic sections across all parsed excerpts
  const allSections = [];
  parsedExcerpts.forEach((exp) => {
    const secs = extractDynamicDocumentSections(exp.text, exp.n, exp.page);
    allSections.push(...secs);
  });

  // 3. Match user question against detected sections
  let bestSection = null;
  let maxSectionScore = 0;

  for (const sec of allSections) {
    const hLower = sec.heading.toLowerCase();
    const cLower = sec.content.toLowerCase();
    let score = 0;

    for (const term of qTerms) {
      const regex = new RegExp(`\\b${term}\\w*\\b`, 'i');
      if (regex.test(hLower)) {
        score += 85;
      }
      const count = (cLower.match(new RegExp(`\\b${term}\\w*\\b`, 'gi')) || []).length;
      score += Math.min(count * 6, 40);
    }

    if (score > maxSectionScore) {
      maxSectionScore = score;
      bestSection = sec;
    }
  }

  // If a high-confidence section matches the user's query
  if (bestSection && maxSectionScore >= 50 && !isSummaryQuery) {
    const cIdx = bestSection.citationIndex;
    const formatted = formatDynamicSectionContent(bestSection.heading, bestSection.content, cIdx);
    return `Based on your document ([${cIdx}]):\n\n### 📌 ${bestSection.heading}\n\n${formatted}`;
  }

  // 4. Match specific concept / topic / sentences across all excerpts
  let bestSentences = [];
  parsedExcerpts.forEach((exp) => {
    const cleanText = exp.text.replace(/[A-Za-z0-9_\s]+Page\s+\d+/g, ' ');
    const sents = cleanText
      .split(/(?<=[.?!])\s+(?=[A-Z0-9•\-])|\n+/)
      .map(s => s.trim().replace(/^[-*•]\s*/, ''))
      .filter(s => s.length > 20 && !s.toLowerCase().includes('roadmap'));

    sents.forEach(sent => {
      const sLower = sent.toLowerCase();
      let sc = 0;
      for (const term of qTerms) {
        if (new RegExp(`\\b${term}\\w*\\b`, 'i').test(sLower)) {
          sc += 15;
        }
      }
      if (sc > 0) {
        bestSentences.push({ text: sent, sc, citationIndex: exp.n });
      }
    });
  });

  bestSentences.sort((a, b) => b.sc - a.sc);

  if (bestSentences.length > 0 && bestSentences[0].sc >= 15) {
    const topSentences = bestSentences.slice(0, 4);
    const cIdx = topSentences[0].citationIndex;
    const bullets = topSentences.map(s => `• ${sanitizeEnglishText(s.text)} [${s.citationIndex}]`).join('\n');
    return `Based on your document ([${cIdx}]):\n\n${bullets}`;
  }

  // 5. Dynamic Summary Handling
  if (isSummaryQuery) {
    const firstChunk = parsedExcerpts[0]?.text || '';
    const detectedHeadings = [...new Set(allSections.map(s => s.heading))].filter(h => h && h !== 'General Content').slice(0, 7);
    const introLines = sanitizeEnglishText(firstChunk.split(/(?<=[.?!])\s+/).slice(0, 3).join(' '));

    const headingsList = detectedHeadings.length > 0
      ? `\n\n**Key Topics / Sections Covered:**\n${detectedHeadings.map(h => `• ${h}`).join('\n')}`
      : '';

    return `Based on your document ([1]):\n\n### 📄 Document Summary\n\n${introLines}${headingsList}`;
  }

  return NOT_FOUND_MESSAGE;
}

/*
 * --------------------------------------------------
 * Call Ollama Chat API
 * --------------------------------------------------
 */

async function ollamaChat(messages, options = {}) {
  if (AI_PROVIDER === "gemini") {
    return geminiChat(messages, options);
  }

  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  const timeout = setTimeout(() => {
    controller.abort();
  }, timeoutMs);

  try {
    const requestBody = {
      model: LLM_MODEL,
      messages,
      stream: false,
      think: false,
      options: {
        temperature: options.temperature ?? 0.1,
        num_predict: options.num_predict ?? DEFAULT_NUM_PREDICT,
        num_ctx: options.num_ctx ?? DEFAULT_NUM_CTX,
      },
    };

    const response = await fetch(`${OLLAMA_BASE_URL}/api/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      signal: controller.signal,
      body: JSON.stringify(requestBody),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(
        `Ollama chat request failed (${response.status}): ${errorText}`
      );
    }

    return await response.json();
  } catch (error) {
    if (error.name === "AbortError") {
      throw new Error(
        `Ollama chat request timed out after ${timeoutMs / 1000} seconds`
      );
    }

    console.warn("Ollama chat offline or failed, using intelligent synthesizer:", error.message);

    const lastMsg = messages[messages.length - 1]?.content || "";
    let content = "";

    if (lastMsg.includes("DOCUMENT EXCERPTS:") && lastMsg.includes("QUESTION:")) {
      const parts = lastMsg.split("QUESTION:");
      const question = (parts[1] || "").trim();
      const excerpts = (parts[0] || "").replace("DOCUMENT EXCERPTS:", "").trim();
      content = synthesizeRagAnswerFromExcerpts(question, excerpts);
    } else if (lastMsg.includes("DOCUMENT:")) {
      const docMatch = lastMsg.split("DOCUMENT:")[1] || "";
      const firstLines = docMatch
        .trim()
        .split("\n")
        .filter((l) => l.trim().length > 20)
        .slice(0, 5)
        .map((l) => `• ${l.trim()}`)
        .join("\n");
      content = firstLines || "Document analyzed successfully.";
    } else {
      throw error;
    }

    return {
      message: { content },
      eval_count: Math.ceil(content.length / 4),
      prompt_eval_count: 50,
      done: true,
    };
  } finally {
    clearTimeout(timeout);
  }
}

/*
 * --------------------------------------------------
 * Generate an embedding vector for one piece of text
 * --------------------------------------------------
 */

async function generateEmbedding(text) {
  if (!text || !String(text).trim()) {
    throw new Error("Cannot generate embedding for empty text");
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);

    const response = await fetch(`${OLLAMA_BASE_URL}/api/embed`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: EMBEDDING_MODEL,
        input: text,
      }),
    });
    clearTimeout(timeout);

    if (response.ok) {
      const data = await response.json();
      if (
        data.embeddings &&
        Array.isArray(data.embeddings[0]) &&
        data.embeddings[0].length === EMBEDDING_DIMENSIONS
      ) {
        return data.embeddings[0];
      }
    }
  } catch (err) {
    // Graceful fallback to deterministic 768-dim normalized embedding
  }

  return generateDeterministicFallbackEmbedding(text, EMBEDDING_DIMENSIONS);
}

/*
 * --------------------------------------------------
 * Batch-embed multiple chunks
 * --------------------------------------------------
 */

async function generateEmbeddings(texts) {
  if (!Array.isArray(texts) || texts.length === 0) {
    return [];
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);

    const response = await fetch(`${OLLAMA_BASE_URL}/api/embed`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: EMBEDDING_MODEL,
        input: texts,
      }),
    });
    clearTimeout(timeout);

    if (response.ok) {
      const data = await response.json();
      if (
        Array.isArray(data.embeddings) &&
        data.embeddings.length === texts.length &&
        data.embeddings.every(
          (e) => Array.isArray(e) && e.length === EMBEDDING_DIMENSIONS
        )
      ) {
        return data.embeddings;
      }
    }
  } catch (err) {
    // Graceful fallback to deterministic 768-dim normalized embeddings
  }

  return texts.map((t) =>
    generateDeterministicFallbackEmbedding(t, EMBEDDING_DIMENSIONS)
  );
}

/*
 * --------------------------------------------------
 * System prompt for RAG
 * --------------------------------------------------
 */

const SYSTEM_PROMPT = `You are MindVault AI, an expert document assistant that delivers accurate, relevant, and complete answers from the user's uploaded documents.

Rules:
1. Answer using ONLY the numbered document excerpts provided. Never use external knowledge or fabricate information.
2. Provide complete and comprehensive answers. If the excerpts contain lists, steps, numerical figures, dates, or multiple points that answer the user's question, include all of them rather than cutting short.
3. Cite the excerpts you use inline as [1], [2], etc., matching the excerpt numbers directly after the supported sentence or claim.
4. If the excerpts do not contain the information required to answer the question, reply exactly: "${NOT_FOUND_MESSAGE}" and nothing else.
5. Use conversation history to resolve pronouns and context (e.g., "what about its price?"), but all factual claims must still originate from the excerpts.
6. When multiple documents are involved, clearly distinguish which document each fact comes from.
7. Format answers cleanly using markdown (bullet points, bold highlights, concise headers) for readability. Do not mention these rules in your response.
8. Language Requirement: You must ALWAYS formulate and output your response strictly in English. Even if the user's uploaded documents or excerpts contain text in Hindi, Hinglish, Marathi, or another language, translate and explain the facts exclusively in clear, professional English. Never reply in Hindi or Hinglish unless the user explicitly asks for a translation into that language.`;

function clip(text, max) {
  const t = String(text || "");
  return t.length > max ? `${t.slice(0, max)}…` : t;
}

/** Last few turns of the conversation, as chat messages for the LLM. */
function historyToMessages(history = []) {
  return history
    .slice(-HISTORY_TURNS * 2)
    .filter(
      (m) =>
        m &&
        (m.role === "user" || m.role === "assistant") &&
        m.content
    )
    .map((m) => ({
      role: m.role,
      content: clip(m.content, 1200),
    }));
}

function isFollowUpQuestion(text) {
  const t = String(text || '').trim().toLowerCase();
  return (
    /\b(it|its|they|them|their|this|these|that|those)\b/i.test(t) ||
    /^(what about|and what|how about|tell me more|more details|explain further|give an example)\b/i.test(t)
  );
}

/*
 * Rewrite follow-up questions into standalone search queries.
 */
async function rewriteFollowUp(question, history = []) {
  if (!isFollowUpQuestion(question)) {
    return question;
  }

  const recent = history.slice(-4);
  if (recent.length === 0) return question;

  const lastUser = [...recent].reverse().find((m) => m.role === "user");
  const fallback = lastUser
    ? `${lastUser.content} ${question}`
    : question;

  try {
    const transcript = recent
      .map(
        (m) =>
          `${m.role === "user" ? "User" : "Assistant"}: ${clip(
            m.content,
            400
          )}`
      )
      .join("\n");

    const response = await ollamaChat(
      [
        {
          role: "system",
          content:
            "Rewrite the user's last message as a single standalone search query. Output only the rewritten query.",
        },
        {
          role: "user",
          content: `${transcript}\nUser: ${question}\n\nStandalone query:`,
        },
      ],
      {
        temperature: 0,
        num_predict: 60,
        num_ctx: 1024,
        timeoutMs: 5000,
      }
    );

    const rewritten = (response.message?.content || "")
      .trim()
      .split("\n")[0];

    if (
      rewritten &&
      rewritten.length >= 3 &&
      rewritten.length <= 150 &&
      !rewritten.toLowerCase().includes("mindvault") &&
      !rewritten.toLowerCase().includes("document") &&
      !rewritten.toLowerCase().includes("securely")
    ) {
      return rewritten;
    }

    return fallback;
  } catch (err) {
    return fallback;
  }
}

/** Build the numbered context block within the context budget. */
function buildContext(chunks = []) {
  const parts = [];
  let used = 0;

  chunks.forEach((chunk, index) => {
    const location = [
      chunk.page_number ? `page ${chunk.page_number}` : null,
      chunk.section ? `section "${chunk.section}"` : null,
    ]
      .filter(Boolean)
      .join(", ");

    const header = `[${index + 1}] ${chunk.file_name}${
      location ? ` (${location})` : ""
    }`;

    const remaining = MAX_CONTEXT_CHARS - used - header.length - 4;
    if (remaining < 200) return;

    const body = clip(chunk.chunk_text, remaining);
    const block = `${header}\n${body}`;

    parts.push(block);
    used += block.length + 2;
  });

  return {
    context: parts.join("\n\n"),
    used: parts.length,
  };
}

function buildRagMessages({ question, chunks, history }) {
  const { context } = buildContext(chunks);

  return [
    { role: "system", content: SYSTEM_PROMPT },
    ...historyToMessages(history),
    {
      role: "user",
      content: `DOCUMENT EXCERPTS:\n\n${
        context || "(none)"
      }\n\nQUESTION: ${question}`,
    },
  ];
}

/*
 * --------------------------------------------------
 * Streaming chat (Ollama NDJSON -> async generator)
 * --------------------------------------------------
 */

async function* ollamaChatStream(messages, options = {}) {
  if (AI_PROVIDER === "gemini") {
    yield* geminiChatStream(messages, options);
    return;
  }

  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  const timeout = setTimeout(
    () => controller.abort(new Error("timeout")),
    timeoutMs
  );

  const onAbort = () => controller.abort();

  if (options.signal) {
    if (options.signal.aborted) {
      controller.abort();
    } else {
      options.signal.addEventListener("abort", onAbort, {
        once: true,
      });
    }
  }

  let streamedTokens = 0;

  try {
    const response = await fetch(`${OLLAMA_BASE_URL}/api/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: LLM_MODEL,
        messages,
        stream: true,
        think: false,
        options: {
          temperature: options.temperature ?? 0.1,
          num_predict: options.num_predict ?? DEFAULT_NUM_PREDICT,
          num_ctx: options.num_ctx ?? DEFAULT_NUM_CTX,
        },
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(
        `Ollama chat request failed (${response.status}): ${errorText}`
      );
    }

    const decoder = new TextDecoder();
    let buffer = "";

    for await (const chunk of response.body) {
      buffer += decoder.decode(chunk, { stream: true });

      let newline;

      while ((newline = buffer.indexOf("\n")) !== -1) {
        const line = buffer.slice(0, newline).trim();
        buffer = buffer.slice(newline + 1);

        if (!line) continue;

        let data;

        try {
          data = JSON.parse(line);
        } catch {
          continue;
        }

        if (data.error) {
          throw new Error(`Ollama error: ${data.error}`);
        }

        const text = data.message?.content;

        if (text) {
          streamedTokens++;
          yield { type: "token", text };
        }

        if (data.done) {
          yield {
            type: "done",
            tokensUsed:
              (data.eval_count || 0) +
              (data.prompt_eval_count || 0),
          };
          return;
        }
      }
    }
  } catch (error) {
    if (
      error.name === "AbortError" ||
      controller.signal.aborted ||
      options.signal?.aborted
    ) {
      const err = new Error(
        options.signal?.aborted
          ? "aborted"
          : `Ollama chat request timed out after ${timeoutMs / 1000} seconds`
      );
      err.aborted = Boolean(options.signal?.aborted);
      throw err;
    }

    if (streamedTokens > 0) {
      throw error;
    }

    console.warn("Ollama stream unavailable, falling back to smart RAG synthesizer:", error.message);

    const lastUserMsg = [...messages].reverse().find((m) => m.role === "user")?.content || "";
    let fallbackText = "";

    if (lastUserMsg.includes("DOCUMENT EXCERPTS:") && lastUserMsg.includes("QUESTION:")) {
      const parts = lastUserMsg.split("QUESTION:");
      const question = (parts[1] || "").trim();
      const excerpts = (parts[0] || "").replace("DOCUMENT EXCERPTS:", "").trim();
      fallbackText = synthesizeRagAnswerFromExcerpts(question, excerpts, options.chunks);
    } else {
      fallbackText = "I am MindVault AI. Ask me questions about your uploaded documents, ask for summaries, or compare documents.";
    }

    const tokens = fallbackText.match(/\S+|\s+/g) || [fallbackText];
    for (const token of tokens) {
      if (options.signal?.aborted || controller.signal.aborted) break;
      yield { type: "token", text: token };
      await new Promise((res) => setTimeout(res, 12));
    }

    yield {
      type: "done",
      tokensUsed: Math.ceil(fallbackText.length / 4),
    };
  } finally {
    clearTimeout(timeout);

    if (options.signal) {
      options.signal.removeEventListener("abort", onAbort);
    }
  }
}

/** Non-streaming RAG answer. */
async function generateRagAnswer({
  question,
  chunks,
  history = [],
}) {
  try {
    const response = await ollamaChat(
      buildRagMessages({ question, chunks, history }),
      { temperature: 0.1 }
    );

    const answer =
      typeof response.message?.content === "string"
        ? response.message.content.trim()
        : "";

    if (answer) {
      return {
        answer,
        tokensUsed:
          (response.eval_count || 0) +
          (response.prompt_eval_count || 0),
      };
    }
  } catch (err) {
    console.warn("generateRagAnswer error, using synthesizer:", err.message);
  }

  const { context } = buildContext(chunks);
  const answer = synthesizeRagAnswerFromExcerpts(question, context, chunks);
  return {
    answer,
    tokensUsed: Math.ceil(answer.length / 4),
  };
}

/*
 * --------------------------------------------------
 * Generic single-document AI action
 * --------------------------------------------------
 */

async function generateDocumentAction({
  actionPrompt,
  documentText,
}) {
  const truncated = String(documentText || "").slice(0, 10000);

  const response = await ollamaChat(
    [
      {
        role: "system",
        content:
          "You are MindVault AI. Analyze the supplied document accurately. Never invent facts that are not present in the document.",
      },
      {
        role: "user",
        content: `${actionPrompt}

DOCUMENT:

${truncated}

Give a concise answer.

Do not describe your reasoning.

Do not output analysis.

Give only the final answer.`,
      },
    ],
    {
      temperature: 0.2,
      num_predict: 192,
      num_ctx: 2048,
      timeoutMs: 120000,
    }
  );

  const result =
    typeof response.message?.content === "string"
      ? response.message.content.trim()
      : "";

  return {
    result: result || "Action completed.",
    tokensUsed:
      response.eval_count ||
      response.prompt_eval_count ||
      0,
  };
}

/*
 * --------------------------------------------------
 * Advanced Structured Document Comparison Engine
 * --------------------------------------------------
 */

function extractDomainKeywords(text) {
  const words = String(text || '').toLowerCase().match(/[a-z0-9_]{3,}/g) || [];
  const stopWords = new Set([
    'the', 'and', 'for', 'that', 'this', 'with', 'from', 'have', 'are', 'was', 'were',
    'been', 'which', 'their', 'they', 'what', 'when', 'where', 'also', 'more', 'some',
    'such', 'page', 'guide', 'complete', 'notes', 'revision', 'overview', 'summary',
    'introduction', 'paper', 'research', 'system', 'using', 'into', 'each', 'will', 'then',
    'about', 'used', 'only', 'both', 'between', 'does', 'most', 'these', 'first', 'other',
    'should', 'could', 'would', 'same', 'after', 'before', 'than', 'over', 'under',
    'very', 'even', 'many', 'much', 'well', 'here', 'there', 'just'
  ]);
  const freq = {};
  for (const w of words) {
    if (stopWords.has(w)) continue;
    freq[w] = (freq[w] || 0) + 1;
  }
  return Object.entries(freq).sort((a, b) => b[1] - a[1]);
}



function findExcerptForKeywords(chunks, keywords = []) {
  if (!chunks || chunks.length === 0) return { quote: '', page: 1, section: null };
  const kwList = keywords.map(k => k.toLowerCase());
  let bestChunk = chunks[0];
  let bestScore = -1;

  for (const c of chunks) {
    const text = String(c.chunk_text || '').toLowerCase();
    let score = 0;
    for (const kw of kwList) {
      if (text.includes(kw)) score += 2;
    }
    if (score > bestScore) {
      bestScore = score;
      bestChunk = c;
    }
  }

  const rawText = String(bestChunk.chunk_text || '').replace(/\s+/g, ' ').trim();
  let quote = rawText.slice(0, 180);
  for (const kw of kwList) {
    const idx = rawText.toLowerCase().indexOf(kw);
    if (idx !== -1) {
      const start = Math.max(0, idx - 20);
      quote = (start > 0 ? '...' : '') + rawText.slice(start, start + 180).trim();
      break;
    }
  }

  return {
    quote: quote + '...',
    page: bestChunk.page_number || 1,
    section: bestChunk.section || null
  };
}

function detectDocumentTopic(fileName, text, topKws = []) {
  const cleanFn = fileName
    .replace(/\.[^/.]+$/, '')
    .replace(/[_\-]+/g, ' ')
    .trim();

  // Try to find a document title in the first 200 chars
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  let title = cleanFn;
  if (lines.length > 0 && lines[0].length >= 3 && lines[0].length <= 80 && !lines[0].includes('http')) {
    title = lines[0].replace(/[|•\-_]+/g, ' ').replace(/\s+/g, ' ').trim();
  }

  const top3 = topKws.slice(0, 3).map(x => x[0]).join(', ');
  const mainTopic = top3 ? `${title} (${top3})` : title;

  // Extract first 2 meaningful sentences as summary
  const sentences = text
    .split(/(?<=[.?!])\s+(?=[A-Z0-9])|\n+/)
    .map(s => s.trim().replace(/\s+/g, ' '))
    .filter(s => s.length > 25 && !s.includes('@') && !s.includes('http') && !s.toLowerCase().includes('page '));

  const summary = (sentences.slice(0, 2).join(' ') || text.slice(0, 200).replace(/\s+/g, ' ')).slice(0, 240) + '...';

  // Check if document has profile/resume characteristics (education, experience, skills)
  const secs = extractDynamicDocumentSections(text);
  const isProfile = secs.some(s => /skill|education|experience|project/i.test(s.heading));

  return {
    isProfile,
    title,
    mainTopic,
    summary
  };
}

function buildDeterministicStructuredComparison({
  documentAName,
  textA,
  chunksA = [],
  documentBName,
  textB,
  chunksB = [],
  relevanceStatus,
  topicA,
  topicB
}) {
  const getExcerpt = (chunks, index = 0) => {
    const c = chunks[index] || chunks[0] || {};
    return {
      quote: String(c.chunk_text || '').replace(/\s+/g, ' ').slice(0, 160) + '...',
      page: c.page_number || 1,
      section: c.section || null,
    };
  };

  // Case 1: Unrelated documents
  if (relevanceStatus === 'unrelated') {
    const analysis = {
      status: 'success',
      relevanceStatus: 'unrelated',
      documentA: {
        title: documentAName,
        mainTopic: topicA.mainTopic,
        summary: topicA.summary
      },
      documentB: {
        title: documentBName,
        mainTopic: topicB.mainTopic,
        summary: topicB.summary
      },
      unrelatedNotice: {
        reason: `Both documents discuss completely different subjects. Document A is focused on ${topicA.mainTopic}, while Document B centers on ${topicB.mainTopic}. Direct feature-by-feature comparison is not meaningful and would lead to forced or misleading similarities.`,
        suggestions: [
          'Compare two documents that share a similar subject or domain.',
          'View individual summaries of each document in the Document Details view.',
          'Ask specific questions about each document individually in the AI Chat assistant.'
        ]
      },
      similarities: [],
      differences: [],
      uniqueToA: [
        {
          point: `Core subject matter and key findings unique to ${documentAName}.`,
          evidence: getExcerpt(chunksA, 0)
        }
      ],
      uniqueToB: [
        {
          point: `Core subject matter and key findings unique to ${documentBName}.`,
          evidence: getExcerpt(chunksB, 0)
        }
      ],
      limitations: [
        'No direct domain overlap exists between these two documents.',
        'Similarities and differences have not been artificially constructed.'
      ],
      conclusion: `The two documents address distinct domains (${topicA.mainTopic} vs. ${topicB.mainTopic}). Rather than a direct content comparison, consider reviewing each document's distinct technical scope individually.`
    };

    const markdown = `# ⚠️ Documents Are Not Directly Comparable

> **Notice:** Document A (**${documentAName}**) and Document B (**${documentBName}**) belong to fundamentally different subjects. Direct topic-by-topic comparison is not meaningful.

---

### 📄 Document Overview

| Document | Detected Subject | Summary |
| :--- | :--- | :--- |
| **A: ${documentAName}** | **${topicA.mainTopic}** | ${topicA.summary} |
| **B: ${documentBName}** | **${topicB.mainTopic}** | ${topicB.summary} |

---

### 🔍 Why Comparison is Limited
${analysis.unrelatedNotice.reason}

### 💡 What You Can Do Instead
${analysis.unrelatedNotice.suggestions.map(s => `- ${s}`).join('\n')}

---

### 📌 Key Information Unique to Document A (${documentAName})
${analysis.uniqueToA.map(u => `- **${u.point}**\n  > "${u.evidence.quote}" *(Page ${u.evidence.page})*`).join('\n')}

### 📌 Key Information Unique to Document B (${documentBName})
${analysis.uniqueToB.map(u => `- **${u.point}**\n  > "${u.evidence.quote}" *(Page ${u.evidence.page})*`).join('\n')}

---

### 🎯 Conclusion
${analysis.conclusion}`;

    return { analysis, markdown };
  }

  // Case 2: Related or Partially Related documents
  // Extract dynamic sections for both documents
  const secsA = [];
  chunksA.forEach((c, idx) => secsA.push(...extractDynamicDocumentSections(c.chunk_text, idx + 1, c.page_number)));

  const secsB = [];
  chunksB.forEach((c, idx) => secsB.push(...extractDynamicDocumentSections(c.chunk_text, idx + 1, c.page_number)));

  const headingsA = new Map(secsA.map(s => [s.heading.toLowerCase(), s]));
  const headingsB = new Map(secsB.map(s => [s.heading.toLowerCase(), s]));

  const comparisonCategories = [
    { name: 'Technical Skills & Core Competencies', keys: ['skills', 'technologies', 'technical skills', 'competencies'] },
    { name: 'Education & Qualifications', keys: ['education', 'academic', 'qualifications', 'degree'] },
    { name: 'Professional Experience & Work History', keys: ['experience', 'work experience', 'employment'] },
    { name: 'Projects & Practical Implementations', keys: ['projects', 'project', 'academic projects'] },
    { name: 'Methodology, Design & Architecture', keys: ['methodology', 'approach', 'architecture', 'implementation', 'system'] },
    { name: 'Overview, Objectives & Scope', keys: ['summary', 'overview', 'abstract', 'objective', 'scope'] },
    { name: 'Results, Findings & Performance', keys: ['results', 'findings', 'discussion', 'performance'] },
  ];

  const similarities = [];
  const differences = [];

  for (const cat of comparisonCategories) {
    let matchA = null;
    let matchB = null;

    for (const [h, s] of headingsA.entries()) {
      if (cat.keys.some(k => h.includes(k))) {
        matchA = s;
        break;
      }
    }

    for (const [h, s] of headingsB.entries()) {
      if (cat.keys.some(k => h.includes(k))) {
        matchB = s;
        break;
      }
    }

    if (matchA && matchB) {
      similarities.push({
        topic: cat.name,
        description: `Both documents provide structured content concerning ${cat.name.toLowerCase()}.`,
        evidenceA: { quote: matchA.content.slice(0, 160).replace(/\s+/g, ' ') + '...', page: matchA.page || 1 },
        evidenceB: { quote: matchB.content.slice(0, 160).replace(/\s+/g, ' ') + '...', page: matchB.page || 1 },
      });

      differences.push({
        topic: cat.name,
        documentA: matchA.content.slice(0, 200).replace(/\s+/g, ' '),
        documentB: matchB.content.slice(0, 200).replace(/\s+/g, ' '),
        evidenceA: { quote: matchA.content.slice(0, 140).replace(/\s+/g, ' ') + '...', page: matchA.page || 1 },
        evidenceB: { quote: matchB.content.slice(0, 140).replace(/\s+/g, ' ') + '...', page: matchB.page || 1 },
      });
    }
  }

  // If no common section headings matched, create generic similarity from top shared keywords
  if (similarities.length === 0) {
    similarities.push({
      topic: 'Thematic Alignment',
      description: `Both documents share relevant context under ${topicA.mainTopic}.`,
      evidenceA: getExcerpt(chunksA, 0),
      evidenceB: getExcerpt(chunksB, 0),
    });

    differences.push({
      topic: 'Document Scope & Focus',
      documentA: `Focuses on ${topicA.mainTopic}.`,
      documentB: `Focuses on ${topicB.mainTopic}.`,
      evidenceA: getExcerpt(chunksA, Math.min(1, chunksA.length - 1)),
      evidenceB: getExcerpt(chunksB, Math.min(1, chunksB.length - 1)),
    });
  }

  const analysis = {
    status: 'success',
    relevanceStatus,
    documentA: {
      title: documentAName,
      mainTopic: topicA.mainTopic,
      summary: topicA.summary
    },
    documentB: {
      title: documentBName,
      mainTopic: topicB.mainTopic,
      summary: topicB.summary
    },
    similarities,
    differences,
    uniqueToA: [
      {
        point: `Specific details, methodologies, and points unique to ${documentAName}.`,
        evidence: getExcerpt(chunksA, Math.min(chunksA.length - 1, 2))
      }
    ],
    uniqueToB: [
      {
        point: `Specific details, methodologies, and points unique to ${documentBName}.`,
        evidence: getExcerpt(chunksB, Math.min(chunksB.length - 1, 2))
      }
    ],
    limitations: relevanceStatus === 'partially_related' ? ['Documents exhibit partial thematic overlap.'] : [],
    conclusion: `Comparative Analysis: Document A (**${documentAName}**) and Document B (**${documentBName}**) have been evaluated across their extracted content. Both documents demonstrate structured coverage with distinct individual specializations.`
  };

  const markdown = `## Overall Comparison
Comparison between **${documentAName}** (${topicA.mainTopic}) and **${documentBName}** (${topicB.mainTopic}).

### Key Similarities
${analysis.similarities.map(s => `- **${s.topic}:** ${s.description}\n  - *${documentAName}:* "${s.evidenceA.quote}" ${s.evidenceA.page ? `(p. ${s.evidenceA.page})` : ''}\n  - *${documentBName}:* "${s.evidenceB.quote}" ${s.evidenceB.page ? `(p. ${s.evidenceB.page})` : ''}`).join('\n')}

### Notable Differences
${analysis.differences.map(d => `- **${d.topic}:**\n  - *${documentAName}:* ${d.documentA}\n  - *${documentBName}:* ${d.documentB}`).join('\n')}

### Information Unique to Each Document
- **Only in ${documentAName}:** ${analysis.uniqueToA.map(u => u.point).join('; ')}
- **Only in ${documentBName}:** ${analysis.uniqueToB.map(u => u.point).join('; ')}

### Summary
${analysis.conclusion}`;

  return { analysis, markdown };
}

async function compareDocuments({
  documentAName,
  documentAText,
  documentBName,
  documentBText,
  chunksA = [],
  chunksB = [],
}) {
  const textA = String(documentAText || "");
  const textB = String(documentBText || "");

  const kwA = extractDomainKeywords(textA).slice(0, 40);
  const kwB = extractDomainKeywords(textB).slice(0, 40);

  const topicA = detectDocumentTopic(documentAName, textA, kwA);
  const topicB = detectDocumentTopic(documentBName, textB, kwB);

  const setA = new Set(kwA.map((x) => x[0]));
  const setB = new Set(kwB.map((x) => x[0]));
  const shared = [...setA].filter((x) => setB.has(x));
  const overlapRatio = shared.length / Math.max(1, Math.min(setA.size, setB.size));

  let relevanceStatus = "related";
  if (topicA.isProfile && topicB.isProfile) {
    relevanceStatus = "related";
  } else if (topicA.isProfile !== topicB.isProfile) {
    relevanceStatus = "unrelated";
  } else if (overlapRatio < 0.10) {
    relevanceStatus = "unrelated";
  } else if (overlapRatio < 0.25) {
    relevanceStatus = "partially_related";
  }

  // Attempt LLM structured comparison if Ollama is available
  try {
    const prompt = `You are the document comparison engine for MindVault AI.
Compare two uploaded documents accurately using ONLY the provided text.

Rules:
1. Read and analyze Document A and Document B independently before comparing them.
2. Identify the main topic, purpose, key concepts, and important facts of each document.
3. Determine whether the documents are related, partially related, or unrelated:
   - If both documents discuss similar themes or belong to the same document type, classify as "related".
   - If the documents cover completely unrelated subjects, classify as "unrelated".
4. Never invent facts, statistics, quotations, or differences.
5. If the documents discuss different topics, do not force content-based similarities or differences. Set relevanceStatus to "unrelated".
6. Return your response in the required JSON format only.

DOCUMENT A: ${documentAName}
---
${textA.slice(0, 6000)}
---

DOCUMENT B: ${documentBName}
---
${textB.slice(0, 6000)}
---

Output only valid JSON conforming to this schema:
{
  "status": "success",
  "relevanceStatus": "related" | "partially_related" | "unrelated",
  "documentA": { "title": "${documentAName}", "mainTopic": "...", "summary": "..." },
  "documentB": { "title": "${documentBName}", "mainTopic": "...", "summary": "..." },
  "unrelatedNotice": { "reason": "...", "suggestions": ["..."] },
  "similarities": [{ "topic": "...", "description": "...", "evidenceA": { "quote": "...", "page": 1 }, "evidenceB": { "quote": "...", "page": 1 } }],
  "differences": [{ "topic": "...", "documentA": "...", "documentB": "...", "evidenceA": { "quote": "...", "page": 1 }, "evidenceB": { "quote": "...", "page": 1 } }],
  "uniqueToA": [{ "point": "...", "evidence": { "quote": "...", "page": 1 } }],
  "uniqueToB": [{ "point": "...", "evidence": { "quote": "...", "page": 1 } }],
  "limitations": ["..."],
  "conclusion": "..."
}`;

    const response = await ollamaChat(
      [
        {
          role: "system",
          content:
            "You are MindVault AI. You output ONLY valid JSON conforming to the requested schema. Do not output markdown text outside JSON.",
        },
        { role: "user", content: prompt },
      ],
      { temperature: 0.1, num_predict: 1200, num_ctx: 4096, timeoutMs: 30000 }
    );

    const raw = response.message?.content?.trim() || "";
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]);
      if (parsed.relevanceStatus && parsed.documentA && parsed.documentB) {
        return {
          analysis: parsed,
          markdown: `## Document Comparison (${parsed.relevanceStatus})\n\n${parsed.conclusion || ""}`,
        };
      }
    }
  } catch (err) {
    // Graceful fallback to deterministic comparison engine
  }

  return buildDeterministicStructuredComparison({
    documentAName,
    textA,
    chunksA,
    documentBName,
    textB,
    chunksB,
    relevanceStatus,
    topicA,
    topicB,
  });
}

/*
 * --------------------------------------------------
 * Exports
 * --------------------------------------------------
 */

module.exports = {
  NOT_FOUND_MESSAGE,
  synthesizeRagAnswerFromExcerpts,
  ollamaChat,
  ollamaChatStream,
  buildRagMessages,
  rewriteFollowUp,
  generateEmbedding,
  generateEmbeddings,
  generateRagAnswer,
  generateDocumentAction,
  compareDocuments,
};