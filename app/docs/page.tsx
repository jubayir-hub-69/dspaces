import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DocsShell } from "../../components/DocsShell";
import { getDocsPageBySlug } from "../../lib/docs-content";

export const metadata: Metadata = {
  title: "Documentation",
  description:
    "Official dSpaces documentation: decentralized WebRTC video rooms, moderated Spaces stages, live AI Co-pilot, Solana SIWS & Email OTP authentication, and API reference.",
};

export default function DocsIndexPage() {
  const page = getDocsPageBySlug("overview");
  if (!page) notFound();
  return <DocsShell page={page} />;
}
