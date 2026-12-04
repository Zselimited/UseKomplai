"use client";

import { useEffect } from "react";
import { supabase } from "@/lib/supabase/client";

const PING_SECONDS = 30;

/**
 * Tells Rulla the signed-in user is using the app, for the admin
 * analytics (online now, daily/weekly/monthly users, time spent). Only
 * counts time while the page is actually on screen.
 */
export default function ActivityTracker() {
  useEffect(() => {
    let last = Date.now();
    const ping = (seconds: number) => {
      void supabase.rpc("track_activity", { p_seconds: Math.round(seconds) });
    };

    ping(0);
    const timer = window.setInterval(() => {
      const now = Date.now();
      const elapsed = Math.min((now - last) / 1000, 60);
      last = now;
      if (document.visibilityState === "visible") ping(elapsed);
    }, PING_SECONDS * 1000);

    const onVisible = () => {
      last = Date.now();
      if (document.visibilityState === "visible") ping(0);
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  return null;
}
