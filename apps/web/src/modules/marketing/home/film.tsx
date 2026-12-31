"use client";

import Image from "next/image";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { cn } from "@workspace/ui";
import { Icons } from "@workspace/ui-web/icons";

import { filmSteps, makeFilm } from "./film-script";
import s from "./home.module.css";

import type { FilmFrame, FilmMode, FilmScene, FilmWords } from "./film-script";
import type { CSSProperties, ReactNode } from "react";

type StepText = Record<
  (typeof filmSteps)[number],
  { title: string; body: string }
>;

interface FilmProps {
  words: FilmWords;
  steps: Record<FilmMode, StepText>;
  labels: {
    modes: string;
    you: string;
    auto: string;
    play: string;
    pause: string;
  };
  /** Drawn headlines and notes, from the server. */
  title: ReactNode;
  titles: Record<FilmMode, ReactNode>;
  /** What is made up here is always said; the risk joins it on Autopilot. */
  notes: { sample: string; risk: string };
}

const MODES = ["you", "auto"] as const;

/** The live window: it plays while on screen, and every step can be opened. */
export const Film = ({
  words,
  steps,
  labels,
  title,
  titles,
  notes,
}: FilmProps) => {
  const [mode, setMode] = useState<FilmMode>("you");
  const [{ step, at }, setPlace] = useState({ step: 0, at: 0 });
  const [isPaused, setIsPaused] = useState(false);
  const [isSeen, setIsSeen] = useState(false);
  const isCalm = useSyncExternalStore(
    onCalmChange,
    () => window.matchMedia(CALM).matches,
    () => false,
  );
  const stageRef = useRef<HTMLDivElement>(null);
  const stepsRef = useRef<HTMLDivElement>(null);
  /** What a paused frame has left. */
  const rest = useRef<{ frame: FilmFrame; ms: number }>(undefined);
  const film = useMemo(() => makeFilm(mode, words), [mode, words]);
  const frames = film[step] ?? [];
  const last = frames.length - 1;
  const index = isCalm ? last : Math.min(at, last);
  const frame = frames[index];
  const isPlaying = isSeen && !isPaused && !isCalm;

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const observer = new IntersectionObserver(
      ([entry]) => setIsSeen(Boolean(entry?.isIntersecting)),
      { threshold: 0.3 },
    );
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!isPlaying || !frame) return;
    const ms = rest.current?.frame === frame ? rest.current.ms : frame.ms;
    const start = performance.now();
    const timer = setTimeout(
      () =>
        setPlace(
          index < last
            ? { step, at: index + 1 }
            : { step: (step + 1) % filmSteps.length, at: 0 },
        ),
      ms,
    );
    return () => {
      clearTimeout(timer);
      rest.current = { frame, ms: ms - (performance.now() - start) };
    };
  }, [frame, index, isPlaying, last, step]);

  // A pause holds everything that moves, not only the next frame. The steps'
  // words finish their short fade: half faded they are hard to read.
  const isHeld = isPaused && !isCalm;
  useEffect(() => {
    if (!isHeld) return;
    const moving = [
      stageRef.current,
      ...(stepsRef.current?.querySelectorAll("button > i") ?? []),
    ]
      .flatMap((part) => part?.getAnimations({ subtree: true }) ?? [])
      .filter(({ playState }) => playState === "running");
    for (const animation of moving) animation.pause();
    return () => {
      for (const animation of moving)
        if (animation.playState === "paused") animation.play();
    };
  }, [isHeld]);

  if (!frame) return null;
  const open = (next: number) => {
    setIsPaused(false);
    setPlace({ step: next, at: 0 });
  };

  return (
    <>
      <div className={s.liveHead}>
        <h2 data-part="title" className={s.title}>
          <span className="block">{title} </span>
          <span className={s.swap}>
            {MODES.map((key) => (
              <span key={key} data-on={key === mode} aria-hidden={key !== mode}>
                {titles[key]}
              </span>
            ))}
          </span>
        </h2>
        <div
          data-part="modes"
          role="group"
          aria-label={labels.modes}
          className={s.modes}
          data-mode={mode}
        >
          {MODES.map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={key === mode}
              onClick={() => {
                setMode(key);
                open(0);
              }}
            >
              {labels[key]}
            </button>
          ))}
        </div>
      </div>

      <div
        ref={stageRef}
        data-part="stage"
        aria-hidden="true"
        className={s.stage}
      >
        <World scene={frame.scene} words={words} />
      </div>

      <div ref={stepsRef} className={s.steps}>
        {filmSteps.map((key, i) => (
          <button
            key={key}
            type="button"
            aria-current={i === step ? "step" : undefined}
            className={s.step}
            style={barOf(frames, i - step, index, isCalm)}
            onClick={() => open(i)}
          >
            <i />
            <b>{steps[mode][key].title}</b> <span>{steps[mode][key].body}</span>
          </button>
        ))}
        <button
          type="button"
          className={s.play}
          aria-label={isPaused ? labels.play : labels.pause}
          onClick={() => setIsPaused(!isPaused)}
        >
          {isPaused ? <Icons.Play /> : <Icons.Pause />}
        </button>
        <p aria-hidden="true" className={s.caption}>
          <b>{steps[mode][filmSteps[step] ?? "write"].title}</b>
          <span>{steps[mode][filmSteps[step] ?? "write"].body}</span>
        </p>
      </div>
      <p className={s.fine}>
        {mode === "auto" && <span className="block">{notes.risk}</span>}
        {notes.sample}
      </p>
    </>
  );
};

