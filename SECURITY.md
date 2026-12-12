# Security

Store OAuth credentials in `.env` or the process environment. The local SQLite database contains a refresh token. Keep the database, media files, and Google credentials out of the repository and issue attachments.

Only the channel operator should run the local approval command. An agent with unrestricted shell access under the same operating system account can access the local approval database. Restrict its shell and filesystem access if you need to enforce operator approval.

Report vulnerabilities privately to the repository owner. Include reproduction steps, the affected version, and the impact. Omit real tokens and private channel data. If a token or OAuth secret is exposed, revoke access in your Google account and rotate the affected credentials.
