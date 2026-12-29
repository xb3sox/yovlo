import { APIError } from "better-auth/api";

import { ACCOUNT_DELETION_BLOCKED } from "./link";
import { endSubscription, findSubscriptionsToEnd } from "./open-subscription";
import { getOrganizationsBlockingAccountDeletion } from "./server";

import type { DatabaseHooks } from "../hooks/types";
import type { GenericEndpointContext } from "better-auth";

const assertNoOrganization = async (userId: string) => {
  const blockingOrganizations = await getOrganizationsBlockingAccountDeletion({
    userId,
  });

  if (blockingOrganizations.length > 0) {
    throw new APIError("BAD_REQUEST", {
      code: ACCOUNT_DELETION_BLOCKED,
      message:
        "You cannot delete your account because you are the sole owner of one or more organizations.",
    });
  }
};

/**
 * The one answer to "may this account be deleted now?". Throws if not. Ends no
 * plan: whoever asks may still be stopped by something else.
 */
export const assertAccountCanBeDeleted = async (userId: string) => {
  await askForDeletion(userId);
};

const askForDeletion = async (userId: string): Promise<Deletion> => {
  await assertNoOrganization(userId);
  // Another request may be ending the plan now: Stripe's answer comes after.
  await deletions.get(userId)?.ending?.catch(() => undefined);
  const toEnd = await findSubscriptionsToEnd(userId);
  if (!toEnd) {
    deletions.delete(userId);
    throw openSubscription();
  }
  const deletion = { askedAt: Date.now(), toEnd };
  deletions.set(userId, deletion);
  return deletion;
};

/**
 * One deletion takes a few seconds and passes several guards in one request. Stripe is asked
 * at the first one only: a later no would leave half an account behind. What
 * is paid in between ends after the deletion (`endLateSubscriptions`).
 */
const DELETION_MS = 30_000;
const deletions = new Map<string, Deletion>();

interface Deletion {
  readonly askedAt: number;
  readonly toEnd: readonly string[];
  /** Shared by every request for this account: none goes on before it. */
  ending?: Promise<void>;
}

const openSubscription = () =>
  new APIError("BAD_REQUEST", {
    code: ACCOUNT_DELETION_BLOCKED,
    message:
      "You cannot delete your account because you have a subscription that can still charge you.",
  });

/**
 * For the guards on each row, once the deletion is certain: the same answer
 * without asking twice. The first one ends the plan. If that fails, nothing
 * is deleted. A guest who only signs in did not ask to lose a plan, so there
 * it blocks.
 */
export const assertDeletionMayGoOn = async (
  userId: string,
  ctx: GenericEndpointContext | null = null,
) => {
  // Kept in hand: another request may replace what the map holds meanwhile.
  let deletion = deletions.get(userId);
  if (deletion && Date.now() - deletion.askedAt < DELETION_MS) {
    await assertNoOrganization(userId);
  } else {
    deletion = await askForDeletion(userId);
  }

  if (deletion.toEnd.length === 0) return;
  if (isGuestRemoval(userId, ctx)) throw openSubscription();
  deletion.ending ??= endSubscriptions(deletion.toEnd);
  try {
    await deletion.ending;
  } catch (error) {
    // Asked anew next time: Stripe may have ended some of them.
    if (deletions.get(userId) === deletion) deletions.delete(userId);
    throw error;
  }
};

const endSubscriptions = async (ids: readonly string[]) => {
  for (const id of ids) await endSubscription(id);
};

export const endDeletion = (userId: string) => {
  deletions.delete(userId);
};

/** Routes that remove an account without `user.deleteUser.beforeDelete`. */
const REMOVAL_ROUTES = new Set([
  "/admin/remove-user",
  "/delete-anonymous-user",
]);

const isRemovalRoute = (ctx: GenericEndpointContext | null) =>
  !!ctx && REMOVAL_ROUTES.has(ctx.path);

/** Better Auth removes a guest who has just signed in to a real account. */
const isGuestRemoval = (userId: string, ctx: GenericEndpointContext | null) => {
  const signedInAs = ctx?.context.newSession?.user.id;
  return !!signedInAs && signedInAs !== userId;
};

/**
 * Better Auth removes the sessions first, then the linked accounts, then the
 * user. These run before the first row goes, and after the route has checked
 * who is asking, so nobody else learns the answer.
 */
export const accountRemovalHooks = {
  session: {
    delete: {
      before: async ({ userId, expiresAt }, ctx) => {
        // On sign-in, an ended session is only being cleared away.
        const isEnded = expiresAt <= new Date();
        if (isRemovalRoute(ctx) || (!isEnded && isGuestRemoval(userId, ctx))) {
          await assertDeletionMayGoOn(userId, ctx);
        }
      },
    },
  },
  account: {
    delete: {
      before: async ({ userId }, ctx) => {
        if (isRemovalRoute(ctx)) await assertDeletionMayGoOn(userId);
      },
    },
  },
} satisfies DatabaseHooks;
