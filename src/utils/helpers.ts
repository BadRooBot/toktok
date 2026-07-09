export function haversine(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function fareFor(distanceKm: number): number {
  const BASE_FARE = 40;
  const BASE_KM = 5;
  const PER_KM = 7;
  if (distanceKm <= BASE_KM) return BASE_FARE;
  return BASE_FARE + Math.ceil(distanceKm - BASE_KM) * PER_KM;
}

export function generateOtp(): string {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

export function isValidPhone(phone: string): boolean {
  return /^01[0-9]{9}$/.test(phone);
}

export function isValidName(name: string): boolean {
  const nameRegex = /^[\u0600-\u06FFa-zA-Z\s]+$/;
  const words = name.trim().split(/\s+/);
  return nameRegex.test(name) && words.length >= 2;
}
