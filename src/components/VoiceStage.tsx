import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Camera,
  ChevronDown,
  ChevronUp,
  Keyboard,
  Loader2,
  Mic,
  Pause,
  Play,
  RotateCcw,
  Send,
  Square,
  Volume2,
  X,
} from "lucide-react";
import { DIALECT_OPTIONS, VOICE_OPTIONS } from "../data/trades";
import type {
  DialectId,
  DiagnosticStep,
  TradeDefinition,
  VoiceAssistResult,
  VoiceOptionId,
} from "../types";
import {
  base64ToObjectUrl,
  blobToBase64,
  compressImageFile,
  encodeMonoWav16k,
  UnlockedVoicePlayer,
} from "../utils/audio";
import { StepIcon } from "./StepIcon";

interface VoiceStageProps {
  trade: TradeDefinition;
  dialect: DialectId;
  onDialectChange: (d: DialectId) => void;
  voiceName: VoiceOptionId;
  onVoiceChange: (v: VoiceOptionId) => void;
  isProcessing: boolean;
  errorMessage: string | null;
  currentResult: VoiceAssistResult | null;
  voicePlayer: UnlockedVoicePlayer;
  onSubmitVoice: (payload: {
    audioBase64?: string;
    audioMimeType?: string;
    textPrompt?: string;
    imageBase64?: string;
    imageMimeType?: string;
    photoPreviewUrl?: string | null;
  }) => Promise<void>;
  onDismissError: () => void;
  onOpenLiveCall: () => void;
}

