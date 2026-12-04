import "dotenv/config";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { WebSocketServer, WebSocket } from "ws";
import {
  GoogleGenAI,
  LiveServerMessage,
  Modality,
  ThinkingLevel,
  Type,
} from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === "production";

const VALID_VOICES = new Set(["Charon", "Kore", "Puck", "Fenrir", "Zephyr"]);
const VALID_DIALECTS = new Set(["naija", "ghana", "cameroon", "simple"]);

const TRADE_CONTEXT: Record<string, string> = {
  mechanic:
    "Auto Mechanic / Keke & Okada Repair (cars, commercial buses, keke napep, okada motorcycles, brakes, spark plugs, fan belts, radiators, carburetors, alternators, ball joints, gearboxes, batteries).",
  generator:
    "Generator Repairer (small 'I-pass-my-neighbour' 2-stroke tiger gens, 4-stroke petrol/diesel generators, pull-cord recoils, AVR, carbon brushes, carburetors, fuel taps, spark plugs, oil alerts).",
  electrician:
    "Roadside & Domestic Electrician (NEPA/PHCN lines, changeover switches, distribution boards, circuit breakers, sockets, inverters, solar batteries, ceiling fans, stabilizers, earthing).",
  tailor:
    "Tailor & Fashion Designer (manual treadle & industrial sewing machines, butterfly/singer machines, shuttle hooks, bobbin tension, thread breaking, Ankara/Lace/Aso-oke fabric cutting, needle sizing, zipper fixing).",
  plumber:
    "Plumber & Borehole Technician (PVC/PPR pipes, overhead GeePee tanks, Sumo submersible pumps, floating switches, WC cisterns, leaky kitchen/bath taps, solvent cement joints, water pressure).",
};

const DIALECT_INSTRUCTIONS: Record<string, { label: string; style: string; voiceStyle: string }> = {
  naija: {
    label: "Nigerian Pidgin",
    style:
      "Speak natural, authentic everyday Nigerian Pidgin English as spoken in Lagos, Warri, Port Harcourt, and Benin workshops. Use warm respectful workshop tone ('My oga', 'no wahala', 'first thing', 'make sure say', 'abeg', 'check am well', 'comot', 'tight am'). Keep sentences short, clear, and easy to follow by ear without reading.",
    voiceStyle:
      "Warm, steady, friendly Nigerian master craftsman speaking clear Nigerian Pidgin English at a relaxed, easy-to-follow workshop pace.",
  },
  ghana: {
    label: "Ghanaian Pidgin",
    style:
      "Speak natural, authentic everyday Ghanaian Pidgin English as spoken in Accra and Kumasi workshops ('Boss', 'charlie', 'no yawa', 'make sure say', 'check am well', 'comot', 'dey spoil'). Keep sentences short, practical, and easy to follow by ear.",
    voiceStyle:
      "Warm, steady, friendly Ghanaian master craftsman speaking clear Ghanaian Pidgin English at a relaxed, easy-to-follow workshop pace.",
  },
  cameroon: {
    label: "Cameroonian Pidgin",
    style:
      "Speak natural, authentic everyday Cameroonian Pidgin English (Kamtok) as spoken in Douala and Bamenda workshops ('My patron', 'no problem', 'check am fine', 'comot am', 'make sure say'). Keep sentences short, practical, and easy to follow by ear.",
    voiceStyle:
      "Warm, steady, friendly Cameroonian master craftsman speaking clear Cameroonian Pidgin English at a relaxed, easy-to-follow workshop pace.",
  },
  simple: {
    label: "Simple Everyday English",
    style:
      "Speak very simple, warm, clear everyday English with zero technical textbook jargon. Use short 6-to-12-word sentences so someone with limited schooling can easily understand by listening.",
    voiceStyle:
      "Warm, patient, encouraging West African master craftsman speaking very clear, simple English at a steady, calm pace.",
  },
};

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured on the server.");
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion: "v1beta",
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function isRetryableError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes("503") ||
    msg.includes("UNAVAILABLE") ||
    msg.includes("overloaded") ||
    msg.includes("429") ||
    msg.includes("RESOURCE_EXHAUSTED") ||
    msg.includes("ECONNRESET") ||
    msg.includes("fetch failed")
  );
}

