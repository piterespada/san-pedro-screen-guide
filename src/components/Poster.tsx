/** Poster image or accessible title placeholder when the cinema and TMDb supply none. */
export function Poster({ src, title, className = "" }: { src: string; title: string; className?: string }) {
  if (!src) return <div role="img" aria-label={title} className={`flex aspect-[2/3] w-full items-center justify-center rounded-xl bg-gradient-to-br from-zinc-800 to-zinc-950 p-4 text-center text-sm font-bold text-zinc-400 ${className}`}>{title}</div>;
  return <img src={src} alt={title} loading="lazy" className={`aspect-[2/3] w-full rounded-xl object-cover ${className}`} />;
}
