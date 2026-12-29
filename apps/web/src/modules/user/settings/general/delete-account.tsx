"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useMemo } from "react";

import { canStillCharge } from "@workspace/billing";
import { useTranslation } from "@workspace/i18n";
import { Alert, AlertTitle, AlertDescription } from "@workspace/ui-web/alert";
import { Button } from "@workspace/ui-web/button";
import { Icons } from "@workspace/ui-web/icons";
import {
  Modal,
  ModalClose,
  ModalContent,
  ModalDescription,
  ModalFooter,
  ModalHeader,
  ModalTitle,
  ModalTrigger,
} from "@workspace/ui-web/modal";
import { Spinner } from "@workspace/ui-web/spinner";
import { toast } from "@workspace/ui-web/toast";

import { pathsConfig } from "~/config/paths";
import { authClient } from "~/lib/auth/client";
import { billing } from "~/modules/billing/lib/api";
import { TurboLink } from "~/modules/common/turbo-link";
import { organization } from "~/modules/organization/lib/api";

import { user } from "../../lib/api";
import { SettingsDetails } from "../rows";

import type { User } from "@workspace/auth";

interface DeleteAccountProps {
  readonly user: User;
}

export const DeleteAccount = ({ user }: DeleteAccountProps) => {
  const { t } = useTranslation(["auth", "billing"]);

  const summary = useQuery(billing.queries.summary.get(user.id));
  const organizations = useQuery({
    ...organization.queries.getBlockingAccountDeletion(user.id),
    enabled: !!user.id,
  });

  const openSubscriptions = useMemo(
    () =>
      summary.data?.flatMap((customer) =>
        customer.subscriptions.filter(canStillCharge).map(({ store }) => ({
          // The same rule as the server: bought from us, not in an app store.
          isOurs: store === customer.provider,
        })),
      ),
    [summary.data],
  );

  // Ours end with the account. One from an app store only ends there.
  const storeSubscriptions = openSubscriptions?.filter(({ isOurs }) => !isOurs);

  const canDelete = useMemo(
    () =>
      !summary.isLoading &&
      !storeSubscriptions?.length &&
      !organizations.isLoading &&
      !organizations.data?.length,
    [
      summary.isLoading,
      storeSubscriptions?.length,
      organizations.isLoading,
      organizations.data?.length,
    ],
  );

  return (
    <SettingsDetails
      title={t("account.delete.title")}
      description={t("account.delete.description")}
      isDanger
    >
      {!canDelete && (
        <div className="flex flex-col gap-2">
          {storeSubscriptions && storeSubscriptions.length > 0 && (
            <>
              <Alert variant="destructive">
                <Icons.AlertTriangle />
                <AlertTitle>
                  {t("account.delete.blocker.subscriptions.title", {
                    count: storeSubscriptions.length,
                  })}
                </AlertTitle>
                <AlertDescription>
                  {t("account.delete.blocker.subscriptions.description")}
                </AlertDescription>
              </Alert>
              <TurboLink
                href={pathsConfig.marketing.contact}
                className="text-muted-foreground hover:text-foreground w-fit text-sm underline"
              >
                {t("account.delete.blocker.subscriptions.contact")}
              </TurboLink>
            </>
          )}

          {organizations.data?.[0] && (
            <TurboLink
              href={
                pathsConfig.dashboard.organization(organizations.data[0].slug)
                  .settings.index
              }
              className="group"
            >
              <Alert
                variant="destructive"
                className="group-hover:bg-destructive/10 transition-colors"
              >
                <Icons.AlertTriangle />
                <AlertTitle>
                  {t("account.delete.blocker.organizations.title", {
                    count: organizations.data?.length ?? 0,
                  })}
                </AlertTitle>
                <AlertDescription>
                  {t("account.delete.blocker.organizations.description", {
                    count: organizations.data?.length ?? 0,
                  })}
                </AlertDescription>
              </Alert>
            </TurboLink>
          )}
        </div>
      )}

      {canDelete && !!openSubscriptions?.length && (
        <p className="text-sm">
          {t("account.delete.plan")}{" "}
          <TurboLink
            href={pathsConfig.marketing.legal("refund-policy")}
            className="text-muted-foreground hover:text-foreground underline underline-offset-4"
          >
            {t("billing:pricing.refundLink")}
          </TurboLink>
        </p>
      )}

      <ConfirmModal
        isAnonymous={user.isAnonymous ?? false}
        render={
          <Button
            size="sm"
            className="justify-self-start"
            variant="destructive"
            disabled={!canDelete}
          >
            {t("account.delete.cta")}
          </Button>
        }
      />
    </SettingsDetails>
  );
};

const ConfirmModal = ({
  render,
  isAnonymous,
}: {
  render: React.ReactElement;
  isAnonymous: boolean;
}) => {
  const session = authClient.useSession();
  const router = useRouter();
  const { t } = useTranslation(["common", "auth"]);

  const deleteAccount = useMutation({
    ...user.mutations.delete.user,
    onSuccess: () => {
      toast.add({
        title: t("account.delete.confirmation.success"),
        type: "success",
      });
    },
  });

  const deleteAnonymousAccount = useMutation({
    ...user.mutations.delete.anonymous,
    onSuccess: async () => {
      await session.refetch();
      router.replace(pathsConfig.index);
      toast.add({
        title: t("account.delete.anonymous.confirmation.success"),
        type: "success",
      });
    },
  });

  const disclaimer = isAnonymous
    ? t("account.delete.anonymous.disclaimer")
    : t("account.delete.disclaimer");

  const renderCta = () =>
    isAnonymous ? (
      <Button
        onClick={() => deleteAnonymousAccount.mutate(undefined)}
        variant="destructive"
        disabled={deleteAnonymousAccount.isPending}
      >
        {deleteAnonymousAccount.isPending ? (
          <Spinner />
        ) : (
          t("account.delete.cta")
        )}
      </Button>
    ) : (
      <Button
        onClick={() =>
          deleteAccount.mutate({
            callbackURL: pathsConfig.auth.deleted,
          })
        }
        variant="destructive"
        disabled={deleteAccount.isPending}
      >
        {deleteAccount.isPending ? (
          <Spinner />
        ) : (
          t("account.delete.confirmation.cta")
        )}
      </Button>
    );

  return (
    <Modal>
      <ModalTrigger render={render} />
      <ModalContent>
        <ModalHeader>
          <ModalTitle>{t("account.delete.title")}</ModalTitle>
          <ModalDescription className="whitespace-pre-line">
            {disclaimer}
          </ModalDescription>
        </ModalHeader>
        <ModalFooter>
          <ModalClose
            render={<Button variant="outline">{t("cancel")}</Button>}
          />
          {renderCta()}
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
};
