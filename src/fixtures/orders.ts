export type Order = {
  id: string;
  product: string;
  amount: number;
  status: "shipping" | "delivered";
  location: string;
  /** 배송이 끝난 뒤 지난 날 수. 배송 중이면 null */
  daysSinceDelivery: number | null;
};

// 날짜를 고정하면 시간이 지나 예시 결과가 바뀌므로 지난 날 수로 적는다
export const ORDERS: Order[] = [
  { id: "1001", product: "무선 키보드", amount: 59000, status: "shipping", location: "대전 물류센터", daysSinceDelivery: null },
  { id: "1002", product: "운동화", amount: 89000, status: "delivered", location: "문 앞", daysSinceDelivery: 3 },
  { id: "1003", product: "텀블러", amount: 24000, status: "delivered", location: "경비실", daysSinceDelivery: 30 },
];
