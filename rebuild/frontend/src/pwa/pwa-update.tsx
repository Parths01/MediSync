import { useEffect, useState, useSyncExternalStore } from "react";
import { isPublicEducationalPath, PUBLIC_METADATA_EVENT } from "../platform/metadata";
import {
  activatePublicPwaUpdate,
  getPwaUpdateState,
  subscribePwaUpdate,
} from "./pwa-registration";
import "./pwa-update.css";
export function PwaUpdateNotice({ enabled }: { enabled: boolean }) {
  const state = useSyncExternalStore(subscribePwaUpdate, getPwaUpdateState);
  const [publicRoute, setPublicRoute] = useState(
    () =>
      isPublicEducationalPath(location.pathname) &&
      !location.search &&
      !location.hash,
  );
  useEffect(() => {
    const update = () =>
      setPublicRoute(
        isPublicEducationalPath(location.pathname) &&
          !location.search &&
          !location.hash,
      );
    window.addEventListener(PUBLIC_METADATA_EVENT, update);
    window.addEventListener("popstate", update);
    window.addEventListener("hashchange", update);
    update();
    return () => {
      window.removeEventListener(PUBLIC_METADATA_EVENT, update);
      window.removeEventListener("popstate", update);
      window.removeEventListener("hashchange", update);
    };
  }, []);
  if (!enabled || !publicRoute || (!state.waiting && !state.activating))
    return null;
  return (
    <aside className="pwa-update-notice" aria-label="Public offline update">
      <div>
        <p role="status">
          <strong>
            {state.activating
              ? "Applying public offline update…"
              : "Public offline update available."}
          </strong>
        </p>
        <p>
          Refresh only this public educational page with the new offline shell.
          Private account and health information is never cached.
        </p>
        {state.error && <p role="alert">{state.error}</p>}
      </div>
      <button
        type="button"
        className="button primary"
        disabled={state.activating}
        onClick={activatePublicPwaUpdate}
      >
        Apply public update
      </button>
    </aside>
  );
}
