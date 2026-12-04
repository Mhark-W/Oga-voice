import { Clock, Trash2, Volume2 } from "lucide-react";
import type { QuickScenario, TradeDefinition, VoiceAssistResult } from "../types";
import { StepIcon } from "./StepIcon";

interface QuickScenariosPanelProps {
  trade: TradeDefinition;
  isProcessing: boolean;
  history: VoiceAssistResult[];
  activeResultId: string | null;
  onSelectScenario: (scenario: QuickScenario) => void;
  onSelectHistory: (item: VoiceAssistResult) => void;
  onClearHistory: () => void;
}

export function QuickScenariosPanel({
  trade,
  isProcessing,
  history,
  activeResultId,
  onSelectScenario,
  onSelectHistory,
  onClearHistory,
}: QuickScenariosPanelProps) {
  const formatTimeAgo = (ts: number) => {
    const mins = Math.max(0, Math.round((Date.now() - ts) / 60000));
    if (mins < 1) return "Just now";
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.round(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    return new Date(ts).toLocaleDateString();
  };

  return (
    <aside className="space-y-6">
      {/* Ready-to-Ask Spoken Scenarios */}
      <div className="bg-white border border-[#E2E4E0] rounded-3xl p-5 sm:p-6">
        <div className="mb-4">
          <h2 className="font-display text-lg font-bold text-[#141816]">
            Common {trade.name} Faults
          </h2>
          <p className="text-xs sm:text-sm text-[#5A635E] mt-0.5">
            Tap any problem below to hear Oga reply in Pidgin
          </p>
        </div>

        <div className="divide-y divide-[#E2E4E0]">
          {trade.scenarios.map((scenario) => (
            <button
              key={scenario.id}
              type="button"
              disabled={isProcessing}
              onClick={() => onSelectScenario(scenario)}
              className="w-full py-3.5 first:pt-1 last:pb-1 flex items-center gap-3.5 text-left group disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B7A4B] rounded-xl transition-colors"
            >
              <span className="w-11 h-11 rounded-xl bg-[#F2F3F0] group-hover:bg-[#0B7A4B] group-hover:text-white text-[#141816] flex items-center justify-center shrink-0 transition-colors">
                <StepIcon kind={scenario.icon} className="w-5 h-5" />
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-bold text-[#141816] group-hover:text-[#0B7A4B] transition-colors leading-snug">
                  {scenario.pidginLabel}
                </span>
                <span className="block text-xs text-[#5A635E] truncate mt-0.5">
                  Tap to hear Audio Pidgin answer
                </span>
              </span>
              <Volume2
                className="w-4 h-4 text-[#757F79] group-hover:text-[#0B7A4B] shrink-0 transition-colors"
                aria-hidden="true"
              />
            </button>
          ))}
        </div>
      </div>

      {/* Saved Workshop Voice History */}
      <div
        id="history"
        className="bg-white border border-[#E2E4E0] rounded-3xl p-5 sm:p-6 scroll-mt-20"
      >
        <div className="flex items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="font-display text-lg font-bold text-[#141816]">
              Saved Voice Notes
            </h2>
            <p className="text-xs sm:text-sm text-[#5A635E] mt-0.5">
              Tap past repair advice to listen again
            </p>
          </div>
          {history.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              aria-label="Clear saved voice history"
              className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-[#5A635E] hover:text-[#C9341E] hover:bg-[#FDF2F0] transition-colors"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>

        {history.length === 0 ? (
          <div className="py-6 text-center">
            <Clock
              className="w-6 h-6 text-[#9AA39E] mx-auto mb-2"
              aria-hidden="true"
            />
            <p className="text-sm font-medium text-[#5A635E]">
              No saved voice notes yet
            </p>
            <p className="text-xs text-[#757F79] mt-1">
              Your workshop answers stay here so you can replay them anytime.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#E2E4E0]">
            {history.map((item) => {
              const isActive = item.id === activeResultId;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectHistory(item)}
                  className={`w-full py-3.5 first:pt-1 last:pb-1 flex items-center justify-between gap-3 text-left transition-colors rounded-xl ${
                    isActive ? "text-[#0B7A4B]" : "text-[#141816] hover:text-[#0B7A4B]"
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold truncate">
                      {item.shortTitle}
                    </p>
                    <p className="text-xs text-[#5A635E] truncate mt-0.5">
                      {item.heardPidgin}
                    </p>
                    <p className="text-[11px] text-[#757F79] mt-1 tabular-nums">
                      {item.steps.length} steps · {formatTimeAgo(item.timestamp)}
                    </p>
                  </div>
                  <span
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                      isActive
                        ? "bg-[#0B7A4B] text-white"
                        : "bg-[#F2F3F0] text-[#141816]"
                    }`}
                  >
                    <Volume2 className="w-4 h-4" aria-hidden="true" />
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
}
