"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { IconHome, IconCheckCircle, IconFileText, IconUser } from "@/components/icons";
import { openVault } from "./VaultSoon";

// App-style bottom navigation, mobile only (hidden on desktop in CSS).
// Records and the AI assistant join here once they ship.
const TABS = [
  // Home goes to the Rulla home page, like the logo.
  { href: "/", label: "Home", Icon: IconHome, match: "/" },
  { href: "/dashboard#compliance", label: "Compliance", Icon: IconCheckCircle, match: "/dashboard" },
  { href: "/dashboard/business", label: "Profile", Icon: IconUser, match: "/dashboard/business" },
];

export default function MobileTabBar() {
  const pathname = usePathname();

  return (
    <nav className="mobile-tabbar" aria-label="Dashboard">
      {TABS.slice(0, 2).map(({ href, label, Icon, match }) => (
        <Link key={label} href={href} prefetch={false} className={`mobile-tab ${match === pathname ? "is-active" : ""}`}>
          <Icon />
          <span>{label}</span>
        </Link>
      ))}
      <button type="button" className="mobile-tab" onClick={openVault}>
        <IconFileText />
        <span>Vault</span>
      </button>
      {TABS.slice(2).map(({ href, label, Icon, match }) => (
        <Link key={label} href={href} prefetch={false} className={`mobile-tab ${match === pathname ? "is-active" : ""}`}>
          <Icon />
          <span>{label}</span>
        </Link>
      ))}
    </nav>
  );
}
