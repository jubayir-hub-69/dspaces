import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DocsShell } from "../../../components/DocsShell";
import { DOCS_PAGES, getDocsPageBySlug } from "../../../lib/docs-content";

export function generateStaticParams() {
  return DOCS_PAGES.filter((page) => page.slug !== "overview").map((page) => ({
    slug: page.slug,
  }));
}

export function generateMetadata({
  params,
}: {
  params: { slug: string };
}): Metadata {
  const page = getDocsPageBySlug(params.slug);
  if (!page) {
    return { title: "Documentation Not Found" };
  }
  return {
    title: `${page.title} — Docs`,
    description: page.description,
  };
}

export default function DocsDetailPage({
  params,
}: {
  params: { slug: string };
}) {
  const page = getDocsPageBySlug(params.slug);
  if (!page) notFound();
  return <DocsShell page={page} />;
}
