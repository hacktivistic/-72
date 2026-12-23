# Poultry Farm — Enhanced HD

Enhances the original `Poultry_Farm_Desktop_HD-v5.html` game without replacing it. All gameplay, models, UI and saves are the original ones.

- **Play:** open `dist/Poultry_Farm_Enhanced.html` in a browser (single offline file).
- **Original:** `game/original.html` (untouched source of truth).

## What the enhancement adds

- **Remastered textures** (`tools/remaster.py`): the scene and animal texture atlases are re-rendered at 2× resolution with a softer colour grade. The neon checker grass is repainted as natural two-tone grass with painted detail, and the water texture is regenerated as softer, tileable caustics. UV layouts are unchanged.
- **Rendering** (`game/enhance.js`): 16× anisotropic filtering on every scene texture, a cinematic colour grade + vignette (🎨 button), and optional bloom glow (✨ button). Both settings are saved.
- **Movement feel** (`game/enhance.js`): acceleration ramp instead of snapping to full speed, leg animation synced to walk and sprint speed, lean into turns and forward while running, and footstep dust puffs.

## Rebuild

```
python3 -m pip install pillow numpy
python3 tools/build_enhanced.py
```
