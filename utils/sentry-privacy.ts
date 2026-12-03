/**
 * Privacy settings shared by every `Sentry.init` call.
 *
 * The first line of defence is not logging user data at all. The scrubbing here
 * catches what slips through: credentials and addresses inside messages, and
 * query strings on request URLs. It cannot recognise amounts, notes or receipt
 * text, so those must never reach a log call.
 */

import type { Breadcrumb, ErrorEvent, Event } from "@sentry/react-native";

type TransactionEvent = Event & { type: "transaction" };

const FILTERED = "[Filtered]";

const SECRET_PATTERNS: RegExp[] = [
  // JSON Web Tokens (Google ID tokens, Supabase sessions)
  /eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*/g,
  // Google access and refresh tokens
  /ya29\.[A-Za-z0-9_.-]+/g,
  /\b1\/\/[A-Za-z0-9_-]{20,}/g,
  /\bBearer\s+[A-Za-z0-9_.~+/=-]+/gi,
  // Email addresses and UPI IDs
  /[A-Za-z0-9._%+-]+@[A-Za-z][A-Za-z0-9.-]*/g,
];

export function redactText(text: string): string {
  return SECRET_PATTERNS.reduce(
    (result, pattern) => result.replace(pattern, FILTERED),
    text,
  );
}

function stripQuery(url: string): string {
  return url.replace(/[?#][^\s"']*/g, "");
}

function scrubRequestData(data: Record<string, unknown>): void {
  delete data["http.query"];
  delete data["http.fragment"];
  for (const key of ["url", "http.url", "url.full"]) {
    const value = data[key];
    if (typeof value === "string") {
      data[key] = stripQuery(value);
    }
  }
}

export function scrubBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb {
  if (typeof breadcrumb.message === "string") {
    breadcrumb.message = redactText(
      breadcrumb.message.replace(/\u001b\[[0-9;]*m/g, ""),
    );
  }
  if (breadcrumb.data) {
    if (breadcrumb.category === "console") {
      // The raw arguments repeat the message, unredacted.
      delete breadcrumb.data.arguments;
    }
    scrubRequestData(breadcrumb.data);
  }
  return breadcrumb;
}

function scrubShared(event: Event): void {
  if (event.message) {
    event.message = redactText(event.message);
  }
  for (const exception of event.exception?.values ?? []) {
    if (exception.value) {
      exception.value = redactText(exception.value);
    }
  }
  for (const [key, value] of Object.entries(event.extra ?? {})) {
    if (typeof value === "string") {
      event.extra![key] = redactText(value);
    }
  }
  // Includes breadcrumbs recorded natively, which skip `beforeBreadcrumb`.
  event.breadcrumbs?.forEach(scrubBreadcrumb);
}

export function scrubEvent(event: ErrorEvent): ErrorEvent {
  scrubShared(event);
  return event;
}

export function scrubTransaction(event: TransactionEvent): TransactionEvent {
  scrubShared(event);
  for (const span of event.spans ?? []) {
    if (span.op?.startsWith("http") && span.description) {
      span.description = stripQuery(span.description);
    }
    if (span.data) {
      scrubRequestData(span.data);
    }
  }
  const traceData = event.contexts?.trace?.data;
  if (traceData) {
    scrubRequestData(traceData);
  }
  return event;
}

export const sentryPrivacyOptions = {
  // No IP address or other default personal data.
  sendDefaultPii: false,
  beforeBreadcrumb: scrubBreadcrumb,
  beforeSend: scrubEvent,
  beforeSendTransaction: scrubTransaction,
};
