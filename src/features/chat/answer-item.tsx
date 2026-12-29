import { Ban, ExternalLink, TriangleAlert } from "lucide-react";
import type { Grounds } from "@/shared/chat";
import { hostOf } from "@/shared/format";
import { citedSources } from "./cited-sources";
import { WeatherCard } from "./weather-card";

type Props = Grounds & {
  text: string;
  /** 아직 쓰는 중이거나 끝까지 받지 못했으면 null */
  traceId: string | null;
  /** 사용자가 중단해 쓰다 만 답변인지. 쓰기 전에 중단했으면 text가 비어 있다. */
  stopped: boolean;
};

export function AnswerItem({ text, traceId, sources, searchFailed, weather, weatherFailed, pages, stopped }: Props) {
  const cited = text ? citedSources(text, sources ?? []) : [];
  const unopened = pages?.filter((page) => page.result === "failed").length ?? 0;
  return (
    <div className="flex max-w-[85%] flex-col items-start self-start">
      {weather && weather.length > 0 && (
        <div className="mb-2 flex w-full flex-col gap-2">
          {weather.map((w) => (
            <WeatherCard key={w.place} weather={w} />
          ))}
          <p className="px-1 text-xs text-muted-foreground">
            날씨 자료:{" "}
            <a href="https://open-meteo.com/" target="_blank" rel="noreferrer" className="rounded-sm underline underline-offset-4 outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50">
              Open-Meteo
            </a>
          </p>
        </div>
      )}
      {weatherFailed && text && (
        <Failure>{weather ? "일부 지역의 날씨를 확인하지 못했어요." : "날씨를 확인하지 못해 AI가 알고 있는 내용으로 답했어요."}</Failure>
      )}
      {searchFailed && text && <Failure>웹을 검색하지 못해 AI가 알고 있는 내용으로 답했어요.</Failure>}
      {unopened > 0 && text && <Failure>{unopened === pages?.length ? "주신 주소를 열지 못했어요." : "주신 주소 중 일부를 열지 못했어요."}</Failure>}
      {pages?.some((page) => page.result === "cut") && text && (
        <p className="mb-1.5 px-1 text-sm break-keep text-muted-foreground">문서가 길어 앞부분만 읽었어요.</p>
      )}
      {text && <p className="rounded-xl bg-secondary px-4 py-2.5 leading-relaxed wrap-anywhere whitespace-pre-wrap">{text}</p>}
      {stopped && (
        <p className="mt-1.5 flex items-center gap-1.5 px-1 text-sm text-muted-foreground">
          <Ban aria-hidden className="size-4 shrink-0" />
          중단함
        </p>
      )}
      {cited.length > 0 && (
        <section aria-label="출처" className="mt-2 w-full px-1 text-sm">
          <h3 className="text-muted-foreground">출처</h3>
          <ol className="mt-0.5">
            {cited.map(({ title, url, number }) => (
              <li key={number} className="flex min-w-0 gap-1.5">
                <span className="shrink-0 py-1 text-muted-foreground tabular-nums">[{number}]</span>
                <a
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                  className="flex min-w-0 gap-1.5 rounded-sm py-1 underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <span className="truncate">{title}</span>
                  <span className="max-w-40 shrink-0 truncate text-muted-foreground">{hostOf(url)}</span>
                </a>
              </li>
            ))}
          </ol>
        </section>
      )}
      {/* 대화와 실행 과정을 나란히 볼 수 있게 새 탭으로 연다 */}
      {traceId && (
        <a
          href={`/traces/${traceId}`}
          target="_blank"
          className="inline-flex items-center gap-1 px-1 py-1.5 text-sm text-muted-foreground underline-offset-4 hover:underline"
        >
          실행 과정 보기
          <ExternalLink aria-label="새 탭" className="size-3.5" />
        </a>
      )}
    </div>
  );
}

function Failure({ children }: { children: string }) {
  return (
    <p className="mb-1.5 flex items-start gap-1.5 px-1 text-sm break-keep text-destructive">
      <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
      {children}
    </p>
  );
}
