const TONES = {
  neutral: 'border-border bg-subtle text-text',
  info: 'border-info bg-info-soft text-info',
  success: 'border-success bg-success-soft text-success',
  review: 'border-review bg-review-soft text-review',
  problem: 'border-problem bg-problem-soft text-problem',
};
export type Tone = keyof typeof TONES;

/** The word says it all. The colour only helps to find it. */
export function StatusLabel({ tone, children }: { tone: Tone; children: string }) {
  return (
    <span className={`inline-block rounded-md border px-2 font-bold whitespace-nowrap ${TONES[tone]}`}>{children}</span>
  );
}
