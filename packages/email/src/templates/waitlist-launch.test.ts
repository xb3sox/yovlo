import { describe, expect, it } from "vitest";

import { getTemplate } from ".";
import { EmailTemplate } from "../types";

const URL = "https://yovlo.test/ar";
const UNSUBSCRIBE_URL =
  "https://yovlo.test/ar/waitlist/unsubscribe?token=3f1c2b8e";

describe.each(["en", "ar"])("waitlist launch email (%s)", (locale) => {
  const render = () =>
    getTemplate({
      id: EmailTemplate.WAITLIST_LAUNCH,
      locale,
      variables: { url: URL, unsubscribeUrl: UNSUBSCRIBE_URL },
    });

  it("is translated, with its own reason and an unsubscribe link", async () => {
    const { subject, text, html } = await render();
    expect({ subject, text }).toMatchSnapshot();
    expect(html).toContain(`href="${UNSUBSCRIBE_URL}"`);
    expect(html).toContain(`dir="${locale === "ar" ? "rtl" : "ltr"}"`);
    expect(html).toContain("https://yovlo.test/images/email-icon.png");
    expect(text).not.toMatch(/lifecycle\.|footer\./);
    expect(text).not.toContain("you have a YOVLO account");
  });
});
