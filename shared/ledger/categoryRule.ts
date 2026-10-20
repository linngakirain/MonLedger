export function categoryForRemark(
  remark: string,
  rules: { keyword: string; category: string }[],
) {
  const text = remark.trim().toLowerCase()
  if (text.length === 0) {
    return null
  }
  let matched: { length: number; category: string } | null = null
  for (const rule of rules) {
    const keyword = rule.keyword.trim().toLowerCase()
    if (keyword.length === 0 || !text.includes(keyword)) {
      continue
    }
    if (matched == null || keyword.length > matched.length) {
      matched = { length: keyword.length, category: rule.category }
    }
  }
  return matched?.category ?? null
}
