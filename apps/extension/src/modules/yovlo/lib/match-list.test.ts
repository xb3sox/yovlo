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
    // Any other Tinder language: the words stand on both sides of the label.
    ["Sara وش تسمعين؟ آخر رسالة من Sara: وش تسمعين؟", "them", "وش تسمعين؟"],
    ["Sara وش تسمعين؟ كانت رسالتك الأخيرة: وش تسمعين؟", "me", "وش تسمعين؟"],
  ])("%s", (line, role, content) => {
    const entry = read(line);
    expect(entry?.preview).toEqual({ role, content });
    expect(entry?.isSure).toBe(true);
  });

  it("without a label, who wrote it is a guess", () => {
    const entry = read("Sara Hey you");
    expect(entry?.preview?.content).toBe("Hey you");
    expect(entry?.isSure).toBeUndefined();
  });
});
