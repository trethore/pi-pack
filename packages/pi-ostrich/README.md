# pi-ostrich

Toggle the visibility of tool calls and results in Pi's transcript view.

## Installation

Requires Pi `1.10.0` or a compatible later release.

From the repository root, install pi-ostrich globally:

```bash
npm ci
npm run build
npm run install:pi-ostrich
```

## Usage

Press `Alt+O` to hide tool calls and results. Press it again to show them.

To change the shortcut, set `pi-ostrich.toggle` in `~/.pi/agent/keybindings.json` and run `/reload`.

## License

Licensed under the [MIT License](LICENSE) by Titouan Réthoré.
