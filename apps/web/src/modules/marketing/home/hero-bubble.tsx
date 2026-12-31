"use client";

import Image from "next/image";
import { useRef, useState, useSyncExternalStore } from "react";

import { Icons } from "@workspace/ui-web/icons";

import { Dots } from "./film";
import s from "./home.module.css";

import type { ReactNode } from "react";

/**
 * The first bubble is a message nobody has sent yet, and the visitor can send
 * it. It lives on this page only: no request, no storage, no analytics.
 */
export const HeroBubble = ({
  words,
  sizes,
  children,
}: {
  words: {
    draft: string;
    sent: string;
    send: string;
    again: string;
    reply: string;
  };
  /** What the two portraits ask for. */
  sizes: string;
  children: ReactNode;
}) => {
  const [isSent, setIsSent] = useState(false);
  /** "Again" brings two other people. */
  const [pair, setPair] = useState<0 | 1>(0);
  const sendRef = useRef<HTMLButtonElement>(null);
  const isReady = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );

  const handleClick = () => {
    const button = sendRef.current;
    const bubble = button?.closest<HTMLElement>("[data-part=bubble]");
    if (button && bubble) {
      const b = button.getBoundingClientRect();
      const f = bubble.getBoundingClientRect();
      bubble.style.setProperty("--x", `${b.left + b.width / 2 - f.left}px`);
      bubble.style.setProperty("--y", `${b.top + b.height / 2 - f.top}px`);
    }
    if (isSent) setPair(pair ? 0 : 1);
    setIsSent(!isSent);
  };

  return (
    <div data-sent={isSent} data-pair={pair} className={s.heroState}>
      {children}
      <div className={s.sendBox}>
        <span
          data-sample={isSent ? "sent" : "draft"}
          className="inline-flex items-center gap-2"
        >
          {isSent ? (
            <Icons.Check aria-hidden="true" className="size-5" />
          ) : (
            <Icons.Pencil aria-hidden="true" className="size-5" />
          )}
          {isSent ? words.sent : words.draft}
        </span>
        <button
          ref={sendRef}
          data-part="send"
          type="button"
          disabled={!isReady}
          onClick={handleClick}
          className={s.send}
        >
          {isSent ? words.again : words.send}
          {isSent ? (
            <Icons.RefreshCw aria-hidden="true" />
          ) : (
            <Icons.SendHorizontal
              aria-hidden="true"
              className="rtl:rotate-180"
            />
          )}
        </button>
      </div>
      {/* No words until the visitor acts, so the page load announces nothing.
          The face is here from the start, so Send downloads nothing. */}
      <div role="status">
        <p hidden={!isSent} className={s.reply}>
          {isSent && <span className="sr-only">{words.sent}. </span>}
          <span className={s.face}>
            <Image
              src={`/images/home/${pair ? "sami" : "lea"}.webp`}
              alt=""
              width={780}
              height={780}
              sizes={sizes}
              loading="eager"
            />
          </span>
          <span aria-hidden="true" className={s.replyDots}>
            <Dots />
          </span>
          {isSent && <span className={s.replyText}>{words.reply}</span>}
        </p>
      </div>
    </div>
  );
};

/** Nothing to follow: a press works once the page has loaded its script. */
const subscribe = () => () => undefined;
