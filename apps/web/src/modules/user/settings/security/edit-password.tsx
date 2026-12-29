"use client";

import { standardSchemaResolver } from "@hookform/resolvers/standard-schema";
import { useQuery } from "@tanstack/react-query";
import { Controller, useForm } from "react-hook-form";

import { changePasswordSchema } from "@workspace/auth";
import { Trans, useTranslation } from "@workspace/i18n";
import { Button } from "@workspace/ui-web/button";
import { Field, FieldError, FieldLabel } from "@workspace/ui-web/field";
import { PasswordInput } from "@workspace/ui-web/input";
import { Skeleton } from "@workspace/ui-web/skeleton";
import { Spinner } from "@workspace/ui-web/spinner";
import { toast } from "@workspace/ui-web/toast";

import { pathsConfig } from "~/config/paths";
import { authClient } from "~/lib/auth/client";
import { FormError } from "~/lib/query/failure-text";
import { useFormMutation } from "~/lib/query/use-form-mutation";
import { auth } from "~/modules/auth/lib/api";
import { TurboLink } from "~/modules/common/turbo-link";
import { onPromise } from "~/utils";

import { useSettingsDraft } from "../draft-state";
import { SettingsDetails } from "../rows";

export const EditPassword = () => {
  const { t } = useTranslation(["common", "auth"]);
  const session = authClient.useSession();
  const userId = session.data?.user.id;
  const { data: accounts, isLoading } = useQuery({
    ...auth.queries.accounts.getAll(userId),
    enabled: !!userId,
  });

  const form = useForm({
    resolver: standardSchemaResolver(changePasswordSchema),
    defaultValues: {
      password: "",
      newPassword: "",
    },
  });

  const changePassword = useFormMutation({
    ...auth.mutations.password.change,
    onSuccess: () => {
      toast.add({
        title: t("account.password.update.success"),
        type: "success",
      });
      form.reset();
    },
  });

  const onDraftChange = useSettingsDraft(
    "password",
    form.formState.isDirty,
    form.formState.isSubmitting || changePassword.isPending,
  );

  const hasPassword = accounts
    ?.map((account) => account.providerId)
    .includes("credential");

  return (
    <SettingsDetails
      title={t("password")}
      description={t("account.password.update.description")}
    >
      <form
        method="post"
        id="user-edit-password-form"
        onSubmit={onPromise(
          form.handleSubmit((data) =>
            changePassword.mutateAsync({
              ...data,
              currentPassword: data.password,
              revokeOtherSessions: true,
            }),
          ),
        )}
      >
        {isLoading && <Skeleton className="mt-0 h-20" />}

        {!isLoading &&
          (hasPassword ? (
            <div className="flex w-full flex-wrap gap-3 lg:gap-5">
              <Controller
                name="password"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field
                    data-invalid={fieldState.invalid}
                    className="w-full max-w-xs gap-1"
                  >
                    <FieldLabel htmlFor="user-current-password">
                      {t("currentPassword")}
                    </FieldLabel>
                    <PasswordInput
                      {...field}
                      onChange={(event) => {
                        field.onChange(event);
                        onDraftChange?.(
                          "password",
                          event.currentTarget.value ||
                            form.getValues("newPassword")
                            ? "dirty"
                            : "clean",
                        );
                      }}
                      id="user-current-password"
                      autoComplete="current-password"
                      required
                      aria-invalid={fieldState.invalid}
                      disabled={form.formState.isSubmitting}
                    />
                    {fieldState.invalid && (
                      <FieldError errors={[fieldState.error]} />
                    )}
                  </Field>
                )}
              />

              <Controller
                name="newPassword"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field
                    data-invalid={fieldState.invalid}
                    className="w-full max-w-xs gap-1"
                  >
                    <FieldLabel htmlFor="user-new-password">
                      {t("newPassword")}
                    </FieldLabel>
                    <PasswordInput
                      {...field}
                      onChange={(event) => {
                        field.onChange(event);
                        onDraftChange?.(
                          "password",
                          event.currentTarget.value ||
                            form.getValues("password")
                            ? "dirty"
                            : "clean",
                        );
                      }}
                      id="user-new-password"
                      autoComplete="new-password"
                      required
                      aria-invalid={fieldState.invalid}
                      disabled={form.formState.isSubmitting}
                    />
                    {fieldState.invalid && (
                      <FieldError errors={[fieldState.error]} />
                    )}
                  </Field>
                )}
              />
              <FormError error={changePassword.error} />
            </div>
          ) : (
            <p className="text-sm">
              <Trans
                t={t}
                i18nKey="auth:account.password.update.noPassword"
                components={{
                  bold: (
                    <TurboLink
                      href={pathsConfig.auth.forgotPassword}
                      className="hover:text-primary font-medium underline underline-offset-4"
                    />
                  ),
                }}
              />
            </p>
          ))}
      </form>
      {!isLoading && hasPassword && (
        <Button
          form="user-edit-password-form"
          type="submit"
          size="sm"
          className="justify-self-start"
          disabled={form.formState.isSubmitting || !form.formState.isDirty}
        >
          {form.formState.isSubmitting ? (
            <Spinner className="size-4" />
          ) : (
            t("save")
          )}
        </Button>
      )}
    </SettingsDetails>
  );
};
