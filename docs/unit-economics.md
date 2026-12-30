# Unit economics: YOVLO Cloud drafts

Prices checked 2026-12-22: plans from `DECISIONS.md` (2026-12-16), model price from
[OpenAI](https://developers.openai.com/api/docs/models/gpt-6-luna).

What one YOVLO Plus user (plan id `premium`) can cost us in AI calls, and whether the caps keep that
inside the price. Cloud drafts are the only per-use cost: local keys, Ollama
and Chrome's built-in model cost us nothing.

## Guards in code

| Guard            | Value                                   | Where                                      |
| ---------------- | --------------------------------------- | ------------------------------------------ |
| Input per draft  | ≤ 11,500 chars, oldest messages cut     | `packages/api/src/modules/yovlo/limits.ts` |
| Output per draft | ≤ `YOVLO_DRAFT_MAX_OUTPUT_TOKENS` (512) | `packages/api/src/modules/yovlo/router.ts` |
| Drafts per user  | 60 / 10 min, 600 / day, 750 / 30 days   | `packages/api/src/modules/yovlo/limits.ts` |

The caps are rolling windows in Postgres (`yovlo_draft_call`), shared by every
server instance; a draft past any cap gets `429` and never reaches the model.
A draft that fails on our side is given back. To bound what failures can ask of
the model, a user gets 10 per 10 minutes, then `503` without a call (`FAILED_DRAFTS`);
requests sent at once can overshoot that up to the 60 / 10 min cap.

## Free drafts

Every verified account gets 20 once (`FREE_DRAFTS`), at $0.10 / $0.50 per 1M tokens. The bound
is an estimate at one token per character; rare symbols can take more:

| Per account                               | Typical | Hostile (bound) |
| ----------------------------------------- | ------- | --------------- |
| 20 answers, once                          | $0.007  | $0.03           |
| Tries without an answer, up to 30 per day | $0.011  | ~$0.04 / day    |

Every call that may have been billed is such a try: over 30 seconds, the panel
left, a broken connection, nothing to show. Drafts being written count towards
the 30, and the SDK never asks again for a free draft. A call the provider
refused, or that never reached it, is normally not billed and not a try
(`isNotBilled`).

On a plan, a draft that fits any chat is asked for once more: a second counted
draft. A free draft never is.

The AI provider's own monthly budget is the last stop for all accounts together.

## Cost per draft

With `P_in` and `P_out` the model's price in USD per 1M input and output
tokens (`YOVLO_DRAFT_MODEL`, default `gpt-6-luna`):

```
cost(draft) = in_tokens × P_in / 1e6 + out_tokens × P_out / 1e6
```

| Draft           | Input tokens | Output tokens | Basis                                                      |
| --------------- | ------------ | ------------- | ---------------------------------------------------------- |
| Typical (est.)  | 2,000        | 300           | profile + last messages + style rules; three short options |
| Full, Arabic    | 5,900        | 512           | 11,750 chars at 2 chars/token, output cap                  |
| Hostile (bound) | 11,750       | 512           | 11,750 chars at ≤ 1 token/char (crafted input), output cap |

The 11,750 are the 11,500 above plus our own rules. A normal chat sends about 4,000, and one
of 20 long messages about 11,500 (measured 2026-12-28), so real drafts lose nothing.

The server caps characters, not tokens, so only the hostile row is a hard
bound per draft (rare symbols can exceed 1 token/char; a server-side token
count would make it exact).

Reasoning models count reasoning tokens as output, so the 512 cap bounds
those too. Drafts ask for low effort (`router.ts`; the panel does the same for
the user's own OpenAI key). The saving is not measured yet, so the rows above
still assume the full cap. If drafts come back empty, raise the cap.

## Per-user cost per month

Drafts per month are estimates until we have Cloud telemetry; the cap rows
are bounds.

| User                | Drafts / month | Tokens in / out (M) | Cost                    |
| ------------------- | -------------- | ------------------- | ----------------------- |
| p50 (est.)          | 150            | 0.30 / 0.045        | 0.30 P_in + 0.045 P_out |
| p95 (est.)          | 600            | 1.20 / 0.18         | 1.20 P_in + 0.18 P_out  |
| Cap, typical drafts | 750            | 1.5 / 0.225         | 1.5 P_in + 0.225 P_out  |
| Cap, full Arabic    | 750            | 4.43 / 0.384        | 4.43 P_in + 0.384 P_out |
| Cap, hostile        | 750            | 8.81 / 0.384        | 8.81 P_in + 0.384 P_out |

Before this guard the bound was 600/day ≈ 18,000 drafts a month with no
output cap: 24× the current cap.

## Margin per plan (net of fees)

Stripe: 2.9% + $0.30 per charge. Store plans (mobile) pay 15–30% instead.

| Plan                                | Price       | Net / month               | 30% of net (cap budget) |
| ----------------------------------- | ----------- | ------------------------- | ----------------------- |
| Premium monthly                     | $9.99       | $9.40                     | $2.82                   |
| Premium yearly                      | $59.99 / yr | $4.83                     | $1.45                   |
| Regional monthly                    | $4.99       | $4.55                     | $1.36                   |
| Regional yearly                     | $29.99 / yr | $2.40                     | $0.72                   |
| Premium lifetime (mobile, one-time) | $199        | n/a: no recurring revenue | see below               |

Margin per plan = net / month − cost(user). The budget in `CONSTRAINTS.md` is
the full-price **yearly** plan: ≤ $1.45/month. Regional yearly is tighter still: $0.72.
Fees not counted here: Stripe Billing, Stripe Tax, international cards and currency conversion.

### Cap check

`gpt-6-luna` costs $0.10 / $0.50 per 1M input / output tokens. At the 750-draft cap:

| Drafts          | Cost / month | Yearly budget ($1.45) | Regional yearly ($0.72) | Cap that fits yearly / regional |
| --------------- | ------------ | --------------------- | ----------------------- | ------------------------------- |
| Typical (est.)  | $0.26        | Fits                  | Fits                    | 4,142 / 2,057                   |
| Full, Arabic    | $0.63        | Fits                  | Fits                    | 1,714 / 851                     |
| Hostile (bound) | $1.07        | Fits                  | **Over**                | 1,013 / 503                     |

Every draft at full size fits the budget. On regional yearly, only crafted input goes over the
30% share, and still costs less than the plan earns ($2.40).

**Open (owner):** recheck with real usage before the store launch. The lifetime plan has no monthly
revenue: either drop Cloud from lifetime or budget it from the $199.
