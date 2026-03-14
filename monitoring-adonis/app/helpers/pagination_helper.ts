/**
 * Helper to ensure paginated results have a snake_case meta object.
 */
export function formatPaginatedResponse(paginator: any) {
  if (!paginator || typeof paginator.toJSON !== 'function') {
    return { data: paginator?.data || paginator || [], meta: paginator?.meta || null }
  }
  const json = paginator.toJSON()

  const meta = json.meta
    ? {
        total: json.meta.total,
        per_page: json.meta.perPage,
        current_page: json.meta.currentPage,
        last_page: json.meta.lastPage,
        first_page: json.meta.firstPage,
        first_page_url: json.meta.firstPageUrl,
        last_page_url: json.meta.lastPageUrl,
        next_page_url: json.meta.nextPageUrl,
        previous_page_url: json.meta.previousPageUrl,
      }
    : null

  return {
    data: json.data || json,
    meta,
  }
}
