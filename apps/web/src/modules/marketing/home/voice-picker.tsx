"use client";

import { useState } from "react";

import { Icons } from "@workspace/ui-web/icons";

import s from "./home.module.css";

interface Accent {
  name: string;
  text: string;
}

export const VoicePicker = ({
  label,
  unsent,
  accents,
}: {
  label: string;
  unsent: string;
  accents: Accent[];
}) => {
  const [picked, setPicked] = useState(0);

  return (
    <div className={s.voicePicker}>
      <div role="group" aria-label={label} className={s.accents}>
        {accents.map(({ name }, i) => (
          <button
            key={name}
            type="button"
            aria-pressed={i === picked}
            onClick={() => setPicked(i)}
          >
            {name}
          </button>
        ))}
      </div>
      <div data-part="draft" className={s.voiceDraft}>
        <small>
          <Icons.Pencil aria-hidden="true" />
          {unsent}
        </small>
        {/* All of them hold the room, so a longer one moves nothing. */}
        <div aria-live="polite">
          {accents.map(({ name, text }, i) => (
            <p key={name} data-on={i === picked}>
              {text}
            </p>
          ))}
        </div>
      </div>
    </div>
  );
};
