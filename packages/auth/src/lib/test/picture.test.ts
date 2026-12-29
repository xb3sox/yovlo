import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getDeleteUrl: vi.fn<(input: { path: string }) => Promise<{ url: string }>>(),
  reportFailure: vi.fn<(error: unknown, failure: object) => void>(),
  fetch: vi.fn<(url: string, init: RequestInit) => Promise<Response>>(),
}));
vi.mock("@workspace/storage/server", () => ({
  getDeleteUrl: mocks.getDeleteUrl,
}));
vi.mock("@workspace/monitoring-web/server", () => ({
  reportFailure: mocks.reportFailure,
}));

const { deletePicture } = await import("../picture");

const HOST = "https://storage.example.test";

describe("deletePicture", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubGlobal("fetch", mocks.fetch);
    mocks.getDeleteUrl.mockResolvedValue({ url: `${HOST}/signed` });
    mocks.fetch.mockResolvedValue(new Response(null, { status: 204 }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("removes the picture from the account's own folder", async () => {
    await deletePicture({ avatar: `${HOST}/avatars/me/a.png`, ownerId: "me" });

    expect(mocks.getDeleteUrl).toHaveBeenCalledExactlyOnceWith({
      path: "avatars/me/a.png",
    });
    expect(mocks.fetch).toHaveBeenCalledExactlyOnceWith(
      `${HOST}/signed`,
      expect.objectContaining({ method: "DELETE" }),
    );
    expect(mocks.reportFailure).not.toHaveBeenCalled();
  });

  it.each([
    ["no picture", null],
    ["a picture of Google", "https://google.example.test/a.png"],
    ["someone else's picture", `${HOST}/avatars/other/a.png`],
  ])("leaves %s alone", async (_, avatar) => {
    await deletePicture({ avatar, ownerId: "me" });

    expect(mocks.getDeleteUrl).not.toHaveBeenCalled();
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it("reports a refusal instead of failing", async () => {
    mocks.fetch.mockResolvedValue(new Response(null, { status: 403 }));
    await deletePicture({ avatar: `${HOST}/avatars/me/a.png`, ownerId: "me" });

    expect(mocks.reportFailure).toHaveBeenCalledExactlyOnceWith(
      expect.any(Error),
      expect.objectContaining({ code: "picture_not_deleted" }),
    );
  });
});
