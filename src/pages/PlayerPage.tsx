import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  RotateCcw,
  RotateCw,
  Moon,
  ListMusic,
  Bookmark,
  Volume2,
  Music2,
  X,
  Trash2,
  Loader2,
  Heart,
  CheckCircle2,
  Edit3,
  Check,
  Upload,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { usePlayer } from '../contexts/PlayerContext';
import {
  createBookmark,
  deleteBookmark,
  listBookBookmarks,
  updateBookmarkNote,
} from '../services/libraryService';
import {
  listCustomAmbienceSounds,
  uploadCustomAmbienceSound,
} from '../services/api';
import { BookCover } from '../components/BookCover';
import {
  AMBIENCE_LABELS,
  formatDuration,
  type AmbiencePreset,
  type BookmarkRecord,
  type CustomAmbienceItem,
} from '../types/audiory';

interface PlayerPageProps {
  onMinimize: () => void;
  onToggleLike: () => void;
}

const SPEED_OPTIONS = [0.75, 1.0, 1.25, 1.5, 1.75, 2.0];

export const PlayerPage: React.FC<PlayerPageProps> = ({ onMinimize, onToggleLike }) => {
  const { user } = useAuth();
  const {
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
    sleepRemainingSec,
    sleepEndOfChapter,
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
    flushProgressNow,
  } = usePlayer();

  const [panel, setPanel] = useState<'none' | 'chapters' | 'sleep' | 'mix' | 'bookmarks'>('none');
  const [bookmarks, setBookmarks] = useState<BookmarkRecord[]>([]);
  const [noteInput, setNoteInput] = useState('');
  const [editingBmId, setEditingBmId] = useState<string | null>(null);
  const [editingBmNote, setEditingBmNote] = useState('');

  const [customSounds, setCustomSounds] = useState<CustomAmbienceItem[]>([]);
  const [uploadingAmbience, setUploadingAmbience] = useState(false);
  const [ambienceError, setAmbienceError] = useState('');
  const ambienceInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!user || !activeBook) return;
    listBookBookmarks(user.uid, activeBook.id)
      .then(setBookmarks)
      .catch(() => undefined);
    if (activeBook.audioMode === 'immersive') {
      listCustomAmbienceSounds().then(setCustomSounds).catch(() => undefined);
    }
  }, [user, activeBook]);

  if (!activeBook) {
    return (
      <div className="max-w-lg mx-auto py-20 text-center">
        <p className="text-sm text-[#6F675E] dark:text-[#A89F95] mb-4">No audiobook is currently playing.</p>
        <button
          onClick={onMinimize}
          className="px-6 py-3 rounded-2xl bg-[#DC624C] text-white text-sm font-semibold cursor-pointer"
        >
          Back to library
        </button>
      </div>
    );
  }

  const remaining = Math.max(0, duration - currentTime);
  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const hasChapters = Boolean(activeBook.hasChapters && chapters.length > 1);
  const isTimerActive = sleepEndOfChapter || sleepRemainingSec !== null;

  const cycleSpeed = () => {
    const idx = SPEED_OPTIONS.indexOf(playbackSpeed);
    const next = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
    setPlaybackSpeed(next);
  };

  const handleMinimize = () => {
    flushProgressNow();
    onMinimize();
  };

  const handleAddBookmark = async () => {
    if (!user || !currentChapter) return;
    const note = noteInput.trim() || `Saved at ${formatDuration(currentTime)}`;
    await createBookmark({
      ownerId: user.uid,
      bookId: activeBook.id,
      chapterId: currentChapter.id,
      chapterIndex,
      chapterTitle: currentChapter.title,
      positionSec: currentTime,
      note,
    });
    setNoteInput('');
    const list = await listBookBookmarks(user.uid, activeBook.id);
    setBookmarks(list);
  };

  const handleSaveBookmarkNote = async (bmId: string) => {
    const cleaned = editingBmNote.trim();
    if (!cleaned) return;
    await updateBookmarkNote(activeBook.id, bmId, cleaned);
    setBookmarks((prev) => prev.map((b) => (b.id === bmId ? { ...b, note: cleaned } : b)));
    setEditingBmId(null);
    setEditingBmNote('');
  };

  const handleDeleteBookmark = async (id: string) => {
    await deleteBookmark(activeBook.id, id);
    setBookmarks((prev) => prev.filter((b) => b.id !== id));
  };

  const sleepLabel = sleepEndOfChapter
    ? 'Ch end'
    : sleepRemainingSec !== null
    ? formatDuration(sleepRemainingSec)
    : 'Timer';

  return (
    <div className="max-w-xl mx-auto flex flex-col min-h-[calc(100vh-8rem)] justify-between pb-6">
      {/* Top Bar matching reference screen 3 */}
      <div className="flex items-center justify-between mb-4">
        <button
          onClick={handleMinimize}
          aria-label="Minimize player"
          className="w-11 h-11 rounded-full flex items-center justify-center text-[#1E1B18] dark:text-[#F5F0EA] hover:bg-[#EFE8DE] dark:hover:bg-[#24201C] cursor-pointer"
        >
          <ChevronDown className="w-6 h-6" />
        </button>

        <span className="text-xs font-medium text-[#6F675E] dark:text-[#A89F95]">
          {activeBook.audioMode === 'immersive' ? 'Immersive Narration' : 'Natural Narration'}
        </span>

        <button
          onClick={onToggleLike}
          aria-label="Toggle liked"
          className={`w-11 h-11 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
            activeBook.isLiked
              ? 'text-[#DC624C]'
              : 'text-[#6F675E] dark:text-[#A89F95] hover:bg-[#EFE8DE] dark:hover:bg-[#24201C]'
          }`}
        >
          <Heart className={`w-5 h-5 ${activeBook.isLiked ? 'fill-current' : ''}`} />
        </button>
      </div>

      {/* Large Centered Cover */}
      <div className="flex flex-col items-center text-center my-3 sm:my-5">
        <BookCover
          src={activeBook.coverUrl}
          title={activeBook.title}
          className="w-60 h-72 sm:w-72 sm:h-84"
          roundedClass="rounded-[28px]"
        />

        <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#1E1B18] dark:text-[#F5F0EA] mt-7 leading-tight max-w-md">
          {activeBook.title}
        </h1>
        <p className="text-sm sm:text-base text-[#6F675E] dark:text-[#A89F95] mt-1.5">
          {activeBook.author}
        </p>

        {/* Active Sleep Timer Pill with Quick Cancel */}
        {isTimerActive && (
          <div className="mt-3 inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#FBE9E5] dark:bg-[#35221E] text-[#DC624C] dark:text-[#F07F68] text-xs font-semibold tabular-nums">
            <Moon className="w-3.5 h-3.5" />
            <span>
              Sleep timer: {sleepEndOfChapter ? 'end of chapter' : formatDuration(sleepRemainingSec || 0)}
            </span>
            <button
              onClick={() => setSleepTimer(null)}
              aria-label="Cancel sleep timer"
              className="p-0.5 rounded-full hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        )}
      </div>

      {audioError && (
        <div className="mb-4 p-3 rounded-2xl bg-[#FBE9E5] dark:bg-[#3A221E] text-[#9A3323] dark:text-[#F7A394] text-xs text-center">
          {audioError}
        </div>
      )}

      {/* Utility Pill Bar matching reference screen 3 */}
      <div className="space-y-6">
        <div className="bg-[#EFE7DC] dark:bg-[#24201C] rounded-2xl px-3 py-2 flex items-center justify-between gap-2">
          <button
            onClick={() => setPanel(panel === 'sleep' ? 'none' : 'sleep')}
            className={`flex-1 min-h-[40px] flex items-center justify-center gap-1.5 text-xs font-semibold rounded-xl hover:bg-white/60 dark:hover:bg-[#302A25] transition-colors cursor-pointer tabular-nums ${
              isTimerActive ? 'text-[#DC624C] dark:text-[#F07F68]' : 'text-[#DC624C] dark:text-[#F07F68]'
            }`}
          >
            <Moon className="w-4 h-4" />
            {sleepLabel}
          </button>

          <button
            onClick={cycleSpeed}
            className="flex-1 min-h-[40px] flex items-center justify-center text-xs font-semibold font-mono tabular-nums text-[#DC624C] dark:text-[#F07F68] rounded-xl hover:bg-white/60 dark:hover:bg-[#302A25] transition-colors cursor-pointer"
          >
            {Number.isInteger(playbackSpeed) ? `${playbackSpeed}.0x` : `${playbackSpeed}x`}
          </button>

          <button
            onClick={() => setPanel(panel === 'bookmarks' ? 'none' : 'bookmarks')}
            className={`flex-1 min-h-[40px] flex items-center justify-center gap-1.5 text-xs font-semibold rounded-xl hover:bg-white/60 dark:hover:bg-[#302A25] transition-colors cursor-pointer ${
              panel === 'bookmarks'
                ? 'bg-white/80 dark:bg-[#302A25] text-[#DC624C]'
                : 'text-[#6F675E] dark:text-[#C4BCB2]'
            }`}
            aria-label="Bookmarks"
          >
            <Bookmark className="w-4 h-4" />
          </button>

          {/* Narration Volume for Natural mode; full Sound Mixer for Immersive mode */}
          <button
            onClick={() => setPanel(panel === 'mix' ? 'none' : 'mix')}
            className={`flex-1 min-h-[40px] flex items-center justify-center gap-1.5 text-xs font-semibold rounded-xl hover:bg-white/60 dark:hover:bg-[#302A25] transition-colors cursor-pointer ${
              panel === 'mix'
                ? 'bg-white/80 dark:bg-[#302A25] text-[#DC624C]'
                : 'text-[#6F675E] dark:text-[#C4BCB2]'
            }`}
            aria-label={activeBook.audioMode === 'immersive' ? 'Sound mixer' : 'Volume'}
          >
            {activeBook.audioMode === 'immersive' ? (
              <Music2 className="w-4 h-4" />
            ) : (
              <Volume2 className="w-4 h-4" />
            )}
          </button>

          {hasChapters && (
            <button
              onClick={() => setPanel(panel === 'chapters' ? 'none' : 'chapters')}
              className={`flex-1 min-h-[40px] flex items-center justify-center rounded-xl hover:bg-white/60 dark:hover:bg-[#302A25] transition-colors cursor-pointer ${
                panel === 'chapters'
                  ? 'bg-white/80 dark:bg-[#302A25] text-[#DC624C]'
                  : 'text-[#6F675E] dark:text-[#C4BCB2]'
              }`}
              aria-label="Chapters list"
            >
              <ListMusic className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Scrubber Progress */}
        <div className="space-y-2">
          <div className="relative flex items-center">
            <input
              type="range"
              min={0}
              max={Math.max(1, duration)}
              step={0.5}
              value={currentTime}
              onChange={(e) => seekTo(Number(e.target.value))}
              aria-label="Playback position"
              className="audiory-range w-full h-2 rounded-full"
              style={{
                background: `linear-gradient(to right, #DC624C 0%, #DC624C ${progressPct}%, rgba(160,148,136,0.28) ${progressPct}%, rgba(160,148,136,0.28) 100%)`,
              }}
            />
          </div>

          <div className="flex items-center justify-between text-xs font-mono tabular-nums text-[#6F675E] dark:text-[#A89F95]">
            <span>{formatDuration(currentTime)}</span>
            <span className="font-sans text-xs truncate max-w-[55%] text-center">
              {hasChapters
                ? currentChapter?.title || `Chapter ${chapterIndex + 1}`
                : 'Continuous audiobook'}
            </span>
            <span>-{formatDuration(remaining)}</span>
          </div>
        </div>

        {/* Main Transport Controls matching reference screen 3 */}
        <div className="flex items-center justify-center gap-5 sm:gap-7">
          {hasChapters && (
            <button
              onClick={() => goToChapter(chapterIndex - 1)}
              disabled={chapterIndex <= 0}
              aria-label="Previous chapter"
              className="w-11 h-11 rounded-full flex items-center justify-center text-[#1E1B18] dark:text-[#F5F0EA] disabled:opacity-30 hover:bg-[#EFE8DE] dark:hover:bg-[#24201C] cursor-pointer transition-colors"
            >
              <SkipBack className="w-5 h-5" />
            </button>
          )}

          <button
            onClick={() => skipBy(-15)}
            aria-label="Rewind 15 seconds"
            className="w-12 h-12 rounded-full flex flex-col items-center justify-center text-[#1E1B18] dark:text-[#F5F0EA] hover:bg-[#EFE8DE] dark:hover:bg-[#24201C] cursor-pointer transition-colors"
          >
            <RotateCcw className="w-5 h-5" />
            <span className="text-[9px] font-mono -mt-0.5">15</span>
          </button>

          <button
            onClick={togglePlayPause}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            className="w-18 h-18 rounded-full bg-[#DC624C] hover:bg-[#C8503B] text-white flex items-center justify-center shadow-[0_14px_30px_-8px_rgba(220,98,76,0.65)] transition-transform active:scale-95 cursor-pointer"
          >
            {isLoadingAudio ? (
              <Loader2 className="w-7 h-7 animate-spin" />
            ) : isPlaying ? (
              <Pause className="w-7 h-7 fill-current" />
            ) : (
              <Play className="w-7 h-7 fill-current ml-1" />
            )}
          </button>

          <button
            onClick={() => skipBy(30)}
            aria-label="Forward 30 seconds"
            className="w-12 h-12 rounded-full flex flex-col items-center justify-center text-[#1E1B18] dark:text-[#F5F0EA] hover:bg-[#EFE8DE] dark:hover:bg-[#24201C] cursor-pointer transition-colors"
          >
            <RotateCw className="w-5 h-5" />
            <span className="text-[9px] font-mono -mt-0.5">30</span>
          </button>

          {hasChapters && (
            <button
              onClick={() => goToChapter(chapterIndex + 1)}
              disabled={chapterIndex >= chapters.length - 1}
              aria-label="Next chapter"
              className="w-11 h-11 rounded-full flex items-center justify-center text-[#1E1B18] dark:text-[#F5F0EA] disabled:opacity-30 hover:bg-[#EFE8DE] dark:hover:bg-[#24201C] cursor-pointer transition-colors"
            >
              <SkipForward className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Inline Expandable Utility Panels */}
        {panel !== 'none' && (
          <div className="bg-white dark:bg-[#1E1B18] rounded-3xl p-5 shadow-[0_14px_36px_-18px_rgba(30,27,24,0.2)] space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#1E1B18] dark:text-[#F5F0EA]">
                {panel === 'chapters' && 'Chapters'}
                {panel === 'sleep' && 'Sleep Timer'}
                {panel === 'mix' &&
                  (activeBook.audioMode === 'immersive' ? 'Immersive Sound Mixer' : 'Narration Volume')}
                {panel === 'bookmarks' && 'Bookmarks'}
              </h3>
              <button onClick={() => setPanel('none')} className="p-1 text-[#6F675E] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            {panel === 'chapters' && hasChapters && (
              <div className="max-h-56 overflow-y-auto divide-y divide-[#EFE7DC] dark:divide-[#2A2520]">
                {chapters.map((ch) => {
                  const isCompleted = ch.index < chapterIndex || activeBook.isFinished;
                  const isCurrent = ch.index === chapterIndex;
                  return (
                    <button
                      key={ch.id}
                      disabled={!ch.audioReady}
                      onClick={() => {
                        goToChapter(ch.index);
                        setPanel('none');
                      }}
                      className={`w-full py-3 flex items-center justify-between text-left gap-3 cursor-pointer disabled:opacity-40 ${
                        isCurrent ? 'text-[#DC624C] dark:text-[#F07F68]' : ''
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        {isCompleted ? (
                          <CheckCircle2 className="w-4 h-4 text-[#2F7A4A] shrink-0" />
                        ) : (
                          <span className="w-4 text-center text-[11px] font-mono text-[#8E857B] shrink-0">
                            {ch.index + 1}
                          </span>
                        )}
                        <span className="text-sm truncate">{ch.title}</span>
                      </span>
                      <span className="text-xs font-mono tabular-nums text-[#6F675E] shrink-0">
                        {ch.audioReady
                          ? formatDuration(ch.actualDurationSec || ch.estimatedDurationSec)
                          : 'Not ready'}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {panel === 'sleep' && (
              <div className="grid grid-cols-4 gap-2">
                {(
                  [
                    { label: 'Off', val: null },
                    { label: '5 min', val: 5 },
                    { label: '10 min', val: 10 },
                    { label: '15 min', val: 15 },
                    { label: '30 min', val: 30 },
                    { label: '45 min', val: 45 },
                    { label: '60 min', val: 60 },
                    ...(hasChapters ? [{ label: 'End ch.', val: 'chapter' as const }] : []),
                  ] as ReadonlyArray<{ label: string; val: number | 'chapter' | null }>
                ).map((opt) => (
                  <button
                    key={opt.label}
                    onClick={() => {
                      setSleepTimer(opt.val);
                      setPanel('none');
                    }}
                    className="py-2.5 rounded-xl bg-[#FAF6F1] dark:bg-[#2A2520] text-xs font-semibold hover:bg-[#FBE9E5] hover:text-[#DC624C] cursor-pointer transition-colors"
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            {panel === 'mix' && (
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs text-[#6F675E] dark:text-[#A89F95]">
                    <span className="inline-flex items-center gap-1.5">
                      <Volume2 className="w-3.5 h-3.5" /> Narration volume
                    </span>
                    <span className="font-mono tabular-nums">{Math.round(narrationVolume * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={narrationVolume}
                    onChange={(e) => setNarrationVolume(Number(e.target.value))}
                    className="audiory-range w-full h-1.5 rounded-full bg-[#EFE7DC] dark:bg-[#322C26]"
                  />
                </div>

                {/* Background ambience controls strictly hidden in Natural mode */}
                {activeBook.audioMode === 'immersive' && (
                  <>
                    <label className="flex items-center justify-between text-sm pt-2 border-t border-[#EFE7DC] dark:border-[#2A2520]">
                      <span>Background atmosphere</span>
                      <input
                        type="checkbox"
                        checked={ambienceEnabled}
                        onChange={(e) => setAmbienceEnabled(e.target.checked)}
                        className="accent-[#DC624C] w-4 h-4"
                      />
                    </label>

                    <div className="space-y-1.5">
                      <div className="flex justify-between text-xs text-[#6F675E] dark:text-[#A89F95]">
                        <span className="inline-flex items-center gap-1.5">
                          <Music2 className="w-3.5 h-3.5" /> Atmosphere volume
                        </span>
                        <span className="font-mono tabular-nums">{Math.round(ambienceVolume * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.02}
                        value={ambienceVolume}
                        onChange={(e) => setAmbienceVolume(Number(e.target.value))}
                        className="audiory-range w-full h-1.5 rounded-full bg-[#EFE7DC] dark:bg-[#322C26]"
                      />
                    </div>

                    <select
                      value={ambiencePreset === 'custom' && customAmbienceId ? `custom:${customAmbienceId}` : ambiencePreset}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val.startsWith('custom:')) {
                          const id = val.slice(7);
                          const item = customSounds.find((s) => s.id === id);
                          if (item) setCustomAmbience(item.id, item.name);
                        } else {
                          setAmbiencePreset(val as AmbiencePreset);
                        }
                      }}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF6F1] dark:bg-[#2A2520] text-xs font-medium border border-[#E7DFD5] dark:border-[#342E28]"
                    >
                      <optgroup label="Built-in atmospheres">
                        {(
                          ['warm-library', 'soft-rain', 'deep-focus', 'dusk-breeze', 'coastal-waves'] as AmbiencePreset[]
                        ).map((preset) => (
                          <option key={preset} value={preset}>
                            {AMBIENCE_LABELS[preset].label}
                          </option>
                        ))}
                      </optgroup>
                      {customSounds.length > 0 && (
                        <optgroup label="Your uploaded sounds">
                          {customSounds.map((s) => (
                            <option key={s.id} value={`custom:${s.id}`}>
                              {s.name}
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <input
                        ref={ambienceInputRef}
                        type="file"
                        accept="audio/mpeg,audio/wav,audio/ogg,audio/mp4,.mp3,.wav,.ogg,.m4a"
                        className="hidden"
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          e.target.value = '';
                          if (!f) return;
                          setAmbienceError('');
                          if (f.size > 15 * 1024 * 1024) {
                            setAmbienceError('Sound file must be 15 MB or smaller.');
                            return;
                          }
                          setUploadingAmbience(true);
                          try {
                            const { item, url } = await uploadCustomAmbienceSound(f);
                            setCustomSounds((prev) => [item, ...prev.filter((s) => s.id !== item.id)]);
                            setCustomAmbience(item.id, item.name, url);
                          } catch (err) {
                            setAmbienceError(err instanceof Error ? err.message : 'Upload failed.');
                          } finally {
                            setUploadingAmbience(false);
                          }
                        }}
                      />
                      <span className="text-[11px] text-[#8E857B]">
                        Upload your own MP3, WAV, M4A, or OGG
                      </span>
                      <button
                        type="button"
                        disabled={uploadingAmbience}
                        onClick={() => ambienceInputRef.current?.click()}
                        className="px-3 py-1.5 rounded-xl bg-[#FAF6F1] dark:bg-[#2A2520] border border-[#E7DFD5] dark:border-[#342E28] text-[11px] font-semibold inline-flex items-center gap-1.5 hover:text-[#DC624C] shrink-0 cursor-pointer disabled:opacity-60"
                      >
                        {uploadingAmbience ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Upload className="w-3 h-3 text-[#DC624C]" />
                        )}
                        {uploadingAmbience ? 'Uploading...' : 'Upload sound'}
                      </button>
                    </div>
                    {ambienceError && (
                      <p className="text-[11px] text-[#B43726] dark:text-[#F7A394]">{ambienceError}</p>
                    )}
                  </>
                )}
              </div>
            )}

            {panel === 'bookmarks' && (
              <div className="space-y-3">
                <div className="flex gap-2">
                  <input
                    value={noteInput}
                    onChange={(e) => setNoteInput(e.target.value)}
                    placeholder={`Bookmark at ${formatDuration(currentTime)}`}
                    className="flex-1 px-3.5 py-2 rounded-xl bg-[#FAF6F1] dark:bg-[#2A2520] text-xs border border-[#E7DFD5] dark:border-[#342E28]"
                  />
                  <button
                    onClick={handleAddBookmark}
                    className="px-4 py-2 rounded-xl bg-[#DC624C] text-white text-xs font-semibold cursor-pointer"
                  >
                    Save
                  </button>
                </div>

                {bookmarks.length === 0 ? (
                  <p className="text-xs text-[#6F675E] text-center py-2">No bookmarks saved yet.</p>
                ) : (
                  <div className="max-h-48 overflow-y-auto divide-y divide-[#EFE7DC] dark:divide-[#2A2520]">
                    {bookmarks.map((bm) => (
                      <div key={bm.id} className="py-2.5 flex items-center justify-between gap-2">
                        {editingBmId === bm.id ? (
                          <div className="flex-1 flex items-center gap-1.5">
                            <input
                              value={editingBmNote}
                              onChange={(e) => setEditingBmNote(e.target.value)}
                              className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#FAF6F1] dark:bg-[#2A2520] text-xs border border-[#E7DFD5] dark:border-[#342E28]"
                              autoFocus
                            />
                            <button
                              onClick={() => handleSaveBookmarkNote(bm.id)}
                              className="p-1.5 text-[#DC624C] cursor-pointer"
                              aria-label="Save note"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => setEditingBmId(null)}
                              className="p-1.5 text-[#6F675E] cursor-pointer"
                              aria-label="Cancel edit"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <>
                            <button
                              onClick={() => {
                                if (bm.chapterIndex !== chapterIndex) {
                                  goToChapter(bm.chapterIndex).then(() => seekTo(bm.positionSec));
                                } else {
                                  seekTo(bm.positionSec);
                                }
                                setPanel('none');
                              }}
                              className="text-left min-w-0 flex-1 cursor-pointer"
                            >
                              <p className="text-xs font-medium truncate">{bm.note}</p>
                              <p className="text-[11px] text-[#6F675E] tabular-nums">
                                {hasChapters ? `${bm.chapterTitle} · ` : ''}
                                {formatDuration(bm.positionSec)}
                              </p>
                            </button>
                            <div className="flex items-center gap-0.5 shrink-0">
                              <button
                                onClick={() => {
                                  setEditingBmId(bm.id);
                                  setEditingBmNote(bm.note);
                                }}
                                aria-label="Edit bookmark"
                                className="p-1.5 text-[#8E857B] hover:text-[#1E1B18] dark:hover:text-[#F5F0EA] cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => handleDeleteBookmark(bm.id)}
                                aria-label="Delete bookmark"
                                className="p-1.5 text-[#8E857B] hover:text-[#B43726] cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
