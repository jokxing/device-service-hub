"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Avatar, Button } from "antd";
import { MenuOutlined } from "@ant-design/icons";
import type { PublicUser } from "@device-service-hub/contracts";
import { PortalBrand, PortalIdentity } from "./PortalIdentity";
import LogoutButton from "../../features/auth/components/LogoutButton";
import { getPortalPageTitle, matchPortalNavHref } from "./portalNav";
import styles from "./portal-shell.module.css";
import PortalNavLinks from "./PortalNavLinks";
import PortalMenu from "./PortalMenu";

export default function PortalServiceChrome({
  user,
  children,
}: {
  user: PublicUser;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const selected = matchPortalNavHref(pathname);
  const title = getPortalPageTitle(pathname);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuRequested, setMenuRequested] = useState(false);
  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);
  return (
    <div className={styles.shell}>
      <aside className={styles.sidebar} data-portal-sidebar>
        <Link className={styles.brand} href="/devices" prefetch={false}>
          <PortalBrand />
        </Link>
        <div className={styles.workspaceLabel}>
          用户门户 <span>报修入口</span>
        </div>
        <nav className={styles.navigation} aria-label="门户导航">
          <PortalNavLinks
            selected={selected}
            className={styles.navItem}
            activeClassName={styles.navItemActive}
          />
        </nav>
        <div className={styles.sidebarBottom}>
          <div className={styles.environment}>
            <i />
            本地服务环境
            <span>v0.1</span>
          </div>
          <div className={styles.profile}>
            <PortalIdentity user={user} />
          </div>
        </div>
      </aside>
      <div className={styles.mainShell}>
        <header className={styles.topbar}>
          <div className={styles.topbarStart}>
            <Button
              type="text"
              className={styles.menuButton}
              icon={<MenuOutlined />}
              aria-label="打开门户导航"
              aria-expanded={menuOpen}
              aria-controls="portal-mobile-nav"
              onClick={() => {
                setMenuRequested(true);
                setMenuOpen(true);
              }}
            >
              <span className={styles.menuLabel}>菜单</span>
            </Button>
            <div className={styles.breadcrumb}>
              用户门户<span>/</span>
              <strong>{title}</strong>
            </div>
          </div>
          <div className={styles.topbarEnd}>
            <span className={styles.envBadge}>
              <i />
              用户门户
            </span>
            <span className={styles.separator} />
            <Avatar
              className={styles.desktopAvatar}
              size={29}
              style={{
                background: "#e9effa",
                color: "#557098",
                fontSize: 11,
              }}
            >
              <span aria-hidden="true">{user.name.slice(-2)}</span>
            </Avatar>
            <LogoutButton />
          </div>
        </header>
        {menuRequested && (
          <PortalMenu
            user={user}
            selected={selected}
            open={menuOpen}
            onClose={() => setMenuOpen(false)}
          />
        )}
        <main className={styles.content}>{children}</main>
        <footer className={styles.footer}>设备资料来自设备服务平台</footer>
      </div>
    </div>
  );
}
