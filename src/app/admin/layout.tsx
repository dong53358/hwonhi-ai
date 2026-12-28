import { TopBar } from "@/features/app-menu/top-bar";
import { Providers } from "./providers";

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <>
      <TopBar />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-4 pb-8">
        <Providers>{children}</Providers>
      </main>
    </>
  );
}
