import { reportFailure } from "@workspace/monitoring-web/server";
import { getAvatarPath } from "@workspace/shared/utils";
import { getDeleteUrl } from "@workspace/storage/server";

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
    const { url } = await getDeleteUrl({ path });
    const { ok, status } = await fetch(url, {
      method: "DELETE",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!ok) throw new Error(`Storage answered ${status}`);
  } catch (error) {
    reportFailure(error, { area: "server", code: "picture_not_deleted" });
  }
};
