/**
 * Helper to ensure paginated results have a snake_case meta object.
 */
export function formatPaginatedResponse(paginator: any) {
  const json = paginator.toJSON()

  if (json.meta) {
    const meta = json.meta
    json.meta = {
      total: meta.total,
      per_page: meta.perPage,
      current_page: meta.currentPage,
      last_page: meta.lastPage,
      first_page: meta.firstPage,
      first_page_url: meta.firstPageUrl,
      last_page_url: meta.lastPageUrl,
      next_page_url: meta.nextPageUrl,
      previous_page_url: meta.previousPageUrl,
    }

    // Also include them at the top level for some frontend components
    json.total = meta.total
    json.per_page = meta.perPage
    json.current_page = meta.currentPage
    json.last_page = meta.lastPage
  }

  return json
}
