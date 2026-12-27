"use client";

import { useEffect, useState } from "react";
import { Alert, Modal, Segmented, Spin } from "antd";
import { useScreen } from "@/components/ui";
import { getJobRow } from "./actions";
import { JobViewDrawer, type JobRow } from "./JobsClient";

export type CardJob = { id: string; no: string };

/**
 * The job card in a centred popup, view only: details, fabric, photos, QC and history, plus the
 * challan downloads. Nothing can be changed from here. A switch picks the job when there are several.
 */
export function JobCardPopup({ jobs, role, onClose }: { jobs: CardJob[] | null; role: "ADMIN" | "STAFF" | "JOBBER"; onClose: () => void }) {
  const { phone } = useScreen();
  const [jobId, setJobId] = useState<string>();
  // undefined: loading; null: not found (deleted, or not this user's).
  const [row, setRow] = useState<JobRow | null | undefined>();
  const id = (jobs?.find((j) => j.id === jobId) ?? jobs?.[0])?.id; // a new list starts at its first job

  useEffect(() => {
    if (!id) return;
    let live = true;
    setRow(undefined);
    getJobRow(id)
      .then((r) => live && setRow(r))
      .catch(() => live && setRow(null));
    return () => {
      live = false;
    };
  }, [id]);

  const close = () => {
    setJobId(undefined);
    onClose();
  };
  const shown = row && row.id === id ? row : undefined;

  return (
    <Modal
      open={!!jobs?.length}
      onCancel={close}
      footer={null}
      closable={false}
      centered
      destroyOnHidden
      width={phone ? undefined : 640}
      styles={{ container: { padding: 0, overflow: "hidden" }, body: { padding: 0 } }}
    >
      {/* The card scrolls inside the popup; its own close button stays at the top. */}
      <div style={{ maxHeight: "calc(100dvh - 48px)", overflowY: "auto" }}>
        {jobs && jobs.length > 1 && (
          <div style={{ padding: "16px 28px 0" }}>
            <Segmented value={id} onChange={(v) => setJobId(v as string)} options={jobs.map((j) => ({ value: j.id, label: j.no }))} />
          </div>
        )}
        {row === null ? (
          <div style={{ padding: 28 }}>
            <Alert type="warning" showIcon title="This job could not be opened. It may have been deleted." />
          </div>
        ) : shown ? (
          <JobViewDrawer
            job={shown}
            as="inline"
            role={role}
            canModify={false}
            canApprove={false}
            canDelete={false}
            canTransfer={false}
            onReceive={() => {}}
            onEdit={() => {}}
            onClose={close}
          />
        ) : (
          <div style={{ padding: 56, textAlign: "center" }}>
            <Spin />
          </div>
        )}
      </div>
    </Modal>
  );
}
