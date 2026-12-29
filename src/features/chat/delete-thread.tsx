import { AlertDialog } from "@base-ui/react/alert-dialog";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { PastThread } from "@/shared/chat";
import { pastThreads } from "./past-threads";

type Props = {
  /** 지울지 묻고 있는 대화. null이면 닫혀 있다. */
  thread: PastThread | null;
  onClose: () => void;
  onDeleted: (id: string) => void;
  /** 닫은 뒤에 초점을 둘 곳 */
  finalFocus: () => HTMLElement | null;
};

export function DeleteThreadDialog({ thread, onClose, onDeleted, finalFocus }: Props) {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function close() {
    setError(null);
    onClose();
  }

  async function confirm() {
    if (!thread) return;
    setDeleting(true);
    setError(null);
    try {
      await pastThreads.remove(thread.id);
      onDeleted(thread.id);
      close();
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <AlertDialog.Root open={thread !== null} onOpenChange={(open) => !open && !deleting && close()}>
      <AlertDialog.Portal>
        {/* 좁은 화면의 메뉴(z-20)보다 위에 뜬다 */}
        <AlertDialog.Backdrop forceRender className="fixed inset-0 z-30 bg-black/40" />
        <AlertDialog.Popup
          finalFocus={finalFocus}
          className="fixed top-1/2 left-1/2 z-30 w-96 max-w-[calc(100vw-2rem)] -translate-1/2 rounded-xl border bg-card p-5 shadow-lg outline-none"
        >
          <AlertDialog.Title className="text-lg font-semibold">이 대화를 지울까요?</AlertDialog.Title>
          <p className="mt-2 line-clamp-2 rounded-lg bg-muted px-3 py-2 wrap-anywhere">{thread?.title}</p>
          <AlertDialog.Description className="mt-2 text-sm break-keep text-muted-foreground">
            대화와 실행 기록이 이 사이트에서 모두 지워지고, 되돌릴 수 없어요.
          </AlertDialog.Description>
          {error && (
            <p role="alert" className="mt-2 text-sm break-keep text-destructive">
              {error}
            </p>
          )}
          <div className="mt-4 flex justify-end gap-2">
            <AlertDialog.Close disabled={deleting} render={<Button variant="outline" className="h-10 px-4" />}>
              취소
            </AlertDialog.Close>
            <Button variant="destructive" className="h-10 px-4" disabled={deleting} onClick={confirm}>
              {deleting ? "지우는 중…" : "지우기"}
            </Button>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
