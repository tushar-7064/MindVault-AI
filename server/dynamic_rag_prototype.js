// Dynamic Section & Content Extractor - ZERO HARDCODING

const STANDARD_STOPWORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'for', 'from', 'has', 'he',
  'in', 'is', 'it', 'its', 'of', 'on', 'that', 'the', 'to', 'was', 'were', 'will',
  'with', 'what', 'when', 'where', 'which', 'who', 'whom', 'whose', 'why', 'how',
  'tell', 'me', 'about', 'explain', 'describe', 'show', 'give', 'list', 'can', 'you',
  'please', 'does', 'do', 'did', 'i', 'my', 'we', 'our', 'your', 'from'
]);

function extractSearchTerms(text) {
  if (!text) return [];
  const rawWords = String(text)
    .toLowerCase()
    .replace(/[^a-z0-9_\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);

  const filtered = rawWords.filter((w) => !STANDARD_STOPWORDS.has(w));
  return filtered.length > 0 ? filtered : rawWords;
}

// Dynamically extracts sections from ANY document text
// Sections are identified by headings: lines or phrases ending with colon, or capitalized phrases followed by content
function extractDynamicSections(text) {
  if (!text) return [];

  // Match common heading patterns:
  // e.g. "Technical Skills:", "Skills", "Projects:", "Education", "Terms and Conditions:", "1. Overview", "Methodology:"
  const headingRegex = /(?:^|\n\s*|\.\s+)([A-Z][A-Za-z0-9\s/&,-]{2,35}?)(?::\s*|\n|\s+(?=[A-Z][a-z]))/g;
  const sections = [];
  const matches = [];
  let m;

  while ((m = headingRegex.exec(text)) !== null) {
    const heading = m[1].trim();
    // Exclude false positives (very common short words or numbers)
    if (heading.length > 2 && !/^(The|And|For|With|This|That|Page|\d+)$/i.test(heading)) {
      matches.push({ heading, index: m.index + m[0].length, fullMatchIndex: m.index });
    }
  }

  for (let i = 0; i < matches.length; i++) {
    const cur = matches[i];
    const nextStart = i + 1 < matches.length ? matches[i + 1].fullMatchIndex : text.length;
    const body = text.slice(cur.index, nextStart).trim();
    if (body.length > 10) {
      sections.push({
        heading: cur.heading,
        content: body
      });
    }
  }

  return sections;
}

// Purely dynamic answer synthesizer for ANY document
function dynamicSynthesizeAnswer(question, parsedExcerpts) {
  if (!parsedExcerpts || parsedExcerpts.length === 0) {
    return "This content is not available in the document.";
  }

  const q = question.trim().toLowerCase();
  const qTerms = extractSearchTerms(q);
  if (qTerms.length === 0) {
    return "This content is not available in the document.";
  }

  const fullText = parsedExcerpts.map(e => e.chunk_text || e.text || '').join('\n\n');
  const sections = extractDynamicSections(fullText);

  // 1. Check if the question matches a specific section/heading in the document
  let bestSection = null;
  let bestSectionScore = 0;

  for (const sec of sections) {
    const hLower = sec.heading.toLowerCase();
    let score = 0;
    for (const term of qTerms) {
      if (hLower.includes(term)) {
        score += 10;
      }
    }
    if (score > bestSectionScore) {
      bestSectionScore = score;
      bestSection = sec;
    }
  }

  // If a matching section was found (e.g. user asks for "skills", "projects", "education", "warranty", "methodology")
  if (bestSection && bestSectionScore >= 10) {
    const content = bestSection.content;
    // Format the section content dynamically:
    // Check if it has key-value items (e.g. "Category: Value.")
    const kvMatches = [...content.matchAll(/([A-Z][A-Za-z\s/&]+):([\s\S]*?)(?=(?:[A-Z][A-Za-z\s/&]+:|$))/g)];
    if (kvMatches.length >= 2) {
      const bullets = kvMatches
        .map(km => `• **${km[1].trim()}:** ${km[2].replace(/[.\s]+$/, '').replace(/\s+/g, ' ').trim()}`)
        .join('\n');
      return `Based on your document ([1]):\n\n### ${bestSection.heading}\n${bullets}`;
    }

    // Clean up sentences/lines
    const cleanLines = content
      .split(/(?<=\.)\s+|\n+/)
      .map(l => l.replace(/\s+/g, ' ').trim())
      .filter(l => l.length > 15);

    const formatted = cleanLines.slice(0, 6).map(l => `• ${l}`).join('\n');
    return `Based on your document ([1]):\n\n### ${bestSection.heading}\n${formatted || content.slice(0, 400)}`;
  }

  // 2. If user asked about "experience" or "work" but document only has "internship" or "projects"
  if (q.includes('experience') || q.includes('work history') || q.includes('employment')) {
    const altSections = sections.filter(s => /internship|training|project|work/i.test(s.heading));
    if (altSections.length > 0) {
      let ans = `Based on your document ([1]):\n\nThe document does not contain a formal 'Work Experience' section, but includes the following related information:\n\n`;
      for (const alt of altSections.slice(0, 2)) {
        ans += `### ${alt.heading}\n${alt.content.slice(0, 300).replace(/\s+/g, ' ').trim()}\n\n`;
      }
      return ans.trim();
    }
  }

  // 3. Check for summary / overview question
  const isSummary = /\b(summarize|summary|overview|what is this document about|explain document)\b/i.test(q);
  if (isSummary) {
    const firstChunk = parsedExcerpts[0]?.chunk_text || parsedExcerpts[0]?.text || '';
    const cleanFirstLines = firstChunk
      .split(/\n+/)
      .map(l => l.replace(/\s+/g, ' ').trim())
      .filter(l => l.length > 20)
      .slice(0, 4);

    let secList = '';
    if (sections.length > 0) {
      secList = `\n\n**Key Sections Included:**\n` + sections.slice(0, 6).map(s => `• ${s.heading}`).join('\n');
    }

    return `Based on your document ([1]):\n\n### Document Overview\n${cleanFirstLines.join('\n\n')}${secList}`;
  }

  // 4. Targeted sentence/paragraph retrieval across excerpts
  let bestChunk = null;
  let bestScore = 0;

  for (const exp of parsedExcerpts) {
    const rawContent = exp.chunk_text || exp.text || '';
    const tLower = rawContent.toLowerCase();
    let score = 0;
    for (const term of qTerms) {
      const count = (tLower.match(new RegExp(`\\b${term}\\w*\\b`, 'gi')) || []).length;
      score += count * 4;
    }
    if (score > bestScore) {
      bestScore = score;
      bestChunk = exp;
    }
  }

  if (!bestChunk || bestScore < 4) {
    return "This content is not available in the document.";
  }

  const chunkBody = bestChunk.chunk_text || bestChunk.text || '';
  // Extract the most relevant sentences
  const sentences = chunkBody
    .split(/(?<=[.?!])\s+(?=[A-Z0-9•\-])|\n+/)
    .map(s => s.replace(/\s+/g, ' ').trim())
    .filter(s => s.length > 20);

  const scoredSentences = sentences
    .map(s => {
      const sLower = s.toLowerCase();
      let sc = 0;
      for (const term of qTerms) {
        if (sLower.includes(term)) sc += 2;
      }
      return { text: s, sc };
    })
    .filter(s => s.sc > 0)
    .sort((a, b) => b.sc - a.sc);

  if (scoredSentences.length === 0) {
    return "This content is not available in the document.";
  }

  const bullets = scoredSentences.slice(0, 4).map(s => `• ${s.text} [${bestChunk.n}]`).join('\n');
  return `Based on your document ([${bestChunk.n}]):\n\n${bullets}`;
}

module.exports = {
  extractSearchTerms,
  extractDynamicSections,
  dynamicSynthesizeAnswer
};
