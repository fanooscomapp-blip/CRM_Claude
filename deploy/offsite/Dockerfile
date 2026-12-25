# The off-server backup container: PostgreSQL's own dump tools (same version as the database)
# plus rclone for S3-compatible storage. See offsite.sh.
FROM postgres:16-alpine
RUN apk add --no-cache bash coreutils rclone openssl tar gzip tzdata
COPY offsite.sh /usr/local/bin/offsite.sh
RUN chmod +x /usr/local/bin/offsite.sh
ENTRYPOINT ["/usr/local/bin/offsite.sh"]
CMD ["daemon"]
