// lib/prioritySuggestionSchema.ts
// The ONE place that says what a priority suggestion from the AI must look like.
// The route (step 2) and the Jest tests (step 4) will both import it.

import { z } from "zod";
// 👆 Zod: describes a shape and checks real data against it (zod ^4 is already installed)

// The 3 priority words TaskFlow uses.
// "as const" keeps them as exact words ("High"), not just any text (string).
export const PRIORITY_VALUES = ["High", "Medium", "Low"] as const;

// The exact shape we want back from the AI
export const prioritySuggestionSchema = z.object({
    // z.enum = the value must be exactly one of the 3 words. "high" (small h) is not allowed.
    priority: z
        .enum(PRIORITY_VALUES)
        .describe("How important the task is. Exactly High, Medium or Low."),
    // .describe() is a hint for the model about what this field means

    // reason = a short sentence for the user
    reason: z
        .string()
        .describe("One short sentence, under 15 words, that explains why."),
});

// A TypeScript type made from the schema.
// If the schema changes, this type changes by itself. We never write the type twice.
export type PrioritySuggestion = z.infer<typeof prioritySuggestionSchema>;
