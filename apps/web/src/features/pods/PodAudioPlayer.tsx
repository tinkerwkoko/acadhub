import { useEffect, useRef, useState } from 'react';
import { Loader2, Mic, Pause, Play, RefreshCw } from 'lucide-react';
import { apiClient, type PodMessageAttachmentItem } from '../../lib/apiClient';
import { formatApiErrorForUi } from '../onboarding/onboardingController';
import { formatVoiceDuration } from './podMessagingController';

interface PodAudioPlayerProps {
  podId: string;
  attachment: PodMessageAttachmentItem;
  isMine: boolean;
  activeAudioId: string | null;
  onActivate: (attachmentId: string | null) => void;
}

/**
 * Compact AcadHub-styled voice note player backed strictly by authenticated
 * membership-checked `/api/v1/pods/:podId/messages/media/:attachmentId/stream`.
 * Never auto-plays received audio and coordinates playback so only one voice
 * note plays at a time.
 */
export function PodAudioPlayer({
  podId,
  attachment,
  isMine,
  activeAudioId,
  onActivate
}: PodAudioPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState<number>(attachment.durationSec ?? 0);

  // Revoke Blob object URL on unmount or attachment change
  useEffect(() => {
    return () => {
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [objectUrl]);

  // Pause automatically when another voice note becomes active
  useEffect(() => {
    if (activeAudioId !== attachment.id && isPlaying) {
      audioRef.current?.pause();
      setIsPlaying(false);
    }
  }, [activeAudioId, attachment.id, isPlaying]);

  const loadAudioBlob = async (): Promise<string | null> => {
    if (objectUrl) return objectUrl;
    setLoading(true);
    setError(null);
    try {
      const response = await apiClient.fetchPodMessageMediaResponse(podId, attachment.id);
      const blob = await response.blob();
      const nextUrl = URL.createObjectURL(blob);
      setObjectUrl(nextUrl);
      return nextUrl;
    } catch (err) {
      setError(formatApiErrorForUi(err).error);
      return null;
    } finally {
      setLoading(false);
    }
  };

  const handleTogglePlay = async () => {
    if (loading) return;
    const audio = audioRef.current;
    if (!audio) return;

    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
      if (activeAudioId === attachment.id) {
        onActivate(null);
      }
      return;
    }

    let url = objectUrl;
    if (!url) {
      url = await loadAudioBlob();
      if (!url) return;
      audio.src = url;
    }

    try {
      onActivate(attachment.id);
      await audio.play();
      setIsPlaying(true);
    } catch {
      setIsPlaying(false);
      setError('Unable to play this voice note on your browser. Tap retry to try again.');
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextTime = Number(e.target.value);
    if (!Number.isFinite(nextTime) || !audioRef.current) return;
    audioRef.current.currentTime = nextTime;
    setCurrentTime(nextTime);
  };

  const totalDuration = duration > 0 ? duration : (attachment.durationSec ?? 1);
  const progressPercent = Math.min(100, Math.max(0, (currentTime / Math.max(1, totalDuration)) * 100));

  return (
    <div
      className={`rounded-2xl px-3 py-2.5 flex flex-col gap-1.5 min-w-[200px] max-w-full ${
        isMine ? 'bg-white/14 text-white' : 'bg-body border border-divider/60 text-ink'
      }`}
    >
      <audio
        ref={audioRef}
        preload="none"
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) {
            setDuration(d);
          }
        }}
        onTimeUpdate={(e) => {
          setCurrentTime(e.currentTarget.currentTime);
        }}
        onEnded={() => {
          setIsPlaying(false);
          setCurrentTime(0);
          if (activeAudioId === attachment.id) {
            onActivate(null);
          }
        }}
        onError={() => {
          setIsPlaying(false);
          setError('Unable to load voice note audio.');
        }}
      />

      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={() => void handleTogglePlay()}
          disabled={loading}
          aria-label={isPlaying ? 'Pause voice note' : 'Play voice note'}
          className={`w-9 h-9 rounded-full inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:opacity-60 ${
            isMine
              ? 'bg-white text-wine hover:bg-oatSoft'
              : 'bg-wine text-white hover:bg-wineHover'
          }`}
        >
          {loading ? (
            <Loader2 size={15} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
          ) : isPlaying ? (
            <Pause size={15} aria-hidden="true" />
          ) : (
            <Play size={15} className="translate-x-[1px]" aria-hidden="true" />
          )}
        </button>

        <div className="flex-1 min-w-0 space-y-1">
          <div className="relative h-2 flex items-center">
            <div
              className={`w-full h-1.5 rounded-full overflow-hidden ${
                isMine ? 'bg-white/25' : 'bg-divider/80'
              }`}
            >
              <div
                className={`h-full rounded-full transition-[width] duration-100 motion-reduce:transition-none ${
                  isMine ? 'bg-white' : 'bg-wine'
                }`}
                style={{ width: `${progressPercent}%` }}
              />
            </div>
            <input
              type="range"
              min={0}
              max={Math.max(1, totalDuration)}
              step={0.1}
              value={Math.min(currentTime, Math.max(1, totalDuration))}
              onChange={handleSeek}
              disabled={!objectUrl}
              aria-label="Seek voice note playback"
              className="absolute inset-0 w-full opacity-0 cursor-pointer disabled:cursor-default"
            />
          </div>

          <div
            className={`flex items-center justify-between gap-2 text-[10px] font-mono ${
              isMine ? 'text-white/80' : 'text-stoneWarm'
            }`}
          >
            <span className="inline-flex items-center gap-1">
              <Mic size={10} aria-hidden="true" />
              <span>
                {isPlaying || currentTime > 0
                  ? `${formatVoiceDuration(currentTime)} / ${formatVoiceDuration(totalDuration)}`
                  : formatVoiceDuration(totalDuration)}
              </span>
            </span>
            <span>Voice note</span>
          </div>
        </div>
      </div>

      {error ? (
        <div
          role="alert"
          className={`flex items-center justify-between gap-2 text-[11px] pt-1 ${
            isMine ? 'text-white/95' : 'text-wine'
          }`}
        >
          <span className="truncate">{error}</span>
          <button
            type="button"
            onClick={() => {
              setError(null);
              if (objectUrl) {
                URL.revokeObjectURL(objectUrl);
                setObjectUrl(null);
              }
              void handleTogglePlay();
            }}
            className="inline-flex items-center gap-1 font-semibold underline shrink-0 cursor-pointer"
          >
            <RefreshCw size={10} aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}
