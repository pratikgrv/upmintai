import { useCallback, useEffect, useState } from "react";

export type AppRoute =
  | { name: "feed" }
  | { name: "investigation"; slug: string }
  | { name: "report"; date?: string }
  | { name: "track-record" };

function parsePath(pathname: string): AppRoute {
  if (pathname.startsWith("/investigations/")) {
    const slug = decodeURIComponent(pathname.replace("/investigations/", ""));
    if (slug) return { name: "investigation", slug };
  }
  if (pathname === "/track-record") {
    return { name: "track-record" };
  }
  if (pathname === "/reports/latest") {
    return { name: "report" };
  }
  if (pathname.startsWith("/reports/")) {
    const date = decodeURIComponent(pathname.replace("/reports/", ""));
    if (date) return { name: "report", date };
  }
  return { name: "feed" };
}

export function useRoute() {
  const [route, setRoute] = useState<AppRoute>(() =>
    parsePath(window.location.pathname),
  );

  useEffect(() => {
    const onPop = () => setRoute(parsePath(window.location.pathname));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const navigate = useCallback((to: string) => {
    if (window.location.pathname === to) return;
    window.history.pushState({}, "", to);
    setRoute(parsePath(to));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  return { route, navigate };
}
