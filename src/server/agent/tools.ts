import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { ORDERS } from "@/fixtures/orders";
import { POLICIES } from "@/fixtures/policies";

export class OrderNotFoundError extends Error {
  name = "OrderNotFoundError";
}

/** 가짜 데이터는 바로 응답하므로, 타임라인을 볼 수 있게 일부러 늦춘다 */
async function simulateLatency() {
  const ms = Number(process.env.TOOL_DELAY_MS ?? 0);
  if (ms > 0) await new Promise((resolve) => setTimeout(resolve, ms));
}

export const getOrder = tool(
  async ({ orderId }) => {
    await simulateLatency();
    const order = ORDERS.find((o) => o.id === orderId);
    if (!order) throw new OrderNotFoundError(`주문 ${orderId}을(를) 찾을 수 없습니다.`);
    return order;
  },
  {
    name: "getOrder",
    description: "주문번호로 주문과 배송 상태를 조회한다",
    schema: z.object({ orderId: z.string() }),
  },
);

export const searchPolicy = tool(
  async ({ query }) => {
    await simulateLatency();
    return POLICIES.filter((p) => p.keywords.some((k) => query.includes(k))).map(
      ({ title, content }) => ({ title, content }),
    );
  },
  {
    name: "searchPolicy",
    description: "환불·교환 규정을 검색한다",
    schema: z.object({ query: z.string() }),
  },
);

/** 같은 예시를 반복해서 볼 수 있도록 주문 데이터는 바꾸지 않는다 */
export const refundOrder = tool(
  async ({ orderId, amount }) => {
    await simulateLatency();
    return { orderId, amount, refunded: true };
  },
  {
    name: "refundOrder",
    description: "승인된 주문을 환불 처리한다",
    schema: z.object({ orderId: z.string(), amount: z.number() }),
  },
);
