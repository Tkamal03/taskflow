// jest.polyfills.ts
// Node.js 18+ has fetch, Request, Response, Headers built in natively
// We just need to make sure they are available on the global object for Jest

import { TextDecoder, TextEncoder } from "util";
import { ReadableStream, TransformStream, WritableStream } from "stream/web";
import { MessageChannel } from "worker_threads";

// Text encoding — needed by Next.js internals
Object.assign(global, { TextDecoder, TextEncoder });

// Stream APIs — needed by Next.js request/response handling
Object.assign(global, { ReadableStream, TransformStream, WritableStream });

// MessageChannel — needed by some Next.js internals
Object.assign(global, { MessageChannel });

// Expose Node.js 18+ built-in fetch APIs to global scope
// Next.js API routes need Request, Response, Headers on global
// Node.js 18+ has these natively — we just expose them here
const nodeFetch = globalThis.fetch;
const nodeRequest = globalThis.Request;
const nodeResponse = globalThis.Response;
const nodeHeaders = globalThis.Headers;

if (nodeRequest) {
    Object.assign(global, {
        fetch: nodeFetch,
        Request: nodeRequest,
        Response: nodeResponse,
        Headers: nodeHeaders,
    });
}