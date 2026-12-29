import { eq } from "@workspace/db";
import { member } from "@workspace/db/schema";
import { db } from "@workspace/db/server";

import { assertDeletionMayGoOn, endDeletion } from "../../lib/account-deletion";
import {
  endLateSubscriptions,
  getProviderCustomerIds,
} from "../../lib/open-subscription";
import { deletePicture } from "../../lib/picture";
import { syncSubscriptionSeats } from "../../lib/server";
import { DatabaseHooks } from "../types";

const organizationIdsByDeletedUser = new WeakMap<object, string[]>();
const customerIdsByDeletedUser = new WeakMap<object, string[]>();

export const deleteUser = {
  before: async (user, ctx) => {
    // The last guard: whoever removes an account asks this before they start.
    await assertDeletionMayGoOn(user.id, ctx);

    customerIdsByDeletedUser.set(user, await getProviderCustomerIds(user.id));

    const memberships = await db
      .select({ organizationId: member.organizationId })
      .from(member)
      .where(eq(member.userId, user.id));

    organizationIdsByDeletedUser.set(user, [
      ...new Set(memberships.map((membership) => membership.organizationId)),
    ]);
  },
  after: async (user) => {
    endDeletion(user.id);
    await endLateSubscriptions(customerIdsByDeletedUser.get(user) ?? []);
    customerIdsByDeletedUser.delete(user);
    await deletePicture({ avatar: user.image, ownerId: user.id });

    const organizationIds = organizationIdsByDeletedUser.get(user);
    organizationIdsByDeletedUser.delete(user);

    await Promise.all(
      organizationIds?.map((organizationId) =>
        syncSubscriptionSeats(organizationId),
      ) ?? [],
    );
  },
} satisfies NonNullable<DatabaseHooks["user"]>["delete"];
