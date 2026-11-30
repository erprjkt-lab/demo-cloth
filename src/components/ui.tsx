"use client";

// Design-system building blocks shared by every page, so phone, tablet and desktop stay in sync:
// PageHeader, DataTable (table on tablet/desktop, list rows on phone), TabFilter, StatusDot, Due, useRun.
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { LeftOutlined, SearchOutlined } from "@ant-design/icons";
import {
  App,
  Button,
  Card,
  Empty,
  Grid,
  Input,
  Popconfirm,
  Segmented,
  Select,
  Table,
  Tabs,
} from "antd";
import type { TableColumnsType, TableProps } from "antd";
import type { ColumnType } from "antd/es/table";
import { dueLabel, fmtDate } from "@/lib/format";
import { JOB_STATUS, type JobStatus } from "@/lib/jobs";
import { FONT_DISPLAY } from "@/lib/theme";

/**
 * Screen sizes: phone < 768 px · tablet 768–1199 px · desktop ≥ 1200 px. Unknown on the server and
 * the first client render, so everything starts as desktop there and both renders match.
 */
export function useScreen() {
  const s = Grid.useBreakpoint();
  const phone = s.md === false;
  const desktop = s.xl !== false;
  return { phone, tablet: !phone && !desktop, desktop };
}

/**
 * Opens a list page's "new" drawer from a link (?new=1), e.g. "Add new jobber" in the job form.
 * Returns a function to call when that drawer closes: it goes back to ?back= (same-site paths
 * only), or just drops ?new= so a reload doesn't reopen it.
 */
export function useNewFromLink(openNew: () => void) {
  const params = useSearchParams();
  const router = useRouter();
  const viaLink = useRef(false);
  const isNew = params.get("new") === "1";
  const open = useRef(openNew);
  useEffect(() => {
    open.current = openNew;
  });
  // After hydration: a drawer rendered open on the server wouldn't match the client.
  useEffect(() => {
    if (!isNew) return;
    viaLink.current = true;
    open.current();
  }, [isNew]);
  return () => {
    if (!viaLink.current) return;
    viaLink.current = false;
    const back = params.get("back");
    if (back?.startsWith("/") && !back.startsWith("//")) router.push(back);
    else router.replace(window.location.pathname);
  };
}

/** Right-side drawer width: full screen on phones, the given width elsewhere. */
export const useDrawerSize = (width: number) =>
  useScreen().phone ? "100%" : width;

/** Page title, subtitle and the page's main action on the right. Sub-pages get a link back to their list. */
export function PageHeader({
  title,
  subtitle,
  breadcrumbs,
  actions,
}: {
  title: string;
  subtitle?: React.ReactNode;
  /** Only the parent page is used, as a "‹ Back" link; top-level pages show none. */
  breadcrumbs?: { label: string; href?: string }[];
  actions?: React.ReactNode;
}) {
  const { phone, tablet } = useScreen();
  const back = breadcrumbs
    ?.slice(0, -1)
    .reverse()
    .find((b) => b.href && b.href !== "/");
  return (
    <div style={{ marginBottom: phone ? 12 : 14, flex: "none" }}>
      {back && (
        <Link
          href={back.href!}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 4,
            minHeight: 28,
            fontSize: 14,
            color: "#475569",
          }}
        >
          <LeftOutlined style={{ fontSize: 11 }} /> {back.label}
        </Link>
      )}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
        }}
      >
        <div style={{ flex: "1 1 200px", minWidth: 0 }}>
          <h1
            style={{
              margin: 0,
              fontFamily: FONT_DISPLAY,
              fontWeight: 700,
              lineHeight: 1.2,
              fontSize: phone ? 22 : tablet ? 23 : 24,
            }}
          >
            {title}
          </h1>
          {subtitle && (
            <div
              style={{
                marginTop: 2,
                fontSize: 14,
                color: "#475569",
              }}
            >
              {subtitle}
            </div>
          )}
        </div>
        {actions && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
            {actions}
          </div>
        )}
      </div>
    </div>
  );
}

export type RowAction = {
  key: string;
  label: string;
  icon?: React.ReactNode;
  onClick?: () => void;
  href?: string;
  danger?: boolean;
  hidden?: boolean;
  /** Ask before running onClick (deletes, deactivations). */
  confirm?: string;
};

