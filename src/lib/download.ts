// Browser-only.

/** plain: our own header on blank paper. printed: for the pre-printed letterhead pad (top left blank). */
export type ChallanPaper = "plain" | "printed";

/** Downloads a job's challan PDF without leaving the page. Throws a readable message on failure. */
export async function downloadChallan(jobId: string, paper: ChallanPaper = "plain") {
  const res = await fetch(`/challan/${jobId}${paper === "printed" ? "?paper=printed" : ""}`).catch(() => null);
  if (!res) throw new Error("Could not download the challan. Check your internet connection.");
  if (!res.ok) throw new Error((await res.text().catch(() => "")) || "Could not download the challan");
  const name = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ?? "challan.pdf";
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Free the file only once the download has surely finished (some browsers save it slowly).
  setTimeout(() => URL.revokeObjectURL(url), 120_000);
}
