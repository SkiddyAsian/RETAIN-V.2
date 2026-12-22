import { useEffect, useState } from "react";
import { Link } from "react-router";
import { ApiError, api } from "../lib/api";
import { Card, Empty, PageHead, money } from "./ui";

type Portal = {
  leader: { division: string; level: string };
  assumption: string;
  summary: { agents: number; deals: number; ap: number; issuePaid: number; chargebacks: number; agentCommission: number; override: number; overrideMissing: number };
  roster: { id: string; name: string; division: string; level: string }[];
  agents: { id: string; name: string; level: string; deals: number; ap: number; issuePaid: number; commission: number; override: number; overrideMissing: number }[];
  pipeline: { id: string; agentName: string; clientName: string; carrier: string; pipeline: string; annualPremium: number }[];
  commissions: { id: string; agentName: string; clientName: string; carrier: string; annualPremium: number; agentRate: number | null; agentCommission: number | null; agentAdvance: number | null; overridePercent: number | null; overrideAmount: number | null; levelSpread: number | null; rateNote: string }[];
  rates: { carrier: string; product: string; levels: { level: string; rate: number | null }[] }[];
};

export function LoaPortalPage({ view }: { view: "home" | "agents" | "pipeline" | "commissions" | "rates" }) {
  const [data, setData] = useState<Portal | null>(null);
  const [error, setError] = useState("");
  const load = () => api<Portal>("/api/v2/loa").then(setData).catch((caught) => setError(caught instanceof ApiError ? caught.message : "Could not load the LOA portal."));
  useEffect(() => { void load(); }, []);

  async function saveComp(id: string, division: string, level: string) {
    setError("");
    try {
      await api(`/api/v2/loa/agents/${id}/comp`, { method: "PUT", body: JSON.stringify({ division, level }) });
      await load();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not save that contract.");
    }
  }

  if (error && !data) return <Empty>{error}</Empty>;
  if (!data) return <div className="h-64 animate-pulse rounded-3xl border border-line bg-card" />;

  return (
    <div className="space-y-5" data-testid="loa-portal">
      <PageHead eyebrow="LOA portal" title={<>LOA <span className="v2-gold-text">team</span></>} />
      <p className="text-sm text-muted">{data.assumption}</p>
      {error ? <p className="text-sm text-danger">{error}</p> : null}
      <nav className="flex flex-wrap gap-2" aria-label="LOA portal">
        {([["home", "/loa", "Summary"], ["agents", "/loa/agents", "Agents"], ["pipeline", "/loa/pipeline", "Pipeline"], ["commissions", "/loa/commissions", "Commissions"], ["rates", "/loa/rates", "Rates"]] as const).map(([id, to, label]) => (
          <Link key={id} to={to} className={`rounded-full border px-3 py-1.5 text-xs ${view === id ? "border-[#D4AF37] text-[#D4AF37]" : "border-line text-muted"}`}>{label}</Link>
        ))}
      </nav>

      {view === "home" ? (
        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="loa-summary">
          {[
            ["LOA agents", String(data.summary.agents)],
            ["Month AP", money(data.summary.ap)],
            ["Deals", String(data.summary.deals)],
            ["Issue paid", String(data.summary.issuePaid)],
            ["Chargebacks", money(data.summary.chargebacks, true)],
            ["Month agent commission", money(data.summary.agentCommission, true)],
            ["Month leader override", data.summary.overrideMissing && data.summary.override === 0 ? "No rate" : money(data.summary.override, true)],
            ["Your level", `${data.leader.division === "loa" ? "LOA" : "Brokerage"} ${data.leader.level}`],
          ].map(([label, value]) => (
            <Card key={label}><p className="text-xs text-muted">{label}</p><p className="mt-2 text-2xl font-semibold text-ink">{value}</p></Card>
          ))}
        </section>
      ) : null}

      {view === "agents" ? (
        <Card data-testid="loa-agents">
          <h2 className="font-semibold text-ink">Downline contracts</h2>
          <p className="mt-1 text-xs text-muted">LOA agents are included in the portal totals. Switch a contract here.</p>
          <ul className="mt-3 divide-y divide-line/70">
            {data.roster.map((agent) => {
              const stats = data.agents.find((item) => item.id === agent.id);
              return (
                <li key={agent.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-ink">{agent.name}</p>
                    <p className="text-xs text-muted">{agent.division === "loa" ? "LOA" : "Brokerage"} {agent.level}{stats ? ` · ${stats.deals} deals · ${money(stats.ap)} AP · override ${stats.overrideMissing && stats.override === 0 ? "No rate" : money(stats.override, true)}` : ""}</p>
                  </div>
                  <CompEditor division={agent.division} level={agent.level} onSave={(division, level) => void saveComp(agent.id, division, level)} />
                </li>
              );
            })}
          </ul>
        </Card>
      ) : null}

      {view === "pipeline" ? (
        <Card data-testid="loa-pipeline">
          <h2 className="font-semibold text-ink">LOA pipeline</h2>
          <ul className="mt-3 space-y-3 md:hidden">
            {data.pipeline.map((row) => (
              <li key={row.id} className="rounded-xl border border-line/70 p-3">
                <p className="font-medium text-ink">{row.clientName}</p>
                <p className="text-xs text-muted">{row.agentName} · {row.carrier} · {row.pipeline}</p>
                <p className="mt-1 text-sm tabular-nums">{money(row.annualPremium)} AP</p>
              </li>
            ))}
          </ul>
          <div className="mt-3 hidden overflow-x-auto md:block">
            <table className="v2-table w-full min-w-[32rem] text-left text-sm">
              <thead className="v2-th"><tr><th className="py-2">Client</th><th>Agent</th><th>Carrier</th><th>Stage</th><th className="text-right">AP</th></tr></thead>
              <tbody>
                {data.pipeline.map((row) => (
                  <tr key={row.id} className="border-t border-line/70">
                    <td className="py-2 text-ink">{row.clientName}</td>
                    <td className="text-muted">{row.agentName}</td>
                    <td className="text-muted">{row.carrier}</td>
                    <td className="text-muted">{row.pipeline}</td>
                    <td className="text-right tabular-nums">{money(row.annualPremium)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}

      {view === "commissions" ? (
        <Card data-testid="loa-commissions">
          <h2 className="font-semibold text-ink">LOA commissions and override</h2>
          <ul className="mt-3 space-y-3 md:hidden">
            {data.commissions.map((row) => (
              <li key={row.id} className="rounded-xl border border-line/70 p-3">
                <p className="font-medium text-ink">{row.clientName}</p>
                <p className="text-xs text-muted">{row.agentName} · {row.carrier}</p>
                <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
                  <div><dt className="text-[11px] text-muted">AP</dt><dd className="tabular-nums">{money(row.annualPremium)}</dd></div>
                  <div><dt className="text-[11px] text-muted">Agent pay</dt><dd className="tabular-nums">{row.agentCommission == null ? "No rate" : money(row.agentCommission, true)}</dd></div>
                  <div><dt className="text-[11px] text-muted">Advance</dt><dd className="tabular-nums">{row.agentAdvance == null ? "No rate" : money(row.agentAdvance, true)}</dd></div>
                  <div><dt className="text-[11px] text-muted">Override</dt><dd className="tabular-nums text-[#D4AF37]">{row.overrideAmount == null ? "No rate" : money(row.overrideAmount, true)}</dd></div>
                  <div><dt className="text-[11px] text-muted">Level spread</dt><dd className="tabular-nums">{row.levelSpread == null ? "None" : row.levelSpread}</dd></div>
                </dl>
              </li>
            ))}
          </ul>
          <div className="mt-3 hidden overflow-x-auto md:block">
            <table className="v2-table w-full min-w-[40rem] text-left text-sm">
              <thead className="v2-th"><tr><th className="py-2">Deal</th><th>Agent</th><th className="text-right">AP</th><th className="text-right">Agent pay</th><th className="text-right">Advance</th><th className="text-right">Override</th><th className="text-right">Level spread</th></tr></thead>
              <tbody>
                {data.commissions.map((row) => (
                  <tr key={row.id} className="border-t border-line/70">
                    <td className="py-2 text-ink">{row.clientName}<span className="block text-[11px] text-muted">{row.carrier}</span></td>
                    <td className="text-muted">{row.agentName}</td>
                    <td className="text-right tabular-nums">{money(row.annualPremium)}</td>
                    <td className="text-right tabular-nums">{row.agentCommission == null ? "No rate" : money(row.agentCommission, true)}</td>
                    <td className="text-right tabular-nums">{row.agentAdvance == null ? "No rate" : money(row.agentAdvance, true)}</td>
                    <td className="text-right tabular-nums text-[#D4AF37]">{row.overrideAmount == null ? "No rate" : money(row.overrideAmount, true)}</td>
                    <td className="text-right tabular-nums text-muted">{row.levelSpread == null ? "" : row.levelSpread}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}

      {view === "rates" ? (
        <Card data-testid="loa-rates">
          <h2 className="font-semibold text-ink">LOA lead rates</h2>
          <p className="mt-1 text-xs text-muted">Lead product rate at each LOA level, from the Thrive board already in Retain.</p>
          <div className="mt-3 overflow-x-auto">
            <table className="v2-table w-full min-w-[36rem] text-left text-sm">
              <thead className="v2-th"><tr><th className="py-2">Carrier</th>{["50", "45", "40", "35", "30"].map((level) => <th key={level} className="text-right">LOA {level}</th>)}</tr></thead>
              <tbody>
                {data.rates.map((row) => (
                  <tr key={row.carrier} className="border-t border-line/70">
                    <td className="py-2 text-ink">{row.carrier}<span className="block text-[11px] text-muted">{row.product}</span></td>
                    {row.levels.map((level) => <td key={level.level} className="text-right tabular-nums">{level.rate == null ? "None" : `${level.rate}%`}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}
    </div>
  );
}

function CompEditor({ division, level, onSave }: { division: string; level: string; onSave: (division: string, level: string) => void }) {
  const [nextDivision, setNextDivision] = useState(division);
  const [nextLevel, setNextLevel] = useState(level);
  const levels = nextDivision === "loa" ? ["50", "45", "40", "35", "30"] : ["150", "145", "140", "135", "130", "125", "120", "115", "110", "105", "100", "95", "90", "85", "80"];
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select className="v2-select" aria-label="Contract type" value={nextDivision} onChange={(event) => { setNextDivision(event.target.value); setNextLevel(event.target.value === "loa" ? "40" : "80"); }}>
        <option value="loa">LOA</option>
        <option value="brokerage">Brokerage</option>
      </select>
      <select className="v2-select" aria-label="Contract level" value={nextLevel} onChange={(event) => setNextLevel(event.target.value)}>
        {levels.map((item) => <option key={item}>{item}</option>)}
      </select>
      <button type="button" className="rounded-lg border border-[#D4AF37] px-2 py-1 text-xs text-[#D4AF37]" onClick={() => onSave(nextDivision, nextLevel)}>Save contract</button>
    </div>
  );
}
