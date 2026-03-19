/**
 * Helper to ensure paginated results have a snake_case meta object.
 */
export function formatPaginatedResponse(paginator: any) {
  const json = paginator.toJSON ? paginator.toJSON() : paginator
  const rawMeta = json.meta || paginator.meta || {}

  const meta = {
    total: rawMeta.total ?? rawMeta.total_count ?? 0,
    per_page: rawMeta.perPage ?? rawMeta.per_page ?? 15,
    current_page: rawMeta.currentPage ?? rawMeta.current_page ?? 1,
    last_page: rawMeta.lastPage ?? rawMeta.last_page ?? 1,
    first_page: rawMeta.firstPage ?? rawMeta.first_page ?? 1,
    first_page_url: rawMeta.firstPageUrl ?? rawMeta.first_page_url ?? "",
    last_page_url: rawMeta.lastPageUrl ?? rawMeta.last_page_url ?? "",
    next_page_url: rawMeta.nextPageUrl ?? rawMeta.next_page_url ?? null,
    previous_page_url: rawMeta.previousPageUrl ?? rawMeta.previous_page_url ?? null,
  }

  return {
    data: json.data || json || [],
    meta,
  }
}
