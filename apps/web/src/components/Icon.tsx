const SHAPES = {
  success: 'm5 12.5 4.5 4.5L19 7.5',
  info: 'M12 11v6M12 7v.5M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  warning: 'M12 10v4M12 17v.5M12 3.5 2.5 20h19L12 3.5Z',
  problem: 'M12 7v6M12 16.5v.5M8 3h8l5 5v8l-5 5H8l-5-5V8l5-5Z',
};

/** Always next to a word that says the same, so a screen reader skips it. */
export function Icon({ shape }: { shape: keyof typeof SHAPES }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="size-6 shrink-0 fill-none stroke-current stroke-2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={SHAPES[shape]} />
    </svg>
  );
}
