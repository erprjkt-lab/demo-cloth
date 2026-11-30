import { notFound } from "next/navigation";
import { JobsClient } from "../JobsClient";
import { loadJobs } from "../load";

/** A job's own page: the same view as the Job Work drawer, with all its actions. */
export default async function JobPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const props = await loadJobs(id);
  if (!props.rows.length) notFound();
  return <JobsClient {...props} detailId={id} />;
}
