"use client";
import { useEffect, useState } from "react";
import { fetchModels, saveWritingModel } from "@/app/(app)/profile/writing-model/actions";
import type { Choice, WritingModel } from "@/lib/ai/catalog/types";

type Provider = { id: string; name: string; prices: string };
const money = (n: number | null, variable: boolean) =>
  variable ? "Variable" : n === null ? "Unlisted" : "$" + n.toLocaleString("en-US", { maximumFractionDigits: 7 });
const field = "rounded-xl border border-line bg-white px-3 py-2";
export default function ModelPicker({
  providers,
  current,
  defaultLabel,
  defaultProvider,
}: {
  providers: Provider[];
  current: Choice | null;
  defaultLabel: string;
  defaultProvider: string;
}) {
  const [active, setActive] = useState(current);
  const initialProvider = [current?.provider, defaultProvider].find((id) => providers.some((p) => p.id === id));
  const [provider, setProvider] = useState(initialProvider ?? providers[0].id);
  const [rows, setRows] = useState<WritingModel[] | null>(null);
  const [candidate, setCandidate] = useState(current?.model ?? "");
  const [query, setQuery] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const isZaiPlan = provider === "zai-coding-plan";
  const info = providers.find((p) => p.id === provider);
  useEffect(() => {
    let live = true;
    fetchModels(provider, refresh > 0)
      .then((result) => {
        if (!live) return;
        if (result.models) setRows(result.models);
        else {
          setRows([]);
          setError(result.error ?? "Catalog unavailable.");
        }
      })
      .catch(() => {
        if (live) {
          setRows([]);
          setError("Couldn’t reach the catalog.");
        }
      });
    return () => {
      live = false;
    };
  }, [provider, refresh]);
  function load(next: string, reload = false) {
    setRows(null);
    setError("");
    setMessage("");
    setQuery("");
    setCandidate(active?.provider === next ? active.model : "");
    setProvider(next);
    setRefresh(reload ? refresh + 1 : 0);
  }
  async function save(choice: Choice | null) {
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const result = await saveWritingModel(choice);
      if (result.error) setError(result.error);
      else {
        setActive(choice);
        setMessage(choice ? "Saved. Your next writing request will use this model." : "Restored the server default.");
      }
    } catch {
      setError("Couldn’t save. Try again.");
    } finally {
      setSaving(false);
    }
  }
  const selected = rows?.find((m) => m.id === candidate);
  const filtered = (rows ?? []).filter((m) => (m.name + " " + m.id).toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <div className="grid min-w-0 gap-4">
      <div className="rounded-xl bg-blue-soft px-4 py-3 text-sm">
        <strong>{active?.provider === "zai" ? "Previous selection unavailable " : "Currently using "}</strong>
        {active
          ? (providers.find((p) => p.id === active.provider)?.name ?? active.provider) + " · " + active.model
          : defaultLabel + " (server default)"}
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm font-semibold">
          Provider
          <select className={field} value={provider} disabled={saving} onChange={(e) => load(e.target.value)}>
            {providers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label className="grid min-w-0 flex-1 gap-1 text-sm font-semibold">
          Find a model
          <input
            type="search"
            className={field}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Model name or ID"
          />
        </label>
        <button className={field} disabled={saving || !rows} onClick={() => load(provider, true)}>
          Refresh
        </button>
      </div>
      <p className="text-sm text-muted">
        {isZaiPlan
          ? "Input and output are base plan credits per 10,000 tokens. Off-peak and promotional discounts can lower usage."
          : "Context is in tokens. Input and output are base USD rates per million text tokens. Account plans and longer prompts can change the rate."}{" "}
        {info?.prices && (
          <a className="underline" href={info.prices} target="_blank" rel="noreferrer">
            Provider pricing
          </a>
        )}
      </p>
      {isZaiPlan && (
        <p className="text-sm text-muted">
          Z.AI requires a separate written agreement for direct calls from a custom app.{" "}
          <a
            className="underline"
            href="https://docs.z.ai/legal-agreement/subscription-terms#4-usage-rules"
            target="_blank"
            rel="noreferrer"
          >
            Plan usage terms
          </a>
        </p>
      )}
      {provider === "opencode-go" && (
        <p className="text-sm text-muted">
          Go is designed for coding agents. Its plan allowance and client usage guidance apply to requests from Lesson
          Studio.{" "}
          <a
            className="underline"
            href="https://opencode.ai/docs/console/go#where-can-i-use-it"
            target="_blank"
            rel="noreferrer"
          >
            OpenCode Go usage
          </a>
        </p>
      )}
      {error && (
        <p role="alert" className="text-red-800">
          {error}
        </p>
      )}
      {rows === null ? (
        <p role="status">Loading models…</p>
      ) : (
        <div className="max-h-[48vh] overflow-auto rounded-xl border border-line">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Available writing models</caption>
            <thead className="sticky top-0 bg-white">
              <tr>
                {["Model", "Context", "Input", "Output"].map((t) => (
                  <th key={t} scope="col" className="p-2">
                    {t}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map((m) => (
                <tr key={m.id} className="border-t border-line">
                  <td className="p-2">
                    <label className="flex cursor-pointer items-center gap-2">
                      <input
                        type="radio"
                        name="writing-model"
                        value={m.id}
                        checked={candidate === m.id}
                        disabled={saving}
                        onChange={() => setCandidate(m.id)}
                      />
                      <span className="break-words">
                        {m.name}
                        {m.id !== m.name && <small className="block text-muted">{m.id}</small>}
                      </span>
                    </label>
                  </td>
                  <td className="p-2 tabular-nums">{m.context?.toLocaleString("en-US") ?? "Unlisted"}</td>
                  <td className="p-2 tabular-nums">
                    {m.planCreditsPer10k ? m.planCreditsPer10k.input : money(m.input, m.variableRate)}
                  </td>
                  <td className="p-2 tabular-nums">
                    {m.planCreditsPer10k ? m.planCreditsPer10k.output : money(m.output, m.variableRate)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!filtered.length && !error && (
            <p className="p-3">{query ? "No matching models." : "No writing models listed."}</p>
          )}
        </div>
      )}
      {rows && (
        <p className="text-xs text-muted">
          {filtered.length} of {rows.length} writing models ·{" "}
          {isZaiPlan ? (
            "Z.AI Personal Coding Plan catalog"
          ) : (
            <>
              Metadata from the provider and{" "}
              <a className="underline" href="https://models.dev" target="_blank" rel="noreferrer">
                Models.dev
              </a>
            </>
          )}
        </p>
      )}
      {selected?.priceSource && (
        <p className="text-xs text-muted">
          Pricing for {selected.id} ·{" "}
          <a className="underline" href={selected.priceSource} target="_blank" rel="noreferrer">
            View source
          </a>
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button
          className="rounded-xl bg-blue px-4 py-2 font-semibold text-white disabled:opacity-50"
          disabled={saving || !selected}
          onClick={() => save({ provider, model: candidate })}
        >
          {saving ? "Saving…" : "Use selected model"}
        </button>
        {active && (
          <button disabled={saving} className={field} onClick={() => save(null)}>
            Use server default
          </button>
        )}
        <span role="status" className="text-sm">
          {message}
        </span>
      </div>
    </div>
  );
}
