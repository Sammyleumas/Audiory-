import { audioAi, isGeminiConfigured } from '../gemini.ts';

export type VoiceId = 'Kore' | 'Charon' | 'Fenrir' | 'Puck' | 'Zephyr';

export interface VoiceOption {
  id: VoiceId;
  name: string;
  gender: 'Female' | 'Male';
  tone: string;
  bestFor: string;
  previewLine: string;
}

export const GEMINI_VOICES: VoiceOption[] = [
  {
    id: 'Kore',
    name: 'Kore',
    gender: 'Female',
    tone: 'Warm, articulate, calm',
    bestFor: 'Literary fiction, essays, and memoir',
    previewLine: 'Welcome to Audiory. Settle in, take a breath, and let this story unfold at its own quiet pace.',
  },
  {
    id: 'Charon',
    name: 'Charon',
    gender: 'Male',
    tone: 'Deep, measured, resonant',
    bestFor: 'History, biography, and classic literature',
    previewLine: 'Every chapter holds a world waiting to be heard. Thank you for listening with Audiory.',
  },
  {
    id: 'Zephyr',
    name: 'Zephyr',
    gender: 'Female',
    tone: 'Bright, gentle, clear',
    bestFor: 'Self-development, poetry, and modern prose',
    previewLine: 'Clear pacing and natural warmth turn your personal library into a sanctuary for listening.',
  },
  {
    id: 'Fenrir',
    name: 'Fenrir',
    gender: 'Male',
    tone: 'Grounded, crisp, confident',
    bestFor: 'Business, leadership, and academic study',
    previewLine: 'Focus deeply without distraction. Here is a calm, clear voice built for long-form study.',
  },
  {
    id: 'Puck',
    name: 'Puck',
    gender: 'Male',
    tone: 'Expressive, lively, engaging',
    bestFor: 'Storytelling, travel writing, and dialogue',
    previewLine: 'Turn the page with your ears. Every scene comes alive with natural expression and rhythm.',
  },
];

export interface SynthesizeChunkOptions {
  text: string;
  voice: VoiceId;
  mode: 'natural' | 'immersive';
  category?: string;
}

export interface VoiceProvider {
  readonly id: string;
  readonly model: string;
  listVoices(): VoiceOption[];
  isConfigured(): boolean;
  synthesizeChunk(options: SynthesizeChunkOptions): Promise<Buffer>;
}

function buildNarrationStyle(mode: 'natural' | 'immersive', category?: string): string {
  const isAcademic = Boolean(category && /academic|textbook|science|study|engineering|law|medicine/i.test(category));
  if (isAcademic) {
    return 'Clear, calm, articulate audiobook narrator reading a textbook with steady pacing and gentle pauses for comprehension.';
  }
  if (mode === 'immersive') {
    return 'Warm, expressive professional audiobook narrator with natural storytelling cadence, subtle emotional depth, and unhurried pauses between thoughts.';
  }
  return 'Natural, clear, poised professional audiobook narrator with consistent pacing, warm tone, and crisp English pronunciation.';
}

export class GeminiTtsProvider implements VoiceProvider {
  readonly id = 'gemini-tts';
  readonly model = 'gemini-3.8-flash-lite-tts';

  listVoices(): VoiceOption[] {
    return GEMINI_VOICES;
  }

  isConfigured(): boolean {
    return isGeminiConfigured();
  }

  async synthesizeChunk(options: SynthesizeChunkOptions): Promise<Buffer> {
    if (!this.isConfigured()) {
      throw new Error('Speech synthesis service is not configured. Please check GEMINI_API_KEY in Settings > Secrets.');
    }

    const style = buildNarrationStyle(options.mode, options.category);

    const interaction = await audioAi.interactions.create({
      model: this.model,
      input: [
        {
          type: 'text',
          text: options.text,
          annotations: [
            {
              type: 'speech_metadata',
              style,
            },
          ],
        },
      ],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [
          {
            language: 'en-US',
            voice: options.voice,
          },
        ],
      },
      store: false,
    });

    const audioData = interaction.output_audio?.data;
    if (!audioData) {
      throw new Error('The voice generation service returned an empty audio response. Please retry.');
    }

    return Buffer.from(audioData, 'base64');
  }
}

export const defaultVoiceProvider: VoiceProvider = new GeminiTtsProvider();
