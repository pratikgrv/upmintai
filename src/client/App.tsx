import { useState } from "react";
import { Layout } from "./components/Layout";
import { useRoute } from "./hooks/useRoute";
import { FeedPage } from "./pages/FeedPage";
import { InvestigationPage } from "./pages/InvestigationPage";
import { ReportPage } from "./pages/ReportPage";

export function App() {
  const { route, navigate } = useRoute();
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const activeTab = route.name === "report" ? "report" : "feed";

  return (
    <Layout
      activeTab={activeTab}
      lastSyncedAt={lastSyncedAt}
      onNavigate={navigate}
    >
      {route.name === "feed" && (
        <FeedPage
          onOpenInvestigation={(slug) => navigate(`/investigations/${slug}`)}
          onSyncUpdate={setLastSyncedAt}
        />
      )}

      {route.name === "investigation" && (
        <InvestigationPage
          slug={route.slug}
          onBack={() => navigate("/")}
        />
      )}

      {route.name === "report" && (
        <ReportPage
          date={route.date}
          onOpenInvestigation={(slug) => navigate(`/investigations/${slug}`)}
        />
      )}
    </Layout>
  );
}
