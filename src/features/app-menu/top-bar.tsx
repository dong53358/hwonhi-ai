"use client";

import { Moon, Sun } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { MobileMenu } from "./app-menu";
import { toggleTheme } from "./display-settings";

/** 화면마다 맨 위에 두는 줄. 제목을 넘기지 않으면 메뉴가 숨는 좁은 화면에서만 로고를 보여준다. */
export function TopBar({ children }: { children?: ReactNode }) {
  return (
    <header className="flex h-14 shrink-0 items-center justify-between px-4">
      <div className="flex min-w-0 items-center gap-1">
        <MobileMenu />
        {children ?? (
          <Link href="/" className="py-1 text-lg font-semibold md:hidden">
            훤히
          </Link>
        )}
      </div>
      <Button variant="ghost" title="화면 밝기" className="-mr-3 size-11 [&_svg]:size-5" onClick={toggleTheme}>
        <Moon aria-hidden className="dark:hidden" />
        <Sun aria-hidden className="hidden dark:block" />
        <span className="sr-only dark:hidden">어두운 화면으로</span>
        <span className="sr-only hidden dark:block">밝은 화면으로</span>
      </Button>
    </header>
  );
}
