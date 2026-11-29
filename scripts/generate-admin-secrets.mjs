#!/usr/bin/env node
import crypto from 'node:crypto';
import readline from 'node:readline';

function askPassword() {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question('Enter your new Admin Password (min 12 chars recommended): ', (answer) => {
      rl.close();
      resolve(answer);
    });
  });
}

async function main() {
  const cliArg = process.argv[2];
  const password = cliArg || (await askPassword());

  if (!password || password.length < 8) {
    console.error('Error: Password must be at least 8 characters long (14+ recommended).');
    process.exit(1);
  }

  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = crypto.scryptSync(password, Buffer.from(salt, 'hex'), 64, {
    N: 16384,
    r: 8,
    p: 1,
  });
  const passwordHash = `scrypt$${salt}$${derivedKey.toString('hex')}`;
  const authSecret = crypto.randomBytes(32).toString('hex');

  console.log('\nPaste these into .env.local (for local dev) AND Vercel -> Settings -> Environment Variables:\n');
  console.log('ADMIN_USERNAME=admin');
  console.log(`ADMIN_PASSWORD_HASH=${passwordHash}`);
  console.log(`AUTH_SECRET=${authSecret}\n`);
}

main();

