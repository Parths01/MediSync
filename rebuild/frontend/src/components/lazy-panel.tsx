import React, { Component, Suspense, lazy, type ComponentType, type ReactNode } from "react";

/** Keep already-mounted route navigation and siblings usable while this panel loads. */
class PanelBoundary extends Component<{children: ReactNode}, {failed: boolean}> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <div className="panel" role="alert">
        <p>This part of the workspace could not load. Other sections remain available.</p>
        <button type="button" className="btn secondary" onClick={() => window.location.reload()}>
          Reload application
        </button>
      </div>
    ) : this.props.children;
  }
}

export function lazyPanel<P extends object>(load: () => Promise<ComponentType<P>>) {
  const Panel = lazy(async () => ({ default: await load() }));
  return function LazyWorkspacePanel(props: P) {
    return (
      <PanelBoundary>
        <Suspense fallback={<div className="panel" role="status">Loading workspace section…</div>}>
          <Panel {...props} />
        </Suspense>
      </PanelBoundary>
    );
  };
}
