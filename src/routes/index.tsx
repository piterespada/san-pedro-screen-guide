import { createFileRoute } from "@tanstack/react-router";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { readCache, saveBoard, type Board } from "@/lib/cache";
import { scheduleDates, dayLabel, todayHN, shortDate, type Movie } from "@/lib/movies";
import { getShowtimes } from "@/lib/showtimes.functions";
import { MovieModal } from "@/components/MovieModal";

const showtimesQuery = queryOptions({ queryKey: ["showtimes"], queryFn: () => getShowtimes(), staleTime: 1000 * 60 * 60, retry: 1 });

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Cartelera SPS — Cines de San Pedro Sula hoy" },
      { name: "description", content: "Horarios de hoy en Cinemark, Cinépolis y Metrocinema en San Pedro Sula." },
      { property: "og:title", content: "Cartelera SPS" },
      { property: "og:description", content: "Todas las películas de hoy en San Pedro Sula en un solo lugar." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Index,
});


function Index(){
 const {data:fresh,isFetching,isError,refetch}=useQuery(showtimesQuery);
 const [data,setData]=useState<Board|null>(null);
 useEffect(()=>{const c=readCache();if(c)setData(d=>d??c)},[]);
 useEffect(()=>{if(fresh)setData(saveBoard(fresh))},[fresh]);
 const [tab,setTab]=useState<"cartelera"|"preventas">("cartelera");
 const [day,setDay]=useState(""); const [pre,setPre]=useState(""); const [q,setQ]=useState("");
 const [index,setIndex]=useState(0); const [sel,setSel]=useState<Movie|null>(null);
 const [fav,setFav]=useState<string[]>([]);
 const today=todayHN(), dates=scheduleDates(today), all=data?.movies??[];
 const future=[...new Set(all.filter(m=>m.presale).flatMap(m=>m.showtimes.map(s=>s.date)).filter(d=>d>dates[dates.length-1]!))].sort();
 const days=tab==="cartelera"?dates:future;
 const chosen=tab==="cartelera"?day:pre;
 const date=days.includes(chosen)?chosen:days[0];
 const movies=all.filter(m=>m.showtimes.some(s=>s.date===date)&&(tab==="cartelera"||m.presale)&&m.title.toLowerCase().includes(q.toLowerCase()));
 const active=movies.length?index%movies.length:0, movie=movies[active];
 const move=(n:number)=>{if(movies.length)setIndex((active+n+movies.length)%movies.length)};
 return <main className="relative min-h-[520px] overflow-hidden bg-[#080808] text-white px-5 pb-24 pt-5 md:pl-24 md:pr-10 md:pb-12">
 <nav className="fixed bottom-4 left-1/2 z-30 flex -translate-x-1/2 gap-2 rounded-full border border-neutral-700 bg-neutral-950 p-2 md:absolute md:bottom-auto md:left-5 md:top-1/2 md:-translate-x-0 md:-translate-y-1/2 md:flex-col">
 {(["cartelera","preventas"] as const).map(t=><button key={t} aria-pressed={tab===t} onClick={()=>{setTab(t);setIndex(0)}} className={`rounded-xl px-3 py-3 text-xs capitalize transition-colors ${tab===t?"bg-white text-black":"text-neutral-400"}`}>{t}</button>)}</nav>
 <header className="flex flex-wrap items-center justify-between gap-3"><span className="text-xs uppercase tracking-[.25em] text-neutral-400">{tab}</span><div className="flex gap-3"><input aria-label="Buscar película" placeholder="Buscar película" value={q} onChange={e=>{setQ(e.target.value);setIndex(0)}} className="w-36 rounded border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm"/><button onClick={()=>refetch()} disabled={isFetching} aria-label="Actualizar cartelera">↻</button></div></header>
 <div key={tab} className="my-4 flex gap-2 overflow-x-auto border-b border-neutral-800 pb-3 motion-safe:animate-[cinemaEnter_.4s_ease-out]">{days.map(d=><button key={d} onClick={()=>{tab==="cartelera"?setDay(d):setPre(d);setIndex(0)}} aria-pressed={date===d} className={`min-w-16 rounded-lg px-3 py-2 text-xs capitalize transition-colors ${date===d?"bg-white text-black":"bg-neutral-900 text-neutral-400"}`}>{dayLabel(d,today)}<span className="block text-[10px]">{shortDate(d)}</span></button>)}</div>
 <style>{'@keyframes cinemaEnter{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:translateY(0)}}'}</style>
 {isError&&<p className="text-xs text-neutral-400">No se pudo actualizar la cartelera.</p>}
 {data?.status.filter(s=>!s.ok).map(s=><p key={s.cinema} className="text-xs text-neutral-400">Fuente {s.cinema} no disponible.</p>)}
 {movie?<><section className="relative flex min-h-[370px] flex-col-reverse items-center gap-3 md:flex-row">
 <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 truncate text-[clamp(60px,14vw,180px)] font-black tracking-tighter text-neutral-900">{movie.title.toUpperCase()}</div>
 <div key={movie.id} className="relative z-10 w-full motion-safe:animate-[cinemaEnter_.4s_ease-out] md:w-1/2"><p className="text-xs text-neutral-400">{active+1} / {movies.length}</p><h1 className="my-3 text-4xl font-black leading-none tracking-tighter md:text-6xl">{movie.title}</h1><p className="text-sm text-neutral-400">{[movie.year,movie.runtime?movie.runtime+" min":"",movie.certification].filter(Boolean).join(" · ")}</p><button onClick={()=>setSel(movie)} className="mt-5 font-semibold">⟶ Explorar película</button><button aria-label="Favorito" aria-pressed={fav.includes(movie.id)} onClick={()=>setFav(a=>a.includes(movie.id)?a.filter(x=>x!==movie.id):[...a,movie.id])} className="ml-5 text-2xl">{fav.includes(movie.id)?"♥":"♡"}</button></div>
 <div className="relative h-[270px] w-full md:h-[340px] md:w-1/2">{movies.map((m,n)=>{let d=(n-active+movies.length)%movies.length;if(d>movies.length/2)d-=movies.length;return <button key={m.id} aria-label={m.title} tabIndex={Math.abs(d)>1?-1:0} onClick={()=>d===0?setSel(m):setIndex(n)} className="absolute left-1/2 top-1/2 aspect-[2/3] h-[85%] overflow-hidden bg-neutral-800 shadow-2xl motion-safe:transition-[transform,opacity,filter] motion-safe:duration-700" style={{transform:`translate(-50%,-50%) translateX(${d===0?0:d<0?-48:48}%) rotate(${d===0?-2:d<0?-14:14}deg) scale(${d===0?1:.84})`,opacity:Math.abs(d)>1?0:1,zIndex:d===0?5:3,filter:d===0?"brightness(1)":"brightness(.55)",pointerEvents:Math.abs(d)>1?"none":"auto"}}>{m.poster?<img src={m.poster} alt={m.title} className="h-full w-full object-cover"/>:m.title}</button>})}</div></section>
 <div className="flex items-center justify-between"><span className="text-xs text-neutral-400">{movies.length>1?"Siguiente / "+(movies[(active+1)%movies.length]?.title??''):""}</span><div className="flex gap-6 text-2xl"><button aria-label="Anterior" onClick={()=>move(-1)}>←</button><button aria-label="Siguiente" onClick={()=>move(1)}>→</button></div></div></>:<p className="py-24 text-center text-neutral-400">{!data&&isFetching?"Cargando cartelera…":"Sin funciones disponibles para esta fecha."}</p>}
 {sel&&<MovieModal movie={sel} date={date} onClose={()=>setSel(null)}/>}
 </main>
}
