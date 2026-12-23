import type { Metadata } from "next";
import { ConnectStep } from "@/components/setup/connect-step";

export const metadata: Metadata = { title: "Connect your sources" };

export default function ConnectPage() {
  return <ConnectStep />;
}
