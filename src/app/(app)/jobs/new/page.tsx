import { notFound } from "next/navigation";
import { requirePerm } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { JobForm } from "../JobForm";
import { loadJobFormOptions } from "../load";

export default async function NewJobPage() {
  const me = await requirePerm("jobs", "write");
  if (me.role === "JOBBER") notFound();

  return (
    <JobForm
      {...await loadJobFormOptions()}
      canApprove={can(me.perms, "jobs", "approve")}
      canAddJobber={can(me.perms, "jobbers", "write")}
      canAddCatalog={can(me.perms, "catalogs", "write")}
      canAddDesign={can(me.perms, "catalogs", "modify")}
    />
  );
}
