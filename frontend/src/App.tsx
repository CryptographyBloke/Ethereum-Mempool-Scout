import { useEffect, useState, type FormEvent } from "react";
import type { Params } from "./api";
import { ago } from "./format";
import { useCollectorStatus, useLiveStream, usePref, useRoute, type CollectorState } from "./hooks";
import { BlockDetail, Blocks } from "./pages/Blocks";
import { Overview } from "./pages/Overview";
import { Research } from "./pages/Research";
import { Builders, LargeSwaps, Sandwiches, TxPage } from "./pages/Tables";

const NAV = [
  { path: "", label: "Overview" },
  { path: "blocks", label: "Blocks" },
  { path: "builders", label: "Builders" },
  { path: "sandwiches", label: "Sandwiches" },
  { path: "swaps", label: "Large swaps" },
  { path: "research", label: "Research" },
];

type Theme = "system" | "light" | "dark";

/** Header status: driven by the collectors' heartbeats, not just the browser's connection. */
function StatusBadge({ state, head, lastMs }: { state: CollectorState; head: number | null; lastMs: number | null }) {
  const block = head === null ? "" : `block ${head.toLocaleString("en-US")}`;
  const label: Record<CollectorState, string> = {
    collecting: [block, ago(lastMs)].filter(Boolean).join(" · ") || "collecting",
    stopped: `collector stopped${lastMs ? ` · last data ${ago(lastMs)}` : ""}`,
    empty: "no data yet",
    "api-offline": "API offline",
    checking: "…",
  };
  const title: Record<CollectorState, string> = {
    collecting: "A collector is running and writing data",
    stopped: "No collector has sent a heartbeat in the last minute; showing stored data",
    empty: "No collector has written any data yet",
    "api-offline": "The dashboard cannot reach the API server",
    checking: "Checking collector status",
  };
  return (
    <span className={`live ${state === "collecting" ? "on" : state === "stopped" ? "warn" : "off"}`} title={title[state]} role="status">
      <span className="dot" aria-hidden /> {label[state]}
    </span>
  );
}

export function App() {
  const route = useRoute();
  const live = useLiveStream();
  const collector = useCollectorStatus();
  const [searchError, setSearchError] = useState("");
  const [warmupMin, setWarmup] = usePref("scout.warmup", 5);
  const [graceMs, setGrace] = usePref("scout.grace", 0);
  const [theme, setTheme] = usePref<Theme>("scout.theme", "system");
  const [query, setQuery] = useState("");
  const [, setNow] = useState(Date.now());
  const params: Params = { warmupMin, graceMs };

  useEffect(() => {
    if (theme === "system") document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(id);
  }, []);

  const search = (e: FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;
    if (/^0x[0-9a-fA-F]{64}$/.test(q)) window.location.hash = `#/tx/${q.toLowerCase()}`;
    else if (/^\d[\d,]*$/.test(q)) window.location.hash = `#/blocks/${q.replace(/,/g, "")}`;
    else {
      setSearchError("Enter a block number or a 0x-prefixed 64-character transaction hash.");
      return;
    }
    setSearchError("");
    setQuery("");
  };

  const [page, arg] = route;
  let body;
  if (!page) body = <Overview params={params} live={live} collecting={collector.state === "collecting"} />;
  else if (page === "blocks" && arg) body = <BlockDetail number={Number(arg)} params={params} />;
  else if (page === "blocks") body = <Blocks params={params} liveCount={live.blockCount} />;
  else if (page === "builders") body = <Builders params={params} />;
  else if (page === "sandwiches") body = <Sandwiches params={params} liveCount={live.blockCount} />;
  else if (page === "swaps") body = <LargeSwaps />;
  else if (page === "research") body = <Research params={params} />;
  else if (page === "tx" && arg) body = <TxPage hash={arg.toLowerCase()} />;
  else body = <p>Page not found. <a href="#/">Go to overview</a></p>;

  const usesParams = !page || page === "builders" || page === "research";

  return (
    <div className="app">
      <header className="topbar">
        <a className="brand" href="#/">
          <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden>
            <circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" strokeWidth="2" />
            <path d="M16 16l5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            <circle cx="11" cy="11" r="2.5" fill="var(--series-1)" />
          </svg>
          Mempool Scout
        </a>
        <nav aria-label="Main">
          {NAV.map((n) => (
            <a key={n.path} href={`#/${n.path}`} aria-current={(page ?? "") === n.path ? "page" : undefined}>{n.label}</a>
          ))}
        </nav>
        <form className="search" onSubmit={search} role="search">
          <input value={query} onChange={(e) => { setQuery(e.target.value); setSearchError(""); }} placeholder="Tx hash or block number"
            aria-label="Search by transaction hash or block number" aria-invalid={!!searchError} aria-describedby="search-error" />
          {searchError && <div id="search-error" className="search-error" role="alert">{searchError}</div>}
        </form>
        <div className="topbar-right">
          <StatusBadge state={collector.state} head={live.lastBlock?.number ?? collector.health?.head ?? null}
            lastMs={live.lastBlock ? live.lastBlock.timestamp * 1000 : collector.health?.head_received_ms ?? null} />
          <select aria-label="Theme" value={theme} onChange={(e) => setTheme(e.target.value as Theme)}>
            <option value="system">System</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </div>
      </header>

      {usesParams && (
        <div className="filters" role="group" aria-label="Measurement settings">
          <label className="field" title="Ignore blocks produced shortly after the collector started, while its mempool view is still filling up.">
            Warm-up
            <select value={warmupMin} onChange={(e) => setWarmup(Number(e.target.value))}>
              {[0, 5, 15, 30, 60].map((v) => <option key={v} value={v}>{v} min</option>)}
            </select>
          </label>
          <label className="field" title="Count a transaction as public if it was seen up to this long after the block timestamp.">
            Grace period
            <select value={graceMs} onChange={(e) => setGrace(Number(e.target.value))}>
              {[0, 1000, 2000, 4000].map((v) => <option key={v} value={v}>{v / 1000} s</option>)}
            </select>
          </label>
          <span className="muted small">A transaction is <em>public</em> if any vantage point saw its hash before the block timestamp (+ grace).</span>
        </div>
      )}

      <main>{body}</main>

      <footer className="muted small">
        Read-only research tool · data from the vantage points listed under Research; see <a href="https://github.com/CryptographyBloke/Ethereum-Mempool-Scout/blob/main/docs/methodology.md" target="_blank" rel="noreferrer">methodology</a> for definitions and limitations.
      </footer>
    </div>
  );
}
