import { Gallery } from "./components/_gallery/gallery";

export default function HomePage() {
  // Temporary: shows every component here until the real home page exists.
  if (process.env.NODE_ENV === "development") return <Gallery />;

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-2 px-6 py-16">
      <h1 className="text-2xl font-medium tracking-tight">Relaymark</h1>
      <p className="text-muted-foreground">Nothing is built here yet.</p>
    </main>
  );
}
