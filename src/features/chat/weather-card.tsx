import { Cloud, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, type LucideIcon, Sun } from "lucide-react";
import { createElement } from "react";
import type { Weather } from "@/shared/chat";

/** 앞에 있는 것부터 맞춰 본다 */
const ICONS: [RegExp, LucideIcon][] = [
  [/뇌우/, CloudLightning],
  [/눈/, CloudSnow],
  [/비|소나기/, CloudRain],
  [/안개/, CloudFog],
  [/구름/, CloudSun],
  [/맑음/, Sun],
];

/** 바로 옆에 같은 글이 있으면 hidden으로 두 번 읽지 않게 한다 */
function ConditionIcon({ condition, hidden, className }: { condition: string; hidden?: boolean; className: string }) {
  const icon = ICONS.find(([pattern]) => pattern.test(condition))?.[1] ?? Cloud;
  return createElement(icon, { className, ...(hidden ? { "aria-hidden": true } : { role: "img", "aria-label": condition }) });
}

const weekday = new Intl.DateTimeFormat("ko-KR", { weekday: "short", timeZone: "UTC" });
const degree = (value: number) => `${Math.round(value)}°`;

/** 날씨 서비스가 준 값을 그대로 보여준다. AI가 숫자를 잘못 옮겨 적어도 여기서 확인할 수 있다. */
export function WeatherCard({ weather: { place, current, days } }: { weather: Weather }) {
  return (
    <section aria-label={`${place} 날씨`} className="w-full max-w-sm rounded-xl border bg-card p-3">
      <h3 className="font-semibold wrap-anywhere">{place}</h3>
      <p className="mt-1 flex flex-wrap items-center gap-x-2">
        <ConditionIcon hidden condition={current.condition} className="size-6 shrink-0 text-primary" />
        <span className="text-2xl font-semibold tabular-nums">{degree(current.temperature)}</span>
        <span>{current.condition}</span>
        <span className="text-sm text-muted-foreground">체감 {degree(current.feelsLike)}</span>
      </p>
      <ol aria-label="7일 예보" className="mt-3 grid grid-cols-7 border-t pt-2 text-center text-sm tabular-nums">
        {days.map(({ date, condition, min, max }, index) => (
          <li key={date} title={condition} className="flex flex-col items-center gap-0.5">
            <span className="text-xs text-muted-foreground">{index === 0 ? "오늘" : weekday.format(new Date(date))}</span>
            <ConditionIcon condition={condition} className="my-0.5 size-4.5" />
            <span>
              <span className="sr-only">최고 </span>
              {degree(max)}
            </span>
            <span className="text-muted-foreground">
              <span className="sr-only">최저 </span>
              {degree(min)}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
