export type TradeId =
  | "mechanic"
  | "generator"
  | "electrician"
  | "tailor"
  | "plumber";

export type DialectId = "naija" | "ghana" | "cameroon" | "simple";

export type VoiceOptionId = "Charon" | "Kore" | "Puck" | "Fenrir";

export type StepIconKind =
  | "power"
  | "wrench"
  | "eye"
  | "clean"
  | "measure"
  | "warning"
  | "replace";

export interface DiagnosticStep {
  icon: StepIconKind;
  shortCue: string;
  spokenPidgin: string;
}

export interface VoiceAssistResult {
  id: string;
  timestamp: number;
  tradeId: TradeId;
  dialect: DialectId;
  voiceName: VoiceOptionId;
  heardPidgin: string;
  shortTitle: string;
  safetyAlert: string;
  replyPidgin: string;
  steps: DiagnosticStep[];
  englishSummary: string;
  audioBase64?: string | null;
  audioMimeType?: string;
  ttsWarning?: string | null;
  photoPreviewUrl?: string | null;
}

export interface QuickScenario {
  id: string;
  pidginLabel: string;
  spokenPrompt: string;
  icon: StepIconKind;
}

export interface TradeDefinition {
  id: TradeId;
  name: string;
  pidginName: string;
  imageUrl: string;
  fallbackBg: string;
  scenarios: QuickScenario[];
}
