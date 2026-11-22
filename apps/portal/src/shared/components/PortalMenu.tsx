"use client";

import { Component, lazy, Suspense } from "react";
import type { ReactNode } from "react";
import type { PortalNavDrawerProps } from "./PortalNavDrawer";
import styles from "./portal-shell.module.css";

const PortalNavDrawer = lazy(() => import("./PortalNavDrawer"));

class MenuErrorBoundary extends Component<
  { children: ReactNode; open: boolean; onClose: () => void },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    if (!this.props.open) return null;
    return (
      <div className={styles.menuFeedback} role="alert">
        <span>导航加载失败，请重新加载页面后重试。</span>
        <button type="button" onClick={() => window.location.reload()}>
          重新加载页面
        </button>
        <button type="button" onClick={this.props.onClose}>
          关闭提示
        </button>
      </div>
    );
  }
}

export default function PortalMenu(props: PortalNavDrawerProps) {
  return (
    <MenuErrorBoundary open={props.open} onClose={props.onClose}>
      <Suspense
        fallback={
          props.open ? (
            <div className={styles.menuFeedback} role="status">
              <span>正在加载导航…</span>
              <button type="button" onClick={props.onClose}>
                取消
              </button>
            </div>
          ) : null
        }
      >
        <PortalNavDrawer {...props} />
      </Suspense>
    </MenuErrorBoundary>
  );
}
