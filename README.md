# Crop Health Analysis

**CropScope** compares vegetation greenness around 55 district centres in Andhra Pradesh and Telangana. Select a state, region, district and two dates to see the change in mean NDVI from Sentinel-2 imagery. Download a text report with the measurement windows, values and interpretation.

## Reading a comparison

The map shows the sampling centres. Each request covers a 0.4° × 0.4° box around one centre. It can include water, settlements and non-crop vegetation. The catalogue is a set of reference points and does not represent official district boundaries.

- **NDVI** is (near-infrared − red) / (near-infrared + red), using Sentinel-2 L2A bands B08 and B04. The result ranges from −1 to +1.
- **Change** is the later mean minus the earlier mean. A drop of 0.10 to less than 0.30 is labelled moderate. A drop of 0.30 or more is labelled large. These are descriptive thresholds for this app.
- **Relative decline** divides the decrease by the initial value. Increases display zero decline. Baselines at or below 0.05 are excluded because ratios become unstable. The percentage measures change in an index, not the percentage of crops lost.

The analysis searches up to seven days either side of each date. Overlapping windows split at their midpoint and the later window ends by the current day in India. Sentinel Hub uses UTC days and least-cloudy mosaicking with a 40% scene cloud threshold. The pixel mask keeps valid vegetation, bare ground and water classes. Usable pixels can differ between windows. A change may reflect harvest, rain or varying coverage. Verify suspected damage in the field.

## Run locally

Use Node.js 24 and npm. The app opens with a coverage plot and a setup notice when Supabase settings are missing.

```sh
npm ci
cp .env.example .env.local
npm run dev
```

1. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in .env.local for your Supabase project. Restart Vite after changing them. Never put provider secrets or service-role credentials in VITE_ variables.
2. For a standalone installation, enable Google sign-in in Supabase Auth and allow your local and production redirect URLs, including the trailing slash. The default local URL is http://localhost:8080/. Lovable preview and lovable.app hosts retain the Lovable OAuth integration.
3. In Supabase Edge Function secrets, set SH_CLIENT_ID and SH_CLIENT_SECRET for a Sentinel Hub OAuth client with Statistical API access. The legacy SENTINEL_HUB_API_KEY fallback accepts a short-lived bearer token. Use OAuth for long-running installations.
4. To deploy the backend to your own project, sign in with the Supabase CLI and run the commands below. No application database tables are required. The function checks the signed-in user with Supabase Auth and resolves the district bounds server-side.

```sh
supabase link --project-ref YOUR_PROJECT_REF
supabase functions deploy analyze
```

For static hosting, use the dist folder produced by npm run build and rewrite SPA routes such as /auth to /index.html. Set frontend environment variables before building. An active Sentinel Hub account is required for real comparisons. Requests may consume processing units.

## Checks

```sh
npm run typecheck
npm run lint
npm test
npm run build
npm audit
deno check supabase/functions/analyze/index.ts
```

Vitest runs the dashboard and function tests with simulated sessions and satellite responses. For a live check after deployment, sign in, select a district and two historical dates at least 15 days apart, then compare the displayed values against the downloaded report. Changing a date should remove the previous report.

## Project layout

- [Dashboard](src/pages/Index.tsx) and [sign-in](src/pages/Auth.tsx)
- [Results and chart](src/components/ResultsPanel.tsx) and [report formatting](src/lib/analysis.ts)
- [District catalogue](supabase/functions/_shared/districts.ts) and [time windows](supabase/functions/_shared/dates.ts)
- [Supabase analysis function](supabase/functions/analyze/index.ts) and [tests](src/test)
- [Design rules](DESIGN.md)

## References

[Sentinel Hub Statistical API](https://docs.sentinel-hub.com/api/latest/api/statistical/) · [Sentinel-2 L2A](https://docs.sentinel-hub.com/api/latest/data/sentinel-2-l2a/) · [Supabase function authentication](https://supabase.com/docs/guides/functions/auth-headers) · [Google sign-in setup](https://supabase.com/docs/guides/auth/social-login/auth-google)
