import { useEffect, useState } from "react";

export function useWindowButtons(): boolean {
  const [spaceTaken, setSpaceTaken] = useState(false);

  useEffect(() => window.latexApp.onWindowButtons(setSpaceTaken), []);

  return spaceTaken;
}
