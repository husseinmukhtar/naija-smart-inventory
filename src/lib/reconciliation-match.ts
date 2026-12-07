export function uniqueReferenceCandidate<T extends { reference: string }>(
  reference: string | null | undefined,
  candidates: T[],
): T | null {
  if (!reference?.trim()) return null;
  const matches = candidates.filter(
    (candidate) => candidate.reference.trim().toUpperCase() === reference.trim().toUpperCase(),
  );
  return matches.length === 1 ? matches[0] : null;
}
