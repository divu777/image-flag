import { create } from "zustand";
import { api, JobSummary } from "../api/client";

export type Tab = "all" | "processing" | "succeeded" | "failed" | "flagged";

interface TabState {
  items: JobSummary[];
  nextCursor: string | null;
  loading: boolean;
}

interface Notification {
  id: string;
  jobId: string;
  message: string;
  tone: "info" | "success" | "error" | "warning";
}

interface JobStoreState {
  tabs: Record<Tab, TabState>;
  notifications: Notification[];
  fetchTab: (tab: Tab, opts?: { reset?: boolean }) => Promise<void>;
  applyEvent: (event: { jobId: string; status: string; flagged?: boolean; flaggedCategory?: string | null }) => void;
  addUploadedJob: (job: JobSummary) => void;
  removeJob: (jobId: string) => void;
  dismissNotification: (id: string) => void;
  connectSse: () => () => void;
}

const emptyTab: TabState = { items: [], nextCursor: null, loading: false };

function tabToStatus(tab: Tab): string | undefined {
  if (tab === "flagged" || tab === "all") return undefined;
  return tab;
}

export const useJobStore = create<JobStoreState>((set, get) => ({
  tabs: {
    all: { ...emptyTab },
    processing: { ...emptyTab },
    succeeded: { ...emptyTab },
    failed: { ...emptyTab },
    flagged: { ...emptyTab },
  },
  notifications: [],

  async fetchTab(tab, opts = {}) {
    const state = get().tabs[tab];
    if (state.loading) return;
    set((s) => ({ tabs: { ...s.tabs, [tab]: { ...s.tabs[tab], loading: true } } }));

    const cursor = opts.reset ? undefined : state.nextCursor ?? undefined;
    const res = await api.listJobs({
      status: tabToStatus(tab),
      flagged: tab === "flagged" ? true : undefined,
      cursor,
    });

    set((s) => ({
      tabs: {
        ...s.tabs,
        [tab]: {
          items: opts.reset ? res.items : [...s.tabs[tab].items, ...res.items],
          nextCursor: res.nextCursor,
          loading: false,
        },
      },
    }));
  },

  applyEvent(event) {
    const tone = event.status === "failed" ? "error" : event.flagged ? "warning" : event.status === "succeeded" ? "success" : "info";
    const message =
      event.status === "failed"
        ? "A job failed processing."
        : event.flagged
          ? `Upload flagged: ${event.flaggedCategory}`
          : event.status === "succeeded"
            ? "A job finished processing."
            : "A job started processing.";

    set((s) => {
      const tabs = { ...s.tabs };
      for (const key of Object.keys(tabs) as Tab[]) {
        tabs[key] = { ...tabs[key], items: tabs[key].items.filter((i) => i.jobId !== event.jobId) };
      }

      const existing =
        s.tabs.all.items.find((i) => i.jobId === event.jobId) ??
        s.tabs.processing.items.find((i) => i.jobId === event.jobId) ??
        s.tabs.succeeded.items.find((i) => i.jobId === event.jobId) ??
        s.tabs.failed.items.find((i) => i.jobId === event.jobId);

      const updated: JobSummary = {
        jobId: event.jobId,
        status: event.status as JobSummary["status"],
        createdAt: existing?.createdAt ?? new Date().toISOString(),
        originalFilename: existing?.originalFilename ?? "",
        caption: existing?.caption ?? null,
        labels: existing?.labels ?? null,
        flagged: event.flagged ?? existing?.flagged ?? false,
        flaggedCategory: event.flaggedCategory ?? existing?.flaggedCategory ?? null,
      };

      tabs.all = { ...tabs.all, items: [updated, ...tabs.all.items] };

      if (updated.status === "processing" || updated.status === "pending") {
        tabs.processing = { ...tabs.processing, items: [updated, ...tabs.processing.items] };
      } else if (updated.status === "succeeded") {
        tabs.succeeded = { ...tabs.succeeded, items: [updated, ...tabs.succeeded.items] };
        if (updated.flagged) {
          tabs.flagged = { ...tabs.flagged, items: [updated, ...tabs.flagged.items] };
        }
      } else if (updated.status === "failed") {
        tabs.failed = { ...tabs.failed, items: [updated, ...tabs.failed.items] };
      }

      return {
        tabs,
        notifications: [...s.notifications, { id: crypto.randomUUID(), jobId: event.jobId, message, tone }],
      };
    });
  },

  // The SSE "processing" event for a freshly uploaded job can arrive before
  // the next listJobs() refresh does, and the event payload carries no
  // filename — so applyEvent would otherwise insert a blank-name placeholder.
  // Insert the real row immediately using the filename the browser already has.
  addUploadedJob(job) {
    set((s) => ({
      tabs: {
        ...s.tabs,
        all: { ...s.tabs.all, items: [job, ...s.tabs.all.items.filter((i) => i.jobId !== job.jobId)] },
        processing: { ...s.tabs.processing, items: [job, ...s.tabs.processing.items.filter((i) => i.jobId !== job.jobId)] },
      },
    }));
  },

  removeJob(jobId) {
    set((s) => {
      const tabs = { ...s.tabs };
      for (const key of Object.keys(tabs) as Tab[]) {
        tabs[key] = { ...tabs[key], items: tabs[key].items.filter((i) => i.jobId !== jobId) };
      }
      return { tabs };
    });
  },

  dismissNotification(id) {
    set((s) => ({ notifications: s.notifications.filter((n) => n.id !== id) }));
  },

  connectSse() {
    const source = new EventSource(api.streamUrl());
    source.onmessage = (msg) => {
      const event = JSON.parse(msg.data);
      if (event.type === "job_update") {
        get().applyEvent(event);
      }
    };
    return () => source.close();
  },
}));
