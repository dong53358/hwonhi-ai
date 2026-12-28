import { beforeEach, expect, test, vi } from "vitest";
import { MAX_PAST_THREADS, pastThreads } from "./past-threads";

let saved: string | null;

beforeEach(() => {
  saved = null;
  vi.stubGlobal("localStorage", {
    getItem: () => saved,
    setItem: (_key: string, value: string) => {
      saved = value;
    },
  });
});

const save = (id: string, askedAt?: number) => pastThreads.save({ id, title: `질문 ${id}`, waiting: false, askedAt });
const ids = () => pastThreads.list().map((t) => t.id);

test("최근에 질문한 순서로 두고, 열어 보기만 하면 순서가 바뀌지 않는다", () => {
  save("a", 1);
  save("b", 2);
  expect(ids()).toEqual(["b", "a"]);
  save("a");
  expect(ids()).toEqual(["b", "a"]);
  save("a", 3);
  expect(ids()).toEqual(["a", "b"]);
  pastThreads.remove("a");
  expect(ids()).toEqual(["b"]);
});

test("오래된 대화부터 목록에서 뺀다", () => {
  for (let i = 0; i <= MAX_PAST_THREADS; i++) save(String(i), i);
  expect(ids()).toHaveLength(MAX_PAST_THREADS);
  expect(ids()).not.toContain("0");
});

test.each(["깨진 값", "null", '{"a":1}', '[null,{"id":1}]'])("저장된 값이 %s이면 비어 있는 것으로 본다", (value) => {
  saved = value;
  expect(pastThreads.list()).toEqual([]);
});

test("브라우저가 저장을 막아도 에러가 나지 않는다", () => {
  vi.stubGlobal("localStorage", undefined);
  save("a");
  expect(ids()).toEqual([]);
});
