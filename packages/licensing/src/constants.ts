/**
 * Jewel Suite Embedded Owner Authority Public Key
 * Algorithm: Ed25519 (RFC 8032)
 *
 * This public key is embedded in JewelSuite.exe and JewelSuite-Vendor-License-Generator.exe.
 * The corresponding private key is held exclusively by the software owner in an air-gapped environment.
 */
export const OWNER_ROOT_PUBLIC_KEY_PEM = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAvPvMBennd1EUGJ9ij0MBvI0+tnWttpwT8LD1Pry9TEI=
-----END PUBLIC KEY-----`.trim();

export const DEFAULT_VENDOR_MAX_DAYS = 365;
export const DEFAULT_ALLOWED_EDITIONS = ['STANDARD', 'PROFESSIONAL', 'ENTERPRISE'];

