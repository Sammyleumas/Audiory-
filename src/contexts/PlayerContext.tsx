import React, { createContext, useContext, useEffect, useRef, useState, useCallback } from 'react';
import { signChapterAudioUrl, signCustomAmbienceUrl } from '../services/api';
import { ambienceEngine } from '../services/ambienceEngine';
import { cacheChapterAudioBlob, getCachedChapterAudioBlob } from '../services/offlineStore';
import { updateBookAudioConfig, updateBookPlaybackState } from '../services/libraryService';
import {
  enqueueLocalProgress,
  flushPendingProgressQueue,
  getLocalProgressForBook,
} from '../services/syncService';
import type { AmbiencePreset, BookChapterRecord, BookRecord } from '../types/audiory';

interface PlayerContextValue {
  activeBook: BookRecord | null;
  chapters: BookChapterRecord[];
  chapterIndex: number;
  currentChapter: BookChapterRecord | null;
  isPlaying: boolean;
  isLoadingAudio: boolean;
  audioError: string;
  currentTime: number;
  duration: number;
  playbackSpeed: number;
  narrationVolume: number;
  ambienceEnabled: boolean;
  ambienceVolume: number;
  ambiencePreset: AmbiencePreset;
  customAmbienceId: string;
  customAmbienceName: string;
  sleepRemainingSec: number | null;
  sleepEndOfChapter: boolean;
  loadAndPlay: (
    book: BookRecord,
    bookChapters: BookChapterRecord[],
    startChapterIdx?: number,
    startPositionSec?: number,
  ) => Promise<void>;
  togglePlayPause: () => void;
  seekTo: (seconds: number) => void;
  skipBy: (deltaSeconds: number) => void;
  goToChapter: (index: number) => Promise<void>;
  setPlaybackSpeed: (speed: number) => void;
  setNarrationVolume: (vol: number) => void;
  setAmbienceEnabled: (enabled: boolean) => void;
  setAmbienceVolume: (vol: number) => void;
  setAmbiencePreset: (preset: AmbiencePreset) => void;
  setCustomAmbience: (id: string, name: string, directUrl?: string) => void;
  setSleepTimer: (minutes: number | 'chapter' | null) => void;
  closePlayer: () => void;
  flushProgressNow: () => void;
  updateActiveBookMeta: (partial: Partial<BookRecord>) => void;
}

const PlayerContext = createContext<PlayerContextValue | null>(null);

