# Security policy

Please report security issues privately to the repository maintainers rather than opening a public issue.

Knowex handles local documents and optional model credentials. Contributions must preserve context isolation, keep Node integration disabled in renderer windows, validate IPC input, avoid logging secrets or document images, and never make background uploads. A model request may include only regions the user explicitly submits.
