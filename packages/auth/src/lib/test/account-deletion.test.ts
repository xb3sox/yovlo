import { expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  organizations: vi.fn<() => Promise<string[]>>(),
  findSubscriptionsToEnd: vi.fn<() => Promise<string[] | null>>(),
  endSubscription: vi.fn<(id: string) => Promise<void>>(),
}));
vi.mock("../server", () => ({
  getOrganizationsBlockingAccountDeletion: mocks.organizations,
}));
vi.mock("../open-subscription", () => ({
  findSubscriptionsToEnd: mocks.findSubscriptionsToEnd,
  endSubscription: mocks.endSubscription,
}));

const { assertAccountCanBeDeleted, assertDeletionMayGoOn } =
  await import("../account-deletion");

it("no deletion goes on while another one cannot end the plan", async () => {
  mocks.organizations.mockResolvedValue([]);
  mocks.findSubscriptionsToEnd.mockResolvedValue(["sub"]);
  await assertAccountCanBeDeleted("me");

  // The first one waits for the database while the second one asks Stripe.
  const late: { answer?: () => void; fail?: () => void } = {};
  mocks.organizations.mockReturnValueOnce(
    new Promise((resolve) => {
      late.answer = () => resolve([]);
    }),
  );
  mocks.endSubscription.mockReturnValue(
    new Promise((_, reject) => {
      late.fail = () => reject(new Error("Stripe is down"));
    }),
  );
  const both = Promise.allSettled([
    assertDeletionMayGoOn("me"),
    assertDeletionMayGoOn("me"),
  ]);
  await vi.waitFor(() => expect(mocks.endSubscription).toHaveBeenCalled());
  late.answer?.();
  await new Promise((resolve) => setTimeout(resolve, 0));
  late.fail?.();

  expect((await both).map(({ status }) => status)).toEqual([
    "rejected",
    "rejected",
  ]);
  expect(mocks.endSubscription).toHaveBeenCalledOnce();
});
