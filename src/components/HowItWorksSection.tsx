import { Camera, Mic, Volume2 } from "lucide-react";

export function HowItWorksSection() {
  const pillars = [
    {
      num: "01.",
      title: "Speak Naturally in Local Pidgin & Slang",
      body: "No prompt engineering, no textbook English, and no typing required. Describe faults using real roadside words like tiger gen, carb, plug, keke, changeover, or bobbin.",
      icon: Mic,
    },
    {
      num: "02.",
      title: "Show the Broken Part with One Tap",
      body: "Hard to describe a burnt wire or cracked pipe? Snap a quick photo or turn on live camera during a hands-free call so Oga inspects the part before advising.",
      icon: Camera,
    },
    {
      num: "03.",
      title: "Listen Step by Step at Workshop Pace",
      body: "Answers play automatically in clear Audio Pidgin with safety warnings first, a Slow 0.85x button for loud streets, and tappable step cards to replay one instruction at a time.",
      icon: Volume2,
    },
  ];

  return (
    <section
      id="how-it-works"
      className="pt-10 mt-10 border-t border-[#E2E4E0] scroll-mt-20"
    >
      <div className="max-w-2xl mb-7">
        <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#141816] tracking-tight text-balance">
          Built for Greasy Hands, Bright Sunlight, and Zero Reading Barriers
        </h2>
        <p className="text-sm sm:text-base text-[#5A635E] mt-2 leading-relaxed">
          Roadside artisans already use voice notes every day. Oga Voice turns
          that familiar habit into an audio-first workshop mentor.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {pillars.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.num}
              className="bg-white border border-[#E2E4E0] rounded-2xl p-6"
            >
              <div className="flex items-center justify-between mb-4">
                <span className="font-display text-lg font-bold text-[#0B7A4B] tabular-nums">
                  {item.num}
                </span>
                <span className="w-10 h-10 rounded-xl bg-[#F2F3F0] text-[#141816] flex items-center justify-center">
                  <Icon className="w-5 h-5" aria-hidden="true" />
                </span>
              </div>
              <h3 className="font-display text-lg font-bold text-[#141816] leading-snug">
                {item.title}
              </h3>
              <p className="text-sm text-[#5A635E] mt-2 leading-relaxed">
                {item.body}
              </p>
            </div>
          );
        })}
      </div>
    </section>
  );
}
