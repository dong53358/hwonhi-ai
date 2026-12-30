import { COUNTRY_HEADER_NAME } from "@vercel/functions/headers";
import { REGION_BLOCKED } from "@/shared/chat";

/**
 * Gemini 약관이 유료로만 제공하게 하는 유럽경제지역, 영국, 스위스.
 * 마지막 줄은 유럽연합에 속하지만 나라 코드가 따로 있는 프랑스와 핀란드의 섬과 해외 지역이다.
 */
const PAID_ONLY = new Set(
  `AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE
   IS LI NO GB CH
   AX GF GP MF MQ RE YT`.split(/\s+/),
);

/** 메시지를 화면에 그대로 보여준다 */
export class RegionBlockedError extends Error {
  name = "RegionBlockedError";
}

/** 나라는 Vercel이 접속한 IP로 알아내 헤더에 넣는다. 헤더가 없는 로컬에서는 막지 않는다. */
export const isRegionBlocked = (request: Request) => PAID_ONLY.has(request.headers.get(COUNTRY_HEADER_NAME) ?? "");

/** AI를 부르는 요청은 모두 먼저 이것을 불러야 한다 */
export function requireAllowedRegion(request: Request) {
  if (isRegionBlocked(request)) throw new RegionBlockedError(REGION_BLOCKED);
}