const CALM = "(prefers-reduced-motion: reduce)";
const onCalmChange = (change: () => void) => {
  const query = window.matchMedia(CALM);
  query.addEventListener("change", change);
  return () => query.removeEventListener("change", change);
};

/** How far a step's bar is, and how long it takes to get there. */
const barOf = (
  frames: FilmFrame[],
  distance: number,
  index: number,
  isCalm: boolean,
) => {
  const total = frames.reduce((sum, { ms }) => sum + ms, 0);
  const done = frames.slice(0, index + 1).reduce((sum, { ms }) => sum + ms, 0);
  const share = distance < 0 || (isCalm && !distance) ? 1 : done / total;
  return {
    "--p": distance > 0 ? 0 : share,
    "--ms": distance === 0 ? `${frames[index]?.ms ?? 0}ms` : "0ms",
  } as CSSProperties;
};

/** The browser window, drawn once at its own size and scaled to the page. */
const World = ({ scene, words }: { scene: FilmScene; words: FilmWords }) => {
  const worldRef = useRef<HTMLDivElement>(null);
  const linesRef = useRef<HTMLDivElement>(null);
  const cursorRef = useRef<HTMLDivElement>(null);
  const slotTop = useRef(0);
  const { view, cursor, lines, draft, plan } = scene;
  // Phones show one column: a date that is set stays in view.
  const column =
    view === "panel" || (view === "all" && plan) ? "panel" : "chat";

  useLayoutEffect(() => {
    const world = worldRef.current;
    const stage = world?.parentElement;
    if (!world || !stage) return;
    const look = () => {
      world.style.transform = cameraOf(stage, world, view, column);
    };
    const observer = new ResizeObserver(look);
    observer.observe(stage);
    look();
    return () => observer.disconnect();
  }, [view, column]);

  useLayoutEffect(() => {
    const world = worldRef.current;
    const hand = cursorRef.current;
    if (!world || !hand) return;
    const target = cursor && world.querySelector(`[data-at=${cursor}]`);
    if (!target) {
      hand.style.transform = "";
      return;
    }
    const spot = spotOf(target, world);
    hand.style.transform = `translate(${spot.x + spot.w / 2 - 8}px, ${spot.y + spot.h * 0.6 - 6}px)`;
  }, [cursor]);

  // A draft that is sent flies from the panel into the chat.
  useLayoutEffect(() => {
    const world = worldRef.current;
    if (!draft) return;
    const box = world?.querySelector("[data-at=draft]");
    if (world && box) slotTop.current = spotOf(box, world).y;
  }, [draft]);
  const count = lines.length;
  useLayoutEffect(() => {
    const world = worldRef.current;
    const line = linesRef.current?.lastElementChild;
    if (!count || !world || !line || !slotTop.current) return;
    if (!line.matches("[data-from=me]")) return;
    if (window.matchMedia(CALM).matches) return;
    const from = world.querySelector("[data-at=slot]");
    if (!from) return;
    const a = spotOf(from, world);
    const b = spotOf(line, world);
    line.animate(
      [
        {
          transform: `translate(${a.x - b.x}px, ${slotTop.current - b.y}px)`,
          backgroundColor: "#ffc497",
          color: "#19181b",
        },
        { backgroundColor: "#ffc497", color: "#19181b", offset: 0.5 },
        { transform: "none" },
      ],
      { duration: 980, easing: "cubic-bezier(.55,0,.2,1)" },
    );
    slotTop.current = 0;
  }, [count]);

  return (
    <div ref={worldRef} className={s.world}>
      <div className={s.bar}>
        <i />
        <i />
        <i />
        <span className={s.tab}>{words.tab}</span>
        <span className={cn(s.tab, s.panelTab)}>
          <Icons.LogoText />
        </span>
      </div>

      <div data-col="chat" className={s.chat}>
        <div className={s.chatHead}>
          <Face size={48} />
          <b>{words.name}</b>
        </div>
        <div ref={linesRef} className={s.lines}>
          <div className={s.met}>
            <Face size={100} />
            {words.met}
          </div>
          {lines.map(({ from, text }) => (
            <p key={text} data-from={from} className={s.line}>
              {text}
            </p>
          ))}
          {scene.isTyping && (
            <p data-from="them" className={s.line}>
              <Dots />
            </p>
          )}
        </div>
        <div className={s.composer}>{words.type}</div>
      </div>

      <div data-col="panel" className={s.panel}>
        <div className={s.chatHead}>
          <Face size={48} />
          <span>
            <b>{words.name}</b>
            <small>{words.next}</small>
          </span>
        </div>
        <div className={s.memory}>
          {scene.chips.length > 0 && <small>{words.remembers}</small>}
          <div>
            {scene.chips.map((chip) => (
              <span key={chip}>{chip}</span>
            ))}
          </div>
        </div>
        <div data-at="slot" className={s.slot}>
          <Slot scene={scene} words={words} />
        </div>
        {!scene.plan && (
          <div className={s.actions}>
            <span>{words.ask}</span>
            <span
              data-at="send"
              data-on={scene.button.isOn}
              data-pressed={scene.isPressed}
            >
              <b>{scene.button.label}</b>
              <Icons.SendHorizontal />
            </span>
          </div>
        )}
      </div>

      <div ref={cursorRef} className={s.cursor} data-pressed={scene.isPressed}>
        <svg viewBox="0 0 32 32">
          <path
            d="M6 4.5 26 14l-8.6 2.7L13.6 25 6 4.5Z"
            fill="#19181B"
            stroke="#FFFAF5"
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
        </svg>
        <b>{words.cursor}</b>
      </div>
    </div>
  );
};

