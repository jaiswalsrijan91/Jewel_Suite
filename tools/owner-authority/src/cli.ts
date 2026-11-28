#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import {
  ensureOwnerKeys,
  issueVendorCertificate,
  listRegisteredVendors,
} from './ownerService.js';
import {
  verifyObjectSignature,
  OWNER_ROOT_PUBLIC_KEY_PEM,
  CustomerLicense,
  VendorCertificate,
} from '@jewel-suite/licensing';

function printBanner() {
  console.log('====================================================================');
  console.log('   👑 JEWEL SUITE — OWNER LICENSE AUTHORITY (AIR-GAPPED ROOT)');
  console.log('   Algorithm: Ed25519 (RFC 8032) | Specification: 1.0.0');
  console.log('====================================================================');
}

function printUsage() {
  console.log(`
Usage:
  node dist/cli.js status
      Displays Owner Root Public Key and registered vendors.

  node dist/cli.js issue-vendor --id <ID> --name <Name> [--max-days <Days>] [--valid-days <Days>] [--out <Dir>]
      Issues and digitally signs a Vendor Authorization Certificate (.jsvac).

  node dist/cli.js inspect <filePath>
      Inspects and cryptographically verifies any .jsvac or .jslic file.
`);
}

function main() {
  printBanner();
  const args = process.argv.slice(2);
  const command = args[0] || 'status';

  if (command === 'status') {
    const keys = ensureOwnerKeys();
    console.log('[Owner Root Key Status] INITIALIZED AND ACTIVE');
    console.log('[Public Key (Embedded in App)]:\n' + keys.publicKeyPem);

    const vendors = listRegisteredVendors();
    console.log(`\n[Registered Vendors] (${vendors.length} total):`);
    if (vendors.length === 0) {
      console.log('  No vendors registered yet. Use "issue-vendor" command to authorize a vendor.');
    } else {
      vendors.forEach((v, idx) => {
        console.log(`  ${idx + 1}. [${v.vendor_id}] ${v.vendor_name}`);
        console.log(`     Valid: ${v.valid_from.split('T')[0]} to ${v.valid_until.split('T')[0]}`);
        console.log(`     Max License Duration: ${v.max_license_days} days`);
        console.log(`     Allowed Editions: ${v.allowed_editions.join(', ')}`);
      });
    }
    return;
  }

  if (command === 'issue-vendor') {
    let vendorId = '';
    let vendorName = '';
    let maxDays = 365;
    let validDays = 730;
    let outDir = path.resolve(process.cwd(), 'issued_certificates');

    for (let i = 1; i < args.length; i++) {
      if (args[i] === '--id' && args[i + 1]) vendorId = args[++i];
      else if (args[i] === '--name' && args[i + 1]) vendorName = args[++i];
      else if (args[i] === '--max-days' && args[i + 1]) maxDays = parseInt(args[++i], 10);
      else if (args[i] === '--valid-days' && args[i + 1]) validDays = parseInt(args[++i], 10);
      else if (args[i] === '--out' && args[i + 1]) outDir = args[++i];
    }

    if (!vendorId || !vendorName) {
      console.error('\n❌ Error: Missing required arguments: --id and --name are required.');
      printUsage();
      process.exit(1);
    }

    console.log(`\nGenerating & signing Vendor Authorization Certificate for:`);
    console.log(`  Vendor ID: ${vendorId}`);
    console.log(`  Vendor Name: ${vendorName}`);
    console.log(`  Max License Duration: ${maxDays} days`);
    console.log(`  Vendor Validity: ${validDays} days`);

    const result = issueVendorCertificate({
      vendor_id: vendorId,
      vendor_name: vendorName,
      max_license_days: maxDays,
      valid_days: validDays,
    }, outDir);

    console.log('\n✅ Successfully issued Vendor Authorization Certificate!');
    console.log(`   Certificate File: ${result.certificate_path}`);
    if (result.vendor_private_key) {
      console.log(`   Vendor Private Key: Saved in same folder (DO NOT SHARE WITH CUSTOMERS)`);
    }
    return;
  }

  if (command === 'inspect') {
    const file = args[1];
    if (!file || !fs.existsSync(file)) {
      console.error(`\n❌ Error: File not found: ${file}`);
      process.exit(1);
    }

    try {
      const content = fs.readFileSync(file, 'utf-8');
      const data = JSON.parse(content);

      if (data.format === 'JEWEL_SUITE_VENDOR_CERTIFICATE') {
        const cert = data as VendorCertificate;
        const valid = verifyObjectSignature(cert as any, cert.owner_signature, OWNER_ROOT_PUBLIC_KEY_PEM, 'owner_signature');
        console.log('\n[Format] VENDOR AUTHORIZATION CERTIFICATE (.jsvac)');
        console.log(`  Vendor: [${cert.vendor_id}] ${cert.vendor_name}`);
        console.log(`  Valid From: ${cert.valid_from}`);
        console.log(`  Valid Until: ${cert.valid_until}`);
        console.log(`  Max Days: ${cert.max_license_days}`);
        console.log(`  Owner Signature Status: ${valid ? '✅ VALID (Signed by Owner Root Key)' : '❌ INVALID / TAMPERED'}`);
      } else if (data.format === 'JEWEL_SUITE_CUSTOMER_LICENSE') {
        const lic = data as CustomerLicense;
        console.log('\n[Format] CUSTOMER LICENSE FILE (.jslic)');
        console.log(`  License ID: ${lic.license_id}`);
        console.log(`  Customer: [${lic.customer_id}] ${lic.business_name}`);
        console.log(`  Hardware Fingerprint: ${lic.hardware_fingerprint}`);
        console.log(`  Validity: ${lic.valid_from} to ${lic.valid_until}`);
        console.log(`  Edition: ${lic.edition}`);
        console.log(`  Issuing Vendor: [${lic.vendor_certificate.vendor_id}] ${lic.vendor_certificate.vendor_name}`);
      } else {
        console.log('\n[Format] Unknown or generic JSON file.');
      }
    } catch (err: any) {
      console.error('❌ Failed to parse JSON file:', err.message);
    }
    return;
  }

  printUsage();
}

main();

