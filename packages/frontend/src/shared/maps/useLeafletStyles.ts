"use client";

import { useEffect } from "react";

/** Leaflet's published CSS uses legacy IE filters that the Next bundler cannot parse. */
export function useLeafletStyles() {
  useEffect(() => {
    const id = "leaflet-stylesheet";
    if (document.getElementById(id)) return;
    const link = document.createElement("link");
    link.id = id;
    link.rel = "stylesheet";
    link.href = "/leaflet.css";
    document.head.appendChild(link);
  }, []);
}
