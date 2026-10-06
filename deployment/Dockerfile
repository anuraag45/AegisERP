# AegisERP Release Candidate Container Blueprint
# Based on secure Linux PowerShell Core base image
FROM mcr.microsoft.com/powershell:latest

# Create non-root system group and user for secure sandbox boundary
RUN groupadd -g 10001 aegisgroup && \
    useradd -u 10001 -g aegisgroup -m -s /bin/bash aegisuser

# Set workspace target
WORKDIR /app

# Copy application assets with explicit non-root ownership settings
COPY --chown=aegisuser:aegisgroup server.ps1 /app/server.ps1
COPY --chown=aegisuser:aegisgroup public /app/public
COPY --chown=aegisuser:aegisgroup database /app/database
COPY --chown=aegisuser:aegisgroup npgsql_lib /app/npgsql_lib

# Set executable read permissions for files, and write permissions for the database mount points
RUN chmod -R 755 /app && \
    chmod -R 775 /app/database

# Switch execution bounds to non-privileged operator
USER aegisuser

# Bind default port and host headers
ENV AEGIS_PORT=8080
ENV AEGIS_BIND_HOST=+

# Expose internal loop socket
EXPOSE 8080

# Execute server initialization through non-interactive shell profile bypass
ENTRYPOINT ["pwsh", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "./server.ps1"]
