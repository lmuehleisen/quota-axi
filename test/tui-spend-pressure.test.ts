import { describe, expect, it } from "vitest";
import { formatSpendPressure, renderQuotaTui } from "../src/tui.js";
import { quotaJsonReport, renderQuotaToon } from "../src/render.js";
import type { EffectiveAvailability, QuotaAxiResponse } from "../src/types.js";
import { fixtureResponse } from "./fixtures/tui-response.js";

function withPressure(
  scopes: { scope: string; spendPressure: number; spendPriority?: number }[],
): QuotaAxiResponse {
  const response = fixtureResponse();
  const claude = response.providers[0];
  const base = claude.quotaSemantics?.effectiveAvailability[0];
  if (!claude.quotaSemantics || !base) throw new Error("fixture changed");
  claude.quotaSemantics.effectiveAvailability = scopes.map(
    ({ scope, spendPressure, spendPriority }): EffectiveAvailability => ({
      ...base,
      scope,
      selection: {
        status: "known",
        spendPriority: spendPriority ?? spendPressure,
        spendPressure,
      },
    }),
  );
  return response;
}

function render(response: QuotaAxiResponse): string[] {
  return renderQuotaTui(response, {
    timeZone: "America/Los_Angeles",
  }).split("\n");
}

/** The claude card is the left column of the two-up grid. */
function leftCard(lines: string[]): string[] {
  return lines.map((line) => line.slice(0, 49));
}

describe("spend pressure in the human report", () => {
  it("formats at most two decimals without trailing zeros", () => {
    expect(formatSpendPressure(1.2615)).toBe("1.26");
    expect(formatSpendPressure(0.6375)).toBe("0.64");
    expect(formatSpendPressure(-0.62)).toBe("-0.62");
    expect(formatSpendPressure(0.5)).toBe("0.5");
    expect(formatSpendPressure(2)).toBe("2");
    expect(formatSpendPressure(-0.0001)).toBe("0");
    expect(formatSpendPressure(-100)).toBe("-100");
  });

  it("shows a provider-wide scope's rounded spend pressure under the headline", () => {
    const lines = leftCard(
      render(withPressure([{ scope: "all_models", spendPressure: 1.2615 }])),
    );
    const row = lines.find((line) => line.includes("spend pressure"));
    expect(row).toBeDefined();
    expect(row).toMatch(/^│ {3}spend pressure +1\.26 {3}│$/);
    expect(row).toHaveLength(49);
    const headline = lines.findIndex((line) => line.includes("72% week"));
    expect(lines.indexOf(row as string)).toBe(headline + 2);
  });

  it("names each scope when a provider publishes several", () => {
    const lines = leftCard(
      render(
        withPressure([
          { scope: "all_models", spendPressure: 0.6375 },
          { scope: "model:fable", spendPressure: -0.62 },
        ]),
      ),
    );
    expect(
      lines.find((l) => l.includes("spend pressure · all models")),
    ).toMatch(/0\.64 {3}│$/);
    expect(
      lines.find((l) => l.includes("spend pressure · model:fable")),
    ).toMatch(/-0\.62 {3}│$/);
  });

  it("keeps a stale card with a long scope name inside the card width", () => {
    const response = withPressure([
      { scope: "all_models", spendPressure: -12.3456 },
      {
        scope: "model:an-unusually-long-model-scope-name-for-width",
        spendPressure: 99.999,
      },
    ]);
    response.providers[0].state.status = "stale";
    response.providers[0].state.stale = true;
    const lines = render(response);
    for (const line of lines) expect(line.length).toBeLessThanOrEqual(100);
    const card = leftCard(lines);
    const rows = card.filter((line) => line.includes("spend pressure"));
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row).toHaveLength(49);
      expect(row.endsWith("│")).toBe(true);
    }
    expect(rows[0]).toMatch(/-12\.35 {3}│$/);
    expect(rows[1]).toMatch(/ 100 {3}│$/);
  });

  it("shows nothing for an unknown or absent selection", () => {
    const response = withPressure([{ scope: "all_models", spendPressure: 1 }]);
    const scope = response.providers[0].quotaSemantics
      ?.effectiveAvailability[0] as EffectiveAvailability;
    scope.selection = { status: "unknown" };
    expect(render(response).join("\n")).not.toContain("spend pressure");
    expect(render(fixtureResponse()).join("\n")).not.toContain(
      "spend pressure",
    );
  });

  it("leaves default TOON and --json at full precision", () => {
    const response = withPressure([
      { scope: "all_models", spendPressure: 1.2615, spendPriority: 0.6375 },
    ]);
    const toon = renderQuotaToon(response, "quota-axi", false);
    expect(toon).toContain("0.6375");
    expect(toon).toContain("1.2615");
    const json = quotaJsonReport(response, false);
    expect(
      json.providers[0].quotaSemantics?.effectiveAvailability[0].selection,
    ).toMatchObject({ spendPriority: 0.6375, spendPressure: 1.2615 });
  });
});
