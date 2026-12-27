/**
 * Intelligent sentence- and paragraph-aware text chunker for long-form audiobook TTS.
 * Ensures clean natural breaks without exceeding TTS provider limits or losing words.
 */
export function chunkTextForNarration(text: string, maxChars = 900): string[] {
  const normalized = text
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (!normalized) return [];

  const paragraphs = normalized
    .split(/\n\n+/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let current = '';

  const pushChunk = (value: string) => {
    const clean = value.trim();
    if (clean.length > 0) chunks.push(clean);
  };

  for (const para of paragraphs) {
    if (para.length <= maxChars) {
      if (!current) {
        current = para;
      } else if (current.length + 2 + para.length <= maxChars) {
        current = `${current}\n\n${para}`;
      } else {
        pushChunk(current);
        current = para;
      }
      continue;
    }

    // Paragraph exceeds maxChars: split along sentence boundaries
    if (current) {
      pushChunk(current);
      current = '';
    }

    const sentences = para.match(/[^.!?]+[.!?]+["')”’\]]*\s*|[^.!?]+$/g) || [para];
    for (const rawSentence of sentences) {
      const sentence = rawSentence.trim();
      if (!sentence) continue;

      if (sentence.length <= maxChars) {
        if (!current) {
          current = sentence;
        } else if (current.length + 1 + sentence.length <= maxChars) {
          current = `${current} ${sentence}`;
        } else {
          pushChunk(current);
          current = sentence;
        }
      } else {
        // Extremely long single sentence: split safely on word boundaries
        if (current) {
          pushChunk(current);
          current = '';
        }
        const words = sentence.split(/\s+/);
        let wordChunk = '';
        for (const w of words) {
          if (!wordChunk) {
            wordChunk = w;
          } else if (wordChunk.length + 1 + w.length <= maxChars) {
            wordChunk = `${wordChunk} ${w}`;
          } else {
            pushChunk(wordChunk);
            wordChunk = w;
          }
        }
        if (wordChunk) pushChunk(wordChunk);
      }
    }
  }

  if (current) pushChunk(current);
  return chunks;
}
