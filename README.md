# Stand Further Back

An interactive explanation of telephoto perspective, for anyone who has ever typed "nice Photoshop" under a photo of a giant moon.

**See it live: [john.hartnup.uk/stand-further-back](https://john.hartnup.uk/stand-further-back/)**

[![A bare tree and a small figure on a hilltop, silhouetted against an enormous moon](public/share.jpg)](https://john.hartnup.uk/stand-further-back/)

Scroll through and a camera moves around 3D scenes built to real measurements, with live 2D diagrams alongside. You can take over the camera yourself: change the distance, change the lens, and see which one makes the difference.

1. **The rule.** Distance decides how things compare. The lens only crops.
2. **The moon.** Always half a degree wide, so stand 110 times a tree's height away to match it.
3. **The mountain.** A village dwarfed by Snowdon, 17.3 km behind it.
4. **The beach.** The same crowd, roomy up close and packed from 150 metres.
5. **The shark.** The *Jaws* pull zoom, with a play button.
6. **Your shot.** Frame a hilltop tree against a giant moon, and keep the photo.

Built with Vite, TypeScript and [three.js](https://threejs.org), with no JavaScript or CSS framework.

## Run it

    npm install
    npm run dev       # local development
    npm run build     # type-check, then build to dist/
    npm run preview   # serve the production build

`dist/` is a static site with relative paths, so it works from any host or sub-folder.

## Publishing

Every push to `main` builds the site and publishes it to GitHub Pages, using [this workflow](.github/workflows/deploy.yml). Pull requests are built but not published.

If you host a copy elsewhere, change the `john.hartnup.uk` addresses in `index.html` and the paths in `public/404.html`. Change or remove the GoatCounter tag in `index.html` too, or your visitors will be counted in my stats.

## How it fits together

| File | What it does |
| --- | --- |
| `index.html` | All the words. Each `.step` is one scroll stop |
| `src/chapters.ts` | The script: camera distance and lens at each step, colours, readouts |
| `src/main.ts` | Scroll engine, controls, the final photo |
| `src/optics.ts` | The formulas behind every number on the page |
| `src/diagrams.ts` | The live 2D diagrams |
| `src/analytics.ts` | GoatCounter events: chapters reached, photo taken, finished |
| `src/scenes/` | The 3D worlds, in metres. No image or model files: everything is generated |

A chapter's `keys` in `src/chapters.ts` must match the number of `.step` elements in that chapter. The page throws an error if they don't.

## What is accurate

- The moon is drawn at its mean angular diameter, 0.518°, from every camera position.
- Snowdon is 1,085 m high and 17.3 km from the village, as it is from Portmeirion. Its ridges are approximate and the village is invented.
- No two groups on the beach are less than 6 m apart.
- Lens figures are for a full-frame (36 × 24 mm) camera.
- Changing the lens never moves the camera. Subjects are kept in place by shifting the lens, which leaves perspective untouched.

Left out: atmospheric refraction, the curve of the Earth, and the moon's small changes in distance.

## The prompt

This site was built by Claude (Opus 5.6) in Claude Code. This is the whole prompt that started it:

> The goal is to create a clear interactive browser-based explanation of perspective
> foreshortening.
>
> Let it be the kind of explainer that you scroll down through, but instead of just
> scrolling it slides in, animates, builds elements in an engaging manner.
>
> The target audience is the kind of person who has accused a photographer of
> photoshopping these kinds of shots:
>
> - enormous moon behind a tree or building (telephoto from a great distance)
> - village dwarfed by a mountain that is in fact miles away (again, telephoto from a
>   great distance) - a classic is Portmeirion dwarfed by Snowdon.
>
> We can show with 2D diagrams and simultaenous 3d (webgl) views, interactively moving the
> camera and changing the zoom.
>
> While we're at it, we can explain how a long lens can make a beach appear more crowded
> than it feels for the people there.
>
> And we can recreate the JAWS pull zoom.
>
> Close by letting the user frame their own shot of a hilltop tree silhouetted by a giant
> moon.
>
> Make the whole thing look beatiful. Pull in classy fonts.
>
> Use vite. typescript, no JS framework, CSS framework and themes if you see fit.
>
> You can use claude-in-chrome  to test and evaluate.
>
> /goal Beautiful site ready to publish.

## Licence

Released into the public domain under the [Unlicense](UNLICENSE).

The dependencies keep their own licences: three.js is MIT, and the Bodoni Moda and Barlow fonts are under the SIL Open Font License 1.1. A built copy of the site includes both.
