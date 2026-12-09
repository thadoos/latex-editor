export function hasSameOrigin(candidate: string, reference: string): boolean {
  const candidateUrl = URL.parse(candidate);
  const referenceUrl = URL.parse(reference);
  if (candidateUrl === null || referenceUrl === null) {
    return false;
  }
  return candidateUrl.protocol === referenceUrl.protocol && candidateUrl.host === referenceUrl.host;
}
