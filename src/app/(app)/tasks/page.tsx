import { db } from "@/lib/db";
import { requirePerm } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { TasksClient } from "./TasksClient";

export default async function TasksPage() {
  const me = await requirePerm("tasks");
  const office = me.role !== "JOBBER";
  const canWrite = office && can(me.perms, "tasks", "write");

  // ponytail: office users see every task; add a "mine" filter if the list gets long.
  const mine = office ? {} : { assignedToUserId: me.id };
  const [open, done, office_, jobbers] = await Promise.all([
    db.task.findMany({ where: { ...mine, status: "OPEN" }, orderBy: [{ dueAt: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }], include: taskInclude }),
    db.task.findMany({ where: { ...mine, status: "DONE" }, orderBy: { completedAt: "desc" }, take: 200, include: taskInclude }),
    canWrite
      ? db.user.findMany({ where: { isActive: true, role: { not: "JOBBER" } }, orderBy: [{ role: "asc" }, { name: "asc" }], select: { id: true, name: true } })
      : [],
    // Every jobber is listed; one without a login yet can't be picked until it gets one (Jobbers → Edit).
    canWrite
      ? db.jobber.findMany({
          where: { deletedAt: null },
          orderBy: { name: "asc" },
          select: { id: true, name: true, users: { where: { isActive: true }, orderBy: { createdAt: "asc" }, take: 1, select: { id: true } } },
        })
      : [],
  ]);

  return (
    <TasksClient
      office={office}
      canWrite={canWrite}
      canModify={can(me.perms, "tasks", "modify")}
      users={[
        { label: "Office", options: office_.map((u) => ({ value: u.id, label: u.name })) },
        {
          label: "Jobbers",
          options: jobbers.map((j) => ({
            value: j.users[0]?.id ?? `none:${j.id}`,
            label: j.users[0] ? j.name : `${j.name} (no login yet)`,
            disabled: !j.users[0],
          })),
        },
      ]}
      rows={[...open, ...done].map((t) => ({
        id: t.id,
        title: t.title,
        description: t.description,
        // Jobbers by their jobber name.
        assignedTo: t.assignedTo.jobber?.name ?? t.assignedTo.name,
        createdBy: t.createdBy.name,
        dueAt: t.dueAt,
        remindAt: t.remindAt,
        status: t.status,
        completedAt: t.completedAt,
      }))}
    />
  );
}

const taskInclude = {
  assignedTo: { select: { name: true, jobber: { select: { name: true } } } },
  createdBy: { select: { name: true } },
} as const;
