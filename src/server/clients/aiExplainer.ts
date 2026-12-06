import { generateText, Output } from "ai";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import {
  dailyReportNarrativeSchema,
  investigationExplanationSchema,
  type DailyReportNarrativeOutput,
  type InvestigationExplanationOutput,
} from "../../shared/schemas.js";
import type {
  InvestigationAIExplanation,
  InvestigationContributor,
  SectorPulseItem,
} from "../../shared/types.js";
import { getEnv, getGeminiApiKey } from "../env.js";

const INVESTIGATION_SYSTEM_PROMPT = `You are a concise Solana market analyst writing for everyday Solana users and traders.
Rules:
1. Use ONLY the exact numbers, token names, pool names, and caveats provided in the JSON input. Never invent metrics, dates, or external facts.
2. Write in short, plain-English sentences (8th-grade reading level). Avoid academic or quant jargon like "standard deviation", "dispersion", "HHI", or "turnover ratio" in the main summary.
3. Never use hype clichés ("rocket", "moon", "bullish explosion", "game-changing", "in the ever-evolving", "guaranteed", "financial advice", "investors should").
4. Never claim causation without proof. Say "happened alongside" or "accompanied by", never "caused by manipulation".`;

export interface InvestigationPromptInput {
  title: string;
  plainLabel: string;
  plainQualityTag: string;
  evidence: Array<{
    metricName: string;
    observedValue: number;
    baselineValue: number | null;
    deltaPct: number | null;
    notes: string | null;
  }>;
  topContributors: InvestigationContributor[];
  limitations: string[];
}

export async function generateInvestigationExplanation(
  input: InvestigationPromptInput,
): Promise<{ explanation: InvestigationAIExplanation; model: string }> {
  const apiKey = getGeminiApiKey();
  const { GEMINI_MODEL } = getEnv();

  if (!apiKey) {
    return {
      explanation: buildDeterministicInvestigationFallback(input),
      model: "deterministic_fallback",
    };
  }

  try {
    const google = createGoogleGenerativeAI({ apiKey });
    const { output } = await generateText({
      model: google(GEMINI_MODEL),
      system: INVESTIGATION_SYSTEM_PROMPT,
      output: Output.object({
        schema: investigationExplanationSchema,
      }),
      prompt: `Explain this Solana market observation clearly for a normal trader:\n${JSON.stringify(input, null, 2)}`,
    });

    const parsed: InvestigationExplanationOutput = output;
    return {
      explanation: {
        ...parsed,
        source: "gemini",
      },
      model: GEMINI_MODEL,
    };
  } catch (err) {
    console.warn("[aiExplainer] Falling back to deterministic template:", err);
    return {
      explanation: buildDeterministicInvestigationFallback(input),
      model: "deterministic_fallback",
    };
  }
}

function buildDeterministicInvestigationFallback(
  input: InvestigationPromptInput,
): InvestigationAIExplanation {
  const primary = input.evidence[0];
  const obs = primary ? primary.observedValue.toLocaleString("en-US", { maximumFractionDigits: 2 }) : "N/A";
  const base =
    primary?.baselineValue != null
      ? primary.baselineValue.toLocaleString("en-US", { maximumFractionDigits: 2 })
      : null;

  const whatHappened = base
    ? `${input.title}. The measured ${primary.metricName} reached ${obs}, compared against a baseline of ${base}.`
    : `${input.title}. The measured ${primary?.metricName ?? "activity"} reached ${obs}.`;

  const keyDrivers =
    input.topContributors.length > 0
      ? input.topContributors
          .slice(0, 3)
          .map(
            (c) =>
              `${c.name}${c.symbol ? ` (${c.symbol.toUpperCase()})` : ""} accounted for ${c.sharePct.toFixed(1)}% of tracked 24h volume ($${Math.round(c.volume24hUsd).toLocaleString("en-US")}).`,
          )
      : ["Primary movement was measured directly on this subject."];

  const significanceAssessment = `Tagged as "${input.plainQualityTag}" under ${input.plainLabel}. Review the 30-day chart and contributor table below to verify breadth and persistence.`;

  return {
    whatHappened,
    keyDrivers,
    significanceAssessment,
    caveatsAndLimitations:
      input.limitations.length > 0
        ? input.limitations
        : ["Historical context depends on available CoinGecko and stored snapshot windows."],
    source: "deterministic_fallback",
  };
}

export async function generateDailyReportNarrative(input: {
  reportDate: string;
  solPriceUsd: number | null;
  solChange24h: number | null;
  sectors: SectorPulseItem[];
  topSignals: Array<{ title: string; plainLabel: string; plainQualityTag: string }>;
}): Promise<{ narrative: DailyReportNarrativeOutput; model: string }> {
  const apiKey = getGeminiApiKey();
  const { GEMINI_MODEL } = getEnv();

  if (!apiKey) {
    return {
      narrative: buildDeterministicReportFallback(input),
      model: "deterministic_fallback",
    };
  }

  try {
    const google = createGoogleGenerativeAI({ apiKey });
    const { output } = await generateText({
      model: google(GEMINI_MODEL),
      system: INVESTIGATION_SYSTEM_PROMPT,
      output: Output.object({
        schema: dailyReportNarrativeSchema,
      }),
      prompt: `Write today's concise Solana market intelligence brief strictly from these stored facts:\n${JSON.stringify(input, null, 2)}`,
    });

    return { narrative: output, model: GEMINI_MODEL };
  } catch (err) {
    console.warn("[aiExplainer] Report fallback triggered:", err);
    return {
      narrative: buildDeterministicReportFallback(input),
      model: "deterministic_fallback",
    };
  }
}

function buildDeterministicReportFallback(input: {
  reportDate: string;
  solPriceUsd: number | null;
  solChange24h: number | null;
  sectors: SectorPulseItem[];
  topSignals: Array<{ title: string; plainLabel: string; plainQualityTag: string }>;
}): DailyReportNarrativeOutput {
  const topSector = input.sectors[0];
  const solText =
    input.solPriceUsd != null
      ? `SOL traded at $${input.solPriceUsd.toFixed(2)} (${input.solChange24h != null ? `${input.solChange24h >= 0 ? "+" : ""}${input.solChange24h.toFixed(1)}%` : "N/A"} over 24h).`
      : "SOL benchmark data was recorded for today's snapshot.";

  return {
    headline: `Solana Market Intelligence Brief — ${input.reportDate}`,
    observedDataSummary: `${solText} ${input.topSignals.length} notable market signals were detected across tracked Solana tokens, sectors, and DEX pools.${topSector ? ` ${topSector.categoryName} led tracked sector volume at $${Math.round(topSector.volume24hUsd).toLocaleString("en-US")}.` : ""}`,
    analyticalInterpretation:
      input.topSignals.length > 0
        ? `Today's activity centered on: ${input.topSignals
            .slice(0, 3)
            .map((s) => `${s.title} (${s.plainQualityTag})`)
            .join("; ")}.`
        : "Tracked Solana sectors traded near their 7-day baselines with no major structural anomalies triggered.",
    openQuestions: [
      "Will today's elevated volume persist over the next 24–48 hours or fade back to the 7-day average?",
      "As more hourly pool liquidity snapshots accumulate, does liquidity depth catch up with trading volume?",
    ],
  };
}
