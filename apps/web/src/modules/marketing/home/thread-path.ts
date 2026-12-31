/**
 * The one line that walks through the page: a pen stroke that passes the
 * words, never crosses them, and leaves through the tail of each bubble.
 * Every path is planned right to left and mirrored for English.
 */
export type Point = readonly [x: number, y: number];

export type ThreadKind = "hero" | "why" | "live" | "voice" | "close";

interface Box {
  l: number;
  t: number;
  r: number;
  b: number;
  w: number;
  h: number;
  cx: number;
  cy: number;
}

const clamp = (v: number, low: number, high: number) =>
  Math.min(high, Math.max(low, v));

const gap = (a: Point, b: Point) =>
  Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1]));
const lean = (a: Point, b: Point, c: Point, near: number, far: number) =>
  near
    ? ([0, 1] as const).map(
        (k) =>
          (near * near * c[k] -
            far * far * a[k] +
            (2 * near * near + 3 * near * far + far * far) * b[k]) /
          (3 * near * (near + far)),
      )
    : b;

/** A smooth pen through every point, with no kinks where steps differ. */
export const curve = (pts: readonly Point[]) => {
  const [first] = pts;
  if (!first) return "";
  let d = `M${first[0].toFixed(1)} ${first[1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const b = pts[i]!;
    const c = pts[i + 1]!;
    const a = pts[i - 1] ?? b;
    const e = pts[i + 2] ?? c;
    const g = gap(b, c);
    if (!g) continue;
    d += `C${[
      ...lean(a, b, c, gap(a, b), g),
      ...lean(e, c, b, gap(c, e), g),
      ...c,
    ]
      .map((n) => n.toFixed(1))
      .join(" ")}`;
  }
  return d;
};

/** From a to b with one turn on the way. */
const curl = (a: Point, b: Point, swing: number, bulge: Point): Point[] => {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const n = Math.hypot(dx, dy) || 1;
  return Array.from({ length: 13 }, (_, i) => {
    const t = i / 12;
    const r = t * Math.PI * 2;
    const f = t + (swing * Math.sin(r)) / n;
    const c = (1 - Math.cos(r)) / 2;
    return [a[0] + dx * f + bulge[0] * c, a[1] + dy * f + bulge[1] * c];
  });
};

/** A heart in one stroke, from its point round the left side and back. */
const heart = (x: number, y: number, k: number): Point[] =>
  Array.from({ length: 33 }, (_, i) => {
    const t = Math.PI + (i / 32) * Math.PI * 1.965;
    return [
      x + 16 * k * Math.sin(t) ** 3,
      y -
        k *
          (13 * Math.cos(t) -
            5 * Math.cos(2 * t) -
            2 * Math.cos(3 * t) -
            Math.cos(4 * t)),
    ];
  });

export interface ThreadPlan {
  main: string;
  /** Hero only: from Send to the tail, drawn when the message leaves. */
  out?: string;
  /** Hero only: where the line comes out in front of the people. */
  cross?: Point;
  /** Where the drawing ends, in px from the top of the bubble. */
  end?: number;
}

/** Plans the line of one bubble from what is in it right now. */
export const planThread = (
  kind: ThreadKind,
  host: HTMLElement,
  isTall: boolean,
): ThreadPlan | undefined => {
  const frame = host.getBoundingClientRect();
  const { width: W, height: H } = frame;
  const isRtl = getComputedStyle(host).direction === "rtl";
  const scene = host.parentElement;
  const stroke = host.querySelector("[data-part=thread] path");
  const thick =
    (stroke && parseFloat(getComputedStyle(stroke).strokeWidth)) || 10;

  const boxOf = (part: string): Box | undefined => {
    const el = host.querySelector(`[data-part=${part}]`);
    if (!el) return undefined;
    const r = el.getBoundingClientRect();
    const l = isRtl ? r.left - frame.left : frame.right - r.right;
    const t = r.top - frame.top;
    return {
      l,
      t,
      r: l + r.width,
      b: t + r.height,
      w: r.width,
      h: r.height,
      cx: l + r.width / 2,
      cy: t + r.height / 2,
    };
  };
  const real = ([x, y]: Point): Point => [isRtl ? x : W - x, y];
  /* The line may touch an edge, never cross it. */
  const pen = (pts: Point[]) => {
    const m = thick / 2 + 2;
    let i = 0;
    return curve(pts.map(real)).replace(/-?[\d.]+/g, (n) =>
      i++ % 2 ? n : clamp(Number(n), m, W - m).toFixed(1),
    );
  };

  const tail = boxOf("tail");
  if (!tail || !scene || !W) return undefined;
  const edge = Math.max(9, thick * 0.85);
  const tipX = Math.min(tail.l, W - tail.r) + tail.w * 0.05;
  const gap = parseFloat(getComputedStyle(scene).marginBottom) || 0;
  const drop = gap - tail.h * 0.92 + 2;
  const mine: Point = [tipX, H + gap - drop];
  const theirs: Point = [W - tipX, H + gap - drop];
  const tipIn: Point = [tipX, -drop];
  const tipInTheirs: Point = [W - tipX, -drop];

  if (kind === "hero") {
    const h = boxOf("headline");
    const a = boxOf("who-r");
    const b = boxOf("who-l");
    const m = boxOf("base");
    const send = boxOf("send");
    if (!h || !a || !b || !m || !send) return undefined;
    const tip: Point = [tipX, tail.t + tail.h * 0.92];
    const dip = Math.min(thick * 5, m.t - h.b - thick * 2.3);
    const cross: Point = [edge + 3, b.t + b.h * (isTall ? 0.34 : 0.58)];
    const mid = (h.b + m.t) / 2;
    const main: Point[] = isTall
      ? [
          [a.l + a.w * 0.5, a.t + a.h * 0.4],
          [W - edge - 14, a.t + a.h * 0.2],
          [W - edge, m.b - 30],
          [W - edge, m.cy],
          [W - edge, m.t + 6],
          [W * 0.92, mid + 5],
          [W * 0.5, mid - 2],
          [W * 0.09, mid + 3],
          [edge + 1, m.t + 6],
          [edge, m.cy],
          [edge, m.b],
          cross,
          [edge, send.t - 34],
          [edge + 5, send.cy - 5],
          [send.l + 12, send.cy + 4],
        ]
      : [
          [a.l + a.w * 0.5, a.t + a.h * 0.5],
          [a.l + a.w * 0.2, a.t + a.h * 0.42],
          [a.l - a.w * 0.04, a.t + a.h * 0.34],
          [W * 0.67, h.b + thick * 1.25],
          ...(dip > thick * 2.6
            ? curl(
                [W * 0.55, h.b + thick * 1.35],
                [W * 0.43, h.b + thick * 1.35],
                dip * 0.92,
                [0, dip],
              )
            : [[W * 0.5, h.b + thick * 1.5] as const]),
          [W * 0.34, h.b + thick * 1.2],
          [b.r - b.w * 0.02, h.b + thick * 1.2],
          [b.l + b.w * 0.6, b.t + b.h * 0.2],
          [b.l + b.w * 0.22, b.t + b.h * 0.14],
          [edge + 8, b.t + b.h * 0.34],
          cross,
          [edge + 2, send.t - 64],
          [edge + 15, send.t - 8],
          [edge + 46, send.cy - 6],
          [send.l - 4, send.cy + 1],
          [send.l + 22, send.cy],
        ];
    const out: Point[] = isTall
      ? [
          [send.cx, send.cy],
          [send.l + 8, send.b + 6],
          [tail.l + tail.w * 0.3, tail.t - 6],
          [tail.l + tail.w * 0.36, tail.t + tail.h * 0.34],
          tip,
        ]
      : [
          [send.cx, send.cy],
          [send.cx - send.w * 0.24, send.b + 14],
          [tail.l + tail.w * 0.5, tail.t - 4],
          [tail.l + tail.w * 0.44, tail.t + tail.h * 0.4],
          tip,
        ];
    return { main: pen(main), out: pen(out), cross: real(cross) };
  }

  if (kind === "why") {
    const title = boxOf("title");
    const list = host.querySelector("[data-part=cards]");
    if (!title || !(list instanceof HTMLElement)) return undefined;
    const cards = [...list.children].flatMap((el) =>
      el instanceof HTMLElement
        ? [{ t: el.offsetTop, h: el.offsetHeight }]
        : [],
    );
    const last = cards.at(-1);
    const [firstCard] = cards;
    if (!last || !firstCard) return undefined;
    const titleBottom = isTall ? title.b : title.h;
    const listBox = boxOf("cards");
    const side = listBox ? listBox.r + (W - listBox.r) * 0.16 : W * 0.6;
    return {
      main: pen(
        isTall
          ? [
              tipIn,
              [tipX - 4, 40],
              [edge + 14, title.t + title.h * 0.5],
              [W * 0.18, titleBottom + 16],
              [W * 0.55, titleBottom + 30],
              [W * 0.92, titleBottom + 56],
              [W - edge, firstCard.t + firstCard.h * 0.5],
              ...cards.slice(1).flatMap((c, i): Point[] => [
                [W * 0.5, c.t - 62],
                [i % 2 ? W - edge : edge, c.t + c.h * 0.42],
              ]),
              [W - edge, last.t + last.h * 0.86],
              [W - edge - 1, H - 46],
              [W - tipX - 6, H - 4],
              theirs,
            ]
          : [
              tipIn,
              [tipX + 6, 34],
              [W * 0.17, 74],
              [W * 0.4, 66],
              ...cards.flatMap((c, i): Point[] => [
                [i % 2 ? edge + 4 : side, c.t + c.h * 0.36],
                [i % 2 ? W * 0.16 : W * 0.38, c.t + c.h + 40],
              ]),
              [W * 0.3, H - 66],
              [W * 0.56, H - 52],
              [W - tipX - 70, H - 64],
              [W - tipX - 12, H - 8],
              theirs,
            ],
      ),
    };
  }

  if (kind === "live") {
    const stage = boxOf("stage");
    const title = boxOf("title");
    const modes = boxOf("modes");
    if (!stage || !title || !modes) return undefined;
    const mid = (title.l + modes.r) / 2;
    /* Falls beside the switch, never on it. */
    const fall = Math.max(mid - W * 0.088, modes.r + thick * 1.4);
    return {
      main: pen(
        isTall
          ? [
              tipInTheirs,
              [W - tipX + 3, 24],
              [W * 0.66, 46],
              [W * 0.26, title.t - 14],
              [edge, title.t + title.h * 0.5],
              [edge + 6, title.b - 4],
              [W * 0.2, modes.t - 15],
              [W * 0.55, modes.t - 15],
              [W - edge - 6, modes.t - 2],
              [W - edge, stage.t + 60],
              [W - edge, stage.cy],
              [W * 0.5, stage.cy + stage.h * 0.3],
              [edge, stage.b - 30],
              [edge, (stage.b + H) / 2],
              [edge + 1, H - 44],
              [tipX + 8, H - 4],
              mine,
            ]
          : [
              tipInTheirs,
              [W - tipX + 4, 36],
              [W * 0.84, title.t - 50],
              [W * 0.66, title.t - 58],
              ...curl(
                [mid + W * 0.05, title.t - 18],
                [mid - W * 0.05, title.t + title.h * 0.16],
                W * 0.042,
                [W * 0.03, W * 0.08],
              ),
              [fall, title.t + title.h * 0.55],
              [fall - W * 0.004, stage.t + 20],
              [modes.r - W * 0.02, stage.t + 160],
              [stage.l - 40, stage.cy],
              [stage.l - 34, stage.b + 10],
              [edge + 16, H - 130],
              [tipX + 18, H - 12],
              mine,
            ],
      ),
    };
  }

  if (kind === "voice") {
    const title = boxOf("title");
    const draft = boxOf("draft");
    if (!title || !draft) return undefined;
    /* Ends under the draft: this one is still waiting for your Send. */
    return {
      main: pen(
        isTall
          ? [
              tipIn,
              [tipX - 2, 34],
              [W * 0.4, 44],
              [W * 0.8, 40],
              [W - edge - 4, title.t + 10],
              [W - edge, title.b + 40],
              [W - edge, draft.t - 30],
              [W - edge - 8, draft.b + 22],
              [W * 0.62, draft.b + 34],
              [draft.l + 40, draft.b + 30],
            ]
          : [
              tipIn,
              [tipX + 6, 38],
              [W * 0.2, 62],
              [W * 0.42, 58],
              [W * 0.505, title.t + 40],
              [W * 0.5, draft.cy],
              [W * 0.475, draft.b + 34],
              [draft.cx, draft.b + 44],
              [draft.l + 60, draft.b + 34],
            ],
      ),
    };
  }

  const title = boxOf("title");
  const im = boxOf("date");
  if (!title || !im) return undefined;
  const at = (x: number, y: number): Point => [
    im.l + (x / 1500) * im.w,
    im.t + (y / 1000) * im.h,
  ];
  const [hx, hy] = at(765, isTall ? 26 : 34);
  /* Behind one of them, up between the two, and closed as a heart. */
  const end = [
    at(1180, 330),
    at(960, 350),
    at(812, 300),
    ...heart(hx, hy, (im.w / 1500) * (isTall ? 7.6 : 6.6)),
  ];
  return {
    end: im.t + im.h * 0.05,
    main: pen(
      isTall
        ? [
            [tipX, 26],
            [W * 0.3, 46],
            [W * 0.7, 58],
            [W - edge - 6, title.t + 24],
            [W - edge, title.b + 40],
            [W - edge, im.t - 70],
            [W - edge - 2, im.t + im.h * 0.1],
            ...end,
          ]
        : [
            [tipX + 8, 44],
            [W * 0.17, 92],
            [W * 0.38, 66],
            [W * 0.6, 58],
            [W * 0.78, 92],
            ...curl(
              [W * 0.87, title.t + title.h * 0.42],
              [W * 0.88, title.b + 40],
              W * 0.075,
              [-W * 0.095, 0],
            ),
            at(1330, 210),
            ...end,
          ],
    ),
  };
};
