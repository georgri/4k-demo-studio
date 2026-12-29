# Build tools and credits

The example project and synthesis code come from [The Night River](https://github.com/georgri/the-night-river).

## Included tools

| File | Project | License bundled here |
| --- | --- | --- |
| `tools/Crinkler.exe` | [Crinkler 3.0b](https://github.com/runestubbe/Crinkler) by Aske Simon Christensen and Rune L. H. Stubbe | [Crinkler and diStorm64 notices](tools/CRINKLER-LICENSE.txt) |
| `tools/shader_minifier.exe` | [Shader Minifier 1.6.1](https://github.com/laurentlb/Shader_Minifier) by Laurent Le Brun and contributors | [Apache License 2.0](tools/SHADER-MINIFIER-LICENSE.txt) |

The two executable files are distributed unchanged. The builder checks their SHA-256 values before use.

```text
86e4d861105de24a9f599a5e7319e45d052c0dc2413bbe7a08fbd71ab5fb49d8  tools/Crinkler.exe
ce20b02877e2ae841f4b3e822d4f96913d4b57c94b3df7263cee15e3627b745f  tools/shader_minifier.exe
```

## Installed separately

[Python](https://www.python.org/) serves the editor and generates project sources. [Clang and llvm-dlltool](https://llvm.org/) create x86 COFF objects and import libraries. [Wine](https://www.winehq.org/) runs the Windows linker on macOS and Linux. [Mono](https://www.mono-project.com/) runs Shader Minifier on those hosts. [Node.js](https://nodejs.org/) runs the optional JavaScript tests.
