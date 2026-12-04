import { useState } from "react";
import { Check, Wrench } from "lucide-react";
import type { TradeDefinition, TradeId } from "../types";

interface TradeSelectorProps {
  trades: TradeDefinition[];
  selectedTradeId: TradeId;
  onSelect: (id: TradeId) => void;
}

export function TradeSelector({
  trades,
  selectedTradeId,
  onSelect,
}: TradeSelectorProps) {
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  return (
    <section id="trades" aria-label="Choose your trade" className="scroll-mt-20">
      <div className="flex items-baseline justify-between gap-4 mb-3">
        <h2 className="font-display text-lg sm:text-xl font-bold text-[#141816] tracking-tight">
          Pick Your Work
        </h2>
        <span className="text-xs sm:text-sm text-[#5A635E]">
          Tap picture to tune slang &amp; tools
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {trades.map((trade) => {
          const isSelected = trade.id === selectedTradeId;
          const imgFailed = Boolean(failedImages[trade.id]);

          return (
            <button
              key={trade.id}
              type="button"
              onClick={() => onSelect(trade.id)}
              aria-pressed={isSelected}
              className={`group relative overflow-hidden rounded-2xl text-left transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B7A4B] focus-visible:ring-offset-2 active:scale-[0.98] min-h-[112px] ${
                isSelected
                  ? "ring-2 ring-[#0B7A4B] ring-offset-2 ring-offset-[#F7F7F5]"
                  : "border border-[#E2E4E0] hover:border-[#141816]/40"
              }`}
            >
              <div className="aspect-[4/3] w-full relative bg-[#1E2522]">
                {!imgFailed ? (
                  <img
                    src={trade.imageUrl}
                    alt={`${trade.name} workshop tools`}
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setFailedImages((prev) => ({ ...prev, [trade.id]: true }))
                    }
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                ) : (
                  <div
                    className={`w-full h-full bg-gradient-to-br ${trade.fallbackBg} flex items-center justify-center`}
                  >
                    <Wrench className="w-8 h-8 text-white/70" aria-hidden="true" />
                  </div>
                )}

                <div
                  className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent"
                  aria-hidden="true"
                />

                {isSelected && (
                  <span
                    className="absolute top-2.5 right-2.5 w-7 h-7 rounded-full bg-[#0B7A4B] text-white flex items-center justify-center shadow-sm"
                    aria-hidden="true"
                  >
                    <Check className="w-4 h-4 stroke-[2.5]" />
                  </span>
                )}

                <div className="absolute inset-x-0 bottom-0 p-3">
                  <p className="font-display text-sm sm:text-base font-bold text-white leading-tight truncate">
                    {trade.name}
                  </p>
                  <p className="text-xs text-white/80 truncate mt-0.5">
                    {trade.pidginName}
                  </p>
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
