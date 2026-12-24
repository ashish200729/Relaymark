import { lookup } from "node:dns";
import { BlockList, isIP, type LookupFunction } from "node:net";

// Everything that is not the open internet: this machine, private networks, and
// the addresses where cloud hosts keep their own secrets.
const privateIPv4 = new BlockList();
for (const range of [
  "0.0.0.0/8",
  "10.0.0.0/8",
  "100.64.0.0/10",
  "127.0.0.0/8",
  "169.254.0.0/16",
  "172.16.0.0/12",
  "192.0.0.0/24",
  "192.0.2.0/24",
  "192.88.99.0/24",
  "192.168.0.0/16",
  "198.18.0.0/15",
  "198.51.100.0/24",
  "203.0.113.0/24",
  "224.0.0.0/4",
  "240.0.0.0/4",
]) {
  const [address = "", prefix] = range.split("/");
  privateIPv4.addSubnet(address, Number(prefix));
}

// Only this part of IPv6 is public, apart from the ranges that wrap an IPv4
// address or are kept for documentation.
const globalIPv6 = new BlockList();
globalIPv6.addSubnet("2000::", 3, "ipv6");
const specialIPv6 = new BlockList();
specialIPv6.addSubnet("2001::", 23, "ipv6");
specialIPv6.addSubnet("2001:db8::", 32, "ipv6");
specialIPv6.addSubnet("2002::", 16, "ipv6");
specialIPv6.addSubnet("3fff::", 20, "ipv6");

export function isPublicAddress(address: string): boolean {
  if (!address.includes(":")) return !privateIPv4.check(address);
  return globalIPv6.check(address, "ipv6") && !specialIPv6.check(address, "ipv6");
}

export const PRIVATE_ADDRESS = "EPRIVATEADDRESS";

export type IsAllowed = (address: string) => boolean;

const refuse = (host: string) => Object.assign(new Error(`${host} leads to a private address`), { code: PRIVATE_ADDRESS });

// Node looks up names only. An address that is already a number is connected to
// as it is, so it has to be checked before that.
export function refusePrivateNumber(url: string, isAllowed: IsAllowed): Error | undefined {
  const host = new URL(url).hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) && !isAllowed(host)) return refuse(host);
}

// Finds where a name leads, and refuses anything that is not public. The
// connection uses the very answer that was checked, so a name cannot lead
// somewhere else a moment later.
export const createLookup =
  (isAllowed: IsAllowed): LookupFunction =>
  (hostname, options, callback) => {
    lookup(hostname, { ...options, all: true }, (error, addresses) => {
      if (error) return callback(error, []);
      if (!addresses.every(({ address }) => isAllowed(address))) return callback(refuse(hostname), []);
      const [first] = addresses;
      if (options.all || !first) callback(null, addresses);
      else callback(null, first.address, first.family);
    });
  };