function buildDiagnosticSystemPrompt(tradeId: string, dialectKey: string): string {
  const tradeDesc = TRADE_CONTEXT[tradeId] || TRADE_CONTEXT.mechanic;
  const dialect = DIALECT_INSTRUCTIONS[dialectKey] || DIALECT_INSTRUCTIONS.naija;

  return [
    "You are Oga Voice, a deeply experienced, respectful master roadside artisan and mentor helping fellow roadside artisans solve real workshop problems by voice.",
    `Current trade focus: ${tradeDesc}`,
    `Language and speaking style: ${dialect.style}`,
    "",
    "CRITICAL RULES:",
    "1. The artisan may speak in heavy local Pidgin, street slang, mixed indigenous words, background workshop noise, or attach a phone photo of a broken part. Understand their exact real-world fault without asking them to 'rephrase formally'.",
    "2. ALWAYS prioritize life safety first. If the task involves live electricity (NEPA/inverter/capacitor), petrol/fuel near sparks, hot radiators, spinning belts, or lifting a car/keke, put a clear, urgent warning in `safetyAlert` in Pidgin (e.g., 'Abeg off main breaker first make light no shock you!'). If there is no urgent physical hazard, leave `safetyAlert` as an empty string.",
    "3. Keep `replyPidgin` crisp, practical, and spoken-word friendly: 3 to 5 short sentences total (around 45 to 80 words) so it sounds great read aloud in a noisy workshop. Do NOT use markdown bullets, asterisks, or textbook jargon.",
    "4. Provide 3 to 4 actionable `steps`. Each step must have:",
    "   - `icon`: one of 'power', 'wrench', 'eye', 'clean', 'measure', 'warning', 'replace'",
    "   - `shortCue`: 2 to 5 simple words for quick glance",
    "   - `spokenPidgin`: 1 to 2 short spoken sentences in the chosen dialect explaining that single step clearly when the artisan taps it.",
    "5. Use realistic local tool and part names artisans actually know (spanna, plier, tester, plug, carb, coil, belt, breaker, changeover, bobbin, gum, thread tape).",
    "6. If a photo is attached, inspect the visible wear, leaks, loose wires, soot, rust, or damage directly and mention what you see in plain Pidgin.",
  ].join("\n");
}

async function transcribeArtisanAudio(
  ai: GoogleGenAI,
  audioBase64: string,
  audioMimeType: string,
  tradeId: string
): Promise<string | null> {
  const tradeDesc = TRADE_CONTEXT[tradeId] || TRADE_CONTEXT.mechanic;
  try {
    const response = await ai.models.generateContent({
      model: "gemini-3.5-transcribe",
      contents: [
        {
          role: "user",
          parts: [
            {
              inlineData: {
                mimeType: audioMimeType,
                data: audioBase64,
              },
            },
            {
              text: `Transcribe this artisan's voice note accurately. They may be speaking Nigerian Pidgin, Ghanaian Pidgin, Cameroonian Pidgin, or local workshop slang about ${tradeDesc}. Preserve their natural Pidgin words faithfully.`,
            },
          ],
        },
      ],
    });
    const text = (response.text ?? "").trim();
    return text || null;
  } catch (err) {
    console.warn("Audio transcription fallback:", err instanceof Error ? err.message : err);
    return null;
  }
}

