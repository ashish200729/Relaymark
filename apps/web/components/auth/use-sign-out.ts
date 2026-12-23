"use client";

import { useEffect } from "react";
import { useToast } from "@/components/ui/toast";
import { explainFailure, sendRequest } from "@/lib/send-request";

export function useSignOut() {
  const showToast = useToast();

  // The back button can bring a page back exactly as it was left. Every private
  // page offers signing out, so none is shown out of date or after doing it.
  useEffect(() => {
    const reloadIfKept = ({ persisted }: PageTransitionEvent) => persisted && window.location.reload();
    window.addEventListener("pageshow", reloadIfKept);
    return () => window.removeEventListener("pageshow", reloadIfKept);
  }, []);

  return async function signOut() {
    const { failure } = await sendRequest("POST", "/api/auth/sign-out");
    if (failure) {
      showToast({ title: "You are still signed in", description: explainFailure(failure).advice });
      return;
    }
    // A full page load, so nothing private is left in memory.
    window.location.replace("/sign-in");
  };
}
