"use client";

import Link from "next/link";
import { Drawer } from "antd";
import type { PublicUser } from "@device-service-hub/contracts";
import { PortalBrand, PortalIdentity } from "./PortalIdentity";
import PortalNavLinks from "./PortalNavLinks";
import styles from "./portal-shell.module.css";

export interface PortalNavDrawerProps {
  user: PublicUser;
  selected?: string;
  open: boolean;
  onClose: () => void;
}

export default function PortalNavDrawer({
  user,
  selected,
  open,
  onClose,
}: PortalNavDrawerProps) {
  return (
    <Drawer
      id="portal-mobile-nav"
      open={open}
      onClose={onClose}
      placement="left"
      width={280}
      closable
      title="门户导航"
      classNames={{ body: styles.drawerBody }}
      destroyOnHidden
    >
      <Link
        className={styles.drawerBrand}
        href="/devices"
        prefetch={false}
        onClick={onClose}
      >
        <PortalBrand drawer />
      </Link>
      <nav className={styles.drawerNav} aria-label="门户导航">
        <PortalNavLinks
          selected={selected}
          onNavigate={onClose}
          className={styles.drawerItem}
          activeClassName={styles.drawerItemActive}
        />
      </nav>
      <div className={styles.drawerProfile}>
        <PortalIdentity user={user} />
      </div>
    </Drawer>
  );
}
