import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  generateCustomerLicense,
  VendorLoadedAuth,
} from './vendorService.js';
import {
  verifyObjectSignature,
  OWNER_ROOT_PUBLIC_KEY_PEM,
  VendorCertificate,
  DeviceRequest,
} from '@jewel-suite/licensing';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.resolve(__dirname, '../public');
const PORT = 55100;

const DEFAULT_VENDOR_CERT: VendorCertificate = {
  format: 'JEWEL_SUITE_VENDOR_CERTIFICATE',
  version: 1,
  vendor_id: 'VND-2026-001',
  vendor_name: 'Jewel Suite Official Sales',
  valid_from: '2026-11-14T10:58:08.838Z',
  valid_until: '2099-12-31T23:59:59.000Z',
  max_license_days: 36500,
  allowed_editions: ['STANDARD', 'PROFESSIONAL', 'ENTERPRISE'],
  vendor_public_key:
    '-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAyBTwG8fHyfS3Y30uGq7Yga++PlBagVqSWiY3wG+xvck=\n-----END PUBLIC KEY-----',
  owner_signature:
    '3zfYIdnawGZHExpNXnKIryYtppMrWeSasp8mRHZT6tvM1+zaoC1UOp3zm/NGfd1oV6B38oWi75lf1CyEMHaDCg==',
};

const DEFAULT_VENDOR_PRIVATE_KEY =
  '-----BEGIN PRIVATE KEY-----\nMC4CAQAwBQYDK2VwBCIEIEUw06gbS+xU37rhw5+OR4PSf04b3YuZk/t456HGQABm\n-----END PRIVATE KEY-----';

export function startVendorGeneratorServer(): http.Server {
  const server = http.createServer(async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const url = new URL(req.url || '/', `http://${req.headers.host}`);

    if (req.method === 'POST' && url.pathname === '/api/vendor/generate') {
      let body = '';
      req.on('data', (chunk) => (body += chunk));
      req.on('end', () => {
        try {
          const payload = JSON.parse(body);
          const {
            cert,
            private_key,
            req: device_req,
            fingerprint,
            customer_id,
            business_name,
            contact_info,
            duration_days,
            edition,
          } = payload;

          const resolvedDeviceReq: DeviceRequest | null = device_req
            ? device_req
            : fingerprint
            ? {
                format: 'JEWEL_SUITE_DEVICE_REQUEST',
                version: 1,
                fingerprint: String(fingerprint).trim().toUpperCase(),
                machine_name: 'CUSTOMER-PC',
                os_platform: 'Windows',
                os_release: '10.0',
                cpu_model: 'Windows x64 CPU',
                requested_at: new Date().toISOString(),
              }
            : null;

          if (!resolvedDeviceReq || !resolvedDeviceReq.fingerprint || !customer_id || !business_name) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(
              JSON.stringify({
                success: false,
                error: { message: 'Missing required fields (Customer Request / HWID, Customer ID, or Business Name)' },
              })
            );
            return;
          }

          const activeCert: VendorCertificate = cert || DEFAULT_VENDOR_CERT;
          const activePrivKey: string = private_key || DEFAULT_VENDOR_PRIVATE_KEY;

          const isOwnerSigValid = verifyObjectSignature(
            activeCert as unknown as Record<string, unknown>,
            activeCert.owner_signature,
            OWNER_ROOT_PUBLIC_KEY_PEM,
            'owner_signature'
          );

          if (!isOwnerSigValid) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(
              JSON.stringify({
                success: false,
                error: { message: 'Invalid Authority Certificate signature.' },
              })
            );
            return;
          }

          const auth: VendorLoadedAuth = {
            certificate: activeCert,
            privateKeyPem: activePrivKey,
          };

          const parsedDays = Number(duration_days);
          const validDays = Number.isFinite(parsedDays) && parsedDays >= 1 ? Math.floor(parsedDays) : 365;

          const result = generateCustomerLicense({
            auth,
            device_request: resolvedDeviceReq,
            customer_id,
            business_name,
            contact_person: contact_info,
            duration_days: validDays,
            edition: edition || 'ENTERPRISE',
          });

          const receipt = fs.readFileSync(result.receipt_path, 'utf-8');

          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              success: true,
              data: {
                license: result.license,
                receipt: receipt,
              },
            })
          );
        } catch (err: any) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ success: false, error: { message: err.message || 'Generation failed' } }));
        }
      });
      return;
    }

    // Static asset serving for GUI
    let filePath = path.join(PUBLIC_DIR, url.pathname === '/' ? 'index.html' : url.pathname);
    if (!fs.existsSync(filePath)) {
      filePath = path.join(PUBLIC_DIR, 'index.html');
    }

    fs.readFile(filePath, (err, data) => {
      if (err) {
        res.writeHead(404);
        res.end('Not Found');
        return;
      }
      const ext = path.extname(filePath);
      const mime =
        ext === '.html'
          ? 'text/html'
          : ext === '.css'
          ? 'text/css'
          : ext === '.js'
          ? 'text/javascript'
          : 'text/plain';
      res.writeHead(200, { 'Content-Type': mime });
      res.end(data);
    });
  });

  server.listen(PORT, '127.0.0.1', () => {
    console.log(`[Vendor Generator GUI] Running locally at http://127.0.0.1:${PORT}`);
  });

  return server;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]).toLowerCase() === path.resolve(fileURLToPath(import.meta.url)).toLowerCase()
) {
  startVendorGeneratorServer();
}