/** A row's actions as visible text buttons (no hidden "⋯" menu); ones with `confirm` ask first. */
export function RowActions({ actions }: { actions: RowAction[] }) {
  const router = useRouter();
  const visible = actions.filter((a) => !a.hidden);
  if (!visible.length) return null;
  const go = (a: RowAction) => (a.href ? router.push(a.href) : a.onClick?.());
  return (
    <span onClick={(e) => e.stopPropagation()} style={{ display: "inline-flex", flexWrap: "wrap", justifyContent: "flex-end", gap: 2 }}>
      {visible.map((a) => {
        const btn = (
          <Button
            key={a.key}
            type="text"
            size="small"
            icon={a.icon}
            danger={a.danger}
            style={{ fontWeight: 600, ...(a.danger ? {} : { color: "#0369A1" }) }}
            onClick={a.confirm ? undefined : () => go(a)}
          >
            {a.label}
          </Button>
        );
        return a.confirm ? (
          <Popconfirm key={a.key} title={a.confirm} okText="Yes" okButtonProps={{ danger: a.danger }} onConfirm={() => go(a)}>
            {btn}
          </Popconfirm>
        ) : (
          btn
        );
      })}
    </span>
  );
}

/**
 * Phone list rows: one field per line, a grey label on the left and the value on the right
 * (never several fields run together on one line). A field without a label takes the whole line.
 */
export function FieldLines({ items }: { items: [React.ReactNode, React.ReactNode][] }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "max-content minmax(0, 1fr)", columnGap: 12, rowGap: 3, fontSize: 14 }}>
      {items.map(([label, value], i) => (
        <Fragment key={i}>
          {label ? <span style={{ color: "#64748B" }}>{label}</span> : null}
          <span style={{ color: "#0F172A", fontWeight: 500, minWidth: 0, overflowWrap: "anywhere", gridColumn: label ? undefined : "1 / -1" }}>{value}</span>
        </Fragment>
      ))}
    </div>
  );
}

/** Underline tabs used as the list filter (All · Drafts · …), with counts. */
export function TabFilter<K extends string>({
  value,
  onChange,
  items,
}: {
  value: K;
  onChange: (k: K) => void;
  items: { key: K; label: string; count?: number }[];
}) {
  return (
    <Tabs
      className="dt-tabs"
      activeKey={value}
      onChange={(k) => onChange(k as K)}
      items={items.map((i) => ({
        key: i.key,
        label: (
          <span>
            {i.label}
            {i.count !== undefined && (
              <span
                style={{
                  marginLeft: 6,
                  padding: "1px 8px",
                  borderRadius: 999,
                  background: value === i.key ? "#0369A1" : "#E2E8F0",
                  color: value === i.key ? "#FFFFFF" : "#334155",
                  fontSize: 13,
                  fontWeight: 700,
                }}
              >
                {i.count}
              </span>
            )}
          </span>
        ),
      }))}
    />
  );
}

/**
 * The one list component. Tablet and desktop: a table in a white panel (columns marked
 * responsive: ["xl"] drop on tablets). Phone: the same panel with list rows — the page's
 * `mobileRow`, or the first column as the title and the rest as one muted line. Rows open on tap
 * (`onOpen`); other actions sit behind "⋯".
 */
