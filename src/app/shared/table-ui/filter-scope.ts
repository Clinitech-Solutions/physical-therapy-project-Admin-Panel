/** Navigation and refresh tokens do not change the applied filter scope. */
export function filterScope(filters: object): string {
  return JSON.stringify(Object.entries(filters).filter(([key,value]) =>
    !['page','historyPage','refresh','retry'].includes(key) && value !== '' && value != null && (!Array.isArray(value) || value.length)
  ).sort(([a],[b])=>a.localeCompare(b)));
}

export function lastResultPage(total:number, pageSize:number):number {
  return Math.max(1, Math.ceil(total / Math.max(1,pageSize)));
}
