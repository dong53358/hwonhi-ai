import { Popover } from "@base-ui/react/popover";
import { cn } from "cn";
import { Mail } from "lucide-react";
import { useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { EMAIL } from "@/shared/contact";

const GITHUB = "https://github.com/dong53358";

/** 만든 사람의 GitHub과 메일. 왼쪽 메뉴를 접으면 세로로 놓인다. */
export function Contact() {
  return (
    <div className="flex gap-1 folded:flex-col">
      <a href={GITHUB} target="_blank" rel="noreferrer" title="만든 사람의 GitHub" className={cn(buttonVariants({ variant: "ghost" }), "size-11")}>
        <GitHubMark />
        <span className="sr-only">만든 사람의 GitHub (새 탭)</span>
      </a>
      <CopyEmail />
    </div>
  );
}

/** 누르면 바로 주소를 복사한다. 복사가 막힌 브라우저에서도 알 수 있게 주소를 함께 보여준다. */
function CopyEmail() {
  const [message, setMessage] = useState("");

  async function copy() {
    setMessage("");
    try {
      await navigator.clipboard.writeText(EMAIL);
      setMessage("이메일 주소를 복사했어요");
    } catch {
      setMessage("복사하지 못했어요. 직접 복사해 주세요");
    }
  }

  return (
    <Popover.Root onOpenChange={(open) => open && void copy()}>
      <Popover.Trigger title="이메일 주소 복사" render={<Button variant="ghost" className="size-11" />}>
        <Mail aria-hidden className="size-5" />
        <span className="sr-only">만든 사람의 이메일 주소 복사</span>
      </Popover.Trigger>
      <Popover.Portal>
        {/* 좁은 화면의 메뉴(z-20)보다 위에 뜬다 */}
        <Popover.Positioner side="top" align="start" sideOffset={4} collisionPadding={16} className="z-30">
          <Popover.Popup aria-label="이메일 주소" className="max-w-[calc(100vw-2rem)] rounded-xl border bg-card px-4 py-3 text-sm shadow-lg outline-none">
            <p className="font-medium select-all">{EMAIL}</p>
            <p role="status" className="mt-0.5 min-h-5 text-muted-foreground">
              {message}
            </p>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

/** lucide에는 회사 로고가 없어 GitHub이 공개한 로고를 그린다 */
function GitHubMark() {
  return (
    <svg aria-hidden viewBox="0 0 16 16" fill="currentColor" className="size-5">
      <path d="M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z" />
    </svg>
  );
}
