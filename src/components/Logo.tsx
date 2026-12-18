export function Logo({ name, className = '' }: { name: string; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 font-bold ${className}`}>
      <span aria-hidden className="text-2xl">🐟</span>
      <span>{name}</span>
    </span>
  )
}
