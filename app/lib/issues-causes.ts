export const ISSUE_CAUSES = ["Rate limit", "Sign-in expired", "Content filter", "Invalid JSON", "Quota", "Other"] as const;
export type IssueCause = (typeof ISSUE_CAUSES)[number];

export function issueCause(error: unknown, blocked = false, usageLimit = false): IssueCause {
  const text = typeof error === "string" ? error : "";
  if (blocked || /content[- _]filter|content policy|safety (?:filter|block|stop)|blocked (?:by|for)|responsible ai/i.test(text)) return "Content filter";
  if (/sign[- ]?in|log[- ]?in|auth(?:entication|orization)? (?:failed|required|expired)|(?:session|token) expired|not authenticated|\b401\b/i.test(text)) return "Sign-in expired";
  if (/\b429\b|rate[- _]limit|too many requests|\b(?:5|7)[- ](?:hour|day) limit|weekly limit/i.test(text)) return "Rate limit";
  if (/quota|usage limit|limit reached|resource.exhausted/i.test(text) || usageLimit) return "Quota";
  if (/invalid json|valid json|json[_ ]decode|no json|json (?:object|parse|syntax)|parse (?:error|failed)|malformed json|unexpected token/i.test(text)) return "Invalid JSON";
  return "Other";
}

// Publish fixed diagnostic phrases only. Even one line of a raw error can contain page text.
export function shortIssueError(cause: IssueCause, error: unknown): string {
  const text = typeof error === "string" ? error : "";
  if (cause === "Rate limit") return /\b429\b/.test(text) ? "HTTP 429: Too many requests." : "The provider rate limit applied.";
  if (cause === "Sign-in expired") return /\b401\b/.test(text) ? "HTTP 401: Sign-in required." : "The provider sign-in expired or failed.";
  if (cause === "Content filter") return "The content filter blocked the try.";
  if (cause === "Invalid JSON") return /no json object/i.test(text) ? "No JSON object in the reply." : "The reply did not pass the JSON check.";
  if (cause === "Quota") return "The provider usage quota applied.";
  if (/\btimed out\b|\btimeout\b/i.test(text)) return "The try timed out.";
  if (/\binterrupted\b/i.test(text)) return "The call stopped before it ended.";
  return text ? "The record has no safe error text to show." : "The record has no error text.";
}
