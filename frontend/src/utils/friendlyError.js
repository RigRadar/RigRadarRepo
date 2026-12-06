// Plain-language messages chosen from the API error code. The raw error text
// is never shown, because it can be technical or confusing.
const MESSAGES = {
  INVALID_FILTER:
    "Those search or filter values are not valid. Check them and try again.",
  INVALID_PAGINATION:
    "That page of results is not available. Go back to the first page.",
  DATABASE_UNAVAILABLE:
    "Products are temporarily unavailable. Please try again in a moment.",
};

export function friendlyError(
  code,
  fallback = "Something went wrong while loading. Please try again."
) {
  return MESSAGES[code] ?? fallback;
}
