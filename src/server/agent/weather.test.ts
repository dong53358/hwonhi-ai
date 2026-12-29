import { afterEach, expect, test, vi } from "vitest";
import { describeWeather, fetchOpenMeteo, readPlace, WeatherError } from "./weather";

afterEach(() => vi.restoreAllMocks());

const SEOUL = { place: "서울", latitude: 37.57, longitude: 126.98 };
const dates = Array.from({ length: 7 }, (_, i) => `2027-01-0${i + 1}`);
const body = {
  current: { time: "2027-01-01T09:00", temperature_2m: -0.5, apparent_temperature: -3.6, weather_code: 0 },
  daily: {
    time: dates,
    weather_code: [3, 71, 63, 0, 0, 0, 1234],
    temperature_2m_max: dates.map(() => 2.2),
    temperature_2m_min: dates.map(() => -6.3),
    precipitation_probability_max: [null, 90, 50, 0, 0, 0, 0],
  },
};

test("날씨 번호를 우리말로 바꾸고, AI에게는 요일도 함께 알린다", async () => {
  const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json(body));
  const weather = await fetchOpenMeteo(SEOUL);
  expect(String(fetch.mock.calls[0][0])).toMatch(/latitude=37\.57&longitude=126\.98/);
  expect(weather).toMatchObject({ ...SEOUL, current: { condition: "맑음", temperature: -0.5, feelsLike: -3.6 } });
  expect(weather.days.map((d) => d.condition)).toEqual(["흐림", "약한 눈", "비", "맑음", "맑음", "맑음", "알 수 없음"]);
  const text = describeWeather(weather);
  expect(text).toContain("2027-01-01 금요일: 흐림, 최저 -6.3도, 최고 2.2도\n");
  expect(text).toContain("2027-01-02 토요일: 약한 눈, 최저 -6.3도, 최고 2.2도, 비나 눈이 올 확률 90%");
});

test.each([
  ["거절", async () => Response.json({ error: true, reason: "limit" }, { status: 429 })],
  ["알 수 없는 응답", async () => new Response("<html>")],
  ["빠진 값", async () => Response.json({ ...body, daily: { ...body.daily, temperature_2m_max: [null] } })],
  ["연결 실패", async () => Promise.reject(new TypeError("fetch failed"))],
])("날씨 서비스의 문제는 모두 WeatherError다: %s", async (_, respond) => {
  vi.spyOn(globalThis, "fetch").mockImplementation(respond);
  await expect(fetchOpenMeteo(SEOUL)).rejects.toBeInstanceOf(WeatherError);
});

test("중단하면 날씨 요청도 멈춘다", async () => {
  const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(
    (_, init) => new Promise((_, reject) => init!.signal!.addEventListener("abort", () => reject(init!.signal!.reason))),
  );
  const controller = new AbortController();
  const asking = fetchOpenMeteo(SEOUL, controller.signal);
  controller.abort();
  await expect(asking).rejects.toBeInstanceOf(WeatherError);
  expect(fetch.mock.calls[0][1]!.signal!.aborted).toBe(true);
});

test("이름이 없거나 지구에 없는 좌표는 쓰지 않는다", () => {
  expect(readPlace({ ...SEOUL, place: " 서울 " })).toEqual(SEOUL);
  for (const patch of [{ place: " " }, { latitude: 126.98, longitude: 37.57 }, { longitude: 181 }, { latitude: "37" }]) {
    expect(readPlace({ ...SEOUL, ...patch })).toBeNull();
  }
});
