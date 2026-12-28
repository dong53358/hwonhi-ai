"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  isFiltered,
  MAX_SEARCH_LENGTH,
  NO_FILTER,
  STATUS_FILTERS,
  type StatusFilter,
  toSearch,
  type TraceFilter,
} from "@/shared/trace-filter";

const HOUR = 60 * 60 * 1000;
const FIELD = "h-10 rounded-lg border border-input bg-card px-2.5 outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50";

/** 지금부터 ms만큼 앞선 한국 시각. 형식은 2026-12-28T09:30 */
const koreanTimeBefore = (ms: number) => new Date(Date.now() - ms + 9 * HOUR).toISOString().slice(0, 16);
const startOfDay = (time: string) => `${time.slice(0, 10)}T00:00`;

const PRESETS = [
  { label: "최근 1시간", from: () => koreanTimeBefore(HOUR) },
  { label: "오늘", from: () => startOfDay(koreanTimeBefore(0)) },
  { label: "최근 7일", from: () => startOfDay(koreanTimeBefore(6 * 24 * HOUR)) },
];

const STATUS_OPTIONS: [StatusFilter | null, string][] = [
  [null, "전체"],
  ...(Object.entries(STATUS_FILTERS) as [StatusFilter, string][]),
];

/** 조건은 모두 주소에 담는다. 조건이 바뀌면 바깥에서 key로 새로 그려 입력 칸도 주소와 맞춘다. */
export function FilterBar({ filter }: { filter: TraceFilter }) {
  const router = useRouter();
  const [from, setFrom] = useState(filter.from);
  const [to, setTo] = useState(filter.to);
  const invalid = from !== null && to !== null && from > to;

  const urlOf = (change: Partial<TraceFilter>) => `/admin/traces${toSearch({ ...filter, page: 1, ...change })}`;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (invalid) return;
    const q = String(new FormData(event.currentTarget).get("q")).trim();
    router.push(urlOf({ q, from, to }));
  }

  return (
    <div className="mb-8 flex flex-col gap-3 text-sm">
      <form role="search" onSubmit={submit} className="flex flex-col gap-3">
        <div className="flex gap-2">
          <input
            type="search"
            name="q"
            defaultValue={filter.q}
            maxLength={MAX_SEARCH_LENGTH}
            aria-label="질문이나 답변 검색"
            placeholder="질문이나 답변 검색. 예: 1002"
            className={`${FIELD} min-w-0 flex-1 text-base placeholder:text-muted-foreground`}
          />
          <Button type="submit" className="h-10 px-4">
            <Search aria-hidden />
            검색
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <TimeField label="시작" value={from} defaultTime="00:00" onChange={setFrom} />
          <TimeField label="끝" value={to} defaultTime="23:59" onChange={setTo} />
          <div className="flex gap-1">
            {PRESETS.map((preset) => (
              <Button
                key={preset.label}
                type="button"
                variant="ghost"
                className="h-10"
                onClick={() => router.push(urlOf({ from: preset.from(), to: null }))}
              >
                {preset.label}
              </Button>
            ))}
          </div>
        </div>
        {invalid && (
          <p role="alert" className="text-destructive">
            시작이 끝보다 늦어요. 기간을 다시 골라 주세요.
          </p>
        )}
      </form>
      <div className="flex flex-wrap items-center gap-1">
        <nav aria-label="상태" className="flex flex-wrap gap-1">
          {STATUS_OPTIONS.map(([status, label]) => (
            <Link
              key={label}
              href={urlOf({ status })}
              aria-current={status === filter.status ? "true" : undefined}
              className={buttonVariants({ variant: status === filter.status ? "secondary" : "ghost", className: "h-10 px-3" })}
            >
              {label}
            </Link>
          ))}
        </nav>
        {isFiltered(filter) && (
          <Link href={`/admin/traces${toSearch(NO_FILTER)}`} className={buttonVariants({ variant: "link", className: "ml-auto h-10" })}>
            조건 지우기
          </Link>
        )}
      </div>
    </div>
  );
}

type TimeFieldProps = {
  label: string;
  value: string | null;
  /** 날짜만 골랐을 때의 시각 */
  defaultTime: string;
  onChange: (value: string | null) => void;
};

function TimeField({ label, value, defaultTime, onChange }: TimeFieldProps) {
  const [date, time] = value?.split("T") ?? ["", ""];
  return (
    <fieldset className="flex items-center gap-1.5">
      <legend className="sr-only">{label}</legend>
      <span aria-hidden className="text-muted-foreground">
        {label}
      </span>
      <input
        type="date"
        aria-label={`${label} 날짜`}
        value={date}
        max="2999-12-31"
        onChange={(event) => onChange(event.target.value ? `${event.target.value}T${time || defaultTime}` : null)}
        className={FIELD}
      />
      <input
        type="time"
        aria-label={`${label} 시각`}
        value={time}
        disabled={!date}
        onChange={(event) => onChange(`${date}T${event.target.value || defaultTime}`)}
        className={FIELD}
      />
    </fieldset>
  );
}
