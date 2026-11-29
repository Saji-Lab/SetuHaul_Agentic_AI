// Plain (non-client) helpers so server components can call them. Exports of a "use client" module
// cannot be invoked from the server.

/** IDs the browser-tab store can generate. Anything else is a plain 404 from the server page. */
export const isGeneratedExceptionId = (id: string) => /^EX-\d+$/.test(id);
export const isGeneratedTaskId = (id: string) => /^TK-\d+$/.test(id);
