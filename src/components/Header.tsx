"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { supabase } from "@/lib/supabase/client";
import { IconMenu, IconX } from "./icons";
import MobileTabBar from "@/app/(marketing)/dashboard/MobileTabBar";
import VaultSoon from "@/app/(marketing)/dashboard/VaultSoon";

const NAV_LINKS = [
  { href: "/#how-it-works", label: "How It Works" },
  { href: "/#compliance-areas", label: "Compliance Areas" },
  { href: "/calculator", label: "Tax Calculator" },
];

export default function Header() {
  const pathname = usePathname();
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  // null = not checked yet, so we briefly render nothing rather than
  // flashing "Log in" for an already-signed-in visitor.
  const [isLoggedIn, setIsLoggedIn] = useState<boolean | null>(null);

  useEffect(() => {
    function onScroll() {
      setScrolled(window.scrollY > 8);
    }
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setIsLoggedIn(!!data.user));

    // The header is part of the root layout and persists across client-side
    // navigations, so a one-time check on mount would go stale the moment
    // someone logs in or out without a full page reload, subscribe instead.
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setIsLoggedIn(!!session?.user);
    });
    return () => subscription.unsubscribe();
  }, []);

  const closeMenu = () => setMenuOpen(false);

  // The signed-in app (dashboard) has its own sidebar and top bar.
  if (pathname?.startsWith("/dashboard") || pathname?.startsWith("/admin")) return null;
  const accountHref = isLoggedIn ? "/dashboard" : "/login";
  const accountLabel = isLoggedIn ? "Dashboard" : "Log in";

  return (
    <>
    <header className={`site-header ${scrolled ? "is-scrolled" : ""}`}>
      <div className="container site-header-inner">
        <Link href="/" className="brand">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-rulla.png" alt="Rulla" className="brand-logo" />
        </Link>

        <div className="header-desktop-only">
          <nav className="main-nav" aria-label="Primary">
            {NAV_LINKS.map((link) => (
              <Link key={link.href} href={link.href}>
                {link.label}
              </Link>
            ))}
          </nav>

          <div className="header-actions">
            {isLoggedIn !== null && (
              <Link href={accountHref} className="nav-login-link">
                {accountLabel}
              </Link>
            )}
          </div>
        </div>

        <button
          type="button"
          className="menu-toggle"
          aria-label={menuOpen ? "Close menu" : "Open menu"}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((open) => !open)}
        >
          {menuOpen ? <IconX /> : <IconMenu />}
        </button>
      </div>

      <nav className={`mobile-nav ${menuOpen ? "is-open" : ""}`} aria-label="Mobile">
        {NAV_LINKS.map((link) => (
          <Link key={link.href} href={link.href} onClick={closeMenu}>
            {link.label}
          </Link>
        ))}
        {isLoggedIn !== null && (
          <Link href={accountHref} onClick={closeMenu}>
            {accountLabel}
          </Link>
        )}
      </nav>
    </header>
    {/* Signed-in visitors on a phone keep the app tabs, so the dashboard is one tap away. */}
    {isLoggedIn && (
      <>
        <MobileTabBar />
        <VaultSoon />
      </>
    )}
    </>
  );
}
