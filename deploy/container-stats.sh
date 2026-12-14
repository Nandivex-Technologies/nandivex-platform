#!/bin/sh
# Lets the Control center show each container. Run once on the app server, as root:
#   sudo sh /opt/nandivex/src/deploy/container-stats.sh
# The host asks Docker every 15 seconds and hands the answer to the portal API as a file. The API gets no access to
# Docker itself (that would be root on the whole server). The same run restarts the server when the Founder or a Co-Founder asks
# in the Control center: the API only leaves a note, and this script decides. To undo:
#   sudo systemctl disable --now nandivex-container-stats.timer
set -eu

cat > /usr/local/bin/nandivex-container-stats <<'SCRIPT'
#!/bin/sh
# A restart asked for in the Control center. The request is removed first, so it can never restart the server twice,
# and one older than two minutes is dropped.
asked=$(docker exec nandivex-api-1 cat /tmp/restart-request 2>/dev/null)
if [ -n "$asked" ]; then
  docker exec nandivex-api-1 rm -f /tmp/restart-request || exit 1
  case "$asked" in *[!0-9]*) asked=0 ;; esac
  stays=$(docker ps -q | xargs -r docker inspect --format '{{.HostConfig.RestartPolicy.Name}}' | grep -cvxE 'always|unless-stopped')
  if [ $(($(date +%s) - asked)) -lt 120 ] && [ "$stays" = 0 ] && systemctl is-enabled --quiet docker; then
    logger -t nandivex "restarting the server, asked for in the Control center"
    systemctl reboot
    exit 0
  fi
  logger -t nandivex "did not restart the server: the request is old, or something would not start again"
fi
{
  docker ps -a -s --format '{"name":"{{.Names}}","state":"{{.State}}","status":"{{.Status}}","size":"{{.Size}}"}'
  # The most memory each one may take; 0 where none is set.
  docker ps -aq | xargs -r docker inspect --format '{"name":"{{.Name}}","limit":{{.HostConfig.Memory}},"restart":"{{.HostConfig.RestartPolicy.Name}}"}'
  docker stats --no-stream --format '{"name":"{{.Name}}","cpu":"{{.CPUPerc}}","memory":"{{.MemUsage}}"}'
  for folder in /opt/web/*/; do
    [ -d "$folder" ] && printf '{"folder":"%s","bytes":%s}\n' "$(basename "$folder")" "$(du -sb "$folder" | cut -f1)"
  done
# Each run writes a file of its own ($$), so two runs at once cannot take each other's away.
} | docker exec -i nandivex-api-1 sh -c 'cat > /tmp/containers.$$ && mv /tmp/containers.$$ /tmp/containers.jsonl'
SCRIPT
chmod 755 /usr/local/bin/nandivex-container-stats

cat > /etc/systemd/system/nandivex-container-stats.service <<'UNIT'
[Unit]
Description=Container usage for the NandiVex Control center
[Service]
Type=oneshot
ExecStart=/usr/local/bin/nandivex-container-stats
TimeoutStartSec=30
UNIT

cat > /etc/systemd/system/nandivex-container-stats.timer <<'UNIT'
[Unit]
Description=Container usage every 15 seconds
[Timer]
OnBootSec=30
OnUnitActiveSec=15
AccuracySec=1
[Install]
WantedBy=timers.target
UNIT

systemctl daemon-reload
systemctl enable --now nandivex-container-stats.timer
# Through systemd, which never runs it twice at the same time.
systemctl start nandivex-container-stats.service
echo "Container usage is now sent to the Control center."
