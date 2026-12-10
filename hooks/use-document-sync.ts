"use client";

import { useEffect, useRef } from "react";

/** Broadcast file changes only to other open views of this customer. */
export function useDocumentSync(customerId: string | null, refresh: () => Promise<unknown>) {
  const channel = useRef<BroadcastChannel | null>(null);
  useEffect(() => {
    if (!customerId) return;
    const check = () => { if (document.visibilityState === "visible") void refresh().catch(() => undefined); };
    const connection = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("customer-files-" + customerId) : null;
    if (connection) connection.onmessage = () => { void refresh().catch(() => undefined); };
    const timer = window.setInterval(check, 30_000);
    window.addEventListener("online", check);
    document.addEventListener("visibilitychange", check);
    channel.current = connection;
    return () => {
      channel.current = null;
      connection?.close();
      window.clearInterval(timer);
      window.removeEventListener("online", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [customerId, refresh]);

  return () => channel.current?.postMessage("changed");
}
