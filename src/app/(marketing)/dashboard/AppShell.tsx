"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase/client";
import {
  IconHome,
  IconSparkles,
  IconCheckCircle,
  IconCalendar,
  IconCalculator,
  IconMessageQuestion,
  IconStar,
  IconLogout,
  IconBell,
  IconMenu,
  IconX,
  IconHelpCircle,
  IconFileText,
  IconShield,
} from "@/components/icons";
import MobileTabBar from "./MobileTabBar";
import ActivityTracker from "./ActivityTracker";
import VaultSoon, { openVault } from "./VaultSoon";
import { FEEDBACK_OPEN_EVENT } from "./FeedbackPrompt";

export const OPEN_AREA_EVENT = "rulla:open-area";

export type ShellNotification = {
  id: string;
  text: string;
  tone: "danger" | "warning" | "info";
  /** Compliance area to open when tapped, if any. */
  code?: string;
};

type NavItem =
  | { kind: "link"; href: string; label: string; Icon: typeof IconHome; match?: string; soon?: boolean }
  | { kind: "external"; href: string; label: string; Icon: typeof IconHome }
  | { kind: "feedback"; label: string; Icon: typeof IconHome }
  | { kind: "vault"; label: string; Icon: typeof IconHome };

function navItems(supportLink: string, isAdmin: boolean): NavItem[] {
  const items: NavItem[] = [
    { kind: "link", href: "/dashboard", label: "Dashboard", Icon: IconHome, match: "/dashboard" },
    { kind: "link", href: "/dashboard#rio", label: "Rio (AI Assistant)", Icon: IconSparkles, soon: true },
    { kind: "link", href: "/dashboard#compliance", label: "Compliance", Icon: IconCheckCircle },
    { kind: "link", href: "/dashboard#deadlines", label: "Calendar & Reminders", Icon: IconCalendar },
    { kind: "vault", label: "Documents (Vault)", Icon: IconFileText },
    { kind: "link", href: "/calculator", label: "Tax Calculator", Icon: IconCalculator },
    { kind: "external", href: supportLink, label: "Request Support", Icon: IconMessageQuestion },
    { kind: "feedback", label: "Give Feedback", Icon: IconStar },
  ];
  if (isAdmin) items.push({ kind: "link", href: "/admin", label: "Admin", Icon: IconShield, match: "/admin" });
  return items;
}

function NavList({ items, pathname, onNavigate }: { items: NavItem[]; pathname: string; onNavigate: () => void }) {
  return (
    <nav className="shell-nav" aria-label="Dashboard">
      {items.map((item) => {
        const inner = (
          <>
            <item.Icon />
            <span>{item.label}</span>
            {((item.kind === "link" && item.soon) || item.kind === "vault") && <span className="shell-nav-soon">Soon</span>}
          </>
        );
        if (item.kind === "external") {
          return (
            <a key={item.label} href={item.href} target="_blank" rel="noopener noreferrer" className="shell-nav-item" onClick={onNavigate}>
              {inner}
            </a>
          );
        }
        if (item.kind === "vault") {
          return (
            <button
              key={item.label}
              type="button"
              className="shell-nav-item"
              onClick={() => {
                onNavigate();
                openVault();
              }}
            >
              {inner}
            </button>
          );
        }
        if (item.kind === "feedback") {
          return (
            <button
              key={item.label}
              type="button"
              className="shell-nav-item"
              onClick={() => {
                onNavigate();
                window.dispatchEvent(new Event(FEEDBACK_OPEN_EVENT));
              }}
            >
              {inner}
            </button>
          );
        }
        return (
          <Link
            key={item.label}
            href={item.href}
            prefetch={false}
            className={`shell-nav-item ${item.match === pathname ? "is-active" : ""}`}
            onClick={onNavigate}
          >
            {inner}
          </Link>
        );
      })}
    </nav>
  );
}

function SignOutLink() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className="shell-nav-item shell-signout"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await supabase.auth.signOut();
        router.push("/");
        router.refresh();
      }}
    >
      <IconLogout />
      <span>{busy ? "Signing out..." : "Sign out"}</span>
    </button>
  );
}

