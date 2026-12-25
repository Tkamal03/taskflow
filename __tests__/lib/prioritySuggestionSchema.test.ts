// __tests__/lib/prioritySuggestionSchema.test.ts
// Tests for the Zod schema in lib/prioritySuggestionSchema.ts.
// No AI, no database, no network. Only: "does the schema accept good data and reject bad data?"

import {
    prioritySuggestionSchema,
    PRIORITY_VALUES,
} from "@/lib/prioritySuggestionSchema";

describe("prioritySuggestionSchema", () => {
    // it.each runs the same test once for each value in the list
    it.each(["High", "Medium", "Low"])(
        "accepts the priority word %s",
        (priorityWord) => {
            const parseResult = prioritySuggestionSchema.safeParse({
                priority: priorityWord,
                reason: "Short reason",
            });
            // safeParse never throws. It returns { success: true/false, ... }
            expect(parseResult.success).toBe(true);
        }
    );

    it("rejects a priority word with the wrong letter case", () => {
        const parseResult = prioritySuggestionSchema.safeParse({
            priority: "high", // small h is not allowed
            reason: "Short reason",
        });
        expect(parseResult.success).toBe(false);
    });

    it("rejects a priority word that TaskFlow does not use", () => {
        const parseResult = prioritySuggestionSchema.safeParse({
            priority: "Urgent",
            reason: "Short reason",
        });
        expect(parseResult.success).toBe(false);
    });

    it("rejects an answer without a reason", () => {
        const parseResult = prioritySuggestionSchema.safeParse({
            priority: "High",
        });
        expect(parseResult.success).toBe(false);
    });

    it("rejects a reason that is not text", () => {
        const parseResult = prioritySuggestionSchema.safeParse({
            priority: "High",
            reason: 5,
        });
        expect(parseResult.success).toBe(false);
    });

    it("keeps exactly the 3 TaskFlow priority words", () => {
        expect([...PRIORITY_VALUES]).toEqual(["High", "Medium", "Low"]);
    });
});
