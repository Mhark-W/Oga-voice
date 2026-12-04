import { useEffect, useMemo, useRef, useState } from "react";
import { PhoneCall } from "lucide-react";
import { HowItWorksSection } from "./components/HowItWorksSection";
import { LiveCallModal } from "./components/LiveCallModal";
import { QuickScenariosPanel } from "./components/QuickScenariosPanel";
import { TradeSelector } from "./components/TradeSelector";
import { VoiceStage } from "./components/VoiceStage";
import { TRADES } from "./data/trades";
import type {
  DialectId,
  QuickScenario,
  TradeId,
  VoiceAssistResult,
  VoiceOptionId,
} from "./types";
import { UnlockedVoicePlayer } from "./utils/audio";

const STORAGE_KEY = "oga_voice_saved_notes_v1";

function loadSavedHistory(): VoiceAssistResult[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function App() {
  const voicePlayerRef = useRef<UnlockedVoicePlayer | null>(null);
  if (!voicePlayerRef.current) {
    voicePlayerRef.current = new UnlockedVoicePlayer();
  }

  useEffect(() => {
    const player = voicePlayerRef.current;
    return () => {
      player?.destroy();
    };
  }, []);

  const [selectedTradeId, setSelectedTradeId] = useState<TradeId>("mechanic");
  const [dialect, setDialect] = useState<DialectId>("naija");
  const [voiceName, setVoiceName] = useState<VoiceOptionId>("Charon");

  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [currentResult, setCurrentResult] = useState<VoiceAssistResult | null>(
    null
  );
  const [history, setHistory] = useState<VoiceAssistResult[]>(() =>
    loadSavedHistory()
  );
  const [liveCallOpen, setLiveCallOpen] = useState(false);

  const selectedTrade = useMemo(
    () => TRADES.find((t) => t.id === selectedTradeId) || TRADES[0],
    [selectedTradeId]
  );

  // Persist compact workshop notes in localStorage (strip large base64 audio to stay well inside quota)
  useEffect(() => {
    try {
      const compact = history.slice(0, 12).map((item) => ({
        ...item,
        audioBase64: null,
        photoPreviewUrl: null,
      }));
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(compact));
    } catch {
      // Ignore storage quota errors
    }
  }, [history]);

  const handleSubmitVoice = async (payload: {
    audioBase64?: string;
    audioMimeType?: string;
    textPrompt?: string;
    imageBase64?: string;
    imageMimeType?: string;
    photoPreviewUrl?: string | null;
  }) => {
    setIsProcessing(true);
    setErrorMessage(null);

    try {
      const recentContext = history
        .filter((h) => h.tradeId === selectedTradeId)
        .slice(0, 2)
        .reverse()
        .map((h) => ({ heard: h.heardPidgin, reply: h.replyPidgin }));

      const response = await fetch("/api/voice-assist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          audioBase64: payload.audioBase64,
          audioMimeType: payload.audioMimeType,
          textPrompt: payload.textPrompt,
          imageBase64: payload.imageBase64,
          imageMimeType: payload.imageMimeType,
          tradeId: selectedTradeId,
          dialect,
          voiceName,
          history: recentContext,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error || "Oga Voice could not respond right now.");
      }

      const result: VoiceAssistResult = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        timestamp: Date.now(),
        tradeId: selectedTradeId,
        dialect,
        voiceName,
        heardPidgin: data.heardPidgin,
        shortTitle: data.shortTitle,
        safetyAlert: data.safetyAlert || "",
        replyPidgin: data.replyPidgin,
        steps: Array.isArray(data.steps) ? data.steps : [],
        englishSummary: data.englishSummary || "",
        audioBase64: data.audioBase64 || null,
        audioMimeType: data.audioMimeType || "audio/wav",
        ttsWarning: data.ttsWarning || null,
        photoPreviewUrl: payload.photoPreviewUrl || null,
      };

      setCurrentResult(result);
      setHistory((prev) => [result, ...prev].slice(0, 12));
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Network issue. Check connection and press the mic again."
      );
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSelectScenario = (scenario: QuickScenario) => {
    voicePlayerRef.current?.unlock();
    window.scrollTo({ top: 0, behavior: "smooth" });
    handleSubmitVoice({ textPrompt: scenario.spokenPrompt });
  };

  const handleSelectHistory = async (item: VoiceAssistResult) => {
    voicePlayerRef.current?.unlock();
    setSelectedTradeId(item.tradeId);
    setErrorMessage(null);
    window.scrollTo({ top: 0, behavior: "smooth" });

    if (item.audioBase64) {
      setCurrentResult(item);
      return;
    }

    // Re-synthesize Audio Pidgin cleanly for restored localStorage notes
    setCurrentResult(item);
    try {
      const spoken = item.safetyAlert?.trim()
        ? `${item.safetyAlert.trim()} ... ${item.replyPidgin.trim()}`
        : item.replyPidgin.trim();

      const resp = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: spoken,
          dialect: item.dialect || dialect,
          voiceName: item.voiceName || voiceName,
        }),
      });
      const data = await resp.json();
      if (resp.ok && data.audioBase64) {
        const hydrated: VoiceAssistResult = {
          ...item,
          audioBase64: data.audioBase64,
          audioMimeType: data.audioMimeType || "audio/wav",
        };
        setCurrentResult(hydrated);
        setHistory((prev) =>
          prev.map((h) => (h.id === item.id ? hydrated : h))
        );
      }
    } catch {
      // User can still tap Play Voice retry or individual step cards
    }
  };

  const handleClearHistory = () => {
    setHistory([]);
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F7F5] text-[#141816] flex flex-col">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-[#F7F7F5]/95 backdrop-blur-md border-b border-[#E2E4E0]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#voice-desk"
            className="font-display text-xl font-bold tracking-tight text-[#141816] whitespace-nowrap shrink-0"
          >
            Oga Voice
          </a>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-[#5A635E]"
          >
            <a
              href="#voice-desk"
              className="hover:text-[#141816] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Voice Desk
            </a>
            <a
              href="#trades"
              className="hover:text-[#141816] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Trades
            </a>
            <a
              href="#history"
              className="hover:text-[#141816] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Saved Notes
            </a>
            <a
              href="#how-it-works"
              className="hover:text-[#141816] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              How It Works
            </a>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setLiveCallOpen(true)}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#141816] hover:bg-[#0B7A4B] text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
            >
              <PhoneCall className="w-4 h-4" aria-hidden="true" />
              <span>Live Call</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Workspace */}
      <main
        id="voice-desk"
        className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6 sm:space-y-8"
      >
        {/* Visual Trade Picker (Zero-Literacy Photographic Identification) */}
        <TradeSelector
          trades={TRADES}
          selectedTradeId={selectedTradeId}
          onSelect={(id) => {
            setSelectedTradeId(id);
            setErrorMessage(null);
          }}
        />

        {/* Responsive 2-Column Workshop Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7">
            <VoiceStage
              trade={selectedTrade}
              dialect={dialect}
              onDialectChange={setDialect}
              voiceName={voiceName}
              onVoiceChange={setVoiceName}
              isProcessing={isProcessing}
              errorMessage={errorMessage}
              currentResult={currentResult}
              voicePlayer={voicePlayerRef.current}
              onSubmitVoice={handleSubmitVoice}
              onDismissError={() => setErrorMessage(null)}
              onOpenLiveCall={() => setLiveCallOpen(true)}
            />
          </div>

          <div className="lg:col-span-5">
            <QuickScenariosPanel
              trade={selectedTrade}
              isProcessing={isProcessing}
              history={history}
              activeResultId={currentResult?.id || null}
              onSelectScenario={handleSelectScenario}
              onSelectHistory={handleSelectHistory}
              onClearHistory={handleClearHistory}
            />
          </div>
        </div>

        {/* Clean 3-Step Architecture Overview */}
        <HowItWorksSection />
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-[#E2E4E0] mt-10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#5A635E]">
          <p>Oga Voice · Voice-first Pidgin workshop companion</p>
          <p>Always disconnect power and fuel before working on live faults.</p>
        </div>
      </footer>

      {/* Hands-Free Real-Time Live Pidgin Call Overlay */}
      <LiveCallModal
        isOpen={liveCallOpen}
        trade={selectedTrade}
        dialect={dialect}
        voiceName={voiceName}
        onClose={() => setLiveCallOpen(false)}
      />
    </div>
  );
}
