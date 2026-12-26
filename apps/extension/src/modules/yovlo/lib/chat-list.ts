/** Lowercase, no accents, no Arabic tashkeel/tatweel, one alef. */
export const normalizeName = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f\u064b-\u065f\u0670\u0640]/g, "")
    .replace(/[\u0622\u0623\u0625]/g, "\u0627")
    .toLowerCase();

export const matchesQuery = (name: string, query: string) => {
  const q = normalizeName(query.trim());
  return !q || normalizeName(name).includes(q);
};

interface SearchView {
  query: string;
}

const initial: SearchView = { query: "" };
let view = initial;
const listeners = new Set<() => void>();

const emit = (next: SearchView) => {
  if (next.query === view.query) return;
  view = next;
  for (const listener of listeners) listener();
};

/** Search text, kept in memory so it survives opening a chat. Never stored. */
export const chatListStore = {
  get: () => view,
  subscribe: (cb: () => void) => {
    listeners.add(cb);
    return () => {
      listeners.delete(cb);
    };
  },
  set: (next: SearchView) => emit(next),
  reset: () => emit(initial),
};
