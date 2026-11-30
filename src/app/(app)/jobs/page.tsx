import { JobsClient } from "./JobsClient";
import { loadJobs } from "./load";

export default async function JobsPage({ searchParams }: { searchParams: Promise<{ view?: string; tab?: string }> }) {
  const [{ view, tab }, props] = await Promise.all([searchParams, loadJobs()]);
  return <JobsClient {...props} initialViewId={view} initialTab={tab} />;
}
