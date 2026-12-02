// The Surface view (#95, #94; docs/ux.md): every endpoint seen in traffic
// or documented in an imported API description, ids folded into a
// template, with who touched it and its coverage by WSTG category. The
// strip on top counts what's untested per category and filters to it; the
// pane shows one endpoint: its params, an example exchange, each
// category's state with who and how, and a way to mark it tested yourself.
// Hosts, templates and params came from captured traffic: text only.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AgentVerbs } from "./AgentVerbs.tsx";
import { timeOf } from "../lib/format.ts";
import { filterRows, loadSurface, mark, markCoverage, pathTree, totals, type SurfaceListing, type SurfaceRow, type TreeNode } from "../lib/surface.ts";

type SurfTab = "endpoints" | "map";
function surfTabFromHash(): SurfTab {
  return window.location.hash === "#surface/map" ? "map" : "endpoints";
}

const CELL_WORD = { found: "found", tested: "tested" } as const;

export function SurfaceView({ available, onOpenExchange }: { available: boolean; onOpenExchange(id: string): void }) {
  const [data, setData] = useState<SurfaceListing | string | null>(null);
  const [all, setAll] = useState(false);
  const [query, setQuery] = useState("");
  const [sel, setSel] = useState<string | null>(null);
  const [tab, setTab] = useState<SurfTab>(surfTabFromHash);
  const filterRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onHash = () => setTab(surfTabFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const [nonce, setNonce] = useState(0);
  const reload = useCallback(() => setNonce((n) => n + 1), []);
  useEffect(() => {
    let live = true;
    const poll = async () => {
      const d = await loadSurface(all);
      if (live) setData(d);
    };
    void poll();
    const t = setInterval(() => void poll(), 5000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [all, nonce]);

  const listing = typeof data === "object" && data !== null ? data : null;
  const cats = useMemo(() => listing?.categories ?? [], [listing]);
  const shown = useMemo(() => (listing ? filterRows(listing.rows, query) : []), [listing, query]);
  const sums = useMemo(() => (listing ? totals(listing.rows, cats) : {}), [listing, cats]);
  const current = shown.find((r) => r.key === sel) ?? shown[0] ?? null;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT")) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "/") {
        e.preventDefault();
        filterRef.current?.focus();
      } else if (e.key === "j" || e.key === "k") {
        const i = shown.findIndex((r) => r.key === current?.key);
        const next = shown[Math.max(0, Math.min(shown.length - 1, i + (e.key === "j" ? 1 : -1)))];
        if (next) setSel(next.key);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [shown, current]);

  const toggleUntested = (code: string) => {
    const word = `untested:${code}`;
    const words = query.split(/\s+/).filter(Boolean);
    setQuery(words.includes(word) ? words.filter((w) => w !== word).join(" ") : [...words.filter((w) => !/^untested:/i.test(w)), word].join(" "));
  };

  if (!available)
    return (
      <section className="surface" aria-label="Surface">
        <p className="empty">The Surface needs spall's lever API (it isn't available in log mode).</p>
      </section>
    );

  return (
    <section className="surface" aria-label="Surface">
      <div className="queue">
        <div className="toolbar">
          <input
            ref={filterRef}
            type="search"
            className="filter"
            aria-label="Filter endpoints"
            placeholder="filter   untested:ATHZ  found  host:shop  method:POST  documented  agent  text"
            value={query}
            onChange={(ev) => setQuery(ev.target.value)}
            onKeyDown={(ev) => ev.key === "Escape" && ev.currentTarget.blur()}
          />
          <label className="check">
            <input type="checkbox" checked={all} onChange={(ev) => setAll(ev.target.checked)} />
            out of scope too
          </label>
        </div>
        <div className="tabs surf-tabs" role="tablist" aria-label="Surface views">
          {(["endpoints", "map"] as const).map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} className={tab === t ? "on" : undefined} onClick={() => (window.location.hash = t === "endpoints" ? "surface" : "surface/map")}>
              {t === "endpoints" ? "Endpoints" : "Map"}
            </button>
          ))}
        </div>
        {tab === "endpoints" && cats.length ? (
          <div className="cov-strip" role="group" aria-label="Untested by category">
            {cats.map((c) => {
              const s = sums[c.code];
              const on = query.split(/\s+/).includes(`untested:${c.code}`);
              return (
                <button key={c.code} type="button" className={on ? "on" : undefined} aria-pressed={on} title={`${c.name}: ${s?.found ?? 0} found, ${s?.tested ?? 0} tested, ${s?.untested ?? 0} untested. Show the untested ones.`} onClick={() => toggleUntested(c.code)}>
                  <span className="code">{c.code}</span>
                  <span className="n">{s?.untested ?? 0}</span>
                </button>
              );
            })}
          </div>
        ) : null}
        {typeof data === "string" ? (
          <p className="error" role="alert">
            {data}
          </p>
        ) : null}
        {data === null ? <p className="empty">loading…</p> : null}
        {tab === "endpoints" && listing && shown.length === 0 ? (
          <p className="empty">
            {listing.rows.length === 0
              ? all
                ? "No endpoints yet. Browse the app through the proxy, or import an OpenAPI description in the Engagement view."
                : "No in-scope endpoints yet. Add the app's hosts to scope in the Engagement view, or tick “out of scope too”."
              : "Nothing here matches."}
          </p>
        ) : null}
        {tab === "endpoints" && shown.length ? (
          <div className="surf-table" role="table" aria-label="Endpoints">
            <div className="surf-row head" role="row">
              <span role="columnheader">method</span>
              <span role="columnheader">endpoint</span>
              <span role="columnheader" className="num">hits</span>
              <span role="columnheader">who</span>
              <span role="columnheader" className="marks">
                {cats.map((c) => (
                  <span key={c.code} className="m" title={`${c.code} ${c.name}`}>
                    <span className="v">{c.code}</span>
                  </span>
                ))}
              </span>
            </div>
            {shown.map((r) => (
              <button
                key={r.key}
                type="button"
                role="row"
                className={`surf-row${r.key === current?.key ? " sel" : ""}${r.scope !== "in" ? " oos" : ""}`}
                aria-current={r.key === current?.key ? "true" : undefined}
                onClick={() => setSel(r.key)}
              >
                <span role="cell" className="method">{r.method}</span>
                <span role="cell" className="where">
                  <span className="host">{r.host}</span>
                  {r.template}
                </span>
                <span role="cell" className="num">{r.count || "—"}</span>
                <span role="cell" className="who">{who(r)}</span>
                <span role="cell" className="marks">
                  {cats.map((c) => {
                    const cell = r.coverage[c.code];
                    return (
                      <span key={c.code} className={`m ${cell?.state ?? "untested"}`} title={`${c.code}: ${cell?.state ?? "untested"}`}>
                        {mark(cell)}
                      </span>
                    );
                  })}
                </span>
              </button>
            ))}
          </div>
        ) : null}
        {tab === "endpoints" ? (
          <p className="note keys">
            {listing ? `${shown.length} of ${listing.rows.length} endpoints · ` : ""}! found · ✓ tested · · untested · j/k move · / filter
            {listing?.dropped ? ` · ${listing.dropped} not tracked (limit reached)` : ""}
          </p>
        ) : null}
        {tab === "map" ? <SurfaceMap rows={shown} selKey={sel} onSelect={setSel} /> : null}
      </div>

      {current ? <Pane key={current.key} row={current} categories={cats} available={available} onOpenExchange={onOpenExchange} onMarked={reload} /> : null}
    </section>
  );
}

