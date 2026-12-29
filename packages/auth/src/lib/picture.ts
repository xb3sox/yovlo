import { reportFailure } from "@workspace/monitoring-web/server";
import { logger } from "@workspace/shared/logger";
import { getAvatarPath } from "@workspace/shared/utils";

const TIMEOUT_MS = 5_000;

/**
 * Removes the picture of an account that is gone. Only one in this account's
 * own folder: `avatar` is an address its owner could set. Never throws, since
 * the account is gone already; the owner of YOVLO hears of a failure.
 */
export const deletePicture = async (
  picture: Parameters<typeof getAvatarPath>[0],
) => {
  const path = getAvatarPath(picture);
  if (!path) return;

  try {
    // Only here: signing in must not need the storage settings.
    const { getDeleteUrl } = await import("@workspace/storage/server");
    const { url } = await getDeleteUrl({ path });
    const { ok, status } = await fetch(url, {
      method: "DELETE",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!ok) throw new Error(`Storage answered ${status}`);
  } catch (error) {
    // The alert carries no address, and the account that knew it is gone.
    logger.error(`Delete this picture by hand: ${path}`);
    reportFailure(error, { area: "server", code: "picture_not_deleted" });
  }
};
