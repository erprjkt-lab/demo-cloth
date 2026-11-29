"use client";

import { useEffect } from "react";
import Link from "next/link";
import { LeftOutlined, PrinterOutlined } from "@ant-design/icons";
import { Button } from "antd";

/** Back link and Print button above the challan (hidden when printing); opens the print dialog on arrival if asked. */
export function PrintBar({ autoPrint, backHref }: { autoPrint: boolean; backHref: string }) {
  useEffect(() => {
    if (!autoPrint) return;
    // Let fonts and layout settle first, or the first page can print in fallback fonts.
    const t = setTimeout(() => window.print(), 400);
    return () => clearTimeout(t);
  }, [autoPrint]);

  return (
    <div className="no-print" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 24 }}>
      <Link href={backHref} style={{ display: "inline-flex", alignItems: "center", gap: 4, color: "#475569" }}>
        <LeftOutlined style={{ fontSize: 11 }} /> Back to job
      </Link>
      <Button type="primary" icon={<PrinterOutlined />} onClick={() => window.print()}>
        Print / Save as PDF
      </Button>
    </div>
  );
}