/** The site-map tree (the Map tab): the app's paths as discovered. Real nodes
 * were seen or documented; perceived nodes are containers spall inferred. */
/** Paths of every node that has children, so "collapse all" can name them. */
function branchPaths(nodes: readonly TreeNode[], into: string[] = []): string[] {
  for (const n of nodes) {
    if (n.children.length) {
      into.push(n.path);
      branchPaths(n.children, into);
    }
  }
  return into;
}

function SurfaceMap({ rows, selKey, onSelect }: { rows: SurfaceRow[]; selKey: string | null; onSelect(key: string): void }) {
  const hosts = useMemo(() => {
    const by = new Map<string, SurfaceRow[]>();
    for (const r of rows) {
      const arr = by.get(r.host) ?? [];
      arr.push(r);
      by.set(r.host, arr);
    }
    return [...by.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([host, rs]) => ({ host, tree: pathTree(rs) }));
  }, [rows]);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const toggle = useCallback((path: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }, []);
  const branches = useMemo(() => branchPaths(hosts.flatMap((h) => h.tree.children)), [hosts]);
  if (!rows.length) return <p className="empty">No endpoints to map yet. Browse the app through the proxy to populate it.</p>;
  return (
    <div className="surf-map" aria-label="Site map">
      <div className="map-controls">
        <button type="button" onClick={() => setCollapsed(new Set())}>expand all</button>
        <button type="button" onClick={() => setCollapsed(new Set(branches))}>collapse all</button>
      </div>
      {hosts.map(({ host, tree }) => (
        <div key={host} className="map-host">
          <h3>{host}</h3>
          <TreeList nodes={tree.children} selKey={selKey} onSelect={onSelect} collapsed={collapsed} onToggle={toggle} />
        </div>
      ))}
      <p className="note keys">solid = seen · dashed = documented · dim = inferred (not requested) · ● candidate · · tested</p>
    </div>
  );
}

