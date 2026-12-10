import { useEffect, useState } from "react";
import type { TextSearchResults } from "../../../shared/api";
import { useWorkspace } from "../workspace/workspace-context";

const DEBOUNCE_MS = 120;
const MIN_QUERY_LENGTH = 2;
const NO_RESULTS: TextSearchResults = { matches: [], truncated: false };

interface Answer {
  readonly query: string;
  readonly results: TextSearchResults;
}

export function useTextSearch(query: string): TextSearchResults & { readonly pending: boolean } {
  const workspace = useWorkspace();
  const [answer, setAnswer] = useState<Answer>({ query: "", results: NO_RESULTS });
  const searchable = query.length >= MIN_QUERY_LENGTH;

  useEffect(() => {
    if (!searchable) {
      return;
    }
    let stale = false;
    const finish = (results: TextSearchResults) => {
      if (!stale) {
        setAnswer({ query, results });
      }
    };
    const timer = window.setTimeout(() => {
      void workspace.searchText(query).then(finish, () => {
        finish(NO_RESULTS);
      });
    }, DEBOUNCE_MS);
    return () => {
      stale = true;
      window.clearTimeout(timer);
    };
  }, [query, searchable, workspace]);

  const results = searchable ? answer.results : NO_RESULTS;
  return { ...results, pending: searchable && answer.query !== query };
}
