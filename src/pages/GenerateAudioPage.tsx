import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Volume2,
  Headphones,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Play,
  Square,
  Music2,
  Mic,
  Upload,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useSubscription } from '../contexts/SubscriptionContext';
import {
  ApiError,
  deleteCustomAmbienceSound,
  fetchVoices,
  fetchVoicePreviewBlob,
  listCustomAmbienceSounds,
  planChapterChunks,
  signCustomAmbienceUrl,
  synthesizeChapterAudio,
  uploadCustomAmbienceSound,
} from '../services/api';
import {
  createAudioJob,
  updateAudioJob,
  updateBookAudioConfig,
  updateChapterAudioState,
} from '../services/libraryService';
import { ambienceEngine } from '../services/ambienceEngine';
import { BookCover } from '../components/BookCover';
import {
  AMBIENCE_LABELS,
  formatBytes,
  formatDurationHuman,
  type AmbiencePreset,
  type AudioMode,
  type BookChapterRecord,
  type BookRecord,
  type CustomAmbienceItem,
  type VoiceId,
  type VoiceOption,
} from '../types/audiory';

interface GenerateAudioPageProps {
  book: BookRecord;
  chapters: BookChapterRecord[];
  onBack: () => void;
  onRefreshBook: () => Promise<void>;
  onListenNow: () => void;
  onGoSubscription?: () => void;
}

