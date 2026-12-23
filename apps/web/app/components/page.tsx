import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Gallery } from "./_gallery/gallery";

export const metadata: Metadata = { title: "Components" };

// For checking components while building. It is not part of the product.
export default function ComponentsPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <Gallery />;
}
