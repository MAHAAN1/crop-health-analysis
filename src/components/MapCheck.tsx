import { useState } from "react";
import { ExternalLink, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import type { District } from "../../supabase/functions/_shared/districts";

export default function MapCheck({ district }: { district: District }) {
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  async function check() {
    setBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke("reverse-geocode", {
        body: { lat: +district.lat.toFixed(2), lon: +district.lon.toFixed(2) },
      });
      setLabel(!error && data?.area && data?.state
        ? "Google Maps · " + data.area + ", " + data.state
        : "Google Maps could not verify this centre. You can still open its satellite view.");
    } catch {
      setLabel("Lookup unavailable. You can still open the satellite view.");
    } finally {
      setBusy(false);
    }
  }
  return <div className="space-y-2">
    <div className="flex flex-wrap gap-2">
      <Button onClick={check} disabled={busy || !!label} variant="outline" className="grow h-11">
        <MapPin /> {busy ? "Checking…" : "Check centre with Google"}
      </Button>
      <Button asChild className="grow h-11" variant="outline">
        <a target="_blank" rel="noopener noreferrer" href={`https://www.google.com/maps/@?api=1&map_action=map&center=${district.lat},${district.lon}&zoom=12&basemap=satellite`}>
          Satellite view <ExternalLink />
        </a>
      </Button>
    </div>
    <p className="text-sm text-muted-foreground" role="status">{label || "These links use the selected centre, never your GPS position."}</p>
  </div>;
}
