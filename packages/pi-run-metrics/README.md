# pi-run-metrics

Display current run metrics.

## Installation

Requires Pi `1.10.0` or a compatible later release.

From the repository root, install pi-run-metrics globally:

```bash
npm ci
npm run build
npm run install:pi-run-metrics
```

## Configuration

To customize the format and placement of run metrics, edit `~/.pi/agent/pi-run-metrics.jsonc`.

See [pi-run-metrics.example.jsonc](./pi-run-metrics.example.jsonc) for an example configuration.

Run `/reload` or restart Pi to apply your changes.

## License

Licensed under the [MIT License](LICENSE) by Titouan Réthoré.
