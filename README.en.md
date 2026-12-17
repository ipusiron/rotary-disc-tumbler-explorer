English · [日本語](README.md)

# Rotary Disc Tumbler Explorer - How a key swings the discs until the locking bar drops

![GitHub Repo stars](https://img.shields.io/github/stars/ipusiron/rotary-disc-tumbler-explorer?style=social)
![GitHub forks](https://img.shields.io/github/forks/ipusiron/rotary-disc-tumbler-explorer?style=social)
![GitHub last commit](https://img.shields.io/github/last-commit/ipusiron/rotary-disc-tumbler-explorer)
![GitHub license](https://img.shields.io/github/license/ipusiron/rotary-disc-tumbler-explorer)
[![GitHub Pages](https://img.shields.io/badge/demo-GitHub%20Pages-blue?logo=github)](https://ipusiron.github.io/rotary-disc-tumbler-explorer/)

**Day139 - 200 Security Tools Built with Generative AI**

Rotary Disc Tumbler Explorer is a simulator of how a rotary disc tumbler lock works, shown by how a key swings its discs and how the locking bar drops.
With the right key, the nine discs swing until their cuts are in one line, the locking bar drops into the cuts, and the plug turns. Move the key in the drawing yourself to see it.
Switch “Locking bar: With | Without” to see that without the bar, a key that does not fit also turns the plug.

For now two tabs are built: “How a disc works” and “Open with a key.”
The other four tabs (Open with tools, Count key differs, Learn, Quiz) are in preparation.

## 🌐 Demo

👉 **[https://ipusiron.github.io/rotary-disc-tumbler-explorer/](https://ipusiron.github.io/rotary-disc-tumbler-explorer/)**

Locally, open [index.html](index.html) in this folder in a browser.

## ✨ Features

### How a disc works

- One disc as a solid: a thin C-shaped plate, open to the side, with two holes in its head (for the pivot rod and the tumbler spring), the cut in the outer edge of its lower arm, the wire of the tumbler spring, and its thickness. Turn it freely by dragging, by touch, or with the arrow keys; “At an angle,” “From the front,” “From the side (thickness),” and “Back to the start” set the view
- The parts of a disc: 1 cut, 2 mouth of the C, 3 face the key pushes, 4 head and pivot hole, 5 tumbler spring, 6 relief for the backup pin. Press a name to color that part in the front drawing and in the solid
- Left and right, and the depth of the key: choose a depth from 0 to 4, and a left and a right disc swing opposite ways about the pivot rod through their heads. From where they rest with no key, an uncut edge (depth 0) pushes a disc back 15°, and each step of depth 3° less
- Four discs (two left, two right) with three spacers, two pivot rods, the backup pin, and the locking bar below, as a solid: with the key that fits, the cuts line up over the bar; with the key off at one disc, the lower edge of disc 3 is over the bar

### Open with a key

- Two stacked drawings: on top, the view from the side, a section at the bar (the heads and arms of the discs, the spacers, the pivot rod, the backup pin, and the locking bar below with its two coil springs; the key is a thin strip, its thickness); below, the view from the bar side, from below with the bar taken off (the upper side of the blade is the right edge of the key and the lower side its left edge; the lower arm of each disc lies across the key, with its cut as a notch). The discs line up between the two drawings, and a press anywhere on a column of discs selects that disc
- The chosen disc seen from the front (housing, V-shaped groove below, plug, C-shaped disc swinging about its pivot rod, tumbler spring, backup pin, key cross-section, locking bar below) with a close-up at the bar. From 1024px wide it sits to the right of the stacked drawings; on narrow screens “Side & bar side | Front” switches between them
- Keys A, B, and C: key B fits, key A has the bitting for disc 5 too low, key C has it too high. Results show only after a key is tried
- Locking bar: With | Without. Without the bar, any key all the way in turns the plug
- Drag the key; “Insert key / Pull key out”; “Turn the plug / Turn back”
- Status text: how many cuts are lined up, what just happened, and one “Aha” line
- Folds: legend, key position and speed, make your own key (0, left 1 to 4, or right 1 to 4 for each of the nine places)
- Japanese and English, light and dark themes, keyboard operation, and reduced motion

## 🔬 Teaching model and limits

- A fictional lock with nine discs. Sizes and angles are teaching values, not those of a real product
- Sides of the discs from the entrance: L, R, R, L, L, R, L, L, R. Steps: 2, 0, 4, 1, 3, 2, 0, 4, 1
- Key B, left edge: 2, 0, 0, 1, 3, 0, 0, 4, 0; right edge: 0, 0, 4, 0, 0, 2, 0, 0, 1 (a larger number is a deeper cut, that is, a lower bitting)
- Each disc reads only the edge on its own side; offset = depth read − step. With no key, the depth is 5 (swung to its far end by the tumbler spring)
- Each step of the key is drawn as 3° of swing (a value for the drawings); with no key a disc is swung 15°
- The shapes of the discs and the bar follow the structure of the real parts; the sizes are those of the teaching model, not of a real product
- Dummy grooves: A for steps 0 and 1, A and C for steps 2 and 3, C for step 4
- With the locking bar, the plug turns only when all nine are lined up; without it, whenever the key is all the way in
- Product names, real keys, how to take a lock apart, and how to open a lock without its key are not covered

## 🧪 Tests

Run with Node.js 22 or later, without installing any packages.

```sh
npm test
```

The tests check the offsets of the discs (no key, keys A, B, C, and locks with one disc moved to the other side), when the plug can turn (with and without the bar), the drawings, the controls and status text, the CSP, what is saved, external links, and the published files.

With Python, Playwright, and Chromium already installed, the included script captures the local page.
It does not install browsers or packages.

```sh
python scripts/capture-screenshots.py --out assets
python scripts/capture-disc-tab.py --out assets --width 390
```

The first captures the “Open with a key” tab, the second the “How a disc works” tab.

## 🔒 Data and safety

- Saved settings: only the language and the theme go into localStorage
- No external libraries, CDNs, randomness, or network requests. A meta CSP limits scripts and styles to the same origin
- External links open in a new tab with noopener and noreferrer

## 📄 License

Released under the MIT License. See [LICENSE](LICENSE).

## 🛠️ About this tool

This tool is part of the “200 Security Tools Built with Generative AI” project.
For more about the project and the other tools, see:

🔗 [https://akademeia.info/?page_id=44607](https://akademeia.info/?page_id=44607)
