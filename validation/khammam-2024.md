# Khammam flood historical radar reference case

## Reference evidence and selection

- Event onset: 31 August 2024; peak flooding reported 1 September (IMD 2024 monsoon report, section 9.5(b)): https://mausamaudit.imd.gov.in/imd_latest/monsoonreport2024.pdf
- ISRO/NRSC map 2024/FL/TS/03/01092024, issued 2 September, mapped inundation from Sentinel-1A observation on 1 September: https://ndem.nrsc.gov.in/documents/Disaster_Document/2024/TS/tsflood50dsc01092024_0600hrs/tsflood50dsc01092024_0600hrs_map.pdf
- The official map PDF is georeferenced. This is a **regional inundation reference**, not parcel-level surveyed damage or an independent radar sensor. The map itself is preliminary and explicitly states that it has no ground verification.

To choose the testing region without inspecting the NDVI or radar result, the reference map was reprojected at ~0.0005-degree grid spacing (approximately 50 m). In the region 80.03–80.17 E, 17.30–17.40 N, we searched 8×8 display-grid cells for cyan flood-map overlap, excluding windows where more than two cells matched the normal-water blue. The selected rectangle had 35/64 cyan cells, 2/64 blue cells. This is approximate **map overlap**, not a field flooded percentage; map symbols, projection, antialiasing, map scale and rasterization affect this number.

The initial Tanagampadu 42.49 ha comparison rectangle had only 4/144 cyan reference cells and 0/144 blue cells at the same rendering resolution. It is a different regional comparison sample, not verified unaffected land.

## Reproduce

Reference rectangle (GeoJSON longitude, latitude):
```json
{"type":"Polygon","coordinates":[[[80.102,17.3425],[80.106,17.3425],[80.106,17.3465],[80.102,17.3465],[80.102,17.3425]]]}
```

Before: 2024-08-20. Event onset: 2024-08-31. After: 2024-09-01. Crop and growth stage are unknown. Choose flood/waterlogging.

The public CDSE product catalogue was queried for the rectangle's centre (80.104 E, 17.3445 N), and returned matching Sentinel-1A IW VV/VH acquisitions on 20 August and 1 September, absolute orbits 55289 and 55464. This is a 175-orbit/12-day repeat (ESA S1 mission: https://sentiwiki.copernicus.eu/web/s1-mission). Example products:

- S1A_IW_GRDH_1SDV_20240820T003107_20240820T003132_055289_06BD9B_5392_COG.SAFE
- S1A_IW_GRDH_1SDV_20240901T003107_20240901T003132_055464_06C415_8969_COG.SAFE

This is catalog availability, not measured backscatter. The live app must retrieve actual statistics and report the acquisition IDs and values.

## Reference-map extraction

Download the stated PDF, then with GDAL (nearest-neighbor so symbology is not blended):

```sh
gdalwarp -t_srs EPSG:4326 -te 80.03 17.30 80.17 17.40 -tr 0.0005 0.0005 -r near flood.pdf khammam-ref.tif
```

Count RGB display cells with R < 80, G > 210, B > 210 (cyan), and R < 80, G < 160, B > 180 (blue). Search only the map frame. Do not interpret the visual map colors as a precise geospatial classification mask.

To compute validated crop-damage accuracy, obtain independently surveyed positive/negative field polygons with dates, crop, and observed damage labels; use an independent train/calibration set and held-out evaluation. The map comparison alone is not accuracy evidence.