export function VoiceStage({
  trade,
  dialect,
  onDialectChange,
  voiceName,
  onVoiceChange,
  isProcessing,
  errorMessage,
  currentResult,
  voicePlayer,
  onSubmitVoice,
  onDismissError,
}: VoiceStageProps) {
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [micError, setMicError] = useState<string | null>(null);
  const [bars, setBars] = useState<number[]>(() => Array(14).fill(18));

  const [photoBase64, setPhotoBase64] = useState<string | null>(null);
  const [photoMimeType, setPhotoMimeType] = useState<string>("image/jpeg");
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);

  const [showTextBox, setShowTextBox] = useState(false);
  const [typedPidgin, setTypedPidgin] = useState("");
  const [showTranscript, setShowTranscript] = useState(false);

  // Audio playback state
  const [isPlayingMain, setIsPlayingMain] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<0.85 | 1>(1);
  const [audioProgress, setAudioProgress] = useState(0);
  const [activeStepIndex, setActiveStepIndex] = useState<number | null>(null);
  const [loadingStepIndex, setLoadingStepIndex] = useState<number | null>(null);
  const [loadingGuideAudio, setLoadingGuideAudio] = useState(false);
  const [playingGuideAudio, setPlayingGuideAudio] = useState(false);
  const [retryingMainAudio, setRetryingMainAudio] = useState(false);

  // WAV PCM mic capture refs (universal across Chrome, Safari, mobile, iframes)
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recordCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const pcmChunksRef = useRef<Float32Array[]>([]);
  const sampleRateRef = useRef<number>(48000);
  const animFrameRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);

  // Track what the shared UnlockedVoicePlayer is currently playing
  const playerModeRef = useRef<"main" | "step" | "guide">("main");
  const mainAudioUrlRef = useRef<string | null>(null);
  const stepAudioCacheRef = useRef<Map<string, string>>(new Map());
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const stopAllAudio = () => {
    voicePlayer.pause();
    setIsPlayingMain(false);
    setActiveStepIndex(null);
    setPlayingGuideAudio(false);
  };

  // Wire shared audio element events
  useEffect(() => {
    const el = voicePlayer.element;

    const handleTimeUpdate = () => {
      if (playerModeRef.current === "main" && el.duration && Number.isFinite(el.duration)) {
        setAudioProgress(Math.min(100, (el.currentTime / el.duration) * 100));
      }
    };
    const handlePlay = () => {
      setAutoplayBlocked(false);
      if (playerModeRef.current === "main") {
        setIsPlayingMain(true);
      }
    };
    const handlePause = () => {
      if (playerModeRef.current === "main") {
        setIsPlayingMain(false);
      } else if (playerModeRef.current === "guide") {
        setPlayingGuideAudio(false);
      } else if (playerModeRef.current === "step") {
        setActiveStepIndex(null);
      }
    };
    const handleEnded = () => {
      if (playerModeRef.current === "main") {
        setIsPlayingMain(false);
        setAudioProgress(100);
      } else if (playerModeRef.current === "guide") {
        setPlayingGuideAudio(false);
      } else if (playerModeRef.current === "step") {
        setActiveStepIndex(null);
      }
    };

    el.addEventListener("timeupdate", handleTimeUpdate);
    el.addEventListener("play", handlePlay);
    el.addEventListener("pause", handlePause);
    el.addEventListener("ended", handleEnded);

    return () => {
      el.removeEventListener("timeupdate", handleTimeUpdate);
      el.removeEventListener("play", handlePlay);
      el.removeEventListener("pause", handlePause);
      el.removeEventListener("ended", handleEnded);
    };
  }, [voicePlayer]);

  // Auto-load & play new main Audio Pidgin reply when currentResult arrives
  useEffect(() => {
    stopAllAudio();
    setAudioProgress(0);
    setAutoplayBlocked(false);
    setShowTranscript(false);

    if (mainAudioUrlRef.current) {
      URL.revokeObjectURL(mainAudioUrlRef.current);
      mainAudioUrlRef.current = null;
    }

    if (!currentResult?.audioBase64) {
      return;
    }

    const url = base64ToObjectUrl(
      currentResult.audioBase64,
      currentResult.audioMimeType || "audio/wav"
    );
    mainAudioUrlRef.current = url;
    playerModeRef.current = "main";
    voicePlayer.loadObjectUrl(url, false, playbackSpeed);

    voicePlayer.play(playbackSpeed).then((started) => {
      if (!started) {
        setIsPlayingMain(false);
        setAutoplayBlocked(true);
      } else {
        setIsPlayingMain(true);
        setAutoplayBlocked(false);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentResult?.id, currentResult?.audioBase64]);

  // Keep playback rate synced
  useEffect(() => {
    voicePlayer.element.playbackRate = playbackSpeed;
  }, [playbackSpeed, voicePlayer]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      voicePlayer.pause();
      if (mainAudioUrlRef.current) {
        URL.revokeObjectURL(mainAudioUrlRef.current);
      }
      for (const cachedUrl of stepAudioCacheRef.current.values()) {
        URL.revokeObjectURL(cachedUrl);
      }
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      if (timerRef.current) window.clearInterval(timerRef.current);
      processorRef.current?.disconnect();
      mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
      recordCtxRef.current?.close().catch(() => {});
    };
  }, [voicePlayer]);

  const cleanupRecordingNodes = () => {
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (processorRef.current) {
      processorRef.current.onaudioprocess = null;
      processorRef.current.disconnect();
      processorRef.current = null;
    }
    mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    mediaStreamRef.current = null;
    recordCtxRef.current?.close().catch(() => {});
    recordCtxRef.current = null;
    setBars(Array(14).fill(18));
  };

  const startRecording = async () => {
    voicePlayer.unlock();
    setMicError(null);
    onDismissError();
    stopAllAudio();

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      mediaStreamRef.current = stream;

      const audioCtx = new AudioContext();
      if (audioCtx.state === "suspended") {
        await audioCtx.resume();
      }
      recordCtxRef.current = audioCtx;
      sampleRateRef.current = audioCtx.sampleRate;
      pcmChunksRef.current = [];

      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 64;

      // Capture raw PCM Float32 frames so we encode clean 16kHz RIFF WAV
      const processor = audioCtx.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;

      // Route through a silent gain node so mic never feeds back through speakers
      const muteGain = audioCtx.createGain();
      muteGain.gain.value = 0;

      source.connect(analyser);
      source.connect(processor);
      processor.connect(muteGain);
      muteGain.connect(audioCtx.destination);

      processor.onaudioprocess = (ev) => {
        const input = ev.inputBuffer.getChannelData(0);
        pcmChunksRef.current.push(new Float32Array(input));
      };

      const dataArray = new Uint8Array(analyser.frequencyBinCount);
      const updateBars = () => {
        analyser.getByteFrequencyData(dataArray);
        const nextBars: number[] = [];
        for (let i = 0; i < 14; i++) {
          const val = dataArray[i + 1] || 0;
          nextBars.push(Math.max(16, Math.min(100, Math.round((val / 255) * 100))));
        }
        setBars(nextBars);
        animFrameRef.current = requestAnimationFrame(updateBars);
      };
      updateBars();

      setIsRecording(true);
      setRecordingSeconds(0);
      timerRef.current = window.setInterval(() => {
        setRecordingSeconds((s) => s + 1);
      }, 1000);
    } catch {
      cleanupRecordingNodes();
      setMicError(
        "Microphone permission needed. Allow mic access in your browser, or tap a common fault on the right."
      );
    }
  };

  const stopRecordingAndSend = async () => {
    voicePlayer.unlock();
    setIsRecording(false);

    const capturedChunks = pcmChunksRef.current;
    const captureRate = sampleRateRef.current;
    pcmChunksRef.current = [];
    cleanupRecordingNodes();

    let totalSamples = 0;
    for (const c of capturedChunks) totalSamples += c.length;
    const durationSec = totalSamples / Math.max(1, captureRate);

    if (durationSec < 0.4) {
      setMicError("Voice note too short. Tap green mic, talk clearly, then tap Send.");
      return;
    }

    try {
      const wavBlob = encodeMonoWav16k(capturedChunks, captureRate);
      const audioBase64 = await blobToBase64(wavBlob);

      const attachedPhotoBase64 = photoBase64 ?? undefined;
      const attachedPhotoMime = photoBase64 ? photoMimeType : undefined;
      const attachedPreview = photoPreviewUrl;

      setPhotoBase64(null);
      setPhotoPreviewUrl(null);

      await onSubmitVoice({
        audioBase64,
        audioMimeType: "audio/wav",
        imageBase64: attachedPhotoBase64,
        imageMimeType: attachedPhotoMime,
        photoPreviewUrl: attachedPreview,
      });
    } catch (err) {
      setMicError(
        err instanceof Error ? err.message : "Could not process your recording."
      );
    }
  };

  const handleToggleMic = () => {
    if (isProcessing) return;
    if (isRecording) {
      stopRecordingAndSend();
    } else {
      startRecording();
    }
  };

  const handlePhotoSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const compressed = await compressImageFile(file);
      setPhotoBase64(compressed.base64);
      setPhotoMimeType(compressed.mimeType);
      setPhotoPreviewUrl(compressed.previewUrl);
      setMicError(null);
    } catch (err) {
      setMicError(err instanceof Error ? err.message : "Could not attach photo.");
    }
  };

  const handleTextSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!typedPidgin.trim() || isProcessing) return;
    voicePlayer.unlock();
    stopAllAudio();

    const promptToSend = typedPidgin.trim();
    const attachedPhotoBase64 = photoBase64 ?? undefined;
    const attachedPhotoMime = photoBase64 ? photoMimeType : undefined;
    const attachedPreview = photoPreviewUrl;

    setTypedPidgin("");
    setPhotoBase64(null);
    setPhotoPreviewUrl(null);

    await onSubmitVoice({
      textPrompt: promptToSend,
      imageBase64: attachedPhotoBase64,
      imageMimeType: attachedPhotoMime,
      photoPreviewUrl: attachedPreview,
    });
  };

  const toggleMainPlayback = async () => {
    voicePlayer.unlock();
    if (!mainAudioUrlRef.current) return;

    if (playerModeRef.current !== "main") {
      setActiveStepIndex(null);
      setPlayingGuideAudio(false);
      playerModeRef.current = "main";
      voicePlayer.loadObjectUrl(mainAudioUrlRef.current, false, playbackSpeed);
      await voicePlayer.play(playbackSpeed);
      return;
    }

    if (isPlayingMain) {
      voicePlayer.pause();
    } else {
      if (voicePlayer.element.ended) {
        voicePlayer.element.currentTime = 0;
      }
      await voicePlayer.play(playbackSpeed);
    }
  };

  const replayMainAudio = async () => {
    voicePlayer.unlock();
    if (!mainAudioUrlRef.current) return;
    setActiveStepIndex(null);
    setPlayingGuideAudio(false);

    if (playerModeRef.current !== "main") {
      playerModeRef.current = "main";
      voicePlayer.loadObjectUrl(mainAudioUrlRef.current, false, playbackSpeed);
    } else {
      voicePlayer.element.currentTime = 0;
    }
    await voicePlayer.play(playbackSpeed);
  };

  const playGeneratedTts = async (
    mode: "step" | "guide" | "main",
    cacheKey: string,
    text: string,
    onStart: () => void
  ) => {
    voicePlayer.unlock();
    stopAllAudio();

    let url = stepAudioCacheRef.current.get(cacheKey);
    if (!url) {
      const resp = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text,
          dialect,
          voiceName,
        }),
      });
      const data = (await resp.json()) as {
        audioBase64?: string;
        audioMimeType?: string;
        error?: string;
      };
      if (!resp.ok || !data.audioBase64) {
        throw new Error(data.error || "Could not play audio right now.");
      }
      url = base64ToObjectUrl(data.audioBase64, data.audioMimeType || "audio/wav");
      stepAudioCacheRef.current.set(cacheKey, url);
    }

    playerModeRef.current = mode;
    voicePlayer.loadObjectUrl(url, false, playbackSpeed);
    onStart();
    const started = await voicePlayer.play(playbackSpeed);
    if (!started) {
      throw new Error("Tap Play again to allow audio playback.");
    }
  };

  const handlePlayStep = async (step: DiagnosticStep, index: number) => {
    if (activeStepIndex === index) {
      stopAllAudio();
      return;
    }
    const cacheKey = `step-${currentResult?.id}-${index}-${dialect}-${voiceName}`;
    setLoadingStepIndex(index);
    setMicError(null);
    try {
      await playGeneratedTts("step", cacheKey, step.spokenPidgin, () => {
        setLoadingStepIndex(null);
        setActiveStepIndex(index);
      });
    } catch (err) {
      setLoadingStepIndex(null);
      setActiveStepIndex(null);
      setMicError(err instanceof Error ? err.message : "Could not play step audio.");
    }
  };

  const handlePlayGuide = async () => {
    if (playingGuideAudio) {
      stopAllAudio();
      return;
    }
    const dialectOption =
      DIALECT_OPTIONS.find((d) => d.id === dialect) || DIALECT_OPTIONS[0];
    const cacheKey = `guide-${dialect}-${voiceName}`;
    setLoadingGuideAudio(true);
    setMicError(null);
    try {
      await playGeneratedTts("guide", cacheKey, dialectOption.guideScript, () => {
        setLoadingGuideAudio(false);
        setPlayingGuideAudio(true);
      });
    } catch (err) {
      setLoadingGuideAudio(false);
      setPlayingGuideAudio(false);
      setMicError(
        err instanceof Error ? err.message : "Could not play audio guide."
      );
    }
  };

  const handleRetryMainAudio = async () => {
    if (!currentResult) return;
    setRetryingMainAudio(true);
    setMicError(null);
    try {
      const spoken = currentResult.safetyAlert?.trim()
        ? `${currentResult.safetyAlert.trim()} ... ${currentResult.replyPidgin.trim()}`
        : currentResult.replyPidgin.trim();
      await playGeneratedTts(
        "main",
        `main-retry-${currentResult.id}-${dialect}-${voiceName}`,
        spoken,
        () => {
          setRetryingMainAudio(false);
          setIsPlayingMain(true);
        }
      );
    } catch (err) {
      setRetryingMainAudio(false);
      setMicError(err instanceof Error ? err.message : "Audio retry failed.");
    }
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${s < 10 ? "0" : ""}${s}`;
  };

  return (
    <div className="bg-white border border-[#E2E4E0] rounded-3xl p-5 sm:p-7">
      {/* Dialect & Voice Control Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-5 border-b border-[#E2E4E0]">
        <div
          className="flex items-center gap-1 p-1 bg-[#F2F3F0] rounded-xl overflow-x-auto max-w-full"
          role="group"
          aria-label="Choose spoken dialect"
        >
          {DIALECT_OPTIONS.map((opt) => {
            const active = opt.id === dialect;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onDialectChange(opt.id)}
                className={`px-3 py-2 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[38px] ${
                  active
                    ? "bg-white text-[#141816] shadow-xs"
                    : "text-[#5A635E] hover:text-[#141816]"
                }`}
              >
                {opt.shortLabel}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <label className="sr-only" htmlFor="voice-select">
            Oga voice tone
          </label>
          <select
            id="voice-select"
            value={voiceName}
            onChange={(e) => onVoiceChange(e.target.value as VoiceOptionId)}
            className="min-h-[42px] px-3 py-2 text-xs sm:text-sm font-medium bg-[#F7F7F5] border border-[#E2E4E0] rounded-xl text-[#141816] focus:outline-none focus:ring-2 focus:ring-[#0B7A4B]"
          >
            {VOICE_OPTIONS.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handlePlayGuide}
            disabled={loadingGuideAudio}
            className={`inline-flex items-center gap-2 px-3.5 py-2 min-h-[42px] rounded-xl text-xs sm:text-sm font-medium border transition-colors whitespace-nowrap shrink-0 ${
              playingGuideAudio
                ? "bg-[#0B7A4B] text-white border-[#0B7A4B]"
                : "bg-white text-[#141816] border-[#E2E4E0] hover:border-[#141816]"
            }`}
          >
            {loadingGuideAudio ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Volume2 className="w-4 h-4" aria-hidden="true" />
            )}
            <span>{playingGuideAudio ? "Stop Guide" : "Hear Guide"}</span>
          </button>
        </div>
      </div>

      {/* Main Giant Voice Action Stage */}
      <div className="py-7 sm:py-8 flex flex-col items-center text-center">
        <p className="text-xs sm:text-sm font-medium text-[#5A635E] mb-1">
          {trade.name}
          <span className="mx-2" aria-hidden="true">
            ·
          </span>
          {DIALECT_OPTIONS.find((d) => d.id === dialect)?.label}
        </p>

        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#141816] tracking-tight text-balance max-w-lg mb-6">
          {isRecording
            ? "Talk now, Oga dey listen..."
            : isProcessing
            ? "Wait small, Oga dey check am..."
            : "Press green mic, talk your fault"}
        </h1>

        {/* Attached Fault Photo Preview */}
        {photoPreviewUrl && (
          <div className="mb-5 relative inline-flex items-center gap-3 p-2 pr-3 bg-[#F7F7F5] border border-[#E2E4E0] rounded-2xl">
            <img
              src={photoPreviewUrl}
              alt="Attached workshop fault"
              referrerPolicy="no-referrer"
              className="w-14 h-14 rounded-xl object-cover"
            />
            <div className="text-left">
              <p className="text-sm font-semibold text-[#141816]">Photo ready</p>
              <p className="text-xs text-[#5A635E]">
                Oga go look am when you talk
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setPhotoBase64(null);
                setPhotoPreviewUrl(null);
              }}
              aria-label="Remove attached photo"
              className="w-9 h-9 rounded-lg flex items-center justify-center text-[#5A635E] hover:text-[#141816] hover:bg-[#E2E4E0]/60 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Primary Focal Row: Snap Photo | Giant Mic Button | Type Toggle */}
        <div className="flex items-center justify-center gap-5 sm:gap-8">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handlePhotoSelected}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isRecording || isProcessing}
            className="flex flex-col items-center gap-2 group focus-visible:outline-none"
          >
            <span className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-[#F2F3F0] border border-[#E2E4E0] group-hover:border-[#141816] group-active:scale-95 flex items-center justify-center text-[#141816] transition-all">
              <Camera className="w-6 h-6" aria-hidden="true" />
            </span>
            <span className="text-xs font-semibold text-[#3C4540] whitespace-nowrap">
              Snap Fault
            </span>
          </button>

          {/* DOMINANT FOCAL ANCHOR: Giant Tactile Mic Button */}
          <div className="relative flex flex-col items-center">
            <button
              type="button"
              onClick={handleToggleMic}
              disabled={isProcessing}
              aria-label={
                isRecording
                  ? "Stop recording and send to Oga"
                  : "Press to speak in Pidgin"
              }
              className={`relative w-36 h-36 sm:w-40 sm:h-40 rounded-full flex flex-col items-center justify-center text-white transition-transform duration-150 active:scale-[0.96] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0B7A4B]/35 shadow-lg ${
                isProcessing
                  ? "bg-[#1E2522] cursor-wait"
                  : isRecording
                  ? "bg-[#C9341E] hover:bg-[#AD2B18] shadow-[#C9341E]/25"
                  : "bg-[#0B7A4B] hover:bg-[#08603B] shadow-[#0B7A4B]/25"
              }`}
            >
              {isProcessing ? (
                <>
                  <Loader2 className="w-11 h-11 animate-spin mb-1" aria-hidden="true" />
                  <span className="text-xs font-semibold tracking-wide">
                    Checking
                  </span>
                </>
              ) : isRecording ? (
                <>
                  <Square className="w-10 h-10 fill-current mb-1.5" aria-hidden="true" />
                  <span className="text-sm font-bold tabular-nums">
                    {formatTimer(recordingSeconds)}
                  </span>
                  <span className="text-[11px] font-medium text-white/90">
                    Tap to Send
                  </span>
                </>
              ) : (
                <>
                  <Mic className="w-12 h-12 mb-1.5" aria-hidden="true" />
                  <span className="text-sm font-bold tracking-tight">
                    Press to Talk
                  </span>
                </>
              )}
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowTextBox((v) => !v)}
            disabled={isRecording || isProcessing}
            aria-expanded={showTextBox}
            className="flex flex-col items-center gap-2 group focus-visible:outline-none"
          >
            <span
              className={`w-14 h-14 sm:w-16 sm:h-16 rounded-2xl border flex items-center justify-center transition-all group-active:scale-95 ${
                showTextBox
                  ? "bg-[#141816] text-white border-[#141816]"
                  : "bg-[#F2F3F0] border-[#E2E4E0] text-[#141816] group-hover:border-[#141816]"
              }`}
            >
              <Keyboard className="w-6 h-6" aria-hidden="true" />
            </span>
            <span className="text-xs font-semibold text-[#3C4540] whitespace-nowrap">
              Type Slang
            </span>
          </button>
        </div>

        {/* Live Recording Waveform Bars */}
        {isRecording && (
          <div
            className="mt-6 flex items-center justify-center gap-1.5 h-10"
            aria-live="polite"
            aria-label="Recording audio level"
          >
            {bars.map((heightPct, idx) => (
              <span
                key={idx}
                className="w-1.5 rounded-full bg-[#C9341E] transition-transform duration-75 origin-center"
                style={{
                  height: "36px",
                  transform: `scaleY(${Math.max(0.2, heightPct / 100)})`,
                }}
              />
            ))}
          </div>
        )}

        {/* Optional Type-in-Pidgin Fallback Form */}
        {showTextBox && !isRecording && (
          <form
            onSubmit={handleTextSubmit}
            className="mt-6 w-full max-w-lg flex items-center gap-2"
          >
            <input
              type="text"
              value={typedPidgin}
              onChange={(e) => setTypedPidgin(e.target.value)}
              placeholder="Write Pidgin slang here (e.g. my gen dey smoke black)..."
              className="flex-1 min-h-[48px] px-4 rounded-xl bg-[#F7F7F5] border border-[#E2E4E0] text-sm text-[#141816] placeholder:text-[#757F79] focus:outline-none focus:ring-2 focus:ring-[#0B7A4B]"
            />
            <button
              type="submit"
              disabled={!typedPidgin.trim() || isProcessing}
              className="min-h-[48px] px-4 rounded-xl bg-[#0B7A4B] text-white font-semibold text-sm inline-flex items-center gap-2 hover:bg-[#08603B] disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
            >
              <Send className="w-4 h-4" aria-hidden="true" />
              <span>Ask</span>
            </button>
          </form>
        )}

        {/* Error Display */}
        {(errorMessage || micError) && (
          <div
            role="alert"
            className="mt-6 w-full max-w-lg flex items-start gap-3 p-4 rounded-2xl bg-[#FDF2F0] border border-[#F3C8C0] text-left"
          >
            <AlertTriangle
              className="w-5 h-5 text-[#C9341E] shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <p className="text-sm text-[#7D1D10] flex-1">
              {errorMessage || micError}
            </p>
            <button
              type="button"
              onClick={() => {
                setMicError(null);
                onDismissError();
              }}
              aria-label="Close message"
              className="p-1 text-[#7D1D10] hover:text-[#141816]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Audio Pidgin Response Stage */}
      {currentResult && (
        <div className="pt-6 border-t border-[#E2E4E0] space-y-5">
          {/* Header Row */}
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-xs font-medium text-[#5A635E]">
                Oga Answer
                <span className="mx-1.5" aria-hidden="true">
                  ·
                </span>
                {currentResult.shortTitle}
              </p>
              <h2 className="font-display text-lg sm:text-xl font-bold text-[#141816] mt-1">
                &ldquo;{currentResult.heardPidgin}&rdquo;
              </h2>
            </div>

            {currentResult.photoPreviewUrl && (
              <img
                src={currentResult.photoPreviewUrl}
                alt="Inspected fault"
                referrerPolicy="no-referrer"
                className="w-14 h-14 rounded-xl object-cover border border-[#E2E4E0] shrink-0"
              />
            )}
          </div>

          {/* Safety Alert Callout */}
          {currentResult.safetyAlert && currentResult.safetyAlert.trim() !== "" && (
            <div
              role="alert"
              className="flex items-start gap-3 p-4 rounded-2xl bg-[#FDF2F0] border border-[#EABAB0]"
            >
              <AlertTriangle
                className="w-5 h-5 text-[#C9341E] shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div>
                <p className="text-xs font-bold text-[#9A2413]">
                  Safety First
                </p>
                <p className="text-sm sm:text-base font-semibold text-[#141816] mt-0.5">
                  {currentResult.safetyAlert}
                </p>
              </div>
            </div>
          )}

          {/* Oversized Audio Pidgin Player */}
          <div className="p-4 sm:p-5 rounded-2xl bg-[#141816] text-white">
            <div className="flex flex-wrap items-center gap-3 sm:gap-4">
              {currentResult.audioBase64 ? (
                <>
                  <button
                    type="button"
                    onClick={toggleMainPlayback}
                    aria-label={isPlayingMain ? "Pause Pidgin audio" : "Play Pidgin audio"}
                    className="w-14 h-14 rounded-full bg-[#0B7A4B] hover:bg-[#0D8E58] text-white flex items-center justify-center shrink-0 transition-transform active:scale-95"
                  >
                    {isPlayingMain ? (
                      <Pause className="w-6 h-6 fill-current" aria-hidden="true" />
                    ) : (
                      <Play className="w-6 h-6 fill-current ml-0.5" aria-hidden="true" />
                    )}
                  </button>

                  <div className="flex-1 min-w-[160px]">
                    <div className="flex items-center justify-between text-xs text-white/75 mb-2">
                      <span className="font-semibold text-white">
                        {isPlayingMain
                          ? "Oga dey talk..."
                          : autoplayBlocked
                          ? "Tap green Play button to hear Pidgin"
                          : "Tap Play to hear Pidgin"}
                      </span>
                      <span className="tabular-nums">
                        {playbackSpeed === 0.85 ? "Slow 0.85x" : "Normal 1.0x"}
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-white/15 overflow-hidden">
                      <div
                        className="h-full bg-[#24B47E] rounded-full transition-all duration-150"
                        style={{ width: `${audioProgress}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={replayMainAudio}
                      aria-label="Replay answer from start"
                      className="min-h-[44px] min-w-[44px] px-3 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <RotateCcw className="w-4 h-4" aria-hidden="true" />
                      <span className="hidden sm:inline">Replay</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setPlaybackSpeed((s) => (s === 1 ? 0.85 : 1))
                      }
                      className={`min-h-[44px] px-3 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
                        playbackSpeed === 0.85
                          ? "bg-white text-[#141816]"
                          : "bg-white/10 hover:bg-white/20 text-white"
                      }`}
                    >
                      {playbackSpeed === 0.85 ? "Slow On" : "Slow"}
                    </button>
                  </div>
                </>
              ) : (
                <div className="w-full flex items-center justify-between gap-3">
                  <p className="text-sm text-white/85">
                    {currentResult.ttsWarning || "Voice audio not ready yet."}
                  </p>
                  <button
                    type="button"
                    onClick={handleRetryMainAudio}
                    disabled={retryingMainAudio}
                    className="min-h-[44px] px-4 rounded-xl bg-[#0B7A4B] hover:bg-[#0D8E58] text-white text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                  >
                    {retryingMainAudio ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Volume2 className="w-4 h-4" />
                    )}
                    <span>Play Voice</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Tappable Step-by-Step Audio Cards */}
          <div>
            <div className="flex items-baseline justify-between gap-2 mb-3">
              <h3 className="font-display text-base font-bold text-[#141816]">
                Tap Any Step to Hear Alone
              </h3>
              <span className="text-xs text-[#5A635E] tabular-nums">
                {currentResult.steps.length} steps
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {currentResult.steps.map((step, idx) => {
                const isSpeaking = activeStepIndex === idx;
                const isLoading = loadingStepIndex === idx;

                return (
                  <button
                    key={`${currentResult.id}-step-${idx}`}
                    type="button"
                    onClick={() => handlePlayStep(step, idx)}
                    className={`w-full text-left p-4 rounded-2xl border transition-all flex items-start gap-3.5 min-h-[76px] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B7A4B] ${
                      isSpeaking
                        ? "bg-[#EBF6F0] border-[#0B7A4B]"
                        : "bg-[#F7F7F5] border-[#E2E4E0] hover:border-[#141816]/40"
                    }`}
                  >
                    <span
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                        isSpeaking
                          ? "bg-[#0B7A4B] text-white"
                          : "bg-white border border-[#E2E4E0] text-[#141816]"
                      }`}
                    >
                      {isLoading ? (
                        <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                      ) : (
                        <StepIcon kind={step.icon} className="w-5 h-5" />
                      )}
                    </span>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#5A635E] tabular-nums">
                          Step {idx + 1}
                        </span>
                        <Volume2
                          className={`w-4 h-4 shrink-0 ${
                            isSpeaking ? "text-[#0B7A4B]" : "text-[#757F79]"
                          }`}
                          aria-hidden="true"
                        />
                      </div>
                      <p className="text-sm sm:text-base font-bold text-[#141816] mt-0.5 leading-snug">
                        {step.shortCue}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quiet Collapsible Transcript */}
          <div className="pt-2">
            <button
              type="button"
              onClick={() => setShowTranscript((v) => !v)}
              aria-expanded={showTranscript}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-[#5A635E] hover:text-[#141816] min-h-[40px] transition-colors"
            >
              {showTranscript ? (
                <ChevronUp className="w-4 h-4" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-4 h-4" aria-hidden="true" />
              )}
              <span>
                {showTranscript
                  ? "Hide written words"
                  : "Read Pidgin & English text"}
              </span>
            </button>

            {showTranscript && (
              <div className="mt-3 pt-4 border-t border-[#E2E4E0] space-y-4 text-sm leading-relaxed">
                <div>
                  <p className="text-xs font-semibold text-[#5A635E] mb-1">
                    Spoken Pidgin Reply
                  </p>
                  <p className="text-[#141816]">{currentResult.replyPidgin}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-[#5A635E] mb-1">
                    Plain English Summary
                  </p>
                  <p className="text-[#3C4540]">{currentResult.englishSummary}</p>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
