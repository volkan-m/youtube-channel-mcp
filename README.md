# YouTube Channel MCP

A local stdio MCP server for managing one YouTube channel. Browse videos and playlists, maintain a content calendar, upload private videos, schedule releases, add thumbnails and captions, manage comments, list live broadcasts, and query channel analytics.

## Setup

Requires Node.js 22.13 or later and npm.

```bash
npm ci
npm run check
npm test
```

Enable **YouTube Data API v3** and **YouTube Analytics API** in a Google Cloud project, then create a **Desktop app** OAuth client. For local configuration, copy `.env.example` to `.env` and fill in the values below. Keep credentials out of version control.

| Variable | Purpose |
|---|---|
| `YOUTUBE_CLIENT_ID` | Google OAuth client ID |
| `YOUTUBE_CLIENT_SECRET` | Google OAuth client secret |
| `YOUTUBE_CHANNEL_ID` | Optional channel ID. Set it to restrict operations to a specific channel. |
| `YOUTUBE_MEDIA_ROOT` | Directory containing the local files the server may upload |
| `XDG_DATA_HOME` | Optional data directory. Defaults to `~/.local/share`. |

Run `npm run auth` if the variables are exported in your shell. If you use an `.env` file, run `node --env-file=.env src/auth.mjs` from the project directory. Open the Google authorization URL printed in your terminal and select the target channel. The callback listens on the loopback interface. Credentials and operation state are stored in a local SQLite database.

Add the stdio server to your MCP client using the absolute project path and the same environment variables. A typical configuration looks like this:

```json
{
  "mcpServers": {
    "youtube-channel": {
      "command": "node",
      "args": ["/absolute/path/youtube-channel-mcp/src/server.mjs"]
    }
  }
}
```

If your MCP client does not inherit exported variables, prepend `--env-file=/absolute/path/youtube-channel-mcp/.env` to the `args` array. Keep credentials in the environment file.

## Publishing workflow

1. Call `channel_overview` to verify the connected channel.
2. Add the video to the local calendar with `content_plan_save`.
3. Use `action_draft` with the `upload` action. The file path can be relative to `YOUTUBE_MEDIA_ROOT`. Set `madeForKids` explicitly.
4. Review and approve the draft in your terminal.

   ```bash
   npm run approval -- show DRAFT_ID
   npm run approval -- approve DRAFT_ID
   ```

5. Call `execute_approved` from the MCP client. The video uploads with private visibility.
6. Check processing with `video_status`. Create separate `thumbnail`, `caption`, and `playlist_add` drafts as needed.
7. For `schedule`, use an ISO 8601 timestamp with a time zone. For `publish`, choose the visibility. Each action requires terminal approval.
8. Use `analytics_report` for daily performance, traffic sources, or audience retention for a single video.

`action_draft` also supports `metadata`, `playlist_create`, `comment_reply`, and `comment_moderate`. Use `draft_list` to check operation status.

## Operational notes

- Use `npm run approval -- list` to review local operations. A failed remote write puts the draft in `needs_review`. A process that exits during a write may leave it in `running`. Check the outcome in YouTube Studio before creating a replacement draft.
- Uploads are keyed by file hash and channel ID. Repeating a successful upload returns the original video ID. An upload with no confirmed video ID needs manual review.
- This release uses standard video uploads. Resumable uploads, a background scheduler, revenue reports, and live broadcast write operations are planned. YouTube runs accepted publishing schedules.
- The terminal approval command is reserved for the channel operator. See [Security](SECURITY.md) for the trust boundary.

## Development

- [Contributing](CONTRIBUTING.md)
- [Security](SECURITY.md)
- [Changelog](CHANGELOG.md)

CI installs dependencies, checks syntax, and runs the MCP integration test on Node.js 22 and 24. The test does not require Google credentials.
