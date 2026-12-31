"use client";

import { useEffect } from "react";
import { logout } from "@/app/actions/auth";

/**
 * Forgets a session the API no longer accepts, so the shopper is a guest again until they sign in. From the browser: a page
 * cannot change cookies while it renders, and a prefetched page must not.
 */
export function RefusedSession() {
  useEffect(() => {
    void logout();
  }, []);
  return null;
}
