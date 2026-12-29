import {
  Suspense,
  lazy,
  useState,
  useEffect,
  useCallback,
  useRef,
} from "react";
import { createRoot } from "react-dom/client";
import "./style.css";
import "./v2-theme.css";
import "./v2-public-pages.css";
import "./v2-module-pages.css";
import { loadCapabilities, type Capabilities } from "./platform/capabilities";
import { configurePublicPwa } from "./pwa/pwa-registration";
import { PwaUpdateNotice } from "./pwa/pwa-update";
import { applyMetadata } from "./platform/metadata";
import { discardActionToken } from "./platform/action-fragment";
const DemoApp = lazy(() => import("./routes/demo-app"));
const RestrictedAccountPortal = lazy(() =>
  import("./features/production/production-account").then((m) => ({
    default: m.RestrictedAccountPortal,
  })),
);
function Loading() {
  return (
    <main className="bootstrap-panel" role="status">
      <img src="/assets/medisync-mark.svg" alt="" width={44} height={44} />
      <p>Verifying service configuration…</p>
    </main>
  );
}
function CapabilityBootstrap() {
  const [capability, setCapability] = useState<Capabilities | null>(null),
    [loading, setLoading] = useState(true);
  const sequence = useRef(0);
  const retry = useCallback(async () => {
    const n = ++sequence.current;
    setLoading(true);
    setCapability(null);
    applyMetadata(location.pathname, false);
    try {
      const data = await loadCapabilities();
      if (n !== sequence.current) return;
      const educational =
        data.mode === "educational_demo" &&
        !data.production &&
        data.demoEnabled;
      applyMetadata(location.pathname, educational);
      if (data.production) discardActionToken();
      void configurePublicPwa(educational);
      setCapability(data);
    } catch {
      if (n === sequence.current) {
        applyMetadata(location.pathname, false);
        void configurePublicPwa(false);
        discardActionToken();
      }
    } finally {
      if (n === sequence.current) setLoading(false);
    }
  }, []);
  useEffect(() => {
    void retry();
    return () => {
      sequence.current++;
    };
  }, [retry]);
  if (loading) return <Loading />;
  if (!capability)
    return (
      <main className="bootstrap-panel">
        <img src="/assets/medisync-mark.svg" alt="" width={44} height={44} />
        <h1>Service unavailable</h1>
        <p>
          We could not verify the active service configuration. Account access
          and other workflows are unavailable.
        </p>
        <button className="button primary" onClick={retry}>
          Retry service status
        </button>
      </main>
    );
  return (
    <>
      <PwaUpdateNotice
        enabled={
          capability.mode === "educational_demo" &&
          !capability.production &&
          capability.demoEnabled
        }
      />
      <Suspense fallback={<Loading />}>
        {capability.mode === "restricted_account" ||
        capability.mode === "restricted_scheduling" ? (
          <RestrictedAccountPortal capabilities={capability} />
        ) : (
          <DemoApp
            publicDemo={
              capability.mode === "educational_demo" &&
              !capability.production &&
              capability.demoEnabled
            }
          />
        )}
      </Suspense>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<CapabilityBootstrap />);