export const GenerateAudioPage: React.FC<GenerateAudioPageProps> = ({
  book,
  chapters,
  onBack,
  onRefreshBook,
  onListenNow,
  onGoSubscription,
}) => {
  const { user } = useAuth();
  const { subscription, refreshSubscription } = useSubscription();
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const accessBlocked = Boolean(subscription && !subscription.hasAccess);

  const [voices, setVoices] = useState<VoiceOption[]>([]);
  const [providerReady, setProviderReady] = useState(true);
  const [mode, setMode] = useState<AudioMode>(book.audioMode || 'natural');
  const [selectedVoice, setSelectedVoice] = useState<VoiceId>(book.voiceName || 'Kore');
  const [ambiencePreset, setAmbiencePreset] = useState<AmbiencePreset>(
    book.ambiencePreset && book.ambiencePreset !== 'none' ? book.ambiencePreset : 'warm-library',
  );
  const [customSounds, setCustomSounds] = useState<CustomAmbienceItem[]>([]);
  const [selectedCustomId, setSelectedCustomId] = useState(book.customAmbienceId || '');
  const [selectedCustomName, setSelectedCustomName] = useState(book.customAmbienceName || '');
  const [uploadingAmbience, setUploadingAmbience] = useState(false);
  const [ambienceUploadError, setAmbienceUploadError] = useState('');
  const ambienceInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedChapterIds, setSelectedChapterIds] = useState<string[]>(() =>
    chapters.length > 0 ? [chapters[0].id] : [],
  );

  const [previewingVoice, setPreviewingVoice] = useState<VoiceId | null>(null);
  const [previewPlayingVoice, setPreviewPlayingVoice] = useState<VoiceId | null>(null);
  const [ambiencePreviewing, setAmbiencePreviewing] = useState(false);

  const [generating, setGenerating] = useState(false);
  const [done, setDone] = useState(false);
  const [statusLabel, setStatusLabel] = useState('');
  const [completedChapters, setCompletedChapters] = useState(0);
  const [totalChaptersToRun, setTotalChaptersToRun] = useState(0);
  const [completedChunks, setCompletedChunks] = useState(0);
  const [totalChunksPlanned, setTotalChunksPlanned] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    fetchVoices()
      .then((res) => {
        setVoices(res.voices || []);
        setProviderReady(res.configured);
      })
      .catch((err) => {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to load voice catalog.');
      });

    listCustomAmbienceSounds().then(setCustomSounds).catch(() => undefined);

    return () => {
      previewAudioRef.current?.pause();
      ambienceEngine.stop();
    };
  }, []);

  const toggleChapter = (id: string) => {
    setSelectedChapterIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const selectAllChapters = () => {
    if (selectedChapterIds.length === chapters.length) {
      setSelectedChapterIds(chapters.length > 0 ? [chapters[0].id] : []);
    } else {
      setSelectedChapterIds(chapters.map((c) => c.id));
    }
  };

  const handlePreviewVoice = async (voiceId: VoiceId) => {
    if (previewPlayingVoice === voiceId) {
      previewAudioRef.current?.pause();
      setPreviewPlayingVoice(null);
      return;
    }

    setPreviewingVoice(voiceId);
    setErrorMsg('');
    try {
      const blob = await fetchVoicePreviewBlob(voiceId, mode);
      const url = URL.createObjectURL(blob);
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
      }
      const audio = new Audio(url);
      previewAudioRef.current = audio;
      audio.onended = () => {
        setPreviewPlayingVoice(null);
        URL.revokeObjectURL(url);
      };
      setPreviewPlayingVoice(voiceId);
      await audio.play();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not play voice preview.');
    } finally {
      setPreviewingVoice(null);
    }
  };

  const toggleAmbienceSample = async () => {
    if (ambiencePreviewing) {
      ambienceEngine.stop();
      setAmbiencePreviewing(false);
      return;
    }
    if (ambiencePreset === 'custom') {
      if (!selectedCustomId) return;
      try {
        const url = await signCustomAmbienceUrl(selectedCustomId);
        ambienceEngine.startCustom(url, 0.35);
        setAmbiencePreviewing(true);
      } catch (err) {
        setAmbienceUploadError(err instanceof Error ? err.message : 'Unable to preview custom sound.');
      }
      return;
    }
    ambienceEngine.start(ambiencePreset, 0.3);
    setAmbiencePreviewing(true);
  };

  const handleUploadAmbience = async (file: File) => {
    setAmbienceUploadError('');
    if (file.size > 15 * 1024 * 1024) {
      setAmbienceUploadError('Atmosphere sound must be 15 MB or smaller.');
      return;
    }
    setUploadingAmbience(true);
    try {
      const { item, url } = await uploadCustomAmbienceSound(file);
      setCustomSounds((prev) => [item, ...prev.filter((s) => s.id !== item.id)]);
      setAmbiencePreset('custom');
      setSelectedCustomId(item.id);
      setSelectedCustomName(item.name);
      if (ambiencePreviewing) {
        ambienceEngine.startCustom(url, 0.35);
      }
    } catch (err) {
      setAmbienceUploadError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploadingAmbience(false);
    }
  };

  const handleDeleteAmbience = async (id: string) => {
    try {
      await deleteCustomAmbienceSound(id);
      setCustomSounds((prev) => prev.filter((s) => s.id !== id));
      if (selectedCustomId === id) {
        setSelectedCustomId('');
        setSelectedCustomName('');
        setAmbiencePreset('warm-library');
        ambienceEngine.stop();
        setAmbiencePreviewing(false);
      }
    } catch (err) {
      setAmbienceUploadError(err instanceof Error ? err.message : 'Could not delete sound.');
    }
  };

  // Switch between Natural <-> Immersive without regenerating existing narration when voice is unchanged
  const canReuseExistingAudio =
    chapters.some((c) => c.audioReady) &&
    selectedVoice === book.voiceName &&
    (mode !== book.audioMode ||
      ambiencePreset !== book.ambiencePreset ||
      (ambiencePreset === 'custom' && selectedCustomId !== (book.customAmbienceId || '')));

  const handleSwitchModeOnly = async () => {
    setErrorMsg('');
    setGenerating(true);
    try {
      await updateBookAudioConfig(book.id, {
        audioMode: mode,
        ambiencePreset: mode === 'immersive' ? ambiencePreset : 'none',
        customAmbienceId: mode === 'immersive' && ambiencePreset === 'custom' ? selectedCustomId : '',
        customAmbienceName: mode === 'immersive' && ambiencePreset === 'custom' ? selectedCustomName : '',
      });
      await onRefreshBook();
      setDone(true);
      setStatusLabel(`Updated to ${mode === 'immersive' ? 'Immersive' : 'Natural'} mode using your existing narration.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to switch listening mode.');
    } finally {
      setGenerating(false);
    }
  };

  const handleStartGeneration = async () => {
    if (!user) return;
    const targets = chapters.filter((c) => selectedChapterIds.includes(c.id));
    if (targets.length === 0) {
      setErrorMsg('Please select at least one chapter to narrate.');
      return;
    }

    ambienceEngine.stop();
    setAmbiencePreviewing(false);
    previewAudioRef.current?.pause();
    setPreviewPlayingVoice(null);

    setGenerating(true);
    setDone(false);
    setErrorMsg('');
    setCompletedChapters(0);
    setTotalChaptersToRun(targets.length);
    setCompletedChunks(0);
    setStatusLabel('Planning narration chunks...');

    let jobId = '';
    try {
      // Calculate REAL chunk count from server chunker
      const plans = await Promise.all(
        targets.map((ch) => planChapterChunks(ch.contentText).catch(() => ({ chunkCount: 1 }))),
      );
      const totalChunks = plans.reduce((acc, p) => acc + Math.min(20, p.chunkCount), 0);
      setTotalChunksPlanned(totalChunks);

      const finalAmbience: AmbiencePreset = mode === 'immersive' ? ambiencePreset : 'none';

      jobId = await createAudioJob({
        ownerId: user.uid,
        bookId: book.id,
        bookTitle: book.title,
        audioMode: mode,
        voiceName: selectedVoice,
        ambiencePreset: finalAmbience,
        totalChapters: targets.length,
        totalChunks,
      });

      await updateBookAudioConfig(book.id, {
        audioStatus: 'generating',
        audioMode: mode,
        voiceName: selectedVoice,
        ambiencePreset: finalAmbience,
        customAmbienceId: finalAmbience === 'custom' ? selectedCustomId : '',
        customAmbienceName: finalAmbience === 'custom' ? selectedCustomName : '',
        errorMessage: '',
      });

      let runningDuration = chapters
        .filter((c) => !selectedChapterIds.includes(c.id) && c.audioReady)
        .reduce((acc, c) => acc + (c.actualDurationSec || 0), 0);
      let chunksDone = 0;

      for (let i = 0; i < targets.length; i++) {
        const ch = targets[i];
        setStatusLabel(`Narrating ${ch.title} (${i + 1} of ${targets.length})...`);
        await updateAudioJob(jobId, {
          status: 'running',
          completedChapters: i,
          completedChunks: chunksDone,
          currentStep: `Generating ${ch.title}`,
        });
        await updateChapterAudioState(book.id, ch.id, {
          audioStatus: 'generating',
          audioReady: false,
          audioSizeBytes: 0,
          actualDurationSec: 0,
          errorMessage: '',
        });

        const res = await synthesizeChapterAudio({
          bookId: book.id,
          chapterId: ch.id,
          text: ch.contentText,
          voice: selectedVoice,
          mode,
          category: book.category,
        });

        runningDuration += res.durationSec;
        chunksDone += res.chunksProcessed;

        await updateChapterAudioState(book.id, ch.id, {
          audioStatus: 'ready',
          audioReady: true,
          audioSizeBytes: res.sizeBytes,
          actualDurationSec: res.durationSec,
          errorMessage: res.wasTruncated
            ? `First ${res.chunksProcessed} of ${res.totalChunksInChapter} segments narrated in this pass.`
            : '',
        });

        setCompletedChapters(i + 1);
        setCompletedChunks(chunksDone);
      }

      await updateAudioJob(jobId, {
        status: 'completed',
        completedChapters: targets.length,
        completedChunks: chunksDone,
        currentStep: 'Audiobook ready to listen',
      });

      await updateBookAudioConfig(book.id, {
        audioStatus: 'ready',
        audioMode: mode,
        voiceName: selectedVoice,
        ambiencePreset: finalAmbience,
        customAmbienceId: finalAmbience === 'custom' ? selectedCustomId : '',
        customAmbienceName: finalAmbience === 'custom' ? selectedCustomName : '',
        actualDurationSec: Math.round(runningDuration),
        errorMessage: '',
      });

      await onRefreshBook();
      setDone(true);
      setStatusLabel('Your audiobook is ready.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Audio generation failed.';
      if (err instanceof ApiError && err.code === 'SUBSCRIPTION_REQUIRED') {
        refreshSubscription().catch(() => undefined);
      }
      setErrorMsg(msg);
      if (jobId) {
        await updateAudioJob(jobId, {
          status: 'failed',
          errorMessage: msg,
          currentStep: 'Generation interrupted',
        }).catch(() => undefined);
      }
      await updateBookAudioConfig(book.id, {
        audioStatus: chapters.some((c) => c.audioReady) ? 'ready' : 'error',
        errorMessage: msg,
      }).catch(() => undefined);
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-7 pb-10">
      <div className="flex items-center gap-3">
        <button
          onClick={onBack}
          className="w-11 h-11 rounded-full flex items-center justify-center hover:bg-[#EFE8DE] dark:hover:bg-[#24201C] cursor-pointer"
          aria-label="Back to book details"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#1E1B18] dark:text-[#F5F0EA]">
            Produce Audiobook
          </h1>
          <p className="text-xs sm:text-sm text-[#6F675E] dark:text-[#A89F95]">
            Choose your listening experience and narrator voice
          </p>
        </div>
      </div>

      {/* Book Header Card */}
      <div className="bg-white dark:bg-[#1E1B18] rounded-3xl p-4 sm:p-5 flex items-center gap-4 shadow-[0_8px_28px_-16px_rgba(30,27,24,0.14)]">
        <BookCover src={book.coverUrl} title={book.title} className="w-16 h-20" roundedClass="rounded-xl" />
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-lg font-semibold text-[#1E1B18] dark:text-[#F5F0EA] truncate">
            {book.title}
          </h2>
          <p className="text-xs text-[#6F675E] dark:text-[#A89F95] truncate">
            {book.author} · {book.category}
          </p>
        </div>
      </div>

      {accessBlocked && (
        <div className="p-4 rounded-2xl bg-[#FBE9E5] dark:bg-[#3A221E] text-[#9A3323] dark:text-[#F7A394] text-sm flex flex-wrap items-center justify-between gap-3">
          <span className="inline-flex items-start gap-2.5">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            <span>
              Your 7-day free trial has ended. Activate a subscription to generate new audiobooks.
            </span>
          </span>
          {onGoSubscription && (
            <button
              onClick={onGoSubscription}
              className="px-4 py-2 rounded-xl bg-[#DC624C] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              View subscription
            </button>
          )}
        </div>
      )}

      {!providerReady && (
        <div className="p-4 rounded-2xl bg-[#FBE9E5] dark:bg-[#3A221E] text-[#9A3323] dark:text-[#F7A394] text-sm flex items-start gap-2.5">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <span>
            Voice generation requires a configured Gemini API key in <strong>Settings &gt; Secrets</strong>.
          </span>
        </div>
      )}

      {/* Mode Selection: Natural vs Immersive */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-[#1E1B18] dark:text-[#F5F0EA]">
          1. Narration Experience
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <button
            type="button"
            onClick={() => {
              setMode('natural');
              ambienceEngine.stop();
              setAmbiencePreviewing(false);
            }}
            className={`text-left p-5 rounded-3xl border-2 transition-all cursor-pointer ${
              mode === 'natural'
                ? 'bg-white dark:bg-[#24201C] border-[#DC624C] shadow-[0_8px_24px_-14px_rgba(220,98,76,0.35)]'
                : 'bg-white/70 dark:bg-[#1E1B18] border-transparent hover:border-[#E0D6C9] dark:hover:border-[#342E28]'
            }`}
          >
            <div className="w-10 h-10 rounded-2xl bg-[#FBE9E5] dark:bg-[#35221E] text-[#DC624C] dark:text-[#F07F68] flex items-center justify-center mb-3">
              <Mic className="w-5 h-5" />
            </div>
            <h3 className="text-base font-semibold text-[#1E1B18] dark:text-[#F5F0EA]">Natural</h3>
            <p className="text-xs text-[#6F675E] dark:text-[#A89F95] mt-1 leading-relaxed">
              Clear, studio-paced English narration with thoughtful pauses and zero background music.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setMode('immersive')}
            className={`text-left p-5 rounded-3xl border-2 transition-all cursor-pointer ${
              mode === 'immersive'
                ? 'bg-white dark:bg-[#24201C] border-[#DC624C] shadow-[0_8px_24px_-14px_rgba(220,98,76,0.35)]'
                : 'bg-white/70 dark:bg-[#1E1B18] border-transparent hover:border-[#E0D6C9] dark:hover:border-[#342E28]'
            }`}
          >
            <div className="w-10 h-10 rounded-2xl bg-[#FBE9E5] dark:bg-[#35221E] text-[#DC624C] dark:text-[#F07F68] flex items-center justify-center mb-3">
              <Music2 className="w-5 h-5" />
            </div>
            <h3 className="text-base font-semibold text-[#1E1B18] dark:text-[#F5F0EA]">Immersive</h3>
            <p className="text-xs text-[#6F675E] dark:text-[#A89F95] mt-1 leading-relaxed">
              Natural narration layered with soft, non-distracting ambient atmosphere you can mix live.
            </p>
          </button>
        </div>

        {/* Immersive Atmosphere Selector */}
        {mode === 'immersive' && (
          <div className="bg-white dark:bg-[#1E1B18] rounded-3xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#6F675E] dark:text-[#A89F95]">
                Background atmosphere
              </span>
              <button
                type="button"
                onClick={toggleAmbienceSample}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#DC624C] dark:text-[#F07F68] cursor-pointer"
              >
                {ambiencePreviewing ? <Square className="w-3 h-3 fill-current" /> : <Play className="w-3 h-3 fill-current" />}
                {ambiencePreviewing ? 'Stop sample' : 'Preview atmosphere'}
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {(['warm-library', 'soft-rain', 'deep-focus', 'dusk-breeze', 'coastal-waves'] as AmbiencePreset[]).map(
                (preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setAmbiencePreset(preset);
                      if (ambiencePreviewing) ambienceEngine.start(preset, 0.3);
                    }}
                    className={`p-3 rounded-2xl text-left transition-colors cursor-pointer ${
                      ambiencePreset === preset
                        ? 'bg-[#FBE9E5] dark:bg-[#35221E] text-[#1E1B18] dark:text-[#F5F0EA]'
                        : 'bg-[#FAF6F1] dark:bg-[#26211C] text-[#6F675E] dark:text-[#A89F95] hover:opacity-90'
                    }`}
                  >
                    <p className="text-xs font-semibold text-[#1E1B18] dark:text-[#F5F0EA]">
                      {AMBIENCE_LABELS[preset].label}
                    </p>
                    <p className="text-[11px] text-[#6F675E] dark:text-[#A89F95] mt-0.5">
                      {AMBIENCE_LABELS[preset].description}
                    </p>
                  </button>
                ),
              )}
            </div>

            {/* Custom Atmosphere Audio Upload */}
            <div className="pt-4 border-t border-[#EFE7DC] dark:border-[#2A2520] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-[#1E1B18] dark:text-[#F5F0EA]">
                    Custom atmosphere sound
                  </p>
                  <p className="text-[11px] text-[#6F675E] dark:text-[#A89F95]">
                    Upload your own looping MP3, WAV, M4A, or OGG (max 15 MB)
                  </p>
                </div>

                <input
                  ref={ambienceInputRef}
                  type="file"
                  accept="audio/mpeg,audio/wav,audio/ogg,audio/mp4,.mp3,.wav,.ogg,.m4a"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleUploadAmbience(f);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  disabled={uploadingAmbience}
                  onClick={() => ambienceInputRef.current?.click()}
                  className="px-3.5 py-2 rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#EFE7DC] dark:hover:bg-[#322C26] cursor-pointer disabled:opacity-60"
                >
                  {uploadingAmbience ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" /> Uploading...
                    </>
                  ) : (
                    <>
                      <Upload className="w-3.5 h-3.5 text-[#DC624C]" /> Upload sound
                    </>
                  )}
                </button>
              </div>

              {ambienceUploadError && (
                <p className="text-[11px] text-[#B43726] dark:text-[#F7A394]">{ambienceUploadError}</p>
              )}

              {customSounds.length > 0 && (
                <div className="space-y-1.5">
                  {customSounds.map((s) => {
                    const selected = ambiencePreset === 'custom' && selectedCustomId === s.id;
                    return (
                      <div
                        key={s.id}
                        onClick={() => {
                          setAmbiencePreset('custom');
                          setSelectedCustomId(s.id);
                          setSelectedCustomName(s.name);
                          if (ambiencePreviewing) {
                            signCustomAmbienceUrl(s.id)
                              .then((url) => ambienceEngine.startCustom(url, 0.35))
                              .catch(() => undefined);
                          }
                        }}
                        className={`px-3.5 py-2.5 rounded-2xl flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                          selected
                            ? 'bg-[#FBE9E5] dark:bg-[#35221E]'
                            : 'bg-[#FAF6F1] dark:bg-[#26211C] hover:opacity-90'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#1E1B18] dark:text-[#F5F0EA] truncate">
                            {s.name}
                          </p>
                          <p className="text-[11px] text-[#6F675E] dark:text-[#A89F95] tabular-nums">
                            {s.ext.toUpperCase()} · {formatBytes(s.sizeBytes)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteAmbience(s.id);
                          }}
                          aria-label={`Delete ${s.name}`}
                          className="p-1.5 text-[#8E857B] hover:text-[#B43726] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Voice Selection */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-[#1E1B18] dark:text-[#F5F0EA]">
          2. Choose Narrator Voice
        </h2>
        <div className="bg-white dark:bg-[#1E1B18] rounded-3xl divide-y divide-[#EFE7DC] dark:divide-[#2A2520] overflow-hidden shadow-[0_8px_24px_-16px_rgba(30,27,24,0.12)]">
          {voices.map((v) => {
            const active = selectedVoice === v.id;
            const isPreviewing = previewingVoice === v.id;
            const isPlayingThis = previewPlayingVoice === v.id;
            return (
              <div
                key={v.id}
                onClick={() => setSelectedVoice(v.id)}
                className={`px-5 py-4 flex items-center justify-between gap-4 cursor-pointer transition-colors ${
                  active ? 'bg-[#FBE9E5]/45 dark:bg-[#35221E]/40' : 'hover:bg-[#FAF6F1]/70 dark:hover:bg-[#24201C]'
                }`}
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <span
                    className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                      active ? 'border-[#DC624C]' : 'border-[#CFC6BC] dark:border-[#4C453E]'
                    }`}
                  >
                    {active && <span className="w-2.5 h-2.5 rounded-full bg-[#DC624C]" />}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#1E1B18] dark:text-[#F5F0EA]">
                      {v.name} <span className="font-normal text-[#6F675E] dark:text-[#A89F95]">· {v.gender}</span>
                    </p>
                    <p className="text-xs text-[#6F675E] dark:text-[#A89F95] truncate">
                      {v.tone} — {v.bestFor}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handlePreviewVoice(v.id);
                  }}
                  disabled={isPreviewing || !providerReady}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#FAF6F1] dark:bg-[#2A2520] text-xs font-semibold text-[#1E1B18] dark:text-[#F5F0EA] hover:text-[#DC624C] shrink-0 cursor-pointer disabled:opacity-50"
                >
                  {isPreviewing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : isPlayingThis ? (
                    <Square className="w-3 h-3 fill-current text-[#DC624C]" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5 text-[#DC624C]" />
                  )}
                  {isPlayingThis ? 'Stop' : 'Preview'}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Chapter Selection */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#1E1B18] dark:text-[#F5F0EA]">
            3. Chapters to Narrate
          </h2>
          {chapters.length > 1 && (
            <button
              type="button"
              onClick={selectAllChapters}
              className="text-xs font-semibold text-[#DC624C] dark:text-[#F07F68] cursor-pointer"
            >
              {selectedChapterIds.length === chapters.length ? 'Select first only' : 'Select all chapters'}
            </button>
          )}
        </div>

        <div className="bg-white dark:bg-[#1E1B18] rounded-3xl divide-y divide-[#EFE7DC] dark:divide-[#2A2520] max-h-64 overflow-y-auto">
          {chapters.map((ch) => {
            const checked = selectedChapterIds.includes(ch.id);
            return (
              <label
                key={ch.id}
                className="px-5 py-3 flex items-center gap-3 cursor-pointer hover:bg-[#FAF6F1]/60 dark:hover:bg-[#24201C]"
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleChapter(ch.id)}
                  className="accent-[#DC624C] w-4 h-4 shrink-0"
                />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-[#1E1B18] dark:text-[#F5F0EA] truncate">
                    {ch.title}
                  </p>
                  <p className="text-xs text-[#6F675E] dark:text-[#A89F95] tabular-nums">
                    {ch.wordCount.toLocaleString()} words · Est. {formatDurationHuman(ch.estimatedDurationSec)}
                    {ch.audioReady ? ' · Already narrated' : ''}
                  </p>
                </div>
              </label>
            );
          })}
        </div>
      </section>

      {/* Mode reuse notice */}
      {canReuseExistingAudio && !generating && !done && (
        <div className="p-4 rounded-2xl bg-[#F3ECE3] dark:bg-[#26211C] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs text-[#4A443E] dark:text-[#CFC6BC]">
            You can switch listening mode without regenerating narration because the voice is unchanged.
          </p>
          <button
            onClick={handleSwitchModeOnly}
            className="px-4 py-2 rounded-xl bg-white dark:bg-[#1E1B18] text-xs font-semibold text-[#1E1B18] dark:text-[#F5F0EA] shrink-0 cursor-pointer"
          >
            Update mode only
          </button>
        </div>
      )}

      {/* Real Generation Status */}
      {generating && (
        <div className="bg-white dark:bg-[#1E1B18] rounded-3xl p-6 space-y-4 shadow-[0_10px_30px_-16px_rgba(30,27,24,0.16)]">
          <div className="flex items-center gap-3">
            <Loader2 className="w-5 h-5 text-[#DC624C] animate-spin shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#1E1B18] dark:text-[#F5F0EA]">{statusLabel}</p>
              <p className="text-xs text-[#6F675E] dark:text-[#A89F95] tabular-nums mt-0.5">
                Chapters completed: {completedChapters}/{totalChaptersToRun}
                {totalChunksPlanned > 0 ? ` · Segments: ${completedChunks}/${totalChunksPlanned}` : ''}
              </p>
            </div>
          </div>
          {totalChunksPlanned > 0 && (
            <div className="h-2 rounded-full bg-[#EFE7DC] dark:bg-[#2F2A24] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#DC624C] transition-all duration-300"
                style={{
                  width: `${Math.min(100, Math.round((completedChunks / totalChunksPlanned) * 100))}%`,
                }}
              />
            </div>
          )}
        </div>
      )}

      {errorMsg && (
        <div className="p-4 rounded-2xl bg-[#FBE9E5] dark:bg-[#3A221E] text-[#9A3323] dark:text-[#F7A394] text-sm flex items-start gap-2.5">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {done && (
        <div className="p-5 rounded-3xl bg-[#EBF5EE] dark:bg-[#1E3326] text-[#225836] dark:text-[#9BE2B5] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="w-5 h-5 shrink-0" />
            <span className="text-sm font-medium">{statusLabel}</span>
          </div>
          <button
            onClick={onListenNow}
            className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-2xl bg-[#DC624C] hover:bg-[#C8503B] text-white text-sm font-semibold cursor-pointer shrink-0"
          >
            <Headphones className="w-4 h-4" />
            Listen Now
          </button>
        </div>
      )}

      {!done && (
        <button
          onClick={handleStartGeneration}
          disabled={generating || !providerReady || accessBlocked || selectedChapterIds.length === 0}
          className="w-full py-4 rounded-2xl bg-[#DC624C] hover:bg-[#C8503B] text-white text-base font-semibold inline-flex items-center justify-center gap-2.5 shadow-[0_12px_28px_-10px_rgba(220,98,76,0.55)] transition-all active:scale-[0.99] cursor-pointer disabled:opacity-55"
        >
          {generating ? (
            <>
              <Loader2 className="w-5 h-5 animate-spin" />
              Generating Audio...
            </>
          ) : (
            <>
              <Headphones className="w-5 h-5" />
              Generate Audiobook
            </>
          )}
        </button>
      )}
    </div>
  );
};
