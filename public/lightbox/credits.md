# Lightbox assets

The Three.js stage samples the wood and mineral textures from the original walnut table image. The frame, bowl and built-in table objects are modelled in code. The original image was generated with the built-in OpenAI image generator using this prompt.

> A single high-end documentary PHOTO for a real sand animation film, portrait 9:16. A perfectly overhead locked-off camera looks straight down at a working artist's rectangular sand art LIGHTBOX sitting on a very dark distressed charcoal oak worktable in a dim studio at night. Precise orthographic composition, parallel frame edges, no tilt or perspective. The lit portrait rectangular frosted glass aperture itself spans 86 percent of the photo width, 71 percent of its height, centered exactly in the photo. It is BLANK warm ivory glowing softly from underneath, completely plain with no drawing or objects on the glass. Surround it with a slim beautifully worn solid deep walnut wood tray rim with fine bevelled inside lip, mitred corners, a few scuffs and little spills of real tiny brown sand grains in the corners along the lip. Warm pale light grazes the grain of the wood. At very top left on table outside the box, a single shallow dark ceramic bowl filled with raw fine brown sand cropped by the top edge, loose spills of sand dust glittering on tabletop. At top right, a small slanted worn soft bristle artist brush, cropped. Only a sprinkling of scattered grains at foot of frame on bare dark wood. Everything stays clear of the glowing rectangle. Restrained cinematic colour, dark shadows, subtle halation, fine tactile wood and sand detail, natural imperfections, real product photography, beautiful warm side lighting raking from upper left. No text, no hands or people, no logos, no UI, no cables, no fairy lights, no props on glass.

## Local photo analysis

- [U²-Net](https://github.com/xuebinqin/U-2-Net) by Qin et al. detects the main subject. The bundled [U²-NetP ONNX weights](https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx) from rembg are unmodified. [Apache 2.0 license](models/U2NET-LICENSE.txt). SHA-256 `309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8`.
- [TEED](https://github.com/xavysp/TEED) by Soria et al. detects contours. The bundled [ONNX conversion](https://huggingface.co/Shaboomi/teed-onnx/tree/21b62020eba372c54ef1d9c07f9a3eb8adc364ab) is unmodified. [MIT license](models/TEED-LICENSE.txt). SHA-256 `b81f5787d21a6021a3608f9db2e0bbb5d8c1df0ed0938abd9522128f3dba1f98`.

## Scenes

Each setting is lit by a real photographed room. The light probes and backplates are CC0 from [Poly Haven](https://polyhaven.com) and are used without changes except for resizing. The backplates are Poly Haven's tonemapped JPGs scaled to 4096 × 2048, and the light probes are the 1K HDR files.

| Setting | Room (HDRI) | Desk wood |
| --- | --- | --- |
| Morning sun | [Photo Studio Loft Hall](https://polyhaven.com/a/photo_studio_loft_hall) by Sergej Majboroda | [Oak Veneer 01](https://polyhaven.com/a/oak_veneer_01) by Jenelle van Heerden |
| Rainy window | [Artist Workshop](https://polyhaven.com/a/artist_workshop) by Oliksiy Yakovlyev | [Wood Planks Grey](https://polyhaven.com/a/wood_planks_grey) by Rob Tuytel |
| Lamplight | [Fireplace](https://polyhaven.com/a/fireplace) by Greg Zaal | [Wood Table 001](https://polyhaven.com/a/wood_table_001) by Dimitrios Savva and Rico Cilliers |

The desk textures are the 2K colour, OpenGL normal and roughness maps, re-encoded as JPEG.