function NotificationBell({ notifications }: { notifications: ShellNotification[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const count = notifications.length;

  useEffect(() => {
    if (!open) return;
    function onDown(event: MouseEvent) {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  return (
    <div className="bell" ref={ref}>
      <button
        type="button"
        className={`bell-btn ${count > 0 ? "has-unread" : ""}`}
        aria-label={count > 0 ? `${count} notifications` : "Notifications"}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <IconBell />
        {count > 0 && <span className="bell-dot" aria-hidden="true" />}
      </button>
      {open && (
        <div className="bell-panel" role="dialog" aria-label="Notifications">
          <p className="bell-panel-title">Notifications</p>
          {count === 0 ? (
            <p className="bell-empty">You&apos;re all caught up.</p>
          ) : (
            <ul className="bell-list">
              {notifications.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    className={`bell-item is-${n.tone}`}
                    onClick={() => {
                      setOpen(false);
                      if (n.code) window.dispatchEvent(new CustomEvent(OPEN_AREA_EVENT, { detail: n.code }));
                    }}
                  >
                    <span className="bell-item-dot" />
                    {n.text}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * App frame for the signed-in area: purple sidebar and top bar on desktop,
 * compact top bar, slide-out menu and bottom tabs on mobile.
 */
export default function AppShell({
  greeting,
  name,
  businessLine,
  avatarLetter,
  notifications,
  supportLink,
  isAdmin = false,
  children,
}: {
  greeting: string;
  /** Shown after the greeting on desktop, on its own line on mobile. */
  name?: string | null;
  businessLine: string;
  avatarLetter: string;
  notifications: ShellNotification[];
  supportLink: string;
  isAdmin?: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  // Desktop only: the sidebar can be hidden and shown again.
  const [collapsed, setCollapsed] = useState(false);
  const items = navItems(supportLink, isAdmin);
  const close = () => setMenuOpen(false);
  const toggleMenu = () => {
    if (window.matchMedia("(min-width: 1024px)").matches) setCollapsed((c) => !c);
    else setMenuOpen(true);
  };

  return (
    <div className={`app-shell ${collapsed ? "is-collapsed" : ""}`}>
      <ActivityTracker />
      <aside className="shell-sidebar">
        <div className="shell-sidebar-head">
          <Link href="/" prefetch={false} className="shell-logo" aria-label="Rulla home page">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-rulla-white.png" alt="Rulla" />
          </Link>
          <button type="button" className="shell-icon-btn is-light shell-sidebar-close" aria-label="Close menu" onClick={() => setCollapsed(true)}>
            <IconX />
          </button>
        </div>
        <NavList items={items} pathname={pathname} onNavigate={close} />
        <SignOutLink />
      </aside>

      {/* Mobile slide-out menu */}
      <div className={`shell-drawer-backdrop ${menuOpen ? "is-open" : ""}`} onClick={close} aria-hidden="true" />
      <aside className={`shell-drawer ${menuOpen ? "is-open" : ""}`} aria-hidden={!menuOpen}>
        <div className="shell-drawer-head">
          <Link href="/" prefetch={false} onClick={close} aria-label="Rulla home page">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-rulla-white.png" alt="Rulla" />
          </Link>
          <button type="button" className="shell-icon-btn is-light" aria-label="Close menu" onClick={close}>
            <IconX />
          </button>
        </div>
        <NavList items={items} pathname={pathname} onNavigate={close} />
        <SignOutLink />
      </aside>

      <div className="shell-main">
        <header className="shell-topbar">
          <button
            type="button"
            className="shell-icon-btn shell-menu-btn"
            aria-label={collapsed ? "Show menu" : "Open menu"}
            onClick={toggleMenu}
          >
            <IconMenu />
          </button>
          <Link href="/" prefetch={false} className="shell-topbar-logo" aria-label="Rulla home page">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-rulla.png" alt="Rulla" />
          </Link>

          <div className="shell-greeting">
            <h1>
              {greeting}
              {name ? `, ${name}` : ""} <span className="wave" aria-hidden="true">👋</span>
            </h1>
            <Link href="/dashboard/business" prefetch={false} className="shell-greeting-business">
              {businessLine}
            </Link>
          </div>

          <div className="shell-topbar-actions">
            <NotificationBell notifications={notifications} />
            <a href={supportLink} target="_blank" rel="noopener noreferrer" className="shell-icon-btn shell-help" aria-label="Get help">
              <IconHelpCircle />
            </a>
            <Link href="/dashboard/business" prefetch={false} className="shell-avatar" aria-label="Your business profile">
              {avatarLetter}
            </Link>
          </div>
        </header>

        {/* Greeting sits under the top bar on mobile */}
        <div className="shell-greeting-mobile">
          {name ? (
            <>
              <p className="shell-greeting-hello">
                {greeting} <span className="wave" aria-hidden="true">👋</span>
              </p>
              <h1>{name}</h1>
            </>
          ) : (
            <h1>
              {greeting} <span className="wave" aria-hidden="true">👋</span>
            </h1>
          )}
          <Link href="/dashboard/business" prefetch={false} className="shell-greeting-business">
            {businessLine}
          </Link>
        </div>

        <div className="shell-content">{children}</div>
      </div>

      <MobileTabBar />
      <VaultSoon />
    </div>
  );
}
