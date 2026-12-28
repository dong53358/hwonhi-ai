import { Button } from "@/components/ui/button";
import type { RefundApprovalRequest } from "@/shared/chat";

type Props = {
  approval: RefundApprovalRequest;
  /** 아직 고르지 않았으면 null */
  decision: boolean | null;
  onDecide: (approved: boolean) => void;
};

export function ApprovalCard({ approval, decision, onDecide }: Props) {
  return (
    <section aria-label="환불 승인" className="w-full max-w-sm rounded-xl border bg-card p-4">
      <h2 className="font-semibold">
        {decision === null ? "이 주문을 환불할까요?" : decision ? "환불을 승인했어요" : "환불을 거절했어요"}
      </h2>
      <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-[0.9375rem]">
        <dt className="text-muted-foreground">주문번호</dt>
        <dd className="text-right tabular-nums">{approval.orderId}</dd>
        <dt className="text-muted-foreground">상품</dt>
        <dd className="text-right">{approval.product}</dd>
        <dt className="text-muted-foreground">환불 금액</dt>
        <dd className="text-right font-semibold tabular-nums">{approval.amount.toLocaleString("ko-KR")}원</dd>
      </dl>
      {decision === null && (
        <>
          <p className="mt-4 rounded-lg bg-waiting px-3 py-2 text-sm text-waiting-foreground">
            결정할 때까지 상담이 멈춰 있어요.
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button variant="outline" className="h-11 text-base" onClick={() => onDecide(false)}>
              거절
            </Button>
            <Button className="h-11 text-base" onClick={() => onDecide(true)}>
              승인
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
