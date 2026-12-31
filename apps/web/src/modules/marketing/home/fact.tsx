import { Drawn, DrawnTitle } from "~/modules/marketing/home/drawn";
import s from "~/modules/marketing/home/home.module.css";
import { HomeSection } from "~/modules/marketing/home/layout";

import type { ReactNode } from "react";

/** A calm part after the story: its title, its one number, and the plain words. */
export const Fact = ({
  id,
  title,
  number,
  children,
}: {
  id: string;
  title: string;
  /** The number is true today, and the words beside it say what of. */
  number?: { value: string; label: string };
  children: ReactNode;
}) => (
  <HomeSection id={id}>
    <div className={s.fact}>
      <DrawnTitle text={title} />
      {number && (
        <p className={s.number}>
          <span>
            <Drawn text={number.value} />
          </span>{" "}
          {number.label}
        </p>
      )}
      <div className={s.factBody}>{children}</div>
    </div>
  </HomeSection>
);
