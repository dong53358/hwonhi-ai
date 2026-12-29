import { Mic } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { VoiceInput } from "./voice-input";

type Props = { voice: VoiceInput; label: string; className: string; iconClassName: string; disabled?: boolean };

/** 음성 인식을 지원하지 않는 브라우저에서는 보이지 않는다 */
export function MicButton({ voice, label, className, iconClassName, disabled }: Props) {
  if (!voice.supported) return null;
  return (
    <Button
      type="button"
      variant={voice.listening ? "destructive" : "ghost"}
      aria-label={label}
      aria-pressed={voice.listening}
      className={className}
      disabled={disabled}
      onClick={voice.toggle}
    >
      <Mic className={voice.listening ? `${iconClassName} animate-pulse motion-reduce:animate-none` : iconClassName} />
    </Button>
  );
}
