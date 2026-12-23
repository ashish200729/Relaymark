import { EventStory } from "@/components/landing/event-story";
import { Hero } from "@/components/landing/hero";
import { MissedEvents } from "@/components/landing/missed-events";
import { Recovery } from "@/components/landing/recovery";
import { SiteFooter } from "@/components/landing/site-footer";
import { SiteHeader } from "@/components/landing/site-header";

export default function HomePage() {
  return (
    <>
      <SiteHeader />
      <main>
        <Hero />
        <MissedEvents />
        <EventStory />
        <Recovery />
      </main>
      <SiteFooter />
    </>
  );
}
