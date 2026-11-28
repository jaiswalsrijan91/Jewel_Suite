#!/usr/bin/env node
import path from 'node:path';
import {
  loadVendorAuthorization,
  parseDeviceRequest,
  generateCustomerLicense,
  listVendorIssuances,
} from './vendorService.js';

function printBanner() {
  console.log('====================================================================');
  console.log('   🛠️  JEWEL SUITE — VENDOR OFFLINE LICENSE GENERATOR');
  console.log('   Algorithm: Ed25519 (RFC 8032) | Specification: 1.0.0');
  console.log('====================================================================');
}

function printUsage() {
  console.log(`
Usage:
  node dist/cli.js generate \\
    --cert <vendor_auth.jsvac> \\
    --key <vendor_private.pem> \\
    --req <customer_device_request.jsreq> \\
    --customer-id <CUST-001> \\
    --business-name "Shree Jewellers" \\
    [--days 365] \\
    [--edition ENTERPRISE] \\
    [--out ./issued_licenses]

  node dist/cli.js list-issuances
      Lists all locally issued customer licenses.
`);
}

function main() {
  printBanner();
  const args = process.argv.slice(2);
  const command = args[0] || 'help';

  if (command === 'list-issuances') {
    const list = listVendorIssuances();
    console.log(`\n[Locally Issued Licenses] (${list.length} total):`);
    if (list.length === 0) {
      console.log('  No customer licenses issued yet.');
    } else {
      list.forEach((l, idx) => {
        console.log(`  ${idx + 1}. [${l.license_id}] ${l.business_name} (${l.customer_id})`);
        console.log(`     HWID: ${l.hardware_fingerprint}`);
        console.log(`     Valid: ${l.valid_from.split('T')[0]} to ${l.valid_until.split('T')[0]}`);
      });
    }
    return;
  }

  if (command === 'generate') {
    let certPath = '';
    let keyPath = '';
    let reqPath = '';
    let customerId = '';
    let businessName = '';
    let days = 365;
    let edition = 'ENTERPRISE';
    let outDir = path.resolve(process.cwd(), 'issued_licenses');

    for (let i = 1; i < args.length; i++) {
      if (args[i] === '--cert' && args[i + 1]) certPath = args[++i];
      else if (args[i] === '--key' && args[i + 1]) keyPath = args[++i];
      else if (args[i] === '--req' && args[i + 1]) reqPath = args[++i];
      else if (args[i] === '--customer-id' && args[i + 1]) customerId = args[++i];
      else if (args[i] === '--business-name' && args[i + 1]) businessName = args[++i];
      else if (args[i] === '--days' && args[i + 1]) days = parseInt(args[++i], 10);
      else if (args[i] === '--edition' && args[i + 1]) edition = args[++i];
      else if (args[i] === '--out' && args[i + 1]) outDir = args[++i];
    }

    if (!certPath || !keyPath || !reqPath || !customerId || !businessName) {
      console.error('\n❌ Error: Missing required arguments.');
      printUsage();
      process.exit(1);
    }

    try {
      console.log(`\n1. Verifying Vendor Authorization Certificate...`);
      const auth = loadVendorAuthorization(certPath, keyPath);
      console.log(`   Vendor Verified: [${auth.certificate.vendor_id}] ${auth.certificate.vendor_name}`);
      console.log(`   Owner Signature: VALID ✓`);

      console.log(`\n2. Parsing Customer Device Request...`);
      const req = parseDeviceRequest(reqPath);
      console.log(`   Target Machine: ${req.machine_name} (${req.os_platform})`);
      console.log(`   Target HWID:    ${req.fingerprint}`);

      console.log(`\n3. Signing & Generating Customer License (.jslic)...`);
      const result = generateCustomerLicense({
        auth,
        device_request: req,
        customer_id: customerId,
        business_name: businessName,
        duration_days: days,
        edition,
      }, outDir);

      console.log(`\n✅ CUSTOMER LICENSE GENERATED SUCCESSFULLY!`);
      console.log(`   License File: ${result.license_path}`);
      console.log(`   Receipt File: ${result.receipt_path}`);
      console.log(`\nDeliver the '${path.basename(result.license_path)}' file to the customer for offline activation.`);
    } catch (err: any) {
      console.error('\n❌ Generation Failed:', err.message);
      process.exit(1);
    }
    return;
  }

  printUsage();
}

main();

