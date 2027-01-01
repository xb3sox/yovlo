import { cn } from "@workspace/ui";

import { getLocale } from "~/lib/i18n";

import s from "./home.module.css";
import words from "./words.json";

type Shape = [id: string, width: number];

/** The drawn shape of a word, when the display face has one for it. */
export const shapeOf = (
  locale: string,
  word: string,
  isLight = false,
): Shape | undefined => {
  const shapes: Record<string, Record<string, (string | number)[]>> = words;
  const [id, width] =
    shapes[locale]?.[`${isLight ? "light" : "black"} ${word}`] ?? [];
  return typeof id === "string" && typeof width === "number"
    ? [id, width]
    : undefined;
};

/**
 * One line of a headline. The words are shapes, because the display face may
 * not be shipped as a font; the same text stays for screen readers and search.
 * A word without a shape puts the whole line in the reading face.
 */
export const Drawn = async ({
  text,
  isLight = false,
}: {
  text: string;
  isLight?: boolean;
}) => {
  // Numbers are 0-9 in both languages; the Arabic face draws its own digits.
  const locale = /^\d+$/.test(text) ? "en" : await getLocale();
  const shapes = text.split(" ").map((word) => shapeOf(locale, word, isLight));

  if (shapes.some((shape) => !shape))
    return (
      <span className={isLight ? "font-light" : "font-extrabold"}>{text}</span>
    );

  return (
    <>
      <span className="sr-only">{text}</span>
      {shapes.map((shape, i) =>
        shape ? (
          <span key={`${shape[0]}-${i}`}>
            {i > 0 && " "}
            <svg
              aria-hidden="true"
              className={s.word}
              style={{ width: `${shape[1] / 1000}em` }}
              viewBox={`0 -780 ${shape[1]} 1000`}
            >
              <use href={`/images/home/words-${locale}.svg#${shape[0]}`} />
            </svg>
          </span>
        ) : null,
      )}
    </>
  );
};

/** A headline: the first of two lines is light, the last one is black. */
export const DrawnTitle = ({
  as: As = "h2",
  text,
  className,
  ...props
}: {
  as?: "h2" | "h3";
  text: string;
  id?: string;
  className?: string;
}) => {
  const lines = text.split("\n");
  return (
    <As {...props} className={cn(s.title, className)}>
      {lines.map((line, i) => (
        <span key={line} className="block">
          <Drawn text={line} isLight={i < lines.length - 1} />{" "}
        </span>
      ))}
    </As>
  );
};
