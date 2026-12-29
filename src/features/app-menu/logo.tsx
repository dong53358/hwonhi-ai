import Image from "next/image";
import Link from "next/link";

/** 아이콘과 이름. 누르면 새 대화가 열린다. 왼쪽 메뉴를 접으면 아이콘만 보인다. */
export function Logo({ onClick }: { onClick?: () => void }) {
  return (
    <Link
      href="/chat"
      title="새 대화"
      onClick={onClick}
      className="flex h-11 items-center gap-2 rounded-lg px-2 text-lg font-semibold outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <Image src="/icon.svg" alt="" width={28} height={28} className="shrink-0" />
      <span className="folded:sr-only">훤히</span>
    </Link>
  );
}
