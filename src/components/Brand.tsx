// The one place that names the business and shows its logo (public/brand/logo.jpg).
export const BRAND = { name: "Yash", accent: "Enterprise", tagline: "Job Challan ERP" };

/** The full logo on a white card (it is drawn for a white background). height: of the logo itself. */
export function BrandLogo({ height = 56, pad = 8 }: { height?: number; pad?: number }) {
  return (
    <div className="inline-flex shrink-0 bg-white" style={{ padding: pad, borderRadius: 12, boxShadow: "0 1px 2px rgba(15,23,42,0.08)" }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a small static file; next/image adds nothing here */}
      <img src="/brand/logo.jpg" alt="Radhika Lifestyle" height={height} width={Math.round((height * 720) / 662)} style={{ height, width: "auto", display: "block" }} />
    </div>
  );
}

export function BrandName({ dark = true }: { dark?: boolean }) {
  return (
    <div className="flex min-w-0 flex-col">
      <span className={`font-display text-[16px] leading-tight font-bold tracking-tight ${dark ? "text-white" : "text-slate-900"}`}>
        {BRAND.name} {BRAND.accent}
      </span>
      <span className={`text-[9.5px] font-semibold tracking-[0.12em] uppercase ${dark ? "text-white/45" : "text-slate-400"}`}>
        {BRAND.tagline}
      </span>
    </div>
  );
}
