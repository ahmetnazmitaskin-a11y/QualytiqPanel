/*
 * Hız sınırı anahtarı için IP ağı (bağımlılıksız; node testinde doğrudan çalışır). IPv6'da tek bağlantıya genellikle bütün bir /64
 * blok verilir; adres başına sayım bu bloktaki sayısız adresle aşılabilirdi. IPv6 adresi ilk 64 bitine indirilir, IPv4 olduğu gibi kalır.
 */

/** IPv4 → aynen; IPv4 eşlemeli IPv6 (::ffff:1.2.3.4) → IPv4; IPv6 → ilk dört blok ("2001:db8:1:2::/64"). Tanınmayan değer aynen döner. */
export function networkKey(ip: string): string {
  const value = ip.trim().toLowerCase().replace(/^\[|\]$/g, "").split("%")[0];
  if (!value.includes(":")) return value;
  const mapped = value.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (mapped) return mapped[1];
  const [head, tail, extra] = value.split("::");
  if (extra !== undefined) return value;
  const left = head ? head.split(":") : [];
  const right = tail !== undefined && tail ? tail.split(":") : [];
  const missing = 8 - left.length - right.length;
  if (tail === undefined ? left.length !== 8 : missing < 1) return value;
  const groups = [...left, ...Array(tail === undefined ? 0 : missing).fill("0"), ...right];
  if (groups.some((group) => !/^[0-9a-f]{1,4}$/.test(group))) return value;
  return `${groups.slice(0, 4).map((group) => group.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}
