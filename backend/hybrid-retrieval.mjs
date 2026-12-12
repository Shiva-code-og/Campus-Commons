export function hybridRank(candidates, similarity = {}, { threshold = .48, limit = 7 } = {}) {
  const key = row => row.kind + ':' + row.id
  const score = row => {
    const value = similarity?.[key(row)]
    return typeof value === 'number' && Number.isFinite(value) && value <= 1 ? value : 0
  }
  const tie = (left, right) => key(left).localeCompare(key(right))
  const lexical = candidates.filter(row => Number(row.rank) > 0)
    .sort((left, right) => Number(right.rank) - Number(left.rank) || tie(left, right))
  const vectors = candidates.filter(row => score(row) > threshold)
    .sort((left, right) => score(right) - score(left) || tie(left, right))
  const fused = new Map()
  for (const ranking of [lexical, vectors]) {
    ranking.forEach((row, position) => fused.set(key(row), (fused.get(key(row)) || 0) + 1 / (60 + position + 1)))
  }
  return candidates.filter(row => fused.has(key(row)))
    .sort((left, right) => fused.get(key(right)) - fused.get(key(left)) || tie(left, right))
    .slice(0, limit)
}

export function citedAnswer(value, sourceCount) {
  if (typeof value !== 'string' || !value.trim() || value.length > 3200) return ''
  const paragraphs = value.trim().split(/\n\s*\n/)
  return paragraphs.every(paragraph => {
    const references = [...paragraph.matchAll(/\[(\d+)\]/g)]
    return references.length && references.every(([, ref]) => Number(ref) >= 1 && Number(ref) <= sourceCount)
  }) ? value.trim() : ''
}
