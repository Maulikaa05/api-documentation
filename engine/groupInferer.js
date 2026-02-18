/**
 * Infer API group based on final resolved path
 * This MUST run AFTER base path resolution
 * Dynamic: works for any framework/language
 */

// Common API version/prefix segments to skip
const SKIP_SEGMENTS = new Set(["api", "v1", "v2", "v3", "rest", "graphql"]);

function inferGroup(routePath) {
  if (!routePath) return "General";

  const parts = routePath.split("/").filter(Boolean);

  for (const part of parts) {
    // Skip version/api prefix segments
    if (SKIP_SEGMENTS.has(part.toLowerCase()) || /^v\d+$/.test(part)) continue;
    // Skip path parameter placeholders like {id}, :id
    if (/^[{:]/.test(part) || /[}]$/.test(part)) continue;
    // Use this segment as the group name
    return part.charAt(0).toUpperCase() + part.slice(1);
  }

  return "General";
}

module.exports = { inferGroup };