function TreeList({ nodes, selKey, onSelect, collapsed, onToggle }: { nodes: TreeNode[]; selKey: string | null; onSelect(key: string): void; collapsed: ReadonlySet<string>; onToggle(path: string): void }) {
  return (
    <ul className="map-tree">
      {nodes.map((n) => (
        <TreeItem key={n.path} node={n} selKey={selKey} onSelect={onSelect} collapsed={collapsed} onToggle={onToggle} />
      ))}
    </ul>
  );
}

function covMarks(rows: SurfaceRow[]): string[] {
  const out = new Set<string>();
  for (const r of rows) {
    for (const [cat, cell] of Object.entries(r.coverage)) {
      if (cell.candidates.length) out.add("●" + cat);
      else if (cell.state === "tested") out.add("·" + cat);
    }
  }
  return [...out].sort();
}

function TreeItem({ node, selKey, onSelect, collapsed, onToggle }: { node: TreeNode; selKey: string | null; onSelect(key: string): void; collapsed: ReadonlySet<string>; onToggle(path: string): void }) {
  const real = node.rows.length > 0;
  const methods = [...new Set(node.rows.map((r) => r.method))].sort();
  const statuses = [...new Set(node.rows.flatMap((r) => r.statuses))].sort((a, b) => a - b);
  const cov = covMarks(node.rows);
  const documented = real && node.rows.every((r) => r.documented);
  const oos = real && node.rows.every((r) => r.scope !== "in");
  const selected = node.rows.some((r) => r.key === selKey);
  const seg = "/" + node.name;
  const hasKids = node.children.length > 0;
  const open = hasKids && !collapsed.has(node.path);
  const kids = hasKids ? ` (${node.children.length})` : "";
  return (
    <li className={`map-node${real ? (documented ? " documented" : " real") : " perceived"}${oos ? " oos" : ""}${selected ? " sel" : ""}`}>
      <div className="map-row">
        {hasKids ? (
          <button type="button" className="map-toggle" aria-expanded={open} aria-label={`${open ? "Collapse" : "Expand"} ${node.path}`} onClick={() => onToggle(node.path)}>
            {open ? "▾" : "▸"}
          </button>
        ) : (
          <span className="map-gutter" aria-hidden="true" />
        )}
        {real ? (
          <button type="button" className="node" onClick={() => node.rows[0] && onSelect(node.rows[0].key)} title={`${methods.join(", ")} ${node.path}${documented ? " (documented, not requested)" : ""}`}>
            <span className="seg">{seg}</span>
            <span className="m">{methods.join(",")}</span>
            {statuses.length ? <span className="st">{statuses.join(",")}</span> : null}
            {cov.length ? <span className="cov">{cov.join(" ")}</span> : null}
          </button>
        ) : (
          <span className="node">
            <span className="seg">{seg}</span>
            <span className="note">inferred{!open && hasKids ? kids : ""}</span>
          </span>
        )}
      </div>
      {open ? <TreeList nodes={node.children} selKey={selKey} onSelect={onSelect} collapsed={collapsed} onToggle={onToggle} /> : null}
    </li>
  );
}

