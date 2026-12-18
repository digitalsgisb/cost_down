// Creates an admin account. Run it in a terminal: npm run create-admin
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { addUser } from './auth.js';
import { createPool } from './db_func.js';

if (!process.stdin.isTTY) {
  console.error('Run this in an interactive terminal.');
  process.exit(1);
}

// Typed characters are not shown while a password is being entered.
let hidden = false;
const output = new Writable({
  write(chunk, encoding, done) {
    if (!hidden) process.stdout.write(chunk, encoding);
    done();
  },
});
const input = createInterface({ input: process.stdin, output, terminal: true });

async function askHidden(question) {
  process.stdout.write(question);
  hidden = true;
  const answer = await input.question('');
  hidden = false;
  process.stdout.write('\n');
  return answer;
}

const pool = createPool();
try {
  const username = await input.question('Admin username: ');
  const password = await askHidden('Password (at least 8 characters, not shown): ');
  if (password !== await askHidden('Repeat the password: ')) throw Error('The passwords do not match.');
  const user = await addUser(pool, { username, password, role: 'admin' });
  console.log(`Admin "${user.username}" created.`);
} catch (error) {
  console.error('Could not create the admin: ' + error.message);
  process.exitCode = 1;
} finally {
  input.close();
  await pool.end();
}
