# Contributing

Use Node.js 22.13 or later.

```bash
npm ci
npm run check
npm test
```

When reporting a bug, include your Node.js version, MCP client, tool name, and steps to reproduce it. Remove OAuth credentials, session logs, and private channel data.

When adding a YouTube write operation, verify target channel validation, the local approval flow, and retry behavior. Use a test channel for live verification. CI tests do not require a Google account.
