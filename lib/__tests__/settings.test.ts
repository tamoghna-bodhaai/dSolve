import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { cfgModels, reasoningTokens, setOverrides, validateSetting } from "../config";
import { BUILTIN_CATALOG, catalog, honorsOutputCap, parseCatalog, priceOf } from "../models";
import { diagramModels, escalationConfig, tiers, tutorModels } from "../router";
import { listSettings, loadSettings, saveSettings } from "../settings";
import { startTestDb } from "./helpers/pg";

afterEach(() => setOverrides({}));

describe("LLM settings resolve", () => {
  it("defaults match the previously hard-coded routing", () => {
    const t = tiers();
    expect(t.fast).toMatchObject({ primary: "google/gemini-3.8-flash", fallbacks: ["z-ai/glm-5.3-flashx"], reasoningTokens: 2000, targetUsd: 0.02 });
    expect(t.standard).toMatchObject({ reasoningTokens: 8000, targetUsd: 0.03 });
    expect(t.hard.reasoningTokens).toBe(12000);
    expect(escalationConfig().reasoningTokens).toBe(10000);
    expect(diagramModels()).toEqual(["google/gemini-3.1-flash-lite", "z-ai/glm-5.3-flashx"]);
  });

  it("admin overrides reach the router", () => {
    setOverrides({
      DSOLVE_FAST_REASONING: "3000",
      DSOLVE_MODEL_FAST_FALLBACK: "openai/gpt-6-luna,z-ai/glm-5.3-flashx",
      DSOLVE_MODEL_TUTOR_FALLBACK: "none",
    });
    expect(tiers().fast.reasoningTokens).toBe(3000);
    expect(tiers().fast.fallbacks).toEqual(["openai/gpt-6-luna", "z-ai/glm-5.3-flashx"]);
    expect(tutorModels()).toEqual(["google/gemini-3.8-flash"]);
  });

  it("a fallback list drops duplicates of the primary", () => {
    setOverrides({ DSOLVE_MODEL_HARD_FALLBACK: "google/gemini-3.8-flash, z-ai/glm-5.3-flashx" });
    expect(cfgModels("DSOLVE_MODEL_HARD_FALLBACK")).toHaveLength(2);
    expect(tiers().hard.fallbacks).toEqual(["z-ai/glm-5.3-flashx"]);
  });

  it("zero reasoning tokens turns reasoning off", () => {
    expect(reasoningTokens(0)).toEqual({ effort: "none" });
    expect(reasoningTokens(500)).toEqual({ max_tokens: 500 });
  });

  it("validates each kind", () => {
    const known = new Set(Object.keys(BUILTIN_CATALOG));
    expect(validateSetting("DSOLVE_INTAKE_EFFORT", "medium", known)).toEqual({ ok: true, value: "medium" });
    expect(validateSetting("DSOLVE_INTAKE_EFFORT", "max", known).ok).toBe(false);
    expect(validateSetting("DSOLVE_CHECK_MIN_CONFIDENCE", "1.2", known).ok).toBe(false);
    expect(validateSetting("DSOLVE_MODEL_GRADER_FALLBACK", " none ", known)).toEqual({ ok: true, value: "none" });
    expect(validateSetting("DSOLVE_MODEL_GRADER_FALLBACK", "nope/model", known).ok).toBe(false);
  });
});

describe("model catalogue", () => {
  it("rejects malformed tables", () => {
    expect(parseCatalog("{").ok).toBe(false);
    expect(parseCatalog("{}").ok).toBe(false);
    expect(parseCatalog(JSON.stringify({ "not an id": { in: 1, out: 1 } })).ok).toBe(false);
    expect(parseCatalog(JSON.stringify({ "a/b": { in: -1, out: 1 } })).ok).toBe(false);
    expect(parseCatalog(JSON.stringify({ "a/b": { in: 1, out: 2, ignoresCap: true } }))).toEqual({
      ok: true,
      catalog: { "a/b": { in: 1, out: 2, ignoresCap: true } },
    });
  });

  it("an override replaces prices and the max_tokens flag", () => {
    expect(honorsOutputCap("x-ai/grok-4.7")).toBe(false);
    setOverrides({ DSOLVE_MODEL_CATALOG: JSON.stringify({ "x-ai/grok-4.7": { in: 1, out: 3 } }) });
    expect(catalog()).toEqual({ "x-ai/grok-4.7": { in: 1, out: 3 } });
    expect(priceOf("x-ai/grok-4.7")).toEqual({ in: 1, out: 3 });
    expect(honorsOutputCap("x-ai/grok-4.7")).toBe(true);
  });

  it("a broken override falls back to the built-in table", () => {
    setOverrides({ DSOLVE_MODEL_CATALOG: "not json" });
    expect(catalog()).toBe(BUILTIN_CATALOG);
  });
});

describe("saving", () => {
  let t: Awaited<ReturnType<typeof startTestDb>>;
  beforeAll(async () => {
    t = await startTestDb();
  }, 30_000);
  afterAll(async () => t?.stop());
  beforeEach(() => loadSettings(true));

  it("a model added to the catalogue can be routed to in the same batch", async () => {
    const cat = { ...BUILTIN_CATALOG, "acme/solver-1": { in: 0.5, out: 2 } };
    expect((await saveSettings({ DSOLVE_MODEL_FAST: "acme/solver-1" }, "a@x.in")).ok).toBe(false);
    const r = await saveSettings({ DSOLVE_MODEL_CATALOG: JSON.stringify(cat), DSOLVE_MODEL_FAST: "acme/solver-1" }, "a@x.in");
    expect(r.ok).toBe(true);
    expect(tiers().fast.primary).toBe("acme/solver-1");
    const view = await listSettings();
    expect(view.catalog.source).toBe("admin");
    expect(view.catalog.models.find((m) => m.id === "acme/solver-1")?.usedBy).toEqual(["Solver · Fast tier · model"]);
  });

  it("won't drop a model that a setting still routes to", async () => {
    const rest = Object.fromEntries(Object.entries(catalog()).filter(([id]) => id !== "acme/solver-1"));
    const r = await saveSettings({ DSOLVE_MODEL_CATALOG: JSON.stringify(rest) }, "a@x.in");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.DSOLVE_MODEL_CATALOG).toContain("acme/solver-1");
    // Moving the setting off it in the same batch makes the drop legal.
    expect((await saveSettings({ DSOLVE_MODEL_CATALOG: JSON.stringify(rest), DSOLVE_MODEL_FAST: "" }, "a@x.in")).ok).toBe(true);
    expect(tiers().fast.primary).toBe("google/gemini-3.8-flash");
  });

  it("resetting the catalogue returns to the built-in table", async () => {
    expect((await saveSettings({ DSOLVE_MODEL_CATALOG: "" }, "a@x.in")).ok).toBe(true);
    expect(catalog()).toEqual(BUILTIN_CATALOG);
    expect((await listSettings()).catalog.source).toBe("default");
  });
});
