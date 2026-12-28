"use client";

import { Dialog } from "@base-ui/react/dialog";
import { ChevronDown, ListTree, Menu, PanelLeftClose, PanelLeftOpen, SquarePen, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useId, useLayoutEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { chatControls, useChatBusy } from "@/features/chat/chat-controls";
import { savedNickname, useNickname } from "@/features/chat/nickname";
import { NicknameMenu } from "@/features/chat/nickname-form";
import { PastThreadsList } from "@/features/chat/past-threads-list";
import { togglePastThreads, usePastThreadsOpen } from "@/features/chat/past-threads-open";
import { savedThread, useSavedThread } from "@/features/chat/saved-thread";
import { toggleSidebar, watchDisplay } from "./display-settings";

const ITEM =
  "flex h-11 w-full shrink-0 cursor-pointer items-center gap-3 rounded-lg px-3 text-left outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 aria-[current]:bg-secondary aria-[current]:font-medium [&_svg]:size-5 [&_svg]:shrink-0";
/** 접으면 아이콘만 보이지만 화면 읽기 프로그램은 이름을 읽는다 */
const LABEL = "truncate folded:sr-only";

/** 넓은 화면의 왼쪽 메뉴. 접으면 아이콘만 남는다. */
export function Sidebar() {
  useLayoutEffect(watchDisplay, []);
  return (
    <aside
      data-app-sidebar
      className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col overflow-hidden border-r bg-card p-2 transition-[width] duration-200 motion-reduce:transition-none md:flex folded:w-15.25"
    >
      <div className="mb-2 flex shrink-0 items-center justify-between">
        <Link href="/" className="rounded-lg px-3 py-1 text-lg font-semibold outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 folded:hidden">
          훤히
        </Link>
        <Button variant="ghost" className="size-11 [&_svg]:size-5" onClick={toggleSidebar}>
          <PanelLeftClose aria-hidden className="folded:hidden" />
          <PanelLeftOpen aria-hidden className="hidden folded:block" />
          <span className="sr-only folded:hidden">메뉴 접기</span>
          <span className="sr-only hidden folded:block">메뉴 펼치기</span>
        </Button>
      </div>
      <MenuItems />
    </aside>
  );
}

function MenuItems({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const router = useRouter();
  const busy = useChatBusy();
  const nickname = useNickname();
  const threadId = useSavedThread();
  const pastOpen = usePastThreadsOpen();
  const pastId = useId();
  const currentId = pathname === "/chat" ? threadId : null;

  // 채팅 화면이 아니면 무엇을 열지 저장해 두고 옮겨 간다. 채팅 화면은 열릴 때 저장된 대화를 불러온다.
  function openThread(id: string) {
    onNavigate?.();
    if (id === currentId) return;
    const chat = chatControls.get();
    if (chat) return chat.openThread(id);
    savedThread.set(id);
    router.push("/chat");
  }

  function startNew() {
    onNavigate?.();
    const chat = chatControls.get();
    if (chat) return chat.reset();
    savedThread.clear();
    router.push("/chat");
  }

  return (
    <>
      <nav aria-label="메뉴" className="flex shrink-0 flex-col gap-1">
        <button type="button" title="새 대화" disabled={busy} onClick={startNew} className={ITEM}>
          <SquarePen aria-hidden />
          <span className={LABEL}>새 대화</span>
        </button>
        <Link
          href="/admin/traces"
          title="실행 기록"
          aria-current={pathname === "/admin/traces" ? "page" : pathname.startsWith("/admin/traces/") ? "true" : undefined}
          onClick={onNavigate}
          className={ITEM}
        >
          <ListTree aria-hidden />
          <span className={LABEL}>실행 기록</span>
        </Link>
      </nav>
      <nav aria-label="지난 대화" className="mt-3 flex min-h-0 flex-1 flex-col border-t pt-3 folded:hidden">
        <button
          type="button"
          aria-expanded={pastOpen}
          aria-controls={pastId}
          onClick={togglePastThreads}
          className="mb-1 flex h-9 w-full shrink-0 cursor-pointer items-center justify-between rounded-lg px-3 text-sm text-muted-foreground outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          지난 대화
          <ChevronDown aria-hidden className={`size-4 transition-transform motion-reduce:transition-none ${pastOpen ? "" : "-rotate-90"}`} />
        </button>
        <div id={pastId} hidden={!pastOpen} className="min-h-0 overflow-y-auto [scrollbar-width:thin]">
          <PastThreadsList disabled={busy} currentId={currentId} onSelect={openThread} />
        </div>
      </nav>
      {/* 닉네임은 첫 대화를 시작할 때 정한다 */}
      {nickname && (
        <div className="mt-auto shrink-0 border-t pt-2">
          <NicknameMenu nickname={nickname} onChange={savedNickname.set} className={ITEM} labelClassName={LABEL} />
        </div>
      )}
    </>
  );
}

/** 좁은 화면에서 왼쪽 메뉴를 여는 버튼 */
export function MobileMenu() {
  const [open, setOpen] = useState(false);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger render={<Button variant="ghost" aria-label="메뉴 열기" className="-ml-3 size-11 md:hidden [&_svg]:size-5" />}>
        <Menu aria-hidden />
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-20 bg-black/40 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0 motion-reduce:transition-none md:hidden" />
        <Dialog.Popup className="fixed inset-y-0 left-0 z-20 flex w-72 max-w-[85vw] flex-col border-r bg-card p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] outline-none transition-transform duration-200 data-ending-style:-translate-x-full data-starting-style:-translate-x-full motion-reduce:transition-none md:hidden">
          <div className="mb-2 flex shrink-0 items-center justify-between">
            <Dialog.Title className="px-3 text-lg font-semibold">
              <Link href="/" onClick={() => setOpen(false)}>
                훤히
              </Link>
            </Dialog.Title>
            <Dialog.Close render={<Button variant="ghost" aria-label="메뉴 닫기" className="size-11 [&_svg]:size-5" />}>
              <X aria-hidden />
            </Dialog.Close>
          </div>
          <MenuItems onNavigate={() => setOpen(false)} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