export function DataTable<T extends object>({
  columns,
  data,
  rowKey = "id",
  totalLabel = "records",
  search,
  searchPlaceholder = "Search",
  toolbar,
  actions,
  onOpen,
  mobileRow,
  cardTitle,
  cardExtra,
  fill,
  ...rest
}: {
  columns: TableColumnsType<T>;
  data: T[];
  rowKey?: TableProps<T>["rowKey"];
  totalLabel?: string;
  /** Text a row is matched against by the search box; leave out to hide the box. */
  search?: (row: T) => string;
  searchPlaceholder?: string;
  /** Usually a TabFilter; sits left of the search. */
  toolbar?: React.ReactNode;
  actions?: (row: T) => RowAction[];
  /** Tapping a row opens the record. Without it, a row's "view" action is what a tap does. */
  onOpen?: (row: T) => void;
  /** Phone layout of one row. */
  mobileRow?: (row: T) => React.ReactNode;
  /** Heading and right-hand extra for the surrounding panel (detail pages). */
  cardTitle?: React.ReactNode;
  cardExtra?: React.ReactNode;
  /** The page's main list: fills the screen and scrolls its rows instead of the page (tablet/desktop). */
  fill?: boolean;
} & Omit<TableProps<T>, "columns" | "dataSource" | "rowKey" | "title">) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [shown, setShown] = useState(20); // phone: show 20 at a time
  const { phone, desktop } = useScreen();
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return needle && search
      ? data.filter((r) => search(r).toLowerCase().includes(needle))
      : data;
  }, [data, q, search]);
  // Opening is the row tap, so "view" never shows as a separate action.
  const rowActions = (r: T) =>
    actions ? actions(r).filter((a) => a.key !== "view") : [];
  const openOf = (r: T): (() => void) | undefined => {
    if (onOpen) return () => onOpen(r);
    const v = actions?.(r).find((a) => a.key === "view" && !a.hidden);
    return v && (v.href ? () => router.push(v.href!) : v.onClick);
  };
  const hasActions =
    !!actions && data.some((r) => rowActions(r).some((a) => !a.hidden));

  const searchBox = (
    <Input
      allowClear
      prefix={<SearchOutlined style={{ color: "#94A3B8" }} />}
      placeholder={searchPlaceholder}
      onChange={(e) => setQ(e.target.value)}
      style={{ width: desktop ? 260 : "100%" }}
    />
  );
  // Desktop: tabs and a search box on one line. Tablet/phone: a search icon that opens the box below.
  const toolbarBar = (search || toolbar) && (
    <div style={{ borderBottom: "1px solid #EEF2F6" }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 12,
          padding: toolbar ? "0 8px 0 16px" : "8px 12px",
        }}
      >
        <div style={{ flex: 1, minWidth: 0 }}>
          {toolbar ?? (desktop || !search ? null : searchBox)}
        </div>
        {search && toolbar && desktop && searchBox}
        {search && !toolbar && desktop && searchBox}
      </div>
      {search && toolbar && !desktop && (
        <div style={{ padding: "0 16px 12px" }}>{searchBox}</div>
      )}
    </div>
  );
  const panel = (children: React.ReactNode) => (
    <Card
      title={cardTitle}
      extra={cardExtra}
      className={fill && !phone ? "dt-fill" : undefined}
      styles={{ body: { padding: 0 } }}
      style={{ marginBottom: cardTitle ? 16 : 0, overflow: "hidden" }}
    >
      {toolbarBar}
      {children}
    </Card>
  );

  if (phone) {
    const plain = columns.filter(
      (c): c is ColumnType<T> =>
        !("children" in c) &&
        !c.hidden &&
        !(c.responsive && c.responsive.every((b) => b === "xl" || b === "xxl")),
    );
    const cell = (c: ColumnType<T>, r: T, i: number) => {
      const value = c.dataIndex
        ? (r as Record<string, unknown>)[c.dataIndex as string]
        : undefined;
      return c.render
        ? (c.render(value, r, i) as React.ReactNode)
        : ((value ?? "—") as React.ReactNode);
    };
    const generic = (r: T, i: number) => (
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <div style={{ fontSize: 16, fontWeight: 600 }}>
          {cell(plain[0], r, i)}
        </div>
        <FieldLines items={plain.slice(1).map((c) => [c.title as React.ReactNode, cell(c, r, i)])} />
      </div>
    );
    const keyOf = (r: T, i: number) =>
      typeof rowKey === "function"
        ? rowKey(r, i)
        : String((r as Record<string, unknown>)[rowKey as string] ?? i);
    return panel(
      <>
        {rows.length === 0 ? (
          <Empty style={{ padding: 32 }} />
        ) : (
          rows.slice(0, shown).map((r, i) => {
            const open = openOf(r);
            return (
              <div
                key={keyOf(r, i)}
                role={open ? "button" : undefined}
                tabIndex={open ? 0 : undefined}
                onClick={open}
                onKeyDown={
                  open ? (e) => e.key === "Enter" && open() : undefined
                }
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  gap: 8,
                  padding: "14px 8px 14px 16px",
                  borderTop: i ? "1px solid #F1F5F9" : undefined,
                  cursor: open ? "pointer" : undefined,
                }}
              >
                <div style={{ flex: "1 1 200px", minWidth: 0 }}>
                  {mobileRow ? mobileRow(r) : generic(r, i)}
                </div>
                {hasActions && <RowActions actions={rowActions(r)} />}
              </div>
            );
          })
        )}
        {rows.length > shown && (
          <div style={{ padding: "8px 16px 14px" }}>
            <Button block onClick={() => setShown((n) => n + 20)}>
              Show more ({rows.length - shown})
            </Button>
          </div>
        )}
      </>,
    );
  }

  const cols: TableColumnsType<T> = hasActions
    ? [
        ...columns,
        {
          key: "actions",
          title: "",
          align: "right",
          render: (_, r) => <RowActions actions={rowActions(r)} />,
        },
      ]
    : columns;
  return panel(
    <Table<T>
      columns={cols}
      dataSource={rows}
      rowKey={rowKey}
      size="middle"
      tableLayout="auto"
      // A y makes the header stick and the rows scroll; a list page's CSS (.dt-fill) stretches it to the screen.
      scroll={{ x: "max-content", y: fill ? "100%" : "60vh" }}
      onRow={(r) => {
        const open = openOf(r);
        return open ? { onClick: open, style: { cursor: "pointer" } } : {};
      }}
      pagination={
        rest.pagination === false
          ? false
          : {
              pageSize: 20,
              showSizeChanger: false,
              hideOnSinglePage: true,
              showTotal: (t) => `${t} ${totalLabel}`,
            }
      }
      {...rest}
    />,
  );
}

