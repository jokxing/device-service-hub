import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { StyleProvider, createCache } from "@ant-design/cssinjs";
import { App as AntdApp, ConfigProvider } from "antd";
import { IconProvider } from "@ant-design/icons";
import { iconStyles } from "@ant-design/icons/es/utils";
import zhCN from "antd/locale/zh_CN";
import App from "../App";
import { theme } from "./theme";
import "../styles/global.css";

export function createApplication(element: HTMLElement, basename?: string) {
  const scope = element.getRootNode();
  const shadow = scope instanceof ShadowRoot ? scope : undefined;
  const popupContainer = shadow ? () => element : undefined;
  const root = createRoot(element);
  const cache = createCache();
  // Icons have a separate, non-clearable dynamic container map. Inside qiankun's
  // ShadowRoot use their exported CSS and opt out of that runtime insertion.
  const iconStyle = shadow ? document.createElement("style") : undefined;
  if (iconStyle) {
    iconStyle.dataset.dshIconStyles = "true";
    iconStyle.textContent = iconStyles;
    shadow?.appendChild(iconStyle);
  }
  const application = (
    <AntdApp
      message={{ getContainer: popupContainer }}
      notification={{ getContainer: popupContainer }}
    >
      <App basename={basename} />
    </AntdApp>
  );
  flushSync(() =>
    root.render(
      <StrictMode>
        <StyleProvider cache={cache} container={shadow}>
          <ConfigProvider
            locale={zhCN}
            theme={theme}
            getPopupContainer={popupContainer}
          >
            {shadow ? (
              <IconProvider value={{ zeroRuntime: true }}>
                {application}
              </IconProvider>
            ) : (
              application
            )}
          </ConfigProvider>
        </StyleProvider>
      </StrictMode>,
    ),
  );
  return () => {
    root.unmount();
    iconStyle?.remove();
  };
}
