import * as z from "zod";

import {
  ImageContentType,
  ImageContentTypeExtension,
} from "@workspace/shared/constants";
import { AVATAR_PATH_PREFIX } from "@workspace/shared/utils";

export { getAvatarPath, isOwnedAvatarPath } from "@workspace/shared/utils";

export const MAX_AVATAR_SIZE_MB = 5;
export const MAX_AVATAR_SIZE = MAX_AVATAR_SIZE_MB * 1024 * 1024;

export const uploadAvatarSchema = z.object({
  contentType: z.enum(ImageContentType),
  contentLength: z.number().int().positive().max(MAX_AVATAR_SIZE),
});

export const createAvatarPath = ({
  ownerId,
  contentType,
}: {
  ownerId: string;
  contentType: ImageContentType;
}) => {
  const extension = ImageContentTypeExtension[contentType];

  return `${AVATAR_PATH_PREFIX}/${ownerId}/${crypto.randomUUID()}.${extension}`;
};
