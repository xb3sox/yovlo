/** The demo as data: each step is a list of frames, each frame changes the scene. */
export type FilmMode = "you" | "auto";

export const filmSteps = ["write", "draft", "send", "agree"] as const;

export interface FilmWords {
  name: string;
  first: string;
  mine: string;
  last: string;
  draft: string;
  why: string;
  loves: string;
  free: string;
  yes: string;
  autoDraft: string;
  autoYes: string;
  invite: string;
  place: string;
  with: string;
  when: string;
  confirmed: string;
  confirm: string;
  met: string;
  tab: string;
  type: string;
  cursor: string;
  remembers: string;
  draftUnsent: string;
  inviteUnsent: string;
  redo: string;
  ask: string;
  send: string;
  sendInvite: string;
  waiting: string;
  next: string;
  cancel: string;
  /** "Sending to Lea in 10s", from 10 down to 0. */
  hold: string[];
}

export interface FilmLine {
  from: "me" | "them";
  text: string;
}

export interface FilmScene {
  lines: FilmLine[];
  isTyping: boolean;
  chips: string[];
  /** What the panel holds above its button. */
  heard?: string;
  draft?: { text: string; label: string; why: string };
  hold?: number;
  plan?: "open" | "set";
  button: { label: string; isOn: boolean };
  view: "all" | "chat" | "panel";
  cursor?: "send" | "confirm";
  isPressed: boolean;
}

export interface FilmFrame {
  ms: number;
  scene: FilmScene;
}

type Change = Partial<FilmScene>;

/** Four steps of ready scenes: any frame can be shown on its own. */
export const makeFilm = (mode: FilmMode, t: FilmWords): FilmFrame[][] => {
  const isAuto = mode === "auto";
  const off = { label: t.send, isOn: false };
  const text = isAuto ? t.autoDraft : t.draft;
  const draft = { text, label: t.draftUnsent, why: t.why };
  let scene: FilmScene = {
    lines: [
      { from: "them", text: t.first },
      { from: "me", text: t.mine },
    ],
    isTyping: false,
    chips: [],
    button: off,
    view: "chat",
    isPressed: false,
  };
  const frame = (ms: number, change: Change): FilmFrame => {
    scene = { ...scene, ...change };
    return { ms, scene };
  };
  const say = (from: FilmLine["from"], line: string): Change => ({
    isTyping: false,
    lines: [...scene.lines, { from, text: line }],
  });

  const write = [
    frame(900, {}),
    frame(1400, { isTyping: true }),
    frame(1700, say("them", t.last)),
  ];
  const drafts = [
    frame(1000, { view: "panel", heard: t.last }),
    frame(900, { chips: [t.loves] }),
    frame(2600, { draft }),
    frame(900, { button: { label: t.send, isOn: true } }),
  ];
  const sent: Change = {
    ...say("me", text),
    heard: undefined,
    draft: undefined,
    hold: undefined,
    cursor: undefined,
    isPressed: false,
    button: off,
    view: "all",
  };
  const send = isAuto
    ? [
        ...t.hold.map((_, i) => frame(330, { hold: i, button: off })),
        frame(2300, sent),
      ]
    : [
        frame(1200, { cursor: "send" }),
        frame(260, { isPressed: true }),
        frame(2400, sent),
      ];
  const answer = isAuto ? t.autoYes : t.yes;
  const agree = [
    frame(1500, { view: "chat", isTyping: true }),
    frame(1400, { ...say("them", answer), chips: [t.loves, t.free] }),
    ...(isAuto
      ? [
          frame(1700, {
            view: "panel",
            heard: answer,
            draft: { text: t.invite, label: t.inviteUnsent, why: t.free },
            button: { label: t.sendInvite, isOn: true },
          }),
          frame(1200, { cursor: "send" }),
          frame(260, { isPressed: true }),
          frame(3600, {
            ...sent,
            ...say("me", t.invite),
            button: { label: t.sendInvite, isOn: false },
          }),
        ]
      : [
          frame(1500, { view: "panel", plan: "open" }),
          frame(1200, { cursor: "confirm" }),
          frame(260, { isPressed: true }),
          frame(1000, { isPressed: false, plan: "set" }),
          frame(2800, { cursor: undefined, view: "all" }),
        ]),
  ];
  return [write, drafts, send, agree];
};
