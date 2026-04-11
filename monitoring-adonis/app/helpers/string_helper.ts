/**
 * Escapes special characters for SQL LIKE patterns.
 * Escapes %, _, and \.
 */
export function escapeLikePattern(term: string): string {
  if (!term) return ''
  return term.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_')
}
