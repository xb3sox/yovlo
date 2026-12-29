"use client";

import { standardSchemaResolver } from "@hookform/resolvers/standard-schema";
import { useMutation } from "@tanstack/react-query";
import { memo } from "react";
import { Controller, useForm } from "react-hook-form";

import { emailSchema } from "@workspace/auth";
import { useTranslation } from "@workspace/i18n";
import { Badge } from "@workspace/ui-web/badge";
import { Button } from "@workspace/ui-web/button";
import { Field, FieldDescription, FieldError } from "@workspace/ui-web/field";
import { Input } from "@workspace/ui-web/input";
import { Spinner } from "@workspace/ui-web/spinner";
import { toast } from "@workspace/ui-web/toast";

import { pathsConfig } from "~/config/paths";
import { auth } from "~/modules/auth/lib/api";
import { SubmitButton } from "~/modules/common/submit-button";
import { useEarlyInput } from "~/modules/common/use-early-input";

import { useSettingsDraft } from "../draft-state";
import { SettingsRow } from "../rows";

import type { User } from "@workspace/auth";

interface EditEmailProps {
  readonly user: User;
}

export const EditEmail = memo<EditEmailProps>((props) => {
  const { t } = useTranslation(["common", "auth"]);
  const form = useForm({
    resolver: standardSchemaResolver(emailSchema),
    defaultValues: {
      email: props.user.email,
    },
  });
  const { ref, isReady } = useEarlyInput(form);

  const sendVerification = useMutation({
    ...auth.mutations.email.sendVerification,
    onSuccess: () => {
      toast.add({
        title: t("account.email.confirm.email.sent"),
        type: "success",
      });
    },
  });

  const changeEmail = useMutation({
    ...auth.mutations.email.change,
    onSuccess: () => {
      toast.add({ title: t("account.email.change.success"), type: "success" });
      form.reset({ email: props.user.email });
    },
  });

  const onDraftChange = useSettingsDraft(
    "email",
    form.formState.isDirty,
    form.formState.isSubmitting || changeEmail.isPending,
  );

  return (
    <SettingsRow
      label={t("email")}
      htmlFor="user-edit-email"
      className="max-sm:flex-col max-sm:items-start max-sm:gap-2"
    >
      <form
        ref={ref}
        method="post"
        className="flex min-w-0 flex-1 items-start justify-end gap-2 max-sm:w-full"
        id="user-edit-email-form"
        onSubmit={form.handleSubmit((data) =>
          changeEmail.mutateAsync({
            newEmail: data.email,
            callbackURL: pathsConfig.dashboard.user.settings.index,
          }),
        )}
      >
        <Controller
          name="email"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid} className="sm:max-w-xs">
              <Input
                {...field}
                onChange={(event) => {
                  field.onChange(event);
                  onDraftChange?.(
                    "email",
                    event.currentTarget.value === props.user.email
                      ? "clean"
                      : "dirty",
                  );
                }}
                id="user-edit-email"
                type="email"
                inputMode="email"
                spellCheck={false}
                required
                className="w-full"
                placeholder="john@doe.com"
                disabled={form.formState.isSubmitting}
                autoComplete="email"
                aria-invalid={fieldState.invalid}
              />
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
              {form.formState.isDirty && (
                <FieldDescription>
                  {t("account.email.change.info")}
                </FieldDescription>
              )}
              {!props.user.emailVerified && (
                <span className="flex flex-wrap items-center gap-2">
                  <Badge variant="destructive">{t("unverified")}</Badge>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      sendVerification.mutate({
                        email: props.user.email,
                        callbackURL: pathsConfig.dashboard.user.settings.index,
                      })
                    }
                    disabled={sendVerification.isPending}
                    type="button"
                    className="h-auto px-3 py-1 text-xs"
                  >
                    {sendVerification.isPending
                      ? t("account.email.confirm.loading")
                      : t("account.email.confirm.cta")}
                  </Button>
                </span>
              )}
            </Field>
          )}
        />
        <SubmitButton
          form="user-edit-email-form"
          size="sm"
          isReady={isReady}
          // Nothing to save: out of sight, and Enter still sends nothing.
          className={form.formState.isDirty ? "h-11" : "hidden"}
          disabled={form.formState.isSubmitting || !form.formState.isDirty}
        >
          {form.formState.isSubmitting ? (
            <Spinner className="size-4" />
          ) : (
            t("save")
          )}
        </SubmitButton>
      </form>
    </SettingsRow>
  );
});

EditEmail.displayName = "EditEmail";
