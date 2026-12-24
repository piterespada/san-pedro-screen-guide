import { useState } from "react";

type Props = {
  src: string;
  fallbackSrc?: string | undefined;
  title: string;
  className?: string;
  bare?: boolean;
  eager?: boolean;
};

function PosterImage({ src, fallbackSrc, title, className = "", bare = false, eager = false }: Props) {
  const [failed, setFailed] = useState<string[]>([]);
  const candidates = [...new Set([src, fallbackSrc].filter((url): url is string => !!url && !url.includes("placehold.co")))];
  const active = candidates.find((url) => !failed.includes(url));
  const shape = bare ? "h-full w-full" : "aspect-[2/3] w-full rounded-md";
  if (!active) return (
    <div role="img" aria-label={title + " (sin póster)"} className={shape + " flex items-center justify-center bg-neutral-800 p-2 text-center text-sm font-medium text-neutral-400 " + className}>
      {title}
    </div>
  );
  return <img key={active} src={active} alt={title} loading={eager ? "eager" : "lazy"} onError={() => setFailed((old) => [...old, active])} className={shape + " object-cover " + className} />;
}

/** Retry with TMDb if the cinema's poster is broken; reset when either source changes. */
export function Poster(props: Props) {
  return <PosterImage key={props.src + "|" + (props.fallbackSrc ?? "")} {...props} />;
}
