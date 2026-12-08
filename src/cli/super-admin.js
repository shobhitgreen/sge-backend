import { createInterface } from 'node:readline';
import { input, password as hiddenInput } from '@inquirer/prompts';
import { connect } from '../server/db/client.js';
import { createStaffAuth, SetupError } from '../server/staff/staff-auth.js';
import { passwordLength } from '../server/staff/credentials.js';
import { requireDatabaseUrl } from './environment.js';

const command = process.argv[2];
if (command !== 'create' && command !== 'reset') {
  console.error('Usage: node src/cli/super-admin.js <create|reset>');
  process.exit(2);
}
const databaseUrl = requireDatabaseUrl();

const ask = process.stdin.isTTY ? askInTerminal() : askFromPipe();
const email = await ask.text('Super Admin email:');
const password = await ask.secret(`${command === 'create' ? 'Password' : 'New password'} (${passwordLength.min}–${passwordLength.max} characters):`);
const confirmation = await ask.secret('Repeat the password:');
ask.close();

if (password !== confirmation) {
  console.error('The passwords do not match. Nothing was changed.');
  process.exit(1);
}

const database = connect(databaseUrl);
try {
  const staffAuth = createStaffAuth(database);
  if (command === 'create') {
    const superAdmin = await staffAuth.createSuperAdmin({ email, password });
    console.log(`Created the Super Admin ${superAdmin.email}. They can now log in to the admin panel.`);
  } else {
    const superAdmin = await staffAuth.resetSuperAdminPassword({ email, password });
    console.log(`Reset the password for ${superAdmin.email} and signed them out everywhere.`);
  }
} catch (error) {
  if (!(error instanceof SetupError)) throw error;
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await database.close();
}

function askInTerminal() {
  return {
    /** @param {string} message */
    text: (message) => input({ message }),
    /** @param {string} message */
    secret: (message) => hiddenInput({ message, mask: '*' }),
    close() {},
  };
}

/** Reads one answer per line, so the command can be scripted or tested without a terminal. */
function askFromPipe() {
  const lines = createInterface({ input: process.stdin })[Symbol.asyncIterator]();
  const next = async () => (await lines.next()).value ?? '';
  return { text: next, secret: next, close: () => process.stdin.destroy() };
}
