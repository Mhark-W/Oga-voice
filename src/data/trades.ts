import type { DialectId, TradeDefinition, VoiceOptionId } from "../types";

export const TRADES: TradeDefinition[] = [
  {
    id: "mechanic",
    name: "Motor & Keke",
    pidginName: "Mechanic",
    imageUrl: "/src/assets/images/trade_mechanic_1795710382902.jpg",
    fallbackBg: "from-stone-800 to-stone-700",
    scenarios: [
      {
        id: "mech-overheat",
        pidginLabel: "Motor radiator dey boil quick",
        spokenPrompt:
          "My oga, customer Toyota Corolla radiator dey boil hot pass normal after ten minutes for traffic, fan dey roll small. Wetin make I check first?",
        icon: "warning",
      },
      {
        id: "mech-keke-start",
        pidginLabel: "Keke no wan pick start",
        spokenPrompt:
          "Keke starter dey turn well well but engine no gree catch fire at all this morning. How I go trace whether na plug or fuel?",
        icon: "wrench",
      },
      {
        id: "mech-brake-noise",
        pidginLabel: "Front brake dey shout kree-kree",
        spokenPrompt:
          "Whenever driver match brake, front tyre dey make loud iron grinding noise and steering dey shake small. Wetin cause am?",
        icon: "eye",
      },
    ],
  },
  {
    id: "generator",
    name: "Generator",
    pidginName: "Gen Repair",
    imageUrl: "/src/assets/images/trade_generator_1795710385575.jpg",
    fallbackBg: "from-amber-900 to-stone-800",
    scenarios: [
      {
        id: "gen-choke",
        pidginLabel: "Gen dey start then off sharp",
        spokenPrompt:
          "My customer small tiger gen dey start when I pull choke, but once I push choke back, e go just cough and off. How I go wash the carb?",
        icon: "clean",
      },
      {
        id: "gen-black-smoke",
        pidginLabel: "Black smoke dey comot exhaust",
        spokenPrompt:
          "This petrol gen dey bring out thick black smoke and e dey drink fuel like water. Which part make I check and clean?",
        icon: "warning",
      },
      {
        id: "gen-no-light",
        pidginLabel: "Gen dey run but no bring light",
        spokenPrompt:
          "Engine dey sound sweet normal normal, breaker dey on, but zero light for socket. How I go test AVR or carbon brush?",
        icon: "power",
      },
    ],
  },
  {
    id: "electrician",
    name: "Electrician",
    pidginName: "Light & Wire",
    imageUrl: "/src/assets/images/trade_electrician_1795710385094.jpg",
    fallbackBg: "from-slate-800 to-stone-900",
    scenarios: [
      {
        id: "elec-breaker-trip",
        pidginLabel: "Breaker dey trip every time AC on",
        spokenPrompt:
          "Customer distribution board breaker dey jump down anytime them on sitting room AC. Wetin I go check with my tester?",
        icon: "power",
      },
      {
        id: "elec-changeover-hot",
        pidginLabel: "Changeover switch dey smell burn",
        spokenPrompt:
          "Their manual changeover box dey hot well well and dey smell burnt wire anytime NEPA bring full light. How I go fix am safe?",
        icon: "warning",
      },
      {
        id: "elec-inverter-beep",
        pidginLabel: "Inverter dey beep red light",
        spokenPrompt:
          "Customer 24 volt inverter just start to dey beep non-stop with red overload light even when fridge don off. Wetin make I check?",
        icon: "measure",
      },
    ],
  },
  {
    id: "tailor",
    name: "Tailor",
    pidginName: "Sewing Shop",
    imageUrl: "/src/assets/images/trade_tailor_1795710386219.jpg",
    fallbackBg: "from-emerald-900 to-stone-800",
    scenarios: [
      {
        id: "tailor-thread-cut",
        pidginLabel: "Machine thread dey cut every second",
        spokenPrompt:
          "My Butterfly sewing machine upper thread just dey cut every time I reach thick Ankara joint. How I go set the tension and needle?",
        icon: "wrench",
      },
      {
        id: "tailor-bunch",
        pidginLabel: "Down thread dey gather gum cloth",
        spokenPrompt:
          "Underneath the cloth, bobbin thread dey tangle gather plenty like bird nest. Wetin make I adjust for shuttle?",
        icon: "clean",
      },
      {
        id: "tailor-skip-stitch",
        pidginLabel: "Machine dey jump stitch on lace",
        spokenPrompt:
          "When I dey sew net lace material, my machine dey skip jump stitch no dey hold cloth tight. Which needle and setting I go use?",
        icon: "replace",
      },
    ],
  },
  {
    id: "plumber",
    name: "Plumber",
    pidginName: "Pipe & Tank",
    imageUrl: "/src/assets/images/trade_plumber_1795710385747.jpg",
    fallbackBg: "from-sky-900 to-stone-800",
    scenarios: [
      {
        id: "plumb-sumo",
        pidginLabel: "Borehole sumo dey run no pump water",
        spokenPrompt:
          "Borehole control box light dey on and pump dey hum, but no water dey climb go overhead GeePee tank. Wetin make I check?",
        icon: "power",
      },
      {
        id: "plumb-pvc-leak",
        pidginLabel: "PVC elbow joint dey drip water",
        spokenPrompt:
          "Pressure pipe joint behind bathroom wall dey leak drop water even after we put gum before. How I go repair am make e hold forever?",
        icon: "wrench",
      },
      {
        id: "plumb-cistern",
        pidginLabel: "Toilet tank no wan stop to fill",
        spokenPrompt:
          "Customer WC cistern water just dey run enter bowl non-stop dey waste borehole water. Wetin I go adjust or change inside?",
        icon: "replace",
      },
    ],
  },
];

