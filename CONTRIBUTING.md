# Contributing to Font Studio

Thank you for helping improve Font Studio!

## Development Setup

1. Fork and clone the repository.
2. Install dependencies: `npm install`
3. Start the dev server: `npm run dev`
4. Run checks before opening a pull request:
   - `npx tsc --noEmit`
   - `npm run lint`
   - `npm run verify:fonts`
   - `npm run build`

## Guidelines

- Keep all functionality 100% client-side with zero backend or paid API dependencies.
- Use font units (y-up, baseline at `y = 0`) for all glyph geometry and metrics.
- Only add open-source dependencies compatible with the MIT license.
