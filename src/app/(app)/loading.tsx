"use client";

import { usePathname } from "next/navigation";
import { useScreen } from "@/components/ui";

// Shown the moment a menu item is clicked, while the next page's data loads. It is drawn like the
// page it stands in for (header, tabs, search, table rows) so the real page drops in without a jump.
const Bar = ({ w, h = 12, r = 6, brand, style }: { w: number | string; h?: number; r?: number; brand?: boolean; style?: React.CSSProperties }) => (
  <span className={brand ? "sk sk-brand" : "sk"} style={{ display: "block", width: w, height: h, borderRadius: r, ...style }} />
);

// Column widths (% of the cell) per row, varied so it reads as data rather than stripes.
const COLS = [
  { w: 14, rows: [70, 55, 80, 60] },
  { w: 22, rows: [85, 65, 75, 90] },
  { w: 16, rows: [60, 75, 50, 70] },
  { w: 14, rows: [50, 70, 60, 45] },
  { w: 14, rows: [45, 55, 65, 50] },
  { w: 20, rows: [40, 40, 40, 40] },
];

export default function Loading() {
  const path = usePathname();
  const { phone } = useScreen();
  const cols = phone ? COLS.slice(0, 2) : COLS;

  return (
    <div aria-busy="true" aria-label="Loading" style={{ display: "flex", flexDirection: "column", minHeight: 0, flex: 1 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 14 }}>
        <div>
          <Bar w={phone ? 140 : 180} h={24} style={{ marginBottom: 8 }} />
          <Bar w={phone ? 200 : 300} h={12} />
        </div>
        <Bar brand w={phone ? 96 : 140} h={40} r={8} />
      </div>

      {path === "/" && (
        <div style={{ display: "grid", gridTemplateColumns: phone ? "1fr 1fr" : "repeat(4, minmax(0, 1fr))", gap: 12, marginBottom: 16 }}>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} style={{ background: "#FFFFFF", border: "1px solid #EEF2F6", borderRadius: 12, padding: 16 }}>
              <Bar w="55%" h={11} style={{ marginBottom: 12 }} />
              <Bar w="35%" h={26} />
            </div>
          ))}
        </div>
      )}

      <div className="dt-fill" style={{ background: "#FFFFFF", border: "1px solid #EEF2F6", borderRadius: 12, overflow: "hidden" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 20, padding: "12px 16px", borderBottom: "1px solid #EEF2F6", flex: "none" }}>
          {(phone ? [44, 60] : [44, 60, 90, 76]).map((w, i) => (
            <Bar key={i} w={w} h={14} />
          ))}
          <span style={{ flex: 1 }} />
          {!phone && <Bar w={240} h={34} r={8} />}
        </div>
        <div style={{ display: "flex", background: "#F8FAFC", borderBottom: "1px solid #EEF2F6", padding: "13px 0", flex: "none" }}>
          {cols.map((c, i) => (
            <div key={i} style={{ flex: `${c.w} 1 0`, padding: "0 12px", borderLeft: i ? "1px solid #E2E8F0" : undefined }}>
              <Bar w={`${Math.min(60, c.rows[0])}%`} h={12} />
            </div>
          ))}
        </div>
        <div style={{ flex: 1, minHeight: 0, overflow: "hidden" }}>
          {Array.from({ length: 12 }, (_, r) => (
            <div key={r} style={{ display: "flex", alignItems: "center", padding: "16px 0", borderBottom: "1px solid #F1F5F9", opacity: 1 - r * 0.04 }}>
              {cols.map((c, i) => (
                <div key={i} style={{ flex: `${c.w} 1 0`, padding: "0 12px" }}>
                  {i === cols.length - 1 && !phone ? (
                    <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
                      <Bar w={36} h={12} />
                      <Bar w={48} h={12} />
                    </div>
                  ) : (
                    <Bar w={`${c.rows[r % 4]}%`} h={12} />
                  )}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