/** What waits above the panel's button. */
const Slot = ({ scene, words }: { scene: FilmScene; words: FilmWords }) => {
  const { heard, draft, hold, plan } = scene;
  if (plan)
    return (
      <div className={s.plan} data-set={plan === "set"}>
        <small>{words.with}</small>
        <p>
          {words.place}
          <br />
          {words.when}
        </p>
        <span data-at="confirm" data-pressed={scene.isPressed}>
          {plan === "set" && <Icons.Check />}
          {plan === "set" ? words.confirmed : words.confirm}
        </span>
      </div>
    );
  if (!heard) return <p className={s.waiting}>{words.waiting}</p>;
  return (
    <>
      <p className={s.heard}>{heard}</p>
      {draft && (
        <div data-at="draft" className={s.draft}>
          <small>
            <Icons.Pencil />
            {draft.label}
          </small>
          <p>
            {draft.text.split(" ").map((word, i) => (
              <span
                key={`${word}-${i}`}
                style={{ animationDelay: `${i * 95}ms` }}
              >
                {word}{" "}
              </span>
            ))}
          </p>
          <em>{draft.why}</em>
          <span>
            <Icons.RefreshCw />
            {words.redo}
          </span>
        </div>
      )}
      {hold !== undefined && (
        <div className={s.hold}>
          <b>{words.hold[hold]}</b>
          <i
            style={{
              transform: `scaleX(${1 - (hold + 1) / words.hold.length})`,
            }}
          />
          <span>{words.cancel}</span>
        </div>
      )}
    </>
  );
};

export const Dots = () => (
  <span className={s.dots}>
    <i />
    <i />
    <i />
  </span>
);

const Face = ({ size }: { size: number }) => (
  <span className={s.face} style={{ width: size, height: size }}>
    <Image src="/images/home/lea.webp" alt="" width={160} height={160} />
  </span>
);

/** Where something is inside the window, whatever the camera is doing. */
const spotOf = (el: Element, world: HTMLElement) => {
  const r = el.getBoundingClientRect();
  const w = world.getBoundingClientRect();
  const k = w.width / world.offsetWidth || 1;
  return {
    x: (r.left - w.left) / k,
    y: (r.top - w.top) / k,
    w: r.width / k,
    h: r.height / k,
  };
};

/** Never shows past the window's own edge. */
const keep = (v: number, low: number) => Math.min(0, Math.max(low, v));

/** Phones see one column at a time; wide screens lean in on the panel. */
const cameraOf = (
  stage: HTMLElement,
  world: HTMLElement,
  view: FilmScene["view"],
  column: "chat" | "panel",
) => {
  const col = world.querySelector(`[data-col=${column}]`);
  if (!(col instanceof HTMLElement)) return "";
  const { clientWidth: sw, clientHeight: sh } = stage;
  const { offsetWidth: W, offsetHeight: H } = world;
  const isPhone = window.matchMedia("(max-width: 760px)").matches;
  const middle = col.offsetLeft + col.offsetWidth / 2;
  let k = Math.max(sw / W, sh / H);
  let x = W / 2;
  let y = H / 2;
  if (isPhone) {
    k = sw / col.offsetWidth;
    x = middle;
  } else if (view === "panel") {
    k *= sw < 1000 ? 1.3 : 1;
    x = middle;
    y = H;
  }
  const tx = keep(sw / 2 - x * k, sw - W * k);
  const ty = keep(sh / 2 - y * k, sh - H * k);
  return `translate(${tx.toFixed(2)}px, ${ty.toFixed(2)}px) scale(${k.toFixed(4)})`;
};