function who(r: SurfaceRow): string {
  return [r.byYou ? "you" : "", ...r.tasks.map((t) => `◆ ${t}`), r.documented ? "documented" : ""].filter(Boolean).join(" · ") || "—";
}

function Pane({
  row,
  categories,
  available,
  onOpenExchange,
  onMarked,
}: {
  row: SurfaceRow;
  categories: readonly { code: string; name: string }[];
  available: boolean;
  onOpenExchange(id: string): void;
  onMarked(): void;
}) {
  const firstUntested = categories.find((c) => !row.coverage[c.code])?.code ?? categories[0]?.code ?? "INFO";
  const [cat, setCat] = useState(firstUntested);
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<{ text: string; bad: boolean } | null>(null);

  const submit = async () => {
    const why = await markCoverage(row.key, cat, note.trim());
    if (why) return setMsg({ text: `mark: ${why}`, bad: true });
    setMsg({ text: `marked ${cat} tested`, bad: false });
    setNote("");
    onMarked();
  };

  return (
    <aside className="inspector surf" aria-label="Endpoint">
      <header>
        <h2>
          {`${row.method} `}
          <span className="host">{row.host}</span>
          {row.template}
        </h2>
        <div className="meta">
          <span>{`scope: ${row.scope}`}</span>
          <span>{row.count ? `${row.count} seen` : "not seen yet"}</span>
          {row.statuses.length ? <span>{`status ${row.statuses.join(", ")}`}</span> : null}
          {row.documented ? <span>documented</span> : null}
          {row.lastSeen ? <span>{`last ${timeOf(row.lastSeen)}`}</span> : null}
        </div>
      </header>
      <section className="pane">
        <dl className="kv">
          <dt>who</dt>
          <dd>{who(row)}</dd>
          <dt>params</dt>
          <dd>{row.params.length ? row.params.join(", ") : "—"}</dd>
          <dt>example</dt>
          <dd>
            {row.example ? (
              <button type="button" className="link" onClick={() => onOpenExchange(row.example ?? "")}>
                {row.example}
              </button>
            ) : (
              "—"
            )}
          </dd>
        </dl>
        <h3>Coverage</h3>
        <ul className="cov-list" aria-label="Coverage by category">
          {categories.map((c) => {
            const cell = row.coverage[c.code];
            return (
              <li key={c.code} className={cell?.state ?? "untested"}>
                <span className="m">{mark(cell)}</span>
                <span className="code">{c.code}</span>
                <span className="name">{c.name}</span>
                <span className="state">{cell ? CELL_WORD[cell.state] : "untested"}</span>
                <span className="detail">
                  {cell?.candidates.map((id) => (
                    <a key={id} href={`#findings/${encodeURIComponent(id)}`}>
                      {id}
                    </a>
                  ))}
                  {cell && cell.state === "tested" ? cell.by.map((b, i) => `${b.startsWith("agent:") ? "◆ " + b.slice(6) : b}${cell.how[i] ? ` (${cell.how[i]})` : ""}`).join("; ") : null}
                </span>
              </li>
            );
          })}
        </ul>
        <form
          className="mark-form"
          aria-label="Mark tested"
          onSubmit={(ev) => {
            ev.preventDefault();
            void submit();
          }}
        >
          <select aria-label="Category tested" value={cat} onChange={(ev) => setCat(ev.target.value)}>
            {categories.map((c) => (
              <option key={c.code} value={c.code}>{`${c.code} ${c.name}`}</option>
            ))}
          </select>
          <input type="text" aria-label="What you tested" placeholder="what you tested (optional)" maxLength={500} value={note} onChange={(ev) => setNote(ev.target.value)} />
          <button type="submit">Mark tested</button>
        </form>
        {msg ? (
          <p className={msg.bad ? "replay-msg" : "ok-msg"} role="status">
            {msg.text}
          </p>
        ) : null}
        {row.example ? <AgentVerbs key={`verbs-${row.example}`} on="exchange" id={row.example} available={available} /> : <p className="note wrap">No exchange on it yet: the agent verbs need one. Browse to it through the proxy first.</p>}
      </section>
    </aside>
  );
}
