# pi-openai-settings

Manage advanced OpenAI Responses settings.

## Installation

Requires Pi `1.10.0` or a compatible later release.

From the repository root, install pi-openai-settings globally:

```bash
npm ci
npm run build
npm run install:pi-openai-settings
```

## Configuration

To set response verbosity, reasoning summaries, or the service tier, edit `~/.pi/agent/pi-openai-settings.jsonc`.

See [pi-openai-settings.example.jsonc](./pi-openai-settings.example.jsonc) for an example configuration.

Run `/reload` or restart Pi to apply your changes.

## License

Licensed under the [MIT License](LICENSE) by Titouan Réthoré.
