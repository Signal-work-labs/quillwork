#!/bin/sh
set -eu

disable_or_wait() {
    echo "$1"
    [ "$one_shot" = false ] || exit 1
    exec sleep 2147483647
}
one_shot=false
[ "${1:-}" != "--once" ] || one_shot=true

if [ -z "${R2_BUCKET:-}" ] || [ -z "${RCLONE_CONFIG_R2_ACCESS_KEY_ID:-}" ] ||
   [ -z "${RCLONE_CONFIG_R2_SECRET_ACCESS_KEY:-}" ] || [ -z "${RCLONE_CONFIG_R2_ENDPOINT:-}" ]; then
    disable_or_wait "offsite backups DISABLED: configure all four R2 settings"
fi

case "${R2_BACKUP_MODE:-legacy}" in
    legacy)
        echo "offsite backup uses legacy storage without client-side encryption"
        dest="r2:$R2_BUCKET/quillwork"
        ;;
    encrypted)
        if [ -z "${RCLONE_CONFIG_QUILLBACKUP_PASSWORD:-}" ] ||
           [ -z "${RCLONE_CONFIG_QUILLBACKUP_PASSWORD2:-}" ]; then
            disable_or_wait "encrypted offsite backups DISABLED: both encryption secrets are required"
        fi
        # Never downgrade to plaintext when encrypted mode is selected.
        dest=quillbackup:
        ;;
    *)
        disable_or_wait "offsite backups DISABLED: unsupported R2_BACKUP_MODE"
        ;;
esac

sync_backup() {
    rclone copy /backups "$dest" --include "*.dump" || return
    rclone delete "$dest" --include "*.dump" --min-age 30d || return
}

if [ "${1:-}" = "--once" ]; then
    sync_backup
    exit
fi

while true; do
    if sync_backup; then
        echo "$(date -u +%FT%TZ) encrypted offsite backup complete"
    else
        echo "$(date -u +%FT%TZ) encrypted offsite backup FAILED"
    fi
    sleep 21600
done
