import { ai, isGeminiConfigured } from '../gemini.ts';

export type AmbiencePreset =
  | 'none'
  | 'warm-library'
  | 'soft-rain'
  | 'deep-focus'
  | 'dusk-breeze'
  | 'coastal-waves';

export interface IdentifiedMetadata {
  title: string;
  author: string;
  category: string;
  description: string;
  suggestedAmbience: AmbiencePreset;
}

const VALID_AMBIENCES: AmbiencePreset[] = [
  'none',
  'warm-library',
  'soft-rain',
  'deep-focus',
  'dusk-breeze',
  'coastal-waves',
];

export async function identifyBookMetadata(params: {
  rawTitle: string;
  rawAuthor: string;
  rawDescription: string;
  excerpt: string;
}): Promise<IdentifiedMetadata> {
  const fallback: IdentifiedMetadata = {
    title: params.rawTitle || 'Untitled Book',
    author: params.rawAuthor || 'Unknown Author',
    category: 'General',
    description: params.rawDescription || '',
    suggestedAmbience: 'warm-library',
  };

  if (!isGeminiConfigured() || params.excerpt.trim().length < 40) {
    return fallback;
  }

  try {
    const sample = params.excerpt.slice(0, 6000);
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'You are a careful literary archivist. Extract clean audiobook metadata strictly from the provided document hints and opening excerpt. Do not invent facts not supported by the text. If the author is not clear, return "Unknown Author". Keep the description concise (1-2 warm, natural sentences). For suggestedAmbience, pick "deep-focus" for academic/textbook/technical material, "warm-library" for essays/biography/history/business, "soft-rain" for mystery/reflective fiction, "dusk-breeze" for literary fiction/storytelling, or "coastal-waves" for calm/relaxation content.',
      input: `Document metadata hints:\nTitle hint: ${params.rawTitle}\nAuthor hint: ${params.rawAuthor}\nDescription hint: ${params.rawDescription}\n\nOpening excerpt:\n${sample}`,
      store: false,
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            author: { type: 'string' },
            category: { type: 'string' },
            description: { type: 'string' },
            suggestedAmbience: {
              type: 'string',
              enum: ['warm-library', 'soft-rain', 'deep-focus', 'dusk-breeze', 'coastal-waves'],
            },
          },
          required: ['title', 'author', 'category', 'description', 'suggestedAmbience'],
        },
      },
    });

    const raw = interaction.output_text?.trim();
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<IdentifiedMetadata>;

    return {
      title: (parsed.title || fallback.title).trim().slice(0, 200),
      author: (parsed.author || fallback.author).trim().slice(0, 150),
      category: (parsed.category || fallback.category).trim().slice(0, 60),
      description: (parsed.description || fallback.description).trim().slice(0, 1200),
      suggestedAmbience: VALID_AMBIENCES.includes(parsed.suggestedAmbience as AmbiencePreset)
        ? (parsed.suggestedAmbience as AmbiencePreset)
        : 'warm-library',
    };
  } catch (err) {
    console.warn('Metadata identification fallback used:', err instanceof Error ? err.message : String(err));
    return fallback;
  }
}
