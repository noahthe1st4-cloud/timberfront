# Swap in Sketchfab models

Sketchfab only allows downloads when you are logged in, so the game ships with its own models. To use one from Sketchfab:

1. Log in and find a model marked **Downloadable**. Check its licence. *CC Attribution* means you must credit the artist, so add them to `CREDITS.md`.
2. Download it as **GLB** and put the file in this folder. For Quest, pick models under about 10,000 triangles.
3. Name it in `models.json`:

```json
{
  "rifle":   { "file": "rifle.glb",  "size": 0.9, "rotation": [0, 90, 0], "position": [0, 0.05, -0.2] },
  "helmet0": { "file": "helmet.glb", "size": 0.42 },
  "vest1":   { "file": "vest.glb",   "size": 0.55, "rotation": [0, 180, 0] }
}
```

- `helmet0` and `vest0` are the gorillas'. `helmet1` and `vest1` are the capuchins'.
- `size` is the longest side in metres.
- `rotation` is in degrees and `position` is in metres. The rifle's barrel should point along -Z, with the hand grip at 0, 0, 0.

Models that fit the style, all CC Attribution when checked in December 2026:

- [M1 Helmet by Melvin Stubbe](https://sketchfab.com/3d-models/6d7929b10c994db0b6b39e35b379bfbd)
- [Tactical Plate Carrier Vest by Exactly](https://sketchfab.com/3d-models/3b51e6329dbb4b0aa14e43f12eb6c42a)
- [SS2 Assault Rifle by Michael Karel](https://sketchfab.com/3d-models/72c7dc9c9e9d4a3e8f2305f2e98fb037)
