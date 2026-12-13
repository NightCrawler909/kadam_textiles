import { useEffect, useRef } from "react";
import { useBlocker } from "react-router-dom";
export function useUnsaved(dirty: boolean) {
  const bypass = useRef(false);
  const blocker = useBlocker(() => dirty && !bypass.current);
  useEffect(() => {
    if (blocker.state === "blocked") {
      if (
        window.confirm(
          "You have unsaved changes. Leave this page and discard them?",
        )
      )
        blocker.proceed();
      else blocker.reset();
    }
  }, [blocker]);
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => {
      if (dirty) e.preventDefault();
    };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);
  return () => {
    bypass.current = true;
  };
}
