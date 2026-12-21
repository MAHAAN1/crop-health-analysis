import { STATES, districts, type District } from "../../supabase/functions/_shared/districts";
import { Satellite } from "lucide-react";

const x = (lon: number) => 38 + (lon - 77) * 49;
const y = (lat: number) => 25 + (20 - lat) * 51;

export default function Coverage({ selected }: { selected?: District }) {
  return (
    <figure className="rounded-2xl bg-foreground text-white px-5 py-6 sm:px-8">
      <div className="flex items-center justify-between text-xs font-semibold tracking-widest uppercase">
        <span>Sampling centres</span><Satellite className="size-5 text-[#D3F285]" />
      </div>
      <svg viewBox="0 0 424 408" className="mx-auto max-h-[40vh] w-full my-4" role="img"
        aria-label={selected ? selected.name + " sampling centre highlighted" : districts.length + " district sampling centres"}>
        <g fill="#bdd1c8" fontSize="12">
          {[77,79,81,83].map(lon => (
            <g key={lon}>
              <path d={`M${x(lon)} 20V390`} stroke="currentColor" strokeOpacity=".13" />
              <text x={x(lon)} y="405" textAnchor="middle">{lon}°E</text>
            </g>
          ))}
          {[14,16,18,20].map(lat => (
            <g key={lat}>
              <path d={`M32 ${y(lat)}H420`} stroke="currentColor" strokeOpacity=".13" />
              <text x="0" y={y(lat)+4}>{lat}°N</text>
            </g>
          ))}
        </g>
        {STATES.map((state, i) => state.regions.flatMap(region => region.districts.map(d => (
          <g key={d.name} transform={`translate(${x(d.lon)} ${y(d.lat)})`} opacity={!selected || selected === d ? 1 : .55}>
            <title>{d.name}</title>
            {i === 0 ? <circle r="5" fill="#D3F285" /> :
              <rect x="-4" y="-4" width="8" height="8" fill="#81D6CC" transform="rotate(45)" />}
          </g>
        ))))}
        {selected && <rect x={x(selected.lon - .2)} y={y(selected.lat + .2)} width="19.6" height="20.4"
          fill="none" stroke="white" strokeWidth="2" />}
      </svg>
      <figcaption>
        <div className="flex gap-x-5 gap-y-2 flex-wrap text-sm">
          <span><span className="text-[#D3F285] mr-1">●</span> Andhra Pradesh</span>
          <span><span className="text-[#81D6CC] mr-1">◆</span> Telangana</span>
        </div>
        <p className="mt-4 border-t border-white/20 pt-4 text-sm text-white/85">
          {selected ? `${selected.name} · ${selected.lat.toFixed(3)}°N, ${selected.lon.toFixed(3)}°E`
            : `${districts.length} locations · Each sample covers 0.4° × 0.4° around a district centre.`}
        </p>
      </figcaption>
    </figure>
  );
}
