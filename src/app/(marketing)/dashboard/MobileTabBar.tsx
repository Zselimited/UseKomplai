"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { IconHome, IconDashboard, IconFileText, IconUser } from "@/components/icons";
import { openVault } from "./VaultSoon";

// App-style bottom navigation, mobile only (hidden on desktop in CSS).
// Shown in the signed-in app and, for signed-in visitors, on the website
// too, so the dashboard is always one tap away.
const LEFT = [
  { href: "/", label: "Home", Icon: IconHome, match: "/" },
  { href: "/dashboard", label: "Dashboard", Icon: IconDashboard, match: "/dashboard" },
];
const RIGHT = [{ href: "/dashboard/business", label: "Profile", Icon: IconUser, match: "/dashboard/business" }];

export default function MobileTabBar() {
  const pathname = usePathname();

  const tab = ({ href, label, Icon, match }: (typeof LEFT)[number]) => {
    const active = match === pathname;
    return (
      <Link
        key={label}
        href={href}
        prefetch={false}
        className={`mobile-tab ${active ? "is-active" : ""}`}
        aria-current={active ? "page" : undefined}
      >
        <span className="mobile-tab-icon">
          <Icon />
        </span>
        <span>{label}</span>
      </Link>
    );
  };

  return (
    <nav className="mobile-tabbar" aria-label="App">
      {LEFT.map(tab)}
      <button type="button" className="mobile-tab" onClick={openVault}>
        <span className="mobile-tab-icon">
          <IconFileText />
        </span>
        <span>Vault</span>
      </button>
      {RIGHT.map(tab)}
    </nav>
  );
}
