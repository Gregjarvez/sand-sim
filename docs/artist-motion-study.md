# Drawing with the sand already on the glass

An artist can change the mark while the same hand stays over the glass. Watch the first point of contact, the change in the falling stream or displaced edge, and the last few centimetres before the next stroke. Look at what survives on the tray as well as what moves.

These observations come from stepping through short passages of the linked videos. The timings below locate examples. Pressure, blade angle, width, rhythm and speed in Sand Studio are authored equivalents. The footage does not measure those quantities. The distinction between pouring and moving grains already on the surface also appears in [SandCanvas, CHI 2011, pp. 2–3](https://www.comp.nus.edu.sg/~lowkl/publications/sandcanvas_chi2011.pdf#page=3), whose authors reviewed 30 videos.

## What to watch

| Passage | Visible action | Robot interpretation |
| --- | --- | --- |
| [Karin Ito, 1:15–1:30](https://www.youtube.com/watch?v=D8WEWfBpQU4&t=75s) | A high stream makes a scattered patch. Close to the glass, separate releases leave distinct dark piles. | **Beads** opens the fine nozzle in groups of three accents, closing between drops while travelling. A tap leaves one pile. |
| [Ito, 1:58–2:01](https://www.youtube.com/watch?v=D8WEWfBpQU4&t=118s) and [2:38–2:48](https://www.youtube.com/watch?v=D8WEWfBpQU4&t=158s) | A low pinch traces a short fine line. Later the fist rises as it moves and sand continues to fall. The far end disperses. | Use a steady fine pour for a mast. **Cast** opens a wide diffuser while accelerating and fading the flow. Its streaks follow the throw. The robot still uses its fixed dispensing height. |
| [Ito, 3:00–3:10](https://www.youtube.com/watch?v=D8WEWfBpQU4&t=180s) and [4:38–4:41](https://www.youtube.com/watch?v=D8WEWfBpQU4&t=278s) | Short accents punctuate longer curls. A quick succession of fingertip pulls opens separate, uneven strands of hair. | **Pluck** settles into the sand and accelerates away to a point. **Fan** varies the reach and spacing of individual pulls. A rake would hold all three tracks at fixed spacing. |
| [Kseniya Simonova, 4:56–4:58](https://www.youtube.com/watch?v=wESbU205ehc&t=296s) | The open hand turns around the subject. A bright channel and a narrow dark rim appear together. The centre stays dark. | **Curl** rotates the blade along the tangent, offsetting its edge to bank sand to one side. Reverse travel to change sides. |
| [London Shipping Week, 1:04–1:09](https://www.youtube.com/watch?v=9n0P6imn_80&t=64s) | Broad horizontal strokes give way to broken pulls under a ship. | **Ripples** alternates short transverse strokes along a guide. In The Breaker, individual flicks run back along the trough. |
| [London Shipping Week, 2:25–2:33](https://www.youtube.com/watch?v=9n0P6imn_80&t=145s) | Both hands work outwards in scallops. A little ship survives while its surroundings change. | The Breaker routes the two blade passes around the boat. The single arm takes turns. **Frond** borrows the alternating rhythm for paired leaves. |

## Watch the edge of the light

The middle of [Simonova’s performance](https://www.youtube.com/watch?v=wESbU205ehc) can look almost empty. The dark boundary tells much of the story. Watch an area that the artist leaves alone, then follow the sand that gathers at the moving edge.

| Passage | What changes on the glass | How to try it in the studio |
| --- | --- | --- |
| [0:14–0:23](https://www.youtube.com/watch?v=wESbU205ehc&t=14s) | After a dissolve, overlapping sweeps shape a luminous opening. A broad shadow above, a tight dark line and loose marks on the left survive. Small dark releases appear separately in the middle. | Lay a graded ground with wide, overlapping throws. Turn **Gather** through it. Keep the substantial shadow where the main figure belongs, then drop in separate accents. |
| [1:04–1:26](https://www.youtube.com/watch?v=wESbU205ehc&t=64s) | Small cuts bring light back through the subject. Bright points appear out in the dark bank too. | **Night Watch** opens both eyes, spares the pupils and cuts stars into the bank. Dots take one press. Pointed stars need a succession of tapering pulls. |
| [2:07–2:13](https://www.youtube.com/watch?v=wESbU205ehc&t=127s) | A small oval opens inside the flowers while the fox survives lower down. An edge starts to read as a face. | A second opening gets its own sweep. Hold a shared feature in the same position across fitted images so the planner can work around it. |
| [3:37–3:49](https://www.youtube.com/watch?v=wESbU205ehc&t=217s) and [4:45–5:05](https://www.youtube.com/watch?v=wESbU205ehc&t=285s) | A bright curl replaces the flowers and fox. Later, the hand turns through a thick shadow to reveal a head and body. Traces of the outer frame remain. | The brush brings a bank back across old light. A tilted blade rolls through that material again. The exposed glass and the dark rim come from one movement. |
| [7:15–7:45](https://www.youtube.com/watch?v=wESbU205ehc&t=435s) | The left eye is already in place when a sweep changes the whole right side and leaves an uneven bank at the edge. | With **Auto**, the planner compares the previous and next fitted images, measures sand on the tray and tries to carry loose sand into the next shadow. It can park a surplus at the edge. |

The film includes edits, so it cannot establish a mass balance or a target percentage. A dark crescent on clear glass can take a single opening and closing of the stream. Its bright counterpart takes one widening, turning blade stroke through a prepared ground. Small stars can accompany either. An open sky, a silhouette on white and a face in a pool of light call for different amounts of pouring.

## Measure the balance

Run `node --experimental-strip-types docs/motion-study.mjs --performance`. The script replays each drawing on the planar solver. It measures time between the first and last contact samples of each stroke on the natural gesture clock. Travel, rack changes, holds and stationary taps contribute no time. Deposits from taps still count. Each shaping sample is checked for a change in grain count.

| Drawing | Pouring | Shaping | Share spent shaping | Grains taken off the glass |
| --- | ---: | ---: | ---: | ---: |
| The Breaker | 18.65 s | 7.94 s | 29.9% | 0 |
| Still Water | 15.71 s | 6.57 s | 29.5% | 0 |
| Night Watch | 12.50 s | 28.28 s | 69.3% | 0 |

In **Night Watch** the owl uses 1,578,906 grains. The brush closes the eyes and the blade reshapes the breast into the cat. The crescent, ears, tail and other details bring another 197,109 grains onto that same pane.

Counting grains alone can hide a poor transition. The round trip in [the Gather tests](../tests/gather.test.mjs) tracks individual grains as one of two figures disappears into the surrounding bank and returns. It checks that the other figure stays in the same place and that fresh deposits cannot substitute for returning grains. The [sound tests](../tests/foley.test.mjs) compare a fingertip moving through the new ridge with the same movement over clear glass. Audio uses a coarse estimate of the pile to keep preview and export responsive.

To test a picture independently of the camera, pass a single 680 × 462 RGBA frame to the script. For example, this command resizes the whole picture to the test grid. Use an already fitted picture to reproduce a studio crop.

```sh
ffmpeg -v error -i picture.png -vf scale=680:462 -frames:v 1 -pix_fmt rgba -f rawvideo - | \
  node --experimental-strip-types docs/motion-study.mjs --image
```

On the same frame of the flowers inside the bright opening, the earlier Classic storyboard planner deposited 2,159,251 grains and took 1,029,302 back off. With a 90-second scene and 110% contrast, the revised planner deposited 1,560,850 grains, removed none and spent 80.7% of moving contact shaping. A frame grabbed mid-performance also includes the hand and its shadow. The planner reads those as part of the picture. For a film of the flowers alone, start with a drawing of the flowers in the light.

## Which tools earn their place?

For **The Breaker** the machine takes the wide diffuser, fine nozzle, sweep blade and ceramic stylus in that order. The diffuser lays a broken ground, the nozzle draws both foam and fine rigging, the blade turns the crest, and the stylus pulls out highlights. The grains stay on the same tray throughout, with no suction or reset. Each tool change has a different job.

Keep the brush for soft redistribution. Keep the rake for parallel scoring, the micro nozzle for narrow deposits, the clump chute for aggregates and suction for actually taking sand away. The burnisher is the first candidate for consolidation. At equal radii, pressure and path its simulated footprint matches the stylus. Its default width and visible prop differ. The ten sockets stay in place so saved performances still replay.

## Repeat the comparison

Run `node --experimental-strip-types docs/motion-study.mjs` from the repository root. The comparison replays the same turning path over identical seeded beds. It looks at the middle 70% of the bend to exclude the end piles. For each pixel where coverage increased it sums the increase, in equivalent grains, by side of the centreline. This measures local deposition in the planar solver. It does not count individual journeys or predict real hardware performance.

| Pass | Inside gain | Outside gain | Grains removed |
| --- | ---: | ---: | ---: |
| Stylus or burnisher | 8,544 | 12,556 | 0 |
| Blade turned +0.65 rad | 2,643 | 15,508 | 0 |
| Blade turned −0.65 rad | 13,600 | 4,840 | 0 |
| Suction | 0 | 0 | 26,800 |

The rehearsal fixes the blade axis analytically around a circular arc to isolate angle. **Curl** uses the measured path tangent so it also works on a freehand stroke. The script also compares the two round tools’ input to the 3D solver. Add `--score` to emit the two blade passes as a drawing.
