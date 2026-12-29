import { type RefObject, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { MAX_QUESTION_LENGTH } from "@/shared/chat";

/** TypeScript에 아직 없는 브라우저 음성 인식의 타입. 쓰는 것만 적는다. */
type Recognition = {
  lang: string;
  interimResults: boolean;
  onstart: (() => void) | null;
  onresult: ((event: { results: SpeechRecognitionResultList }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  /** 그만 듣고, 들은 데까지의 결과를 마저 준다 */
  stop(): void;
  /** 결과를 버리고 끝낸다 */
  abort(): void;
};
type RecognitionWindow = Window & { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };

const NOT_HEARD = "말소리가 들리지 않았어요. 다시 눌러 말해 주세요.";
const FAILED = "음성 입력을 하지 못했어요. 잠시 뒤에 다시 시도해 주세요.";
const ERRORS: Record<string, string> = {
  "no-speech": NOT_HEARD,
  "not-allowed": "마이크를 쓸 수 없어요. 브라우저의 마이크 권한을 확인해 주세요.",
  "service-not-allowed": "마이크를 쓸 수 없어요. 브라우저의 마이크 권한을 확인해 주세요.",
  "audio-capture": "마이크를 찾지 못했어요. 연결을 확인해 주세요.",
};

const recognizer = () => {
  const { SpeechRecognition, webkitSpeechRecognition } = window as RecognitionWindow;
  return SpeechRecognition ?? webkitSpeechRecognition;
};
const subscribe = () => () => {};

/** 마지막으로 마이크를 켠 칸의 듣기를 끝낸다. 칸이 여러 개여도 말한 내용이 한 칸에만 들어가게 한다. */
let cancelLast: (() => void) | null = null;

export type VoiceInput = ReturnType<typeof useVoiceInput>;

/** 말을 글자로 바꿔 입력칸에 쓰던 글 뒤에 붙인다. 말하는 동안 여러 번 바꾼다. */
export function useVoiceInput(input: RefObject<HTMLInputElement | HTMLTextAreaElement | null>, value: string, setValue: (value: string) => void) {
  // 서버는 알 수 없으므로 브라우저가 화면을 넘겨받은 뒤에 버튼이 나타난다
  const supported = useSyncExternalStore(subscribe, () => recognizer() !== undefined, () => false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const current = useRef<Recognition | null>(null);

  /** 바로 끝낸다. 늦게 온 결과가 글을 바꾸지 않는다. */
  const cancel = useCallback(() => {
    const recognition = current.current;
    current.current = null;
    if (recognition) {
      recognition.onstart = recognition.onresult = recognition.onerror = recognition.onend = null;
      recognition.abort();
    }
    setListening(false);
    setError(null);
  }, []);

  useEffect(() => cancel, [cancel]);

  // 말이 길어지면 방금 한 말이 보이게 한다
  useEffect(() => {
    if (listening) input.current?.scrollTo({ left: input.current.scrollWidth, top: input.current.scrollHeight });
  }, [input, value, listening]);

  function toggle() {
    if (current.current) {
      current.current.stop();
      return;
    }
    const Recognizer = recognizer();
    if (!Recognizer) return;
    cancelLast?.();
    cancelLast = cancel;
    const recognition = new Recognizer();
    // 줄바꿈으로 끝나면 그 줄에서 이어 쓴다
    const prefix = !value || /\s$/.test(value) ? value : `${value} `;
    let heard = false;
    let failure: string | null = null;
    recognition.lang = "ko-KR";
    recognition.interimResults = true;
    // 권한을 묻는 동안은 아직 듣는 것이 아니다
    recognition.onstart = () => setListening(true);
    recognition.onresult = ({ results }) => {
      const text = Array.from(results, (result) => result[0].transcript).join("").trim();
      if (!text) return;
      heard = true;
      // maxLength는 직접 쓰는 글만 막는다
      setValue((prefix + text).slice(0, MAX_QUESTION_LENGTH));
    };
    recognition.onerror = ({ error }) => {
      failure = ERRORS[error] ?? FAILED;
    };
    recognition.onend = () => {
      current.current = null;
      setListening(false);
      // 아무 말도 듣지 못했는데 에러 없이 끝내는 브라우저도 있다
      setError(failure ?? (heard ? null : NOT_HEARD));
    };
    setError(null);
    current.current = recognition;
    try {
      recognition.start();
    } catch {
      cancel();
      setError(FAILED);
    }
  }

  return { supported, listening, error, toggle, cancel };
}