export const PlayerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const saveTimerRef = useRef<number | null>(null);

  const [activeBook, setActiveBook] = useState<BookRecord | null>(null);
  const [chapters, setChapters] = useState<BookChapterRecord[]>([]);
  const [chapterIndex, setChapterIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoadingAudio, setIsLoadingAudio] = useState(false);
  const [audioError, setAudioError] = useState('');
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackSpeed, setSpeedState] = useState(1.0);
  const [narrationVolume, setNarrationVolState] = useState(1.0);
  const [ambienceEnabled, setAmbienceEnabledState] = useState(true);
  const [ambienceVolume, setAmbienceVolState] = useState(0.22);
  const [ambiencePreset, setAmbiencePresetState] = useState<AmbiencePreset>('none');
  const [customAmbienceId, setCustomAmbienceId] = useState('');
  const [customAmbienceName, setCustomAmbienceName] = useState('');
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number | null>(null);
  const [sleepEndOfChapter, setSleepEndOfChapter] = useState(false);
  const customAmbienceUrlRef = useRef<{ id: string; url: string } | null>(null);

  // Refs holding latest playback snapshot for synchronous lifecycle flushes
  const stateRef = useRef({
    activeBook: null as BookRecord | null,
    chapters: [] as BookChapterRecord[],
    chapterIndex: 0,
    currentTime: 0,
    duration: 0,
  });

  useEffect(() => {
    stateRef.current = { activeBook, chapters, chapterIndex, currentTime, duration };
  }, [activeBook, chapters, chapterIndex, currentTime, duration]);

  const currentChapter = chapters[chapterIndex] || null;

  const revokeObjectUrl = () => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
  };

  const commitProgressSnapshot = useCallback(
    (
      book: BookRecord,
      chIdx: number,
      posSec: number,
      chDur: number,
      chList: BookChapterRecord[],
      forceFinished?: boolean,
    ) => {
      const totalEst =
        chList.reduce((s, c) => s + (c.actualDurationSec || c.estimatedDurationSec || 1), 0) || 1;
      const completedBefore = chList
        .slice(0, chIdx)
        .reduce((s, c) => s + (c.actualDurationSec || c.estimatedDurationSec || 0), 0);
      const rawPct = ((completedBefore + posSec) / totalEst) * 100;
      const pct = Math.max(0, Math.min(100, Math.round(rawPct)));
      const finished =
        Boolean(forceFinished) ||
        (pct >= 98 && chIdx >= chList.length - 1 && posSec >= Math.max(0, chDur - 2));
      const nowMs = Date.now();

      // Always record locally first so offline progress is never lost
      enqueueLocalProgress({
        bookId: book.id,
        currentChapterIndex: chIdx,
        currentPositionSec: posSec,
        progressPercent: finished ? 100 : pct,
        isFinished: finished || book.isFinished,
        lastPlayedAtMs: nowMs,
      });

      if (typeof navigator === 'undefined' || navigator.onLine) {
        updateBookPlaybackState(book.id, {
          currentChapterIndex: chIdx,
          currentPositionSec: posSec,
          progressPercent: finished ? 100 : pct,
          isFinished: finished || book.isFinished,
          lastPlayedAtMs: nowMs,
        })
          .then(() => {
            // Clear synced entry only if no newer local write occurred
            flushPendingProgressQueue().catch(() => undefined);
          })
          .catch(() => undefined);
      }
    },
    [],
  );

  const flushProgressNow = useCallback(() => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const { activeBook: b, chapters: chs, chapterIndex: idx, duration: dur } = stateRef.current;
    const pos = audioRef.current?.currentTime ?? stateRef.current.currentTime;
    if (!b || chs.length === 0) return;
    commitProgressSnapshot(b, idx, pos, dur, chs);
  }, [commitProgressSnapshot]);

  const persistProgress = useCallback(
    (
      book: BookRecord,
      chIdx: number,
      posSec: number,
      chDur: number,
      chList: BookChapterRecord[],
    ) => {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
      }
      saveTimerRef.current = window.setTimeout(() => {
        commitProgressSnapshot(book, chIdx, posSec, chDur, chList);
      }, 2200);
    },
    [commitProgressSnapshot],
  );

  const syncAmbience = useCallback(
    (
      playing: boolean,
      book: BookRecord | null,
      enabled: boolean,
      preset: AmbiencePreset,
      customId: string,
      vol: number,
    ) => {
      if (playing && book && book.audioMode === 'immersive' && enabled && preset !== 'none') {
        if (preset === 'custom' && customId) {
          if (customAmbienceUrlRef.current?.id === customId) {
            ambienceEngine.startCustom(customAmbienceUrlRef.current.url, vol);
          } else {
            signCustomAmbienceUrl(customId)
              .then((url) => {
                customAmbienceUrlRef.current = { id: customId, url };
                ambienceEngine.startCustom(url, vol);
              })
              .catch(() => {
                ambienceEngine.stop();
              });
          }
        } else if (preset !== 'custom') {
          ambienceEngine.start(preset, vol);
        } else {
          ambienceEngine.stop();
        }
      } else {
        ambienceEngine.stop();
      }
    },
    [],
  );

  // Manage audio element lifecycle and flush progress on unload / tab hide / reconnection
  useEffect(() => {
    const audio = new Audio();
    audio.preload = 'auto';
    audioRef.current = audio;

    const onPlay = () => setIsPlaying(true);
    const onPause = () => {
      setIsPlaying(false);
      flushProgressNow();
    };
    const onTime = () => setCurrentTime(audio.currentTime || 0);
    const onMeta = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
      }
    };
    const onErr = () => {
      setIsPlaying(false);
      setIsLoadingAudio(false);
      setAudioError('Audio stream could not be played. Try regenerating or reloading this chapter.');
    };

    const handleBeforeUnload = () => flushProgressNow();
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushProgressNow();
      }
    };
    const handleOnline = () => {
      flushPendingProgressQueue().catch(() => undefined);
    };

    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('timeupdate', onTime);
    audio.addEventListener('loadedmetadata', onMeta);
    audio.addEventListener('durationchange', onMeta);
    audio.addEventListener('error', onErr);
    window.addEventListener('beforeunload', handleBeforeUnload);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('online', handleOnline);

    return () => {
      flushProgressNow();
      audio.pause();
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('timeupdate', onTime);
      audio.removeEventListener('loadedmetadata', onMeta);
      audio.removeEventListener('durationchange', onMeta);
      audio.removeEventListener('error', onErr);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('online', handleOnline);
      ambienceEngine.stop();
      revokeObjectUrl();
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, [flushProgressNow]);

  // Auto-advance or sleep at end of chapter
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const handleEnded = () => {
      if (sleepEndOfChapter) {
        setSleepEndOfChapter(false);
        setIsPlaying(false);
        ambienceEngine.stop();
        flushProgressNow();
        return;
      }
      if (activeBook && chapterIndex + 1 < chapters.length && chapters[chapterIndex + 1].audioReady) {
        goToChapter(chapterIndex + 1);
      } else if (activeBook) {
        setIsPlaying(false);
        ambienceEngine.stop();
        commitProgressSnapshot(activeBook, chapterIndex, duration, duration, chapters, true);
      }
    };

    audio.addEventListener('ended', handleEnded);
    return () => audio.removeEventListener('ended', handleEnded);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeBook, chapters, chapterIndex, duration, sleepEndOfChapter]);

  // Sync ambience whenever play/mode/volume changes
  useEffect(() => {
    syncAmbience(isPlaying, activeBook, ambienceEnabled, ambiencePreset, customAmbienceId, ambienceVolume);
  }, [isPlaying, activeBook, ambienceEnabled, ambiencePreset, customAmbienceId, ambienceVolume, syncAmbience]);

  // Sleep countdown timer (persists across view navigation inside Provider)
  useEffect(() => {
    if (sleepRemainingSec === null) return;
    if (!isPlaying) return;
    const id = window.setInterval(() => {
      setSleepRemainingSec((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          audioRef.current?.pause();
          ambienceEngine.stop();
          return null;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [sleepRemainingSec, isPlaying]);

  // Periodic progress save while playing
  useEffect(() => {
    if (!activeBook || !isPlaying) return;
    persistProgress(activeBook, chapterIndex, currentTime, duration, chapters);
  }, [currentTime, isPlaying, activeBook, chapterIndex, duration, chapters, persistProgress]);

  const attachAndWaitForAudio = async (
    audio: HTMLAudioElement,
    sourceUrl: string,
  ): Promise<void> => {
    audio.src = sourceUrl;
    audio.playbackRate = playbackSpeed;
    audio.volume = narrationVolume;
    audio.load();

    await new Promise<void>((resolve, reject) => {
      const onCanPlay = () => {
        cleanup();
        resolve();
      };
      const onError = () => {
        cleanup();
        reject(new Error('Could not load chapter audio stream.'));
      };
      const cleanup = () => {
        audio.removeEventListener('canplay', onCanPlay);
        audio.removeEventListener('error', onError);
      };
      audio.addEventListener('canplay', onCanPlay, { once: true });
      audio.addEventListener('error', onError, { once: true });
    });
  };

  const loadChapterSource = useCallback(
    async (book: BookRecord, ch: BookChapterRecord, startSec: number, autoPlay: boolean) => {
      const audio = audioRef.current;
      if (!audio) return;
      setIsLoadingAudio(true);
      setAudioError('');

      try {
        // 1. Prefer offline IndexedDB cached blob for instant playback & offline reliability
        const cachedBlob = await getCachedChapterAudioBlob(book.id, ch.id);
        let sourceUrl = '';
        let usedRemote = false;

        if (cachedBlob) {
          revokeObjectUrl();
          sourceUrl = URL.createObjectURL(cachedBlob);
          objectUrlRef.current = sourceUrl;
        } else {
          usedRemote = true;
          sourceUrl = await signChapterAudioUrl(book.id, ch.id);

          // Cache asynchronously with metadata for future offline playback
          fetch(sourceUrl)
            .then((r) => (r.ok ? r.blob() : null))
            .then((b) => {
              if (b) {
                cacheChapterAudioBlob(book.id, ch.id, b, {
                  bookTitle: book.title,
                  author: book.author,
                  coverUrl: book.coverUrl,
                  chapterTitle: ch.title,
                  chapterIndex: ch.index,
                });
              }
            })
            .catch(() => undefined);
        }

        try {
          await attachAndWaitForAudio(audio, sourceUrl);
        } catch (firstErr) {
          // Single signed URL refresh/retry fallback if remote URL expired or glitched
          if (usedRemote && navigator.onLine) {
            const refreshedUrl = await signChapterAudioUrl(book.id, ch.id);
            await attachAndWaitForAudio(audio, refreshedUrl);
          } else {
            throw firstErr;
          }
        }

        if (startSec > 0 && Number.isFinite(audio.duration)) {
          audio.currentTime = Math.min(startSec, Math.max(0, audio.duration - 0.5));
        }

        setDuration(Number.isFinite(audio.duration) ? audio.duration : ch.actualDurationSec || 0);
        setCurrentTime(audio.currentTime || 0);
        setIsLoadingAudio(false);

        if (autoPlay) {
          await audio.play().catch(() => {
            setIsPlaying(false);
          });
        }
      } catch (err) {
        setIsLoadingAudio(false);
        setIsPlaying(false);
        setAudioError(err instanceof Error ? err.message : 'Audio failed to load.');
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [playbackSpeed, narrationVolume],
  );

  const loadAndPlay = useCallback(
    async (
      book: BookRecord,
      bookChapters: BookChapterRecord[],
      startChapterIdx?: number,
      startPositionSec?: number,
    ) => {
      // Flush any previous book progress before switching
      flushProgressNow();

      // Reconcile offline local progress if newer than Firestore
      const localProgress = getLocalProgressForBook(book.id);
      const useLocal =
        startChapterIdx === undefined &&
        startPositionSec === undefined &&
        localProgress &&
        localProgress.lastPlayedAtMs > (book.lastPlayedAtMs || 0);

      const resolvedIdx = useLocal
        ? localProgress.currentChapterIndex
        : startChapterIdx !== undefined
        ? startChapterIdx
        : book.currentChapterIndex || 0;

      const idx = Math.max(0, Math.min(bookChapters.length - 1, resolvedIdx));
      const ch = bookChapters[idx];
      if (!ch || !ch.audioReady) {
        setActiveBook(book);
        setChapters(bookChapters);
        setChapterIndex(idx);
        setAudioError('This chapter has not been narrated yet.');
        return;
      }

      const startPos = useLocal
        ? localProgress.currentPositionSec
        : startPositionSec !== undefined
        ? startPositionSec
        : book.currentPositionSec || 0;

      setActiveBook(book);
      setChapters(bookChapters);
      setChapterIndex(idx);
      setAmbiencePresetState(book.audioMode === 'immersive' ? book.ambiencePreset : 'none');
      setCustomAmbienceId(book.customAmbienceId || '');
      setCustomAmbienceName(book.customAmbienceName || '');
      setAmbienceEnabledState(book.audioMode === 'immersive' && book.ambiencePreset !== 'none');

      await loadChapterSource(book, ch, startPos, true);
    },
    [flushProgressNow, loadChapterSource],
  );

  const togglePlayPause = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !audio.src) return;
    if (audio.paused) {
      audio.play().catch((err) => setAudioError(err instanceof Error ? err.message : 'Playback blocked.'));
    } else {
      audio.pause();
    }
  }, []);

  const seekTo = useCallback(
    (seconds: number) => {
      const audio = audioRef.current;
      if (!audio) return;
      const target = Math.max(0, Math.min(duration || audio.duration || 0, seconds));
      audio.currentTime = target;
      setCurrentTime(target);
    },
    [duration],
  );

  const skipBy = useCallback(
    (deltaSeconds: number) => {
      seekTo(currentTime + deltaSeconds);
    },
    [currentTime, seekTo],
  );

  const goToChapter = useCallback(
    async (index: number) => {
      if (!activeBook || index < 0 || index >= chapters.length) return;
      const ch = chapters[index];
      if (!ch.audioReady) {
        setAudioError('Audio for this chapter is not generated yet.');
        return;
      }
      flushProgressNow();
      setChapterIndex(index);
      await loadChapterSource(activeBook, ch, 0, true);
    },
    [activeBook, chapters, flushProgressNow, loadChapterSource],
  );

  const setPlaybackSpeed = useCallback((speed: number) => {
    const clamped = Math.max(0.5, Math.min(2.5, speed));
    setSpeedState(clamped);
    if (audioRef.current) {
      audioRef.current.playbackRate = clamped;
    }
  }, []);

  const setNarrationVolume = useCallback((vol: number) => {
    const clamped = Math.max(0, Math.min(1, vol));
    setNarrationVolState(clamped);
    if (audioRef.current) {
      audioRef.current.volume = clamped;
    }
  }, []);

  const setAmbienceEnabled = useCallback((enabled: boolean) => {
    setAmbienceEnabledState(enabled);
  }, []);

  const setAmbienceVolume = useCallback((vol: number) => {
    const clamped = Math.max(0, Math.min(1, vol));
    setAmbienceVolState(clamped);
    ambienceEngine.setVolume(clamped);
  }, []);

  const setAmbiencePreset = useCallback((preset: AmbiencePreset) => {
    setAmbiencePresetState(preset);
    if (preset !== 'none') setAmbienceEnabledState(true);
    if (activeBook && activeBook.audioMode === 'immersive') {
      setActiveBook((prev) => (prev ? { ...prev, ambiencePreset: preset } : prev));
      updateBookAudioConfig(activeBook.id, { ambiencePreset: preset }).catch(() => undefined);
    }
  }, [activeBook]);

  const setCustomAmbience = useCallback(
    (id: string, name: string, directUrl?: string) => {
      setCustomAmbienceId(id);
      setCustomAmbienceName(name);
      if (directUrl) {
        customAmbienceUrlRef.current = { id, url: directUrl };
      }
      setAmbiencePresetState('custom');
      setAmbienceEnabledState(true);
      if (activeBook && activeBook.audioMode === 'immersive') {
        setActiveBook((prev) =>
          prev
            ? { ...prev, ambiencePreset: 'custom', customAmbienceId: id, customAmbienceName: name }
            : prev,
        );
        updateBookAudioConfig(activeBook.id, {
          ambiencePreset: 'custom',
          customAmbienceId: id,
          customAmbienceName: name,
        }).catch(() => undefined);
      }
    },
    [activeBook],
  );

  const setSleepTimer = useCallback((minutes: number | 'chapter' | null) => {
    if (minutes === null) {
      setSleepRemainingSec(null);
      setSleepEndOfChapter(false);
    } else if (minutes === 'chapter') {
      setSleepRemainingSec(null);
      setSleepEndOfChapter(true);
    } else {
      setSleepEndOfChapter(false);
      setSleepRemainingSec(minutes * 60);
    }
  }, []);

  const closePlayer = useCallback(() => {
    flushProgressNow();
    audioRef.current?.pause();
    ambienceEngine.stop();
    setActiveBook(null);
    setChapters([]);
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setAudioError('');
    setSleepRemainingSec(null);
    setSleepEndOfChapter(false);
  }, [flushProgressNow]);

  const updateActiveBookMeta = useCallback((partial: Partial<BookRecord>) => {
    setActiveBook((prev) => (prev ? { ...prev, ...partial } : prev));
  }, []);

  return (
    <PlayerContext.Provider
      value={{
        activeBook,
        chapters,
        chapterIndex,
        currentChapter,
        isPlaying,
        isLoadingAudio,
        audioError,
        currentTime,
        duration,
        playbackSpeed,
        narrationVolume,
        ambienceEnabled,
        ambienceVolume,
        ambiencePreset,
        customAmbienceId,
        customAmbienceName,
        sleepRemainingSec,
        sleepEndOfChapter,
        loadAndPlay,
        togglePlayPause,
        seekTo,
        skipBy,
        goToChapter,
        setPlaybackSpeed,
        setNarrationVolume,
        setAmbienceEnabled,
        setAmbienceVolume,
        setAmbiencePreset,
        setCustomAmbience,
        setSleepTimer,
        closePlayer,
        flushProgressNow,
        updateActiveBookMeta,
      }}
    >
      {children}
    </PlayerContext.Provider>
  );
};

export function usePlayer(): PlayerContextValue {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error('usePlayer must be used inside PlayerProvider');
  return ctx;
}
