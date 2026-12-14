"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  DOCS_GROUPS,
  DOCS_PAGES,
  getAdjacentDocsPages,
  getDocsHref,
  type DocsMotionId,
  type DocsPageData,
} from "../lib/docs-content";
import {
  AiCopilotPipelineMotion,
  AuthHandshakeMotion,
  MeshFailoverMotion,
  SpacesStageMotion,
} from "./DocsMotionGraphics";
import { useTheme } from "./ThemeProvider";

type SearchHit = {
  slug: string;
  href: string;
  pageTitle: string;
  group: string;
  sectionHeading?: string;
  snippet: string;
};

function renderMotionGraphic(id: DocsMotionId) {
  switch (id) {
    case "mesh-failover":
      return <MeshFailoverMotion />;
    case "spaces-stage":
      return <SpacesStageMotion />;
    case "ai-copilot":
      return <AiCopilotPipelineMotion />;
    case "auth-handshake":
      return <AuthHandshakeMotion />;
    default:
      return null;
  }
}

function CopyCodeBlock({
  label,
  language,
  code,
}: {
  label?: string;
  language?: string;
  code: string;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback for restricted clipboard contexts
      const textarea = document.createElement("textarea");
      textarea.value = code;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand("copy");
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      } finally {
        document.body.removeChild(textarea);
      }
    }
  };

  return (
    <div className="my-5 overflow-hidden rounded-2xl border border-[var(--border-line)] bg-[#07080F] text-slate-100 shadow-lg">
      <div className="flex items-center justify-between gap-3 border-b border-white/10 bg-[#0E1019] px-4 py-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <span className="h-2 w-2 rounded-full bg-[#7c5cff]" aria-hidden="true" />
          <span className="truncate font-mono text-xs font-medium text-slate-300">
            {label || "Example"}
          </span>
          {language ? (
            <span className="rounded-md border border-white/10 bg-white/5 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-slate-400">
              {language}
            </span>
          ) : null}
        </div>
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-white/10 transition-colors shrink-0"
          aria-label="Copy code snippet"
        >
          {copied ? (
            <>
              <svg className="h-3.5 w-3.5 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5} aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
              <span className="text-emerald-300">Copied</span>
            </>
          ) : (
            <>
              <svg className="h-3.5 w-3.5 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                <path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" />
              </svg>
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto p-4 font-mono text-xs sm:text-[13px] leading-relaxed text-slate-200">
        <code>{code}</code>
      </pre>
    </div>
  );
}

export function DocsShell({ page }: { page: DocsPageData }) {
  const router = useRouter();
  const { isDark, toggleScheme, motionPaused, setMotionPaused } = useTheme();

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedHit, setSelectedHit] = useState(0);
  const [activeSectionId, setActiveSectionId] = useState<string>(
    page.sections[0]?.id || ""
  );

  const searchDialogRef = useRef<HTMLDialogElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const adjacent = useMemo(() => getAdjacentDocsPages(page.slug), [page.slug]);

  const groupedPages = useMemo(
    () =>
      DOCS_GROUPS.map((group) => ({
        group,
        pages: DOCS_PAGES.filter((item) => item.group === group),
      })),
    []
  );

  // Sync active section on route change + scroll-spy via IntersectionObserver
  useEffect(() => {
    setActiveSectionId(page.sections[0]?.id || "");
    setMobileNavOpen(false);

    if (typeof window === "undefined" || page.sections.length === 0) return;

    const elements = page.sections
      .map((s) => document.getElementById(s.id))
      .filter((el): el is HTMLElement => Boolean(el));

    if (elements.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]?.target?.id) {
          setActiveSectionId(visible[0].target.id);
        }
      },
      {
        rootMargin: "-88px 0px -65% 0px",
        threshold: 0.05,
      }
    );

    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [page]);

  // Open/close native <dialog> for ⌘K search
  const openSearch = useCallback(() => {
    setSearchOpen(true);
    setSelectedHit(0);
  }, []);

  const closeSearch = useCallback(() => {
    setSearchOpen(false);
    setSearchQuery("");
  }, []);

  useEffect(() => {
    const dialog = searchDialogRef.current;
    if (!dialog) return;
    if (searchOpen) {
      if (!dialog.open) dialog.showModal();
      setTimeout(() => searchInputRef.current?.focus(), 20);
    } else if (dialog.open) {
      dialog.close();
    }
  }, [searchOpen]);

  // Global ⌘K / Ctrl+K shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
        setSelectedHit(0);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Build search results across all pages and sections
  const searchHits = useMemo<SearchHit[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      return DOCS_PAGES.slice(0, 8).map((p) => ({
        slug: p.slug,
        href: getDocsHref(p.slug),
        pageTitle: p.title,
        group: p.group,
        snippet: p.description,
      }));
    }

    const hits: SearchHit[] = [];
    for (const p of DOCS_PAGES) {
      const pageHaystack = `${p.title} ${p.navLabel} ${p.group} ${p.description}`.toLowerCase();
      if (pageHaystack.includes(q)) {
        hits.push({
          slug: p.slug,
          href: getDocsHref(p.slug),
          pageTitle: p.title,
          group: p.group,
          snippet: p.description,
        });
      }

      for (const sec of p.sections) {
        const bulletsText = (sec.bullets || [])
          .map((b) => `${b.title} ${b.body}`)
          .join(" ");
        const tableText = (sec.table?.rows || [])
          .map((row) => row.join(" "))
          .join(" ");
        const secHaystack = [
          sec.heading,
          ...(sec.paragraphs || []),
          bulletsText,
          sec.callout?.title || "",
          sec.callout?.body || "",
          tableText,
        ]
          .join(" ")
          .toLowerCase();

        if (secHaystack.includes(q)) {
          const snippetSource =
            sec.paragraphs?.[0] ||
            sec.bullets?.[0]?.body ||
            sec.callout?.body ||
            p.description;
          hits.push({
            slug: `${p.slug}#${sec.id}`,
            href: `${getDocsHref(p.slug)}#${sec.id}`,
            pageTitle: p.title,
            group: p.group,
            sectionHeading: sec.heading,
            snippet: snippetSource,
          });
        }
      }
    }

    return hits.slice(0, 12);
  }, [searchQuery]);

  const navigateToHit = (hit: SearchHit) => {
    closeSearch();
    router.push(hit.href);
  };

  return (
    <div className="min-h-screen relative text-[var(--text-primary)] bg-[var(--bg-base)]">
      {/* Subtle atmospheric background matching dSpaces brand */}
      <div className="bg-aurora bg-aurora-static bg-aurora-subtle" />

      {/* ================================================================= */}
      {/* STICKY DOCS TOPBAR                                                */}
      {/* ================================================================= */}
      <header className="sticky top-0 z-40 h-16 border-b border-[var(--border-line)] bg-white/95 dark:bg-[#0e1019]/85 backdrop-blur-2xl">
        <div className="max-w-[90rem] mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-3">
          {/* Left: Mobile drawer button + Brand */}
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen((v) => !v)}
              aria-label="Toggle documentation navigation"
              aria-expanded={mobileNavOpen}
              className="lg:hidden btn-secondary h-9 w-9 p-0 rounded-xl shrink-0"
            >
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                {mobileNavOpen ? (
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                ) : (
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
                )}
              </svg>
            </button>

            <Link href="/" className="flex items-center gap-2.5 group shrink-0">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand-gradient text-white font-display font-bold text-sm shadow-md shadow-[#7c5cff]/25">
                d
              </span>
              <span className="font-display text-lg font-bold tracking-tight bg-brand-gradient bg-clip-text text-transparent">
                dSpaces
              </span>
            </Link>

            <span className="text-[var(--border-strong)] select-none" aria-hidden="true">
              /
            </span>

            <Link
              href="/docs"
              className="rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-0.5 text-xs font-bold tracking-wide text-[var(--accent-cyan-text)] hover:bg-cyan-500/15 transition-colors"
            >
              Docs
            </Link>
          </div>

          {/* Center: Instant Search Bar Trigger */}
          <button
            type="button"
            onClick={openSearch}
            className="hidden sm:flex items-center justify-between gap-4 w-full max-w-sm rounded-xl border border-slate-300 dark:border-white/10 bg-slate-100 hover:bg-slate-200/80 dark:bg-[#151826] dark:hover:bg-[#1c2033] px-3.5 py-2 text-xs text-slate-700 dark:text-slate-300 hover:border-slate-400 dark:hover:border-white/25 hover:text-slate-950 dark:hover:text-white transition-colors shadow-sm"
            aria-label="Search documentation"
          >
            <span className="flex items-center gap-2 truncate">
              <svg className="h-3.5 w-3.5 shrink-0 text-slate-500 dark:text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                <circle cx="11" cy="11" r="8" />
                <path strokeLinecap="round" d="M21 21l-4.35-4.35" />
              </svg>
              <span>Search docs, routes, features...</span>
            </span>
            <kbd className="rounded-md border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0E1019] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700 dark:text-slate-300 shrink-0">
              ⌘K
            </kbd>
          </button>

          {/* Right: Mobile search + Motion toggle + Theme toggle + Launch App */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={openSearch}
              aria-label="Search documentation"
              className="sm:hidden btn-secondary h-9 w-9 p-0 rounded-xl"
            >
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                <circle cx="11" cy="11" r="8" />
                <path strokeLinecap="round" d="M21 21l-4.35-4.35" />
              </svg>
            </button>

            <button
              type="button"
              onClick={() => setMotionPaused(!motionPaused)}
              aria-label={motionPaused ? "Resume animations" : "Pause animations"}
              title={motionPaused ? "Resume motion graphics" : "Pause motion graphics"}
              className="hidden md:inline-flex btn-secondary h-9 px-2.5 text-xs rounded-xl"
            >
              <span>{motionPaused ? "▶ Motion" : "⏸ Motion"}</span>
            </button>

            <button
              type="button"
              onClick={toggleScheme}
              aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
              className="btn-secondary h-9 w-9 p-0 rounded-xl"
            >
              {isDark ? (
                <svg className="w-4 h-4 text-amber-300" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true">
                  <path d="M10 2a1 1 0 011 1v1a1 1 0 11-2 0V3a1 1 0 011-1zm4.22 4.22a1 1 0 011.415 0l.708.708a1 1 0 01-1.414 1.414l-.708-.708a1 1 0 010-1.414zM18 10a1 1 0 01-1 1h-1a1 1 0 110-2h1a1 1 0 011 1zM15.657 14.243a1 1 0 010 1.415l-.708.708a1 1 0 01-1.414-1.414l.708-.708a1 1 0 011.414 0zM10 18a1 1 0 01-1-1v-1a1 1 0 112 0v1a1 1 0 01-1 1zm-4.22-4.22a1 1 0 01-1.415 0l-.708-.708a1 1 0 011.414-1.414l.708.708a1 1 0 010 1.414zM2 10a1 1 0 011-1h1a1 1 0 110 2H3a1 1 0 01-1-1zm2.343-4.243a1 1 0 010-1.415l.708-.708a1 1 0 011.414 1.414l-.708.708a1 1 0 01-1.414 0zM10 5a5 5 0 100 10 5 5 0 000-10z" />
                </svg>
              ) : (
                <svg className="w-4 h-4 text-slate-700" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true">
                  <path d="M17.293 13.293A8 8 0 016.707 2.707a8.001 8.001 0 1010.586 10.586z" />
                </svg>
              )}
            </button>

            <Link href="/" className="btn-primary h-9 px-3.5 text-xs">
              <span>Launch App</span>
              <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>
      </header>

      {/* Mobile Navigation Drawer */}
      {mobileNavOpen ? (
        <div className="lg:hidden fixed inset-0 top-16 z-30 flex">
          <div
            className="fixed inset-0 top-16 bg-black/60 backdrop-blur-sm"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <nav
            aria-label="Mobile documentation navigation"
            className="relative z-10 w-72 max-w-[82vw] h-[calc(100dvh-4rem)] overflow-y-auto border-r border-[var(--border-line)] bg-[var(--bg-elevated)] p-5 space-y-6"
          >
            {groupedPages.map(({ group, pages }) => (
              <div key={group} className="space-y-2">
                <p className="px-2.5 text-[11px] font-bold uppercase tracking-wider text-[var(--text-subtle)]">
                  {group}
                </p>
                <ul className="space-y-1">
                  {pages.map((item) => {
                    const active = item.slug === page.slug;
                    return (
                      <li key={item.slug}>
                        <Link
                          href={getDocsHref(item.slug)}
                          aria-current={active ? "page" : undefined}
                          onClick={() => setMobileNavOpen(false)}
                          className={`flex items-center justify-between rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
                            active
                              ? "bg-[#7c5cff]/15 text-[var(--accent-violet-text)] border border-[#7c5cff]/35 font-semibold"
                              : "text-[var(--text-muted)] hover:bg-[var(--hover-tint)] hover:text-[var(--text-primary)]"
                          }`}
                        >
                          <span>{item.navLabel}</span>
                          {active ? (
                            <span className="h-1.5 w-1.5 rounded-full bg-cyan-400" aria-hidden="true" />
                          ) : null}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </nav>
        </div>
      ) : null}

      {/* ================================================================= */}
      {/* 3-COLUMN DOCS BODY                                                */}
      {/* ================================================================= */}
      <div className="relative z-10 max-w-[90rem] mx-auto flex items-start">
        {/* LEFT SIDEBAR (Desktop) */}
        <aside
          aria-label="Documentation sections"
          className="hidden lg:block w-64 xl:w-72 shrink-0 sticky top-16 h-[calc(100dvh-4rem)] overflow-y-auto custom-scrollbar border-r border-[var(--border-line)] px-4 py-6"
        >
          <nav className="space-y-6">
            {groupedPages.map(({ group, pages }) => (
              <div key={group} className="space-y-1.5">
                <p className="px-3 text-[11px] font-bold uppercase tracking-wider text-[var(--text-subtle)]">
                  {group}
                </p>
                <ul className="space-y-0.5">
                  {pages.map((item) => {
                    const active = item.slug === page.slug;
                    return (
                      <li key={item.slug}>
                        <Link
                          href={getDocsHref(item.slug)}
                          aria-current={active ? "page" : undefined}
                          className={`group flex items-center justify-between rounded-xl px-3 py-2 text-[13.5px] transition-colors ${
                            active
                              ? "bg-[#7c5cff]/14 text-[var(--text-primary)] font-semibold border border-[#7c5cff]/35 shadow-sm"
                              : "text-[var(--text-muted)] hover:bg-[var(--hover-tint)] hover:text-[var(--text-primary)] border border-transparent"
                          }`}
                        >
                          <span className="truncate">{item.navLabel}</span>
                          {active ? (
                            <span className="h-1.5 w-1.5 rounded-full bg-[#22d3ee] shrink-0" aria-hidden="true" />
                          ) : null}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </nav>

          {/* Compact Status Card at Sidebar Bottom */}
          <div className="mt-8 rounded-2xl border border-[var(--border-line)] bg-[var(--surface-1)] p-3.5 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold">
              <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
              <span>dSpaces Platform Docs</span>
            </div>
            <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
              Inspect live node readiness, storage health, and AI model status at any time.
            </p>
            <a
              href="/api/health"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[11px] font-mono font-semibold text-[var(--accent-cyan-text)] hover:underline"
            >
              GET /api/health →
            </a>
          </div>
        </aside>

        {/* CENTER ARTICLE */}
        <main className="min-w-0 flex-1 px-4 sm:px-8 lg:px-12 py-8 sm:py-10">
          <article className="max-w-3xl mx-auto animate-enter">
            {/* Breadcrumb */}
            <nav aria-label="Breadcrumb" className="mb-4 flex items-center gap-2 text-xs text-[var(--text-muted)]">
              <Link href="/docs" className="hover:text-[var(--text-primary)] transition-colors">
                Docs
              </Link>
              <span aria-hidden="true">/</span>
              <span>{page.group}</span>
              <span aria-hidden="true">/</span>
              <span className="font-semibold text-[var(--text-primary)]">{page.navLabel}</span>
            </nav>

            {/* Page Header */}
            <header className="space-y-3 pb-7 border-b border-[var(--border-line)]">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#7c5cff]/35 bg-[#7c5cff]/12 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[var(--accent-violet-text)]">
                {page.eyebrow}
              </span>
              <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-[var(--text-primary)]">
                {page.title}
              </h1>
              <p className="text-base sm:text-lg leading-relaxed text-[var(--text-muted)]">
                {page.description}
              </p>
            </header>

            {/* Photorealistic Real-Human Editorial Hero Image (Nano Banana) */}
            {page.heroImage ? (
              <figure className="my-7 overflow-hidden rounded-2xl border border-[var(--border-line)] bg-[var(--surface-1)] shadow-xl">
                <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#07080F]">
                  <img
                    src={page.heroImage.src}
                    alt={page.heroImage.alt}
                    loading="eager"
                    className="h-full w-full object-cover"
                  />
                  <div
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/65 via-black/20 to-transparent"
                    aria-hidden="true"
                  />
                </div>
                <figcaption className="flex items-center justify-between gap-3 border-t border-[var(--border-line)] bg-[var(--surface-2)] px-4 py-2.5 text-xs text-[var(--text-muted)]">
                  <span>{page.heroImage.caption}</span>
                  <span className="shrink-0 font-mono text-[10px] uppercase tracking-wider text-[var(--accent-cyan-text)]">
                    dSpaces Editorial
                  </span>
                </figcaption>
              </figure>
            ) : null}

            {/* Overview Quick-Start Cards */}
            {page.cards && page.cards.length > 0 ? (
              <div className="my-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
                {page.cards.map((card) => (
                  <Link
                    key={card.href}
                    href={card.href}
                    className="spotlight-card group rounded-2xl border border-[var(--border-line)] bg-[var(--surface-1)] p-5 hover:border-[#7c5cff]/45 transition-all"
                  >
                    <div className="flex items-center justify-between gap-2 mb-2.5">
                      <span className="rounded-md border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-cyan-text)]">
                        {card.badge}
                      </span>
                      <span className="text-sm text-[var(--text-muted)] group-hover:text-[var(--accent-cyan-text)] group-hover:translate-x-0.5 transition-all" aria-hidden="true">
                        →
                      </span>
                    </div>
                    <h2 className="font-display text-base font-bold text-[var(--text-primary)] mb-1.5">
                      {card.title}
                    </h2>
                    <p className="text-xs sm:text-[13px] leading-relaxed text-[var(--text-muted)]">
                      {card.body}
                    </p>
                  </Link>
                ))}
              </div>
            ) : null}

            {/* Structured Content Sections */}
            <div className="mt-8 space-y-11">
              {page.sections.map((section) => (
                <section
                  key={section.id}
                  id={section.id}
                  className="scroll-mt-24 space-y-4"
                >
                  <div className="group flex items-center gap-2">
                    <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                      {section.heading}
                    </h2>
                    <a
                      href={`#${section.id}`}
                      aria-label={`Link to ${section.heading}`}
                      className="opacity-0 group-hover:opacity-100 focus:opacity-100 text-sm font-mono text-[var(--accent-cyan-text)] transition-opacity"
                    >
                      #
                    </a>
                  </div>

                  {section.paragraphs?.map((paragraph, idx) => (
                    <p
                      key={idx}
                      className="text-sm sm:text-[15px] leading-7 text-[var(--text-muted)]"
                    >
                      {paragraph}
                    </p>
                  ))}

                  {section.bullets && section.bullets.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      {section.bullets.map((bullet, idx) => (
                        <div
                          key={idx}
                          className="rounded-xl border border-[var(--border-line)] bg-[var(--surface-1)] p-4 space-y-1.5"
                        >
                          <div className="flex items-start gap-2">
                            <span
                              className="mt-1.5 h-2 w-2 rounded-full bg-gradient-to-r from-[#7c5cff] to-[#22d3ee] shrink-0"
                              aria-hidden="true"
                            />
                            <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
                              {bullet.title}
                            </h3>
                          </div>
                          <p className="pl-4 text-xs sm:text-[13px] leading-relaxed text-[var(--text-muted)]">
                            {bullet.body}
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : null}

                  {/* Interactive Motion Graphic */}
                  {section.motion ? renderMotionGraphic(section.motion) : null}

                  {/* Callout Box */}
                  {section.callout ? (
                    <div
                      className={`rounded-2xl border p-4 sm:p-5 space-y-1.5 ${
                        section.callout.tone === "security"
                          ? "border-emerald-500/35 bg-emerald-500/8"
                          : section.callout.tone === "tip"
                            ? "border-[#7c5cff]/35 bg-[#7c5cff]/10"
                            : "border-cyan-500/35 bg-cyan-500/8"
                      }`}
                    >
                      <p
                        className={`text-xs font-bold uppercase tracking-wider ${
                          section.callout.tone === "security"
                            ? "text-emerald-500 dark:text-emerald-300"
                            : section.callout.tone === "tip"
                              ? "text-[var(--accent-violet-text)]"
                              : "text-[var(--accent-cyan-text)]"
                        }`}
                      >
                        {section.callout.tone === "security"
                          ? "Security Architecture"
                          : section.callout.tone === "tip"
                            ? "Pro Tip"
                            : "Note"}{" "}
                        · {section.callout.title}
                      </p>
                      <p className="text-xs sm:text-sm leading-relaxed text-[var(--text-primary)]/90">
                        {section.callout.body}
                      </p>
                    </div>
                  ) : null}

                  {/* Data Table */}
                  {section.table ? (
                    <div className="my-4 overflow-x-auto rounded-2xl border border-[var(--border-line)] bg-[var(--surface-1)]">
                      <table className="w-full text-left border-collapse text-xs sm:text-[13px]">
                        <thead>
                          <tr className="border-b border-[var(--border-line)] bg-[var(--surface-2)]">
                            {section.table.headers.map((header, idx) => (
                              <th
                                key={idx}
                                className="px-4 py-3 font-bold text-[var(--text-primary)] whitespace-nowrap"
                              >
                                {header}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--border-line)]">
                          {section.table.rows.map((row, rowIdx) => (
                            <tr
                              key={rowIdx}
                              className="hover:bg-[var(--hover-tint)] transition-colors"
                            >
                              {row.map((cell, cellIdx) => (
                                <td
                                  key={cellIdx}
                                  className={`px-4 py-3 align-top leading-relaxed ${
                                    cellIdx === 0
                                      ? "font-mono text-xs font-semibold text-[var(--accent-cyan-text)] whitespace-nowrap"
                                      : "text-[var(--text-muted)]"
                                  }`}
                                >
                                  {cell}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : null}

                  {/* Copyable Code Block */}
                  {section.code ? (
                    <CopyCodeBlock
                      label={section.code.label}
                      language={section.code.language}
                      code={section.code.code}
                    />
                  ) : null}
                </section>
              ))}
            </div>

            {/* Prev / Next Navigation Cards */}
            <nav
              aria-label="Page pagination"
              className="mt-14 pt-7 border-t border-[var(--border-line)] grid grid-cols-1 sm:grid-cols-2 gap-4"
            >
              {adjacent.prev ? (
                <Link
                  href={getDocsHref(adjacent.prev.slug)}
                  className="group rounded-2xl border border-[var(--border-line)] bg-[var(--surface-1)] p-4 hover:border-[#7c5cff]/45 transition-all"
                >
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-subtle)]">
                    ← Previous
                  </span>
                  <p className="mt-1 font-display text-sm font-bold text-[var(--text-primary)] group-hover:text-[var(--accent-cyan-text)] transition-colors">
                    {adjacent.prev.title}
                  </p>
                </Link>
              ) : (
                <div />
              )}

              {adjacent.next ? (
                <Link
                  href={getDocsHref(adjacent.next.slug)}
                  className="group rounded-2xl border border-[var(--border-line)] bg-[var(--surface-1)] p-4 text-right hover:border-[#7c5cff]/45 transition-all"
                >
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-subtle)]">
                    Next →
                  </span>
                  <p className="mt-1 font-display text-sm font-bold text-[var(--text-primary)] group-hover:text-[var(--accent-cyan-text)] transition-colors">
                    {adjacent.next.title}
                  </p>
                </Link>
              ) : null}
            </nav>

            {/* Footer */}
            <footer className="mt-10 pt-6 border-t border-[var(--border-line)] flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--text-subtle)]">
              <span>dSpaces Documentation · Decentralized WebRTC Rooms, Spaces & Live AI</span>
              <div className="flex items-center gap-4">
                <Link href="/" className="hover:text-[var(--text-primary)] transition-colors">
                  Home
                </Link>
                <Link href="/docs/api-reference" className="hover:text-[var(--text-primary)] transition-colors">
                  API Reference
                </Link>
                <Link href="/docs/deployment" className="hover:text-[var(--text-primary)] transition-colors">
                  Deployment
                </Link>
              </div>
            </footer>
          </article>
        </main>

        {/* RIGHT STICKY TOC ("On This Page") */}
        <aside
          aria-label="On this page"
          className="hidden xl:block w-60 shrink-0 sticky top-16 h-[calc(100dvh-4rem)] overflow-y-auto px-5 py-8"
        >
          <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-subtle)] mb-3">
            On This Page
          </p>
          <ul className="space-y-1.5 border-l border-[var(--border-line)]">
            {page.sections.map((sec) => {
              const isCurrent = activeSectionId === sec.id;
              return (
                <li key={sec.id}>
                  <a
                    href={`#${sec.id}`}
                    className={`block -ml-px border-l-2 pl-3 py-1 text-xs leading-snug transition-colors ${
                      isCurrent
                        ? "border-[#22d3ee] font-semibold text-[var(--accent-cyan-text)]"
                        : "border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]"
                    }`}
                  >
                    {sec.heading}
                  </a>
                </li>
              );
            })}
          </ul>

          <div className="mt-8 rounded-2xl border border-[var(--border-line)] bg-[var(--surface-1)] p-3.5 space-y-2.5">
            <p className="text-xs font-bold text-[var(--text-primary)]">Ready to try it live?</p>
            <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
              Launch an encrypted video room or moderated Spaces stage right in your browser.
            </p>
            <Link href="/" className="btn-primary w-full py-2 text-xs">
              Open dSpaces →
            </Link>
          </div>
        </aside>
      </div>

      {/* ================================================================= */}
      {/* INSTANT ⌘K SEARCH DIALOG                                          */}
      {/* ================================================================= */}
      <dialog
        ref={searchDialogRef}
        onClose={() => {
          setSearchOpen(false);
          setSearchQuery("");
        }}
        onClick={(e) => {
          if (e.target === searchDialogRef.current) closeSearch();
        }}
        aria-label="Search dSpaces Documentation"
        className="w-[min(94vw,38rem)] rounded-2xl overflow-hidden"
      >
        <div className="rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] shadow-2xl overflow-hidden">
          <div className="flex items-center gap-3 border-b border-[var(--border-line)] px-4 py-3">
            <svg className="h-4 w-4 text-[var(--accent-cyan-text)] shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
              <circle cx="11" cy="11" r="8" />
              <path strokeLinecap="round" d="M21 21l-4.35-4.35" />
            </svg>
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSelectedHit(0);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setSelectedHit((prev) =>
                    searchHits.length ? (prev + 1) % searchHits.length : 0
                  );
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setSelectedHit((prev) =>
                    searchHits.length
                      ? (prev - 1 + searchHits.length) % searchHits.length
                      : 0
                  );
                } else if (e.key === "Enter" && searchHits[selectedHit]) {
                  e.preventDefault();
                  navigateToHit(searchHits[selectedHit]);
                } else if (e.key === "Escape") {
                  closeSearch();
                }
              }}
              placeholder="Search documentation (e.g. Spaces, SIWS, AI, /api/get-token)..."
              className="w-full bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-subtle)] focus:outline-none"
            />
            <button
              type="button"
              onClick={closeSearch}
              className="rounded-lg border border-[var(--border-line)] px-2 py-0.5 font-mono text-[10px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              ESC
            </button>
          </div>

          <div className="max-h-[60dvh] overflow-y-auto p-2">
            {searchHits.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-[var(--text-muted)]">
                No documentation matches found for &ldquo;{searchQuery}&rdquo;.
              </div>
            ) : (
              <ul className="space-y-1">
                {searchHits.map((hit, idx) => (
                  <li key={`${hit.slug}-${idx}`}>
                    <button
                      type="button"
                      onClick={() => navigateToHit(hit)}
                      onMouseEnter={() => setSelectedHit(idx)}
                      className={`w-full rounded-xl px-3.5 py-2.5 text-left transition-colors ${
                        idx === selectedHit
                          ? "bg-[#7c5cff]/16 border border-[#7c5cff]/35"
                          : "border border-transparent hover:bg-[var(--hover-tint)]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-xs sm:text-sm font-bold text-[var(--text-primary)] truncate">
                          {hit.pageTitle}
                          {hit.sectionHeading ? (
                            <span className="font-normal text-[var(--accent-cyan-text)]">
                              {" "}
                              · {hit.sectionHeading}
                            </span>
                          ) : null}
                        </span>
                        <span className="shrink-0 rounded-md border border-[var(--border-line)] px-1.5 py-0.5 text-[10px] text-[var(--text-muted)]">
                          {hit.group}
                        </span>
                      </div>
                      <p className="mt-1 line-clamp-1 text-xs text-[var(--text-muted)]">
                        {hit.snippet}
                      </p>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </dialog>
    </div>
  );
}
