import { useState } from "react";
import { BrowserRouter } from "react-router-dom";
import { AppFooter } from "./components/layout/AppFooter";
import { AppHeader } from "./components/layout/AppHeader";
import { MobileBottomNav } from "./components/layout/MobileBottomNav";
import { Button } from "./components/ui/Button";
import { Card } from "./components/ui/Card";
import { Chip } from "./components/ui/Chip";
import { Searchbar } from "./components/ui/Searchbar";
import { StatusBadge } from "./components/ui/StatusBadge";
import { Typography } from "./components/ui/Typography";
import { formatINR } from "./utils/format";

export function App() {
  const [selectedCity, setSelectedCity] = useState("all");
  const [query, setQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("Music");

  return (
    <BrowserRouter>
      <div className="flex min-h-screen flex-col bg-light-background text-brand-ink">
        <AppHeader
          user={null}
          selectedCity={selectedCity}
          onCityChange={setSelectedCity}
          onSignOut={() => {}}
        />

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-10 pb-24 sm:px-6 lg:px-8">
          <section className="space-y-6">
            <div className="space-y-2">
              <Typography variant="label">AshvaLeela Design Foundation</Typography>
              <Typography variant="display" as="h1" className="text-4xl sm:text-5xl">
                Curated Live Experiences
              </Typography>
              <Typography variant="body" className="max-w-2xl text-light-on-secondary-container">
                Phase 5A scaffold, Stitch design tokens, INR currency formatting, and shared UI
                primitives ready for Phase 5B integration.
              </Typography>
            </div>

            <div className="max-w-xl">
              <Searchbar value={query} onChange={setQuery} onSubmit={() => {}} />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {["Music", "Classical", "Theatre", "Sports"].map((category) => (
                <Chip
                  key={category}
                  variant="filter"
                  selected={selectedCategory === category}
                  onClick={() => setSelectedCategory(category)}
                >
                  {category}
                </Chip>
              ))}
            </div>

            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              <Card variant="interactive" className="overflow-hidden">
                <img
                  src="/images/event-symphony.jpg"
                  alt="Evening Symphony"
                  className="h-48 w-full object-cover"
                />
                <div className="space-y-3 p-5">
                  <div className="flex items-center justify-between">
                    <StatusBadge status="ON_SALE" />
                    <Typography variant="mono">{formatINR(249900)}</Typography>
                  </div>
                  <Typography variant="display" as="h3" className="text-2xl">
                    Royal Philharmonic Evening
                  </Typography>
                  <Button variant="primary" className="w-full">
                    Preview Component
                  </Button>
                </div>
              </Card>
            </div>
          </section>
        </main>

        <AppFooter />
        <MobileBottomNav isAdmin={false} />
      </div>
    </BrowserRouter>
  );
}

export default App;
