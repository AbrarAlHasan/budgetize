import assert from "node:assert/strict";
import { test } from "node:test";

import {
  redactText,
  scrubBreadcrumb,
  scrubEvent,
  scrubTransaction,
  sentryPrivacyOptions,
} from "../../utils/sentry-privacy.ts";

const jwt = "eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJl";

test("default personal data is off", () => {
  assert.equal(sentryPrivacyOptions.sendDefaultPii, false);
});

test("tokens, emails and UPI IDs are removed from text", () => {
  const text = `id ${jwt} access ya29.a0Af_secret Bearer abc.def someone@example.com name@okhdfcbank`;
  assert.equal(
    redactText(text),
    "id [Filtered] access [Filtered] [Filtered] [Filtered] [Filtered]",
  );
});

test("console breadcrumbs lose colour codes, secrets and raw arguments", () => {
  const result = scrubBreadcrumb({
    category: "console",
    message: "\u001b[35mtoken ya29.secret\u001b[0m",
    data: { arguments: ["ya29.secret"], logger: "console" },
  });
  assert.equal(result.message, "token [Filtered]");
  assert.deepEqual(result.data, { logger: "console" });
});

test("request URLs lose their query strings", () => {
  const breadcrumb = scrubBreadcrumb({
    category: "http",
    data: { url: "https://example.test/rest?device_id=eq.1", "http.query": "device_id=eq.1" },
  });
  assert.deepEqual(breadcrumb.data, { url: "https://example.test/rest" });

  const event = scrubTransaction({
    type: "transaction",
    spans: [
      {
        op: "http.client",
        description: "PUT https://example.test/upload?upload_id=secret",
        data: { url: "https://example.test/upload?upload_id=secret" },
        span_id: "a",
        trace_id: "b",
        start_timestamp: 0,
      },
    ],
  });
  assert.equal(event.spans![0].description, "PUT https://example.test/upload");
  assert.equal(event.spans![0].data.url, "https://example.test/upload");
});

test("error events are scrubbed, including native breadcrumbs", () => {
  const event = scrubEvent({
    type: undefined,
    exception: { values: [{ value: `rejected ${jwt}` }] },
    extra: { detail: "someone@example.com" },
    breadcrumbs: [{ category: "http", data: { url: "https://example.test/a?key=1" } }],
  });
  assert.equal(event.exception!.values![0].value, "rejected [Filtered]");
  assert.equal(event.extra!.detail, "[Filtered]");
  assert.equal(event.breadcrumbs![0].data!.url, "https://example.test/a");
});
