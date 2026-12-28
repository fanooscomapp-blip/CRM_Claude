// Behind Cloudflare every request reaches this server from one of Cloudflare's own addresses, and the visitor's
// address comes in the CF-Connecting-IP header. That header is believed only when the request really came from
// Cloudflare (its published ranges: cloudflare.com/ips), so nobody reaching the server directly can pretend to be
// someone else. Without Cloudflare in front nothing changes.
import net from 'node:net';

const RANGES = [
  '173.245.48.0/20', '103.21.244.0/22', '103.22.200.0/22', '103.31.4.0/22', '141.101.64.0/18', '108.162.192.0/18',
  '190.93.240.0/20', '188.114.96.0/20', '197.234.240.0/22', '198.41.128.0/17', '162.158.0.0/15', '104.16.0.0/13',
  '104.24.0.0/14', '172.64.0.0/13', '131.0.72.0/22',
  '2400:cb00::/32', '2606:4700::/32', '2803:f800::/32', '2405:b500::/32', '2405:8100::/32', '2a06:98c0::/29', '2c0f:f248::/32',
];
const cloudflare = new net.BlockList();
for (const r of RANGES) { const [addr, bits] = r.split('/'); cloudflare.addSubnet(addr, Number(bits), addr.includes(':') ? 'ipv6' : 'ipv4'); }

const plain = (ip) => String(ip || '').replace(/^::ffff:/, '');
export const fromCloudflare = (ip) => { const a = plain(ip); const kind = net.isIP(a); return kind ? cloudflare.check(a, kind === 6 ? 'ipv6' : 'ipv4') : false; };

export function realIp(req, _res, next) {
  const given = String(req.headers['cf-connecting-ip'] || '').trim();
  if (given && net.isIP(given) && fromCloudflare(req.ip)) Object.defineProperty(req, 'ip', { value: given, configurable: true });
  next();
}
