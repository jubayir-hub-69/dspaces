export type MeetingHistoryEntry = {
  historyId: string;
  id: string;
  roomName: string;
  title?: string;
  mode?: "standard" | "important";
  date: string;
  time: string;
  duration: string;
  participants: number;
  role: string;
  summary?: string;
  transcript?: string;
};

const MAX_HISTORY = 50;

function formatDate(date: Date) {
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function formatTime(date: Date) {
  return date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

export function deriveMeetingTitleFromSummary(summary?: string): string | undefined {
  if (!summary || summary.startsWith("❌")) return undefined;
  const lines = summary
    .split(/\r?\n/)
    .map((l) => l.replace(/^[#*•\-–—\d.)\s]+/, "").trim())
    .filter(Boolean);
  for (const line of lines) {
    if (
      /^(english|bengali|বাংলা|summary|overview|tl;?dr|meeting summary)/i.test(line) &&
      line.length < 28
    ) {
      continue;
    }
    if (line.length >= 6) {
      return line.length > 56 ? `${line.slice(0, 54).trim()}…` : line;
    }
  }
  return undefined;
}

export function getSessionMeetingHistory(): MeetingHistoryEntry[] {
  try {
    if (typeof window === "undefined") return [];
    const sessionId = localStorage.getItem("dspaces_active_session");
    if (!sessionId) return [];
    const raw = JSON.parse(localStorage.getItem(`dspaces_history_${sessionId}`) || "[]");
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

export function upsertMeetingHistory(
  historyId: string,
  patch: Partial<MeetingHistoryEntry> & Pick<MeetingHistoryEntry, "id" | "role">
) {
  try {
    if (typeof window === "undefined") return;
    const sessionId = localStorage.getItem("dspaces_active_session");
    if (!sessionId) return;

    const historyKey = `dspaces_history_${sessionId}`;
    const existing: MeetingHistoryEntry[] = JSON.parse(localStorage.getItem(historyKey) || "[]");
    const idx = existing.findIndex((item) => item.historyId === historyId);
    const now = new Date();

    const mergedSummary = patch.summary ?? (idx >= 0 ? existing[idx].summary : "");
    const autoTitle =
      patch.title ||
      (idx >= 0 ? existing[idx].title : undefined) ||
      deriveMeetingTitleFromSummary(mergedSummary);

    const next: MeetingHistoryEntry = {
      historyId,
      id: patch.id,
      roomName: patch.roomName || patch.id,
      title: autoTitle,
      mode: patch.mode ?? (idx >= 0 ? existing[idx].mode : "standard"),
      date: patch.date || (idx >= 0 ? existing[idx].date : formatDate(now)),
      time: patch.time || (idx >= 0 ? existing[idx].time : formatTime(now)),
      duration: patch.duration ?? (idx >= 0 ? existing[idx].duration : "In progress"),
      participants: patch.participants ?? (idx >= 0 ? existing[idx].participants : 1),
      role: patch.role,
      summary: mergedSummary,
      transcript: patch.transcript ?? (idx >= 0 ? existing[idx].transcript : ""),
    };

    if (idx >= 0) {
      existing[idx] = { ...existing[idx], ...next, ...patch, title: autoTitle, historyId };
    } else {
      existing.unshift(next);
    }

    localStorage.setItem(historyKey, JSON.stringify(existing.slice(0, MAX_HISTORY)));
  } catch {
    // Ignore quota / private-mode failures; history is best-effort.
  }
}
