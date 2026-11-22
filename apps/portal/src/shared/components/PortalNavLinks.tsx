import Link from "next/link";
import { PORTAL_NAV_ITEMS } from "./portalNav";

export default function PortalNavLinks({
  selected,
  onNavigate,
  className,
  activeClassName,
}: {
  selected?: string;
  onNavigate?: () => void;
  className: string;
  activeClassName: string;
}) {
  return PORTAL_NAV_ITEMS.map((item) => (
    <Link
      key={item.href}
      href={item.href}
      prefetch={false}
      onClick={onNavigate}
      className={
        selected === item.href ? `${className} ${activeClassName}` : className
      }
      aria-current={selected === item.href ? "true" : undefined}
    >
      <span aria-hidden="true">{item.icon}</span>
      {item.label}
    </Link>
  ));
}
