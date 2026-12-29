import { redirect } from "next/navigation";

import { pathsConfig } from "~/config/paths";

/** Sign-in settings live on the settings page: older links lead there. */
export default async function SecurityPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = new URLSearchParams(
    Object.entries(await searchParams).flatMap(([key, value]) =>
      [value ?? []].flat().map((one) => [key, one]),
    ),
  ).toString();
  const { index } = pathsConfig.dashboard.user.settings;

  redirect(query ? `${index}?${query}` : index);
}
