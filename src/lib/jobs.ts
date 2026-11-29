// Job work status flow. Pure data, shared by the tables (client) and the status actions (server).

export const JOB_STEPS = ["DRAFT", "ASSIGNED", "MATERIAL_RECEIVED", "IN_PROGRESS", "FINISHED", "SENT_BACK", "COMPLETED"] as const;
export type JobStatus = (typeof JOB_STEPS)[number];

/** Each step its own hue: `color` is the dot and text, `bg` the pill behind it. */
export const JOB_STATUS: Record<JobStatus, { label: string; color: string; bg: string }> = {
  DRAFT: { label: "Draft", color: "#B45309", bg: "#FEF3C7" },
  ASSIGNED: { label: "Assigned", color: "#1D4ED8", bg: "#DBEAFE" },
  MATERIAL_RECEIVED: { label: "Fabric received", color: "#0E7490", bg: "#CFFAFE" },
  IN_PROGRESS: { label: "In progress", color: "#4338CA", bg: "#E0E7FF" },
  FINISHED: { label: "Finished", color: "#7E22CE", bg: "#F3E8FF" },
  SENT_BACK: { label: "Sent back", color: "#C2410C", bg: "#FFEDD5" },
  COMPLETED: { label: "Completed", color: "#15803D", bg: "#DCFCE7" },
};

/** The button that moves a job to its next step, and who takes that step. */
export const NEXT_STEP: Partial<Record<JobStatus, { label: string; by: "APPROVER" | "JOBBER" | "OFFICE" }>> = {
  DRAFT: { label: "Approve & assign", by: "APPROVER" },
  ASSIGNED: { label: "Fabric received", by: "JOBBER" },
  MATERIAL_RECEIVED: { label: "Start work", by: "JOBBER" },
  IN_PROGRESS: { label: "Mark finished", by: "JOBBER" },
  FINISHED: { label: "Send back", by: "JOBBER" },
  SENT_BACK: { label: "Receive & QC", by: "OFFICE" },
};

export const nextStatus = (s: JobStatus): JobStatus | undefined => JOB_STEPS[JOB_STEPS.indexOf(s) + 1];

/** Jobs that can still move to another jobber: the goods haven't been finished or sent back. */
export const TRANSFERABLE: JobStatus[] = ["DRAFT", "ASSIGNED", "MATERIAL_RECEIVED", "IN_PROGRESS"];

/**
 * Jobbers may only take their own next step. Office users with modify access may take any
 * step, including corrections backwards. Draft is entered only on create and left only through
 * approval (approveJob), never through a plain status change.
 */
export function canSetStatus(role: "ADMIN" | "STAFF" | "JOBBER", from: JobStatus, to: JobStatus) {
  if (from === "DRAFT" || to === "DRAFT") return false;
  if (role !== "JOBBER") return from !== to;
  return nextStatus(from) === to && NEXT_STEP[from]?.by === "JOBBER";
}

/**
 * Pieces due back in this QC round. After a rework, only what that QC sent back (the sum of its
 * issue quantities, e.g. the 10 not received), never more than were sent. Otherwise, or when
 * the rework named no quantities, every piece sent. The QC dialog and confirmReceipt both use it.
 */
export function piecesDue(pieces: number | null, lastQc?: { result: string; issues: { qty: number | null }[] } | null) {
  if (pieces === null || lastQc?.result !== "REWORK") return pieces;
  const back = lastQc.issues.reduce((s, i) => s + (i.qty ?? 0), 0);
  return back > 0 ? Math.min(back, pieces) : pieces;
}

export const jobNo = (no: number) => `JW-${String(no).padStart(4, "0")}`;

// Quality check when a job comes back (Sent Back → Confirm Received).
export const QC_RESULT = {
  PASSED: { label: "QC passed", color: "#16A34A" },
  ISSUES_ACCEPTED: { label: "Closed with shortfall", color: "#B45309" },
  REWORK: { label: "Sent for rework", color: "#B91C1C" },
} as const;
export type QcResult = keyof typeof QC_RESULT;

export const QC_ISSUE_TYPES = ["MISSING", "DEFECTIVE", "NOT_DONE"] as const;
export const QC_ISSUE_LABEL: Record<(typeof QC_ISSUE_TYPES)[number], string> = {
  MISSING: "Missing",
  DEFECTIVE: "Defective",
  NOT_DONE: "Not done properly",
};