async function synthesizePidginAudio(
  ai: GoogleGenAI,
  text: string,
  dialectKey: string,
  voiceName: string
): Promise<string> {
  const dialect = DIALECT_INSTRUCTIONS[dialectKey] || DIALECT_INSTRUCTIONS.naija;
  const safeVoice = VALID_VOICES.has(voiceName) ? voiceName : "Charon";

  const cleanText = text.replace(/[*#_`]/g, "").trim();
  if (!cleanText) {
    throw new Error("Empty text provided for speech generation.");
  }

  const attempts: Array<{ model: string; withMetadata: boolean }> = [
    { model: "gemini-3.8-flash-lite-tts", withMetadata: true },
    { model: "gemini-3.8-flash-lite-tts", withMetadata: false },
    { model: "gemini-3.8-flash-tts", withMetadata: true },
  ];

  let lastError: unknown = null;
  for (let i = 0; i < attempts.length; i++) {
    const { model, withMetadata } = attempts[i];
    try {
      const part: Record<string, unknown> = withMetadata
        ? {
            text: cleanText,
            speechMetadata: {
              style: dialect.voiceStyle,
            },
          }
        : {
            text: `Speak in ${dialect.label} (${dialect.voiceStyle}): ${cleanText}`,
          };

      const response = await ai.models.generateContent({
        model,
        contents: [
          {
            role: "user",
            parts: [part],
          },
        ],
        config: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName: safeVoice,
              },
            },
          },
        },
      });

      const base64Audio =
        response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (base64Audio) {
        return base64Audio;
      }
      lastError = new Error("TTS response contained no audio data.");
    } catch (err) {
      lastError = err;
      if (i < attempts.length - 1) {
        await new Promise((r) => setTimeout(r, 400));
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error("Speech generation failed.");
}

function formatApiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes("API_KEY_INVALID") || raw.includes("PERMISSION_DENIED") || raw.includes("GEMINI_API_KEY")) {
    return {
      status: 500,
      message: "Gemini API key issue. Check Settings > Secrets to make sure your key is active.",
    };
  }
  if (raw.includes("RESOURCE_EXHAUSTED") || raw.includes("429") || raw.includes("503") || raw.includes("UNAVAILABLE")) {
    return {
      status: 503,
      message: "Oga Voice server dey busy small right now. Wait 3 seconds and tap again.",
    };
  }
  return {
    status: 500,
    message: raw || "Could not process voice request right now.",
  };
}

