# Crop Health Analysis

[Open CropScope](https://crop-health-analysis-inky.vercel.app)

**CropScope** compares vegetation greenness around 55 district centres in Andhra Pradesh and Telangana. Select a state, region, district and two dates to see the change in mean NDVI from Sentinel-2 imagery. Download a text report for field review or a CSV file with both observations for spreadsheet analysis.

## Reading a comparison

The map shows the sampling centres. Each request covers a 0.4° × 0.4° box around one centre. It can include water, settlements and non-crop vegetation. The catalogue is a set of reference points and does not represent official district boundaries.

- **NDVI** is (near-infrared − red) / (near-infrared + red), using Sentinel-2 L2A bands B08 and B04. The result ranges from −1 to +1.
- **Change** is the later mean minus the earlier mean. A drop of 0.10 to less than 0.30 is labelled moderate. A drop of 0.30 or more is labelled large. These are descriptive thresholds for this app.
- **Relative decline** divides the decrease by the initial value. Increases display zero decline. Baselines below 0.10 are excluded because ratios become unstable. The percentage measures change in an index, not the percentage of crops lost.

Sentinel-2 analysis searches up to seven days either side of each date. Overlapping windows split at their midpoint and the later window ends by the current UTC day. Copernicus Data Space Sentinel Hub uses UTC days and least-cloudy mosaicking with a 40% scene cloud threshold. The pixel mask keeps valid vegetation, bare ground and water classes. Usable pixels can differ between windows. A change may reflect harvest, rain or varying coverage. Verify suspected damage in the field.

### Fallback and location

If Copernicus Data Space Sentinel Hub fails for either window, both observations come from [NASA MODIS MOD13Q1 via ORNL DAAC](https://modis.ornl.gov/data/modis_webservice.html). This uses a smaller sample around the centre, approximately 4 km across. The algorithm selects distinct 16-day composites near the requested dates (within 32 days). It excludes invalid NDVI and fill values but does not filter the MODIS pixel quality flags. The actual period, source and sample size are part of each report.

**Use my location** is optional. The app requests browser permission on click and checks proximity on the device. It sends only coordinates rounded to two decimal places to the authenticated reverse-geocode function, which asks Google Maps for a district and state. Confirm the suggested centre before comparing. The analysis request contains a district name and dates, never GPS coordinates. You can always select manually. Opening the satellite map shares only the selected centre with Google Maps.

## Field-level disaster assessment

The signed-in dashboard also offers **My crop field / disaster**. Use optional precise browser GPS to centre the map, enter coordinates manually, or import a closed, single-ring GeoJSON polygon. Click 3–40 corners in order, undo or clear as needed. The map uses attributed OpenStreetMap street data, not cadastral or satellite imagery; confirm the actual boundary using known coordinates or the optional external satellite-map link. Field geometry is checked both in-browser and on the authenticated backend, limited to the India geographic extent, 0.25–2,000 ha and a bounding extent up to 8 km per side. Device GPS is not sent as a separate record; interactive map tile requests disclose the displayed area to OpenStreetMap. Selected polygon coordinates are sent to the authenticated field backend and CDSE only when the user submits analysis; the application does not intentionally persist them.

Select the crop, observed disaster, growth stage and dates (2018 onwards, strictly before < disaster < after). Both satellite windows are separated by the event day, which is excluded; each is clipped to ±7 days of its selected date. CDSE Statistical API requests use the selected polygon and approximately 10 m pixels, excluding cloud, shadow, snow and no-data pixels. The UI reports period means, approximate valid-pixel coverage (at least nine clear samples and about 50% of the expected polygon samples), absolute and relative NDVI changes, and a downloadable field report. Field mode deliberately **never** falls back to coarse NASA MODIS; if CDSE is unconfigured, imagery is unavailable, or data coverage is too low, it reports an error rather than a fabricated field NDVI. District mode and its NASA fallback are unchanged.

The recovery checklist uses the reported crop, growth stage, disaster type and (when available) NDVI change. It cites ICAR-CRIDA and Telangana university agromet guidance, offers conditional field inspection and moisture-management steps, and links to current district bulletins. NDVI cannot diagnose damage, determine recovery, quantify yield loss or prescribe treatment. Exact irrigation, replanting, fertilizers and pesticides depend on field observations, soil, crop stage, local weather and extension advice.

The Vercel build includes a dedicated authenticated `/api/field-analysis` Node function. Its source is `server/field-analysis.ts`; `npm run build:field-api` bundles it into the checked-in `api/field-analysis.mjs` to avoid runtime TypeScript module resolution problems. The production build regenerates this artifact. It verifies the existing Supabase session using the already configured public URL and publishable key. For Vercel field analysis, configure the two CDSE credentials as **server-only** Vercel environment variables (never use a VITE_ prefix), then redeploy that project. Existing district analysis and Google Maps still use the original Lovable backend. Standalone Supabase hosting can set `VITE_FIELD_BACKEND=supabase` and deploy the updated analyze edge function instead. Development uses the Supabase route by default.

## Run locally

Use Node.js 24 and npm. The sign-in page shows a setup notice when Supabase settings are missing.

```sh
npm ci
cp .env.example .env.local
npm run dev
```

1. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in .env.local for your Supabase project. Restart Vite after changing them. Never put provider secrets or service-role credentials in VITE_ variables.
2. For a standalone installation, enable email magic links and Google sign-in in Supabase Auth and allow your local and production redirect URLs, including the trailing slash. The default local URL is http://localhost:8080/. For a Lovable-managed Google provider, set VITE_LOVABLE_ORIGIN to the trusted project origin and add the exact production redirect URL to the project’s authentication settings. Leave this variable blank for standalone Supabase Google OAuth.
3. Create an OAuth client in your [Copernicus Data Space account](https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Overview/Authentication.html). In the backend’s Edge Function secrets (Lovable Cloud or your own Supabase project), set `CDSE_CLIENT_ID` and `CDSE_CLIENT_SECRET`. Do not reuse commercial Sentinel Hub credentials, put these values in frontend variables, or commit them. The function uses the CDSE token and Statistical API endpoints together. If credentials are missing/invalid, the free quota is exhausted, or either observation fails, both observations come from the NASA ORNL DAAC API. The optional reverse-geocode function requires a linked Lovable Google Maps Platform connection with GOOGLE_MAPS_API_KEY and LOVABLE_API_KEY available server-side.
4. To deploy the backend to your own project, sign in with the Supabase CLI and run the commands below. No application database tables are required. The function checks the signed-in user with Supabase Auth and resolves district bounds or validates user-selected field geometry server-side.

```sh
supabase link --project-ref YOUR_PROJECT_REF
supabase functions deploy analyze
supabase functions deploy reverse-geocode
```

For static hosting, use the dist folder produced by npm run build and rewrite SPA routes such as /auth to /index.html. Set frontend environment variables before building. Copernicus Data Space has [free-tier request and processing-unit limits](https://documentation.dataspace.copernicus.eu/Quotas.html). No paid subscription is needed for usage within those limits. Managed Maps requests use workspace run credits.

## Checks

```sh
npm run typecheck
npm run lint
npm test
npm run build
npm audit
deno check --node-modules-dir=none --no-lock supabase/functions/{analyze,reverse-geocode}/index.ts
```

Vitest runs the dashboard and function tests with simulated sessions and satellite responses. Before production rollout, configure the CDSE secrets in a test backend, deploy only the analyze function there, sign in, select a district and two historical dates at least 15 days apart, and confirm that both observations show the Copernicus Data Space source. Repeat with CDSE secrets absent in the test backend to verify that both observations use NASA MODIS. Compare displayed values against the downloaded report. To roll back production, redeploy the preceding analyze function revision; do not change Google Maps or authentication settings. Changing a date should remove the previous report.

## Project layout

- [Dashboard](src/pages/Index.tsx) and [sign-in](src/pages/Auth.tsx)
- [Results and chart](src/components/ResultsPanel.tsx) and [report formatting](src/lib/analysis.ts)
- [District catalogue](supabase/functions/_shared/districts.ts) and [time windows](supabase/functions/_shared/analysis.ts)
- [Supabase analysis function](supabase/functions/analyze/index.ts) and [tests](src/test)
- [Design rules](DESIGN.md)

## References

[Sentinel Hub Statistical API](https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Statistical.html) · [Sentinel-2 L2A](https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/S2L2A.html) · [Supabase function authentication](https://supabase.com/docs/guides/functions/auth-headers) · [Google sign-in setup](https://supabase.com/docs/guides/auth/social-login/auth-google)

Sign-in cover photograph from [Unsplash](https://unsplash.com/photos/5yGfRoGv6m8). It illustrates rice terraces and is independent of the observations.

### Sentinel-1 flood screening (independent of NDVI)

In field disaster mode, select Flood / waterlogging, enter the boundary and before/event/after dates, and click **Compare Sentinel-1 radar**. The same CDSE OAuth credentials are used on the server. The API searches the two dated windows for the same spacecraft, orbit direction and 175-orbit repeat track, then requests terrain-corrected IW VV/VH linear power within the polygon. Acquisition dates and IDs are reported. Linear mean power is converted to decibels; differences are not NDVI, water-covered area, crop loss, or proof of flood damage. A 90% estimated usable radar sample coverage and at least 9 samples are required; shadow and invalid samples are excluded. Nominal sample spacing does not imply independent pixel resolution. SAR can observe through clouds, but smooth water may darken while inundated vegetation can brighten, and other surface changes can produce similar signals.

Historical test reference: NRSC/ISRO mapped inundation on 1 September 2024 (map 2024/FL/TS/03/01092024): https://ndem.nrsc.gov.in/documents/Disaster_Document/2024/TS/tsflood50dsc01092024_0600hrs/tsflood50dsc01092024_0600hrs_map.pdf . IMD reported extreme rainfall beginning 31 August. The map is regional, preliminary and lacks field-level ground verification. Use actual surveyed crop boundaries and independent verified labels for a formal accuracy evaluation; do not label arbitrary sample polygons as damaged farms.
