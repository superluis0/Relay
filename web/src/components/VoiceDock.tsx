import { Mic, Volume2 } from "lucide-react";

export function VoiceDock() {
  return (
    <div className="voice-dock print:hidden" role="complementary" aria-label="Voice interface">
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          className="voice-btn"
          disabled
          title="Voice interface"
          aria-label="Speaker"
        >
          <Volume2 size={16} />
        </button>
        <button
          type="button"
          className="voice-btn"
          disabled
          title="Voice interface"
          aria-label="Microphone"
        >
          <Mic size={16} />
        </button>
      </div>
      <p className="voice-caption truncate text-[11px] text-zinc-500">&nbsp;</p>
    </div>
  );
}
