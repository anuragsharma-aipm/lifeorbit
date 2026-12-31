export function Mark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden className="shrink-0">
      <ellipse cx="16" cy="16" rx="14" ry="6.2" transform="rotate(-28 16 16)" fill="none" stroke="var(--violet)" strokeWidth="1.8" />
      <circle cx="16" cy="16" r="5.6" fill="var(--primary)" />
      <circle cx="27.6" cy="8.6" r="2.5" fill="var(--wheel-gold)" />
    </svg>
  );
}
export const Logo = () => <span className="flex items-center gap-2.5"><Mark /><span className="font-display text-xl">LifeOrbit</span></span>;
