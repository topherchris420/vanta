# The black hole's gas

The disk of the Event Horizon Archive is simulated by
[Effekseer](https://github.com/effekseer/Effekseer) (MIT), and its light is bent
by `lib/blackHole/hole.js`. This directory writes the two effects.

| In `public/effekseer/` | What it is | From |
| --- | --- | --- |
| `gas.efkefc` | The disk: filaments, clouds, dark lanes and hot knots, each on the orbit of its own radius | `Author.cs` |
| `flare.efkefc` | A write: a clump falls in from the rim and lights the inner edge | `Author.cs` |
| `plasma.png` | The strip of turbulence both are made of | `plasmaTexture.cjs` |
| `effekseer.min.js`, `effekseer.wasm`, `LICENSE.txt` | The WebGL runtime, unmodified | [EffekseerForWebGL 1.80.8](https://github.com/effekseer/EffekseerForWebGL/releases) |

## Changing an effect

The `.efkefc` files open in the Effekseer editor (1.80), and what it saves plays
as it is. The effects are seen from straight above, on a disk that lies in the
editor's XY plane. Colour is a message to the shader: red is glowing gas, green
is extra heat, blue is cold dust in the way.

Sizes and speeds come from `lib/blackHole/disk.json`, which the shader reads too.
After changing it, or `Author.cs`, write both effects again. You need the .NET 9
SDK and a checkout of Effekseer, whose editor core does the saving:

```sh
git clone --depth 1 https://github.com/effekseer/Effekseer ../Effekseer
node scripts/effekseer/plasmaTexture.cjs
dotnet run -c Release --project scripts/effekseer/author.csproj \
  -p:EffekseerRoot="$(realpath ../Effekseer)" -- lib/blackHole/disk.json public/effekseer
```

This overwrites anything saved from the editor. Then run
`scripts/captureVisualEdition.cjs`, so the stills match.
