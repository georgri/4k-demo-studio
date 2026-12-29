# 4K Demo Studio

A local visual editor and build tool for Windows 4K intros. Change a scene, step through individual frames, then see how many bytes the edit costs in the final EXE.

The included project is [**The Night River**](https://github.com/georgri/the-night-river). The editor builds the 109-second intro from [one editable project](projects/river.4k.json) and the [River engine](engine/river). The reference Windows executable is **3,876 bytes**, leaving **220 bytes** below the 4 KiB limit.

[![The Night River at night, with two trains passing over a bridge](https://raw.githubusercontent.com/georgri/the-night-river/main/night-river.png)](https://github.com/georgri/the-night-river)

[Руководство на русском](GUIDE.ru.md) · [Project data](projects/river.4k.json) · [Reference checksums](checks/river.json) · [Tool credits and licenses](THIRD_PARTY.md)

## Start the editor

Use Python 3.10 or later, a WebGL 2 browser and a host C compiler for the audio preview. The Python server uses the standard library. The editor interface is in Russian.

```sh
git clone https://github.com/georgri/4k-demo-studio.git
cd 4k-demo-studio
python3 studio.py edit river
```

On Windows use `py -3` in place of `python3`. You can also launch `4K Demo Studio.cmd` on Windows or `4K Demo Studio.command` on macOS. The editor opens a local URL on 127.0.0.1. Stop it with Ctrl+C in the terminal.

1. Click **Графика** to adjust the lamps or edit `scene.frag`. Use **Камера** and **Ключ** to set the camera position, angle and focal length.
2. Press Space to play. Use the arrow keys to step one frame at a time, or hold Shift to step ten. The timeline also shows the synthesized waveform.
3. In **Эффекты**, stack and animate optical effects. **Мини** can fold an effect into the scene shader. **Замерить** compares actual linked files. The [full](checks/optics/river.json) and [mini](checks/mini/river.json) tables give reference costs for the unmodified example.
4. Use **Синтезатор** to compare edits to the traffic, trains and impact. Open **Код** to review the underlying GLSL, C and project data.
5. Click **Сохранить** to save a copy under `workspace/`. Choose **Собрать EXE** for the executable, Crinkler report, build ZIP and measured byte budget.

**Trust boundary.** Project files can include C source overrides. Review all overrides before allowing native execution. They run with your account's permissions. The editor asks before running them, and the CLI requires `--trust-source`.

## Build and verify

To build the Win32 executable you need LLVM Clang and `llvm-dlltool`. [Crinkler 3.0b and Shader Minifier 1.6.1](THIRD_PARTY.md) are bundled. On macOS and Linux, install Wine with support for 32-bit Windows programs and Mono. On Windows, use a Visual Studio Developer Command Prompt with the Windows SDK, C runtime, LLVM and .NET Framework available.

```sh
python3 studio.py doctor
python3 studio.py check river
python3 studio.py build river --require-4k
python3 studio.py verify river
```

`build` writes `build/river/night-river.exe`, `report.html` and `result.json`. `verify` compares the executable, minified shader and PCM WAV with the recorded SHA-256 values. To also compare the actual bytes, clone the release next to this directory.

```sh
git clone https://github.com/georgri/the-night-river.git ../the-night-river
python3 studio.py verify river --against ../the-night-river/night-river.exe
```

The reference build was reproduced on Apple Silicon with LLVM 23.1.6. Other compiler versions can change the byte count. The release uses a saved [Crinkler configuration](engine/river/river.cfg). Pass `--optimize` to `build` to search for a different packing plan after editing.

To override tool locations, set `STUDIO_CLANG`, `STUDIO_LLVM_DLLTOOL`, `STUDIO_MONO`, `STUDIO_WINE` or `STUDIO_WINEPREFIX`. You can also put their names without the `STUDIO_` prefix in `tools/local.json`. This machine-specific file is ignored by Git.

## Start a project or edit tracks separately

```sh
python3 studio.py new river --title "First light" -o first-light.4k.json
python3 studio.py edit first-light.4k.json
python3 studio.py split river -o build/parts
python3 studio.py join build/parts -o build/edited.4k.json
python3 studio.py emit build/edited.4k.json -o build/sources
```

A project stores graphics, music, synth, camera and motion tracks. Panel names, ranges and labels are editable metadata. A custom slider can drive a shader or C template via a placeholder such as `{{graphics.exposure}}`.

For the lightweight tests run `python3 -m unittest discover -s tests` and `node --test tests/*.mjs`. Node.js is only needed for the JavaScript tests.
