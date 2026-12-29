import { beforeEach, describe, expect, it } from "vitest";

import { chatListStore, matchesQuery, normalizeName } from "./chat-list";

describe("normalizeName", () => {
  it("ignores case", () => {
    expect(normalizeName("ANA")).toBe("ana");
  });

  it("strips Spanish accents", () => {
    expect(normalizeName("José Lucía")).toBe("jose lucia");
  });

  it("strips tashkeel and tatweel and unifies alef", () => {
    expect(normalizeName("أَحْمَد")).toBe(normalizeName("احمد"));
    expect(normalizeName("إيمان")).toBe(normalizeName("ايمان"));
    expect(normalizeName("آمنة")).toBe(normalizeName("امنة"));
    expect(normalizeName("محـمد")).toBe("محمد");
  });
});

describe("matchesQuery", () => {
  it("matches case-insensitively anywhere in the name", () => {
    expect(matchesQuery("Anabel", "NAB")).toBe(true);
    expect(matchesQuery("Anabel", "zz")).toBe(false);
  });

  it("matches without accents", () => {
    expect(matchesQuery("José", "jose")).toBe(true);
    expect(matchesQuery("Jose", "josé")).toBe(true);
  });

  it("matches Arabic alef variants", () => {
    expect(matchesQuery("أحمد", "احمد")).toBe(true);
    expect(matchesQuery("احمد", "أحمد")).toBe(true);
  });

  it("trims whitespace and matches everything when empty", () => {
    expect(matchesQuery("Ana", "  ana  ")).toBe(true);
    expect(matchesQuery("Ana", "")).toBe(true);
    expect(matchesQuery("Ana", "   ")).toBe(true);
  });
});

describe("chatListStore", () => {
  beforeEach(() => chatListStore.reset());

  it("keeps state and notifies", () => {
    let calls = 0;
    const off = chatListStore.subscribe(() => calls++);
    chatListStore.set({ query: "ana" });
    expect(chatListStore.get()).toEqual({ query: "ana" });
    expect(calls).toBe(1);
    chatListStore.set({ query: "ana" });
    expect(calls).toBe(1);
    off();
  });

  it("returns a stable snapshot until it changes", () => {
    expect(chatListStore.get()).toBe(chatListStore.get());
  });

  it("resets to defaults", () => {
    chatListStore.set({ query: "x" });
    chatListStore.reset();
    expect(chatListStore.get()).toEqual({ query: "" });
  });
});
