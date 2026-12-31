import { cn } from "@workspace/ui";

import s from "./home.module.css";

import type { CSSProperties, ReactNode } from "react";

/**
 * What is real is a photo. What YOVLO sees in it is drawn on top, in the
 * photo's own pixels. `at` is the order in which a stroke is drawn.
 */
const order = (at: number) => ({ "--i": at }) as CSSProperties;

const Stroke = ({
  at,
  d,
  className,
}: {
  at: number;
  d: string;
  className?: string;
}) => (
  <path
    className={cn(s.stroke, className)}
    style={order(at)}
    pathLength={1}
    d={d}
  />
);

const Pop = ({
  at,
  className,
  children,
}: {
  at: number;
  className?: string;
  children: ReactNode;
}) => (
  <g className={cn(s.pop, className)} style={order(at)}>
    {children}
  </g>
);

const star = (x: number, y: number, r: number) => {
  const k = r * 0.16;
  return `M${x} ${y - r}Q${x + k} ${y - k} ${x + r} ${y}Q${x + k} ${y + k} ${x} ${y + r}Q${x - k} ${y + k} ${x - r} ${y}Q${x - k} ${y - k} ${x} ${y - r}Z`;
};

const PEOPLE = {
  lea: (
    <>
      <Stroke
        at={0}
        className={s.chalk}
        d="M203 436C180 404 224 382 204 344C188 312 218 292 208 258"
      />
      <Stroke
        at={1}
        className={s.chalk}
        d="M246 438C226 408 266 388 246 350C231 322 257 304 249 276"
      />
      <Stroke at={3} d="M616 62C624 50 633 38 643 27" />
      <Stroke at={4} d="M664 104C676 94 689 85 703 77" />
      <Stroke at={5} d="M702 158C716 151 731 146 746 143" />
    </>
  ),
  omar: (
    <>
      <Stroke at={2} d="M618 214C634 206 650 199 666 194" />
      <Stroke at={3} d="M616 288C634 287 652 288 670 291" />
      <Stroke at={4} d="M596 362C612 370 626 380 639 391" />
    </>
  ),
  noa: (
    <>
      <Pop at={1} className={s.chalkFill}>
        <path d={star(640, 118, 62)} />
      </Pop>
      <Pop at={2} className={s.chalkFill}>
        <path d={star(706, 214, 30)} />
      </Pop>
    </>
  ),
  sami: (
    <>
      <Stroke
        at={1}
        className={s.chalk}
        d="M306 88C298 50 292 12 287 -28C306 -8 326 10 347 24C362 -4 378 -34 395 -64C408 -36 422 -8 438 18C459 2 480 -16 500 -36C498 0 495 34 492 68"
      />
      <Stroke at={3} className={s.chalk} d="M306 88C366 60 430 54 492 68" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export type Person = keyof typeof PEOPLE;

export const PersonInk = ({ name }: { name: Person }) => (
  <svg viewBox="0 0 780 780" aria-hidden="true" className={s.ink}>
    {PEOPLE[name]}
  </svg>
);

export const DateInk = () => (
  <svg viewBox="0 0 1500 1000" aria-hidden="true" className={s.ink}>
    <Stroke
      at={0}
      className={s.chalk}
      d="M706 566C688 532 742 508 721 466C704 430 744 412 737 372"
    />
    <Stroke
      at={1}
      className={s.chalk}
      d="M840 570C820 536 868 514 848 472C834 440 864 424 857 386"
    />
    <Stroke at={3} d="M208 132C194 121 180 110 168 98" />
    <Stroke at={4} d="M178 204C160 200 142 195 126 188" />
    <Stroke at={3} d="M1322 112C1334 98 1346 85 1358 74" />
    <Stroke at={4} d="M1368 184C1386 176 1402 168 1418 162" />
  </svg>
);

const GONE = {
  body: "M206 -14C190 -60 190 -150 262 -168C336 -176 366 -92 330 -40C322 -28 316 -20 318 -8C356 14 376 60 384 130C392 206 380 262 372 322C430 318 498 326 524 366C546 440 538 640 540 802C566 816 610 822 622 852H470C472 700 474 560 456 452",
  back: "M206 -14C160 20 142 90 146 176C150 270 160 340 190 392",
  arms: "M330 70C356 150 392 186 436 190C492 192 540 180 578 176M300 122C326 214 372 250 432 250C490 250 540 236 584 224",
} as const;

const legs = (side: 1 | -1) =>
  [-16, -4, 9]
    .map(
      (o, i) =>
        `M${806 + side * 13} ${492 + o}q${side * 16} ${-16 + i * 7} ${side * 27} ${2 + i * 9}`,
    )
    .join("");

/** The four things on the cards. `box` is the drawing's frame around the photo. */
export const ART = {
  dry: {
    photo: { name: "cactus", width: 718, height: 900 },
    box: [-24, -24, 764, 930],
    ink: (
      <>
        <Pop at={0}>
          <path
            className={s.white}
            d="M180 224H266C266 252 248 274 223 274S180 252 180 224Z"
          />
          <circle className={s.dark} cx="235" cy="241" r="14" />
          <path d="M168 223C204 219 242 219 278 224" />
        </Pop>
        <Pop at={1}>
          <path
            className={s.white}
            d="M300 224H384C384 252 367 272 342 272S300 252 300 224Z"
          />
          <circle className={s.dark} cx="354" cy="240" r="14" />
          <path d="M288 224C322 218 362 217 396 221" />
        </Pop>
        <Stroke
          at={3}
          className={s.under}
          d="M240 336C266 328 300 328 326 337"
        />
        <Stroke
          at={3}
          className={s.chalk}
          d="M240 336C266 328 300 328 326 337"
        />
      </>
    ),
  },
  late: {
    photo: { name: "snail", width: 900, height: 554 },
    box: [-24, -74, 1110, 650],
    ink: (
      <>
        <Pop at={0}>
          <circle className={s.white} cx="196" cy="26" r="84" />
          <path d="M196 -46V-34M196 86V98M124 26H136M256 26H268" />
          <path className={s.hourHand} d="M196 26V-10" />
          <path className={s.minuteHand} d="M196 26V-30" />
          <circle className={s.dark} cx="196" cy="26" r="7" />
        </Pop>
        <Stroke at={2} d="M856 214C906 208 958 207 1012 211" />
        <Stroke at={3} d="M884 292C944 286 1004 287 1066 292" />
        <Stroke at={4} d="M898 372C936 369 974 370 1014 374" />
      </>
    ),
  },
  silent: {
    photo: { name: "ghost", width: 587, height: 1000 },
    box: [-24, -92, 700, 1076],
    ink: (
      <>
        <Stroke at={0} className={s.inky} d="M238 66C247 55 259 52 271 56" />
        <Stroke at={1} className={s.inky} d="M288 42C298 33 311 32 322 40" />
        <Pop at={1}>
          <ellipse className={s.dark} cx="289" cy="131" rx="8" ry="11" />
        </Pop>
        <Pop at={2}>
          <path
            className={s.white}
            d="M440 -62H612C646 -62 664 -40 664 -4C664 34 644 58 610 58H486C462 58 428 104 382 116C404 86 408 66 408 44C398 32 394 14 396 -6C398 -42 412 -62 440 -62Z"
          />
          <circle className={s.dark} cx="476" cy="0" r="13" />
          <circle className={s.dark} cx="530" cy="0" r="13" />
          <circle className={s.dark} cx="584" cy="0" r="13" />
        </Pop>
      </>
    ),
  },
  stuck: {
    photo: { name: "chair", width: 867, height: 900 },
    box: [-30, -236, 930, 1144],
    ink: (
      <>
        <mask
          id="gone"
          maskUnits="userSpaceOnUse"
          x="-60"
          y="-260"
          width="1000"
          height="1200"
        >
          <g className={s.reveal}>
            <Stroke at={0} d={GONE.body} />
            <Stroke at={1} d={GONE.back} />
            <Stroke at={2} d={GONE.arms} />
          </g>
        </mask>
        <g mask="url(#gone)">
          <path
            className={s.absent}
            d={`${GONE.body}${GONE.back}${GONE.arms}`}
          />
        </g>
        <Stroke
          at={5}
          className={s.inky}
          d="M806 330C808 380 806 430 806 476"
        />
        <Pop at={6}>
          <circle className={s.dark} cx="806" cy="492" r="17" />
          <path d={`${legs(1)}${legs(-1)}`} />
        </Pop>
      </>
    ),
  },
} satisfies Record<
  string,
  {
    photo: { name: string; width: number; height: number };
    box: [number, number, number, number];
    ink: ReactNode;
  }
>;

/** Shared once per page: the wobble of the ink, the cut around a person. */
export const InkDefs = () => (
  <svg width="0" height="0" aria-hidden="true" className="absolute">
    <filter id="wobble" x="-20%" y="-20%" width="140%" height="140%">
      <feTurbulence
        type="fractalNoise"
        baseFrequency="0.021"
        numOctaves="2"
        seed="2"
      />
      <feDisplacementMap
        in="SourceGraphic"
        scale="9"
        xChannelSelector="R"
        yChannelSelector="G"
      />
    </filter>
    {/* The head pops out of the circle, the shoulders stay inside it. */}
    <clipPath id="cut" clipPathUnits="objectBoundingBox">
      <path
        transform="scale(0.00128205)"
        d="M-300 -400H1080V530H755A370 370 0 1 1 25 530H-300Z"
      />
    </clipPath>
    <clipPath id="cut-omar" clipPathUnits="objectBoundingBox">
      <path
        transform="scale(0.00128205)"
        d="M-300 -400H1080V460H736A370 370 0 1 1 44 460H-300Z"
      />
    </clipPath>
    <clipPath id="cut-date" clipPathUnits="objectBoundingBox">
      <path
        transform="scale(0.000666667 0.001)"
        d="M-300 -400H1800V540H1424.4A700 560 0 1 1 109 466H-300Z"
      />
    </clipPath>
  </svg>
);
