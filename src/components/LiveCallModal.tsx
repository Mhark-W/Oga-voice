import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Camera,
  CameraOff,
  Loader2,
  Mic,
  MicOff,
  PhoneOff,
  Volume2,
  X,
} from "lucide-react";
import type { DialectId, TradeDefinition, VoiceOptionId } from "../types";
import { float32ToPcm16Base64, LivePcmPlayer } from "../utils/audio";

interface LiveCallModalProps {
  isOpen: boolean;
  trade: TradeDefinition;
  dialect: DialectId;
  voiceName: VoiceOptionId;
  onClose: () => void;
}

type CallStatus = "connecting" | "live" | "error";

export function LiveCallModal({
  isOpen,
  trade,
  dialect,
  voiceName,
  onClose,
}: LiveCallModalProps) {
  const [status, setStatus] = useState<CallStatus>("connecting");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [isModelSpeaking, setIsModelSpeaking] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const [callSeconds, setCallSeconds] = useState(0);
  const [artisanCaption, setArtisanCaption] = useState("");
  const [ogaCaption, setOgaCaption] = useState("");

  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const playerRef = useRef<LivePcmPlayer | null>(null);
  const mutedRef = useRef<boolean>(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const cameraTimerRef = useRef<number | null>(null);

  useEffect(() => {
    mutedRef.current = isMuted;
  }, [isMuted]);

  const stopCamera = () => {
    if (cameraTimerRef.current) {
      window.clearInterval(cameraTimerRef.current);
      cameraTimerRef.current = null;
    }
    cameraStreamRef.current?.getTracks().forEach((t) => t.stop());
    cameraStreamRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraOn(false);
  };

  const cleanupCall = () => {
    stopCamera();
    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current = null;
    }
    if (inputCtxRef.current) {
      inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }
    micStreamRef.current?.getTracks().forEach((t) => t.stop());
    micStreamRef.current = null;

    if (playerRef.current) {
      playerRef.current.close();
      playerRef.current = null;
    }

    if (wsRef.current) {
      if (wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.close();
      }
      wsRef.current = null;
    }
  };

  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;
    setStatus("connecting");
    setErrorMsg(null);
    setCallSeconds(0);
    setArtisanCaption("");
    setOgaCaption("");
    setIsMuted(false);
    mutedRef.current = false;

    const timer = window.setInterval(() => {
      setCallSeconds((s) => s + 1);
    }, 1000);

    const startLiveSession = async () => {
      try {
        const micStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            channelCount: 1,
            sampleRate: 16000,
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        if (cancelled) {
          micStream.getTracks().forEach((t) => t.stop());
          return;
        }
        micStreamRef.current = micStream;

        const player = new LivePcmPlayer((speaking) => {
          setIsModelSpeaking(speaking);
        });
        await player.resume();
        playerRef.current = player;

        const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
        const qs = new URLSearchParams({
          tradeId: trade.id,
          dialect,
          voiceName,
        });
        const ws = new WebSocket(
          `${protocol}//${window.location.host}/api/live-voice?${qs.toString()}`
        );
        wsRef.current = ws;

        ws.onopen = () => {
          if (cancelled) return;
          const inputCtx = new AudioContext({ sampleRate: 16000 });
          inputCtxRef.current = inputCtx;

          const source = inputCtx.createMediaStreamSource(micStream);
          const processor = inputCtx.createScriptProcessor(4096, 1, 1);
          processorRef.current = processor;

          source.connect(processor);
          processor.connect(inputCtx.destination);

          processor.onaudioprocess = (ev) => {
            if (mutedRef.current || ws.readyState !== WebSocket.OPEN) return;
            const channelData = ev.inputBuffer.getChannelData(0);
            const pcmBase64 = float32ToPcm16Base64(channelData);
            ws.send(JSON.stringify({ type: "audio", data: pcmBase64 }));
          };
        };

        ws.onmessage = (ev) => {
          if (cancelled) return;
          try {
            const msg = JSON.parse(ev.data) as {
              type: string;
              data?: string;
              text?: string;
              message?: string;
            };
            if (msg.type === "ready") {
              setStatus("live");
            } else if (msg.type === "audio" && msg.data) {
              playerRef.current?.enqueue(msg.data);
            } else if (msg.type === "interrupted") {
              playerRef.current?.interrupt();
            } else if (msg.type === "inputTranscript" && msg.text) {
              setArtisanCaption((prev) => (prev + " " + msg.text).trim().slice(-220));
            } else if (msg.type === "outputTranscript" && msg.text) {
              setOgaCaption((prev) => (prev + " " + msg.text).trim().slice(-280));
            } else if (msg.type === "turnComplete") {
              // Keep latest captions readable until next exchange starts
            } else if (msg.type === "error") {
              setStatus("error");
              setErrorMsg(msg.message || "Live voice call stopped.");
            }
          } catch {
            // Ignore non-JSON frames
          }
        };

        ws.onerror = () => {
          if (!cancelled) {
            setStatus("error");
            setErrorMsg("Could not connect live call. Check connection and try again.");
          }
        };

        ws.onclose = () => {
          if (!cancelled) {
            setStatus((prev) => (prev === "error" ? "error" : "error"));
          }
        };
      } catch {
        if (!cancelled) {
          setStatus("error");
          setErrorMsg(
            "Microphone access is required for Hands-Free Live Call."
          );
        }
      }
    };

    startLiveSession();

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      cleanupCall();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, trade.id, dialect, voiceName]);

  const toggleCamera = async () => {
    if (cameraOn) {
      stopCamera();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment", width: 640, height: 480 },
      });
      cameraStreamRef.current = stream;
      setCameraOn(true);

      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 60);

      const canvas = document.createElement("canvas");
      canvas.width = 480;
      canvas.height = 360;
      const ctx = canvas.getContext("2d");

      // Stream JPEG frames at 1 FPS as recommended for Live API
      cameraTimerRef.current = window.setInterval(() => {
        const video = videoRef.current;
        const ws = wsRef.current;
        if (!video || !ctx || !ws || ws.readyState !== WebSocket.OPEN) return;
        if (video.readyState < 2) return;

        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.65);
        const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
        ws.send(
          JSON.stringify({
            type: "video",
            data: base64,
            mimeType: "image/jpeg",
          })
        );
      }, 1000);
    } catch {
      setErrorMsg("Camera access was not granted.");
    }
  };

  if (!isOpen) return null;

  const formatDuration = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${s < 10 ? "0" : ""}${s}`;
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Hands-free live Pidgin call with Oga"
    >
      <div className="w-full sm:max-w-lg bg-[#141816] text-white rounded-t-3xl sm:rounded-3xl p-6 sm:p-7 shadow-2xl border border-white/10">
        {/* Top bar */}
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-white/10">
          <div>
            <p className="text-xs text-white/65">
              Hands-Free Workshop Call · {trade.name}
            </p>
            <h2 className="font-display text-xl font-bold text-white mt-0.5">
              Live Pidgin Call
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              cleanupCall();
              onClose();
            }}
            aria-label="Close live call"
            className="w-11 h-11 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Center live visualizer or camera feed */}
        <div className="py-7 flex flex-col items-center text-center">
          {cameraOn ? (
            <div className="w-full aspect-[4/3] rounded-2xl overflow-hidden bg-black border border-white/15 mb-4 relative">
              <video
                ref={videoRef}
                playsInline
                muted
                className="w-full h-full object-cover"
              />
              <span className="absolute bottom-3 left-3 text-xs font-semibold text-white bg-black/70 px-2.5 py-1 rounded-lg">
                Oga dey see your camera
              </span>
            </div>
          ) : (
            <div
              className={`w-28 h-28 rounded-full flex items-center justify-center mb-5 transition-transform duration-200 ${
                status === "connecting"
                  ? "bg-white/10"
                  : isModelSpeaking
                  ? "bg-[#0B7A4B] scale-105 ring-8 ring-[#0B7A4B]/30"
                  : "bg-[#1E2522] ring-4 ring-white/15"
              }`}
            >
              {status === "connecting" ? (
                <Loader2 className="w-10 h-10 animate-spin text-white" />
              ) : isModelSpeaking ? (
                <Volume2 className="w-11 h-11 text-white" />
              ) : isMuted ? (
                <MicOff className="w-10 h-10 text-white/60" />
              ) : (
                <Mic className="w-11 h-11 text-[#24B47E]" />
              )}
            </div>
          )}

          <p className="text-base font-bold text-white">
            {status === "connecting"
              ? "Connecting Oga Voice..."
              : status === "error"
              ? "Call ended"
              : isModelSpeaking
              ? "Oga dey talk — interrupt anytime"
              : isMuted
              ? "Mic muted"
              : "Talk freely in Pidgin..."}
          </p>

          <p className="text-sm text-white/65 tabular-nums mt-1">
            {formatDuration(callSeconds)}
          </p>

          {errorMsg && (
            <div className="mt-4 w-full flex items-start gap-2.5 p-3.5 rounded-xl bg-[#C9341E]/20 border border-[#C9341E]/40 text-left text-xs sm:text-sm text-[#FFD5CE]">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {(artisanCaption || ogaCaption) && (
            <div className="mt-5 w-full space-y-2 text-left bg-white/5 rounded-2xl p-4 border border-white/10">
              {artisanCaption && (
                <p className="text-xs text-white/65">
                  <span className="font-semibold text-white/90">You: </span>
                  {artisanCaption}
                </p>
              )}
              {ogaCaption && (
                <p className="text-sm text-white leading-snug">
                  <span className="font-semibold text-[#5EE3AD]">Oga: </span>
                  {ogaCaption}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Bottom tactile controls */}
        <div className="grid grid-cols-3 gap-3 pt-4 border-t border-white/10">
          <button
            type="button"
            onClick={() => setIsMuted((m) => !m)}
            disabled={status !== "live"}
            className={`min-h-[56px] rounded-2xl font-semibold text-sm flex flex-col items-center justify-center gap-1 transition-colors disabled:opacity-40 ${
              isMuted
                ? "bg-white text-[#141816]"
                : "bg-white/10 hover:bg-white/20 text-white"
            }`}
          >
            {isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
            <span className="text-xs">{isMuted ? "Unmute" : "Mute"}</span>
          </button>

          <button
            type="button"
            onClick={toggleCamera}
            disabled={status !== "live"}
            className={`min-h-[56px] rounded-2xl font-semibold text-sm flex flex-col items-center justify-center gap-1 transition-colors disabled:opacity-40 ${
              cameraOn
                ? "bg-[#0B7A4B] text-white"
                : "bg-white/10 hover:bg-white/20 text-white"
            }`}
          >
            {cameraOn ? (
              <CameraOff className="w-5 h-5" />
            ) : (
              <Camera className="w-5 h-5" />
            )}
            <span className="text-xs">
              {cameraOn ? "Hide Cam" : "Show Fault"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              cleanupCall();
              onClose();
            }}
            className="min-h-[56px] rounded-2xl bg-[#C9341E] hover:bg-[#AD2B18] text-white font-semibold text-sm flex flex-col items-center justify-center gap-1 transition-colors"
          >
            <PhoneOff className="w-5 h-5" />
            <span className="text-xs">End Call</span>
          </button>
        </div>
      </div>
    </div>
  );
}
