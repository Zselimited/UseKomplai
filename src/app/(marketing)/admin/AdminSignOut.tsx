"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase/client";

export default function AdminSignOut() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className="admin-topbar-link admin-signout"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await supabase.auth.signOut();
        router.push("/login");
        router.refresh();
      }}
    >
      {busy ? "Signing out..." : "Sign out"}
    </button>
  );
}
