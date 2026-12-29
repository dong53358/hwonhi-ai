import { tool } from "@langchain/core/tools";
import { z } from "zod";
import type { Weather } from "@/shared/chat";

export type Place = { place: string; latitude: number; longitude: number };
export type FetchWeather = (place: Place, signal?: AbortSignal) => Promise<Weather>;

/** 날씨 서비스의 문제. 답변은 할 수 있으므로 그래프가 잡아서 처리한다. */
export class WeatherError extends Error {
  name = "WeatherError";
}

const TIMEOUT_MS = 10_000;
const DAYS = 7;

/** 세계기상기구(WMO)의 날씨 번호 */
const CONDITIONS: Record<number, string> = {
  0: "맑음", 1: "대체로 맑음", 2: "구름 조금", 3: "흐림",
  45: "안개", 48: "짙은 안개",
  51: "약한 이슬비", 53: "이슬비", 55: "강한 이슬비", 56: "어는 이슬비", 57: "어는 이슬비",
  61: "약한 비", 63: "비", 65: "강한 비", 66: "어는 비", 67: "어는 비",
  71: "약한 눈", 73: "눈", 75: "강한 눈", 77: "싸락눈",
  80: "약한 소나기", 81: "소나기", 82: "강한 소나기", 85: "소낙눈", 86: "강한 소낙눈",
  95: "뇌우", 96: "우박과 뇌우", 99: "우박과 뇌우",
};
const Condition = z.number().transform((code) => CONDITIONS[code] ?? "알 수 없음");

const OpenMeteoResponse = z.object({
  current: z.object({ time: z.string(), temperature_2m: z.number(), apparent_temperature: z.number(), weather_code: Condition }),
  daily: z.object({
    time: z.array(z.string()).length(DAYS),
    weather_code: z.array(Condition).length(DAYS),
    temperature_2m_max: z.array(z.number()).length(DAYS),
    temperature_2m_min: z.array(z.number()).length(DAYS),
    precipitation_probability_max: z.array(z.number().nullable()).length(DAYS),
  }),
});

/** 키 없이 쓴다. 비상업용으로만 쓸 수 있고, 화면에 출처를 표시해야 한다. */
export const fetchOpenMeteo: FetchWeather = async ({ place, latitude, longitude }, signal) => {
  const query = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
    current: "temperature_2m,apparent_temperature,weather_code",
    daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
    forecast_days: String(DAYS),
    // 날짜를 그 지역의 시간으로 나눈다
    timezone: "auto",
  });
  let response: Response;
  let body: unknown;
  try {
    response = await fetch(`https://api.open-meteo.com/v1/forecast?${query}`, {
      signal: AbortSignal.any([AbortSignal.timeout(TIMEOUT_MS), ...(signal ? [signal] : [])]),
    });
    body = await response.json().catch(() => null);
  } catch (error) {
    throw new WeatherError("날씨 서비스에 연결하지 못했습니다.", { cause: error });
  }
  if (!response.ok) throw new WeatherError(`날씨 서비스가 요청을 거절했습니다. (HTTP ${response.status})`);
  const parsed = OpenMeteoResponse.safeParse(body);
  if (!parsed.success) throw new WeatherError("날씨를 읽지 못했습니다.");
  const { current, daily } = parsed.data;
  return {
    place,
    latitude,
    longitude,
    current: { time: current.time, condition: current.weather_code, temperature: current.temperature_2m, feelsLike: current.apparent_temperature },
    days: daily.time.map((date, i) => ({
      date,
      condition: daily.weather_code[i],
      min: daily.temperature_2m_min[i],
      max: daily.temperature_2m_max[i],
      rainChance: daily.precipitation_probability_max[i],
    })),
  };
};

const PlaceSchema = z.object({
  place: z.string().describe("사용자에게 보여줄 지역 이름"),
  latitude: z.number().describe("그 지역의 위도. 네가 아는 대략의 값"),
  longitude: z.number().describe("그 지역의 경도. 네가 아는 대략의 값"),
});

export function createGetWeather(fetchWeather: FetchWeather) {
  return tool((place, config) => fetchWeather(place, config?.signal), {
    name: "getWeather",
    description: "한 지역의 현재 날씨와 오늘부터 7일 동안의 예보를 조회한다. 지역이 여럿이면 지역마다 부른다.",
    schema: PlaceSchema,
  });
}

/** AI가 넘긴 지역. 이름이 비었거나 지구에 없는 좌표면 null */
export function readPlace(args: unknown): Place | null {
  const place = PlaceSchema.safeParse(args).data;
  if (!place?.place.trim() || Math.abs(place.latitude) > 90 || Math.abs(place.longitude) > 180) return null;
  return { ...place, place: place.place.trim() };
}

const weekday = new Intl.DateTimeFormat("ko-KR", { weekday: "long", timeZone: "UTC" });

/** 날씨를 AI에게 보여줄 글로 바꾼다. AI는 요일 계산을 자주 틀려 함께 적는다. */
export function describeWeather({ place, current, days }: Weather) {
  return [
    `${place}의 날씨. 사용자는 이 내용을 카드로도 본다. 모두 옮겨 적지 말고 물어본 것만 답한다. 최저와 최고는 하루 전체의 값이라 몇 시의 기온인지는 알 수 없다.`,
    `현재(${current.time}): ${current.condition}, ${current.temperature}도, 체감 ${current.feelsLike}도`,
    ...days.map(({ date, condition, min, max, rainChance }) => {
      const rain = rainChance === null ? "" : `, 비나 눈이 올 확률 ${rainChance}%`;
      return `${date} ${weekday.format(new Date(date))}: ${condition}, 최저 ${min}도, 최고 ${max}도${rain}`;
    }),
  ].join("\n");
}
