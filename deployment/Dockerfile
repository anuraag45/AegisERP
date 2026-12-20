FROM mcr.microsoft.com/dotnet/sdk:10.0 AS powershell
RUN dotnet tool install --tool-path /opt/pwsh PowerShell --version 7.6.11
FROM mcr.microsoft.com/dotnet/runtime:10.0
COPY --from=powershell /opt/pwsh /opt/pwsh
ENV PATH="/opt/pwsh:${PATH}"
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends libgssapi-krb5-2 curl && apt-get clean
COPY install-driver.ps1 ./
RUN pwsh -NoProfile -File ./install-driver.ps1 && mkdir -p .local-demo/app_data .local-demo/backups && chown -R 10001:10001 .local-demo
COPY server.ps1 routing.ps1 operations.ps1 database-operations.ps1 001-orders.sql ./
COPY public/ ./public/
COPY deployment/start-linux.sh ./
USER 10001:10001
ENV AEGIS_BIND_HOST=+ AEGIS_STORAGE_ENGINE=postgres HOME=/tmp
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=15s --start-period=45s --retries=4 CMD ["curl","-fsS","--max-time","12","http://localhost:8080/healthz"]
ENTRYPOINT ["/bin/bash","./start-linux.sh"]