export const DIALECT_OPTIONS: Array<{
  id: DialectId;
  label: string;
  shortLabel: string;
  guideScript: string;
}> = [
  {
    id: "naija",
    label: "Naija Pidgin",
    shortLabel: "Naija Pidgin",
    guideScript:
      "Welcome my oga! No need to type or read plenty grammar. Just tap the picture of your work, press the big green mic button, and talk your problem for Pidgin. If you want show me the spoiled part, tap the camera button snap am. I go talk back to you step by step for clear Pidgin!",
  },
  {
    id: "ghana",
    label: "Ghana Pidgin",
    shortLabel: "Ghana Pidgin",
    guideScript:
      "Akwaaba boss! No stress with reading plenty book. Just tap your work picture, press the big green mic button, then talk your fault for Pidgin. You fit snap photo of the part too. I go reply you with clear audio step by step!",
  },
  {
    id: "cameroon",
    label: "Cameroon Pidgin",
    shortLabel: "Kamtok",
    guideScript:
      "Welcome my patron! No need for read long English. Just touch the picture for your work, press the big green mic button, and talk your problem for Pidgin. You fit snap photo for the spoiled thing too. I go answer you clear clear with voice!",
  },
  {
    id: "simple",
    label: "Simple English",
    shortLabel: "Simple English",
    guideScript:
      "Welcome friend! You do not need to read or type. Pick the picture of your work, press the big green microphone button, and tell me your problem. You can also snap a photo of the broken part, and I will speak the repair steps clearly to you.",
  },
];

export const VOICE_OPTIONS: Array<{
  id: VoiceOptionId;
  label: string;
  tone: string;
}> = [
  { id: "Charon", label: "Oga Deep", tone: "Warm, steady bass voice" },
  { id: "Kore", label: "Madam Clear", tone: "Bright, clear workshop voice" },
  { id: "Puck", label: "Bro Fast", tone: "Energetic, friendly voice" },
  { id: "Fenrir", label: "Master Bold", tone: "Strong, loud outdoor voice" },
];