/** Status as a small coloured dot plus text (never a filled tag). */
export const StatusDot = ({
  color,
  label,
  size = 8,
}: {
  color: string;
  label: React.ReactNode;
  size?: number;
}) => (
  <span
    style={{
      display: "inline-flex",
      alignItems: "center",
      gap: 8,
      color: "#334155",
      whiteSpace: "nowrap",
    }}
  >
    <span
      style={{
        width: size,
        height: size,
        borderRadius: "50%",
        background: color,
        flexShrink: 0,
      }}
    />
    {label}
  </span>
);

/** A job's status as a tinted pill, one colour per step, so it reads at a glance. */
export const JobStatusDot = ({
  status,
  size = 7,
  label,
}: {
  status: JobStatus;
  size?: number;
  /** Replaces the status name (e.g. "Assigned · jobber's turn"). */
  label?: React.ReactNode;
}) => {
  const s = JOB_STATUS[status];
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        padding: "2px 10px",
        borderRadius: 999,
        background: s.bg,
        color: s.color,
        fontSize: 13,
        fontWeight: 600,
        whiteSpace: "nowrap",
      }}
    >
      <span style={{ width: size, height: size, borderRadius: "50%", background: s.color, flexShrink: 0 }} />
      {label ?? s.label}
    </span>
  );
};

const DUE_TONE = {
  overdue: "#B91C1C",
  soon: "#B45309",
  later: "#475569",
} as const;

/** "Overdue 2 days" red · "Today"/"Tomorrow"/"In 3 days" amber · later grey · done: the plain date. */
export function Due({
  at,
  done,
}: {
  at: Date | string | null;
  done?: boolean;
}) {
  if (!at) return <span style={{ color: "#94A3B8" }}>—</span>;
  const d = new Date(at);
  if (done)
    return (
      <span style={{ color: "#475569", whiteSpace: "nowrap" }}>
        {fmtDate(d)}
      </span>
    );
  const l = dueLabel(d);
  return (
    <span
      style={{
        color: DUE_TONE[l.tone],
        fontWeight: l.tone === "later" ? 400 : 500,
        whiteSpace: "nowrap",
      }}
    >
      {l.text}
    </span>
  );
}

/**
 * Picks one item of a master list (Masters page): buttons for a few, a dropdown for more.
 * Hidden items only show when a record already uses one.
 */
export function MasterPicker({
  options,
  value,
  onChange,
  disabled,
}: {
  options: { id: string; name: string; isActive: boolean }[];
  value?: string;
  onChange?: (id: string) => void;
  disabled?: boolean;
}) {
  const shown = options.filter((o) => o.isActive || o.id === value).map((o) => ({ value: o.id, label: o.name }));
  return shown.length <= 4 ? (
    <Segmented block disabled={disabled} value={value} onChange={(v) => onChange?.(v as string)} options={shown} />
  ) : (
    <Select disabled={disabled} value={value} onChange={onChange} options={shown} style={{ width: "100%" }} />
  );
}

export const Ledger = ({ children }: { children: React.ReactNode }) => (
  <span className="ledger">{children}</span>
);

/** Runs a Server Action that returns {error?}: toasts the result and refreshes the page data. */
export function useRun() {
  const { message } = App.useApp();
  const router = useRouter();
  return async (
    p: Promise<{ error?: string } | void | undefined>,
    ok: string,
  ) => {
    try {
      const r = await p;
      if (r && "error" in r && r.error) {
        message.error(r.error);
        return false;
      }
      message.success(ok);
      router.refresh();
      return true;
    } catch (e) {
      // redirect() from a Server Action surfaces here as a navigation, not an error.
      if ((e as { digest?: string })?.digest?.startsWith("NEXT_REDIRECT"))
        throw e;
      message.error(
        "Something went wrong. Check your connection and try again.",
      );
      return false;
    }
  };
}
