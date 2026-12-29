import { ThemeMode } from "../../../types";

import type { StateColors } from "../../../types";

/**
 * Peach is not sent yet, ink is sent, grey is theirs (docs/BRAND.md).
 * People get a soft color of their own, so a list is easy to scan.
 * A set date is a calm green; its check is `success`, and "stop" is
 * `destructive`, both in the theme itself.
 */
export const states = {
  [ThemeMode.LIGHT]: {
    draft: [0.86294, 0.08974, 58.548],
    "draft-foreground": [0.21145, 0.00602, 301.035],
    "draft-edge": [0.49662, 0.09935, 48.428],
    sent: [0.21145, 0.00602, 301.035],
    "sent-foreground": [1, 0, 0],
    theirs: [0.93299, 0.00691, 67.74],
    "theirs-foreground": [0.21145, 0.00602, 301.035],
    confirmed: [0.92448, 0.0413, 158.598],
    "confirmed-foreground": [0.21145, 0.00602, 301.035],
    "person-1": [0.87325, 0.03122, 245.15],
    "person-2": [0.87387, 0.03523, 158.595],
    "person-3": [0.87075, 0.03671, 358.451],
    "person-4": [0.86545, 0.02466, 199.891],
    "person-5": [0.88277, 0.01226, 67.667],
    "person-foreground": [0.21145, 0.00602, 301.035],
  },
  [ThemeMode.DARK]: {
    draft: [0.86294, 0.08974, 58.548],
    "draft-foreground": [0.21145, 0.00602, 301.035],
    "draft-edge": [0.86294, 0.08974, 58.548],
    sent: [0.4847, 0.01604, 60.306],
    "sent-foreground": [0.98757, 0.00852, 67.727],
    theirs: [0.3011, 0.01017, 61.096],
    "theirs-foreground": [0.98757, 0.00852, 67.727],
    confirmed: [0.32921, 0.04974, 159.477],
    "confirmed-foreground": [0.98757, 0.00852, 67.727],
    "person-1": [0.87325, 0.03122, 245.15],
    "person-2": [0.87387, 0.03523, 158.595],
    "person-3": [0.87075, 0.03671, 358.451],
    "person-4": [0.86545, 0.02466, 199.891],
    "person-5": [0.88277, 0.01226, 67.667],
    "person-foreground": [0.21145, 0.00602, 301.035],
  },
} satisfies StateColors;
