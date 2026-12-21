import { useState } from "react";
import { LocateFixed, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { nearestCentre } from "@/lib/location";

type Centre = NonNullable<ReturnType<typeof nearestCentre>>;
type Suggestion = { centre: Centre; description: string };

export default function Locate({ onChoose }: { onChoose: (centre: Centre) => void }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null);

  async function locate() {
    if (busy) return;
    setMessage("");
    setSuggestion(null);
    if (!navigator.geolocation) return setMessage("Location unavailable. Choose a district below.");
    setBusy(true);
    try {
      const { coords } = await new Promise<GeolocationPosition>((resolve, reject) =>
        navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 12000, maximumAge: 60000 }));
      const { latitude, longitude } = coords;
      const centre = nearestCentre(latitude, longitude);
      if (!centre || !Number.isFinite(centre.distance)) {
        setMessage("No supported centre nearby. Choose a district below.");
        return;
      }
      const { data, error } = await supabase.functions.invoke("reverse-geocode", {
        body: { lat: +latitude.toFixed(2), lon: +longitude.toFixed(2) },
      });
      if (error?.context?.status === 422) {
        const details = await error.context.json?.().catch(() => null);
        if (details?.error?.includes("outside AP")) {
          setMessage("Outside Andhra Pradesh and Telangana. Choose a district manually.");
          return;
        }
        setSuggestion({ centre, description: "Google Maps could not verify your district. Approximate match from this device." });
        return;
      }
      const matched = !error && data?.area && data?.state;
      const nearby = matched ? nearestCentre(latitude, longitude, data.state) : centre;
      if (!nearby) {
        setMessage("No centre nearby in this state. Choose a district below.");
        return;
      }
      setSuggestion({ centre: nearby, description: matched
        ? "Google Maps · " + data.area + ", " + data.state
        : "Google Maps unavailable. Approximate match from this device." });
    } catch (error) {
      setMessage((error as GeolocationPositionError)?.code === 1
        ? "Location access denied. Choose a district below." : "Location unavailable. Try again or choose a district below.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="rounded-xl bg-[#eff5e8] p-4">
    <Button type="button" size="sm" variant="outline" disabled={busy} onClick={locate} aria-describedby="location-privacy" className="h-11 bg-white">
      {busy ? <Loader2 className="animate-spin" /> : <LocateFixed />}{busy ? "Finding centre…" : "Use my location"}
    </Button>
    <p id="location-privacy" className="mt-2 text-xs leading-relaxed text-muted-foreground">Optional. Sends coordinates rounded to 0.01° to Google Maps for a district lookup. CropScope does not save your GPS position.</p>
    <div role="status" className="text-sm">
      {message && <p className="mt-3">{message}</p>}
      {suggestion && <div className="mt-3 space-y-2">
        <p>{suggestion.description}</p>
        <p>Nearest centre · {suggestion.centre.district.name}, {suggestion.centre.distance.toFixed(1)} km away</p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={() => { onChoose(suggestion.centre); setSuggestion(null); }}>Use this centre</Button>
          <Button type="button" variant="ghost" onClick={() => setSuggestion(null)}>Dismiss</Button>
        </div>
      </div>}
    </div>
  </div>;
}
