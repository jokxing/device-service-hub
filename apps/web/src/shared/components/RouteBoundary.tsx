import { Component, Suspense } from "react";
import type { ReactNode } from "react";
import styles from "./RouteBoundary.module.css";

export default class RouteBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (this.state.failed)
      return (
        <div className={styles.feedback} role="alert">
          <p>页面加载失败，请重新加载后重试。</p>
          <button type="button" onClick={() => window.location.reload()}>
            重新加载页面
          </button>
        </div>
      );
    return (
      <Suspense
        fallback={
          <div className={styles.feedback} role="status">
            正在加载页面…
          </div>
        }
      >
        {this.props.children}
      </Suspense>
    );
  }
}
