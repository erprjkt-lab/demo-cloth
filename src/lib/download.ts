/** plain: our own header on blank paper. printed: for the pre-printed letterhead pad (top left blank). */
export type ChallanPaper = "plain" | "printed";

/** Where a job's challan PDF is served. Opened in a new tab it shows in the browser's PDF viewer. */
export const challanUrl = (jobId: string, paper: ChallanPaper = "plain") => `/challan/${jobId}${paper === "printed" ? "?paper=printed" : ""}`;
