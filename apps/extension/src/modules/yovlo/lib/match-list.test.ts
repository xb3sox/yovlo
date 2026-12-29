// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import { readMatchList } from "./tinder";

const ID = "0123456789abcdef01234567";

const read = (line: string, name = "Sara") => {
  document.body.innerHTML = `<a href="/app/messages/${ID}" aria-label="${name}"><div id="link-description-1">${line}</div></a>`;
  return readMatchList(document)[0];
};

describe("a line in Tinder's chat list", () => {
  it.each([
    ["Sara Hey you Sara’s last message was: Hey you", "them", "Hey you"],
    ["Sara Hey you Your last message was: Hey you", "me", "Hey you"],
    ["Sara haha haha Sara’s last message was: haha haha", "them", "haha haha"],
  ])("%s", (line, role, content) => {
    const entry = read(line);
    expect(entry?.preview).toEqual({ role, content });
    expect(entry?.isSure).toBe(true);
  });

  // Tinder draws the badge as a picture whose title says "Verified!".
  it("leaves the badge next to the name out of the message", () => {
    const entry = read(
      `<div><span>Sara</span><svg role="img"><title>Verified!</title></svg></div><div><span>Hey you</span> <span>Your last message was: Hey you</span></div>`,
    );
    expect(entry?.preview).toEqual({ role: "me", content: "Hey you" });
  });

  // Only English labels were seen on the real page: no guess in the others.
  it.each(["Sara Hey you", "Sara وش تسمعين؟ آخر رسالة من Sara: وش تسمعين؟"])(
    "who wrote it is a guess: %s",
    (line) => {
      expect(read(line)?.preview).toBeDefined();
      expect(read(line)?.isSure).toBeUndefined();
    },
  );
});