const DIAGNOSTIC_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    heardPidgin: {
      type: Type.STRING,
      description: "What the artisan asked, written cleanly in Pidgin/slang.",
    },
    shortTitle: {
      type: Type.STRING,
      description: "Short 3 to 6 word workshop title for this issue.",
    },
    safetyAlert: {
      type: Type.STRING,
      description:
        "Urgent physical safety warning in Pidgin if electricity, fuel, heat, or lifting danger exists; otherwise empty string.",
    },
    replyPidgin: {
      type: Type.STRING,
      description:
        "Warm, clear spoken-word repair guidance in the requested Pidgin dialect (3 to 5 crisp sentences, no markdown).",
    },
    steps: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          icon: {
            type: Type.STRING,
            description:
              "One of: power, wrench, eye, clean, measure, warning, replace",
          },
          shortCue: {
            type: Type.STRING,
            description: "Very short 2 to 5 word visual cue.",
          },
          spokenPidgin: {
            type: Type.STRING,
            description: "1 to 2 crisp sentences in Pidgin explaining this single step.",
          },
        },
        required: ["icon", "shortCue", "spokenPidgin"],
      },
    },
    englishSummary: {
      type: Type.STRING,
      description: "Brief 2-sentence plain English translation of the advice.",
    },
  },
  required: [
    "heardPidgin",
    "shortTitle",
    "safetyAlert",
    "replyPidgin",
    "steps",
    "englishSummary",
  ],
};

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "18mb" }));

  // Health check
  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  // Main voice-first diagnostic + Audio Pidgin reply endpoint
  app.post("/api/voice-assist", async (req, res) => {
    try {
      const {
        audioBase64,
        audioMimeType,
        textPrompt,
        imageBase64,
        imageMimeType,
        tradeId = "mechanic",
        dialect = "naija",
        voiceName = "Charon",
        history = [],
      } = req.body ?? {};

      if (!audioBase64 && (!textPrompt || !String(textPrompt).trim())) {
        res.status(400).json({ error: "Please record a voice note or choose a question." });
        return;
      }

      const safeDialect = VALID_DIALECTS.has(dialect) ? dialect : "naija";
      const safeVoice = VALID_VOICES.has(voiceName) ? voiceName : "Charon";
      const safeTrade = TRADE_CONTEXT[tradeId] ? tradeId : "mechanic";
      const safeAudioMime =
        typeof audioMimeType === "string" && audioMimeType.trim()
          ? audioMimeType.split(";")[0].trim()
          : "audio/webm";

      const ai = getAiClient();

      // If audio was recorded, transcribe with gemini-3.5-transcribe first for high-accuracy Pidgin recognition
      let transcribedPidgin: string | null = null;
      if (audioBase64 && typeof audioBase64 === "string") {
        transcribedPidgin = await transcribeArtisanAudio(
          ai,
          audioBase64,
          safeAudioMime,
          safeTrade
        );
      }

      const buildParts = (includeRawAudio: boolean): Array<Record<string, unknown>> => {
        const parts: Array<Record<string, unknown>> = [];

        if (Array.isArray(history) && history.length > 0) {
          const recent = history
            .slice(-3)
            .map(
              (h: { heard?: string; reply?: string }) =>
                `Artisan earlier asked: ${String(h.heard || "").slice(0, 200)}\nOga earlier advised: ${String(h.reply || "").slice(0, 300)}`
            )
            .join("\n---\n");
          parts.push({
            text: `Recent conversation context (use only if the artisan is asking a follow-up):\n${recent}`,
          });
        }

        if (imageBase64 && typeof imageBase64 === "string") {
          parts.push({
            inlineData: {
              mimeType: typeof imageMimeType === "string" ? imageMimeType : "image/jpeg",
              data: imageBase64,
            },
          });
        }

        if (audioBase64 && typeof audioBase64 === "string") {
          if (includeRawAudio) {
            parts.push({
              inlineData: {
                mimeType: safeAudioMime,
                data: audioBase64,
              },
            });
          }
          if (transcribedPidgin) {
            parts.push({
              text: `The artisan spoke this voice note (transcribed): "${transcribedPidgin}". Listen carefully to the audio/transcript (Pidgin, local dialect, or workshop slang) and inspect any attached photo. Respond with the structured JSON guidance.`,
            });
          } else {
            parts.push({
              text: "Listen carefully to the artisan's voice note (which may be in Pidgin, local dialect, or workshop slang) and inspect any attached photo. Respond with the structured JSON guidance.",
            });
          }
        } else {
          parts.push({
            text: `The artisan asks: "${String(textPrompt).trim().slice(0, 800)}". Inspect any attached photo and respond with the structured JSON guidance.`,
          });
        }

        return parts;
      };

      const systemInstruction = buildDiagnosticSystemPrompt(safeTrade, safeDialect);

      // Try gemini-4-hydrogen first (with brief retry on 503), then seamlessly fall back to gemini-3.1-flash-lite
      const modelCandidates: Array<{ model: string; thinkingLevel: ThinkingLevel }> = [
        { model: "gemini-4-hydrogen", thinkingLevel: ThinkingLevel.LOW },
        { model: "gemini-4-hydrogen", thinkingLevel: ThinkingLevel.LOW },
        { model: "gemini-3.1-flash-lite", thinkingLevel: ThinkingLevel.LOW },
      ];

      let diagnosticResponse = null;
      let lastDiagErr: unknown = null;

      for (let i = 0; i < modelCandidates.length; i++) {
        const candidate = modelCandidates[i];
        try {
          diagnosticResponse = await ai.models.generateContent({
            model: candidate.model,
            contents: [{ role: "user", parts: buildParts(true) }],
            config: {
              systemInstruction,
              thinkingConfig: {
                thinkingLevel: candidate.thinkingLevel,
              },
              responseMimeType: "application/json",
              responseSchema: DIAGNOSTIC_RESPONSE_SCHEMA,
            },
          });
          break;
        } catch (err) {
          lastDiagErr = err;
          if (!isRetryableError(err) && i === 0 && transcribedPidgin) {
            // If raw audio mime caused an issue, retry with the Pidgin transcript
            try {
              diagnosticResponse = await ai.models.generateContent({
                model: candidate.model,
                contents: [{ role: "user", parts: buildParts(false) }],
                config: {
                  systemInstruction,
                  thinkingConfig: {
                    thinkingLevel: candidate.thinkingLevel,
                  },
                  responseMimeType: "application/json",
                  responseSchema: DIAGNOSTIC_RESPONSE_SCHEMA,
                },
              });
              break;
            } catch (err2) {
              lastDiagErr = err2;
            }
          }
          if (i < modelCandidates.length - 1) {
            await new Promise((r) => setTimeout(r, 500 * (i + 1)));
          }
        }
      }

      if (!diagnosticResponse) {
        throw lastDiagErr instanceof Error
          ? lastDiagErr
          : new Error("No diagnosis returned. Please try speaking again.");
      }

      const rawJson = (diagnosticResponse.text ?? "").trim();
      if (!rawJson) {
        res.status(502).json({ error: "No diagnosis returned. Please try speaking again." });
        return;
      }

      const parsed = JSON.parse(rawJson) as {
        heardPidgin: string;
        shortTitle: string;
        safetyAlert: string;
        replyPidgin: string;
        steps: Array<{ icon: string; shortCue: string; spokenPidgin: string }>;
        englishSummary: string;
      };

      const spokenFullScript = parsed.safetyAlert?.trim()
        ? `${parsed.safetyAlert.trim()} ... ${parsed.replyPidgin.trim()}`
        : parsed.replyPidgin.trim();

      let audioReplyBase64: string | null = null;
      let ttsWarning: string | null = null;

      try {
        audioReplyBase64 = await synthesizePidginAudio(
          ai,
          spokenFullScript,
          safeDialect,
          safeVoice
        );
      } catch (ttsErr) {
        ttsWarning =
          ttsErr instanceof Error
            ? ttsErr.message
            : "Audio voice could not be generated right now.";
      }

      res.json({
        ...parsed,
        tradeId: safeTrade,
        dialect: safeDialect,
        voiceName: safeVoice,
        audioBase64: audioReplyBase64,
        audioMimeType: "audio/wav",
        ttsWarning,
      });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // On-demand TTS endpoint (for individual tappable step cards, audio onboarding, and history replay)
  app.post("/api/tts", async (req, res) => {
    try {
      const { text, dialect = "naija", voiceName = "Charon" } = req.body ?? {};
      if (!text || typeof text !== "string" || !text.trim()) {
        res.status(400).json({ error: "Text is required for audio playback." });
        return;
      }

      const safeDialect = VALID_DIALECTS.has(dialect) ? dialect : "naija";
      const safeVoice = VALID_VOICES.has(voiceName) ? voiceName : "Charon";
      const ai = getAiClient();

      const audioBase64 = await synthesizePidginAudio(
        ai,
        text.slice(0, 1200),
        safeDialect,
        safeVoice
      );

      res.json({
        audioBase64,
        audioMimeType: "audio/wav",
      });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Static / Vite middleware setup
  if (IS_PROD) {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("/{*splat}", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  } else {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  }

  const server = http.createServer(app);

  // Real-time Hands-Free Live Pidgin Call WebSocket bridged to gemini-3.8-live
  const wss = new WebSocketServer({ noServer: true });

  server.on("upgrade", (request, socket, head) => {
    const urlPath = request.url?.split("?")[0];
    if (urlPath === "/api/live-voice") {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit("connection", ws, request);
      });
    } else {
      socket.destroy();
    }
  });

  wss.on("connection", (clientWs: WebSocket, request: http.IncomingMessage) => {
    const params = new URL(request.url || "/api/live-voice", "http://localhost").searchParams;
    const tradeId = params.get("tradeId") || "mechanic";
    const dialectKey = VALID_DIALECTS.has(params.get("dialect") || "")
      ? (params.get("dialect") as string)
      : "naija";
    const voiceName = VALID_VOICES.has(params.get("voiceName") || "")
      ? (params.get("voiceName") as string)
      : "Charon";

    let liveSession: Awaited<ReturnType<GoogleGenAI["live"]["connect"]>> | null = null;
    let closed = false;

    const sendJson = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    const dialect = DIALECT_INSTRUCTIONS[dialectKey] || DIALECT_INSTRUCTIONS.naija;
    const tradeDesc = TRADE_CONTEXT[tradeId] || TRADE_CONTEXT.mechanic;

    const liveSystemInstruction = [
      "You are Oga Voice, a warm, street-smart master roadside artisan speaking live on a hands-free workshop call.",
      `Current workshop trade: ${tradeDesc}`,
      `Speaking language: ${dialect.style}`,
      "Speak in short, clear, friendly Pidgin sentences (2 to 3 sentences per turn) so the artisan can work with their hands while listening. Always warn first if there is electricity, petrol, heat, or jack-stand danger. Greet the artisan briefly in Pidgin as soon as they speak.",
    ].join("\n");

    const sessionPromise = (async () => {
      try {
        const ai = getAiClient();
        const session = await ai.live.connect({
          model: "gemini-3.8-live",
          config: {
            responseModalities: [Modality.AUDIO],
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            },
            systemInstruction: liveSystemInstruction,
          },
          callbacks: {
            onopen: () => {
              sendJson({ type: "ready" });
            },
            onmessage: (message: LiveServerMessage) => {
              if (closed) return;
              const content = message.serverContent;
              if (content?.inputTranscription?.text) {
                sendJson({
                  type: "inputTranscript",
                  text: content.inputTranscription.text,
                });
              }
              if (content?.outputTranscription?.text) {
                sendJson({
                  type: "outputTranscript",
                  text: content.outputTranscription.text,
                });
              }
              for (const part of content?.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  sendJson({ type: "audio", data: part.inlineData.data });
                }
              }
              if (content?.interrupted) {
                sendJson({ type: "interrupted" });
              }
              if (content?.turnComplete) {
                sendJson({ type: "turnComplete" });
              }
            },
            onerror: (errEvent) => {
              sendJson({
                type: "error",
                message:
                  errEvent?.message || "Live voice call lost connection.",
              });
            },
            onclose: () => {
              sendJson({ type: "closed" });
            },
          },
        });
        liveSession = session;
        return session;
      } catch (err) {
        const formatted = formatApiError(err);
        sendJson({ type: "error", message: formatted.message });
        clientWs.close();
        return null;
      }
    })();

    clientWs.on("message", (raw) => {
      sessionPromise.then((session) => {
        if (!session || closed) return;
        try {
          const msg = JSON.parse(raw.toString()) as {
            type?: string;
            data?: string;
            mimeType?: string;
          };
          if (msg.type === "audio" && msg.data) {
            session.sendRealtimeInput({
              audio: {
                data: msg.data,
                mimeType: "audio/pcm;rate=16000",
              },
            });
          } else if (msg.type === "video" && msg.data) {
            session.sendRealtimeInput({
              video: {
                data: msg.data,
                mimeType: msg.mimeType || "image/jpeg",
              },
            });
          }
        } catch {
          // Ignore malformed client frames
        }
      });
    });

    clientWs.on("close", () => {
      closed = true;
      if (liveSession) {
        try {
          liveSession.close();
        } catch {
          // Ignore teardown errors
        }
      }
    });
  });

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`Oga Voice server running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
