import Link from "next/link";
import { Providers } from "./providers";

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <>
      <header className="border-b">
        <nav aria-label="관리자 메뉴" className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-4">
          <Link href="/" className="text-lg font-semibold">
            훤히
          </Link>
          <Link href="/admin/traces" className="py-2 hover:underline">
            실행 기록
          </Link>
          <Link href="/chat" className="py-2 hover:underline">
            채팅
          </Link>
        </nav>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
        <Providers>{children}</Providers>
      </main>
    </>
  );
}
