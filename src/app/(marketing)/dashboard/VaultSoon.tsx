"use client";

import { useEffect, useState } from "react";
import Modal from "@/components/Modal";
import { IconFileText } from "@/components/icons";

export const VAULT_OPEN_EVENT = "rulla:open-vault";

export function openVault() {
  window.dispatchEvent(new Event(VAULT_OPEN_EVENT));
}

/** "Coming soon" popup for the Documents Vault, opened from the menu or bottom tab. */
export default function VaultSoon() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(VAULT_OPEN_EVENT, show);
    return () => window.removeEventListener(VAULT_OPEN_EVENT, show);
  }, []);

  if (!open) return null;

  return (
    <Modal onClose={() => setOpen(false)}>
      <div className="feedback-prompt">
        <span className="vault-hero-icon">
          <IconFileText />
        </span>
        <h3>Documents Vault</h3>
        <p>
          The Vault is where you&apos;ll store your important business files, like your CAC certificate, tax receipts and
          clearance certificates, all in one safe place. You can easily come back to them and download them whenever you
          need them.
        </p>
        <span className="vault-soon">Coming soon</span>
      </div>
    </Modal>
  );
}
