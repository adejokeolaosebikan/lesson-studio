"use client";
import { useEffect, useState } from "react";
import { fetchModels, saveWritingModel } from "@/app/(app)/profile/writing-model/actions";
import type { Choice, WritingModel } from "@/lib/ai/catalog/types";

type Provider = { id: string; name: string; prices: string };
const money = (n: number | null, variable: boolean) =>
  variable ? "Variable" : n === null ? "Unlisted" : "$" + n.toLocaleString("en-US", { maximumFractionDigits: 7 });
const field = "account-field";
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
  const [provider, setProvider] = useState(initialProvider ?? providers[0]?.id ?? "");
  const [rows, setRows] = useState<WritingModel[] | null>(null);
  const [candidate, setCandidate] = useState(current?.model ?? "");
  const [query, setQuery] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const isZaiPlan = provider === "zai-coding-plan";
  const info = providers.find((p) => p.id === provider);
  const unavailableSelection = active && !providers.some((p) => p.id === active.provider);
  useEffect(() => {
    if (!provider) return;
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
    <div className="account-panel grid gap-4">
      <p className="account-status">
        <strong>{unavailableSelection ? "Previous selection unavailable " : "Currently using "}</strong>
        {active
          ? (providers.find((p) => p.id === active.provider)?.name ?? active.provider) + " · " + active.model
          : defaultLabel + " (server default)"}
      </p>
      {!providers.length ? (
        <p className="text-sm text-muted">No model providers are configured. Lesson Studio can use the server default.</p>
      ) : (
        <>
          <div className="model-controls">
            <label className="account-label">
              Provider
              <select className={field} value={provider} disabled={saving} onChange={(e) => load(e.target.value)}>
                {providers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="account-label">
              Find a model
              <input
                type="search"
                className={field}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Model name or ID"
              />
            </label>
            <button type="button" className="account-button" disabled={saving || !rows} onClick={() => load(provider, true)}>
              Reload models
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
        </>
      )}
      {error && (
        <p role="alert" className="account-status" data-tone="error">
          {error}
        </p>
      )}
      {provider && rows === null && <p role="status" className="text-sm text-muted">Loading models…</p>}
      {rows && (
        <div className="model-catalog max-h-[48dvh] overflow-auto rounded-lg border border-line" tabIndex={0} role="region" aria-label="Available writing models">
          <table className="model-table text-left text-sm">
            <caption className="sr-only">Available writing models</caption>
            <thead className="sticky top-0 bg-card">
              <tr>
                {["Model", "Context", "Input", "Output"].map((t) => (
                  <th key={t} scope="col">
                    {t}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map((model) => {
                const context = model.context?.toLocaleString("en-US") ?? "Unlisted";
                const input = model.planCreditsPer10k?.input ?? money(model.input, model.variableRate);
                const output = model.planCreditsPer10k?.output ?? money(model.output, model.variableRate);

                return (
                  <tr key={model.id} className={candidate === model.id ? "border-t border-line bg-blue-soft" : "border-t border-line"}>
                    <td>
                      <label className="flex min-h-11 cursor-pointer items-start gap-2.5">
                        <input
                          type="radio"
                          name="writing-model"
                          value={model.id}
                          checked={candidate === model.id}
                          disabled={saving}
                          onChange={() => setCandidate(model.id)}
                          className="mt-1 shrink-0 accent-blue"
                        />
                        <span className="min-w-0">
                          <strong>{model.name}</strong>
                          {model.id !== model.name && <small className="block text-muted">{model.id}</small>}
                          <span className="model-mobile-details">
                            <span>Context <b>{context}</b></span>
                            <span>Input <b>{input}</b></span>
                            <span>Output <b>{output}</b></span>
                          </span>
                        </span>
                      </label>
                    </td>
                    <td className="tabular-nums">{context}</td>
                    <td className="tabular-nums">{input}</td>
                    <td className="tabular-nums">{output}</td>
                  </tr>
                );
              })}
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
        {providers.length > 0 && <button
          type="button"
          className="account-button"
          data-variant="primary"
          disabled={saving || !selected}
          onClick={() => save({ provider, model: candidate })}
        >
          {saving ? "Saving…" : "Use selected model"}
        </button>}
        {active && (
          <button type="button" disabled={saving} className="account-button" onClick={() => save(null)}>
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
