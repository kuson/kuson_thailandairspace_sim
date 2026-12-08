#!/usr/bin/env node
// Issue a Thai Airspace Sim licence key, or print the public key to embed.
//
//   LICENCE_PRIVKEY_PEM="$(cat licence_private.pem)" \
//     node scripts/issue_licence.mjs --tier full [--months 12]
//   LICENCE_PRIVKEY_PEM=... node scripts/issue_licence.mjs --tier edu --site "Hua Hin FTC" [--seats 0]
//   LICENCE_PRIVKEY_PEM=... node scripts/issue_licence.mjs --pubkey
//
// The private key comes only from the environment: never a file in this
// repo, never a flag (flags end up in shell history). Full procedure in
// docs/70-ops/RUNBOOK-licence.md.
import { parseArgs } from "node:util";
import { issue, pubkeyHexFromPrivatePem } from "./lib/issue.mjs";

const USAGE = `usage:
  node scripts/issue_licence.mjs --tier full|edu [--months 12] [--site "..."] [--seats 0] [--id <8 hex>]
  node scripts/issue_licence.mjs --pubkey
LICENCE_PRIVKEY_PEM must hold the Ed25519 private key (PKCS#8 PEM).`;

function main(argv, env) {
  let args;
  try {
    ({ values: args } = parseArgs({
      args: argv,
      options: {
        tier: { type: "string" },
        months: { type: "string", default: "12" },
        site: { type: "string" },
        seats: { type: "string", default: "0" },
        id: { type: "string" },
        pubkey: { type: "boolean", default: false },
        help: { type: "boolean", short: "h", default: false },
      },
      strict: true,
    }));
  } catch (e) {
    process.stderr.write(`${e.message}\n${USAGE}\n`);
    return 2;
  }
  if (args.help) { process.stdout.write(USAGE + "\n"); return 0; }
  const privateKeyPem = env.LICENCE_PRIVKEY_PEM;
  try {
    if (args.pubkey) {
      process.stdout.write(pubkeyHexFromPrivatePem(privateKeyPem) + "\n");
      return 0;
    }
    if (!args.tier) { process.stderr.write(`--tier is required\n${USAGE}\n`); return 2; }
    const key = issue({
      privateKeyPem,
      tier: args.tier,
      months: Number(args.months),
      site: args.site,
      seats: Number(args.seats),
      ...(args.id ? { id: args.id } : {}),
    });
    process.stdout.write(key + "\n");
    return 0;
  } catch (e) {
    process.stderr.write(`error: ${e.message}\n`);
    return 1;
  }
}

process.exitCode = main(process.argv.slice(2), process.env);
