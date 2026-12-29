"use client";

import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { memo } from "react";

import { useTranslation } from "@workspace/i18n";
import { toast } from "@workspace/ui-web/toast";

import {
  AvatarForm,
  AvatarFormErrorMessage,
  AvatarFormInput,
  AvatarFormPreview,
  AvatarFormRemoveButton,
} from "~/modules/common/avatar-form";

import { user } from "../../lib/api";
import { SettingsRow } from "../rows";

import type { User } from "@workspace/auth";

interface EditAvatarProps {
  readonly user: User;
}

export const EditAvatar = memo<EditAvatarProps>((props) => {
  const { t } = useTranslation(["common", "auth"]);

  const router = useRouter();

  const updateUser = useMutation(user.mutations.update);

  return (
    <AvatarForm
      id={props.user.id}
      scope="user"
      image={props.user.image}
      update={(image) => updateUser.mutateAsync({ image })}
    >
      <SettingsRow label={t("avatar")}>
        <AvatarFormErrorMessage className="me-auto" />
        <div className="relative">
          <AvatarFormInput
            onUpload={() => {
              toast.add({
                title: t("account.avatar.update.success"),
                type: "success",
              });
              router.refresh();
            }}
          >
            <AvatarFormPreview className="size-12" />
          </AvatarFormInput>
          <AvatarFormRemoveButton
            onRemove={() => {
              toast.add({
                title: t("account.avatar.remove.success"),
                type: "success",
              });
              router.refresh();
            }}
          />
        </div>
      </SettingsRow>
    </AvatarForm>
  );
});

EditAvatar.displayName = "EditAvatar";
