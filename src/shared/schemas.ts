import { z } from "zod";

export const investigationExplanationSchema = z.object({
  whatHappened: z
    .string()
    .describe(
      "2-3 short, everyday-language sentences summarizing the observed market movement using only exact provided numbers.",
    ),
  keyDrivers: z
    .array(z.string())
    .min(1)
    .max(5)
    .describe(
      "2-4 plain-English bullets naming the specific tokens, pools, or ratios that drove the change.",
    ),
  significanceAssessment: z
    .string()
    .describe(
      "Plain-English assessment of whether the move is broad vs concentrated and sustained vs brief.",
    ),
  caveatsAndLimitations: z
    .array(z.string())
    .min(1)
    .max(4)
    .describe(
      "Clear notes on what cannot be concluded yet or what data is still collecting.",
    ),
});

export type InvestigationExplanationOutput = z.infer<
  typeof investigationExplanationSchema
>;

export const dailyReportNarrativeSchema = z.object({
  headline: z
    .string()
    .describe("Short, factual daily headline summarizing today's Solana activity."),
  observedDataSummary: z
    .string()
    .describe(
      "2-4 plain-English sentences strictly reciting today's observed Solana numbers and top movers.",
    ),
  analyticalInterpretation: z
    .string()
    .describe(
      "2-4 sentences connecting today's signals (e.g., whether sector moves were broad or driven by a few tokens, without claiming causation).",
    ),
  openQuestions: z
    .array(z.string())
    .min(1)
    .max(4)
    .describe(
      "2-3 concrete questions or metrics to watch over the next 24-48 hours.",
    ),
});

export type DailyReportNarrativeOutput = z.infer<
  typeof dailyReportNarrativeSchema
>;

export const feedQuerySchema = z.object({
  topic: z.enum(["market_movements", "wallets"]).default("market_movements"),
  detector: z
    .enum(["volume_anomaly", "category_momentum", "liquidity_stress"])
    .optional(),
  quality: z
    .enum(["broad_move", "concentrated_move", "high_turnover", "persistent"])
    .optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});
