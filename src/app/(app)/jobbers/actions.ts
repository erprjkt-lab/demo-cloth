"use server";

import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requirePerm } from "@/lib/auth";
import { firstError, jobberSchema } from "@/lib/validation";

/**
 * Every jobber is also a login (role JOBBER) with the jobber's name. Saving a jobber creates or
 * updates that login; a jobber from before logins were part of the form gets one on its next save.
 * Jobbers can be created, edited and viewed; there is deliberately no delete.
 */
export async function saveJobber(id: string | null, input: unknown): Promise<{ error?: string }> {
  const me = await requirePerm("jobbers", id ? "modify" : "write");
  if (me.role === "JOBBER") return { error: "Not allowed" };
  const parsed = jobberSchema.safeParse(input);
  if (!parsed.success) return { error: firstError(parsed.error) };
  const { username, password, ...data } = parsed.data;

  const login = id ? await db.user.findFirst({ where: { jobberId: id }, orderBy: { createdAt: "asc" } }) : null;
  if (!username) return { error: "Enter a user ID for the jobber's login" };
  if (!login && !password) return { error: "Set a password for the jobber's login" };
  if (await db.user.findFirst({ where: { username, id: { not: login?.id ?? "" } } })) return { error: "That user ID is taken" };
  const passwordHash = password ? await bcrypt.hash(password, 10) : null;

  try {
    await db.$transaction(async (tx) => {
      const jobber = id ? await tx.jobber.update({ where: { id, deletedAt: null }, data }) : await tx.jobber.create({ data });
      if (login) {
        await tx.user.update({
          where: { id: login.id },
          // A new password also clears a lock-out from wrong attempts.
          data: { username, name: data.name, ...(passwordHash && { passwordHash, failedLogins: 0, lockedUntil: null }) },
        });
      } else {
        await tx.user.create({ data: { username, name: data.name, role: "JOBBER", jobberId: jobber.id, passwordHash: passwordHash! } });
      }
    });
  } catch {
    // Two saves racing for the same user ID: the unique index rejects the second.
    return { error: "That user ID is taken" };
  }
  revalidatePath("/jobbers");
  return {};
}
