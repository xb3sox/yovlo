/** Where profile pictures are kept: one folder for each owner. */
export const AVATAR_PATH_PREFIX = "avatars";

export const isOwnedAvatarPath = ({
  path,
  ownerId,
}: {
  path: string;
  ownerId: string;
}) =>
  path.startsWith(`${AVATAR_PATH_PREFIX}/${ownerId}/`) ||
  path.startsWith(`${AVATAR_PATH_PREFIX}/${ownerId}-`);

export const getAvatarPath = ({
  avatar,
  ownerId,
}: {
  avatar: string | null | undefined;
  ownerId: string;
}) => {
  const index = avatar?.indexOf(`/${AVATAR_PATH_PREFIX}/`) ?? -1;

  if (!avatar || index === -1) {
    return null;
  }

  const [path] = avatar.slice(index + 1).split("?");

  return path && isOwnedAvatarPath({ path, ownerId }) ? path : null;
};
