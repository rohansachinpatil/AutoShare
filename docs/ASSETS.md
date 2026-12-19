# AutoShare assets

## Pune map and distances

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), from [Geofabrik’s Western Zone extract](https://download.geofabrik.de/asia/india/western-zone.html) dated 18 December 2026. AutoShare distributes these derived datasets under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/).

- [pune.json](../public/pune.json) contains simplified road and river lines.
- [routes.json](../public/routes.json) contains route previews for all 552 directions between the 24 [Pune stops](../shared/places.js).
- [km.json](../shared/km.json) contains estimated distances in kilometres, measured before simplifying the route lines.

Routes account for road type, some access limits and one-way streets. Turn restrictions, temporary closures and traffic are omitted. Use the map for trip previews only.

### Refresh the data

Download `western-zone-latest.osm.pbf` from Geofabrik. From the repo root with Node installed and a Python 3.11+ virtual environment active, run the following after changing the stops or updating the extract.

```sh
python -m pip install osmium==4.4.0 shapely==2.2.0
python scripts/update-map.py path/to/western-zone-latest.osm.pbf
```

The [script](../scripts/update-map.py) regenerates all three files. The app uses the checked-in data, so deployment needs no Python setup.

## Fonts

Vite self-hosts [Urbanist](https://github.com/coreyhu/Urbanist) and [Inter](https://github.com/rsms/inter) from the npm packages `@fontsource-variable/urbanist` and `@fontsource-variable/inter`. Both packages include the SIL Open Font License 1.1.

## Images

Both WebP assets were generated with built-in ImageGen using the prompts below.

### [public/auto.webp](../public/auto.webp) · 768 × 512 · transparent

```text
Use case: product-mockup. Asset type: transparent cutout for a premium ride booking web app's vehicle catalog. A single modern but authentic Mumbai Indian auto rickshaw, its front facing LEFT. Mostly exact side profile with a very slight front three-quarter angle so a sliver of the front windshield and headlamp face are visible. Level camera at mid-vehicle height, long lens, no exaggerated foreshortening. The iconic compact, rounded three-wheeled Indian taxi silhouette with a bright taxi yellow canvas canopy and matching yellow upper cowl, satin jet-black lower body and front fender, open passenger doorway with a neat dark bench seat, black tires with polished silver rims, chrome trim, realistic lights. Photorealistic high-end automotive studio catalog shot, large diffused light and crisp edge reflections so the black body is legible on either black or white. Full vehicle centered, all edges and wheels inside frame, fill the landscape frame tightly. Genuine transparent background extending through openings, no floor, no cast shadow, no scenery, no people, no text, no brands, no numbers, no watermark. One vehicle only.
```

### [public/alex.webp](../public/alex.webp) · 256 × 256 · sample avatar

```text
Use case: photorealistic-natural
Asset: square headshot for a ride sharing app user's small circular profile photo.
A warm realistic photographic head and shoulders portrait of a handsome young Indian man, short slightly wavy tousled dark hair, short neatly trimmed dark beard, relaxed subtle smile, charcoal grey crew neck tee. Looking into the lens. Warm natural softly lit skin tones and crisp detail like a professional team headshot. Isolate against absolutely flat solid vibrant acid chartreuse yellow-lime #C7FF2C background, no texture no shadows. Head takes up 74 percent of image height, centered, leave a little space at the top for hair. Simple square edge to edge photograph. No border or lettering, no shapes or overlays.
```
