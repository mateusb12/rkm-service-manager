#!/bin/sh
set -eu

apk add --no-cache netcat-openbsd openssh-client

mkdir -p /run/rkm-tunnel
rm -f /run/rkm-tunnel/mode

if /bin/sh /usr/local/bin/rkm-postgres-ready host.docker.internal 15434; then
  printf 'systemd\n' > /run/rkm-tunnel/mode
  exec tail -f /dev/null
fi

printf 'compose\n' > /run/rkm-tunnel/mode

mkdir -p /root/.ssh
cp -a /host-ssh/. /root/.ssh/
chown -R root:root /root/.ssh
chmod 700 /root/.ssh
find /root/.ssh -type d -exec chmod 700 {} +
find /root/.ssh -type f -exec chmod 600 {} +

mkdir -p /home/mateus
ln -sfn /root/.ssh /home/mateus/.ssh

exec ssh -N \
  -F /root/.ssh/config \
  -o IdentityAgent=/run/ssh-agent \
  -o ExitOnForwardFailure=yes \
  -o ServerAliveInterval=30 \
  -o ServerAliveCountMax=3 \
  -o BatchMode=yes \
  -o ConnectTimeout=10 \
  -L "0.0.0.0:15432:127.0.0.1:15432" \
  rkm
