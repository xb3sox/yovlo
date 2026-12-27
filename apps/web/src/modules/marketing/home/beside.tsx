import { cn } from "@workspace/ui";
import { Icons } from "@workspace/ui-web/icons";

import { getTranslation } from "~/lib/i18n";
import { HomeSection, HomeTitle } from "~/modules/marketing/home/layout";
import { PanelAvatar } from "~/modules/marketing/home/panel";

const matches = ["w-[82%]", "w-[58%]", "w-[74%]", "w-[66%]", "w-[80%]"];
const messages = [
  "ms-auto w-[56%] bg-border",
  "w-[38%] bg-theirs",
  "w-[47%] bg-theirs",
  "ms-auto w-[42%] bg-border",
  "w-[52%] bg-theirs",
];

/** Where YOVLO sits: a grey browser tab, and the panel's chat list beside it. */
export const Beside = async () => {
  const { t } = await getTranslation({ ns: "marketing" });

  return (
    <HomeSection className="pt-16 md:pt-20 lg:pt-32">
      <div className="grid items-end gap-x-[72px] gap-y-5 lg:grid-cols-2">
        <HomeTitle>{t("band.title")}</HomeTitle>
        <p className="text-muted-foreground max-w-[32em] text-[17px] leading-[1.55] text-pretty md:text-lg">
          {t("band.description")}
        </p>
      </div>

      <div
        role="img"
        aria-label={t("band.picture")}
        className="mt-10 grid overflow-hidden rounded-[20px] border md:mt-12 md:grid-cols-[minmax(0,1fr)_380px] xl:grid-cols-[232px_minmax(0,1fr)_380px]"
      >
        <div className="bg-theirs col-span-full h-12 px-4 pt-2.5">
          <div className="bg-background flex h-full w-[216px] items-center gap-2.5 rounded-t-xl px-3.5">
            <span className="bg-border size-3.5 rounded-full" />
            <span className="bg-border h-2 w-24 rounded" />
          </div>
        </div>
        <div className="hidden content-start gap-5 border-e p-4 xl:grid">
          {matches.map((width) => (
            <div key={width} className="flex items-center gap-3">
              <span className="bg-theirs size-10 shrink-0 rounded-full" />
              <span className="flex-1">
                <span className={cn("bg-theirs block h-2.5 rounded", width)} />
              </span>
            </div>
          ))}
        </div>
        <div className="hidden content-end gap-3 p-7 md:grid">
          {messages.map((look) => (
            <span key={look} className={cn("h-11 rounded-[20px]", look)} />
          ))}
          <span className="mt-3 h-11 rounded-full border" />
        </div>
        <ChatList />
      </div>
      <p className="text-muted-foreground mt-3.5 text-[15px] leading-[1.5] text-pretty">
        {t("band.caption")}
      </p>
    </HomeSection>
  );
};

/** The panel's home: who needs an answer, and what runs by itself. */
const ChatList = async () => {
  const { t } = await getTranslation({ ns: ["marketing", "extension"] });
  const card = "bg-card shadow-soft rounded-3xl";
  const row = "flex min-h-16 items-center gap-3 py-2.5";
  const pill =
    "bg-draft text-draft-foreground inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[13px] leading-5 font-semibold";

  return (
    <div className="bg-background flex min-w-0 flex-col text-sm md:h-[640px] md:border-s">
      <div className="flex min-h-[60px] items-center gap-4 ps-4 pe-5 pt-2.5">
        <Icons.LogoText className="me-auto h-9 w-[76px]" />
        <Icons.Search className="size-5" />
        <Icons.CalendarHeart className="size-5" />
        <Icons.Settings className="size-5" />
      </div>

      <div className="grid grid-cols-1 gap-4 px-4 pb-2">
        <p className="pt-1 text-[28px] leading-[34px] font-extrabold tracking-[-0.03em] text-balance rtl:leading-[42px] rtl:tracking-normal">
          {t("extension:chats.toAnswer", { count: 2 })}
        </p>
        <div className={cn(card, "divide-y px-3.5 py-1")}>
          <div className={row}>
            <PanelAvatar>{t("marketing:sample.name").slice(0, 1)}</PanelAvatar>
            <div className="min-w-0 flex-1">
              <p className="font-bold">{t("marketing:sample.name")}</p>
              <p className="text-muted-foreground truncate text-[13px] leading-[18px]">
                {t("marketing:sample.last")}
              </p>
            </div>
            <span className={pill}>
              <Icons.Pencil className="size-3.5" />
              {t("extension:chat.ready")}
            </span>
          </div>
          <div className={row}>
            <PanelAvatar>
              {t("marketing:sample.others.pending").slice(0, 1)}
            </PanelAvatar>
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-2.5 font-bold">
                {t("marketing:sample.others.pending")}
                <span className={pill}>
                  <Icons.Clock className="size-3.5" />
                  {t("extension:date.proposed")}
                </span>
              </p>
              <p className="text-muted-foreground truncate text-[13px] leading-[18px]">
                {t("marketing:sample.others.reply")}
              </p>
            </div>
          </div>
        </div>
      </div>

      <div
        className={cn(card, "mx-4 mt-auto mb-4 flex items-center gap-3 p-3")}
      >
        <span className="bg-muted grid size-10 shrink-0 place-items-center rounded-2xl">
          <Icons.Zap className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{t("extension:autopilot.off")}</p>
          <p className="text-muted-foreground text-xs">
            {t("extension:autopilot.draftsOnly")}
          </p>
        </div>
        <span className="border-input flex min-h-10 items-center gap-1.5 rounded-full border px-3.5 font-semibold">
          <Icons.Pause className="size-4" />
          {t("extension:status.pause")}
        </span>
      </div>
    </div>
  );
};
