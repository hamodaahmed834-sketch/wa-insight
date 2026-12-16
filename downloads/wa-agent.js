// wa-agent — MODEL TEMPORARILY WITHDRAWN (2026-12-16).
// The previous trained agent files were removed from this site.
// This file keeps the page working: it loads, but it never generates a reply.
(function (global) {
  const MSG = "الإيجنت قيد التحديث — النسخة الحالية اتشالت مؤقتًا، ومفيش رد شغال دلوقتي.";
  const RESULT = { type: "عادي", tone: "هادي", confidence: 1, reply: MSG, source: "withdrawn", decided_by: "withdrawn" };
  const stub = new Proxy({ withdrawn: true, version: "withdrawn", ready: false, reply: () => RESULT, status: () => "withdrawn" }, {
    get(target, prop) {
      if (prop in target) return target[prop];
      if (prop === "then") return undefined;
      return () => RESULT;
    }
  });
  const api = {
    withdrawn: true,
    version: "withdrawn",
    load: async function () { return stub; },
    reply: function () { return RESULT; }
  };
  global.WaAgent = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
