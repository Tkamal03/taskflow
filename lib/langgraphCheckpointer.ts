// PostgresSaver = the class that saves LangGraph state into Postgres (your Neon DB)
import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres";

// Our own schema name. A schema is like a folder inside the database.
// LangGraph tables go in "langgraph", so they stay away from your Prisma tables.
const CHECKPOINT_SCHEMA_NAME = "langgraph";

// Same idea as lib/prisma.ts: keep ONE checkpointer on "global",
// so Next.js hot reload does not open a new connection pool every time.
// We store a Promise, because setup() is async.
declare global {
    var langgraphCheckpointerPromise: Promise<PostgresSaver> | undefined;
}

// Builds the checkpointer and creates its tables (only if they do not exist yet)
async function createCheckpointer(): Promise<PostgresSaver> {
    const databaseUrl = process.env.DATABASE_URL;

    // Stop early with a clear message if the env variable is missing
    if (!databaseUrl) {
        throw new Error("DATABASE_URL is not set");
    }

    // fromConnString opens a connection pool using your database URL
    const checkpointer = PostgresSaver.fromConnString(databaseUrl, {
        schema: CHECKPOINT_SCHEMA_NAME,
    });

    // setup() creates the schema and tables. It is safe to call many times.
    await checkpointer.setup();

    return checkpointer;
}

// Other files call this function to get the checkpointer
export function getCheckpointer(): Promise<PostgresSaver> {
    // First call: build it. Next calls: reuse the same one.
    if (!global.langgraphCheckpointerPromise) {
        global.langgraphCheckpointerPromise = createCheckpointer().catch(
            (setupError) => {
                // If it failed, clear the saved Promise.
                // Otherwise the same error would be returned forever.
                global.langgraphCheckpointerPromise = undefined;
                throw setupError;
            }
        );
    }
    return global.langgraphCheckpointerPromise;
}
