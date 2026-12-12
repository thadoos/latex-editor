import { useSyncExternalStore } from "react";
import { BibDraftStore, type BibDraftSnapshot } from "./bib-draft";

export const bibDraftStore = new BibDraftStore({
  get: (key) => window.localStorage.getItem(key),
  set: (key, value) => {
    window.localStorage.setItem(key, value);
  },
  remove: (key) => {
    window.localStorage.removeItem(key);
  },
});

export function useBibDraft(): BibDraftSnapshot {
  return useSyncExternalStore(bibDraftStore.subscribe, bibDraftStore.getSnapshot);
}
